package ai.alshaye.mawja

import android.net.Uri
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.unit.LayoutDirection
import org.json.JSONArray
import java.util.Locale

/** إعدادات ثابتة. قرار المشروع الحالي: STUN فقط، بلا TURN أو SFU، فالصوت لا يمر بأي خادم. */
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

    fun userChannelURL(id: String) = "wss://$HOST/user/$id"
    fun roomURL(room: String, role: String) = "wss://$HOST/room/$room?role=$role"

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

    /** يحفظ القائمة من رد /update. الرد الخالي أو غير الصالح يُتجاهل وتبقى القائمة السابقة. */
    fun saveIceServers(array: JSONArray?) {
        if (array == null || parseIceServers(array).isEmpty()) return
        LocalStore.prefs.edit().putString(ICE_SERVERS_KEY, array.toString()).apply()
    }

    private fun parseIceServers(array: JSONArray): List<IceServer> = (0 until array.length()).mapNotNull { i ->
        val item = array.optJSONObject(i) ?: return@mapNotNull null
        val raw = item.optJSONArray("urls")?.let { a -> (0 until a.length()).map { a.optString(it) } }
            ?: listOf(item.optString("urls"))
        val urls = raw.filter { it.startsWith("stun:") || it.startsWith("turn:") || it.startsWith("turns:") }
        if (urls.isEmpty()) return@mapNotNull null
        IceServer(urls, item.optString("username").ifEmpty { null }, item.optString("credential").ifEmpty { null })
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
