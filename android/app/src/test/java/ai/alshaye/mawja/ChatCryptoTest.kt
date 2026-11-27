package ai.alshaye.mawja

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** تشفير أندرويد يطابق المرجع (tests/chat-crypto.mjs) وتطبيق الآيفون */
class ChatCryptoTest {
    @Test
    fun opensTheReferenceVector() {
        val opened = ChatCrypto.open(
            ChatCrypto.VECTOR_PAYLOAD, "AAAAAAAAAAAAAAAAAAAAAA", "BBBBBBBBBBBBBBBBBBBBBB", "CCCCCCCCCCCCCCCCCCCCCC",
            ChatCrypto.privateKey(ChatCrypto.unb64(ChatCrypto.VECTOR_RECIPIENT)!!),
        )
        assertEquals("مرحبا Mawja", opened.content.getString("b"))
        assertEquals(ChatCrypto.VECTOR_SENDER_PUBLIC, opened.senderPublic)
    }

    @Test
    fun roundTripAndSelfTest() {
        val mine = ChatCrypto.newKeyPair()
        val theirs = ChatCrypto.newKeyPair()
        val sealed = ChatCrypto.seal(JSONObject().put("t", "text").put("b", "سلام"), "a", "b", "m", ChatCrypto.b64(ChatCrypto.x963(theirs.public)), mine)
        val opened = ChatCrypto.open(sealed, "a", "b", "m", theirs.private)
        assertEquals("سلام", opened.content.getString("b"))
        assertEquals(ChatCrypto.b64(ChatCrypto.x963(mine.public)), opened.senderPublic)
        assertTrue(ChatCrypto.selfTest())
    }

    @Test(expected = Exception::class)
    fun aMovedMessageDoesNotOpen() {
        val mine = ChatCrypto.newKeyPair()
        val theirs = ChatCrypto.newKeyPair()
        val sealed = ChatCrypto.seal(JSONObject().put("b", "x"), "a", "b", "m1", ChatCrypto.b64(ChatCrypto.x963(theirs.public)), mine)
        ChatCrypto.open(sealed, "a", "b", "m2", theirs.private)
    }
}
