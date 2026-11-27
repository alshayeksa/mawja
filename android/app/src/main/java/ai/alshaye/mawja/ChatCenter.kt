package ai.alshaye.mawja

import android.content.Context
import android.os.Handler
import android.os.Looper
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.security.KeyPair
import java.util.Base64

/** رسالة في محادثة، محفوظة في الجوال فقط */
data class ChatMessage(
    val id: String,
    val mine: Boolean,
    val text: String,
    val date: Long,
    val state: State,
    val replyTo: String? = null,
    /** وصلت ولم يستطع هذا الجوال فكّها (مفتاح تغيّر) */
    val unreadable: Boolean = false,
    /** تفاعلي وتفاعل الطرف الآخر برمز على هذه الرسالة */
    val reactionMine: String? = null,
    val reactionTheirs: String? = null,
    /** حذفها مرسلها عند الطرفين */
    val deleted: Boolean = false,
    /** سطر تنبيه من التطبيق لا رسالة (مثل تغيّر مفتاح تشفير الطرف الآخر) */
    val note: String? = null,
) {
    enum class State { PENDING, SENT, DELIVERED, READ, FAILED }

    fun toJson(): JSONObject = JSONObject().put("id", id).put("mine", mine).put("text", text).put("date", date).put("state", state.name)
        .put("replyTo", replyTo).put("unreadable", unreadable).put("reactionMine", reactionMine).put("reactionTheirs", reactionTheirs)
        .put("deleted", deleted).put("note", note)

    companion object {
        fun from(json: JSONObject) = ChatMessage(
            json.getString("id"), json.getBoolean("mine"), json.optString("text"), json.getLong("date"),
            runCatching { State.valueOf(json.getString("state")) }.getOrDefault(State.READ),
            json.string("replyTo"), json.optBoolean("unreadable"), json.string("reactionMine"), json.string("reactionTheirs"),
            json.optBoolean("deleted"), json.string("note"),
        )
    }
}

/** موافقة المستخدم على شروط المحادثة، محفوظة في الجوال. رفع الإصدار يطلب الموافقة من جديد. */
object ChatTerms {
    private const val KEY = "chat.termsAccepted"
    private const val VERSION = 1

    val accepted get() = LocalStore.prefs.getInt(KEY, 0) >= VERSION
    fun accept() = LocalStore.prefs.edit().putInt(KEY, VERSION).apply()
}

/** مفتاح تشفير المحادثات لهذا الجهاز: يُحفظ مشفّرًا بمفتاح Android Keystore، ويُنشأ عند أول استخدام */
object ChatKeys {
    private const val KEY = "chat.key"
    private var cached: KeyPair? = null

    val device: KeyPair
        get() = cached ?: load().also { cached = it }

    val publicKey: String get() = ChatCrypto.b64(ChatCrypto.x963(device.public))

    private fun load(): KeyPair {
        LocalStore.prefs.getString(KEY, null)?.let(SecretBox::open)?.let { saved ->
            runCatching {
                val json = JSONObject(saved)
                val private = ChatCrypto.privateKeyFromPkcs8(Base64.getDecoder().decode(json.getString("private")))
                val public = ChatCrypto.publicKey(ChatCrypto.unb64(json.getString("public"))!!)
                return KeyPair(public, private)
            }
        }
        val pair = ChatCrypto.newKeyPair()
        val json = JSONObject().put("private", Base64.getEncoder().encodeToString(pair.private.encoded)).put("public", ChatCrypto.b64(ChatCrypto.x963(pair.public)))
        LocalStore.prefs.edit().putString(KEY, SecretBox.seal(json.toString())).apply()
        return pair
    }

    /** بعد «حذف بياناتي»: مفتاح جديد، فلا تُفك به رسائل الهوية السابقة */
    fun reset() {
        LocalStore.prefs.edit().remove(KEY).apply()
        cached = null
    }
}

/**
 * المحادثات النصية: التخزين في الجوال، التشفير، والإرسال والاستقبال عبر قناة المستخدم.
 * AppModel يمرّر لها رسائل القناة. البروتوكول في PROTOCOL.md (القسم 6). كل شيء على الخيط الرئيسي.
 */
object ChatCenter {
    private class PendingControl(val id: String, val peer: String, val json: String, val silent: Boolean)

    private val main = Handler(Looper.getMainLooper())
    private lateinit var folder: File

    /** المحادثات بمعرّف الطرف الآخر، والرسائل مرتبة زمنيًا */
    var conversations: Map<String, List<ChatMessage>> by mutableStateOf(emptyMap())
        private set
    /** من يكتب الآن */
    var typing: Set<String> by mutableStateOf(emptySet())
        private set
    /** مفاتيح الأطراف العامة: من نشر مفتاحًا يملك نسخة تدعم المحادثات */
    private var keys: Map<String, String> by mutableStateOf(emptyMap())

    /** المحادثة المفتوحة أمام المستخدم، لتُعلَّم رسائلها مقروءة فور وصولها */
    var openPeer: String? = null
        set(value) {
            field = value
            if (value != null) markRead(value)
        }

    private val readReceiptsState = mutableStateOf(true)
    /** إشعارات القراءة: إن أُطفئت لا يعرف الطرف الآخر أنني قرأت رسالته (يرى «وصلت» فقط) */
    var readReceipts: Boolean
        get() = readReceiptsState.value
        set(value) {
            readReceiptsState.value = value
            LocalStore.prefs.edit().putBoolean("chat.readReceipts", value).apply()
        }

    /** هل تشفير هذا الجهاز يطابق المواصفة. إن لم يطابق تُعطَّل المحادثات بدل إرسال ما لا يُفك. */
    val available: Boolean by lazy { ChatCrypto.selfTest() }

    // يربطها AppModel
    var transmit: (JSONObject) -> Boolean = { false }   // يرسل على القناة إن كانت متصلة، ويعيد false إن لم تكن
    var myID: () -> String = { "" }

    private var controls = mutableListOf<PendingControl>()
    private val relayed = mutableMapOf<String, Long>()       // مُرّرت لتطبيق متصل وننتظر تأكيد استلامها
    private val typingExpiry = mutableMapOf<String, Runnable>()
    private var lastTypingSent = 0L
    private var retryLoop: Runnable? = null

    fun init(context: Context) {
        folder = File(context.filesDir, "chats").apply { mkdirs() }
        val loaded = mutableMapOf<String, List<ChatMessage>>()
        folder.listFiles { file -> file.extension == "json" }?.forEach { file ->
            runCatching {
                val array = JSONArray(file.readText())
                val list = (0 until array.length()).map { ChatMessage.from(array.getJSONObject(it)) }
                if (list.isNotEmpty()) loaded[file.nameWithoutExtension] = list
            }
        }
        conversations = loaded
        readReceiptsState.value = LocalStore.prefs.getBoolean("chat.readReceipts", true)
        keys = runCatching {
            val json = JSONObject(LocalStore.prefs.getString("chat.keys", "{}") ?: "{}")
            json.keys().asSequence().associateWith { json.getString(it) }
        }.getOrDefault(emptyMap())
        controls = runCatching {
            val array = JSONArray(LocalStore.prefs.getString("chat.controls", "[]"))
            (0 until array.length()).map { array.getJSONObject(it) }
                .map { PendingControl(it.getString("id"), it.getString("peer"), it.getString("json"), it.optBoolean("silent")) }.toMutableList()
        }.getOrDefault(mutableListOf())
    }

    // القراءة للواجهة

    fun messages(peer: String): List<ChatMessage> = conversations[peer] ?: emptyList()

    fun unread(peer: String) = messages(peer).count { !it.mine && it.state != ChatMessage.State.READ && it.note == null }

    /** آخر رسالة حقيقية (لا سطر تنبيه) لعرضها في قائمة المحادثات */
    fun lastMessage(peer: String): ChatMessage? = messages(peer).lastOrNull { it.note == null } ?: messages(peer).lastOrNull()

    val totalUnread get() = conversations.keys.sumOf { unread(it) }

    /** المحادثات مرتبة بآخر رسالة */
    val peers: List<String> get() = conversations.filter { it.value.isNotEmpty() }.entries.sortedByDescending { it.value.last().date }.map { it.key }

    /** هل يملك الطرف الآخر نسخة تدعم المحادثات (نشر مفتاحًا) */
    fun canMessage(peer: String) = keys.containsKey(peer)

    // القناة

    /** بعد كل تسجيل في القناة: ننشر مفتاحنا، نسأل عن مفاتيح جهات الاتصال، ونعيد إرسال ما تعلّق */
    fun channelRegistered(contactIDs: List<String>) {
        if (!available) return
        transmit(jsonOf("type" to "chat-key", "key" to ChatKeys.publicKey))
        requestKeys((contactIDs + conversations.keys).distinct())
        retryPending()
        if (retryLoop == null) {
            retryLoop = object : Runnable {
                override fun run() {
                    retryPending()
                    main.postDelayed(this, 20_000)
                }
            }.also { main.postDelayed(it, 20_000) }
        }
    }

    fun requestKeys(ids: List<String>) {
        if (!available) return
        ids.chunked(40).forEach { transmit(jsonOf("type" to "chat-keys", "ids" to JSONArray(it))) }
    }

    /** يعالج رسالة من القناة إن كانت من رسائل المحادثات. يعيد true إن عالجها. */
    fun handle(message: JSONObject): Boolean {
        when (message.string("type")) {
            "chat-key-saved", "report-saved" -> return true
            "chat-keys" -> {
                val updated = keys.toMutableMap()
                val list = message.optJSONArray("keys")
                if (list != null) for (index in 0 until list.length()) {
                    val entry = list.optJSONObject(index) ?: continue
                    val id = entry.string("id") ?: continue
                    updated[id] = entry.string("key") ?: continue
                }
                if (updated != keys) {
                    saveKeys(updated)
                    retryPending()
                }
                return true
            }
            "chat" -> {
                receive(message)
                return true
            }
            "chat-sent" -> {
                val peer = message.string("to") ?: return true
                val id = message.string("id") ?: return true
                val status = message.string("status")
                // رسالة تحكم: قبلها الخادم (أو لا مستلم لها) فتخرج من قائمة الانتظار
                if (controls.any { it.id == id }) {
                    if (status == "relayed" || status == "stored" || status == "not-found") {
                        controls.removeAll { it.id == id }
                        saveControls()
                    }
                    return true
                }
                when (status) {
                    "relayed" -> {
                        relayed[id] = System.currentTimeMillis()
                        update(peer, id) { if (it.state == ChatMessage.State.PENDING) it.copy(state = ChatMessage.State.SENT) else it }
                    }
                    "stored" -> {
                        relayed.remove(id)
                        update(peer, id) { if (it.state == ChatMessage.State.PENDING) it.copy(state = ChatMessage.State.SENT) else it }
                    }
                    "not-found" -> update(peer, id) { it.copy(state = ChatMessage.State.FAILED) }
                    // unavailable أو rate-limited: تبقى في الجوال ويُعاد إرسالها
                }
                return true
            }
            "chat-ack" -> {
                val peer = message.string("from") ?: return true
                val ids = message.optJSONArray("ids") ?: return true
                val read = message.string("state") == "read"
                for (index in 0 until ids.length()) {
                    val id = ids.optString(index)
                    relayed.remove(id)
                    update(peer, id) {
                        if (!it.mine || it.state == ChatMessage.State.READ) it
                        else it.copy(state = if (read) ChatMessage.State.READ else ChatMessage.State.DELIVERED)
                    }
                }
                transmit(jsonOf("type" to "chat-ack-got", "from" to peer, "ids" to ids))
                return true
            }
            "typing" -> {
                val peer = message.string("from") ?: return true
                setTyping(peer, message.optBoolean("on"))
                return true
            }
        }
        return false
    }

    // الإرسال

    fun send(text: String, peer: String, replyTo: String? = null) {
        val clean = text.trim()
        if (!available || clean.isEmpty()) return
        val message = ChatMessage(Identity.randomBase64URL(16), mine = true, text = clean.take(2000), date = System.currentTimeMillis(),
                                  state = ChatMessage.State.PENDING, replyTo = replyTo)
        setMessages(peer, messages(peer) + message)
        deliver(message, peer, store = false)
        lastTypingSent = 0
    }

    private fun deliver(message: ChatMessage, peer: String, store: Boolean) {
        val key = keys[peer]
        if (key == null) { requestKeys(listOf(peer)); return } // تبقى pending حتى يصل المفتاح
        val content = JSONObject().put("t", "text").put("b", message.text).put("ts", message.date)
        if (message.replyTo != null) content.put("r", message.replyTo)
        val payload = runCatching { ChatCrypto.seal(content, myID(), peer, message.id, key, ChatKeys.device) }.getOrNull() ?: return
        val wire = jsonOf("type" to "chat", "to" to peer, "id" to message.id, "payload" to payload)
        if (store) wire.put("store", true)
        transmit(wire)
    }

    // التفاعل والحذف والإبلاغ

    val defaultReactions = listOf("👍", "❤️", "😂", "😮", "😢", "🙏")

    /** التفاعلات السريعة في قائمة الضغط المطوّل: آخر ما استعملته أولًا ثم الأساسية، ستة فقط */
    val reactions: List<String> get() = (recentReactions + defaultReactions).distinct().take(6)

    /** آخر الرموز المستعملة، الأحدث أولًا */
    val recentReactions: List<String>
        get() = runCatching {
            val array = JSONArray(LocalStore.prefs.getString("chat.recentReactions", "[]"))
            (0 until array.length()).map { array.getString(it) }
        }.getOrDefault(emptyList())

    private fun noteRecent(emoji: String) {
        val list = (listOf(emoji) + recentReactions.filter { it != emoji }).take(24)
        LocalStore.prefs.edit().putString("chat.recentReactions", JSONArray(list).toString()).apply()
    }

    /** يتفاعل برمز على رسالة. الرمز نفسه مرة ثانية، أو null، يزيل التفاعل. */
    fun react(emoji: String?, messageID: String, peer: String) {
        val current = messages(peer).firstOrNull { it.id == messageID }
        if (!available || current == null || current.note != null) return
        val next = if (emoji == current.reactionMine) null else emoji
        if (next != null) noteRecent(next)
        update(peer, messageID) { it.copy(reactionMine = next) }
        sendControl(JSONObject().put("t", "react").put("m", messageID).put("e", next ?: ""), peer, silent = next == null) // إزالة التفاعل بلا إشعار
    }

    /** يحذف رسالتي عند الطرفين: تبقى مكانها بعبارة «حُذفت هذه الرسالة» */
    fun deleteForBoth(messageID: String, peer: String) {
        val current = messages(peer).firstOrNull { it.id == messageID }
        if (!available || current == null || !current.mine) return
        update(peer, messageID) { it.copy(text = "", deleted = true, reactionMine = null, reactionTheirs = null) }
        sendControl(JSONObject().put("t", "delete").put("m", messageID), peer, silent = true)
    }

    /** يحذف الرسالة من هذا الجوال فقط */
    fun deleteLocally(messageID: String, peer: String) {
        setMessages(peer, messages(peer).filter { it.id != messageID })
    }

    private fun sendControl(content: JSONObject, peer: String, silent: Boolean) {
        val control = PendingControl(Identity.randomBase64URL(16), peer, content.toString(), silent)
        controls.add(control)
        while (controls.size > 200) controls.removeAt(0)
        saveControls()
        deliver(control)
    }

    private fun deliver(control: PendingControl) {
        val key = keys[control.peer] ?: return
        val payload = runCatching { ChatCrypto.seal(JSONObject(control.json), myID(), control.peer, control.id, key, ChatKeys.device) }.getOrNull() ?: return
        val wire = jsonOf("type" to "chat", "to" to control.peer, "id" to control.id, "payload" to payload)
        if (control.silent) wire.put("silent", true)
        transmit(wire)
    }

    /**
     * يبلّغ صاحب التطبيق عن هذا الشخص. المحتوى مشفّر فلا يراه الخادم، فنرفق آخر ثلاث رسائل وصلت منه.
     * يعيد false إن لم يكن هناك اتصال.
     */
    fun report(peer: String, reason: String): Boolean {
        val recent = messages(peer).filter { !it.mine && it.note == null && it.text.isNotEmpty() }.takeLast(3).map { it.text.take(400) }
        return transmit(jsonOf("type" to "report", "id" to peer, "reason" to reason, "text" to recent.joinToString("\n---\n")))
    }

    /** يعيد إرسال ما لم يقبله الخادم، وما مُرّر لتطبيق متصل ولم يُؤكَّد استلامه خلال 8 ثوانٍ (يطلب تخزينه) */
    private fun retryPending() {
        if (!available) return
        controls.toList().forEach { deliver(it) }
        val now = System.currentTimeMillis()
        for ((peer, list) in conversations) {
            for (message in list) {
                if (!message.mine) continue
                if (message.state == ChatMessage.State.PENDING) {
                    deliver(message, peer, store = false)
                } else if (message.state == ChatMessage.State.SENT) {
                    val at = relayed[message.id] ?: continue
                    if (now - at > 8000) {
                        relayed.remove(message.id)
                        deliver(message, peer, store = true)
                    }
                }
            }
        }
    }

    /** يخبر الطرف الآخر أنني أكتب، مرة كل 3 ثوانٍ على الأكثر */
    fun typingChanged(text: String, peer: String) {
        if (!available || !keys.containsKey(peer)) return
        if (text.isEmpty()) {
            if (lastTypingSent != 0L) transmit(jsonOf("type" to "typing", "to" to peer, "on" to false))
            lastTypingSent = 0
        } else if (System.currentTimeMillis() - lastTypingSent > 3000) {
            lastTypingSent = System.currentTimeMillis()
            transmit(jsonOf("type" to "typing", "to" to peer, "on" to true))
        }
    }

    // الاستقبال

    private fun ack(peer: String, id: String, state: String) = transmit(jsonOf("type" to "chat-ack", "to" to peer, "ids" to JSONArray(listOf(id)), "state" to state))

    private fun receive(wire: JSONObject) {
        val peer = wire.string("from") ?: return
        val id = wire.string("id") ?: return
        val payload = wire.string("payload") ?: return
        setTyping(peer, false)
        // مكرر (إعادة إرسال، أو لم يصل تأكيدنا): نؤكد من جديد ولا نضيف
        if (messages(peer).any { it.id == id && !it.mine }) {
            ack(peer, id, "delivered")
            return
        }
        val opened = runCatching { ChatCrypto.open(payload, peer, myID(), id, ChatKeys.device.private) }.getOrNull()
        var list = messages(peer)
        if (opened != null) {
            // مفتاح مختلف عن المحفوظ: الطرف الآخر بدّل جواله أو أعاد التثبيت (أو منتحل). نحفظ الجديد وننبّه المستخدم.
            val known = keys[peer]
            if (known != null && known != opened.senderPublic && list.isNotEmpty()) {
                list = list + ChatMessage(Identity.randomBase64URL(16), mine = false, text = "", date = System.currentTimeMillis(), state = ChatMessage.State.READ, note = "key")
            }
            if (known != opened.senderPublic) saveKeys(keys + (peer to opened.senderPublic))
            // رسائل التحكم تُطبَّق على رسالة سابقة ولا تُعرض
            val kind = opened.content.string("t")
            if (kind == "react" || kind == "delete") {
                val target = opened.content.string("m")
                if (target != null) {
                    list = list.map { item ->
                        when {
                            item.id != target -> item
                            kind == "react" -> item.copy(reactionTheirs = opened.content.string("e")?.takeIf { it.isNotEmpty() }?.let { it.take(16) })
                            item.mine -> item // لا يحذف إلا رسائله هو
                            else -> item.copy(text = "", deleted = true, reactionMine = null, reactionTheirs = null)
                        }
                    }
                }
                setMessages(peer, list)
                ack(peer, id, "delivered")
                return
            }
        }
        val text = opened?.content?.string("b")
        var incoming = if (opened != null && text != null) {
            val sentAt = opened.content.optLong("ts", 0).takeIf { it > 0 } ?: System.currentTimeMillis()
            ChatMessage(id, mine = false, text = text.take(4000), date = minOf(sentAt, System.currentTimeMillis()), state = ChatMessage.State.DELIVERED,
                        replyTo = opened.content.string("r"))
        } else {
            ChatMessage(id, mine = false, text = "", date = System.currentTimeMillis(), state = ChatMessage.State.DELIVERED, unreadable = true)
        }
        if (openPeer == peer) incoming = incoming.copy(state = ChatMessage.State.READ)
        setMessages(peer, list + incoming)
        ack(peer, id, if (incoming.state == ChatMessage.State.READ && readReceipts) "read" else "delivered")
    }

    /** يعلّم رسائل هذا الطرف مقروءة ويبلّغه */
    fun markRead(peer: String) {
        val ids = messages(peer).filter { !it.mine && it.state != ChatMessage.State.READ }.map { it.id }
        if (ids.isEmpty()) return
        setMessages(peer, messages(peer).map { if (it.id in ids) it.copy(state = ChatMessage.State.READ) else it })
        if (readReceipts) transmit(jsonOf("type" to "chat-ack", "to" to peer, "ids" to JSONArray(ids), "state" to "read"))
    }

    private fun setTyping(peer: String, on: Boolean) {
        typingExpiry.remove(peer)?.let { main.removeCallbacks(it) }
        if (on) {
            typing = typing + peer
            // إن انقطع الطرف الآخر قبل أن يرسل «توقف» تختفي بعد 6 ثوانٍ
            typingExpiry[peer] = Runnable { typing = typing - peer }.also { main.postDelayed(it, 6000) }
        } else if (peer in typing) {
            typing = typing - peer
        }
    }

    // التخزين

    private fun update(peer: String, id: String, change: (ChatMessage) -> ChatMessage) {
        val list = conversations[peer] ?: return
        val index = list.indexOfFirst { it.id == id }
        if (index < 0) return
        val changed = change(list[index])
        if (changed == list[index]) return
        setMessages(peer, list.toMutableList().also { it[index] = changed })
    }

    private fun setMessages(peer: String, list: List<ChatMessage>) {
        conversations = if (list.isEmpty()) conversations - peer else conversations + (peer to list)
        val file = File(folder, "$peer.json")
        if (list.isEmpty()) {
            file.delete()
        } else {
            runCatching {
                val temp = File(folder, "$peer.tmp")
                temp.writeText(JSONArray(list.map { it.toJson() }).toString())
                temp.renameTo(file)
            }
        }
    }

    private fun saveKeys(updated: Map<String, String>) {
        keys = updated
        LocalStore.prefs.edit().putString("chat.keys", JSONObject(updated).toString()).apply()
    }

    private fun saveControls() {
        val array = JSONArray()
        controls.forEach { array.put(JSONObject().put("id", it.id).put("peer", it.peer).put("json", it.json).put("silent", it.silent)) }
        LocalStore.prefs.edit().putString("chat.controls", array.toString()).apply()
    }

    fun deleteConversation(peer: String) = setMessages(peer, emptyList())

    /** «حذف بياناتي»: كل المحادثات والمفاتيح المحفوظة */
    fun deleteEverything() {
        conversations.keys.toList().forEach { deleteConversation(it) }
        saveKeys(emptyMap())
        controls.clear()
        saveControls()
        relayed.clear()
        typing = emptySet()
    }
}
