package ai.alshaye.mawja

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Shader
import android.os.Bundle
import android.view.View
import android.widget.RemoteViews
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.core.content.res.ResourcesCompat
import org.json.JSONArray

/**
 * ودجت الشاشة الرئيسية، كما في الآيفون: «اتصال سريع» (صغير، شخص واحد) و«جهات الاتصال» (متوسط، حتى أربعة).
 * المستخدم يختار من يظهر عند إضافة الودجت. الضغط على الشخص يفتح التطبيق ويبدأ الاتصال.
 * الودجت لا يتصل بالشبكة: يقرأ الأسماء من جهات الاتصال المحفوظة في الجوال.
 */
object Widgets {
    const val ACTION_CALL = "ai.alshaye.mawja.WIDGET_CALL"
    const val EXTRA_ID = "id"
    const val EXTRA_TOKEN = "token"

    /** رمز سري يرافق ضغطة الودجت، فلا يستطيع تطبيق آخر أن يبدأ مكالمة بفتح التطبيق بمعرّف */
    val token: String
        get() = LocalStore.prefs.getString("widget.token", null) ?: Identity.randomBase64URL(16).also {
            LocalStore.prefs.edit().putString("widget.token", it).apply()
        }

    fun chosen(widgetId: Int): List<String> = runCatching {
        val array = JSONArray(LocalStore.prefs.getString("widget.$widgetId", "[]"))
        (0 until array.length()).map { array.getString(it) }
    }.getOrDefault(emptyList())

    fun choose(context: Context, widgetId: Int, ids: List<String>) {
        LocalStore.prefs.edit().putString("widget.$widgetId", JSONArray(ids).toString()).apply()
        refresh(context)
    }

    fun forget(widgetIds: IntArray) {
        val edit = LocalStore.prefs.edit()
        widgetIds.forEach { edit.remove("widget.$it") }
        edit.apply()
    }

    /** يعيد رسم كل الودجتات (بعد تعديل اسم أو حذف جهة اتصال) */
    fun refresh(context: Context) {
        val manager = AppWidgetManager.getInstance(context)
        for ((provider, small) in listOf(QuickCallWidget::class.java to true, ContactsWidget::class.java to false)) {
            manager.getAppWidgetIds(ComponentName(context, provider)).forEach { update(context, manager, it, small) }
        }
    }

    fun update(context: Context, manager: AppWidgetManager, widgetId: Int, small: Boolean) {
        val all = AppModel.contacts
        val people = chosen(widgetId).mapNotNull { id -> all.firstOrNull { it.id == id } }.take(if (small) 1 else 4)
        val views = RemoteViews(context.packageName, if (small) R.layout.widget_quick else R.layout.widget_contacts)
        views.setTextViewText(R.id.widget_title, AppText.appName)
        views.setTextViewText(R.id.widget_subtitle, tr("MAWJA", "موجة"))
        // بلا اختيار: الضغط يفتح إعداد الودجت
        val empty = people.isEmpty()
        views.setViewVisibility(R.id.widget_empty, if (empty) View.VISIBLE else View.GONE)
        views.setTextViewText(R.id.widget_empty, tr("اضغط لاختيار جهة اتصال", "Tap to choose a contact"))
        if (empty) {
            val configure = Intent(context, WidgetConfigActivity::class.java)
                .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            views.setOnClickPendingIntent(R.id.widget_root, PendingIntent.getActivity(context, widgetId, configure, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
        }
        val slots = if (small) listOf(R.id.slot0) else listOf(R.id.slot0, R.id.slot1, R.id.slot2, R.id.slot3)
        val avatars = if (small) listOf(R.id.avatar0) else listOf(R.id.avatar0, R.id.avatar1, R.id.avatar2, R.id.avatar3)
        val names = if (small) listOf(R.id.name0) else listOf(R.id.name0, R.id.name1, R.id.name2, R.id.name3)
        slots.forEachIndexed { index, slot ->
            val contact = people.getOrNull(index)
            if (contact == null) {
                views.setViewVisibility(slot, if (small || empty) View.GONE else View.INVISIBLE)
                return@forEachIndexed
            }
            views.setViewVisibility(slot, View.VISIBLE)
            views.setImageViewBitmap(avatars[index], avatar(context, contact, if (small) 68 else 50))
            views.setTextViewText(names[index], contact.name)
            views.setContentDescription(slot, tr("اتصال بـ ${contact.name}", "Call ${contact.name}"))
            val call = Intent(context, MainActivity::class.java).setAction(ACTION_CALL)
                .putExtra(EXTRA_ID, contact.id).putExtra(EXTRA_TOKEN, token)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            views.setOnClickPendingIntent(slot, PendingIntent.getActivity(context, (widgetId * 10 + index), call, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
        }
        runCatching { manager.updateAppWidget(widgetId, views) }
    }

    /** صورة الشخص: دائرة بلونه وحرفه الأول، وشارة اتصال خضراء في الزاوية */
    private fun avatar(context: Context, contact: Contact, sizeDp: Int): Bitmap {
        val density = context.resources.displayMetrics.density
        val size = (sizeDp * density).toInt()
        val badge = size * 0.36f
        val full = (size + badge * 0.2f).toInt()
        val bitmap = Bitmap.createBitmap(full, full, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        paint.color = AVATAR_COLORS[contact.id.sumOf { it.code } % AVATAR_COLORS.size]
        canvas.drawCircle(size / 2f, size / 2f, size / 2f, paint)
        val name = contact.name.trim()
        val initial = if (name.isEmpty()) "" else name.substring(0, name.offsetByCodePoints(0, 1)).uppercase()
        paint.color = 0xFFFFFFFF.toInt()
        paint.textSize = size * 0.42f
        paint.textAlign = Paint.Align.CENTER
        paint.typeface = runCatching { ResourcesCompat.getFont(context, R.font.tajawal_medium) }.getOrNull()
        val metrics = paint.fontMetrics
        canvas.drawText(initial, size / 2f, size / 2f - (metrics.ascent + metrics.descent) / 2, paint)
        // الشارة
        val cx = full - badge / 2f
        val cy = full - badge / 2f
        paint.shader = null
        paint.color = 0xFF04100C.toInt()
        canvas.drawCircle(cx, cy, badge / 2f + 2 * density, paint)
        paint.shader = LinearGradient(cx, cy - badge / 2, cx, cy + badge / 2, 0xFF4FF0B0.toInt(), 0xFF22B085.toInt(), Shader.TileMode.CLAMP)
        canvas.drawCircle(cx, cy, badge / 2f, paint)
        paint.shader = null
        paint.color = 0xFF04241A.toInt()
        paint.style = Paint.Style.FILL
        canvas.drawPath(phonePath(cx, cy, badge * 0.5f), paint)
        return bitmap
    }

    /** سماعة هاتف مبسّطة بحجم s حول المركز */
    private fun phonePath(cx: Float, cy: Float, s: Float): Path {
        // مسار أيقونة الهاتف من Material (24×24) بعد تحجيمه
        val scale = s / 24f
        val path = androidx.core.graphics.PathParser.createPathFromPathData(
            "M6.62,10.79c1.44,2.83 3.76,5.14 6.59,6.59l2.2,-2.2c0.27,-0.27 0.67,-0.36 1.02,-0.24 1.12,0.37 2.33,0.57 3.57,0.57 0.55,0 1,0.45 1,1V20c0,0.55 -0.45,1 -1,1 -9.39,0 -17,-7.61 -17,-17 0,-0.55 0.45,-1 1,-1h3.5c0.55,0 1,0.45 1,1 0,1.25 0.2,2.45 0.57,3.57 0.11,0.35 0.03,0.74 -0.25,1.02l-2.2,2.2z")
        val matrix = android.graphics.Matrix().apply {
            postScale(scale, scale)
            postTranslate(cx - 12 * scale, cy - 12 * scale)
        }
        path.transform(matrix)
        return path
    }

    private val AVATAR_COLORS = intArrayOf(0xFF1E8E6C.toInt(), 0xFFB07A3F.toInt(), 0xFF4D7FB5.toInt(), 0xFF5B4B8A.toInt(), 0xFFBD616E.toInt(), 0xFF3F94A0.toInt())

    /** ضغطة من الودجت: يُقبل الاتصال فقط إن صحّ الرمز */
    fun isValid(intent: Intent) = intent.action == ACTION_CALL && intent.getStringExtra(EXTRA_TOKEN) == token
}

/** «اتصال سريع»: شخص واحد */
class QuickCallWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) = ids.forEach { Widgets.update(context, manager, it, small = true) }
    override fun onDeleted(context: Context, ids: IntArray) = Widgets.forget(ids)
}

/** «جهات الاتصال»: حتى أربعة أشخاص */
class ContactsWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) = ids.forEach { Widgets.update(context, manager, it, small = false) }
    override fun onDeleted(context: Context, ids: IntArray) = Widgets.forget(ids)
}

/** يختار المستخدم من يظهر في الودجت عند إضافته أو تعديله */
class WidgetConfigActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        // أيقونات شريط الحالة حسب المظهر المختار
        val style = if (Appearance.light) androidx.activity.SystemBarStyle.light(android.graphics.Color.TRANSPARENT, android.graphics.Color.TRANSPARENT)
                    else androidx.activity.SystemBarStyle.dark(android.graphics.Color.TRANSPARENT)
        enableEdgeToEdge(style, style)
        super.onCreate(savedInstanceState)
        val widgetId = intent?.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID) ?: AppWidgetManager.INVALID_APPWIDGET_ID
        setResult(RESULT_CANCELED, Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId))
        if (widgetId == AppWidgetManager.INVALID_APPWIDGET_ID) { finish(); return }
        val provider = AppWidgetManager.getInstance(this).getAppWidgetInfo(widgetId)?.provider?.className
        val limit = if (provider == QuickCallWidget::class.java.name) 1 else 4
        setContent {
            ai.alshaye.mawja.ui.MawjaTheme {
                ai.alshaye.mawja.ui.WidgetChooser(limit, Widgets.chosen(widgetId), onDone = { ids ->
                    Widgets.choose(this, widgetId, ids)
                    setResult(RESULT_OK, Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId))
                    finish()
                }, onCancel = { finish() })
            }
        }
    }
}
