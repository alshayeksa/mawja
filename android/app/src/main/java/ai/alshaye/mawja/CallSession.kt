package ai.alshaye.mawja

import android.content.Context
import android.os.Handler
import android.os.Looper
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import org.json.JSONObject
import org.webrtc.AudioSource
import org.webrtc.AudioTrack
import org.webrtc.DataChannel
import org.webrtc.IceCandidate
import org.webrtc.MediaConstraints
import org.webrtc.MediaStream
import org.webrtc.PeerConnection
import org.webrtc.PeerConnectionFactory
import org.webrtc.SdpObserver
import org.webrtc.SessionDescription
import org.webrtc.audio.JavaAudioDeviceModule

/**
 * مكالمة واحدة: تنسيق عبر غرفة في الخادم، ثم صوت مباشر بين الجهازين (STUN فقط).
 * نفس بروتوكول الآيفون وصفحة الويب (PROTOCOL.md).
 * كل الحالة تُعدَّل على الخيط الرئيسي؛ استدعاءات WebRTC تُحوَّل إليه.
 */
class CallSession(private val context: Context, val role: Role, val room: String, val peerName: String) {
    enum class Role(val wire: String) { HOST("host"), GUEST("guest") }

    sealed interface Phase {
        data object Ringing : Phase                    // المتصل ينتظر رد الطرف الآخر
        data class Connecting(val round: Int) : Phase  // جاري البحث عن مسار مباشر
        data object Connected : Phase
        data class Ended(val message: String) : Phase
    }

    var phase: Phase by mutableStateOf(if (role == Role.HOST) Phase.Ringing else Phase.Connecting(1))
        private set
    var isMuted by mutableStateOf(false)
        private set
    var isSpeakerOn by mutableStateOf(false)
        private set
    var isUnstable by mutableStateOf(false)
        private set
    var connectedAt: Long? by mutableStateOf(null)   // بداية الصوت، لعدّاد المدة وسجل المكالمات
        private set
    var endedAt: Long? = null
        private set

    /** يُستدعى بعد كل تغيّر في حالة المكالمة */
    var onChange: (() -> Unit)? = null

    /** مستوى صوت الطرفين لموجة شاشة المكالمة */
    val meter = VoiceMeter()
    private var levelTimer: Runnable? = null

    private val main = Handler(Looper.getMainLooper())
    private val socket = JsonSocket()
    private var pc: PeerConnection? = null
    private var generation = 0          // يميّز الاتصال الحالي عن استدعاءات اتصال أُغلق
    private var audioSource: AudioSource? = null
    private var audioTrack: AudioTrack? = null
    private var attempt = 0
    private var accepted = false
    private var connectedOnce = false
    private var ended = false
    private var descriptionSent = false
    private var remoteDescriptionSet = false
    private val localCandidates = mutableListOf<IceCandidate>()    // وُلدت قبل إرسال الوصف
    private val remoteCandidates = mutableListOf<IceCandidate>()   // وصلت قبل ضبط الوصف البعيد
    private var attemptTimer: Runnable? = null

    // التحكم

    fun start() {
        socket.onMessage = { handle(it) }
        socket.onClose = { signalingClosed() }
        socket.connect(Config.roomURL(room, role.wire))
    }

    fun hangUp() {
        finish(tr("انتهت المكالمة.", "Call ended."), notify = true)
    }

    fun toggleMute() {
        isMuted = !isMuted
        audioTrack?.setEnabled(!isMuted)
    }

    fun toggleSpeaker() {
        isSpeakerOn = !isSpeakerOn
        CallAudio.setSpeaker(isSpeakerOn)
    }

    // رسائل التنسيق

    private fun handle(message: JSONObject) {
        if (ended) return
        val round = message.optInt("round", 0)

        when (message.string("type")) {
            "joined" -> if (role == Role.GUEST) {
                prepareAudio()
                socket.send(jsonOf("type" to "accept"))
            }
            "rejected" -> finish(tr("تعذّر الانضمام إلى المكالمة. اطلب من الطرف الآخر الاتصال مرة أخرى.", "Could not join the call. Ask them to call again."))
            "accept" -> if (role == Role.HOST && !accepted) {
                accepted = true
                prepareAudio()
                startAttempt(1)
            }
            "mic-denied" -> finish(tr("تعذّر بدء المكالمة لأن الميكروفون غير مفعّل لدى الطرف الآخر.", "The call could not start because the microphone is not enabled on their device."))
            "offer" -> {
                val sdp = message.string("sdp") ?: return
                if (role == Role.GUEST && round > attempt) answerOffer(sdp, round)
            }
            "answer" -> {
                val sdp = message.string("sdp") ?: return
                val connection = pc ?: return
                if (role != Role.HOST || round != attempt) return
                val current = generation
                connection.setRemoteDescription(
                    sdpObserver(onSet = { error -> main.post { remoteDescriptionApplied(current, error) } }),
                    SessionDescription(SessionDescription.Type.ANSWER, sdp),
                )
            }
            "ice-candidate" -> {
                val connection = pc ?: return
                val json = message.optJSONObject("candidate") ?: return
                val sdp = json.string("candidate") ?: return
                if (round != attempt || sdp.isEmpty()) return
                val candidate = IceCandidate(json.string("sdpMid"), json.optInt("sdpMLineIndex", 0), sdp)
                if (remoteDescriptionSet) connection.addIceCandidate(candidate) else remoteCandidates.add(candidate)
            }
            "failed" -> if (role == Role.HOST) attemptFailed(round)
            "no-path" -> noPath(notify = false)
            "end" -> finish(tr("أنهى الطرف الآخر المكالمة.", "They ended the call."))
            "peer-left" -> finish(tr("انقطع اتصال الطرف الآخر بالشبكة.", "They lost their network connection."))
            else -> Unit // peer-joined و stats لا يحتاجان إجراء
        }
    }

    private fun signalingClosed() {
        if (ended) return
        // بعد الاتصال، الصوت مباشر ولا يعتمد على الخادم، فتستمر المكالمة
        if (connectedOnce) return
        finish(tr("انقطع الاتصال بالخدمة قبل اكتمال إعداد المكالمة. يُرجى المحاولة مرة أخرى.", "The connection to the service was lost before the call was set up. Please try again."))
    }

    // WebRTC

    private fun prepareAudio() {
        if (audioTrack != null) return
        val factory = factory(context)
        val source = factory.createAudioSource(MediaConstraints())
        audioSource = source
        audioTrack = factory.createAudioTrack("audio0", source).apply { setEnabled(!isMuted) }
    }

    private fun newPeer(round: Int): PeerConnection? {
        closePeer()
        attempt = round
        descriptionSent = false
        remoteDescriptionSet = false
        localCandidates.clear()
        remoteCandidates.clear()
        val current = ++generation

        // القائمة من الخادم (STUN فقط حاليًا)، فتغييرها لا يحتاج رفع التطبيق
        val servers = Config.iceServers.map { server ->
            PeerConnection.IceServer.builder(server.urls).apply {
                server.username?.let { setUsername(it) }
                server.credential?.let { setPassword(it) }
            }.createIceServer()
        }
        val configuration = PeerConnection.RTCConfiguration(servers).apply {
            sdpSemantics = PeerConnection.SdpSemantics.UNIFIED_PLAN
            iceTransportsType = PeerConnection.IceTransportsType.ALL
            continualGatheringPolicy = PeerConnection.ContinualGatheringPolicy.GATHER_CONTINUALLY
        }
        val connection = factory(context).createPeerConnection(configuration, object : PeerConnection.Observer {
            // تُستدعى على خيوط WebRTC
            override fun onIceConnectionChange(state: PeerConnection.IceConnectionState) {
                main.post { iceStateChanged(state, current) }
            }

            override fun onIceCandidate(candidate: IceCandidate) {
                main.post {
                    if (current != generation || ended) return@post
                    if (descriptionSent) send(candidate, attempt) else localCandidates.add(candidate)
                }
            }

            override fun onSignalingChange(state: PeerConnection.SignalingState) {}
            override fun onIceConnectionReceivingChange(receiving: Boolean) {}
            override fun onIceGatheringChange(state: PeerConnection.IceGatheringState) {}
            override fun onIceCandidatesRemoved(candidates: Array<out IceCandidate>) {}
            override fun onAddStream(stream: MediaStream) {}
            override fun onRemoveStream(stream: MediaStream) {}
            override fun onDataChannel(channel: DataChannel) {}
            override fun onRenegotiationNeeded() {}
        }) ?: return null
        audioTrack?.let { connection.addTrack(it, listOf("stream0")) }
        pc = connection

        phase = Phase.Connecting(round)
        onChange?.invoke()
        if (role == Role.HOST) {
            attemptTimer = Runnable { attemptFailed(round) }.also { main.postDelayed(it, Config.ATTEMPT_TIMEOUT_MS) }
        }
        return connection
    }

    private fun startAttempt(round: Int) {
        val connection = newPeer(round) ?: return noPath(notify = true)
        val current = generation
        val constraints = MediaConstraints().apply { mandatory.add(MediaConstraints.KeyValuePair("OfferToReceiveAudio", "true")) }
        connection.createOffer(sdpObserver(onCreate = { offer ->
            if (offer == null) {
                main.post { if (current == generation) attemptFailed(round) }
            } else {
                connection.setLocalDescription(
                    sdpObserver(onSet = { error -> main.post { localDescriptionApplied(current, offer, "offer", round, error) } }),
                    offer,
                )
            }
        }), constraints)
    }

    private fun answerOffer(sdp: String, round: Int) {
        val connection = newPeer(round) ?: return socket.send(jsonOf("type" to "failed", "round" to round))
        val current = generation
        connection.setRemoteDescription(sdpObserver(onSet = { error ->
            main.post {
                if (current != generation || ended) return@post
                remoteDescriptionApplied(current, error)
                if (error != null) return@post
                connection.createAnswer(sdpObserver(onCreate = { answer ->
                    if (answer == null) {
                        main.post { if (current == generation && !ended) socket.send(jsonOf("type" to "failed", "round" to round)) }
                    } else {
                        connection.setLocalDescription(
                            sdpObserver(onSet = { failure -> main.post { localDescriptionApplied(current, answer, "answer", round, failure) } }),
                            answer,
                        )
                    }
                }), MediaConstraints())
            }
        }), SessionDescription(SessionDescription.Type.OFFER, sdp))
    }

    /** نرسل الوصف أولًا ثم المرشحات واحدًا واحدًا (trickle)، حتى لا يسبق مرشّحٌ الوصفَ عند الطرف الآخر */
    private fun localDescriptionApplied(current: Int, sdp: SessionDescription, type: String, round: Int, error: String?) {
        if (current != generation || ended) return
        if (error != null) {
            if (role == Role.HOST) attemptFailed(round) else socket.send(jsonOf("type" to "failed", "round" to round))
            return
        }
        socket.send(jsonOf("type" to type, "round" to round, "sdp" to sdp.description))
        descriptionSent = true
        localCandidates.forEach { send(it, round) }
        localCandidates.clear()
    }

    private fun remoteDescriptionApplied(current: Int, error: String?) {
        if (current != generation || ended) return
        if (error != null) {
            if (role == Role.HOST) attemptFailed(attempt) else socket.send(jsonOf("type" to "failed", "round" to attempt))
            return
        }
        remoteDescriptionSet = true
        remoteCandidates.forEach { pc?.addIceCandidate(it) }
        remoteCandidates.clear()
    }

    private fun send(candidate: IceCandidate, round: Int) {
        socket.send(
            jsonOf(
                "type" to "ice-candidate", "round" to round,
                "candidate" to jsonOf(
                    "candidate" to candidate.sdp,
                    "sdpMid" to (candidate.sdpMid ?: "0"),
                    "sdpMLineIndex" to candidate.sdpMLineIndex,
                ),
            )
        )
    }

    /** صاحب الاتصال (host) وحده يقرر إعادة المحاولة، حتى لا تتعارض محاولتان */
    private fun attemptFailed(round: Int) {
        if (ended || connectedOnce || role != Role.HOST || round != attempt) return
        cancelAttemptTimer()
        if (attempt < Config.MAX_ATTEMPTS) startAttempt(attempt + 1) else noPath(notify = true)
    }

    private fun noPath(notify: Boolean) {
        if (ended) return
        if (notify) socket.send(jsonOf("type" to "no-path"))
        finish(tr("تعذّر الاتصال المباشر لأن شبكة أحد الطرفين تمنعه. ليبدّل أحدكما شبكته (من بيانات الجوال إلى Wi‑Fi أو العكس)، ثم أعد الاتصال.", "A direct connection could not be made because one of the two networks blocks it. One of you should switch networks (mobile data to Wi‑Fi or the reverse), then call again."))
    }

    private fun iceStateChanged(state: PeerConnection.IceConnectionState, current: Int) {
        if (current != generation || ended) return
        when (state) {
            PeerConnection.IceConnectionState.CONNECTED, PeerConnection.IceConnectionState.COMPLETED -> {
                cancelAttemptTimer()
                connectedOnce = true
                if (connectedAt == null) connectedAt = System.currentTimeMillis()
                isUnstable = false
                phase = Phase.Connected
                startLevels()
                onChange?.invoke()
            }
            PeerConnection.IceConnectionState.DISCONNECTED -> if (connectedOnce) isUnstable = true
            PeerConnection.IceConnectionState.FAILED -> when {
                connectedOnce -> finish(tr("انقطعت المكالمة، والسبب غالبًا تغيّر في الشبكة.", "The call was disconnected, most likely because the network changed."), notify = true)
                role == Role.GUEST -> socket.send(jsonOf("type" to "failed", "round" to attempt))
                else -> attemptFailed(attempt)
            }
            else -> Unit
        }
    }

    private fun cancelAttemptTimer() {
        attemptTimer?.let { main.removeCallbacks(it) }
        attemptTimer = null
    }

    /** مستوى صوت الميكروفون وصوت الطرف الآخر من إحصاءات WebRTC، كل 0.12 ثانية. أرقام فقط، ولا يُسجَّل أي صوت. */
    private fun startLevels() {
        if (levelTimer != null) return
        levelTimer = object : Runnable {
            override fun run() {
                val connection = pc ?: return
                connection.getStats { report ->
                    var local = 0.0
                    var remote = 0.0
                    for (entry in report.statsMap.values) {
                        if (entry.members["kind"] != "audio") continue
                        val level = (entry.members["audioLevel"] as? Number)?.toDouble() ?: continue
                        if (entry.type == "media-source") local = maxOf(local, level)
                        if (entry.type == "inbound-rtp") remote = maxOf(remote, level)
                    }
                    main.post { if (pc === connection) meter.set(if (isMuted) 0.0 else local, remote) }
                }
                main.postDelayed(this, 120)
            }
        }.also { main.post(it) }
    }

    private fun closePeer() {
        levelTimer?.let { main.removeCallbacks(it) }
        levelTimer = null
        cancelAttemptTimer()
        generation++ // استدعاءات الاتصال المغلق تُتجاهل
        pc?.dispose()
        pc = null
    }

    private fun finish(message: String, notify: Boolean = false) {
        if (ended) return
        ended = true
        endedAt = System.currentTimeMillis()
        if (notify) socket.send(jsonOf("type" to "end"))
        closePeer()
        audioTrack?.dispose()
        audioTrack = null
        audioSource?.dispose()
        audioSource = null
        socket.close() // "end" تخرج قبل الإغلاق
        phase = Phase.Ended(message)
        onChange?.invoke()
    }

    companion object {
        private var sharedFactory: PeerConnectionFactory? = null

        /** مصنع واحد للتطبيق كله، يُنشأ عند أول مكالمة */
        private fun factory(context: Context): PeerConnectionFactory {
            sharedFactory?.let { return it }
            val app = context.applicationContext
            PeerConnectionFactory.initialize(PeerConnectionFactory.InitializationOptions.builder(app).createInitializationOptions())
            val audio = JavaAudioDeviceModule.builder(app)
                .setUseHardwareAcousticEchoCanceler(true)
                .setUseHardwareNoiseSuppressor(true)
                .createAudioDeviceModule()
            return PeerConnectionFactory.builder().setAudioDeviceModule(audio).createPeerConnectionFactory().also {
                audio.release() // المصنع يحتفظ بمرجعه
                sharedFactory = it
            }
        }

        private fun sdpObserver(
            onCreate: ((SessionDescription?) -> Unit)? = null,
            onSet: ((String?) -> Unit)? = null,
        ) = object : SdpObserver {
            override fun onCreateSuccess(description: SessionDescription) { onCreate?.invoke(description) }
            override fun onCreateFailure(error: String?) { onCreate?.invoke(null) }
            override fun onSetSuccess() { onSet?.invoke(null) }
            override fun onSetFailure(error: String?) { onSet?.invoke(error ?: "error") }
        }
    }
}

/**
 * مستوى الصوت عند الطرفين، لتتحرك موجة شاشة المكالمة مع الكلام. أرقام فقط، ولا يُسجَّل أي صوت.
 * شاشة المكالمة تستدعي step مع كل إطار. على الخيط الرئيسي.
 */
class VoiceMeter {
    private var targetLocal = 0.0
    private var targetRemote = 0.0
    private var local = 0.0
    private var remote = 0.0

    fun set(local: Double, remote: Double) {
        targetLocal = shape(local)
        targetRemote = shape(remote)
    }

    /** يقرّب القيمة المعروضة من الحقيقية: صعود سريع مع الكلام وهبوط هادئ بعده */
    fun step(): Pair<Float, Float> {
        local += (targetLocal - local) * (if (targetLocal > local) 0.45 else 0.10)
        remote += (targetRemote - remote) * (if (targetRemote > remote) 0.45 else 0.10)
        return local.toFloat() to remote.toFloat()
    }

    /** مستوى WebRTC (0 إلى 1) صغير في الكلام العادي، فنكبّره ليظهر */
    private fun shape(level: Double) = minOf(1.0, kotlin.math.sqrt(maxOf(0.0, level)) * 1.6)
}
