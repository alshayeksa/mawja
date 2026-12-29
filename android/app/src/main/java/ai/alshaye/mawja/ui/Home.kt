package ai.alshaye.mawja.ui

import ai.alshaye.mawja.AppModel
import ai.alshaye.mawja.AppText
import ai.alshaye.mawja.ChatCenter
import ai.alshaye.mawja.CallRecord
import ai.alshaye.mawja.Contact
import ai.alshaye.mawja.L10n
import ai.alshaye.mawja.Lang
import ai.alshaye.mawja.tr
import android.icu.text.RelativeDateTimeFormatter
import android.icu.util.ULocale
import androidx.compose.animation.core.Animatable
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.absoluteOffset
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.automirrored.filled.Chat
import androidx.compose.material.icons.filled.Forum
import androidx.compose.material.icons.filled.Block
import androidx.compose.material.icons.filled.Call
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Link
import androidx.compose.material.icons.filled.People
import androidx.compose.material.icons.filled.Share
import androidx.compose.material.icons.filled.WatchLater
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.outlined.StarOutline
import androidx.compose.material.icons.outlined.Language
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.util.Locale
import kotlin.math.roundToInt

private enum class Tab { CONTACTS, CHATS, RECENTS }

/** خيار يظهر عند سحب بطاقة أو الضغط المطوّل عليها */
internal class RowAction(val label: String, val menuLabel: String, val icon: ImageVector, val tint: Color, val onClick: () -> Unit)

/**
 * الشاشة الرئيسية: أزرار المعلومات واللغة في الأعلى، موجة العلامة،
 * بطاقات جهات الاتصال أو المكالمات الأخيرة، وفي الأسفل زر الإضافة وشريط التبويب العائم.
 * النوافذ تُخفى ما دامت شاشة مكالمة أو حجب تغطي التطبيق (sheetsAllowed).
 */
@Composable
fun HomeScreen(sheetsAllowed: Boolean) {
    var tab by rememberSaveable { mutableStateOf(Tab.CONTACTS) }
    var showInvite by rememberSaveable { mutableStateOf(false) }
    var showPaste by rememberSaveable { mutableStateOf(false) }
    var showAbout by rememberSaveable { mutableStateOf(false) }
    var showSettings by rememberSaveable { mutableStateOf(false) }
    var showContacts by rememberSaveable { mutableStateOf(false) }
    var showAvailableInfo by rememberSaveable { mutableStateOf(false) }
    var showWhatsNew by remember { mutableStateOf(false) }
    var favoriteMenu by remember { mutableStateOf<Contact?>(null) }
    var openChat by remember { mutableStateOf<ChatPeer?>(null) }
    var deletingChat by remember { mutableStateOf<ChatPeer?>(null) }
    // مكالمة بدأت: تُغلق المحادثة لتظهر شاشة المكالمة
    val inCall = AppModel.call != null || AppModel.outgoing != null
    LaunchedEffect(inCall) { if (inCall) openChat = null }
    // ضغطة على إشعار رسالة: تبويب المحادثات ثم محادثة المرسل
    val chatToOpen = AppModel.chatToOpen
    LaunchedEffect(chatToOpen) {
        val id = chatToOpen ?: return@LaunchedEffect
        AppModel.chatToOpen = null
        showContacts = false; showSettings = false; showAbout = false
        tab = Tab.CHATS
        openChat = ChatPeer(id, AppModel.chatName(id))
    }
    var renaming by remember { mutableStateOf<Contact?>(null) }
    var deleting by remember { mutableStateOf<Contact?>(null) }
    var blocking by remember { mutableStateOf<Contact?>(null) }
    var confirmClear by remember { mutableStateOf(false) }

    // «الجديد» مرة واحدة بعد التحديث، حين لا تكون أمام المستخدم نافذة أو مكالمة أو رسالة
    val whatsNewReady = AppModel.whatsNewPending && !showWhatsNew && sheetsAllowed && AppModel.pendingContact == null && AppModel.notice == null &&
        chatToOpen == null && openChat == null && !showInvite && !showPaste && !showAbout && !showSettings && !showContacts && !showAvailableInfo
    LaunchedEffect(whatsNewReady) {
        if (whatsNewReady) {
            delay(1200) // تستقر الشاشة ويصل إعداد الفيديو من الخادم
            showWhatsNew = true
        }
    }

    Box(Modifier.fillMaxSize()) {
        AppBackground()
        val top = WindowInsets.statusBars.asPaddingValues().calculateTopPadding()
        LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(top = top + 6.dp, bottom = 130.dp)) {
            item(key = "top") { TopBar(onAbout = { showAbout = true }, onSettings = { showSettings = true }) }
            item(key = "header") { Header() }
            item(key = "wave") {
                WaveRibbon(Modifier.fillMaxWidth().padding(top = 4.dp).height(150.dp), mirrored = L10n.current == Lang.EN)
            }
            if (tab != Tab.CONTACTS) item(key = "title") {
                Row(Modifier.fillMaxWidth().padding(horizontal = 20.dp).padding(bottom = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        if (tab == Tab.CHATS) tr("المحادثات", "Chats") else tr("الأخيرة", "Recents"),
                        style = tajawal(22, FontWeight.Bold), modifier = Modifier.weight(1f),
                    )
                    if (tab == Tab.RECENTS && AppModel.calls.isNotEmpty()) {
                        Text(
                            tr("مسح", "Clear"), style = tajawal(15, color = Brand.glow),
                            modifier = Modifier.clip(CircleShape).clickable { confirmClear = true }.padding(horizontal = 8.dp, vertical = 4.dp),
                        )
                    }
                }
            }
            if (tab == Tab.CONTACTS) {
                if (AppModel.contacts.isEmpty()) {
                    item(key = "empty-contacts") { EmptyContacts(onInvite = { showInvite = true }) }
                } else {
                    val favorites = AppModel.favorites
                    if (favorites.isNotEmpty()) {
                        item(key = "favorites-title") {
                            Row(Modifier.padding(horizontal = 20.dp).padding(bottom = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                                Icon(Icons.Filled.Star, null, tint = Brand.glow, modifier = Modifier.size(15.dp))
                                Spacer(Modifier.width(6.dp))
                                Text(tr("المفضّلة", "Favorites"), style = tajawal(15, FontWeight.Bold, Brand.secondaryText))
                            }
                        }
                        // أربع خانات متساوية دائمًا، فلا تتمدد الدوائر إذا كان المفضّلون أقل
                        item(key = "favorites") {
                            Row(Modifier.fillMaxWidth().padding(horizontal = 14.dp).padding(bottom = 18.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                favorites.forEach { contact ->
                                    Box(Modifier.weight(1f)) {
                                        FavoriteCell(contact, AppModel.isAvailable(contact), Modifier.fillMaxWidth(),
                                                     onClick = { AppModel.call(contact) }, onLongClick = { favoriteMenu = contact })
                                        // الضغط المطوّل: إزالة من المفضّلة، تعديل، حظر، حذف
                                        MawjaMenu(favoriteMenu == contact, onDismiss = { favoriteMenu = null }) {
                                            MenuItem(tr("مراسلة", "Message"), Icons.AutoMirrored.Filled.Chat) { favoriteMenu = null; openChat = ChatPeer(contact.id, contact.name) }
                                            MenuItem(tr("إزالة من المفضّلة", "Remove from favorites"), Icons.Outlined.StarOutline) { favoriteMenu = null; AppModel.toggleFavorite(contact) }
                                            MenuItem(tr("تعديل الاسم", "Edit name"), Icons.Filled.Edit) { favoriteMenu = null; renaming = contact }
                                            MenuItem(tr("حظر", "Block"), Icons.Filled.Block) { favoriteMenu = null; blocking = contact }
                                            MenuItem(tr("حذف", "Delete"), Icons.Filled.Delete, Brand.decline) { favoriteMenu = null; deleting = contact }
                                        }
                                    }
                                }
                                repeat(AppModel.MAX_FAVORITES - favorites.size) { Spacer(Modifier.weight(1f)) }
                            }
                        }
                    }
                    item(key = "all-contacts") {
                        Box(Modifier.padding(horizontal = 14.dp)) { AllContactsButton(AppModel.contacts) { showContacts = true } }
                    }
                    item(key = "available") {
                        Box(Modifier.padding(horizontal = 14.dp).padding(top = 10.dp)) {
                            AvailableCard(AppModel.availableUntil, onToggle = { AppModel.toggleAvailable() }, onInfo = { showAvailableInfo = true })
                        }
                    }
                    if (favorites.isEmpty()) item(key = "favorites-hint") {
                        Text(
                            tr("ضع نجمة على من تتصل بهم كثيرًا ليظهروا هنا، والاتصال بهم بضغطة واحدة.",
                               "Star the people you call most to see them here and call them in one tap."),
                            style = tajawal(13, color = Brand.secondaryText), textAlign = TextAlign.Center,
                            modifier = Modifier.fillMaxWidth().padding(horizontal = 26.dp).padding(top = 14.dp),
                        )
                    }
                }
            } else if (tab == Tab.CHATS) {
                val peers = ChatCenter.peers
                if (peers.isEmpty()) {
                    item(key = "empty-chats") {
                        Column(
                            Modifier.padding(horizontal = 14.dp).fillMaxWidth().glass(RoundedCornerShape(26.dp)).padding(24.dp),
                            horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Text(tr("لا توجد محادثات بعد", "No chats yet"), style = tajawal(17, FontWeight.Medium))
                            Text(
                                tr("افتح «جهات الاتصال» واضغط علامة المحادثة بجانب الاسم. الرسائل مشفّرة بين الجوالين.",
                                   "Open Contacts and tap the chat button next to a name. Messages are encrypted between the two phones."),
                                style = tajawal(15, color = Brand.secondaryText), textAlign = TextAlign.Center,
                            )
                        }
                    }
                } else {
                    items(peers, key = { "m-$it" }) { id ->
                        val peer = ChatPeer(id, AppModel.chatName(id))
                        SwipeRow(
                            actions = listOf(RowAction(tr("حذف", "Delete"), tr("حذف المحادثة", "Delete chat"), Icons.Filled.Delete, Brand.decline) { deletingChat = peer }),
                            clickLabel = tr("فتح المحادثة مع ${peer.name}", "Open chat with ${peer.name}"),
                            onClick = { openChat = peer },
                        ) {
                            ChatRow(peer.name, id, ChatCenter.lastMessage(id), ChatCenter.unread(id), id in ChatCenter.typing)
                        }
                    }
                }
            } else {
                if (AppModel.calls.isEmpty()) {
                    item(key = "empty-calls") {
                        Text(
                            tr("لا توجد مكالمات بعد", "No calls yet"),
                            style = tajawal(17, FontWeight.Medium, Brand.secondaryText), textAlign = TextAlign.Center,
                            modifier = Modifier.padding(horizontal = 14.dp).fillMaxWidth().glass(RoundedCornerShape(26.dp)).padding(26.dp),
                        )
                    }
                } else {
                    items(AppModel.calls, key = { "r-" + it.uid }) { record ->
                        // حظر المتصل من السجل، وهو الطريق لحظر متصل غير محفوظ
                        val actions = if (AppModel.isBlocked(record.contactID)) emptyList() else listOf(
                            RowAction(tr("حظر", "Block"), tr("حظر", "Block"), Icons.Filled.Block, Color(0xFF6B7280)) {
                                blocking = Contact(record.contactID, record.name)
                            }
                        )
                        SwipeRow(actions, clickLabel = tr("اتصال بـ ${record.name}", "Call ${record.name}"), onClick = { AppModel.call(record) }) {
                            PersonCard(record.name, record.contactID, CallText.summary(record), subtitleIsAlert = !record.outgoing && !record.answered) {
                                if (record.duration > 0) Text(CallText.duration(record.duration), style = tajawal(13, color = Brand.secondaryText))
                            }
                        }
                    }
                }
            }
        }
        BottomBar(
            tab, onTab = { tab = it }, onInvite = { showInvite = true }, onPaste = { showPaste = true },
            modifier = Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(bottom = 10.dp),
        )
        // المحادثة تغطي الشاشة الرئيسية
        openChat?.let { peer ->
            ChatScreen(peer, onClose = { openChat = null }, onCall = {
                openChat = null
                AppModel.call(AppModel.contacts.firstOrNull { it.id == peer.id } ?: Contact(peer.id, peer.name))
            })
        }
    }
    deletingChat?.let { peer ->
        MawjaDialog(
            title = tr("حذف المحادثة؟", "Delete chat?"),
            text = tr("تُحذف رسائل محادثتك مع «${peer.name}» من هذا الجوال فقط. لا يمكن التراجع.", "Your messages with “${peer.name}” are deleted from this phone only. This cannot be undone."),
            confirm = tr("حذف المحادثة", "Delete chat"), destructive = true, onConfirm = { ChatCenter.deleteConversation(peer.id); deletingChat = null },
            dismiss = tr("إلغاء", "Cancel"), onDismiss = { deletingChat = null },
        )
    }

    renaming?.let { contact ->
        var text by remember(contact) { mutableStateOf(contact.name) }
        MawjaDialog(
            title = tr("تعديل الاسم", "Edit name"),
            confirm = tr("حفظ", "Save"), onConfirm = { AppModel.rename(contact, text); renaming = null },
            dismiss = tr("إلغاء", "Cancel"), onDismiss = { renaming = null },
        ) {
            GlassField(text, { text = it }, tr("الاسم", "Name"))
        }
    }
    // الحذف لا يتم إلا بعد تأكيد صريح
    deleting?.let { contact ->
        MawjaDialog(
            title = tr("حذف جهة الاتصال؟", "Delete contact?"),
            text = tr("سيُحذف «${contact.name}» من جهات اتصالك على هذا الجوال، ويبقى سجل المكالمات. لإعادته تحتاج إلى رابط دعوته من جديد.",
                      "“${contact.name}” will be removed from your contacts on this phone. Call history is kept. To add them back you will need their invite link again."),
            confirm = tr("حذف", "Delete"), destructive = true, onConfirm = { AppModel.delete(contact); deleting = null },
            dismiss = tr("إلغاء", "Cancel"), onDismiss = { deleting = null },
        )
    }
    blocking?.let { person ->
        MawjaDialog(
            title = tr("حظر هذا الشخص؟", "Block this person?"),
            text = tr("لن تصلك مكالمات «${person.name}» ولا إضافاته، ولن يُبلَّغ بأنك حظرته. سيُحذف من جهات اتصالك، ويمكنك إلغاء الحظر في أي وقت من «الإعدادات» ← «المحظورون».",
                      "You will no longer receive calls or add requests from “${person.name}”, and they will not be told. They will be removed from your contacts. You can unblock them at any time from Settings > Blocked."),
            confirm = tr("حظر", "Block"), destructive = true, onConfirm = { AppModel.block(person.id, person.name); blocking = null },
            dismiss = tr("إلغاء", "Cancel"), onDismiss = { blocking = null },
        )
    }
    if (confirmClear) {
        MawjaDialog(
            title = tr("مسح سجل المكالمات؟", "Clear call history?"),
            text = tr("ستُحذف كل المكالمات الأخيرة من هذا الجوال. لا يمكن التراجع.", "All recent calls will be removed from this phone. This cannot be undone."),
            confirm = tr("مسح السجل", "Clear history"), destructive = true, onConfirm = { AppModel.clearCalls(); confirmClear = false },
            dismiss = tr("إلغاء", "Cancel"), onDismiss = { confirmClear = false },
        )
    }

    if (sheetsAllowed) {
        val pending = AppModel.pendingContact
        when {
            pending != null -> AddContactSheet(pending)
            openChat != null -> Unit // نوافذ الشاشة الرئيسية لا تظهر فوق المحادثة
            showWhatsNew -> WhatsNewSheet(onDismiss = { showWhatsNew = false; AppModel.whatsNewShown() })
            showInvite -> InviteSheet(onDismiss = { showInvite = false })
            showPaste -> PasteLinkSheet(onDismiss = { showPaste = false })
            showAbout -> AboutSheet(onDismiss = { showAbout = false })
            showSettings -> SettingsSheet(onDismiss = { showSettings = false })
            showAvailableInfo -> AvailableInfoSheet(onDismiss = { showAvailableInfo = false })
            showContacts -> ContactsSheet(
                onDismiss = { showContacts = false },
                onCall = { contact -> showContacts = false; AppModel.call(contact) },
                onMessage = { contact -> showContacts = false; openChat = ChatPeer(contact.id, contact.name) },
                onRename = { renaming = it }, onDelete = { deleting = it }, onBlock = { blocking = it },
            )
        }
    }
}

// الأعلى

@Composable
private fun TopBar(onAbout: () -> Unit, onSettings: () -> Unit) {
    Row(Modifier.fillMaxWidth().padding(horizontal = 14.dp), verticalAlignment = Alignment.CenterVertically) {
        Spacer(Modifier.weight(1f))
        Row(Modifier.glass(CircleShape).padding(horizontal = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(
                Icons.Outlined.Info, tr("عن التطبيق", "About"), tint = Brand.glow,
                modifier = Modifier.clip(CircleShape).clickable(role = Role.Button, onClick = onAbout).padding(7.dp).size(20.dp),
            )
            Box(Modifier.padding(horizontal = 3.dp).width(1.dp).height(16.dp).background(Brand.text.copy(alpha = 0.2f)))
            // ترس الإعدادات: تدرّج مضيء مع توهج خفيف
            Icon(
                Icons.Filled.Settings, tr("الإعدادات", "Settings"), tint = Brand.text,
                modifier = Modifier.clip(CircleShape).clickable(role = Role.Button, onClick = onSettings).padding(7.dp).size(20.dp)
                    .graphicsLayer { compositingStrategy = androidx.compose.ui.graphics.CompositingStrategy.Offscreen }
                    .drawWithContent {
                        drawContent()
                        drawRect(Brush.linearGradient(listOf(Brand.tone(0xC6FFE6), Brand.glow, Brand.mint)), blendMode = androidx.compose.ui.graphics.BlendMode.SrcIn)
                    },
            )
            Box(Modifier.padding(horizontal = 3.dp).width(1.dp).height(16.dp).background(Brand.text.copy(alpha = 0.2f)))
            // الزر يعرض اللغة الأخرى بلغتها، فيفهمه من لا يقرأ لغة الواجهة الحالية
            Row(
                Modifier.clip(CircleShape)
                    .clickable(role = Role.Button, onClickLabel = if (L10n.current == Lang.AR) "Switch to English" else "التبديل إلى العربية") { AppModel.toggleLanguage() }
                    .padding(horizontal = 7.dp, vertical = 7.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(Icons.Outlined.Language, null, tint = Brand.glow, modifier = Modifier.size(17.dp))
                Spacer(Modifier.width(4.dp))
                Text(if (L10n.current == Lang.AR) "English" else "العربية", style = tajawal(13, FontWeight.Medium, Brand.glow))
            }
        }
    }
}

@Composable
private fun Header() {
    val (color, text) = when (AppModel.channelState) {
        AppModel.ChannelState.ONLINE -> Brand.glow to tr("جاهز لاستقبال المكالمات", "Ready to receive calls")
        AppModel.ChannelState.CONNECTING -> Color(0xFFFF9F0A) to tr("جاري الاتصال…", "Connecting…")
        AppModel.ChannelState.OFFLINE -> Brand.decline to tr("غير متصل", "Offline")
    }
    Column(Modifier.fillMaxWidth().padding(horizontal = 20.dp).padding(top = 16.dp)) {
        Text(AppText.appName, style = tajawal(46, FontWeight.Bold))
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(8.dp).background(color, CircleShape))
            Spacer(Modifier.width(7.dp))
            Text(text, style = tajawal(15, color = color))
        }
    }
}

// القوائم

@Composable
private fun EmptyContacts(onInvite: () -> Unit) {
    Column(
        Modifier.padding(horizontal = 14.dp).fillMaxWidth().glass(RoundedCornerShape(26.dp)).padding(22.dp),
        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Text(tr("ادعُ أول صديق", "Invite your first friend"), style = tajawal(20, FontWeight.Bold))
        Text(
            tr("أرسل رابطك لمن تريد. يضغط الرابط فيُضاف كل منكما عند الآخر، وبعدها الاتصال بضغطة واحدة.",
               "Send your link to anyone. They tap it, you are both added to each other, and calling takes one tap."),
            style = tajawal(15, color = Brand.secondaryText), textAlign = TextAlign.Center,
        )
        PrimaryButton(tr("دعوة صديق", "Invite a friend"), Modifier.padding(top = 8.dp), onClick = onInvite)
    }
}

private fun subtitle(contact: Contact): String {
    AppModel.lastCall(contact.id)?.let { return CallText.summary(it) }
    return if (contact.viaLink) tr("أضافك عبر رابطك", "Added you via your link") else ""
}

/** بطاقة شخص زجاجية: صورة بالحرف الأول، الاسم، سطر صغير، وعنصر في الطرف (زر اتصال أو مدة) */
@Composable
fun PersonCard(name: String, id: String, subtitle: String, subtitleIsAlert: Boolean, trailing: @Composable () -> Unit) {
    Row(
        Modifier.fillMaxWidth().glass(RoundedCornerShape(24.dp)).padding(horizontal = 14.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        AvatarView(name, id)
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(name, style = tajawal(17, FontWeight.Medium), maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (subtitle.isNotEmpty()) {
                Text(
                    subtitle, style = tajawal(12, color = if (subtitleIsAlert) Brand.decline else Brand.secondaryText),
                    maxLines = 1, overflow = TextOverflow.Ellipsis,
                )
            }
        }
        Spacer(Modifier.width(8.dp))
        trailing()
    }
}

/**
 * صف يُسحب نحو بداية السطر (لليسار في الإنجليزية، ولليمين في العربية) فتظهر خياراته في طرفه الآخر،
 * والضغط المطوّل يعرض الخيارات نفسها في قائمة.
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
internal fun SwipeRow(actions: List<RowAction>, clickLabel: String, onClick: () -> Unit, horizontalPadding: Dp = 14.dp, content: @Composable () -> Unit) {
    val scope = rememberCoroutineScope()
    val rtl = LocalLayoutDirection.current == LayoutDirection.Rtl
    val actionWidth = 66.dp
    val maxReveal = with(LocalDensity.current) { (actionWidth * actions.size + 6.dp).toPx() }
    val reveal = remember { Animatable(0f) } // عرض الجزء المكشوف من الخيارات
    var menu by remember { mutableStateOf(false) }
    val close: () -> Unit = { scope.launch { reveal.animateTo(0f) } }

    Box(Modifier.padding(horizontal = horizontalPadding).padding(bottom = 10.dp).fillMaxWidth().height(IntrinsicSize.Min)) {
        if (actions.isNotEmpty()) {
            Row(
                Modifier.align(Alignment.CenterEnd).fillMaxHeight().graphicsLayer { alpha = if (maxReveal > 0) reveal.value / maxReveal else 0f },
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                actions.forEach { action ->
                    Column(
                        Modifier.width(actionWidth - 6.dp).fillMaxHeight().clip(RoundedCornerShape(20.dp)).background(action.tint)
                            .clickable(enabled = reveal.value > 0f, role = Role.Button) { close(); action.onClick() },
                        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center,
                    ) {
                        Icon(action.icon, null, tint = Color.White, modifier = Modifier.size(20.dp))
                        Text(action.label, style = tajawal(11, FontWeight.Medium), maxLines = 1)
                    }
                }
            }
        }
        Box(
            Modifier.absoluteOffset { IntOffset((if (rtl) reveal.value else -reveal.value).roundToInt(), 0) }
                .draggable(
                    orientation = Orientation.Horizontal,
                    enabled = actions.isNotEmpty(),
                    state = rememberDraggableState { delta ->
                        val next = (reveal.value + if (rtl) delta else -delta).coerceIn(0f, maxReveal)
                        scope.launch { reveal.snapTo(next) }
                    },
                    onDragStopped = { reveal.animateTo(if (reveal.value > maxReveal / 2) maxReveal else 0f) },
                )
                .clip(RoundedCornerShape(24.dp))
                .combinedClickable(
                    onClickLabel = clickLabel,
                    onClick = { if (reveal.value > 0f) close() else onClick() },
                    onLongClick = if (actions.isEmpty()) null else ({ menu = true }),
                )
        ) {
            content()
            MawjaMenu(menu, onDismiss = { menu = false }) {
                actions.forEach { action ->
                    MenuItem(action.menuLabel, action.icon, if (action.tint == Brand.decline) Brand.decline else Brand.text) {
                        menu = false
                        action.onClick()
                    }
                }
            }
        }
    }
}

// الأسفل

@Composable
private fun BottomBar(tab: Tab, onTab: (Tab) -> Unit, onInvite: () -> Unit, onPaste: () -> Unit, modifier: Modifier = Modifier) {
    var menu by remember { mutableStateOf(false) }
    Row(modifier, horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
        Box {
            Box(
                Modifier.size(58.dp)
                    .shadow(12.dp, CircleShape, ambientColor = Brand.glow, spotColor = Brand.glow)
                    .clip(CircleShape)
                    .background(
                        Brush.radialGradient(
                            listOf(Brand.tone(0x7BFFC9), Brand.tone(0x1FD38E), Brand.tone(0x0B6B4E)),
                            center = with(LocalDensity.current) { Offset(58.dp.toPx() * 0.35f, 58.dp.toPx() * 0.3f) },
                            radius = with(LocalDensity.current) { 46.dp.toPx() },
                        )
                    )
                    .border(1.dp, Color.White.copy(alpha = 0.6f), CircleShape)
                    .clickable(role = Role.Button) { menu = true },
                contentAlignment = Alignment.Center,
            ) {
                Icon(Icons.Filled.Add, tr("إضافة", "Add"), tint = Brand.ink, modifier = Modifier.size(30.dp))
            }
            MawjaMenu(menu, onDismiss = { menu = false }) {
                MenuItem(tr("دعوة صديق", "Invite a friend"), Icons.Filled.Share) { menu = false; onInvite() }
                MenuItem(tr("إضافة برابط", "Add by link"), Icons.Filled.Link) { menu = false; onPaste() }
            }
        }
        Row(
            Modifier.clip(CircleShape).background(Brand.tone(0x0A1512).copy(alpha = 0.9f)).glass(CircleShape).padding(6.dp),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            TabButton(tr("جهات الاتصال", "Contacts"), Icons.Filled.People, tab == Tab.CONTACTS) { onTab(Tab.CONTACTS) }
            TabButton(tr("المحادثات", "Chats"), Icons.Filled.Forum, tab == Tab.CHATS, badge = ChatCenter.totalUnread) { onTab(Tab.CHATS) }
            TabButton(tr("الأخيرة", "Recents"), Icons.Filled.WatchLater, tab == Tab.RECENTS) { onTab(Tab.RECENTS) }
        }
    }
}

@Composable
private fun TabButton(title: String, icon: ImageVector, selected: Boolean, badge: Int = 0, onClick: () -> Unit) {
    val tint = if (selected) Brand.text else Brand.text.copy(alpha = 0.6f)
    val background = if (selected) {
        Modifier.background(Brush.verticalGradient(listOf(Brand.mint.copy(alpha = 0.75f), Brand.deepGreen.copy(alpha = 0.85f))))
    } else Modifier
    Box {
        Column(
            Modifier.clip(CircleShape).then(background).clickable(role = Role.Tab, onClick = onClick).padding(horizontal = 12.dp, vertical = 7.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Icon(icon, null, tint = tint, modifier = Modifier.size(20.dp))
            Text(title, style = tajawal(11, FontWeight.Medium, tint), maxLines = 1)
        }
        // عدد الرسائل غير المقروءة
        if (badge > 0) {
            Text(
                if (badge > 99) "99+" else "$badge", style = tajawal(10, FontWeight.Bold, Brand.ink), textAlign = TextAlign.Center,
                modifier = Modifier.align(Alignment.TopEnd).widthIn(min = 18.dp).background(Brand.glow, CircleShape).padding(horizontal = 5.dp),
            )
        }
    }
}

/** قائمة منسدلة داكنة */
@Composable
fun MawjaMenu(expanded: Boolean, onDismiss: () -> Unit, content: @Composable () -> Unit) {
    DropdownMenu(expanded, onDismissRequest = onDismiss, containerColor = Brand.menu, shape = RoundedCornerShape(18.dp)) { content() }
}

@Composable
fun MenuItem(text: String, icon: ImageVector, color: Color = Brand.text, onClick: () -> Unit) {
    DropdownMenuItem(
        text = { Text(text, style = tajawal(16, color = color)) },
        leadingIcon = { Icon(icon, null, tint = color, modifier = Modifier.size(20.dp)) },
        onClick = onClick,
    )
}

/** نصوص سجل المكالمات */
object CallText {
    fun summary(record: CallRecord): String {
        val kind = if (record.outgoing) {
            if (record.answered) tr("مكالمة صادرة", "Outgoing call") else tr("لم يُرد", "No answer")
        } else {
            if (record.answered) tr("مكالمة واردة", "Incoming call") else tr("مكالمة فائتة", "Missed call")
        }
        return "$kind · ${relative(record.date)}"
    }

    fun duration(seconds: Int): String = String.format(Locale.US, "%02d:%02d", seconds / 60, seconds % 60)

    /** «قبل 5 دقائق» بلغة الواجهة */
    private fun relative(date: Long): String {
        val formatter = RelativeDateTimeFormatter.getInstance(ULocale.forLanguageTag(L10n.current.code + "-u-nu-latn"))
        val seconds = ((System.currentTimeMillis() - date) / 1000).coerceAtLeast(0)
        val (amount, unit) = when {
            seconds < 60 -> return formatter.format(RelativeDateTimeFormatter.Direction.PLAIN, RelativeDateTimeFormatter.AbsoluteUnit.NOW)
            seconds < 3600 -> seconds / 60 to RelativeDateTimeFormatter.RelativeUnit.MINUTES
            seconds < 86_400 -> seconds / 3600 to RelativeDateTimeFormatter.RelativeUnit.HOURS
            seconds < 7 * 86_400 -> seconds / 86_400 to RelativeDateTimeFormatter.RelativeUnit.DAYS
            seconds < 30 * 86_400 -> seconds / (7 * 86_400) to RelativeDateTimeFormatter.RelativeUnit.WEEKS
            seconds < 365 * 86_400 -> seconds / (30 * 86_400) to RelativeDateTimeFormatter.RelativeUnit.MONTHS
            else -> seconds / (365 * 86_400) to RelativeDateTimeFormatter.RelativeUnit.YEARS
        }
        return formatter.format(amount.toDouble(), RelativeDateTimeFormatter.Direction.LAST, unit)
    }
}
