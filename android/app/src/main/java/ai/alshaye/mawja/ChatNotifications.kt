package ai.alshaye.mawja

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent

/**
 * إشعارات رسائل المحادثة في أندرويد. الخادم يرسل رسالة بيانات عبر Firebase تحمل الرسالة مشفّرة،
 * فيفكّها التطبيق بمفتاحه ويعرض اسم المرسل والنص. Google وخادمنا لا يريان إلا نصًا مشفّرًا.
 * الرسالة نفسها لا تُحفظ من الإشعار: تنتظر في الخادم وتصل عبر القناة عند فتح التطبيق، كما في الآيفون.
 */
object ChatNotifications {
    private const val CHANNEL = "messages"
    private const val TAG = "chat"
    const val EXTRA_CHAT = "ai.alshaye.mawja.CHAT"

    private val chatPreviewState = androidx.compose.runtime.mutableStateOf(true)
    /** نص الرسالة في الإشعار. إن أُطفئ يظهر «رسالة جديدة» فقط. */
    var preview: Boolean
        get() = chatPreviewState.value
        set(value) {
            chatPreviewState.value = value
            LocalStore.prefs.edit().putBoolean("chat.preview", value).apply()
        }

    fun init() {
        chatPreviewState.value = LocalStore.prefs.getBoolean("chat.preview", true)
    }

    /** إشعار وصل من Firebase: sender ومعرّف الرسالة، والرسالة المشفّرة إن اتسع لها الإشعار */
    fun show(context: Context, sender: String, messageID: String, payload: String?) {
        if (!Config.isValidID(sender) || AppModel.isBlocked(sender)) return
        val name = AppModel.chatName(sender)
        val content = payload?.let { runCatching { ChatCrypto.open(it, sender, AppModel.identity.id, messageID, ChatKeys.device.private).content }.getOrNull() }
        val text = when {
            content == null || !preview -> tr("رسالة جديدة", "New message")
            content.string("t") == "react" -> {
                val emoji = content.string("e")?.takeIf { it.isNotEmpty() } ?: return // إزالة تفاعل: لا إشعار
                tr("تفاعل $emoji على رسالتك", "Reacted $emoji to your message")
            }
            content.string("t") == "delete" -> return
            else -> content.string("b")?.take(400) ?: tr("رسالة جديدة", "New message")
        }
        val manager = context.getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(NotificationChannel(CHANNEL, tr("الرسائل", "Messages"), NotificationManager.IMPORTANCE_HIGH))
        val open = PendingIntent.getActivity(
            context, sender.hashCode(),
            Intent(context, MainActivity::class.java).putExtra(EXTRA_CHAT, sender).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val notification = Notification.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_call)
            .setContentTitle(name)
            .setContentText(text)
            .setStyle(Notification.BigTextStyle().bigText(text))
            .setCategory(Notification.CATEGORY_MESSAGE)
            .setAutoCancel(true)
            .setContentIntent(open)
            .build()
        // إشعار واحد لكل مرسل: الأحدث يحل محل ما قبله
        runCatching { manager.notify(TAG, sender.hashCode(), notification) }
    }

    /** المحادثة فُتحت: يُزال إشعار مرسلها */
    fun clear(context: Context, sender: String) {
        runCatching { context.getSystemService(NotificationManager::class.java).cancel(TAG, sender.hashCode()) }
    }

    /** التطبيق في الواجهة: الرسائل تصل عبر القناة، فتُزال إشعاراتها كلها */
    fun clearAll(context: Context) {
        val manager = context.getSystemService(NotificationManager::class.java)
        runCatching { manager.activeNotifications.filter { it.tag == TAG }.forEach { manager.cancel(TAG, it.id) } }
    }
}
