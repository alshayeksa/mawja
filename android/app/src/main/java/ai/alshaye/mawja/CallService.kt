package ai.alshaye.mawja

import android.app.Application
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Person
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder

class MawjaApp : Application() {
    override fun onCreate() {
        super.onCreate()
        AppModel.init(this)
    }
}

/**
 * خدمة ظاهرة تعمل أثناء الرنين والمكالمة فقط:
 * - الرنين والتطبيق ليس ظاهرًا: إشعار مكالمة واردة فيه «قبول» و«رفض»، ويفتح شاشة كاملة فوق القفل.
 *   الخدمة تُبقي التطبيق حيًّا ليستمر الرنين ويصل إلغاء المتصل.
 * - المكالمة الجارية: يستمر الصوت والميكروفون إذا خرج المستخدم من التطبيق، وفي الإشعار زر الإنهاء.
 */
class CallService : Service() {
    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val name = intent?.getStringExtra(EXTRA_NAME) ?: AppText.appName
        when (intent?.action) {
            ACTION_END -> {
                AppModel.hangUp()
                stopSelf()
            }
            ACTION_DECLINE -> {
                AppModel.decline()
                stopSelf()
            }
            ACTION_RING -> foreground(incomingNotification(name), ServiceInfo.FOREGROUND_SERVICE_TYPE_PHONE_CALL, fallback = true)
            else -> foreground(ongoingNotification(name), ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE, fallback = false)
        }
        return START_NOT_STICKY
    }

    private fun foreground(notification: Notification, type: Int, fallback: Boolean) {
        try {
            if (Build.VERSION.SDK_INT >= 30) startForeground(NOTIFICATION_ID, notification, type) else startForeground(NOTIFICATION_ID, notification)
        } catch (_: Exception) {
            // النظام رفض الخدمة: إشعار المكالمة الواردة يُعرض على الأقل، والمكالمة الجارية تستمر ما دام التطبيق ظاهرًا
            if (fallback) runCatching { getSystemService(NotificationManager::class.java).notify(NOTIFICATION_ID, notification) }
            stopSelf()
        }
    }

    private fun openApp(action: String? = null, request: Int): PendingIntent = PendingIntent.getActivity(
        this, request,
        Intent(this, MainActivity::class.java).setAction(action).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )

    private fun serviceAction(action: String, request: Int): PendingIntent = PendingIntent.getService(
        this, request, Intent(this, CallService::class.java).setAction(action),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )

    private fun incomingNotification(name: String): Notification {
        // القناة صامتة: الرنين والاهتزاز يشغّلهما التطبيق نفسه ويتبعان وضع الجوال
        val channel = NotificationChannel(CHANNEL_INCOMING, tr("المكالمات الواردة", "Incoming calls"), NotificationManager.IMPORTANCE_HIGH).apply {
            setSound(null, null)
            enableVibration(false)
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        }
        getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
        val open = openApp(request = 0)
        val answer = openApp(ACTION_ANSWER, request = 2)
        val decline = serviceAction(ACTION_DECLINE, request = 3)
        val builder = Notification.Builder(this, CHANNEL_INCOMING)
            .setSmallIcon(R.drawable.ic_stat_call)
            .setContentTitle(name)
            .setContentText(tr("مكالمة موجة واردة", "Incoming Mawja call"))
            .setCategory(Notification.CATEGORY_CALL)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setContentIntent(open)
            .setFullScreenIntent(open, true)
        if (Build.VERSION.SDK_INT >= 31) {
            val caller = Person.Builder().setName(name).setImportant(true).build()
            builder.style = Notification.CallStyle.forIncomingCall(caller, decline, answer)
        } else {
            builder.addAction(Notification.Action.Builder(null, tr("رفض", "Decline"), decline).build())
            builder.addAction(Notification.Action.Builder(null, tr("قبول", "Accept"), answer).build())
        }
        return builder.build()
    }

    private fun ongoingNotification(name: String): Notification {
        getSystemService(NotificationManager::class.java).createNotificationChannel(
            NotificationChannel(CHANNEL_ONGOING, tr("المكالمة الجارية", "Ongoing call"), NotificationManager.IMPORTANCE_LOW)
        )
        return Notification.Builder(this, CHANNEL_ONGOING)
            .setSmallIcon(R.drawable.ic_stat_call)
            .setContentTitle(name)
            .setContentText(tr("مكالمة موجة جارية", "Mawja call in progress"))
            .setCategory(Notification.CATEGORY_CALL)
            .setOngoing(true)
            .setContentIntent(openApp(request = 0))
            .addAction(Notification.Action.Builder(null, tr("إنهاء", "End"), serviceAction(ACTION_END, request = 1)).build())
            .build()
    }

    companion object {
        const val ACTION_ANSWER = "ai.alshaye.mawja.ANSWER"
        private const val ACTION_RING = "ai.alshaye.mawja.RING"
        private const val ACTION_DECLINE = "ai.alshaye.mawja.DECLINE"
        private const val ACTION_END = "ai.alshaye.mawja.END_CALL"
        private const val EXTRA_NAME = "name"
        private const val CHANNEL_ONGOING = "call"
        private const val CHANNEL_INCOMING = "incoming"
        private const val CHANNEL_MISSED = "missed"
        private const val NOTIFICATION_ID = 1
        private const val MISSED_ID = 2

        /** مكالمة جارية */
        fun start(context: Context, peerName: String) = launch(context, null, peerName)

        /** مكالمة واردة والتطبيق ليس ظاهرًا */
        fun ring(context: Context, callerName: String) = launch(context, ACTION_RING, callerName)

        private fun launch(context: Context, action: String?, name: String) {
            runCatching {
                context.startForegroundService(Intent(context, CallService::class.java).setAction(action).putExtra(EXTRA_NAME, name))
            }
        }

        fun stop(context: Context) {
            context.stopService(Intent(context, CallService::class.java))
            context.getSystemService(NotificationManager::class.java).cancel(NOTIFICATION_ID)
        }

        /** مكالمة لم يُرد عليها والتطبيق ليس ظاهرًا */
        fun notifyMissed(context: Context, callerName: String) {
            val manager = context.getSystemService(NotificationManager::class.java)
            manager.createNotificationChannel(
                NotificationChannel(CHANNEL_MISSED, tr("المكالمات الفائتة", "Missed calls"), NotificationManager.IMPORTANCE_DEFAULT)
            )
            val open = PendingIntent.getActivity(
                context, 0, Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP),
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
            )
            val notification = Notification.Builder(context, CHANNEL_MISSED)
                .setSmallIcon(R.drawable.ic_stat_call)
                .setContentTitle(tr("مكالمة فائتة", "Missed call"))
                .setContentText(callerName)
                .setCategory(Notification.CATEGORY_MISSED_CALL)
                .setAutoCancel(true)
                .setContentIntent(open)
                .build()
            runCatching { manager.notify(MISSED_ID, notification) }
        }
    }
}
