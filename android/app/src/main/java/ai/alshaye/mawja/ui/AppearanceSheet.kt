package ai.alshaye.mawja.ui

import ai.alshaye.mawja.AppText
import ai.alshaye.mawja.Appearance
import ai.alshaye.mawja.L10n
import ai.alshaye.mawja.Lang
import ai.alshaye.mawja.Palette
import ai.alshaye.mawja.ThemeAccent
import ai.alshaye.mawja.ThemeMode
import ai.alshaye.mawja.tr
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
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
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.BrightnessMedium
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.DarkMode
import androidx.compose.material.icons.filled.LightMode
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

/** صفحة المظهر: معاينة حية، ثم الوضع، ثم اللون، وزر التطبيق. كما في الآيفون. */
@Composable
fun AppearanceSheet(onDismiss: () -> Unit) {
    var accent by remember { mutableStateOf(Appearance.accent) }
    var mode by remember { mutableStateOf(Appearance.mode) }
    val systemDark = isSystemInDarkTheme()
    val previewLight = mode == ThemeMode.LIGHT || (mode == ThemeMode.SYSTEM && !systemDark)
    val changed = accent != Appearance.accent || mode != Appearance.mode

    MawjaSheet(tr("المظهر", "Appearance"), onDismiss) {
        AppearancePreview(Palette(accent, previewLight))
        Label(tr("الوضع", "Mode"))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            ThemeMode.entries.forEach { item ->
                val selected = mode == item
                val shape = RoundedCornerShape(18.dp)
                Column(
                    Modifier.weight(1f).clip(shape)
                        .then(if (selected) Modifier.background(Brush.verticalGradient(listOf(Brand.glow, Brand.mint))) else Modifier.glass(shape))
                        .clickable(role = Role.RadioButton) { mode = item }.semantics { this.selected = selected }
                        .padding(vertical = 12.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    val icon = when (item) { ThemeMode.DARK -> Icons.Filled.DarkMode; ThemeMode.LIGHT -> Icons.Filled.LightMode; ThemeMode.SYSTEM -> Icons.Filled.BrightnessMedium }
                    Icon(icon, null, tint = if (selected) Brand.ink else Brand.text, modifier = Modifier.size(20.dp))
                    Text(item.title, style = tajawal(15, FontWeight.Medium, if (selected) Brand.ink else Brand.text))
                }
            }
        }
        Label(tr("اللون", "Color"), Modifier.padding(top = 12.dp))
        ThemeAccent.entries.chunked(3).forEach { row ->
            Row(Modifier.padding(bottom = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                row.forEach { item ->
                    val palette = Palette(item, previewLight)
                    val selected = accent == item
                    val shape = RoundedCornerShape(20.dp)
                    Column(
                        Modifier.weight(1f).glass(shape)
                            .then(if (selected) Modifier.border(1.5.dp, palette.color(0x4FF0B0), shape) else Modifier)
                            .clickable(role = Role.RadioButton) { accent = item }.semantics { this.selected = selected }
                            .padding(vertical = 14.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        Box(
                            Modifier.size(44.dp)
                                .shadow(if (selected) 10.dp else 0.dp, CircleShape, ambientColor = palette.color(0x4FF0B0), spotColor = palette.color(0x4FF0B0))
                                .background(orb(palette, 44f), CircleShape).border(1.dp, Color.White.copy(alpha = 0.5f), CircleShape),
                            contentAlignment = Alignment.Center,
                        ) { if (selected) Icon(Icons.Filled.Check, null, tint = palette.color(0x04241A), modifier = Modifier.size(20.dp)) }
                        Text(item.title, style = tajawal(13, if (selected) FontWeight.Bold else FontWeight.Medium, if (selected) Brand.text else Brand.secondaryText),
                             maxLines = 1, modifier = Modifier.padding(top = 8.dp, start = 4.dp, end = 4.dp))
                    }
                }
            }
        }
        Box(Modifier.padding(top = 10.dp).alpha(if (changed) 1f else 0.45f)) {
            PrimaryButton(tr("تطبيق", "Apply"), enabled = changed) { Appearance.apply(accent, mode) }
        }
        Text(
            tr("الزمرّدي الداكن هو مظهر موجة الأصلي. «تلقائي» يتبع الوضع الفاتح أو الداكن في الجوال.",
               "Dark Emerald is Mawja's original look. Automatic follows your phone's light or dark setting."),
            style = tajawal(13, color = Brand.secondaryText), modifier = Modifier.padding(top = 10.dp, start = 4.dp, end = 4.dp),
        )
    }
}

@Composable
private fun Label(text: String, modifier: Modifier = Modifier) {
    Text(text, style = tajawal(13, color = Brand.secondaryText), modifier = modifier.padding(horizontal = 4.dp, vertical = 6.dp))
}

/** دائرة مضيئة بلون السمة: لمعة من الأعلى ثم الأساسي ثم العميق */
private fun orb(palette: Palette, @Suppress("UNUSED_PARAMETER") size: Float) = Brush.radialGradient(
    0f to palette.color(0x7BFFC9), 0.45f to palette.color(0x4FF0B0), 1f to palette.color(0x0B6B4E),
)

/** شاشة رئيسية مصغّرة بألوان السمة المختارة */
@Composable
private fun AppearancePreview(palette: Palette) {
    val shape = RoundedCornerShape(28.dp)
    val glow = palette.color(0x4FF0B0)
    val text = palette.color(0xFFFFFF)
    Box(
        Modifier.fillMaxWidth().height(250.dp).clip(shape).background(palette.color(0x020504))
            .drawBehind { drawRect(Brush.radialGradient(listOf(palette.color(0x061610), Color.Transparent), center = Offset(size.width / 2, 0f), radius = size.width)) }
            .border(1.dp, glow.copy(alpha = 0.3f), shape),
    ) {
        WaveRibbon(Modifier.fillMaxWidth().padding(top = 72.dp).height(90.dp), mirrored = L10n.current == Lang.EN, animated = false, palette = palette)
        Column(Modifier.fillMaxSize().padding(18.dp)) {
            Text(AppText.appName, style = tajawal(30, FontWeight.Bold, text))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(7.dp).background(glow, CircleShape))
                Spacer(Modifier.width(6.dp))
                Text(tr("جاهز لاستقبال المكالمات", "Ready to receive calls"), style = tajawal(12, color = glow))
            }
            Spacer(Modifier.weight(1f))
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                listOf("a", "b", "c").forEachIndexed { index, id ->
                    Box(contentAlignment = Alignment.Center) {
                        if (index == 1) Box(Modifier.size(46.dp).border(2.dp, glow, CircleShape))
                        AvatarView(if (L10n.current == Lang.AR) listOf("خ", "ن", "ع")[index] else listOf("K", "N", "A")[index], id, size = 38.dp)
                    }
                }
                Spacer(Modifier.weight(1f))
                Box(Modifier.size(44.dp).shadow(10.dp, CircleShape, ambientColor = glow, spotColor = glow).background(orb(palette, 44f), CircleShape), contentAlignment = Alignment.Center) {
                    Icon(Icons.Filled.Add, null, tint = palette.color(0x04241A), modifier = Modifier.size(22.dp))
                }
            }
            Row(
                Modifier.padding(top = 10.dp).fillMaxWidth().clip(CircleShape).background(text.copy(alpha = 0.055f)).border(1.dp, glow.copy(alpha = 0.22f), CircleShape)
                    .padding(horizontal = 14.dp, vertical = 9.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(tr("جهات الاتصال", "Contacts"), style = tajawal(15, FontWeight.Bold, text), modifier = Modifier.weight(1f))
                Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, null, tint = glow, modifier = Modifier.size(18.dp))
            }
        }
    }
}
