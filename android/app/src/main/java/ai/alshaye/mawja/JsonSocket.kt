package ai.alshaye.mawja

import android.os.Handler
import android.os.Looper
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONObject
import java.util.concurrent.TimeUnit

/** رسالة JSON من أزواج مفتاح وقيمة */
fun jsonOf(vararg pairs: Pair<String, Any?>): JSONObject {
    val json = JSONObject()
    pairs.forEach { (key, value) -> json.put(key, value) }
    return json
}

/** قيمة نصية، أو null إذا غابت */
fun JSONObject.string(key: String): String? = if (has(key) && !isNull(key)) optString(key) else null

/**
 * WebSocket بسيط لرسائل JSON مع نبضة ping كل 25 ثانية. كل الاستدعاءات (callbacks) على الخيط الرئيسي.
 * OkHttp لا يرسل ترويسة Origin، والخادم يقبل التطبيق الأصلي بدونها.
 */
class JsonSocket {
    var onOpen: (() -> Unit)? = null
    var onMessage: ((JSONObject) -> Unit)? = null
    var onClose: (() -> Unit)? = null

    var isOpen = false
        private set
    private var socket: WebSocket? = null
    private var finished = false
    private val main = Handler(Looper.getMainLooper())
    private val ping = object : Runnable {
        override fun run() {
            socket?.send("ping")
            main.postDelayed(this, Config.PING_INTERVAL_MS)
        }
    }

    fun connect(url: String) {
        socket = client.newWebSocket(Request.Builder().url(url).build(), object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) = onMain {
                isOpen = true
                main.postDelayed(ping, Config.PING_INTERVAL_MS)
                this@JsonSocket.onOpen?.invoke()
            }

            override fun onMessage(webSocket: WebSocket, text: String) = onMain {
                if (text == "pong") return@onMain
                val json = runCatching { JSONObject(text) }.getOrNull() ?: return@onMain
                this@JsonSocket.onMessage?.invoke(json)
            }

            override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
                webSocket.close(1000, null)
                onMain { closedByRemote() }
            }

            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) = onMain { closedByRemote() }
            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) = onMain { closedByRemote() }
        })
    }

    fun send(message: JSONObject) {
        if (isOpen) socket?.send(message.toString())
    }

    /** يغلق بدون استدعاء onClose (إغلاق مقصود من طرفنا). الرسائل المرسلة قبله تخرج أولًا. */
    fun close() {
        finished = true
        cleanup()
    }

    private fun onMain(block: () -> Unit) {
        main.post { if (!finished) block() }
    }

    private fun closedByRemote() {
        if (finished) return
        finished = true
        cleanup()
        onClose?.invoke()
    }

    private fun cleanup() {
        val wasOpen = isOpen
        isOpen = false
        main.removeCallbacks(ping)
        if (wasOpen) socket?.close(1000, null) else socket?.cancel() // لم يُفتح بعد: لا يبقى معلّقًا في الخلفية
        socket = null
    }

    companion object {
        val client: OkHttpClient = OkHttpClient.Builder()
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(0, TimeUnit.MILLISECONDS) // القناة تبقى مفتوحة
            .build()
    }
}
