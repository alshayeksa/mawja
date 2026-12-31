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
import org.webrtc.Camera2Enumerator
import org.webrtc.CameraVideoCapturer
import org.webrtc.DataChannel
import org.webrtc.DefaultVideoDecoderFactory
import org.webrtc.DefaultVideoEncoderFactory
import org.webrtc.EglBase
import org.webrtc.IceCandidate
import org.webrtc.MediaConstraints
import org.webrtc.MediaStream
import org.webrtc.MediaStreamTrack
import org.webrtc.PeerConnection
import org.webrtc.PeerConnectionFactory
import org.webrtc.RtpParameters
import org.webrtc.RtpTransceiver
import org.webrtc.SdpObserver
import org.webrtc.SessionDescription
import org.webrtc.SurfaceTextureHelper
import org.webrtc.VideoSource
import org.webrtc.VideoTrack
import org.webrtc.audio.JavaAudioDeviceModule

/**
 * مكالمة واحدة: تنسيق عبر غرفة في الخادم، ثم صوت (وفيديو إن شُغّل) مباشرة بين الجهازين.
 * المسار المباشر هو الأصل. إن تعذّر وكان الترحيل مفعّلًا في الخادم يختار WebRTC مسار الترحيل ببيانات مؤقتة لهذه المكالمة.
 * نفس بروتوكول الآيفون وصفحة الويب (PROTOCOL.md).
 * كل الحالة تُعدَّل على الخيط الرئيسي؛ استدعاءات WebRTC تُحوَّل إليه.
 */
class CallSession(private val context: Context, val role: Role, val room: String, val peerName: String, private val identity: Identity) {
    enum class Role(val wire: String) { HOST("host"), GUEST("guest") }

    sealed interface Phase {
        data object Ringing : Phase                    // المتصل ينتظر رد الطرف الآخر
        data class Connecting(val round: Int) : Phase  // جاري البحث عن مسار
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
    var isRelayed by mutableStateOf(false)           // المسار المختار فعلًا يمر بخادم الترحيل (من getStats)
        private set
    var videoAvailable by mutableStateOf(false)      // الطرفان يدعمان الفيديو والخادم يسمح به
        private set
    var isCameraOn by mutableStateOf(false)
        private set
    var isFrontCamera by mutableStateOf(true)        // صورتك تُعرض معكوسة كالمرآة مع الأمامية فقط
        private set
    var isRemoteVideoOn by mutableStateOf(false)
        private set
    var videoNotice by mutableStateOf("")            // سبب تعذّر الفيديو أو توقفه
        private set
    var localVideoTrack: VideoTrack? by mutableStateOf(null)
        private set
    var remoteVideoTrack: VideoTrack? by mutableStateOf(null)
        private set
    /** في المكالمة صورة تُعرض: كاميرتي أو كاميرا الطرف الآخر */
    val showsVideo get() = phase !is Phase.Ended && ((isRemoteVideoOn && remoteVideoTrack != null) || (isCameraOn && localVideoTrack != null))
    var endedAt: Long? = null
        private set

    /** يُستدعى بعد كل تغيّر في حالة المكالمة */
    var onChange: (() -> Unit)? = null

    /** مستوى صوت الطرفين لموجة شاشة المكالمة */
    val meter = VoiceMeter()
    private var levelTimer: Runnable? = null
    private var statsTimer: Runnable? = null

    private val main = Handler(Looper.getMainLooper())
    private var socket = JsonSocket()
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

    // خوادم ICE لهذه المكالمة (في الذاكرة فقط)
    private var servers: CallServers? = null
    private var fetching = false
    private val serverWaiters = mutableListOf<() -> Unit>()
    private var expiryTimer: Runnable? = null

    // النسخ الجديدة (v=2): عودة إلى الغرفة، وإعادة بناء المسار، وتقرير المسار
    private var peerVersion = 1
    private var token: String? = null
    private var rejoinAttempts = 0
    private var reconnecting = false     // عودة مجدولة إلى الغرفة: واحدة فقط في كل وقت
    private var setupRetries = 0         // محاولات العودة قبل تأسيس الاتصال
    private var rejections = 0
    private var peerAway = false         // انقطع تنسيق الطرف الآخر لحظيًا والخادم ينتظر عودته
    private var failures = 0             // محاولات لم تجد مسارًا (لا تشمل ما أُعيد بسبب انقطاع التنسيق)
    private var pendingRestart = false
    private var restarting = false
    private var restartDeadline: Runnable? = null
    private var disconnectTimer: Runnable? = null
    private var pathReported = false

    // الفيديو
    private var peerVideo = false
    private var videoTransceiver: RtpTransceiver? = null
    private var videoSource: VideoSource? = null
    private var capturer: CameraVideoCapturer? = null
    private var textureHelper: SurfaceTextureHelper? = null
    private var weakSamples = 0

    /** أسباب توقف الفيديو مؤقتًا والمستخدم يريده: يعود وحده حين تزول كلها، ولا يُطفأ إلا بزره. */
    private enum class VideoPause { System, Relay, Weak }
    private val videoPauses = mutableSetOf<VideoPause>()
    private var videoUsed = false        // شُغّلت الكاميرا في هذه المكالمة، فحالتها تُعاد بعد كل عودة إلى الغرفة
    private var weakRetry: Runnable? = null
    private var weakDelay = 10_000L
    private var goodSamples = 0

    // التحكم

    fun start() {
        fetchServers() // يبدأ مع المكالمة ولا ينتظره شيء أكثر من لحظات
        connectSocket()
    }

    private fun connectSocket() {
        socket.close()
        val next = JsonSocket()
        socket = next
        next.onMessage = { handle(it) }
        next.onClose = { if (socket === next) signalingClosed() }
        next.connect(Config.roomURL(room, role.wire, NetworkKind.current(context), token))
        // شبكة عالقة: لا ننتظر طويلًا والمكالمة لم تبدأ بعد
        main.postDelayed({
            if (socket === next && !next.isOpen && !ended && !connectedOnce && !reconnecting) signalingClosed()
        }, 8000)
    }

    /** يعود إلى الغرفة بعد لحظات باتصال جديد (بالرمز إن وُجد) */
    private fun reconnect(delayMs: Long) {
        if (ended || reconnecting) return
        reconnecting = true
        socket.close() // بلا onClose: لا محاولتان معًا
        main.postDelayed({
            reconnecting = false
            if (!ended) connectSocket()
        }, delayMs)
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

    // خوادم ICE (STUN دائمًا، والترحيل ببيانات مؤقتة إن سمح الخادم)

    private fun fetchServers() {
        if (fetching || ended) return
        fetching = true
        CallServers.fetch(identity, room) { result ->
            fetching = false
            if (result != null && !ended) {
                servers = result
                scheduleExpiry()
            }
            flushServerWaiters()
        }
    }

    /**
     * ينفّذ العمل فورًا إن لم يكن هناك طلب جارٍ، وإلا عند وصول الرد أو بعد ثانية ونصف أيهما أسبق.
     * المكالمة لا تتوقف على هذا الطلب: إن تأخر أو فشل تبدأ بالمسار المباشر (STUN).
     */
    private fun withServers(action: () -> Unit) {
        if (!fetching) return action()
        serverWaiters.add(action)
        main.postDelayed({ flushServerWaiters() }, 1500)
    }

    private fun flushServerWaiters() {
        val waiters = serverWaiters.toList()
        serverWaiters.clear()
        waiters.forEach { it() }
    }

    /** قبل محاولة جديدة أو إعادة بناء المسار: نطلب بيانات جديدة إن لم يكن معنا ترحيل أو قاربت صلاحيته على الانتهاء */
    private fun refreshServersIfNeeded() {
        if (servers?.needsRefresh(900_000) != false) fetchServers()
    }

    /** المكالمة الطويلة عبر الترحيل: قبل انتهاء الصلاحية بخمس دقائق نعيد بناء المسار ببيانات جديدة */
    private fun scheduleExpiry() {
        expiryTimer?.let { main.removeCallbacks(it) }
        val expiresAt = servers?.expiresAt ?: return
        expiryTimer = Runnable {
            if (!ended && connectedOnce && isRelayed) requestRestart()
        }.also { main.postDelayed(it, maxOf(60_000L, expiresAt - System.currentTimeMillis() - 300_000L)) }
    }

    private fun rtcConfiguration(): PeerConnection.RTCConfiguration {
        val list = (servers?.servers ?: Config.iceServers).map { server ->
            PeerConnection.IceServer.builder(server.urls).apply {
                server.username?.let { setUsername(it) }
                server.credential?.let { setPassword(it) }
            }.createIceServer()
        }
        return PeerConnection.RTCConfiguration(list).apply {
            sdpSemantics = PeerConnection.SdpSemantics.UNIFIED_PLAN
            iceTransportsType = PeerConnection.IceTransportsType.ALL // المباشر أولًا، و WebRTC يختار الترحيل عند الحاجة فقط
            continualGatheringPolicy = PeerConnection.ContinualGatheringPolicy.GATHER_CONTINUALLY
            // للاختبار فقط: إجبار الترحيل للتأكد من عمله. لا يعمل في نسخة المتجر.
            if (BuildConfig.DEBUG && LocalStore.prefs.getBoolean("debugForceRelay", false)) iceTransportsType = PeerConnection.IceTransportsType.RELAY
        }
    }

    // رسائل التنسيق

    private fun handle(message: JSONObject) {
        if (ended) return
        val round = message.optInt("round", 0)

        when (message.string("type")) {
            "joined" -> {
                message.string("token")?.let { token = it }
                if (message.optBoolean("resumed", false)) { // عدنا إلى الغرفة بعد انقطاع التنسيق والمكالمة قائمة
                    rejoinAttempts = 0
                    sendVideoState()
                    if (pendingRestart) { pendingRestart = false; requestRestart() }
                    resumeSetup()
                    return
                }
                if (role == Role.GUEST) {
                    prepareAudio()
                    sendAccept()
                }
            }
            "rejected" -> {
                if (connectedOnce) return // تعذّرت العودة إلى الغرفة: الصوت مباشر فتستمر المكالمة
                // رد المدعو قبل أن يدخل المتصل الغرفة، أو بقي للخادم اتصال قديم لم يُغلق: نعيد المحاولة قليلًا
                if (rejections < 4) { rejections++; return reconnect(1000) }
                finish(tr("تعذّر الانضمام إلى المكالمة. اطلب من الطرف الآخر الاتصال مرة أخرى.", "Could not join the call. Ask them to call again."))
            }
            "accept" -> if (role == Role.HOST && !accepted) {
                accepted = true
                peerVersion = message.optInt("v", 1)
                peerVideo = message.optBoolean("video", false)
                prepareAudio()
                if (servers == null) fetchServers() // فشل الطلب الأول: محاولة أخيرة قبل البدء
                withServers { if (attempt == 0) startAttempt(1) }
            }
            "mic-denied" -> finish(tr("تعذّر بدء المكالمة لأن الميكروفون غير مفعّل لدى الطرف الآخر.", "The call could not start because the microphone is not enabled on their device."))
            "offer" -> {
                val sdp = message.string("sdp") ?: return
                if (role != Role.GUEST) return
                peerVersion = message.optInt("v", 1)
                if (message.optBoolean("restart", false)) {
                    if (round == attempt && connectedOnce) answerRestart(sdp)
                    return
                }
                if (round <= attempt) return
                val video = message.optBoolean("video", false)
                if (round > 1) refreshServersIfNeeded()
                withServers { if (!ended && round > attempt) answerOffer(sdp, round, video) }
            }
            "answer" -> {
                val sdp = message.string("sdp") ?: return
                val connection = pc ?: return
                if (role != Role.HOST || round != attempt) return
                val current = generation
                connection.setRemoteDescription(
                    sdpObserver(onSet = { error -> main.post { restarting = false; remoteDescriptionApplied(current, error) } }),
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
            "restart" -> if (role == Role.HOST && connectedOnce) restartIce() // الطرف الآخر يطلب إعادة بناء المسار
            "video" -> if (videoTransceiver != null) {
                isRemoteVideoOn = message.optBoolean("on", false)
                onChange?.invoke()
            }
            // عاد الطرف الآخر إلى الغرفة: إن كان المسار منقطعًا نعيد بناءه الآن
            "peer-back" -> {
                peerAway = false
                sendVideoState()
                resumeSetup()
                if (role == Role.HOST && connectedOnce && isUnstable) restartIce()
            }
            "peer-away" -> peerAway = true
            "no-path" -> noPath(notify = false)
            "end" -> finish(tr("أنهى الطرف الآخر المكالمة.", "They ended the call."))
            "peer-left" -> finish(tr("انقطع اتصال الطرف الآخر بالشبكة.", "They lost their network connection."))
            else -> Unit // peer-joined و stats لا تحتاج إجراء
        }
    }

    private fun signalingClosed() {
        if (ended) return
        // بعد الاتصال، الصوت لا يعتمد على الخادم فتستمر المكالمة. مع النسخ الجديدة نعود إلى الغرفة لنبقى قادرين على إعادة بناء المسار.
        if (connectedOnce) {
            if (peerVersion < 2 || token == null || rejoinAttempts >= 8) return
            rejoinAttempts++
            return reconnect(2000)
        }
        // قبل الاتصال: انقطاع لحظي لا ينهي المكالمة. نعود إلى الغرفة ونكمل من حيث توقفنا.
        if (setupRetries < 6) {
            setupRetries++
            return reconnect(if (setupRetries == 1) 400 else 1500)
        }
        finish(tr("انقطع الاتصال بالخدمة قبل اكتمال إعداد المكالمة. يُرجى المحاولة مرة أخرى.", "The connection to the service was lost before the call was set up. Please try again."))
    }

    /** يعلن دعم الجهاز للفيديو. المتصل هو من يقرر إتاحته حسب إعداد الخادم لحظة المكالمة. */
    private fun sendAccept() {
        factory(context)
        socket.send(jsonOf("type" to "accept", "v" to 2, "video" to (eglBase != null)))
    }

    /** عاد أحد الطرفين إلى الغرفة قبل تأسيس الاتصال: ما أُرسل أثناء الغياب ضاع، فنعيده. */
    private fun resumeSetup() {
        if (ended || connectedOnce) return
        if (role == Role.GUEST) {
            if (attempt == 0) sendAccept() // المتصل يتجاهل القبول المكرر
        } else if (accepted && attempt > 0) {
            val next = attempt + 1
            withServers { if (attempt == next - 1) startAttempt(next) }
        }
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

        val connection = factory(context).createPeerConnection(rtcConfiguration(), object : PeerConnection.Observer {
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
        // مسار فيديو جاهز بلا كاميرا: تشغيل الكاميرا لاحقًا لا يحتاج إعادة تفاوض ولا يمس الصوت.
        // يُضاف فقط إن كان الفيديو مفعّلًا من الخادم والطرف الآخر يدعمه.
        if (role == Role.HOST && Config.video.enabled && peerVideo && eglBase != null) {
            videoTransceiver = connection.addTransceiver(
                MediaStreamTrack.MediaType.MEDIA_TYPE_VIDEO,
                RtpTransceiver.RtpTransceiverInit(RtpTransceiver.RtpTransceiverDirection.SEND_RECV, listOf("stream0")),
            )
        }
        pc = connection

        phase = Phase.Connecting(round)
        onChange?.invoke()
        if (role == Role.HOST) {
            attemptTimer = Runnable { attemptFailed(round) }.also { main.postDelayed(it, Config.ATTEMPT_TIMEOUT_MS) }
        }
        return connection
    }

    private fun startAttempt(round: Int) {
        if (ended || connectedOnce) return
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

    private fun answerOffer(sdp: String, round: Int, video: Boolean) {
        val connection = newPeer(round) ?: return socket.send(jsonOf("type" to "failed", "round" to round))
        val current = generation
        connection.setRemoteDescription(sdpObserver(onSet = { error ->
            main.post {
                if (current != generation || ended) return@post
                remoteDescriptionApplied(current, error)
                if (error != null) return@post
                if (video && eglBase != null) {
                    connection.transceivers.firstOrNull { it.mediaType == MediaStreamTrack.MediaType.MEDIA_TYPE_VIDEO }?.let { transceiver ->
                        transceiver.setDirection(RtpTransceiver.RtpTransceiverDirection.SEND_RECV)
                        videoTransceiver = transceiver
                    }
                }
                createAnswer(connection, current, round, restart = false)
            }
        }), SessionDescription(SessionDescription.Type.OFFER, sdp))
    }

    private fun createAnswer(connection: PeerConnection, current: Int, round: Int, restart: Boolean) {
        connection.createAnswer(sdpObserver(onCreate = { answer ->
            if (answer == null) {
                main.post { if (current == generation && !ended) socket.send(jsonOf("type" to "failed", "round" to round)) }
            } else {
                connection.setLocalDescription(
                    sdpObserver(onSet = { failure -> main.post { localDescriptionApplied(current, answer, "answer", round, failure, restart) } }),
                    answer,
                )
            }
        }), MediaConstraints())
    }

    /** نرسل الوصف أولًا ثم المرشحات واحدًا واحدًا (trickle)، حتى لا يسبق مرشّحٌ الوصفَ عند الطرف الآخر */
    private fun localDescriptionApplied(current: Int, sdp: SessionDescription, type: String, round: Int, error: String?, restart: Boolean = false) {
        if (current != generation || ended) return
        if (error != null) {
            if (role == Role.HOST) attemptFailed(round) else socket.send(jsonOf("type" to "failed", "round" to round))
            return
        }
        val message = jsonOf("type" to type, "round" to round, "sdp" to sdp.description, "v" to 2)
        if (type == "offer") message.put("video", videoTransceiver != null)
        if (restart) message.put("restart", true)
        socket.send(message)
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
        // التنسيق منقطع عند أحدنا: ليست مشكلة مسار. عند العودة تبدأ محاولة جديدة (resumeSetup).
        if (!socket.isOpen || peerAway) return
        failures++
        if (failures >= Config.MAX_ATTEMPTS) return noPath(notify = true)
        // المحاولة الثانية: إن لم تصل بيانات الترحيل في الأولى نطلبها الآن
        refreshServersIfNeeded()
        val next = attempt + 1
        withServers { if (attempt == next - 1) startAttempt(next) }
    }

    private fun noPath(notify: Boolean) {
        if (ended) return
        if (notify) socket.send(jsonOf("type" to "no-path"))
        finish(tr("تعذّر الاتصال لأن شبكة أحد الطرفين تمنعه. ليبدّل أحدكما شبكته (من بيانات الجوال إلى Wi‑Fi أو العكس)، ثم أعد الاتصال.", "The call could not connect because one of the two networks blocks it. One of you should switch networks (mobile data to Wi‑Fi or the reverse), then call again."))
    }

    private fun iceStateChanged(state: PeerConnection.IceConnectionState, current: Int) {
        if (current != generation || ended) return
        when (state) {
            PeerConnection.IceConnectionState.CONNECTED, PeerConnection.IceConnectionState.COMPLETED -> {
                cancelAttemptTimer()
                cancel(restartDeadline); restartDeadline = null
                cancel(disconnectTimer); disconnectTimer = null
                restarting = false
                connectedOnce = true
                if (connectedAt == null) connectedAt = System.currentTimeMillis()
                isUnstable = false
                phase = Phase.Connected
                videoAvailable = videoTransceiver != null
                remoteVideoTrack = videoTransceiver?.receiver?.track() as? VideoTrack
                startLevels()
                startStats()
                onChange?.invoke()
            }
            PeerConnection.IceConnectionState.DISCONNECTED -> if (connectedOnce) {
                isUnstable = true
                // تغيّر الشبكة غالبًا: إن لم يعد المسار خلال 4 ثوانٍ نعيد بناءه
                cancel(disconnectTimer)
                disconnectTimer = Runnable { if (!ended && isUnstable) requestRestart() }.also { main.postDelayed(it, 4000) }
            }
            PeerConnection.IceConnectionState.FAILED -> when {
                connectedOnce -> {
                    if (peerVersion < 2) return drop()
                    isUnstable = true
                    requestRestart()
                    if (restartDeadline == null) restartDeadline = Runnable { drop() }.also { main.postDelayed(it, 20_000) }
                }
                role == Role.GUEST -> socket.send(jsonOf("type" to "failed", "round" to attempt))
                else -> attemptFailed(attempt)
            }
            else -> Unit
        }
    }

    /** انقطعت المكالمة بعد نجاحها ولم يعد المسار */
    private fun drop() {
        if (ended) return
        socket.send(jsonOf("type" to "report", "event" to "dropped"))
        finish(tr("انقطعت المكالمة، والسبب غالبًا تغيّر في الشبكة.", "The call was disconnected, most likely because the network changed."), notify = true)
    }

    private fun cancel(timer: Runnable?) {
        timer?.let { main.removeCallbacks(it) }
    }

    private fun cancelAttemptTimer() {
        cancel(attemptTimer)
        attemptTimer = null
    }

    // إعادة بناء المسار (ICE restart) بين النسخ الجديدة

    /** المتصل (host) هو من يعيد بناء المسار. المدعو يطلبه منه. إن كان التنسيق منقطعًا يُنفَّذ عند العودة إلى الغرفة. */
    private fun requestRestart() {
        if (!connectedOnce || ended || peerVersion < 2) return
        if (!socket.isOpen) { pendingRestart = true; return }
        if (role == Role.HOST) restartIce() else socket.send(jsonOf("type" to "restart"))
    }

    private fun restartIce() {
        val connection = pc ?: return
        if (ended || restarting) return
        if (!socket.isOpen) { pendingRestart = true; return }
        restarting = true
        main.postDelayed({ restarting = false }, 8000) // يسمح بمحاولة تالية إن لم يصل الرد
        val current = generation
        refreshServersIfNeeded()
        withServers {
            if (current != generation || ended) return@withServers
            connection.setConfiguration(rtcConfiguration())
            descriptionSent = false
            localCandidates.clear()
            val round = attempt
            val constraints = MediaConstraints().apply { mandatory.add(MediaConstraints.KeyValuePair("IceRestart", "true")) }
            connection.createOffer(sdpObserver(onCreate = { offer ->
                if (offer != null) {
                    connection.setLocalDescription(
                        sdpObserver(onSet = { error -> main.post { localDescriptionApplied(current, offer, "offer", round, error, restart = true) } }),
                        offer,
                    )
                }
            }), constraints)
        }
    }

    private fun answerRestart(sdp: String) {
        val connection = pc ?: return
        val current = generation
        // مرشحات المسار الجديد تنتظر حتى يُضبط الوصف الجديد
        descriptionSent = false
        remoteDescriptionSet = false
        localCandidates.clear()
        refreshServersIfNeeded()
        withServers {
            if (current != generation || ended) return@withServers
            connection.setConfiguration(rtcConfiguration())
            val round = attempt
            connection.setRemoteDescription(sdpObserver(onSet = { error ->
                main.post {
                    if (current != generation || ended) return@post
                    remoteDescriptionApplied(current, error)
                    if (error == null) createAnswer(connection, current, round, restart = true)
                }
            }), SessionDescription(SessionDescription.Type.OFFER, sdp))
        }
    }

    // الفيديو (كاميرا اختيارية أثناء المكالمة، مباشرة بين الجوالين)

    private val relayVideoText
        get() = tr("الفيديو غير متاح الآن لأن الاتصال يمر عبر خادم ترحيل. المكالمة الصوتية مستمرة.", "Video is not available right now because the call is going through a relay server. The voice call continues.")

    fun toggleCamera() {
        if (isCameraOn) stopCamera(notify = true) else startCamera()
    }

    private fun startCamera() {
        if (!videoAvailable || isCameraOn || ended || phase != Phase.Connected) return
        if (isRelayed && !Config.video.relay) { videoNotice = relayVideoText; return }
        AppModel.requestCamera { granted ->
            if (granted) beginCapture()
            else videoNotice = tr("الكاميرا غير مفعّلة لتطبيق موجة. فعّلها من الإعدادات ← التطبيقات ← موجة ← الأذونات.", "The camera is not enabled for Mawja. Enable it in Settings > Apps > Mawja > Permissions.")
        }
    }

    /** يبدأ الالتقاط بدقة لا تتجاوز حد الخادم. WebRTC يخفض الدقة والمعدل تلقائيًا حسب سرعة الشبكة. */
    private fun beginCapture() {
        val transceiver = videoTransceiver ?: return
        if (ended || phase != Phase.Connected || isCameraOn) return
        isFrontCamera = true
        if (!openCamera()) {
            videoNotice = tr("تعذّر تشغيل الكاميرا.", "The camera could not be started.")
            return
        }
        transceiver.sender.setTrack(localVideoTrack, false)
        applyVideoLimits()
        clearPauses()
        videoNotice = ""
        isCameraOn = true
        videoUsed = true
        sendVideoState()
        // الفيديو يُشاهَد والجوال بعيد عن الأذن: مكبّر الصوت إن كان الصوت يخرج من سماعة الأذن
        if (!isSpeakerOn && CallAudio.onEarpiece()) toggleSpeaker()
        onChange?.invoke()
    }

    /** يفتح الكاميرا المختارة (الأمامية أولًا) */
    private fun openCamera(): Boolean {
        val factory = factory(context)
        val egl = eglBase ?: return false
        return runCatching {
            val enumerator = Camera2Enumerator(context)
            val name = enumerator.deviceNames.firstOrNull { enumerator.isFrontFacing(it) == isFrontCamera } ?: enumerator.deviceNames.firstOrNull() ?: return@runCatching false
            val source = videoSource ?: factory.createVideoSource(false).also { videoSource = it }
            val helper = textureHelper ?: SurfaceTextureHelper.create("MawjaCamera", egl.eglBaseContext).also { textureHelper = it }
            val camera = enumerator.createCapturer(name, cameraEvents) ?: return@runCatching false
            camera.initialize(helper, context.applicationContext, source.capturerObserver)
            val height = Config.video.maxHeight
            camera.startCapture(height * 16 / 9, height, Config.video.maxFps)
            capturer = camera
            isFrontCamera = enumerator.isFrontFacing(name)
            if (localVideoTrack == null) localVideoTrack = factory.createVideoTrack("video0", source)
            true
        }.getOrDefault(false)
    }

    /** تطبيق آخر أخذ الكاميرا أو أغلقها النظام: توقف مؤقت، وتعود عند الرجوع إلى موجة */
    private val cameraEvents = object : CameraVideoCapturer.CameraEventsHandler {
        override fun onCameraError(error: String?) = lost()
        override fun onCameraDisconnected() = lost()
        override fun onCameraFreezed(error: String?) = lost()
        override fun onCameraOpening(name: String?) {}
        override fun onFirstFrameAvailable() {}
        override fun onCameraClosed() {}
        private fun lost() { main.post { pauseCamera() } }
    }

    private fun pauseCamera() {
        if (!isCameraOn || ended || capturer == null) return
        releaseCapturer()
        setPause(VideoPause.System, true)
    }

    private fun setPause(reason: VideoPause, on: Boolean) {
        if (!isCameraOn || ended || (reason in videoPauses) == on) return
        val wasSending = videoPauses.isEmpty()
        if (on) videoPauses.add(reason) else videoPauses.remove(reason)
        videoNotice = when {
            VideoPause.Relay in videoPauses -> relayVideoText
            VideoPause.Weak in videoPauses -> weakVideoText
            else -> ""
        }
        val sending = videoPauses.isEmpty()
        if (sending == wasSending) return
        videoTransceiver?.sender?.setTrack(if (sending) localVideoTrack else null, false)
        if (sending) applyVideoLimits()
        sendVideoState()
    }

    /** تُرسل عند كل تغيّر، وبعد عودة أي طرف إلى الغرفة: ما أُرسل أثناء انقطاع الشبكة ضاع */
    private fun sendVideoState() {
        if (videoUsed) socket.send(jsonOf("type" to "video", "on" to (isCameraOn && videoPauses.isEmpty())))
    }

    private fun clearPauses() {
        videoPauses.clear()
        weakRetry?.let { main.removeCallbacks(it) }
        weakRetry = null
        weakDelay = 10_000L
        weakSamples = 0
        goodSamples = 0
    }

    private val weakVideoText
        get() = tr("الشبكة ضعيفة، فتوقف الفيديو مؤقتًا حفاظًا على الصوت. سيعود وحده عند تحسّنها.", "The network is weak, so video is paused to protect the audio. It will come back on its own when the network improves.")

    fun switchCamera() {
        if (!isCameraOn) return
        runCatching {
            capturer?.switchCamera(object : CameraVideoCapturer.CameraSwitchHandler {
                override fun onCameraSwitchDone(front: Boolean) { main.post { isFrontCamera = front } }
                override fun onCameraSwitchError(error: String?) {}
            })
        }
    }

    private fun stopCamera(notify: Boolean) {
        if (!isCameraOn) return
        isCameraOn = false
        clearPauses()
        videoNotice = ""
        videoTransceiver?.sender?.setTrack(null, false)
        releaseCapturer()
        if (notify) sendVideoState()
        onChange?.invoke()
    }

    private fun releaseCapturer() {
        val camera = capturer ?: return
        capturer = null
        runCatching { camera.stopCapture() }
        runCatching { camera.dispose() }
    }

    /** لم يعد شيء من التطبيق ظاهرًا، ولا حتى النافذة العائمة: الكاميرا تتوقف والصوت يستمر، وتعود الكاميرا مع العودة */
    fun appMovedToBackground() = pauseCamera()

    fun appReturned() {
        if (!isCameraOn || ended || capturer != null) return
        weakSamples = -4
        if (openCamera()) setPause(VideoPause.System, false)
    }

    /** سقف الفيديو من إعدادات الخادم، والصوت أولًا: أولوية أعلى لحزم الصوت، والفيديو يتنازل عن دقته ومعدله عند ضيق الشبكة */
    private fun applyVideoLimits() {
        runCatching {
            videoTransceiver?.sender?.let { sender ->
                val parameters = sender.parameters
                parameters.degradationPreference = RtpParameters.DegradationPreference.BALANCED
                val height = Config.video.maxHeight
                val bitrate = if (height >= 1080) 2_500_000 else if (height >= 720) 1_500_000 else if (height >= 480) 800_000 else 500_000
                parameters.encodings.forEach { encoding ->
                    encoding.maxBitrateBps = bitrate
                    encoding.maxFramerate = Config.video.maxFps
                }
                sender.parameters = parameters
            }
            pc?.senders?.firstOrNull { it.track()?.kind() == MediaStreamTrack.AUDIO_TRACK_KIND }?.let { sender ->
                val parameters = sender.parameters
                parameters.encodings.forEach { encoding ->
                    encoding.networkPriority = 3 // Priority.HIGH
                    encoding.bitratePriority = 4.0
                }
                sender.parameters = parameters
            }
        }
    }

    /**
     * يُستدعى مع كل قراءة للمسار (كل ثانيتين): يوقف الفيديو مؤقتًا إن تحوّل المسار إلى ترحيل غير مسموح للفيديو، أو ضاقت الشبكة
     * عن الصوت والفيديو معًا (التنقل بالسيارة مثلًا)، ويعيده وحده. قبل ذلك يخفض WebRTC الدقة والمعدل من نفسه.
     * السعة المقدَّرة وحدها لا تكفي: تبقى منخفضة طويلًا بعد عودة الشبكة والفيديو يصل سليمًا، فلا يتوقف إلا إن تضرر الصوت فعلًا.
     * [loss] نسبة ما ضاع من صوتي عند الطرف الآخر (0 إلى 1)، و[delay] زمن الذهاب والعودة بالثواني.
     */
    private fun enforceVideoPolicy(available: Double?, loss: Double, delay: Double) {
        if (!isCameraOn) return
        setPause(VideoPause.Relay, isRelayed && !Config.video.relay)
        if (available == null || videoPauses.isNotEmpty()) return
        if (available < 80_000 && (loss > 0.05 || delay > 0.8)) {
            goodSamples = 0
            weakSamples++
        } else {
            weakSamples = minOf(weakSamples, 0) // السالب مهلة بعد العودة، فلا تُمدَّد
            if (++goodSamples >= 15) weakDelay = 10_000L
        }
        if (weakSamples < 4) return
        setPause(VideoPause.Weak, true)
        // بلا فيديو لا يعرف WebRTC سعة الشبكة الجديدة، فنجرّب بعد 10 ثوانٍ ثم 20 ثم كل 30
        weakRetry = Runnable {
            weakSamples = -4
            goodSamples = 0
            setPause(VideoPause.Weak, false)
        }.also { main.postDelayed(it, weakDelay) }
        weakDelay = minOf(30_000L, weakDelay + 10_000L)
    }

    // المسار المختار فعلًا (بدون عناوين): للواجهة، ولتقرير مجمّع يُرسل للخادم

    /** يقرأ زوج المرشحات المختار فعلًا كل ثانيتين. توفّر الترحيل لا يعني استخدامه: الحكم لنوع المرشّح عند أحد الطرفين. */
    private fun startStats() {
        if (statsTimer != null) return
        statsTimer = object : Runnable {
            override fun run() {
                val connection = pc ?: return
                connection.getStats { report ->
                    val stats = report.statsMap
                    val pairID = stats.values.filter { it.type == "transport" }.firstNotNullOfOrNull { it.members["selectedCandidatePairId"] as? String }
                    val pair = pairID?.let { stats[it] } ?: return@getStats
                    val local = (pair.members["localCandidateId"] as? String)?.let { stats[it]?.members?.get("candidateType") as? String } ?: return@getStats
                    val remote = (pair.members["remoteCandidateId"] as? String)?.let { stats[it]?.members?.get("candidateType") as? String } ?: return@getStats
                    val available = (pair.members["availableOutgoingBitrate"] as? Number)?.toDouble()
                    val heard = stats.values.firstOrNull { it.type == "remote-inbound-rtp" && it.members["kind"] == "audio" }
                    val loss = (heard?.members?.get("fractionLost") as? Number)?.toDouble() ?: 0.0
                    val delay = (pair.members["currentRoundTripTime"] as? Number)?.toDouble() ?: 0.0
                    main.post {
                        if (pc !== connection || ended) return@post
                        val relayed = local == "relay" || remote == "relay"
                        // المكالمة تُبلَّغ مرة واحدة عند تأسيسها، ثم عند تغيّر المسار فقط. الخادم لا يعدّها مرتين.
                        if (!pathReported) {
                            pathReported = socket.isOpen // التنسيق منقطع الآن: يُرسل عند العودة
                            socket.send(jsonOf("type" to "report", "event" to "connected", "path" to if (relayed) "relay" else "direct"))
                        } else if (relayed != isRelayed) {
                            socket.send(jsonOf("type" to "report", "event" to "path", "path" to if (relayed) "relay" else "direct"))
                        }
                        if (relayed != isRelayed) isRelayed = relayed
                        enforceVideoPolicy(available, loss, delay)
                    }
                }
                main.postDelayed(this, 2000)
            }
        }.also { main.post(it) }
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
        cancel(levelTimer); levelTimer = null
        cancel(statsTimer); statsTimer = null
        cancel(restartDeadline); restartDeadline = null
        cancel(disconnectTimer); disconnectTimer = null
        cancelAttemptTimer()
        generation++ // استدعاءات الاتصال المغلق تُتجاهل
        clearPauses()
        if (isCameraOn) {
            isCameraOn = false
            releaseCapturer()
        }
        isRemoteVideoOn = false
        videoAvailable = false
        remoteVideoTrack = null
        videoTransceiver = null
        pc?.dispose()
        pc = null
    }

    private fun finish(message: String, notify: Boolean = false) {
        if (ended) return
        ended = true
        endedAt = System.currentTimeMillis()
        if (notify) socket.send(jsonOf("type" to "end"))
        closePeer()
        cancel(expiryTimer); expiryTimer = null
        serverWaiters.clear()
        servers = null // بيانات الترحيل المؤقتة لا تبقى بعد المكالمة
        val track = localVideoTrack
        localVideoTrack = null
        runCatching { track?.dispose() }
        runCatching { videoSource?.dispose() }
        videoSource = null
        runCatching { textureHelper?.dispose() }
        textureHelper = null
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

        /** سياق الرسم المشترك لمرمّزات الفيديو وعرضه. يُنشأ مع المصنع، ويبقى null إن كان الجهاز لا يدعمه فتبقى المكالمات صوتية. */
        var eglBase: EglBase? = null
            private set

        /** مصنع واحد للتطبيق كله، يُنشأ عند أول مكالمة */
        private fun factory(context: Context): PeerConnectionFactory {
            sharedFactory?.let { return it }
            val app = context.applicationContext
            PeerConnectionFactory.initialize(PeerConnectionFactory.InitializationOptions.builder(app).createInitializationOptions())
            val audio = JavaAudioDeviceModule.builder(app)
                .setUseHardwareAcousticEchoCanceler(true)
                .setUseHardwareNoiseSuppressor(true)
                .createAudioDeviceModule()
            val builder = PeerConnectionFactory.builder().setAudioDeviceModule(audio)
            // مرمّزات الفيديو بتسريع العتاد (MediaCodec) مع بديل برمجي. موجودة دائمًا ليسري تفعيل الفيديو من الخادم
            // على المكالمة التالية مباشرة، ولا يُستعمل منها شيء في مكالمة لم يُتَح فيها الفيديو.
            runCatching {
                val egl = EglBase.create()
                builder.setVideoEncoderFactory(DefaultVideoEncoderFactory(egl.eglBaseContext, true, true))
                    .setVideoDecoderFactory(DefaultVideoDecoderFactory(egl.eglBaseContext))
                eglBase = egl
            }
            return builder.createPeerConnectionFactory().also {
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
