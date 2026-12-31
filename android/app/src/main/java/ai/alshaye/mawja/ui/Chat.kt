package ai.alshaye.mawja.ui

import ai.alshaye.mawja.AppModel
import ai.alshaye.mawja.AppText
import ai.alshaye.mawja.ChatCenter
import ai.alshaye.mawja.ChatMessage
import ai.alshaye.mawja.ChatTerms
import ai.alshaye.mawja.Config
import ai.alshaye.mawja.L10n
import ai.alshaye.mawja.Lang
import ai.alshaye.mawja.tr
import android.content.ClipData
import android.content.ClipboardManager
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.Reply
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.AddCircleOutline
import androidx.compose.material.icons.filled.Block
import androidx.compose.material.icons.filled.Call
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.DeleteOutline
import androidx.compose.material.icons.filled.Done
import androidx.compose.material.icons.filled.DoneAll
import androidx.compose.material.icons.filled.Error
import androidx.compose.material.icons.filled.Flag
import androidx.compose.material.icons.filled.Forum
import androidx.compose.material.icons.filled.Key
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.filled.Schedule
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.AbsoluteAlignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.runtime.CompositionLocalProvider
import kotlinx.coroutines.delay
import java.text.DateFormat
import java.util.Date
import java.util.Locale

/** طرف محادثة مفتوحة */
data class ChatPeer(val id: String, val name: String)

private fun timeText(date: Long): String =
    DateFormat.getTimeInstance(DateFormat.SHORT, Locale.forLanguageTag(L10n.current.code + "-u-nu-latn")).format(Date(date))

/**
 * شاشة المحادثة: الاسم و«يكتب الآن…» في الأعلى، الرسائل، وحقل الكتابة.
 * رسائلي على اليمين بالأخضر المضيء في اللغتين، ورسائل الطرف الآخر على اليسار بالزجاج.
 */
@Composable
fun ChatScreen(peer: ChatPeer, onClose: () -> Unit, onCall: () -> Unit) {
    val context = LocalContext.current
    var draft by remember { mutableStateOf("") }
    var replyingTo by remember { mutableStateOf<ChatMessage?>(null) }
    var reactingTo by remember { mutableStateOf<ChatMessage?>(null) }
    var showTerms by remember { mutableStateOf(!ChatTerms.accepted) }
    var menu by remember { mutableStateOf(false) }
    var reporting by remember { mutableStateOf(false) }
    var reported by remember { mutableStateOf(false) }
    var reportFailed by remember { mutableStateOf(false) }
    var blocking by remember { mutableStateOf(false) }

    val messages = ChatCenter.messages(peer.id)
    val isTyping = peer.id in ChatCenter.typing
    val isAvailable = (AppModel.availableFriends[peer.id] ?: 0) > System.currentTimeMillis()
    val list = rememberLazyListState()

    BackHandler(onBack = onClose)
    DisposableEffect(peer.id) {
        ChatCenter.openPeer = peer.id
        ai.alshaye.mawja.ChatNotifications.clear(context, peer.id)
        onDispose {
            ChatCenter.typingChanged("", peer.id)
            if (ChatCenter.openPeer == peer.id) ChatCenter.openPeer = null
        }
    }
    LaunchedEffect(messages.size, isTyping) {
        val count = list.layoutInfo.totalItemsCount
        if (count > 0) list.animateScrollToItem(count - 1)
    }

    Box(Modifier.fillMaxSize().background(Brand.base)) {
        AppBackground()
        Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().imePadding()) {
            // الأعلى
            Row(Modifier.fillMaxWidth().padding(horizontal = 6.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(
                    Icons.AutoMirrored.Filled.ArrowBack, tr("رجوع", "Back"), tint = Brand.glow,
                    modifier = Modifier.clip(CircleShape).clickable(role = Role.Button, onClick = onClose).padding(8.dp).size(22.dp),
                )
                Box(Modifier.padding(horizontal = 4.dp), contentAlignment = Alignment.Center) {
                    if (isAvailable) Box(Modifier.size(48.dp).border(2.dp, Brand.glow, CircleShape))
                    Box(Modifier.padding(4.dp)) { AvatarView(peer.name, peer.id, size = 40.dp) }
                }
                Column(Modifier.weight(1f).padding(horizontal = 6.dp)) {
                    Text(peer.name, style = tajawal(17, FontWeight.Bold), maxLines = 1, overflow = TextOverflow.Ellipsis)
                    when {
                        isTyping -> Text(tr("يكتب الآن…", "typing…"), style = tajawal(12, color = Brand.glow))
                        isAvailable -> Text(tr("متاح للحديث", "Available to talk"), style = tajawal(12, color = Brand.glow))
                    }
                }
                // الإبلاغ والحظر
                Box {
                    Icon(
                        Icons.Filled.MoreVert, tr("خيارات", "Options"), tint = Brand.glow,
                        modifier = Modifier.clip(CircleShape).clickable(role = Role.Button) { menu = true }.padding(8.dp).size(22.dp),
                    )
                    MawjaMenu(menu, onDismiss = { menu = false }) {
                        MenuItem(tr("إبلاغ", "Report"), Icons.Filled.Flag) { menu = false; reporting = true }
                        MenuItem(tr("حظر", "Block"), Icons.Filled.Block, Brand.decline) { menu = false; blocking = true }
                    }
                }
                Box(
                    Modifier.padding(horizontal = 4.dp).size(40.dp)
                        .shadow(8.dp, CircleShape, ambientColor = Brand.glow, spotColor = Brand.glow)
                        .background(Brush.verticalGradient(listOf(Brand.glow, Brand.mint)), CircleShape)
                        .clickable(role = Role.Button, onClickLabel = tr("اتصال بـ ${peer.name}", "Call ${peer.name}"), onClick = onCall),
                    contentAlignment = Alignment.Center,
                ) { Icon(Icons.Filled.Call, null, tint = Brand.ink, modifier = Modifier.size(19.dp)) }
            }
            HorizontalDivider(color = Brand.text.copy(alpha = 0.08f))

            LazyColumn(
                Modifier.weight(1f).fillMaxWidth(), state = list,
                contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 12.dp, vertical = 12.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                item(key = "notice") {
                    Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                        when {
                            !ChatCenter.available -> Pill(tr("تعذّر تهيئة التشفير على هذا الجوال، فالمحادثات متوقفة.", "Encryption could not be set up on this phone, so chats are off."), Icons.Filled.Warning)
                            !ChatCenter.canMessage(peer.id) -> Pill(
                                tr("${peer.name} يحتاج تحديث موجة ليستقبل الرسائل. رسائلك تنتظر في جوالك حتى يحدّث.",
                                   "${peer.name} needs to update Mawja to receive messages. Yours wait on this phone until then."), Icons.Filled.Schedule)
                            else -> Pill(tr("الرسائل مشفّرة بين الجوالين، ولا يقرؤها الخادم", "Messages are encrypted between the two phones. The server cannot read them"), Icons.Filled.Lock)
                        }
                    }
                }
                items(messages, key = { it.id }) { message ->
                    if (message.note != null) {
                        // تنبيه من التطبيق في وسط المحادثة
                        Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                            Pill(tr("تغيّر مفتاح تشفير ${peer.name}. يحدث هذا عند تبديل الجوال أو إعادة تثبيت موجة.",
                                    "${peer.name}'s encryption key changed. This happens after switching phones or reinstalling Mawja."), Icons.Filled.Key)
                        }
                    } else {
                        Bubble(
                            message, peer, messages,
                            onReply = { replyingTo = message },
                            onReact = { ChatCenter.react(it, message.id, peer.id) },
                            onMoreReactions = { reactingTo = message },
                            onCopy = { context.getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText(AppText.appName, message.text)) },
                        )
                    }
                }
                if (isTyping) item(key = "typing") { TypingBubble() }
            }

            // الكتابة
            Column(Modifier.padding(horizontal = 12.dp).padding(top = 6.dp, bottom = 10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                replyingTo?.let { quoted ->
                    Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min).glass(RoundedCornerShape(16.dp)).padding(horizontal = 12.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.width(3.dp).fillMaxHeight().background(Brand.glow, CircleShape))
                        Spacer(Modifier.width(8.dp))
                        Column(Modifier.weight(1f)) {
                            Text(if (quoted.mine) tr("أنت", "You") else peer.name, style = tajawal(11, FontWeight.Bold, Brand.glow))
                            Text(snippet(quoted), style = tajawal(12, color = Brand.secondaryText), maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                        Icon(Icons.Filled.Close, tr("إلغاء الرد", "Cancel reply"), tint = Brand.secondaryText,
                             modifier = Modifier.clip(CircleShape).clickable { replyingTo = null }.padding(6.dp).size(16.dp))
                    }
                }
                Row(verticalAlignment = Alignment.Bottom) {
                    BasicTextField(
                        draft, { draft = it; ChatCenter.typingChanged(it, peer.id) },
                        textStyle = tajawal(17), cursorBrush = SolidColor(Brand.glow), maxLines = 5,
                        modifier = Modifier.weight(1f),
                        decorationBox = { field ->
                            Box(Modifier.glass(RoundedCornerShape(24.dp)).padding(horizontal = 16.dp, vertical = 12.dp)) {
                                if (draft.isEmpty()) Text(tr("اكتب رسالة", "Message"), style = tajawal(17, color = Brand.text.copy(alpha = 0.4f)))
                                field()
                            }
                        },
                    )
                    Spacer(Modifier.width(9.dp))
                    val canSend = draft.isNotBlank() && ChatCenter.available
                    Box(
                        Modifier.size(46.dp).alpha(if (draft.isBlank()) 0.5f else 1f)
                            .shadow(8.dp, CircleShape, ambientColor = Brand.glow, spotColor = Brand.glow).clip(CircleShape)
                            .background(Brush.radialGradient(listOf(Brand.tone(0x7BFFC9), Brand.tone(0x1FD38E), Brand.tone(0x0B6B4E)),
                                center = with(LocalDensity.current) { Offset(46.dp.toPx() * 0.35f, 46.dp.toPx() * 0.3f) },
                                radius = with(LocalDensity.current) { 38.dp.toPx() }))
                            .clickable(enabled = canSend, role = Role.Button, onClickLabel = tr("إرسال", "Send")) {
                                if (!ChatTerms.accepted) { showTerms = true; return@clickable }
                                ChatCenter.send(draft, peer.id, replyingTo?.id)
                                draft = ""
                                replyingTo = null
                            },
                        contentAlignment = Alignment.Center,
                    ) { Icon(Icons.AutoMirrored.Filled.Send, null, tint = Brand.ink, modifier = Modifier.size(20.dp)) }
                }
            }
        }
    }

    // الموافقة على الشروط قبل أول محادثة. بلا موافقة تُغلق المحادثة.
    if (showTerms) ChatTermsSheet(onAgree = { ChatTerms.accept(); showTerms = false }, onDecline = { showTerms = false; onClose() })
    reactingTo?.let { message ->
        EmojiPickerSheet(selected = message.reactionMine, onDismiss = { reactingTo = null }) { emoji ->
            reactingTo = null
            ChatCenter.react(emoji, message.id, peer.id)
        }
    }
    // الإبلاغ: السبب، ثم يُرسل البلاغ ومعه آخر ثلاث رسائل وصلت من هذا الشخص
    if (reporting) {
        ReportDialog(peer.name, onDismiss = { reporting = false }) { reason ->
            reporting = false
            if (ChatCenter.report(peer.id, reason)) reported = true else reportFailed = true
        }
    }
    if (reported) {
        MawjaDialog(
            title = tr("وصل بلاغك", "Report received"),
            text = tr("سنراجعه خلال 24 ساعة. يمكنك حظر هذا الشخص الآن فلا تصلك رسائله ولا مكالماته.",
                      "We will review it within 24 hours. You can block this person now so their messages and calls no longer reach you."),
            confirm = tr("حظر ${peer.name}", "Block ${peer.name}"), destructive = true,
            onConfirm = { reported = false; AppModel.block(peer.id, peer.name); onClose() },
            dismiss = tr("ليس الآن", "Not now"), onDismiss = { reported = false },
        )
    }
    if (reportFailed) {
        MawjaDialog(
            title = tr("تعذّر إرسال البلاغ", "The report could not be sent"),
            text = tr("يتطلب الإبلاغ اتصالًا بالخدمة. تحقق من اتصالك بالإنترنت ثم حاول مرة أخرى.", "Reporting requires a connection to the service. Check your internet connection and try again."),
            confirm = tr("حسنًا", "OK"), onConfirm = { reportFailed = false }, onDismiss = { reportFailed = false },
        )
    }
    if (blocking) {
        MawjaDialog(
            title = tr("حظر هذا الشخص؟", "Block this person?"),
            text = tr("لن تصلك رسائل «${peer.name}» ولا مكالماته، ولن يُبلَّغ بأنك حظرته. يمكنك إلغاء الحظر من «الإعدادات» ← «المحظورون».",
                      "You will no longer receive messages or calls from “${peer.name}”, and they will not be told. You can unblock them from Settings > Blocked."),
            confirm = tr("حظر", "Block"), destructive = true,
            onConfirm = { blocking = false; AppModel.block(peer.id, peer.name); onClose() },
            dismiss = tr("إلغاء", "Cancel"), onDismiss = { blocking = false },
        )
    }
}

@Composable
private fun Pill(text: String, icon: ImageVector) {
    Row(Modifier.glass(RoundedCornerShape(14.dp)).padding(horizontal = 12.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
        Icon(icon, null, tint = Brand.secondaryText, modifier = Modifier.size(12.dp))
        Spacer(Modifier.width(5.dp))
        Text(text, style = tajawal(11, color = Brand.secondaryText), textAlign = TextAlign.Center)
    }
}

/** نص مختصر لرسالة، للاقتباس في الرد */
private fun snippet(message: ChatMessage): String = when {
    message.deleted -> tr("رسالة محذوفة", "Deleted message")
    message.unreadable -> tr("رسالة تعذّر فكّها", "Undecryptable message")
    else -> message.text
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun Bubble(
    message: ChatMessage, peer: ChatPeer, all: List<ChatMessage>,
    onReply: () -> Unit, onReact: (String?) -> Unit, onMoreReactions: () -> Unit, onCopy: () -> Unit,
) {
    val mine = message.mine
    val gone = message.deleted || message.unreadable
    val quoted = message.replyTo?.let { id -> all.firstOrNull { it.id == id } }
    val shape = RoundedCornerShape(18.dp)
    var menu by remember { mutableStateOf(false) }
    // رسائلي على اليمين دائمًا، في اللغتين
    Box(Modifier.fillMaxWidth(), contentAlignment = if (mine) AbsoluteAlignment.CenterRight else AbsoluteAlignment.CenterLeft) {
        Column(Modifier.widthIn(max = 290.dp), horizontalAlignment = Alignment.End) {
            Box {
                Column(
                    Modifier.width(IntrinsicSize.Max).clip(shape)
                        .then(if (mine) Modifier.background(Brush.verticalGradient(listOf(Brand.glow, Brand.mint)))
                              else Modifier.background(Brand.text.copy(alpha = 0.055f)).border(1.dp, Brand.glow.copy(alpha = 0.22f), shape))
                        .combinedClickable(onClick = {}, onLongClick = { menu = true })
                        .padding(start = 12.dp, end = 12.dp, top = 8.dp, bottom = 6.dp),
                    horizontalAlignment = Alignment.End,
                ) {
                    if (quoted != null) {
                        // الرسالة المردود عليها: اسم صاحبها وسطر منها
                        Column(Modifier.fillMaxWidth().background(if (mine) Brand.ink.copy(alpha = 0.12f) else Brand.text.copy(alpha = 0.07f), RoundedCornerShape(9.dp))
                            .padding(horizontal = 8.dp, vertical = 5.dp)) {
                            Text(if (quoted.mine) tr("أنت", "You") else peer.name, style = tajawal(11, FontWeight.Bold, if (mine) Brand.ink else Brand.glow))
                            Text(snippet(quoted), style = tajawal(12, color = if (mine) Brand.ink.copy(alpha = 0.75f) else Brand.secondaryText), maxLines = 2, overflow = TextOverflow.Ellipsis)
                        }
                        Spacer(Modifier.height(3.dp))
                    }
                    val bodyModifier = Modifier.fillMaxWidth()
                    when {
                        message.deleted -> Text(tr("حُذفت هذه الرسالة", "This message was deleted"), style = tajawal(15, color = if (mine) Brand.ink.copy(alpha = 0.6f) else Brand.secondaryText).copy(fontStyle = FontStyle.Italic), modifier = bodyModifier)
                        message.unreadable -> Text(tr("رسالة تعذّر فكّ تشفيرها", "This message could not be decrypted"), style = tajawal(15, color = Brand.secondaryText).copy(fontStyle = FontStyle.Italic), modifier = bodyModifier)
                        else -> LinkedText(message.text, tajawal(17, color = if (mine) Brand.ink else Brand.text), if (mine) Brand.ink else Brand.glow, bodyModifier) { menu = true }
                    }
                    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
                        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 2.dp)) {
                            Text(timeText(message.date), style = tajawal(11, color = if (mine) Brand.ink.copy(alpha = 0.6f) else Brand.secondaryText))
                            if (mine) { Spacer(Modifier.width(4.dp)); Ticks(message.state) }
                        }
                    }
                }
                // الضغط المطوّل: تفاعل، رد، نسخ، حذف
                DropdownMenu(menu, onDismissRequest = { menu = false }, containerColor = Brand.menu, shape = RoundedCornerShape(18.dp)) {
                    if (!gone) {
                        Row(Modifier.padding(horizontal = 10.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                            ChatCenter.reactions.forEach { emoji ->
                                Text(emoji, fontSize = 24.sp, modifier = Modifier.clip(CircleShape)
                                    .background(if (emoji == message.reactionMine) Brand.glow.copy(alpha = 0.22f) else Color.Transparent)
                                    .clickable { menu = false; onReact(emoji) }.padding(5.dp))
                            }
                            Icon(Icons.Filled.AddCircleOutline, tr("المزيد", "More"), tint = Brand.glow,
                                 modifier = Modifier.clip(CircleShape).clickable { menu = false; onMoreReactions() }.padding(6.dp).size(24.dp))
                        }
                        if (message.reactionMine != null) MenuItem(tr("إزالة تفاعلي", "Remove my reaction"), Icons.Filled.Close) { menu = false; onReact(null) }
                        MenuItem(tr("رد", "Reply"), Icons.AutoMirrored.Filled.Reply) { menu = false; onReply() }
                        MenuItem(tr("نسخ", "Copy"), Icons.Filled.ContentCopy) { menu = false; onCopy() }
                    }
                    if (mine && !message.deleted) {
                        MenuItem(tr("حذف عند الجميع", "Delete for everyone"), Icons.Filled.Delete, Brand.decline) { menu = false; ChatCenter.deleteForBoth(message.id, peer.id) }
                    }
                    MenuItem(tr("حذف عندي", "Delete for me"), Icons.Filled.DeleteOutline, Brand.decline) { menu = false; ChatCenter.deleteLocally(message.id, peer.id) }
                }
            }
            // التفاعلان تحت الفقاعة
            val reactions = listOfNotNull(message.reactionTheirs, message.reactionMine?.takeIf { it != message.reactionTheirs })
            if (reactions.isNotEmpty()) {
                Text(reactions.joinToString(" "), fontSize = 14.sp, modifier = Modifier.padding(top = 3.dp).glass(CircleShape).padding(horizontal = 7.dp, vertical = 2.dp))
            }
        }
    }
}

/** ساعة = لم تُرسل بعد، صح = أُرسلت، صحّان = وصلت، صحّان داكنان = قُرئت */
@Composable
private fun Ticks(state: ChatMessage.State) {
    val (icon, tint, label) = when (state) {
        ChatMessage.State.PENDING -> Triple(Icons.Filled.Schedule, Brand.ink.copy(alpha = 0.55f), tr("بانتظار الإرسال", "Waiting to send"))
        ChatMessage.State.FAILED -> Triple(Icons.Filled.Error, Brand.decline, tr("لم تُرسل", "Not sent"))
        ChatMessage.State.SENT -> Triple(Icons.Filled.Done, Brand.ink.copy(alpha = 0.5f), tr("أُرسلت", "Sent"))
        ChatMessage.State.DELIVERED -> Triple(Icons.Filled.DoneAll, Brand.ink.copy(alpha = 0.5f), tr("وصلت", "Delivered"))
        ChatMessage.State.READ -> Triple(Icons.Filled.DoneAll, Brand.ink, tr("قُرئت", "Read"))
    }
    Icon(icon, label, tint = tint, modifier = Modifier.size(14.dp))
}

@Composable
private fun TypingBubble() {
    var step by remember { mutableIntStateOf(0) }
    LaunchedEffect(Unit) { while (true) { delay(400); step = (step + 1) % 3 } }
    Box(Modifier.fillMaxWidth(), contentAlignment = AbsoluteAlignment.CenterLeft) {
        Row(Modifier.glass(RoundedCornerShape(18.dp)).padding(horizontal = 15.dp, vertical = 13.dp), horizontalArrangement = Arrangement.spacedBy(5.dp)) {
            repeat(3) { index -> Box(Modifier.size(7.dp).alpha(if (index == step) 1f else 0.35f).background(Brand.glow, CircleShape)) }
        }
    }
}

/** صف في قائمة المحادثات: الصورة، الاسم، آخر رسالة أو «يكتب الآن…»، الوقت، وعدد غير المقروء */
@Composable
fun ChatRow(name: String, id: String, last: ChatMessage?, unread: Int, typing: Boolean) {
    Row(Modifier.fillMaxWidth().glass(RoundedCornerShape(24.dp)).padding(horizontal = 14.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
        AvatarView(name, id, size = 44.dp)
        Spacer(Modifier.width(11.dp))
        Column(Modifier.weight(1f)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(name, style = tajawal(17, if (unread > 0) FontWeight.Bold else FontWeight.Medium), maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                if (last != null) Text(chatTime(last.date), style = tajawal(11, color = if (unread > 0) Brand.glow else Brand.secondaryText))
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.weight(1f)) {
                    when {
                        typing -> Text(tr("يكتب الآن…", "typing…"), style = tajawal(13, color = Brand.glow))
                        last != null -> Row(verticalAlignment = Alignment.CenterVertically) {
                            if (last.mine) {
                                Icon(if (last.state == ChatMessage.State.SENT || last.state == ChatMessage.State.PENDING) Icons.Filled.Done else Icons.Filled.DoneAll, null,
                                     tint = if (last.state == ChatMessage.State.READ) Brand.glow else Brand.secondaryText, modifier = Modifier.size(14.dp))
                                Spacer(Modifier.width(4.dp))
                            }
                            Text(when {
                                last.deleted -> tr("حُذفت هذه الرسالة", "This message was deleted")
                                last.unreadable -> tr("رسالة تعذّر فكّها", "Undecryptable message")
                                else -> last.text
                            }, style = tajawal(13, color = Brand.secondaryText), maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }
                }
                if (unread > 0) {
                    Text("$unread", style = tajawal(11, FontWeight.Bold, Brand.ink), textAlign = TextAlign.Center,
                         modifier = Modifier.padding(start = 6.dp).widthIn(min = 20.dp).background(Brand.glow, CircleShape).padding(horizontal = 6.dp, vertical = 1.dp))
                }
            }
        }
    }
}

/** اليوم: الساعة. خلال الأسبوع: اسم اليوم. غير ذلك: التاريخ */
private fun chatTime(date: Long): String {
    val locale = Locale.forLanguageTag(L10n.current.code + "-u-nu-latn")
    val age = System.currentTimeMillis() - date
    val today = android.text.format.DateUtils.isToday(date)
    return when {
        today -> timeText(date)
        age < 6 * 86_400_000L -> java.text.SimpleDateFormat("EEEE", locale).format(Date(date))
        else -> DateFormat.getDateInstance(DateFormat.SHORT, locale).format(Date(date))
    }
}

/** نافذة الموافقة على شروط الاستخدام: تظهر مرة واحدة قبل أول محادثة، كما تطلب Apple و Google للتطبيقات التي فيها محتوى من المستخدمين */
@Composable
fun ChatTermsSheet(onAgree: () -> Unit, onDecline: () -> Unit) {
    val open = rememberUrlOpener()
    MawjaSheet(null, onDismiss = onDecline) {
        Column(Modifier.fillMaxWidth().padding(horizontal = 2.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Box(
                Modifier.padding(top = 28.dp).size(60.dp).shadow(14.dp, CircleShape, ambientColor = Brand.glow, spotColor = Brand.glow)
                    .background(Brush.verticalGradient(listOf(Brand.glow, Brand.mint)), CircleShape),
                contentAlignment = Alignment.Center,
            ) { Icon(Icons.Filled.Forum, null, tint = Brand.ink, modifier = Modifier.size(28.dp)) }
            Text(tr("قبل أن تبدأ المحادثة", "Before you start chatting"), style = tajawal(22, FontWeight.Bold), textAlign = TextAlign.Center, modifier = Modifier.padding(top = 14.dp))
            Text(tr("موجة مكان آمن ومحترم للجميع", "Mawja is a safe, respectful place for everyone"), style = tajawal(15, color = Brand.glow), textAlign = TextAlign.Center)
            Column(Modifier.padding(top = 20.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                TermsPoint(Icons.Filled.Lock, tr("رسائلك مشفّرة بين الجوالين", "Your messages are encrypted"), tr("لا نستطيع نحن ولا غيرنا قراءتها.", "Neither we nor anyone else can read them."))
                TermsPoint(Icons.Filled.Block, tr("لا تسامح مع المحتوى المسيء", "Zero tolerance for abuse"), tr("يُمنع المحتوى المهين أو المسيء أو المخالف للأنظمة.", "Offensive, abusive, or unlawful content is not allowed."))
                TermsPoint(Icons.Filled.Shield, tr("البلاغ والحظر بين يديك", "Report and block anytime"), tr("بلّغ عن أي شخص أو احظره، وقد نوقف الحساب المسيء.", "Report or block anyone. We may suspend abusive accounts."))
            }
            Text(tr("شروط الاستخدام كاملة", "Full Terms of Use"), style = tajawal(15, FontWeight.Medium, Brand.glow).copy(textDecoration = androidx.compose.ui.text.style.TextDecoration.Underline),
                 modifier = Modifier.padding(top = 16.dp).clip(CircleShape).clickable { open(Config.termsURL) }.padding(horizontal = 10.dp, vertical = 4.dp))
            PrimaryButton(tr("أوافق وأبدأ", "I agree, start chatting"), Modifier.padding(top = 16.dp), onClick = onAgree)
            Text(tr("ليس الآن", "Not now"), style = tajawal(15, color = Brand.secondaryText),
                 modifier = Modifier.padding(top = 10.dp).clip(CircleShape).clickable(onClick = onDecline).padding(horizontal = 14.dp, vertical = 6.dp))
            Text(tr("بالضغط على «أوافق» تقبل شروط الاستخدام وسياسة الخصوصية.", "By tapping “I agree” you accept the Terms of Use and Privacy Policy."),
                 style = tajawal(11, color = Brand.text.copy(alpha = 0.4f)), textAlign = TextAlign.Center, modifier = Modifier.padding(top = 8.dp))
        }
    }
}

@Composable
private fun TermsPoint(icon: ImageVector, title: String, detail: String) {
    Row(Modifier.fillMaxWidth().glass(RoundedCornerShape(20.dp)).padding(horizontal = 14.dp, vertical = 12.dp)) {
        Box(Modifier.size(38.dp).background(Brand.glow.copy(alpha = 0.12f), CircleShape), contentAlignment = Alignment.Center) {
            Icon(icon, null, tint = Brand.glow, modifier = Modifier.size(18.dp))
        }
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(title, style = tajawal(16, FontWeight.Bold))
            Text(detail, style = tajawal(13, color = Brand.secondaryText))
        }
    }
}

/** سبب البلاغ */
@Composable
private fun ReportDialog(name: String, onDismiss: () -> Unit, onReason: (String) -> Unit) {
    androidx.compose.material3.AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = Brand.menu,
        title = { Text(tr("الإبلاغ عن $name", "Report $name"), style = tajawal(19, FontWeight.Bold)) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(tr("رسائلك مشفّرة ولا نستطيع قراءتها. مع البلاغ تُرسل إلينا آخر ثلاث رسائل وصلتك من هذا الشخص، لنراجعها ونوقف الحساب إن لزم.",
                        "Your messages are encrypted and we cannot read them. The report sends us the last three messages you received from this person, so we can review them and suspend the account if needed."),
                     style = tajawal(14, color = Brand.text.copy(alpha = 0.75f)).copy(lineHeight = 21.sp), modifier = Modifier.padding(bottom = 8.dp))
                listOf("spam" to tr("إزعاج", "Spam"), "abuse" to tr("محتوى مسيء", "Abusive content"), "fraud" to tr("احتيال", "Fraud"), "other" to tr("سبب آخر", "Something else"))
                    .forEach { (reason, label) ->
                        Text(label, style = tajawal(17, FontWeight.Medium, Brand.glow),
                             modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).clickable { onReason(reason) }.padding(vertical = 10.dp, horizontal = 6.dp))
                    }
            }
        },
        confirmButton = {},
        dismissButton = { androidx.compose.material3.TextButton(onClick = onDismiss) { Text(tr("إلغاء", "Cancel"), style = tajawal(16, color = Brand.text.copy(alpha = 0.75f))) } },
    )
}

/** كل رموز التفاعل: الأخيرة ثم الأقسام. الرمز المختار حاليًا عليه دائرة، والضغط عليه يزيله. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun EmojiPickerSheet(selected: String?, onDismiss: () -> Unit, onPick: (String) -> Unit) {
    MawjaSheet(tr("اختر تفاعلًا", "Choose a reaction"), onDismiss, closeTitle = tr("إلغاء", "Cancel")) {
        val recent = ChatCenter.recentReactions
        val sections = buildList {
            if (recent.isNotEmpty()) add(tr("الأخيرة", "Recent") to recent)
            addAll(EMOJI_SECTIONS.map { (ar, en, list) -> tr(ar, en) to list })
        }
        sections.forEach { (title, emojis) ->
            Text(title, style = tajawal(13, color = Brand.secondaryText), modifier = Modifier.padding(horizontal = 4.dp).padding(top = 12.dp, bottom = 4.dp))
            FlowRow(Modifier.fillMaxWidth(), maxItemsInEachRow = 8) {
                emojis.forEach { emoji ->
                    Box(
                        Modifier.weight(1f).height(46.dp).clip(CircleShape)
                            .background(if (emoji == selected) Brand.glow.copy(alpha = 0.22f) else Color.Transparent)
                            .clickable { onPick(emoji) },
                        contentAlignment = Alignment.Center,
                    ) { Text(emoji, fontSize = 28.sp) }
                }
                // تكملة السطر الأخير بخانات فارغة لتبقى الرموز بالعرض نفسه
                repeat((8 - emojis.size % 8) % 8) { Spacer(Modifier.weight(1f).height(46.dp)) }
            }
        }
    }
}

private val EMOJI_SECTIONS = listOf(
    Triple("الوجوه", "Faces", listOf("😀", "😃", "😄", "😁", "😆", "🥹", "😅", "🤣", "😂", "🙂", "😉", "😊", "😇", "🥰", "😍", "🤩", "😘", "😋", "😛", "😜", "🤪", "😎", "🥳", "🤗",
        "🤭", "🫢", "🤫", "🤔", "🫡", "🤨", "😐", "😑", "😶", "🙄", "😏", "😬", "😮‍💨", "😌", "😔", "😪", "😴", "🤤", "😷", "🤒", "🥴", "😵‍💫", "🤯", "🥱",
        "😕", "🫤", "😟", "🙁", "😮", "😯", "😲", "😳", "🥺", "😦", "😧", "😨", "😰", "😥", "😢", "😭", "😱", "😖", "😣", "😞", "😓", "😩", "😫", "😤",
        "😡", "😠", "🤬", "😈", "💀", "🤡", "👻", "👽", "🤖", "💩", "🙈", "🙉", "🙊")),
    Triple("القلوب", "Hearts", listOf("❤️", "🧡", "💛", "💚", "🩵", "💙", "💜", "🤎", "🖤", "🩶", "🤍", "🩷", "💔", "❤️‍🔥", "❤️‍🩹", "💕", "💞", "💓", "💗", "💖", "💘", "💝", "💯", "💢")),
    Triple("الأيدي", "Hands", listOf("👍", "👎", "👏", "🙌", "🫶", "🙏", "🤝", "👌", "🤌", "🤏", "✌️", "🤞", "🫰", "🤟", "🤘", "🤙", "👋", "✋", "🖐️", "👊", "✊", "💪", "👆", "☝️",
        "👇", "👈", "👉", "🫵", "✍️", "🫂")),
    Triple("المناسبات", "Celebrate", listOf("🎉", "🎊", "🥳", "🎂", "🎁", "🎈", "✨", "🌟", "⭐", "🔥", "⚡", "🏆", "🥇", "🎯", "👑", "💐", "🌹", "🌸", "🌙", "☀️", "🌈", "🕌", "🤲", "📿")),
    Triple("أشياء", "Things", listOf("☕", "🍵", "🫖", "🍽️", "🍰", "🍫", "🍉", "🌴", "🐪", "🏜️", "🚗", "✈️", "⚽", "🎮", "🎵", "📞", "📱", "💡", "📌", "✅", "❌", "❓", "❗", "👀",
        "💤", "💬", "🇸🇦")),
)
