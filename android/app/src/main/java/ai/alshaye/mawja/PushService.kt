package ai.alshaye.mawja

import android.os.Handler
import android.os.Looper
import android.util.Log
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

/**
 * إشعارات Firebase (FCM): الخادم يرسل رسالة بيانات عالية الأولوية عند مكالمة واردة أو رسالة محادثة تنتظر،
 * فيوقظ النظام التطبيق حتى لو كان مغلقًا، ويعرض التطبيق المكالمة أو إشعار الرسالة.
 * الرسالة تحمل معرّف المتصل واسمه ورقم الغرفة فقط. الصوت لا يمر بـFirebase ولا بالخادم.
 */
class PushService : FirebaseMessagingService() {
    private val main = Handler(Looper.getMainLooper())

    override fun onNewToken(token: String) {
        main.post { AppModel.setPushToken(token) }
    }

    override fun onMessageReceived(message: RemoteMessage) {
        val data = message.data
        Log.i(TAG, "message received: type=${data["type"]} priority=${message.priority}")
        if (data["type"] == "chat") {
            // رسالة محادثة تنتظر في الخادم: إشعار بنصها بعد فكّه هنا. التطبيق الظاهر يستلمها عبر القناة فلا إشعار.
            val sender = data["sender"] ?: return // الاسم from محجوز في FCM
            val id = data["id"] ?: return
            main.post { if (!AppModel.inForeground) ChatNotifications.show(applicationContext, sender, id, data["payload"]) }
            return
        }
        if (data["type"] != "invite") return
        val from = data["caller"] ?: return // الاسم from محجوز في FCM
        val room = data["room"] ?: return
        main.post { AppModel.incomingInvite(from, data["name"], room) }
    }

    companion object {
        private const val TAG = "MawjaPush"

        /** يطلب رمز هذا الجهاز. بلا ملف إعداد Firebase في البناء لا يحدث شيء، ويعمل التطبيق بلا إشعارات. */
        fun requestToken(onToken: (String) -> Unit) {
            try {
                FirebaseMessaging.getInstance().token
                    .addOnSuccessListener { token ->
                        // السجل يذكر الطول فقط، لا الرمز نفسه
                        Log.i(TAG, "device token ready (${token?.length ?: 0} chars)")
                        if (!token.isNullOrEmpty()) onToken(token)
                    }
                    .addOnFailureListener { Log.w(TAG, "device token failed: ${it.message}") }
            } catch (e: Exception) {
                Log.w(TAG, "Firebase is not configured in this build: ${e.message}")
            }
        }
    }
}
