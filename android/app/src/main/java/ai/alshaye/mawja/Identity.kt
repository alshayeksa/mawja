package ai.alshaye.mawja

import android.content.Context
import android.content.SharedPreferences
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.security.KeyStore
import java.security.SecureRandom
import java.util.UUID
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * هوية الجهاز: معرّف علني ومفتاح سري يُنشآن تلقائيًا عند أول فتح.
 * المفتاح السري يُحفظ مشفّرًا بمفتاح في Android Keystore لا يغادر الجهاز.
 */
data class Identity(val id: String, val key: String) {
    companion object {
        private const val ID_KEY = "identity.id"
        private const val SECRET_KEY = "identity.key"

        fun loadOrCreate(): Identity {
            val prefs = LocalStore.prefs
            val id = prefs.getString(ID_KEY, null)
            val key = prefs.getString(SECRET_KEY, null)?.let(SecretBox::open)
            if (id != null && key != null && Config.isValidID(id)) return Identity(id, key)
            val identity = Identity(randomBase64URL(16), randomBase64URL(32))
            prefs.edit().putString(ID_KEY, identity.id).putString(SECRET_KEY, SecretBox.seal(identity.key)).apply()
            return identity
        }

        /** يمحو الهوية من الجوال وينشئ هوية جديدة (بعد «حذف بياناتي») */
        fun reset(): Identity {
            LocalStore.prefs.edit().remove(ID_KEY).remove(SECRET_KEY).apply()
            return loadOrCreate()
        }

        private fun randomBase64URL(bytes: Int): String {
            val data = ByteArray(bytes).also { SecureRandom().nextBytes(it) }
            return Base64.encodeToString(data, Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP)
        }
    }
}

/** تشفير AES-GCM بمفتاح محفوظ في Android Keystore */
private object SecretBox {
    private const val ALIAS = "ai.alshaye.mawja.identity"
    private const val PLAIN = "plain:"

    private fun key(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (store.getKey(ALIAS, null) as? SecretKey)?.let { return it }
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        generator.init(
            KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .build()
        )
        return generator.generateKey()
    }

    fun seal(value: String): String = try {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.ENCRYPT_MODE, key()) }
        Base64.encodeToString(cipher.iv + cipher.doFinal(value.toByteArray()), Base64.NO_WRAP)
    } catch (_: Exception) {
        // جهاز لا يعمل فيه Keystore: يبقى المفتاح في تخزين التطبيق الخاص حتى لا تضيع الهوية عند كل فتح
        PLAIN + value
    }

    fun open(stored: String): String? {
        if (stored.startsWith(PLAIN)) return stored.removePrefix(PLAIN)
        return try {
            val data = Base64.decode(stored, Base64.NO_WRAP)
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, data, 0, 12))
            String(cipher.doFinal(data, 12, data.size - 12))
        } catch (_: Exception) {
            null
        }
    }
}

/** جهة اتصال محفوظة في الجهاز فقط. الخادم لا يعرف جهات اتصالك. */
data class Contact(
    val id: String,
    val name: String,
    /** أضافك هو عبر رابطك (إضافة متبادلة)، ولم تضفه أنت يدويًا */
    val viaLink: Boolean = false,
    /** في صف المفضّلة أعلى الشاشة الرئيسية */
    val favorite: Boolean = false,
)

/** شخص محظور. الاسم في الجهاز فقط؛ الخادم يحفظ المعرّف وحده ليمنع وصول مكالماته. */
data class BlockedContact(
    val id: String,
    val name: String,
    /** كان في جهات الاتصال عند حظره، فيعود إليها عند إلغاء الحظر */
    val wasContact: Boolean,
)

/** سجل مكالمة واحدة، محفوظ في الجهاز فقط. */
data class CallRecord(
    val uid: String = UUID.randomUUID().toString(),
    val contactID: String,
    val name: String,
    val date: Long,       // وقت البدء بالملّي ثانية
    val outgoing: Boolean,
    val answered: Boolean,
    val duration: Int,    // بالثواني
)

object LocalStore {
    const val MAX_RECORDS = 100
    lateinit var prefs: SharedPreferences
        private set

    fun init(context: Context) {
        prefs = context.getSharedPreferences("mawja", Context.MODE_PRIVATE)
    }

    fun loadContacts(): List<Contact> = load("contacts.v1") {
        Contact(it.getString("id"), it.getString("name"), it.optBoolean("viaLink"), it.optBoolean("favorite"))
    }

    fun save(contacts: List<Contact>) = store("contacts.v1", contacts) {
        JSONObject().put("id", it.id).put("name", it.name).put("viaLink", it.viaLink).put("favorite", it.favorite)
    }

    fun loadBlocked(): List<BlockedContact> = load("blocked.v1") {
        BlockedContact(it.getString("id"), it.getString("name"), it.optBoolean("wasContact"))
    }

    fun saveBlocked(blocked: List<BlockedContact>) = store("blocked.v1", blocked) {
        JSONObject().put("id", it.id).put("name", it.name).put("wasContact", it.wasContact)
    }

    fun loadCalls(): List<CallRecord> = load("calls.v1") {
        CallRecord(
            it.getString("uid"), it.getString("contactID"), it.getString("name"), it.getLong("date"),
            it.getBoolean("outgoing"), it.getBoolean("answered"), it.getInt("duration"),
        )
    }

    fun saveCalls(calls: List<CallRecord>) = store("calls.v1", calls) {
        JSONObject().put("uid", it.uid).put("contactID", it.contactID).put("name", it.name).put("date", it.date)
            .put("outgoing", it.outgoing).put("answered", it.answered).put("duration", it.duration)
    }

    private fun <T> load(key: String, decode: (JSONObject) -> T): List<T> = try {
        val array = JSONArray(prefs.getString(key, "[]"))
        (0 until array.length()).map { decode(array.getJSONObject(it)) }
    } catch (_: Exception) {
        emptyList()
    }

    private fun <T> store(key: String, list: List<T>, encode: (T) -> JSONObject) {
        val array = JSONArray()
        list.forEach { array.put(encode(it)) }
        prefs.edit().putString(key, array.toString()).apply()
    }
}
