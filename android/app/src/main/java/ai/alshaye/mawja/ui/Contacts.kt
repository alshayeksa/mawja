package ai.alshaye.mawja.ui

import ai.alshaye.mawja.AppModel
import ai.alshaye.mawja.Contact
import ai.alshaye.mawja.L10n
import ai.alshaye.mawja.Lang
import ai.alshaye.mawja.tr
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Chat
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Block
import androidx.compose.material.icons.filled.Call
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.filled.Videocam
import androidx.compose.material.icons.filled.Wifi
import androidx.compose.material.icons.automirrored.filled.Undo
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.outlined.StarOutline
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.zIndex
import kotlinx.coroutines.delay
import kotlin.math.ceil

/**
 * البطاقة الزجاجية الفخمة: تدرّج داكن، لمعة من الأعلى، وحافة مضيئة تخفت في الوسط.
 * lit = أخضر مضيء (الحالة مفعّلة).
 */
fun Modifier.premiumGlass(lit: Boolean = false): Modifier {
    val shape = RoundedCornerShape(26.dp)
    val bright = Brand.tone(0x7BFFC9)
    val fill = if (lit) Brush.linearGradient(listOf(Brand.tone(0x5CF5B8), Brand.tone(0x1FA87C)))
               else Brush.linearGradient(listOf(Brand.tone(0x162C24), Brand.tone(0x07100D)))
    val edge = if (lit) Brush.linearGradient(listOf(Color.White.copy(alpha = 0.85f), Brand.mint))
               else Brush.linearGradient(0f to bright.copy(alpha = 0.75f), 0.4f to Brand.glow.copy(alpha = 0.12f),
                                         0.62f to Brand.glow.copy(alpha = 0.08f), 1f to bright.copy(alpha = 0.5f))
    return this
        .shadow(14.dp, shape, ambientColor = if (lit) Brand.glow else Brand.mint, spotColor = if (lit) Brand.glow else Brand.mint)
        .clip(shape)
        .background(fill)
        .drawWithContent {
            // اللمعة من الأعلى
            drawRect(Brush.verticalGradient(listOf(Color.White.copy(alpha = if (lit) 0.25f else 0.08f), Color.Transparent), endY = size.height / 2))
            drawContent()
        }
        .border(1.dp, edge, shape)
}

/** خلية المفضّلة: دائرة كبيرة بالحرف الأول وشارة اتصال، والاسم تحتها. المتاح تحيط به حلقة خضراء و«متاح الآن». */
@OptIn(ExperimentalFoundationApi::class)
@Composable
fun FavoriteCell(contact: Contact, available: Boolean, modifier: Modifier = Modifier, onClick: () -> Unit, onLongClick: () -> Unit) {
    Column(
        modifier.clip(RoundedCornerShape(18.dp))
            .combinedClickable(onClickLabel = tr("اتصال بـ ${contact.name}", "Call ${contact.name}"), onClick = onClick, onLongClick = onLongClick)
            .padding(vertical = 4.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Box(Modifier.padding(6.dp), contentAlignment = Alignment.Center) {
            if (available) Box(Modifier.size(74.dp).border(2.5.dp, Brand.glow, CircleShape))
            Box(Modifier.shadow(if (available) 14.dp else 8.dp, CircleShape, ambientColor = Brand.glow, spotColor = Brand.glow)) {
                AvatarView(contact.name, contact.id, size = 62.dp)
            }
            Box(
                Modifier.align(Alignment.BottomEnd).offset(x = 3.dp, y = 3.dp).size(22.dp)
                    .background(Brush.verticalGradient(listOf(Brand.glow, Brand.mint)), CircleShape)
                    .border(2.dp, Brand.tone(0x04100C), CircleShape),
                contentAlignment = Alignment.Center,
            ) { Icon(Icons.Filled.Call, null, tint = Brand.ink, modifier = Modifier.size(11.dp)) }
        }
        Text(contact.name, style = tajawal(13, FontWeight.Medium), maxLines = 1, overflow = TextOverflow.Ellipsis)
        if (available) Text(tr("متاح الآن", "Available"), style = tajawal(11, FontWeight.Bold, Brand.glow), maxLines = 1)
    }
}

/** زر زجاجي يفتح نافذة جهات الاتصال: صور مصغّرة متراكبة، العنوان والعدد، وسهم */
@Composable
fun AllContactsButton(contacts: List<Contact>, onClick: () -> Unit) {
    val count = contacts.size
    val countText = if (L10n.current == Lang.EN) {
        if (count == 1) "1 person" else "$count people"
    } else when (count) {
        1 -> "شخص واحد"
        2 -> "شخصان"
        in 3..10 -> "$count أشخاص"
        else -> "$count شخصًا"
    }
    Row(
        Modifier.fillMaxWidth().premiumGlass().clickable(role = Role.Button, onClickLabel = tr("عرض جهات الاتصال", "Show contacts"), onClick = onClick)
            .padding(horizontal = 16.dp, vertical = 13.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        // عرض ثابت ليصطفّ العنوان مع زر «متاح للحديث»
        Row(Modifier.widthIn(min = 74.dp), horizontalArrangement = Arrangement.spacedBy((-11).dp)) {
            contacts.take(3).forEachIndexed { index, contact ->
                Box(Modifier.zIndex((3 - index).toFloat()).border(2.dp, Brand.tone(0x0A1612), CircleShape)) {
                    AvatarView(contact.name, contact.id, size = 32.dp)
                }
            }
        }
        Spacer(Modifier.width(14.dp))
        Column(Modifier.weight(1f)) {
            Text(tr("جهات الاتصال", "Contacts"), style = tajawal(17, FontWeight.Bold), maxLines = 1)
            Text(countText, style = tajawal(12, color = Brand.secondaryText), maxLines = 1)
        }
        Box(Modifier.size(34.dp).glass(CircleShape), contentAlignment = Alignment.Center) {
            Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, null, tint = Brand.glow, modifier = Modifier.size(22.dp))
        }
    }
}

/** زر «متاح للحديث»: ضغطة تشغّله نصف ساعة وأخرى تطفئه. علامة i تشرح الميزة. */
@Composable
fun AvailableCard(until: Long?, onToggle: () -> Unit, onInfo: () -> Unit) {
    // يُعاد الرسم كل 20 ثانية ليتحدّث الوقت الباقي
    var now by remember { mutableLongStateOf(System.currentTimeMillis()) }
    LaunchedEffect(until) {
        while (true) {
            now = System.currentTimeMillis()
            delay(20_000)
        }
    }
    val isOn = (until ?: 0) > now
    Row(Modifier.fillMaxWidth().premiumGlass(lit = isOn), verticalAlignment = Alignment.CenterVertically) {
        Row(
            Modifier.weight(1f)
                .semantics {
                    contentDescription = tr("متاح للحديث", "Available to talk")
                    stateDescription = if (isOn) tr("مفعّل", "On") else tr("متوقف", "Off")
                }
                .clickable(role = Role.Switch, onClick = onToggle)
                .padding(start = 16.dp, top = 13.dp, bottom = 13.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(Modifier.widthIn(min = 74.dp), contentAlignment = Alignment.CenterStart) {
                Box(
                    Modifier.padding(start = 0.dp).size(38.dp)
                        .background(if (isOn) Brand.ink else Brand.glow.copy(alpha = 0.10f), CircleShape)
                        .then(if (isOn) Modifier else Modifier.border(1.dp, Brand.glow.copy(alpha = 0.22f), CircleShape)),
                    contentAlignment = Alignment.Center,
                ) {
                    if (isOn) Box(Modifier.size(13.dp).shadow(5.dp, CircleShape, ambientColor = Brand.glow, spotColor = Brand.glow).background(Brand.glow, CircleShape))
                    else Box(Modifier.size(13.dp).border(1.5.dp, Brand.glow, CircleShape))
                }
            }
            Spacer(Modifier.width(14.dp))
            Column {
                Text(tr("متاح للحديث", "Available to talk"), style = tajawal(17, FontWeight.Bold, if (isOn) Brand.ink else Brand.text), maxLines = 1)
                Text(
                    if (isOn) remaining(until ?: now, now) else tr("لنصف ساعة", "For half an hour"),
                    style = tajawal(12, color = if (isOn) Brand.ink.copy(alpha = 0.75f) else Brand.secondaryText), maxLines = 1,
                )
            }
        }
        Icon(
            Icons.Outlined.Info, tr("شرح «متاح للحديث»", "About “Available to talk”"),
            tint = if (isOn) Brand.ink.copy(alpha = 0.7f) else Brand.text.copy(alpha = 0.5f),
            modifier = Modifier.padding(end = 10.dp).clip(CircleShape).clickable(role = Role.Button, onClick = onInfo).padding(7.dp).size(22.dp),
        )
    }
}

private fun remaining(until: Long, now: Long): String {
    val minutes = ceil((until - now) / 60_000.0).toInt().coerceAtLeast(1)
    if (L10n.current == Lang.EN) return if (minutes == 1) "1 minute left" else "$minutes minutes left"
    return when (minutes) {
        1 -> "باقي دقيقة واحدة"
        2 -> "باقي دقيقتان"
        in 3..10 -> "باقي $minutes دقائق"
        else -> "باقي $minutes دقيقة"
    }
}

/** نافذة شرح «متاح للحديث» */
@Composable
fun AvailableInfoSheet(onDismiss: () -> Unit) {
    MawjaSheet(null, onDismiss) {
        Column(Modifier.fillMaxWidth().padding(horizontal = 6.dp, vertical = 24.dp)) {
            Text(tr("متاح للحديث", "Available to talk"), style = tajawal(22, FontWeight.Bold))
            Text(
                tr("أخبر أصدقاءك أنك فاضٍ الآن، ليتصلوا بك دون خوف من إزعاجك.",
                   "Let your friends know you are free right now, so they can call without worrying about disturbing you."),
                style = tajawal(15, color = Brand.secondaryText), modifier = Modifier.padding(top = 4.dp),
            )
            InfoPoint(tr("نصف ساعة ثم ينطفئ وحده", "Half an hour, then it turns off"), tr("ويمكنك إطفاؤه قبلها بضغطة.", "You can turn it off sooner with one tap."))
            InfoPoint(tr("يراك من أضافك إلى جهات اتصاله", "Seen by people who have you in their contacts"),
                      tr("بحلقة خضراء حول صورتك. المحظورون لا يرونك.", "As a green ring around your picture. Blocked people never see it."))
            InfoPoint(tr("بلا إشعارات", "No notifications"),
                      tr("لا يُرسل تنبيه لأحد. من يفتح موجة يرى من هو متاح.", "Nobody gets an alert. Whoever opens Mawja sees who is available."))
            Spacer(Modifier.height(22.dp))
            PrimaryButton(tr("شكرًا على التوضيح", "Thanks for the explanation"), onClick = onDismiss)
        }
    }
}

/** «الجديد»: تظهر مرة واحدة بعد التحديث (AppModel.whatsNewPending) */
@Composable
fun WhatsNewSheet(onDismiss: () -> Unit) {
    MawjaSheet(null, onDismiss) {
        Column(Modifier.fillMaxWidth().padding(horizontal = 6.dp, vertical = 24.dp)) {
            Text(tr("الجديد في موجة", "What’s new in Mawja"), style = tajawal(26, FontWeight.Bold))
            if (ai.alshaye.mawja.Config.video.enabled) NewsItem(Icons.Filled.Videocam, tr("مكالمات الفيديو", "Video calls"),
                tr("أثناء المكالمة اضغط «الكاميرا» ليراك الطرف الآخر. تبدأ كل مكالمة صوتية، ولا تعمل كاميرتك إلا بضغطتك. يلزم أن يكون تطبيقه محدّثًا أيضًا.", "During a call, tap “Camera” so they can see you. Every call starts as audio, and your camera only turns on when you tap it. They need the latest version too."))
            NewsItem(Icons.AutoMirrored.Filled.Undo, tr("ضغطت بالخطأ؟", "Tapped by mistake?"),
                tr("أنهِ الاتصال خلال ثانيتين، فلا يرن جوال الطرف الآخر ولا تصله مكالمة فائتة.", "End the call within two seconds and their phone never rings or shows a missed call."))
            NewsItem(Icons.Filled.Wifi, tr("مكالمات أكثر ثباتًا", "Steadier calls"),
                tr("تستمر المكالمة عند انتقالك بين Wi‑Fi وبيانات الجوال.", "Your call keeps going when you move between Wi‑Fi and mobile data."))
            Spacer(Modifier.height(26.dp))
            PrimaryButton(tr("حسنًا", "Got it"), onClick = onDismiss)
        }
    }
}

@Composable
private fun NewsItem(icon: ImageVector, title: String, text: String) {
    Row(Modifier.padding(top = 20.dp)) {
        Box(Modifier.size(44.dp).glass(CircleShape), contentAlignment = Alignment.Center) {
            Icon(icon, null, tint = Brand.glow, modifier = Modifier.size(22.dp))
        }
        Spacer(Modifier.width(14.dp))
        Column {
            Text(title, style = tajawal(17, FontWeight.Bold))
            Text(text, style = tajawal(15, color = Brand.secondaryText))
        }
    }
}

@Composable
private fun InfoPoint(title: String, text: String) {
    Row(Modifier.padding(top = 14.dp)) {
        Box(Modifier.padding(top = 8.dp).size(8.dp).background(Brand.glow, CircleShape))
        Spacer(Modifier.width(10.dp))
        Column {
            Text(title, style = tajawal(16, FontWeight.Bold))
            Text(text, style = tajawal(13, color = Brand.secondaryText))
        }
    }
}

/**
 * نافذة «جهات الاتصال»: كل الأسماء مع بحث ونجمة المفضّلة وزر اتصال.
 * السحب على الاسم أو الضغط المطوّل يعرض الحذف والتعديل والحظر.
 */
@Composable
fun ContactsSheet(onDismiss: () -> Unit, onCall: (Contact) -> Unit, onMessage: (Contact) -> Unit, onRename: (Contact) -> Unit, onDelete: (Contact) -> Unit, onBlock: (Contact) -> Unit) {
    var search by remember { mutableStateOf("") }
    var favoritesFull by remember { mutableStateOf(false) }
    // ما دامت النافذة مفتوحة نسأل عن حالة كل جهات الاتصال
    DisposableEffect(Unit) {
        AppModel.watchingAllContacts = true
        onDispose { AppModel.watchingAllContacts = false }
    }
    val text = search.trim()
    val shown = if (text.isEmpty()) AppModel.contacts else AppModel.contacts.filter { it.name.contains(text, ignoreCase = true) }

    MawjaSheet(tr("جهات الاتصال", "Contacts"), onDismiss) {
        BasicTextField(
            search, { search = it }, singleLine = true, textStyle = tajawal(17), cursorBrush = SolidColor(Brand.glow),
            modifier = Modifier.fillMaxWidth().padding(bottom = 12.dp),
            decorationBox = { field ->
                Row(Modifier.glass(RoundedCornerShape(18.dp)).padding(horizontal = 14.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Filled.Search, null, tint = Brand.secondaryText, modifier = Modifier.size(20.dp))
                    Spacer(Modifier.width(8.dp))
                    Box(Modifier.weight(1f)) {
                        if (search.isEmpty()) Text(tr("بحث بالاسم", "Search by name"), style = tajawal(17, color = Brand.text.copy(alpha = 0.35f)))
                        field()
                    }
                }
            },
        )
        if (shown.isEmpty()) {
            Text(
                tr("لا توجد نتائج", "No results"), style = tajawal(17, FontWeight.Medium, Brand.secondaryText),
                textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth().padding(top = 30.dp, bottom = 30.dp),
            )
        }
        shown.forEach { contact ->
            SwipeRow(
                actions = listOf(
                    RowAction(tr("حظر", "Block"), tr("حظر", "Block"), Icons.Filled.Block, Color(0xFF6B7280)) { onBlock(contact) },
                    RowAction(tr("تعديل", "Edit"), tr("تعديل الاسم", "Edit name"), Icons.Filled.Edit, Brand.mint) { onRename(contact) },
                    RowAction(tr("حذف", "Delete"), tr("حذف", "Delete"), Icons.Filled.Delete, Brand.decline) { onDelete(contact) },
                ),
                clickLabel = tr("اتصال بـ ${contact.name}", "Call ${contact.name}"),
                onClick = { onCall(contact) },
                horizontalPadding = 0.dp,
            ) {
                ContactRow(contact, onFavorite = { if (!AppModel.toggleFavorite(contact)) favoritesFull = true }, onMessage = { onMessage(contact) }, onCall = { onCall(contact) })
            }
        }
    }
    if (favoritesFull) {
        MawjaDialog(
            title = tr("المفضّلة ممتلئة", "Favorites are full"),
            text = tr("تتسع المفضّلة لأربعة أشخاص. أزل النجمة عن أحدهم أولًا.", "Favorites hold four people. Remove the star from one of them first."),
            confirm = tr("حسنًا", "OK"), onConfirm = { favoritesFull = false }, onDismiss = { favoritesFull = false },
        )
    }
}

@Composable
private fun ContactRow(contact: Contact, onFavorite: () -> Unit, onMessage: () -> Unit, onCall: () -> Unit) {
    val available = AppModel.isAvailable(contact)
    val subtitle = AppModel.subtitle(contact, CallText::summary)
    Row(
        Modifier.fillMaxWidth().glass(RoundedCornerShape(22.dp)).padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        // المتاح للحديث: حلقة خضراء حول الصورة و«متاح الآن» مكان السطر الصغير
        Box(Modifier.padding(horizontal = 4.dp), contentAlignment = Alignment.Center) {
            if (available) Box(Modifier.size(46.dp).border(2.dp, Brand.glow, CircleShape))
            Box(Modifier.padding(4.dp)) { AvatarView(contact.name, contact.id, size = 38.dp) }
        }
        Spacer(Modifier.width(8.dp))
        Column(Modifier.weight(1f)) {
            Text(contact.name, style = tajawal(17, FontWeight.Medium), maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (available) {
                Text(tr("متاح الآن", "Available"), style = tajawal(12, FontWeight.Bold, Brand.glow), maxLines = 1)
            } else if (subtitle.isNotEmpty()) {
                Text(subtitle, style = tajawal(12, color = Brand.secondaryText), maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
        Icon(
            if (contact.favorite) Icons.Filled.Star else Icons.Outlined.StarOutline,
            if (contact.favorite) tr("إزالة ${contact.name} من المفضّلة", "Remove ${contact.name} from favorites")
            else tr("إضافة ${contact.name} إلى المفضّلة", "Add ${contact.name} to favorites"),
            tint = if (contact.favorite) Brand.glow else Brand.text.copy(alpha = 0.3f),
            modifier = Modifier.clip(CircleShape).clickable(role = Role.Button, onClick = onFavorite).padding(6.dp).size(22.dp),
        )
        Spacer(Modifier.width(4.dp))
        Box(Modifier.size(36.dp).glass(CircleShape).clickable(role = Role.Button, onClickLabel = tr("مراسلة ${contact.name}", "Message ${contact.name}"), onClick = onMessage), contentAlignment = Alignment.Center) {
            Icon(Icons.AutoMirrored.Filled.Chat, null, tint = Brand.glow, modifier = Modifier.size(16.dp))
        }
        Spacer(Modifier.width(6.dp))
        Box(Modifier.size(36.dp).glass(CircleShape).clickable(role = Role.Button, onClick = onCall), contentAlignment = Alignment.Center) {
            Icon(Icons.Filled.Call, null, tint = Brand.glow, modifier = Modifier.size(17.dp))
        }
    }
}
