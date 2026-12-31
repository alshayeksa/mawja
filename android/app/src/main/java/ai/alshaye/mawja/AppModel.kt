package ai.alshaye.mawja

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.os.Handler
import android.os.Looper
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import okhttp3.Call
import okhttp3.Callback
import okhttp3.Request
import okhttp3.Response
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException

/** دعوة واردة معروضة في شاشة المكالمة الواردة، تنتظر القبول أو الرفض */
data class IncomingInvite(val from: String, val name: String, val room: String)

/** رابط شخصي فُتح في التطبيق وينتظر تأكيد الإضافة */
data class PendingContact(val id: String, val name: String)

/**
 * حالة التطبيق: الهوية، جهات الاتصال، سجل المكالمات، قناة الدعوات مع الخادم، والمكالمة الحالية.
 * نسخة واحدة للتطبيق كله، وكل الحالة تُعدَّل على الخيط الرئيسي.
 * المرحلة الأولى: المكالمة الواردة تصل والتطبيق مفتوح (عبر القناة). الإشعارات والتطبيق مغلق في المرحلة التالية.
 */
object AppModel {
    enum class ChannelState { CONNECTING, ONLINE, OFFLINE }

    data class Outgoing(val to: String, val name: String)
    private data class Peer(val id: String, val name: String, val startedAt: Long)

    private lateinit var app: Context
    private lateinit var ringer: Ringer
    private val main = Handler(Looper.getMainLooper())

    var channelState by mutableStateOf(ChannelState.CONNECTING)
        private set

    private val contactsState = mutableStateOf(emptyList<Contact>())
    var contacts: List<Contact>
        get() = contactsState.value
        set(value) {
            contactsState.value = value
            LocalStore.save(value)
            Widgets.refresh(app) // الأسماء في الودجت تتبع جهات الاتصال
        }

    private val callsState = mutableStateOf(emptyList<CallRecord>())
    var calls: List<CallRecord>
        get() = callsState.value
        private set(value) {
            callsState.value = value
            LocalStore.saveCalls(value)
        }

    private val blockedState = mutableStateOf(emptyList<BlockedContact>())
    var blocked: List<BlockedContact>
        get() = blockedState.value
        private set(value) {
            blockedState.value = value
            LocalStore.saveBlocked(value)
        }

    private val displayNameState = mutableStateOf("")
    var displayName: String
        get() = displayNameState.value
        set(value) {
            displayNameState.value = value
            LocalStore.prefs.edit().putString("displayName", value).apply()
        }

    var incoming: IncomingInvite? by mutableStateOf(null)
        private set
    /** التطبيق مصغّر في نافذة عائمة فوق تطبيق آخر: تعرض الفيديو وحده */
    var isFloating by mutableStateOf(false)
    var call: CallSession? by mutableStateOf(null)
        private set
    var notice: String? by mutableStateOf(null)             // رسالة قصيرة للمستخدم (فشل دعوة، رفض...)
    var pendingContact: PendingContact? by mutableStateOf(null)
    /** ضُغط إشعار رسالة: تُفتح محادثة هذا المرسل */
    var chatToOpen: String? by mutableStateOf(null)
    var requiredUpdate: String? by mutableStateOf(null)     // تحديث إلزامي: يغطي التطبيق حتى يُحدَّث
        private set
    var servicePaused by mutableStateOf(false)              // أوقف صاحب التطبيق الخدمة من صفحة التحكم
        private set

    private val ringtoneState = mutableStateOf(Ringtone.MAWJA)
    var ringtone: Ringtone
        get() = ringtoneState.value
        set(value) {
            ringtoneState.value = value
            LocalStore.prefs.edit().putString(Ringtone.STORAGE_KEY, value.key).apply()
        }

    /** «متاح للحديث»: وقت انتهاء حالتي بالملّي ثانية، أو null إذا كانت مطفأة */
    var availableUntil: Long? by mutableStateOf(null)
        private set
    /** المتاحون من جهات اتصالي: المعرّف ووقت انتهاء حالته */
    var availableFriends: Map<String, Long> by mutableStateOf(emptyMap())
        private set
    /** نافذة جهات الاتصال مفتوحة: نسأل عن الجميع لا عن المفضّلين فقط */
    var watchingAllContacts = false
        set(value) {
            field = value
            if (value) refreshPresence()
        }

    lateinit var identity: Identity
        private set
    val personalLink get() = Config.personalLink(identity.id, displayName)

    /** الاسم مطلوب عند إرسال دعوة أو إضافة صديق (لا عند فتح التطبيق)، وأقله ثلاثة أحرف */
    val needsName get() = !isValidName(displayName)
    fun isValidName(name: String) = Config.cleanName(name).let { it.codePointCount(0, it.length) >= 3 }

    /** تضبطه الواجهة: يطلب إذن الميكروفون من المستخدم ويعيد النتيجة */
    var microphoneRequester: ((callback: (Boolean) -> Unit) -> Unit)? = null

    private var channel: JsonSocket? = null
    private val pendingMessages = ArrayDeque<JSONObject>()  // تنتظر اتصال القناة
    private var isActive = false
    private var statusPolling = false
    private var pushToken: String? = null

    /** اتصال طلبه المستخدم: مهلة التراجع، ثم الدعوة، ثم المكالمة. شاشة الاتصال تظهر منذ الضغطة. */
    var outgoing: Outgoing? by mutableStateOf(null)
        private set
    private var inviteTimer: Runnable? = null
    private var inviteSent = false            // انتهت المهلة وأُرسلت الدعوة
    private const val UNDO_MS = 2000L         // الإنهاء خلالها لا يصل الطرف الآخر منه شيء

    /** نافذة «الجديد» لم تُعرض بعد لهذا التحديث */
    var whatsNewPending by mutableStateOf(false)
        private set
    /** يُزاد مع كل تحديث فيه ما يستحق أن يعرفه المستخدم (ومعه نص WhatsNewSheet) */
    private const val WHATS_NEW_VERSION = 1
    private var outgoingRoom: String? = null
    private var currentPeer: Peer? = null
    private var ringTimeout: Runnable? = null
    private var widgetCall: Contact? = null   // ضغطة ودجت تنتظر اتصال القناة

    private var presenceLoop: Runnable? = null       // يسأل عن المتاحين كل 15 ثانية والتطبيق في الواجهة
    private var availableExpiry: Runnable? = null
    private var availableReply: Runnable? = null     // مهلة انتظار رد الخادم على «متاح للحديث»
    private var presenceQueue = ArrayDeque<List<String>>() // دفعات تنتظر دورها
    private var presencePending: List<String>? = null      // الدفعة التي ننتظر ردها (الرد لا يذكر المعرّفات المسؤول عنها)
    private var presenceTimeout: Runnable? = null

    private const val RING_MS = 45_000L
    private const val PRESENCE_CHUNK = 40             // حد الخادم لسؤال واحد
    const val MAX_FAVORITES = 4

    fun init(context: Context) {
        app = context.applicationContext
        LocalStore.init(app)
        prepareWhatsNew() // قبل أن يكتب التطبيق أي إعداد
        Appearance.init(app)
        ringer = Ringer(app)
        contactsState.value = LocalStore.loadContacts()
        callsState.value = LocalStore.loadCalls()
        blockedState.value = LocalStore.loadBlocked()
        displayNameState.value = LocalStore.prefs.getString("displayName", "") ?: ""
        ringtoneState.value = Ringtone.from(LocalStore.prefs.getString(Ringtone.STORAGE_KEY, null))
        availableUntil = LocalStore.prefs.getLong("availableUntil", 0).takeIf { it > System.currentTimeMillis() }
        scheduleAvailableExpiry()
        L10n.current = Lang.from(LocalStore.prefs.getString("language", null)) ?: Lang.deviceDefault
        identity = Identity.loadOrCreate()
        ChatCenter.init(app)
        ChatNotifications.init()
        ChatCenter.myID = { identity.id }
        // المحادثات ترسل على القناة إن كانت متصلة، وإلا تبقى رسائلها في الجوال ويُعاد إرسالها
        ChatCenter.transmit = { message ->
            val socket = channel
            if (channelState == ChannelState.ONLINE && socket != null) { socket.send(message); true } else { updateChannel(); false }
        }
        PushService.requestToken { setPushToken(it) }
    }

    /** تظهر مرة واحدة لمن حدّث التطبيق. من ثبّته لأول مرة (لا إعداد محفوظ) لا يحتاجها. */
    private fun prepareWhatsNew() {
        if (LocalStore.prefs.getInt("whatsNew", 0) >= WHATS_NEW_VERSION) return
        if (LocalStore.prefs.all.isNotEmpty()) whatsNewPending = true else whatsNewShown()
    }

    fun whatsNewShown() {
        whatsNewPending = false
        LocalStore.prefs.edit().putInt("whatsNew", WHATS_NEW_VERSION).apply()
    }

    fun toggleLanguage() {
        L10n.current = L10n.current.other
        LocalStore.prefs.edit().putString("language", L10n.current.code).apply()
    }

    // قناة المستخدم

    /** القناة مطلوبة والتطبيق في الواجهة، وأثناء أي مكالمة أو رنين (حتى في الخلفية) */
    private val needsChannel get() = isActive || incoming != null || call != null || outgoing != null

    /** التطبيق ظاهر للمستخدم */
    val inForeground get() = isActive

    fun activate() {
        isActive = true
        call?.appReturned()
        ChatNotifications.clearAll(app) // الرسائل تصل الآن عبر القناة
        checkStatus()
        updateChannel()
        startPresenceLoop()
    }

    fun deactivate() {
        isActive = false
        call?.appMovedToBackground() // الكاميرا لا تعمل بلا شاشة ظاهرة؛ الصوت يستمر
        presenceLoop?.let { main.removeCallbacks(it) }
        presenceLoop = null
        // رنين بدأ والتطبيق ظاهر ثم خرج المستخدم: يكمل بإشعار المكالمة الواردة
        incoming?.let { CallService.ring(app, it.name) }
        // في الخلفية لا توجد شاشة تعرض سبب انتهاء المكالمة، فننظف مباشرة
        if (call?.phase is CallSession.Phase.Ended) teardown() else updateChannel()
    }

    private fun updateChannel() {
        if (needsChannel) {
            if (channel == null) connectChannel()
        } else {
            channel?.close()
            channel = null
            channelState = ChannelState.OFFLINE
        }
    }

    private fun connectChannel() {
        if (servicePaused) {
            channelState = ChannelState.OFFLINE
            return
        }
        channelState = ChannelState.CONNECTING
        val socket = JsonSocket()
        channel = socket
        socket.onOpen = { socket.send(jsonOf("type" to "register", "key" to identity.key, "build" to BuildConfig.VERSION_CODE, "platform" to "android")) }
        socket.onMessage = { handleChannel(it) }
        socket.onClose = {
            if (channel === socket) {
                channel = null
                channelState = ChannelState.OFFLINE
                if (needsChannel) {
                    checkStatus() // قد يكون الانقطاع بسبب إيقاف الخدمة
                    main.postDelayed({ if (needsChannel && channel == null) connectChannel() }, 3000) // إعادة الاتصال بعد 3 ثوانٍ
                }
            }
        }
        socket.connect(Config.userChannelURL(identity.id))
    }

    /** يرسل الآن إن كانت القناة جاهزة، وإلا عند جاهزيتها */
    private fun send(message: JSONObject) {
        val socket = channel
        if (channelState == ChannelState.ONLINE && socket != null) {
            socket.send(message)
        } else {
            pendingMessages.addLast(message)
            if (pendingMessages.size > 8) pendingMessages.removeFirst()
            updateChannel()
        }
    }

    /** رمز إشعارات Firebase لهذا الجهاز: يُرسل للخادم ليوقظ التطبيق عند مكالمة واردة وهو مغلق */
    fun setPushToken(token: String) {
        pushToken = token
        sendPushToken()
    }

    private fun sendPushToken() {
        val token = pushToken ?: return
        val socket = channel
        if (channelState != ChannelState.ONLINE || socket == null) return
        socket.send(jsonOf("type" to "push-token", "token" to token, "platform" to "fcm"))
    }

    private fun handleChannel(message: JSONObject) {
        if (ChatCenter.handle(message)) return // رسائل المحادثات
        when (val type = message.string("type")) {
            "registered" -> {
                channelState = ChannelState.ONLINE
                sendPushToken()
                sendBlockedList()
                presencePending = null // اتصال جديد: لا رد منتظر من الاتصال السابق
                presenceQueue.clear()
                refreshPresence()
                ChatCenter.channelRegistered(contacts.map { it.id })
                widgetCall?.let { widgetCall = null; call(it) }
                val queued = pendingMessages.toList()
                pendingMessages.clear()
                queued.forEach { channel?.send(it) }
            }
            "rejected", "replaced" -> {
                isActive = false
                when (if (type == "rejected") message.string("reason") else null) {
                    // الخادم رفض هذه النسخة لأنها أقدم من المطلوب: نعرض شاشة التحديث ولا نعيد المحاولة
                    "update-required" -> {
                        if (requiredUpdate == null) requiredUpdate = Config.UPDATE_URL
                        checkStatus() // يجلب رابط المتجر الصحيح
                        return
                    }
                    // أوقف صاحب التطبيق هذا الحساب بعد بلاغات
                    "banned" -> {
                        notice = tr("أُوقف هذا الحساب لمخالفته شروط الاستخدام. للاستفسار راسل الدعم من صفحة «عن التطبيق».",
                                    "This account has been suspended for violating the terms of use. To ask about it, contact support from the About page.")
                        return
                    }
                }
                // هوية مستخدمة من جهاز آخر: لا نعيد المحاولة تلقائيًا
                notice = if (type == "replaced") tr("تم فتح حسابك على جهاز آخر، فتوقّف استقبال المكالمات على هذا الجهاز.", "Your account was opened on another device, so this device has stopped receiving calls.")
                else tr("تعذّر تسجيل هذا الجهاز في الخدمة. يُرجى المحاولة لاحقًا.", "This device could not be registered with the service. Please try again later.")
            }
            "invite" -> {
                val from = message.string("from") ?: return
                val room = message.string("room") ?: return
                incomingInvite(from, message.string("name"), room)
            }
            "hello" -> {
                // من أضافك عبر رابطك يُحفظ عندك تلقائيًا (إضافة متبادلة)
                val from = message.string("from") ?: return
                if (!Config.isValidID(from) || from == identity.id || isBlocked(from) || contacts.any { it.id == from }) return
                val name = Config.cleanName(message.string("name") ?: "")
                val contact = Contact(from, name.ifEmpty { tr("صديق جديد", "New friend") }, viaLink = true)
                contacts = contacts + contact
                notice = tr("أضافك ${contact.name} عبر رابط دعوتك، وأُضيف إلى جهات اتصالك.", "${contact.name} added you through your invite link and is now in your contacts.")
            }
            "cancelled" -> incoming?.let { if (it.room == message.string("room")) missed(it) }
            "account-deleted" -> finishDeletingData()
            "available" -> {
                // رد الخادم: وقت انتهاء حالتي بالملّي ثانية، أو 0 إذا أُطفئت
                availableReply?.let { main.removeCallbacks(it) }
                availableReply = null
                val until = message.optLong("until", 0)
                saveAvailableUntil(if (until > 0) until else null)
            }
            "presence" -> {
                // الرد يذكر المتاحين فقط: من سألنا عنه في هذه الدفعة ولم يُذكر فهو غير متاح
                presenceTimeout?.let { main.removeCallbacks(it) }
                val friends = availableFriends.toMutableMap()
                presencePending?.forEach { friends.remove(it) }
                val list = message.optJSONArray("available")
                if (list != null) for (index in 0 until list.length()) {
                    val entry = list.optJSONObject(index) ?: continue
                    val id = entry.string("id") ?: continue
                    friends[id] = entry.optLong("until", 0)
                }
                presencePending = null
                if (friends != availableFriends) availableFriends = friends
                sendNextPresence()
            }
            "invite-sent" -> {
                val room = message.string("room") ?: return
                val to = message.string("to") ?: return
                val pending = outgoing
                if (pending == null || !inviteSent || pending.to != to || call != null) {
                    // أنهى المستخدم الاتصال قبل وصول الرد: نلغي الرنين عند الطرف الآخر
                    send(jsonOf("type" to "cancel", "to" to to, "room" to room))
                    return
                }
                outgoingRoom = room
                startCall(CallSession.Role.HOST, room, pending.to, pending.name)
                startRingTimeout()
            }
            "invite-failed" -> {
                if (outgoing == null || !inviteSent || call != null) return
                teardown()
                notice = when (message.string("reason")) {
                    "offline" -> tr("الطرف الآخر غير متاح حاليًا. يُرجى المحاولة لاحقًا.", "They are not available right now. Please try again later.")
                    "not-found" -> tr("هذا الحساب لم يعد موجودًا. اطلب من صديقك رابط دعوة جديدًا.", "This account no longer exists. Ask your friend for a new invite link.")
                    "rate-limited" -> tr("محاولات اتصال كثيرة خلال وقت قصير. يُرجى الانتظار قليلًا ثم المحاولة.", "Too many call attempts in a short time. Please wait a moment and try again.")
                    else -> tr("تعذّر إجراء المكالمة. يُرجى المحاولة مرة أخرى.", "The call could not be placed. Please try again.")
                }
            }
            "declined" -> {
                val room = message.string("room") ?: return
                if (room != outgoingRoom) return
                val reason = message.string("reason")
                outgoingRoom = null // رُفضت، فلا نرسل إلغاء
                teardown()
                notice = when (reason) {
                    "busy" -> tr("الطرف الآخر في مكالمة أخرى حاليًا.", "They are on another call right now.")
                    "mic" -> tr("تعذّر بدء المكالمة لأن الميكروفون غير مفعّل لدى الطرف الآخر.", "The call could not start because the microphone is not enabled on their device.")
                    else -> tr("لم يقبل الطرف الآخر المكالمة.", "They did not accept the call.")
                }
            }
        }
    }

    // المكالمات الواردة

    private val isBusy get() = call != null || incoming != null || outgoing != null

    /** دعوة وصلت عبر القناة أو بإشعار Firebase (حتى والتطبيق مغلق) */
    fun incomingInvite(from: String, sentName: String?, room: String) {
        if (!Config.isValidID(from) || !Config.isValidID(room) || isBlocked(from)) return
        if (incoming?.room == room || outgoingRoom == room) return // الدعوة نفسها وصلت مرتين
        if (isBusy) {
            send(jsonOf("type" to "decline", "to" to from, "room" to room, "reason" to "busy"))
        } else {
            presentIncoming(from, sentName, room)
        }
    }

    private fun presentIncoming(from: String, sentName: String?, room: String) {
        val invite = IncomingInvite(from, resolvedName(from, sentName), room)
        incoming = invite
        updateChannel() // لاستقبال الإلغاء وإرسال الرفض
        // التطبيق ليس ظاهرًا: إشعار مكالمة واردة (وشاشة كاملة فوق القفل)، وخدمة تُبقي الرنين حيًّا
        if (!isActive) CallService.ring(app, invite.name)
        ringer.startRing()
        startRingTimeout()
    }

    /** الاسم المحفوظ عندنا أوثق من الاسم الذي يرسله المتصل */
    private fun resolvedName(id: String, sent: String?): String {
        contacts.firstOrNull { it.id == id }?.let { return it.name }
        return Config.cleanName(sent ?: "").ifEmpty { tr("متصل غير محفوظ", "Unknown caller") }
    }

    private fun missed(invite: IncomingInvite) {
        if (incoming != invite) return
        incoming = null
        cancelRingTimeout()
        ringer.stop()
        CallService.stop(app)
        if (!isActive) CallService.notifyMissed(app, invite.name)
        log(CallRecord(contactID = invite.from, name = invite.name, date = System.currentTimeMillis(), outgoing = false, answered = false, duration = 0))
        updateChannel()
    }

    /** زر القبول في شاشة المكالمة الواردة */
    fun answer() {
        val invite = incoming ?: return
        ringer.stop()
        requestMicrophone { granted ->
            if (incoming != invite) return@requestMicrophone // أُلغيت أثناء طلب الإذن
            if (!granted) {
                send(jsonOf("type" to "decline", "to" to invite.from, "room" to invite.room, "reason" to "mic"))
                missed(invite)
                notice = micDeniedText
                return@requestMicrophone
            }
            incoming = null
            cancelRingTimeout()
            // من يتصل بك يُحفظ تلقائيًا لتتمكن من معاودة الاتصال به
            if (contacts.none { it.id == invite.from }) contacts = contacts + Contact(invite.from, invite.name)
            startCall(CallSession.Role.GUEST, invite.room, invite.from, invite.name)
        }
    }

    /** زر الرفض في شاشة المكالمة الواردة */
    fun decline() {
        val invite = incoming ?: return
        send(jsonOf("type" to "decline", "to" to invite.from, "room" to invite.room))
        incoming = null
        cancelRingTimeout()
        ringer.stop()
        CallService.stop(app)
        updateChannel()
    }

    // المكالمات الصادرة

    fun call(contact: Contact) {
        if (isBusy || servicePaused) return
        if (isBlocked(contact.id)) {
            notice = tr("هذا الشخص محظور. ألغِ الحظر من «الإعدادات» ← «المحظورون» لتتمكن من الاتصال به.", "This person is blocked. Unblock them from Settings > Blocked to call them.")
            return
        }
        if (channelState != ChannelState.ONLINE) {
            notice = tr("لا يوجد اتصال بالخدمة حاليًا. تحقق من اتصالك بالإنترنت ثم حاول مرة أخرى.", "Not connected to the service right now. Check your internet connection and try again.")
            return
        }
        requestMicrophone { granted ->
            if (isBusy) return@requestMicrophone
            if (!granted) {
                notice = micDeniedText
                return@requestMicrophone
            }
            outgoing = Outgoing(contact.id, contact.name)
            // الخدمة تبدأ والتطبيق ظاهر: النظام لا يسمح ببدئها إن خرج المستخدم خلال المهلة
            CallService.start(app, contact.name)
            // مهلة للتراجع عن ضغطة بالخطأ: الدعوة لا تخرج من الجوال قبل انتهائها
            inviteSent = false
            cancelInviteTimer()
            inviteTimer = Runnable {
                inviteTimer = null
                inviteSent = true
                send(jsonOf("type" to "invite", "to" to contact.id, "name" to Config.cleanName(displayName)))
            }.also { main.postDelayed(it, UNDO_MS) }
        }
    }

    /** ضغطة على شخص في الودجت: يتصل فور جاهزية القناة */
    fun callFromWidget(id: String) {
        val contact = contacts.firstOrNull { it.id == id } ?: return
        if (channelState == ChannelState.ONLINE) call(contact) else { widgetCall = contact; updateChannel() }
    }

    /** اتصال من سجل المكالمات، حتى لو حُذفت جهة الاتصال */
    fun call(record: CallRecord) {
        call(contacts.firstOrNull { it.id == record.contactID } ?: Contact(record.contactID, record.name))
    }

    // سير المكالمة

    private fun startCall(role: CallSession.Role, room: String, peerID: String, peerName: String) {
        val session = CallSession(app, role, room, peerName, identity)
        call = session
        currentPeer = Peer(peerID, peerName, System.currentTimeMillis())
        session.onChange = { callChanged(session) }
        CallAudio.start(app)
        CallService.start(app, peerName)
        if (role == CallSession.Role.HOST) ringer.startRingback() // نغمة الانتظار إلى أن يرد الطرف الآخر
        session.start()
    }

    private fun callChanged(session: CallSession) {
        if (call !== session) return
        if (session.phase != CallSession.Phase.Ringing) ringer.stop()
        if (session.phase == CallSession.Phase.Connected) cancelRingTimeout()
        if (session.phase is CallSession.Phase.Ended) {
            releaseCallResources()
            // في الخلفية لا توجد شاشة تعرض سبب الانتهاء، فننظف مباشرة
            if (!isActive) teardown()
        }
    }

    /** لا رد خلال 45 ثانية: ينتهي الرنين عند الطرفين */
    private fun startRingTimeout() {
        cancelRingTimeout()
        ringTimeout = Runnable {
            val invite = incoming
            if (invite != null) {
                missed(invite)
            } else if (call?.phase == CallSession.Phase.Ringing) {
                teardown()
                notice = tr("لم يرد الطرف الآخر على المكالمة.", "They did not answer the call.")
            }
        }.also { main.postDelayed(it, RING_MS) }
    }

    private fun cancelInviteTimer() {
        inviteTimer?.let { main.removeCallbacks(it) }
        inviteTimer = null
    }

    private fun cancelRingTimeout() {
        ringTimeout?.let { main.removeCallbacks(it) }
        ringTimeout = null
    }

    /** زر الإنهاء أو الإغلاق في شاشة المكالمة، وزر الإنهاء في إشعار المكالمة */
    fun hangUp() {
        teardown()
    }

    private fun releaseCallResources() {
        ringer.stop()
        CallAudio.stop()
        CallService.stop(app)
    }

    private fun teardown() {
        cancelRingTimeout()
        cancelInviteTimer()
        inviteSent = false
        releaseCallResources()
        call?.let { session ->
            val pending = outgoing
            val room = outgoingRoom
            if (session.phase == CallSession.Phase.Ringing && pending != null && room != null) {
                send(jsonOf("type" to "cancel", "to" to pending.to, "room" to room))
            }
            session.onChange = null
            session.hangUp()
            currentPeer?.let { peer ->
                val connectedAt = session.connectedAt
                val duration = if (connectedAt != null) ((session.endedAt ?: System.currentTimeMillis()) - connectedAt) / 1000 else 0
                log(CallRecord(contactID = peer.id, name = peer.name, date = peer.startedAt, outgoing = session.role == CallSession.Role.HOST,
                               answered = connectedAt != null, duration = duration.toInt().coerceAtLeast(0)))
            }
        }
        call = null
        currentPeer = null
        outgoing = null
        outgoingRoom = null
        updateChannel()
    }

    // سجل المكالمات

    private fun log(record: CallRecord) {
        calls = (listOf(record) + calls).take(LocalStore.MAX_RECORDS)
    }

    fun lastCall(contactID: String): CallRecord? = calls.firstOrNull { it.contactID == contactID }

    fun clearCalls() {
        calls = emptyList()
    }

    // جهات الاتصال

    /** يفتح بطاقة الإضافة لرابط شخصي. يعيد false إذا كان النص غير صالح. */
    fun openLink(text: String): Boolean {
        val (id, name) = Config.parseLink(text) ?: return false
        if (id == identity.id) return false
        pendingContact = PendingContact(id, name)
        return true
    }

    /** يحفظ جهة الاتصال، ويعرّف صاحب الرابط بنا ليحفظنا عنده (إضافة متبادلة) */
    fun confirmAdd(pending: PendingContact, name: String) {
        val finalName = Config.cleanName(name).ifEmpty { tr("جهة اتصال", "Contact") }
        contacts = if (contacts.any { it.id == pending.id }) {
            contacts.map { if (it.id == pending.id) it.copy(name = finalName, viaLink = false) else it }
        } else {
            contacts + Contact(pending.id, finalName)
        }
        send(jsonOf("type" to "hello", "to" to pending.id, "name" to Config.cleanName(displayName)))
        pendingContact = null
    }

    /** تعديل اسم جهة اتصال محفوظة */
    fun rename(contact: Contact, name: String) {
        val clean = Config.cleanName(name)
        if (clean.isEmpty()) return
        contacts = contacts.map { if (it.id == contact.id) it.copy(name = clean) else it }
    }

    fun delete(contact: Contact) {
        contacts = contacts.filter { it.id != contact.id }
    }

    /** اسم طرف المحادثة: المحفوظ في جهات الاتصال، وإلا «غير محفوظ» */
    fun chatName(id: String) = contacts.firstOrNull { it.id == id }?.name ?: tr("غير محفوظ", "Not in contacts")

    // المفضّلة

    val favorites: List<Contact> get() = contacts.filter { it.favorite }.take(MAX_FAVORITES)

    /** يضيف إلى المفضّلة أو يزيل منها. يعيد false إذا كانت المفضّلة ممتلئة. */
    fun toggleFavorite(contact: Contact): Boolean {
        val current = contacts.firstOrNull { it.id == contact.id } ?: return true
        if (current.favorite) {
            contacts = contacts.map { if (it.id == contact.id) it.copy(favorite = false) else it }
            return true
        }
        if (favorites.size >= MAX_FAVORITES) return false
        contacts = contacts.map { if (it.id == contact.id) it.copy(favorite = true) else it }
        refreshPresence()
        return true
    }

    /** السطر الصغير تحت الاسم: آخر مكالمة، أو كيف أُضيف */
    fun subtitle(contact: Contact, summary: (CallRecord) -> String): String {
        lastCall(contact.id)?.let { return summary(it) }
        return if (contact.viaLink) tr("أضافك عبر رابطك", "Added you via your link") else ""
    }

    // متاح للحديث

    val isAvailable get() = (availableUntil ?: 0) > System.currentTimeMillis()

    fun isAvailable(contact: Contact) = (availableFriends[contact.id] ?: 0) > System.currentTimeMillis()

    private fun saveAvailableUntil(until: Long?) {
        availableUntil = until
        LocalStore.prefs.edit().putLong("availableUntil", until ?: 0).apply()
        scheduleAvailableExpiry()
    }

    /** يشغّل «متاح للحديث» نصف ساعة أو يطفئه. الحالة تتغير عند رد الخادم. */
    fun toggleAvailable() {
        val socket = channel
        if (channelState != ChannelState.ONLINE || socket == null) {
            notice = tr("لا يوجد اتصال بالخدمة حاليًا. تحقق من اتصالك بالإنترنت ثم حاول مرة أخرى.", "Not connected to the service right now. Check your internet connection and try again.")
            return
        }
        socket.send(jsonOf("type" to "available", "on" to !isAvailable))
        availableReply?.let { main.removeCallbacks(it) }
        availableReply = Runnable {
            availableReply = null
            notice = tr("تعذّر تغيير حالة «متاح للحديث» الآن. يُرجى المحاولة لاحقًا.", "Could not change “Available to talk” right now. Please try again later.")
        }.also { main.postDelayed(it, 6000) }
    }

    /** عند انتهاء نصف الساعة تنطفئ الحالة في الواجهة (الخادم يتجاهلها من نفسه) */
    private fun scheduleAvailableExpiry() {
        availableExpiry?.let { main.removeCallbacks(it) }
        availableExpiry = null
        val until = availableUntil ?: return
        availableExpiry = Runnable { availableUntil = null }.also { main.postDelayed(it, (until - System.currentTimeMillis()).coerceAtLeast(0)) }
    }

    /**
     * يسأل الخادم عن المتاحين: المفضّلون في الشاشة الرئيسية، وكل جهات الاتصال ما دامت نافذتها مفتوحة.
     * الأسئلة على دفعات، واحدة بعد رد الأخرى، ليُعرف أي دفعة يخصها كل رد.
     */
    fun refreshPresence() {
        val ids = (if (watchingAllContacts) contacts else favorites).map { it.id }
        if (ids.isEmpty()) {
            if (availableFriends.isNotEmpty()) availableFriends = emptyMap()
            return
        }
        if (channelState != ChannelState.ONLINE || presencePending != null) return // جولة سابقة لم تنتهِ
        presenceQueue = ArrayDeque(ids.chunked(PRESENCE_CHUNK))
        sendNextPresence()
    }

    private fun sendNextPresence() {
        val socket = channel
        if (presencePending != null || presenceQueue.isEmpty() || channelState != ChannelState.ONLINE || socket == null) return
        val ids = presenceQueue.removeFirst()
        presencePending = ids
        socket.send(jsonOf("type" to "presence", "ids" to JSONArray(ids)))
        // إن لم يصل رد (انقطاع أو تجاوز حد الأسئلة) تُلغى الجولة لتبدأ التالية من جديد
        presenceTimeout?.let { main.removeCallbacks(it) }
        presenceTimeout = Runnable {
            presencePending = null
            presenceQueue.clear()
        }.also { main.postDelayed(it, 5000) }
    }

    private fun startPresenceLoop() {
        if (presenceLoop != null) return
        presenceLoop = object : Runnable {
            override fun run() {
                refreshPresence()
                main.postDelayed(this, 15_000)
            }
        }.also { main.post(it) }
    }

    // الحظر

    fun isBlocked(id: String) = blocked.any { it.id == id }

    /** يحظر شخصًا: يُحذف من جهات الاتصال، ويمنع الخادم وصول مكالماته وإضافاته */
    fun block(id: String, name: String) {
        if (id == identity.id || isBlocked(id)) return
        if (blocked.size >= 100) {
            notice = tr("بلغت الحد الأقصى لقائمة الحظر (100). ألغِ حظر أحدهم أولًا.", "The block list is full (100). Unblock someone first.")
            return
        }
        val wasContact = contacts.any { it.id == id }
        contacts = contacts.filter { it.id != id }
        blocked = blocked + BlockedContact(id, name, wasContact)
        sendBlockedList()
    }

    fun unblock(person: BlockedContact) {
        blocked = blocked.filter { it.id != person.id }
        if (person.wasContact && contacts.none { it.id == person.id }) contacts = contacts + Contact(person.id, person.name)
        sendBlockedList()
    }

    /** الجوال هو المرجع: تُرسل القائمة كاملة بعد كل تسجيل وكل تغيير. إن لم تكن القناة متصلة تُرسل عند اتصالها. */
    private fun sendBlockedList() {
        val socket = channel
        if (channelState != ChannelState.ONLINE || socket == null) {
            updateChannel()
            return
        }
        socket.send(jsonOf("type" to "blocked", "ids" to JSONArray(blocked.map { it.id })))
    }

    // حذف بياناتي

    /** يطلب من الخادم حذف المعرّف وبصمة المفتاح. القناة مسجّلة بالمفتاح، فالملكية مثبتة. */
    fun deleteMyData() {
        if (isBusy) return
        val socket = channel
        if (channelState != ChannelState.ONLINE || socket == null) {
            notice = tr("يتطلب حذف بياناتك اتصالًا بالخدمة. تحقق من اتصالك بالإنترنت ثم حاول مرة أخرى.", "Deleting your data requires a connection to the service. Check your internet connection and try again.")
            return
        }
        socket.send(jsonOf("type" to "delete-account"))
    }

    /** بعد تأكيد الخادم: نمحو كل شيء من الجوال ونبدأ بهوية جديدة */
    private fun finishDeletingData() {
        channel?.close()
        channel = null
        channelState = ChannelState.OFFLINE
        pendingMessages.clear()
        contacts = emptyList()
        calls = emptyList()
        blocked = emptyList()
        displayName = ""
        saveAvailableUntil(null)
        availableFriends = emptyMap()
        ChatCenter.deleteEverything()
        ChatKeys.reset()
        identity = Identity.reset()
        updateChannel() // تسجيل الهوية الجديدة
        notice = tr("تم حذف بياناتك من هذا الجوال ومن الخادم، وبدأ التطبيق بمعرّف جديد.", "Your data has been deleted from this phone and from the server, and the app has started with a new identifier.")
    }

    // حالة الخدمة والتحديث الإلزامي

    /**
     * يسأل الخادم عن حالة الخدمة وأقل رقم بناء مسموح. إذا تعذّر الوصول للخادم لا يُحجب التطبيق.
     * أرقام بناء أندرويد مستقلة عن الآيفون، فيقرأ التطبيق minBuildAndroid و urlAndroid لا minBuild.
     */
    fun checkStatus() {
        val request = Request.Builder().url(Config.UPDATE_URL).header("Accept", "application/json").build()
        JsonSocket.client.newCall(request).enqueue(object : Callback {
            override fun onFailure(call: Call, e: IOException) {}
            override fun onResponse(call: Call, response: Response) {
                val info = response.use { runCatching { JSONObject(it.body.string()) }.getOrNull() } ?: return
                if (!info.has("serviceOn") && !info.has("minBuild")) return
                Config.saveIceServers(info.optJSONArray("iceServers"))
                Config.saveVideo(info.optJSONObject("video"))
                val minBuild = info.optInt("minBuildAndroid", 0)
                val link = info.string("urlAndroid")?.takeIf { it.isNotEmpty() } ?: Config.UPDATE_URL
                val serviceOn = info.optBoolean("serviceOn", true)
                main.post {
                    requiredUpdate = if (BuildConfig.VERSION_CODE < minBuild) link else null
                    applyService(paused = !serviceOn)
                }
            }
        })
    }

    private fun applyService(paused: Boolean) {
        val wasPaused = servicePaused
        servicePaused = paused
        if (paused) {
            // لا اتصال بالخادم أثناء التوقف، ونسأل كل 20 ثانية حتى تعود الخدمة
            channel?.close()
            channel = null
            channelState = ChannelState.OFFLINE
            startStatusPolling()
        } else if (wasPaused) {
            updateChannel()
        }
    }

    private fun startStatusPolling() {
        if (statusPolling) return
        statusPolling = true
        main.postDelayed(object : Runnable {
            override fun run() {
                if (!servicePaused) {
                    statusPolling = false
                    return
                }
                if (isActive) checkStatus()
                main.postDelayed(this, 20_000)
            }
        }, 20_000)
    }

    // الميكروفون

    private val micDeniedText
        get() = tr("يحتاج موجة إلى الميكروفون لإجراء المكالمات. فعّله من الإعدادات ← التطبيقات ← موجة ← الأذونات.", "Mawja needs the microphone to make calls. Enable it in Settings > Apps > Mawja > Permissions.")

    /** إذن الكاميرا يُطلب عند أول ضغطة على زر الكاميرا في مكالمة، لا قبلها */
    var cameraRequester: (((Boolean) -> Unit) -> Unit)? = null

    fun requestCamera(completion: (Boolean) -> Unit) {
        if (app.checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) return completion(true)
        val requester = cameraRequester
        if (requester != null) requester(completion) else completion(false)
    }

    private fun requestMicrophone(completion: (Boolean) -> Unit) {
        if (app.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
            completion(true)
            return
        }
        val requester = microphoneRequester
        if (requester != null) requester(completion) else completion(false)
    }
}
