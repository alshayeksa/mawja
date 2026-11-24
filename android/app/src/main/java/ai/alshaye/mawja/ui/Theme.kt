package ai.alshaye.mawja.ui

import ai.alshaye.mawja.AppText
import ai.alshaye.mawja.Config
import ai.alshaye.mawja.L10n
import ai.alshaye.mawja.R
import ai.alshaye.mawja.tr
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.BlurredEdgeTreatment
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

/** ألوان العلامة. الواجهة داكنة دائمًا. */
object Brand {
    val green = Color(0xFF13684F)
    val deepGreen = Color(0xFF0B4F3D)
    val mint = Color(0xFF22B085)
    val glow = Color(0xFF4FF0B0)          // النص والأيقونات المضيئة
    val ink = Color(0xFF04241A)           // نص داكن فوق الأزرار المضيئة
    val accept = Color(0xFF2FBF71)
    val decline = Color(0xFFE5484D)
    val secondaryText = Color.White.copy(alpha = 0.55f)
    val base = Color(0xFF020504)
    val sheet = Color(0xFF07110D)         // خلفية النوافذ والقوائم

    private val palette = listOf(
        Color(0xFF1E8E6C), Color(0xFFB07A3F), Color(0xFF4D7FB5),
        Color(0xFF5B4B8A), Color(0xFFBD616E), Color(0xFF3F94A0),
    )

    /** لون ثابت لكل جهة اتصال حسب معرّفها */
    fun avatarColor(id: String): Color = palette[id.sumOf { it.code } % palette.size]
}

private val Tajawal = FontFamily(
    Font(R.font.tajawal_light, FontWeight.Light),
    Font(R.font.tajawal_regular, FontWeight.Normal),
    Font(R.font.tajawal_medium, FontWeight.Medium),
    Font(R.font.tajawal_bold, FontWeight.Bold),
)

/** خط العلامة: تجوال (Tajawal، ترخيص OFL) للعربية والإنجليزية */
fun tajawal(size: Int, weight: FontWeight = FontWeight.Normal, color: Color = Color.White) =
    TextStyle(fontFamily = Tajawal, fontSize = size.sp, fontWeight = weight, color = color)

/** سمة التطبيق: ألوان داكنة، خط تجوال، واتجاه الكتابة حسب لغة الواجهة */
@Composable
fun MawjaTheme(content: @Composable () -> Unit) {
    val scheme = darkColorScheme(
        primary = Brand.glow, onPrimary = Brand.ink, background = Brand.base, surface = Brand.sheet,
        onBackground = Color.White, onSurface = Color.White, error = Brand.decline,
    )
    MaterialTheme(colorScheme = scheme) {
        CompositionLocalProvider(
            LocalLayoutDirection provides L10n.current.direction,
            androidx.compose.material3.LocalTextStyle provides tajawal(17),
            content = content,
        )
    }
}

/** خلفية التطبيق: أسود مخضرّ مع إضاءة خفيفة من الأعلى */
@Composable
fun AppBackground(modifier: Modifier = Modifier) {
    Box(
        modifier.fillMaxSize().background(Brand.base).drawBehind {
            drawRect(
                Brush.radialGradient(
                    listOf(Color(0xFF061610), Color.Transparent),
                    center = Offset(size.width / 2, 0f), radius = 520.dp.toPx(),
                )
            )
        }
    )
}

/** سطح زجاجي: تعبئة شفافة وحد أخضر خافت */
fun Modifier.glass(shape: Shape): Modifier =
    clip(shape).background(Color.White.copy(alpha = 0.055f)).border(1.dp, Brand.glow.copy(alpha = 0.22f), shape)

/** الزر الرئيسي: أخضر مضيء بنص داكن */
@Composable
fun PrimaryButton(text: String, modifier: Modifier = Modifier, enabled: Boolean = true, onClick: () -> Unit) {
    val shape = RoundedCornerShape(18.dp)
    Box(
        modifier.fillMaxWidth()
            .shadow(if (enabled) 10.dp else 0.dp, shape, ambientColor = Brand.glow, spotColor = Brand.glow)
            .clip(shape)
            .background(Brush.verticalGradient(listOf(Brand.glow, Brand.mint)))
            .clickable(enabled = enabled, onClick = onClick)
            .padding(vertical = 15.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(text, style = tajawal(17, FontWeight.Bold, Brand.ink), textAlign = TextAlign.Center)
    }
}

/** زر ثانوي زجاجي بنص مضيء */
@Composable
fun GlassButton(text: String, modifier: Modifier = Modifier, icon: @Composable (() -> Unit)? = null, onClick: () -> Unit) {
    Row(
        modifier.fillMaxWidth().glass(RoundedCornerShape(18.dp)).clickable(onClick = onClick).padding(vertical = 14.dp),
        horizontalArrangement = androidx.compose.foundation.layout.Arrangement.Center,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (icon != null) {
            icon()
            Spacer(Modifier.width(8.dp))
        }
        Text(text, style = tajawal(17, FontWeight.Medium, Brand.glow))
    }
}

/** موجة العلامة: خطوط رفيعة مضيئة تلتف حول بعضها وتتحرك بهدوء */
@Composable
fun WaveRibbon(modifier: Modifier = Modifier, mirrored: Boolean = false, animated: Boolean = true) {
    var phase by remember { mutableFloatStateOf(0f) }
    LaunchedEffect(animated) {
        if (!animated) return@LaunchedEffect
        val offset = phase
        val start = withFrameNanos { it }
        while (true) withFrameNanos { phase = offset + (it - start) / 1e9f * 0.22f }
    }
    Box(modifier.clearAndSetSemantics {}) {
        // التوهج: نفس الخطوط أعرض ومموّهة
        Canvas(Modifier.fillMaxSize().blur(7.dp, BlurredEdgeTreatment.Unbounded)) {
            drawWave(phase, mirrored, strokeWidth = 1.8.dp.toPx(), alpha = 0.16f)
        }
        Canvas(Modifier.fillMaxSize()) {
            drawWave(phase, mirrored, strokeWidth = 0.6.dp.toPx(), alpha = 0.6f)
        }
    }
}

private val waveColors = arrayOf(
    0f to Color(0xFF1FD38E), 0.42f to Color(0xFF7BFFC9), 0.55f to Color(0xFFF2FFF9),
    0.68f to Color(0xFF5BF0B4), 1f to Color(0xFF17B57A),
)

private fun DrawScope.drawWave(phase: Float, mirrored: Boolean, strokeWidth: Float, alpha: Float) {
    val width = size.width
    val height = size.height
    if (width <= 0f) return
    val brush = Brush.horizontalGradient(*waveColors, startX = if (mirrored) width else 0f, endX = if (mirrored) 0f else width)
    val count = 30
    val step = 6.dp.toPx()
    val margin = 10.dp.toPx()
    val bulge = 14.dp.toPx()
    val path = Path()
    for (index in 0 until count) {
        val k = index.toFloat() / (count - 1) - 0.5f
        path.rewind()
        var x = -margin
        var first = true
        while (x <= width + margin) {
            val t = (if (mirrored) width - x else x) / width
            val center = height * 0.50f + height * 0.26f * sin(t * 2 * PI.toFloat() * 0.95f + 0.4f + phase) - height * 0.06f * t
            val spread = height * 0.30f * sin(t * 2 * PI.toFloat() * 0.72f + 1.15f + phase * 0.6f) * (0.75f + 0.25f * cos(t * 5))
            val y = center + k * spread + k * k * bulge
            if (first) path.moveTo(x, y) else path.lineTo(x, y)
            first = false
            x += step
        }
        drawPath(path, brush, alpha = alpha, style = Stroke(strokeWidth))
    }
}

/** شعار موجة بزوايا مستديرة */
@Composable
fun LogoView(size: Dp, modifier: Modifier = Modifier) {
    val shape = RoundedCornerShape(size * 0.2237f)
    Image(
        painterResource(R.drawable.mawja_logo),
        contentDescription = tr("شعار موجة", "Mawja logo"),
        modifier = modifier.size(size).shadow(18.dp, shape, ambientColor = Brand.glow, spotColor = Brand.glow).clip(shape),
    )
}

/** صورة جهة الاتصال: دائرة ملونة فيها الحرف الأول */
@Composable
fun AvatarView(name: String, id: String, size: Dp = 44.dp, color: Color? = null) {
    val trimmed = name.trim()
    val initial = if (trimmed.isEmpty()) "" else trimmed.substring(0, trimmed.offsetByCodePoints(0, 1)).uppercase()
    Box(
        Modifier.size(size).background(color ?: Brand.avatarColor(id), CircleShape).clearAndSetSemantics {},
        contentAlignment = Alignment.Center,
    ) {
        Text(initial, style = tajawal((size.value * 0.42f).toInt(), FontWeight.Medium))
    }
}

/** علامة المطوّر: كبسولة زجاجية فيها شعار SA والاسم بلغة الواجهة، تفتح alshaye.ai */
@Composable
fun DeveloperMark() {
    val open = rememberUrlOpener()
    // الشعار يسار والاسم يمين في اللغتين
    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
        Row(
            Modifier.glass(CircleShape).clickable(onClickLabel = tr("موقع المطوّر", "Developer website")) { open(Config.DEVELOPER_SITE) }
                .padding(start = 5.dp, end = 12.dp, top = 4.dp, bottom = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                Modifier.size(26.dp).background(Brush.linearGradient(listOf(Brand.deepGreen, Brand.mint)), CircleShape),
                contentAlignment = Alignment.Center,
            ) { Text("SA", style = tajawal(10, FontWeight.Bold)) }
            Spacer(Modifier.width(7.dp))
            Box(Modifier.width(1.dp).height(16.dp).background(Color.White.copy(alpha = 0.25f)))
            Spacer(Modifier.width(7.dp))
            Text(AppText.developer, style = tajawal(13, FontWeight.Medium), maxLines = 1)
        }
    }
}

/** يفتح رابطًا في المتصفح أو المتجر */
@Composable
fun rememberUrlOpener(): (String) -> Unit {
    val context = LocalContext.current
    return remember(context) {
        { url: String -> runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) } }
    }
}
