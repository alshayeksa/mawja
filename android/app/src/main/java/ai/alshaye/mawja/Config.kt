package ai.alshaye.mawja

import android.net.Uri
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.unit.LayoutDirection
import okhttp3.Call
import okhttp3.Callback
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.util.Locale
import java.util.concurrent.TimeUnit

/** إعدادات ثابتة. المسار المباشر هو الأصل (STUN)، والترحيل احتياط ببيانات مؤقتة من الخادم لكل مكالمة. لا SFU. */
object Config {
    const val HOST = "mawja.alshaye.ai"
    /** احتياط فقط: القائمة الفعلية يرسلها الخادم في /update (انظر iceServers) */
    val stunServers = listOf("stun:stun.cloudflare.com:3478", "stun:stun.l.google.com:19302")
    const val MAX_ATTEMPTS = 2              // محاولة أولى + إعادة محاولة تلقائية واحدة
    const val ATTEMPT_TIMEOUT_MS = 12_000L   // المسار المباشر إن وُجد يتصل خلال ثوانٍ
    const val PING_INTERVAL_MS = 25_000L
    const val MAX_NAME_LENGTH = 40
    const val DEVELOPER_SITE = "https://alshaye.ai"
    const val UPDATE_URL = "https://$HOST/update"
    const val TURN_URL = "https://$HOST/turn"

    fun userChannelURL(id: String) = "wss://$HOST/user/$id"

    /** v=2: النسخة ترسل تقرير المسار وتعود إلى الغرفة برمزها إن انقطع التنسيق. setup=1: تعود حتى قبل تأسيس الاتصال. النظام ونوع الشبكة للإحصاءات المجمّعة. */
    fun roomURL(room: String, role: String, net: String, token: String? = null) =
        "wss://$HOST/room/$room?role=$role&v=2&setup=1&platform=android&net=$net" + (token?.let { "&token=$it" } ?: "")

    /** صفحتا الخصوصية والدعم على الموقع بلغة الواجهة */
    val privacyURL get() = "https://$HOST/${if (L10n.current == Lang.AR) "" else "en/"}privacy/"
    val termsURL get() = "https://$HOST/${if (L10n.current == Lang.AR) "" else "en/"}terms/"
    val supportURL get() = "https://$HOST/${if (L10n.current == Lang.AR) "" else "en/"}support/"

    /** الرابط الشخصي، ومعه اسم العرض حتى لا يكتب الطرف الآخر شيئًا */
    fun personalLink(id: String, name: String): String {
        val builder = Uri.Builder().scheme("https").authority(HOST).appendPath("u").appendPath(id)
        val clean = cleanName(name)
        if (clean.isNotEmpty()) builder.appendQueryParameter("n", clean)
        return builder.build().toString()
    }

    fun cleanName(name: String): String {
        val trimmed = name.trim()
        if (trimmed.codePointCount(0, trimmed.length) <= MAX_NAME_LENGTH) return trimmed
        return trimmed.substring(0, trimmed.offsetByCodePoints(0, MAX_NAME_LENGTH))
    }

    /** معرّف صالح: 22 حرفًا base64url (128 بت) */
    fun isValidID(s: String): Boolean =
        s.length == 22 && s.all { it in 'a'..'z' || it in 'A'..'Z' || it in '0'..'9' || it == '-' || it == '_' }

    /** يقرأ رابطًا شخصيًا (https://mawja.alshaye.ai/u/<id>?n=الاسم أو mawja://u/<id>) أو معرّفًا مجردًا */
    fun parseLink(text: String): Pair<String, String>? {
        val trimmed = text.trim()
        if (isValidID(trimmed)) return trimmed to ""
        return runCatching {
            val uri = Uri.parse(trimmed)
            val last = uri.lastPathSegment ?: return null
            if (!isValidID(last)) return null
            last to cleanName(uri.getQueryParameter("n") ?: "")
        }.getOrNull()
    }

    /** خادم مساعدة اتصال بصيغة WebRTC */
    data class IceServer(val urls: List<String>, val username: String? = null, val credential: String? = null)

    private const val ICE_SERVERS_KEY = "iceServers"

    /**
     * خوادم مساعدة الاتصال: آخر قائمة أرسلها الخادم في /update، وإلا فالقائمة المكتوبة هنا.
     * بهذا يتغير مسار المكالمات (مثل إضافة ترحيل) من الخادم وحده بلا رفع للتطبيق.
     */
    val iceServers: List<IceServer>
        get() {
            val saved = LocalStore.prefs.getString(ICE_SERVERS_KEY, null)
            val list = saved?.let { runCatching { parseIceServers(JSONArray(it)) }.getOrNull() }
            return list?.takeIf { it.isNotEmpty() } ?: listOf(IceServer(stunServers))
        }

    /**
     * يحفظ قائمة STUN من رد /update. الرد الخالي أو غير الصالح يُتجاهل وتبقى القائمة السابقة.
     * لا يُحفظ هنا عنوان ترحيل ولا بيانات دخول: تلك تأتي لكل مكالمة من /turn وتبقى في الذاكرة.
     */
    fun saveIceServers(array: JSONArray?) {
        val list = parseIceServers(array ?: return, allowRelay = false)
        if (list.isEmpty()) return
        val clean = JSONArray()
        list.forEach { clean.put(JSONObject().put("urls", JSONArray(it.urls))) }
        LocalStore.prefs.edit().putString(ICE_SERVERS_KEY, clean.toString()).apply()
    }

    fun parseIceServers(array: JSONArray, allowRelay: Boolean = false): List<IceServer> = (0 until array.length()).mapNotNull { i ->
        val item = array.optJSONObject(i) ?: return@mapNotNull null
        val raw = item.optJSONArray("urls")?.let { a -> (0 until a.length()).map { a.optString(it) } }
            ?: listOf(item.optString("urls"))
        val urls = raw.filter { it.startsWith("stun:") || (allowRelay && (it.startsWith("turn:") || it.startsWith("turns:"))) }
        if (urls.isEmpty()) return@mapNotNull null
        if (!allowRelay) return@mapNotNull IceServer(urls)
        IceServer(urls, item.optString("username").ifEmpty { null }, item.optString("credential").ifEmpty { null })
    }

    // الفيديو

    /** إعدادات الفيديو كما يحددها الخادم (في /update وفي رد /turn). أعلام عامة تُحفظ ليُعرف وجود الفيديو قبل المكالمة. */
    data class VideoSettings(val enabled: Boolean = false, val maxHeight: Int = 720, val maxFps: Int = 24, val relay: Boolean = false)

    val video: VideoSettings
        get() {
            val prefs = LocalStore.prefs
            return VideoSettings(prefs.getBoolean("video.enabled", false), prefs.getInt("video.maxHeight", 720),
                prefs.getInt("video.maxFps", 24), prefs.getBoolean("video.relay", false))
        }

    fun saveVideo(info: JSONObject?) {
        if (info == null) return
        LocalStore.prefs.edit()
            .putBoolean("video.enabled", info.optBoolean("enabled", false))
            .putBoolean("video.relay", info.optBoolean("relay", false))
            .putInt("video.maxHeight", info.optInt("maxHeight", 720).takeIf { it in 240..1080 } ?: 720)
            .putInt("video.maxFps", info.optInt("maxFps", 24).takeIf { it in 10..30 } ?: 24)
            .apply()
    }
}

/**
 * خوادم ICE لمكالمة واحدة من POST /turn. بيانات الترحيل المؤقتة تبقى في الذاكرة حتى تنتهي المكالمة، ولا تُحفظ أبدًا.
 */
class CallServers(val servers: List<Config.IceServer>, val hasRelay: Boolean, val expiresAt: Long?) {
    /** صلاحية بيانات الترحيل تنتهي خلال هذه المدة (أو لا ترحيل أصلًا) */
    fun needsRefresh(withinMs: Long) = !hasRelay || expiresAt == null || expiresAt - System.currentTimeMillis() < withinMs

    companion object {
        private val client by lazy { JsonSocket.client.newBuilder().callTimeout(6, TimeUnit.SECONDS).build() }
        private val main = android.os.Handler(android.os.Looper.getMainLooper())

        /** يطلبها بهوية الجهاز. أي عطل يعيد null، فتُستعمل قائمة STUN وتستمر محاولة المسار المباشر. النتيجة على الخيط الرئيسي. */
        fun fetch(identity: Identity, room: String, completion: (CallServers?) -> Unit) {
            val body = jsonOf("id" to identity.id, "key" to identity.key, "room" to room).toString().toRequestBody("application/json".toMediaType())
            val request = Request.Builder().url(Config.TURN_URL).post(body).header("Cache-Control", "no-store").build()
            client.newCall(request).enqueue(object : Callback {
                override fun onFailure(call: Call, e: IOException) { main.post { completion(null) } }
                override fun onResponse(call: Call, response: Response) {
                    val result = response.use {
                        if (it.code != 200) return@use null
                        val info = runCatching { JSONObject(it.body.string()) }.getOrNull() ?: return@use null
                        Config.saveVideo(info.optJSONObject("video"))
                        val list = Config.parseIceServers(info.optJSONArray("iceServers") ?: JSONArray(), allowRelay = true)
                        if (list.isEmpty()) return@use null
                        val relay = info.optBoolean("turn", false) && list.any { server -> server.credential != null }
                        CallServers(list, relay, if (relay) System.currentTimeMillis() + info.optLong("ttl", 7200) * 1000 else null)
                    }
                    main.post { completion(result) }
                }
            })
        }
    }
}

/** نوع الشبكة الحالي (Wi‑Fi أو بيانات الجوال) للإحصاءات المجمّعة. لا يقرأ أي عنوان. */
object NetworkKind {
    fun current(context: android.content.Context): String {
        val manager = context.getSystemService(android.net.ConnectivityManager::class.java) ?: return "other"
        val capabilities = runCatching { manager.getNetworkCapabilities(manager.activeNetwork) }.getOrNull() ?: return "other"
        return when {
            capabilities.hasTransport(android.net.NetworkCapabilities.TRANSPORT_WIFI) -> "wifi"
            capabilities.hasTransport(android.net.NetworkCapabilities.TRANSPORT_CELLULAR) -> "cell"
            else -> "other"
        }
    }
}

/**
 * لغة الواجهة: يختارها المستخدم من زر اللغة وتُحفظ.
 * أول تشغيل: عربية إذا كانت لغة الجوال عربية، وإنجليزية لأي لغة أخرى.
 */
enum class Lang(val code: String) {
    AR("ar"), EN("en");

    val other get() = if (this == AR) EN else AR
    val direction get() = if (this == AR) LayoutDirection.Rtl else LayoutDirection.Ltr
    val locale: Locale get() = Locale.forLanguageTag(code)

    companion object {
        fun from(code: String?) = entries.firstOrNull { it.code == code }
        val deviceDefault get() = if (Locale.getDefault().language.lowercase().startsWith("ar")) AR else EN
    }
}

object L10n {
    /** اللغة الحالية. تغيّرها يعيد رسم كل واجهة تقرأ نصًا عبر tr */
    var current by mutableStateOf(Lang.AR)
}

/** نص بلغة الواجهة الحالية */
fun tr(ar: String, en: String): String = if (L10n.current == Lang.AR) ar else en

/** نصوص ثابتة تتكرر */
object AppText {
    val appName get() = tr("موجة", "Mawja")
    val developer get() = tr("شايع الشايع", "Shaye Alshaye")
    val developerRole get() = tr("مطوّر وخبير ذكاء اصطناعي", "Developer & AI Expert")
    val tagline get() = tr("صوتك يصل مباشرة", "Your voice, delivered directly")
}
