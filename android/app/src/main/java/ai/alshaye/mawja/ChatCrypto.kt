package ai.alshaye.mawja

import org.json.JSONObject
import java.math.BigInteger
import java.security.KeyFactory
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.PrivateKey
import java.security.PublicKey
import java.security.SecureRandom
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import java.security.spec.ECParameterSpec
import java.security.spec.ECPoint
import java.security.spec.ECPrivateKeySpec
import java.security.spec.ECPublicKeySpec
import java.security.spec.PKCS8EncodedKeySpec
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.KeyAgreement
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/**
 * تشفير المحادثات بين الجوالين (الإصدار 1 من المواصفة في PROTOCOL.md، القسم 6)، مطابق لتطبيق الآيفون.
 * لكل رسالة مفتاح مؤقت جديد: المفتاح = HKDF-SHA256(ECDH(مؤقت، مستلم) || ECDH(مرسل، مستلم))، ثم AES-256-GCM.
 * الخادم يمرّر الناتج نصًّا لا يستطيع فكّه. المرجع المطابق في tests/chat-crypto.mjs.
 * هذا الملف لا يستخدم واجهات أندرويد، فيُختبر على JVM. حفظ المفتاح في ChatKeys.
 */
object ChatCrypto {
    class Opened(val content: JSONObject, /** مفتاح المرسل العام كما ورد، ليطابقه التطبيق مع المحفوظ */ val senderPublic: String)

    class Failure(message: String) : Exception(message)

    private val random = SecureRandom()

    /** معاملات منحنى P-256 */
    val params: ECParameterSpec by lazy {
        val generator = KeyPairGenerator.getInstance("EC")
        generator.initialize(ECGenParameterSpec("secp256r1"))
        (generator.generateKeyPair().public as ECPublicKey).params
    }

    fun newKeyPair(): KeyPair = KeyPairGenerator.getInstance("EC").apply { initialize(ECGenParameterSpec("secp256r1"), random) }.generateKeyPair()

    /** المفتاح العام بصيغة X9.63 غير المضغوطة (65 بايت)، كما في CryptoKit */
    fun x963(key: PublicKey): ByteArray {
        val point = (key as ECPublicKey).w
        return byteArrayOf(4) + pad32(point.affineX) + pad32(point.affineY)
    }

    fun publicKey(x963: ByteArray): PublicKey {
        if (x963.size != 65 || x963[0] != 4.toByte()) throw Failure("bad public key")
        val point = ECPoint(BigInteger(1, x963.copyOfRange(1, 33)), BigInteger(1, x963.copyOfRange(33, 65)))
        return KeyFactory.getInstance("EC").generatePublic(ECPublicKeySpec(point, params))
    }

    /** مفتاح خاص من 32 بايت (rawRepresentation في CryptoKit) */
    fun privateKey(raw: ByteArray): PrivateKey = KeyFactory.getInstance("EC").generatePrivate(ECPrivateKeySpec(BigInteger(1, raw), params))

    fun privateKeyFromPkcs8(encoded: ByteArray): PrivateKey = KeyFactory.getInstance("EC").generatePrivate(PKCS8EncodedKeySpec(encoded))

    private fun pad32(value: BigInteger): ByteArray {
        val bytes = value.toByteArray()
        return when {
            bytes.size == 32 -> bytes
            bytes.size > 32 -> bytes.copyOfRange(bytes.size - 32, bytes.size)
            else -> ByteArray(32 - bytes.size) + bytes
        }
    }

    // التشفير والفك

    fun seal(content: JSONObject, fromID: String, toID: String, messageID: String, recipientPublic: String, sender: KeyPair): String {
        val recipient = publicKey(unb64(recipientPublic) ?: throw Failure("bad recipient"))
        val ephemeral = newKeyPair()
        val key = messageKey(agree(ephemeral.private, recipient), agree(sender.private, recipient), fromID, toID, messageID)
        val nonce = ByteArray(12).also { random.nextBytes(it) }
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(128, nonce))
        val sealed = cipher.doFinal(content.toString().toByteArray(Charsets.UTF_8)) // النص المشفّر ثم الوسم (16 بايت)
        return JSONObject()
            .put("v", 1)
            .put("e", b64(x963(ephemeral.public)))
            .put("k", b64(x963(sender.public)))
            .put("n", b64(nonce))
            .put("c", b64(sealed))
            .toString()
    }

    fun open(payload: String, fromID: String, toID: String, messageID: String, recipient: PrivateKey): Opened {
        val envelope = JSONObject(payload)
        if (envelope.optInt("v") != 1) throw Failure("unsupported")
        val senderPublic = envelope.optString("k")
        val senderRaw = unb64(senderPublic) ?: throw Failure("malformed")
        val ephemeralRaw = unb64(envelope.optString("e")) ?: throw Failure("malformed")
        val nonce = unb64(envelope.optString("n")) ?: throw Failure("malformed")
        val sealed = unb64(envelope.optString("c")) ?: throw Failure("malformed")
        if (sealed.size <= 16) throw Failure("malformed")
        val key = messageKey(agree(recipient, publicKey(ephemeralRaw)), agree(recipient, publicKey(senderRaw)), fromID, toID, messageID)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(128, nonce))
        val plain = cipher.doFinal(sealed)
        return Opened(JSONObject(String(plain, Charsets.UTF_8)), senderPublic)
    }

    private fun agree(private: PrivateKey, public: PublicKey): ByteArray =
        KeyAgreement.getInstance("ECDH").apply { init(private); doPhase(public, true) }.generateSecret()

    /** المعرّفات ورقم الرسالة تدخل في اشتقاق المفتاح، فلا تُفك رسالة نُقلت إلى محادثة أخرى أو أُعيد استخدامها برقم آخر */
    private fun messageKey(first: ByteArray, second: ByteArray, fromID: String, toID: String, messageID: String): ByteArray {
        // HKDF-SHA256 (RFC 5869) بطول 32 بايت: استخلاص ثم توسيع بكتلة واحدة
        val extract = Mac.getInstance("HmacSHA256").apply { init(SecretKeySpec("mawja-chat-v1".toByteArray(Charsets.UTF_8), "HmacSHA256")) }
        val prk = extract.doFinal(first + second)
        val expand = Mac.getInstance("HmacSHA256").apply { init(SecretKeySpec(prk, "HmacSHA256")) }
        return expand.doFinal("$fromID|$toID|$messageID".toByteArray(Charsets.UTF_8) + byteArrayOf(1))
    }

    // فحص ذاتي

    const val VECTOR_PAYLOAD = """{"v":1,"e":"BDwtwqzWepRJBbbc1vG_UwCblSmc8H9SYoohdn83zwl5jKBRQ7i9pE1LHPg_xZ_JtWVYlKU_abgOYoGQ4KG7na8","k":"BGYUMEQvMk846Lm-jKU1EACOZQaL9HcGMsiyWQep5BBmmzX2m-E0YsD2-9ZAlaTwdigIaZKLwoWyH6bWYKa5he8","n":"AQIDBAUGBwgJCgsM","c":"dwQqEMI5brTe1-FxM1ewBojORl27kLGTmVhbKGU0YrxMZYg_KvD4eP3B9--l37-q1WlmgsJEhaQckRanTc61PEU0OiYoqw"}"""
    const val VECTOR_RECIPIENT = "A5XcZxa-Ww99TZpmHu5wBkuLfjgWG6HFsrZz4Cpg-KA"
    const val VECTOR_SENDER_PUBLIC = "BGYUMEQvMk846Lm-jKU1EACOZQaL9HcGMsiyWQep5BBmmzX2m-E0YsD2-9ZAlaTwdigIaZKLwoWyH6bWYKa5he8"

    /**
     * يفك متجهًا ثابتًا أنتجه المرجع (tests/chat-crypto.mjs) ثم يجرّب دورة كاملة.
     * إن فشل فتشفير هذا الجهاز لا يطابق المواصفة، والمحادثات تُعطَّل بدل إرسال ما لا يُفك.
     */
    fun selfTest(): Boolean = try {
        val opened = open(VECTOR_PAYLOAD, "AAAAAAAAAAAAAAAAAAAAAA", "BBBBBBBBBBBBBBBBBBBBBB", "CCCCCCCCCCCCCCCCCCCCCC", privateKey(unb64(VECTOR_RECIPIENT)!!))
        if (opened.content.optString("b") != "مرحبا Mawja" || opened.senderPublic != VECTOR_SENDER_PUBLIC) {
            false
        } else {
            val mine = newKeyPair()
            val theirs = newKeyPair()
            val sealed = seal(JSONObject().put("t", "text").put("b", "فحص"), "a", "b", "m", b64(x963(theirs.public)), mine)
            open(sealed, "a", "b", "m", theirs.private).content.optString("b") == "فحص"
        }
    } catch (_: Exception) {
        false
    }

    // base64url بلا حشو

    fun b64(data: ByteArray): String = Base64.getUrlEncoder().withoutPadding().encodeToString(data)

    fun unb64(text: String): ByteArray? = try {
        Base64.getUrlDecoder().decode(text.trim())
    } catch (_: IllegalArgumentException) {
        null
    }
}
