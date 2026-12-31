package ai.alshaye.mawja

import ai.alshaye.mawja.ui.MawjaRoot
import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.app.PictureInPictureParams
import android.content.res.Configuration
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.util.Rational
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.LaunchedEffect

class MainActivity : ComponentActivity() {
    private var microphoneCallback: ((Boolean) -> Unit)? = null
    private val microphoneLauncher = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        microphoneCallback?.invoke(granted)
        microphoneCallback = null
    }
    private val requester: ((Boolean) -> Unit) -> Unit = { callback ->
        microphoneCallback = callback
        microphoneLauncher.launch(Manifest.permission.RECORD_AUDIO)
    }
    private var cameraCallback: ((Boolean) -> Unit)? = null
    private val cameraLauncher = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        cameraCallback?.invoke(granted)
        cameraCallback = null
    }
    private val firstRunLauncher = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {}
    private var answerOnResume = false

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge(SystemBarStyle.dark(Color.TRANSPARENT), SystemBarStyle.dark(Color.TRANSPARENT))
        super.onCreate(savedInstanceState)
        AppModel.microphoneRequester = requester
        AppModel.cameraRequester = { callback ->
            cameraCallback = callback
            cameraLauncher.launch(Manifest.permission.CAMERA)
        }
        showOverLockScreen(AppModel.incoming != null || AppModel.call != null)
        if (savedInstanceState == null) handle(intent)
        requestPermissionsOnFirstRun()
        setContent {
            // المكالمة الواردة والجارية تظهران فوق شاشة القفل
            val inCall = AppModel.incoming != null || AppModel.call != null
            LaunchedEffect(inCall) { showOverLockScreen(inCall) }
            // مكالمة فيها فيديو: الخروج من التطبيق يصغّرها إلى نافذة عائمة فتستمر الكاميرا
            val floating = AppModel.call?.showsVideo == true
            LaunchedEffect(floating) { allowFloating(floating) }
            // أيقونات شريط الحالة داكنة فوق المظهر الفاتح
            val light = Appearance.light
            LaunchedEffect(light) {
                val style = if (light) SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT) else SystemBarStyle.dark(Color.TRANSPARENT)
                enableEdgeToEdge(style, style)
            }
            MawjaRoot()
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        showOverLockScreen(AppModel.incoming != null || AppModel.call != null)
        handle(intent)
    }

    private val canFloat by lazy { packageManager.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE) }

    private fun floatingParams(auto: Boolean) = PictureInPictureParams.Builder().setAspectRatio(Rational(9, 16)).apply {
        if (Build.VERSION.SDK_INT >= 31) setAutoEnterEnabled(auto)
    }.build()

    private fun allowFloating(allowed: Boolean) {
        if (!canFloat) return
        runCatching { setPictureInPictureParams(floatingParams(allowed)) }
        // انتهى الفيديو أو المكالمة والنافذة عائمة: تُغلق، والصوت (إن بقي) يستمر
        if (!allowed && isInPictureInPictureMode) moveTaskToBack(true)
    }

    /** قبل أندرويد 12 لا يفتح النظام النافذة العائمة وحده */
    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        if (canFloat && Build.VERSION.SDK_INT < 31 && AppModel.call?.showsVideo == true) runCatching { enterPictureInPictureMode(floatingParams(true)) }
    }

    override fun onPictureInPictureModeChanged(isInPictureInPictureMode: Boolean, newConfig: Configuration) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig)
        AppModel.isFloating = isInPictureInPictureMode
    }

    override fun onResume() {
        super.onResume()
        AppModel.call?.appReturned() // تطبيق آخر ربما أخذ الكاميرا والنافذة عائمة
        // القبول من الإشعار ينتظر ظهور التطبيق، لأن النظام لا يفتح الميكروفون لتطبيق في الخلفية
        if (answerOnResume) {
            answerOnResume = false
            AppModel.answer()
        }
    }

    override fun onStart() {
        super.onStart()
        AppModel.activate()
    }

    override fun onStop() {
        super.onStop()
        AppModel.deactivate()
    }

    override fun onDestroy() {
        if (AppModel.microphoneRequester === requester) AppModel.microphoneRequester = null
        super.onDestroy()
    }

    /** رابط دعوة فُتح من خارج التطبيق (mawja://u/<id>?n=<name>)، أو زر «قبول» في إشعار المكالمة الواردة */
    private fun handle(intent: Intent?) {
        intent?.getStringExtra(ChatNotifications.EXTRA_CHAT)?.let {
            AppModel.chatToOpen = it
            intent.removeExtra(ChatNotifications.EXTRA_CHAT)
        }
        when (intent?.action) {
            // ضغطة على شخص في الودجت (بالرمز السري فقط)
            Widgets.ACTION_CALL -> if (Widgets.isValid(intent)) {
                intent.getStringExtra(Widgets.EXTRA_ID)?.let { AppModel.callFromWidget(it) }
                intent.action = null
            }
            Intent.ACTION_VIEW -> intent.data?.let { AppModel.openLink(it.toString()) }
            CallService.ACTION_ANSWER -> answerOnResume = true
        }
    }

    private fun showOverLockScreen(show: Boolean) {
        if (Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(show)
            setTurnScreenOn(show)
        }
    }

    /**
     * الميكروفون والإشعارات يُطلبان مرة عند أول فتح:
     * قبول مكالمة من شاشة القفل لا يستطيع عرض طلب الإذن، وبلا إذن الإشعارات لا تظهر المكالمة والتطبيق مغلق.
     */
    private fun requestPermissionsOnFirstRun() {
        val prefs = LocalStore.prefs
        if (prefs.getBoolean("askedPermissions", false)) return
        prefs.edit().putBoolean("askedPermissions", true).apply()
        val wanted = buildList {
            add(Manifest.permission.RECORD_AUDIO)
            if (Build.VERSION.SDK_INT >= 33) add(Manifest.permission.POST_NOTIFICATIONS)
        }.filter { checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED }
        if (wanted.isNotEmpty()) firstRunLauncher.launch(wanted.toTypedArray())
    }
}
