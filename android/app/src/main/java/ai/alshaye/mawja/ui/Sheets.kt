package ai.alshaye.mawja.ui

import ai.alshaye.mawja.AppModel
import ai.alshaye.mawja.AppText
import ai.alshaye.mawja.BuildConfig
import ai.alshaye.mawja.ChatCenter
import ai.alshaye.mawja.Config
import ai.alshaye.mawja.L10n
import ai.alshaye.mawja.Lang
import ai.alshaye.mawja.PendingContact
import ai.alshaye.mawja.Ringtone
import android.media.MediaPlayer
import ai.alshaye.mawja.tr
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.graphics.Bitmap
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Block
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.Palette
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.ContentPaste
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.google.zxing.BarcodeFormat
import com.google.zxing.EncodeHintType
import com.google.zxing.qrcode.QRCodeWriter
import kotlinx.coroutines.delay

/** نافذة تأكيد أو تنبيه داكنة */
@Composable
fun MawjaDialog(
    title: String,
    confirm: String,
    onConfirm: () -> Unit,
    onDismiss: () -> Unit,
    text: String? = null,
    dismiss: String? = null,
    destructive: Boolean = false,
    content: (@Composable () -> Unit)? = null,
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = Brand.menu,
        title = { Text(title, style = tajawal(19, FontWeight.Bold)) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                if (text != null) Text(text, style = tajawal(15, color = Brand.text.copy(alpha = 0.75f)).copy(lineHeight = 23.sp))
                content?.invoke()
            }
        },
        confirmButton = {
            TextButton(onClick = onConfirm) {
                Text(confirm, style = tajawal(16, FontWeight.Bold, if (destructive) Brand.decline else Brand.glow))
            }
        },
        dismissButton = dismiss?.let {
            { TextButton(onClick = onDismiss) { Text(it, style = tajawal(16, color = Brand.text.copy(alpha = 0.75f))) } }
        },
    )
}

/** حقل نص زجاجي */
@Composable
fun GlassField(
    value: String,
    onValueChange: (String) -> Unit,
    placeholder: String,
    modifier: Modifier = Modifier,
    style: TextStyle = tajawal(17),
    centered: Boolean = false,
    keyboard: KeyboardOptions = KeyboardOptions.Default,
) {
    val textStyle = if (centered) style.copy(textAlign = TextAlign.Center) else style
    BasicTextField(
        value, onValueChange,
        modifier = modifier.fillMaxWidth(),
        singleLine = true,
        textStyle = textStyle,
        cursorBrush = SolidColor(Brand.glow),
        keyboardOptions = keyboard,
        decorationBox = { field ->
            Box(Modifier.glass(RoundedCornerShape(18.dp)).padding(horizontal = 16.dp, vertical = 14.dp)) {
                if (value.isEmpty()) {
                    Text(
                        placeholder, style = textStyle.copy(color = Brand.text.copy(alpha = 0.35f)),
                        maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.fillMaxWidth(),
                    )
                }
                field()
            }
        },
    )
}

/** قالب النوافذ: خلفية داكنة، عنوان، وزر إغلاق */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MawjaSheet(title: String?, onDismiss: () -> Unit, closeTitle: String = tr("تم", "Done"), content: @Composable ColumnScope.() -> Unit) {
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = Brand.sheet,
        shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp),
        dragHandle = null,
    ) {
        CompositionLocalProvider(LocalLayoutDirection provides L10n.current.direction, LocalTextStyle provides tajawal(17)) {
            Column(Modifier.fillMaxWidth().imePadding()) {
                if (title != null) {
                    Row(Modifier.fillMaxWidth().padding(start = 20.dp, end = 12.dp, top = 18.dp, bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text(title, style = tajawal(20, FontWeight.Bold), modifier = Modifier.weight(1f))
                        Text(
                            closeTitle, style = tajawal(17, FontWeight.Medium, Brand.glow),
                            modifier = Modifier.clip(CircleShape).clickable(onClick = onDismiss).padding(horizontal = 10.dp, vertical = 6.dp),
                        )
                    }
                }
                Column(
                    Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp).padding(bottom = 24.dp),
                    content = content,
                )
            }
        }
    }
}

@Composable
private fun FieldLabel(text: String, modifier: Modifier = Modifier) {
    Text(text, style = tajawal(13, color = Brand.secondaryText), modifier = modifier.padding(horizontal = 4.dp))
}

/** دعوة صديق: اسمك، مشاركة رابطك، ورمز QR. */
@Composable
fun InviteSheet(onDismiss: () -> Unit) {
    val context = LocalContext.current
    var nameDraft by remember { mutableStateOf(AppModel.displayName) }
    var copied by remember { mutableStateOf(false) }
    var nameRequired by remember { mutableStateOf(false) }
    // الدعوة لا تُرسل إلا باسم صالح
    val nameValid = AppModel.isValidName(nameDraft)
    val link = AppModel.personalLink

    MawjaSheet(tr("دعوة صديق", "Invite a friend"), onDismiss) {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            FieldLabel(tr("اسمك كما يظهر لأصدقائك", "Your name as friends will see it"))
            GlassField(nameDraft, {
                nameDraft = it
                // نحفظ الاسم فقط إذا كان صالحًا
                if (AppModel.isValidName(it)) AppModel.displayName = Config.cleanName(it)
            }, tr("اسمك", "Your name"), keyboard = KeyboardOptions(capitalization = KeyboardCapitalization.Words))

            // الزر ظاهر دائمًا؛ بلا اسم صالح يعرض رسالة بدل فتح المشاركة
            PrimaryButton(tr("مشاركة رابط الدعوة", "Share invite link"), Modifier.padding(top = 10.dp)) {
                if (!nameValid) {
                    nameRequired = true
                } else {
                    val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, link)
                    runCatching { context.startActivity(Intent.createChooser(send, null)) }
                }
            }
            GlassButton(
                if (copied) tr("تم نسخ الرابط", "Link copied") else tr("نسخ الرابط", "Copy link"),
                icon = { Icon(if (copied) Icons.Filled.Check else Icons.Filled.ContentCopy, null, tint = Brand.glow, modifier = Modifier.size(18.dp)) },
            ) {
                if (!nameValid) {
                    nameRequired = true
                } else {
                    context.getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText(AppText.appName, link))
                    copied = true
                }
            }
            if (copied) LaunchedEffect(Unit) {
                delay(2000)
                copied = false
            }
            Text(
                tr("من يضغط الرابط يُضاف عندك وتُضاف عنده، ثم يكون الاتصال بضغطة واحدة.",
                   "Whoever taps the link is added to your contacts and you to theirs. After that, calling takes one tap."),
                style = tajawal(13, color = Brand.secondaryText), modifier = Modifier.padding(horizontal = 4.dp),
            )
            FieldLabel(tr("أو امسح الرمز بكاميرا الجوال الآخر", "Or scan this code with the other phone's camera"), Modifier.padding(top = 12.dp))
            val qr = remember(link) { qrImage(link) }
            if (qr != null) {
                Image(
                    qr, tr("رمز QR لرابط الدعوة", "QR code for the invite link"), filterQuality = FilterQuality.None,
                    modifier = Modifier.align(Alignment.CenterHorizontally).size(220.dp).background(Color.White, RoundedCornerShape(18.dp)).padding(12.dp),
                )
            }
        }
    }
    if (nameRequired) {
        MawjaDialog(
            title = tr("الاسم مطلوب", "Name required"),
            text = tr("يُرجى إدخال اسمك (3 أحرف على الأقل) قبل إرسال الدعوة، ليعرف صديقك من يدعوه.",
                      "Please enter your name (at least 3 characters) before sending the invite, so your friend knows who is inviting them."),
            confirm = tr("حسنًا", "OK"), onConfirm = { nameRequired = false }, onDismiss = { nameRequired = false },
        )
    }
}

private fun qrImage(text: String): ImageBitmap? = runCatching {
    val hints = mapOf(EncodeHintType.MARGIN to 0, EncodeHintType.CHARACTER_SET to "UTF-8")
    val matrix = QRCodeWriter().encode(text, BarcodeFormat.QR_CODE, 0, 0, hints)
    val pixels = IntArray(matrix.width * matrix.height) { index ->
        if (matrix.get(index % matrix.width, index / matrix.width)) android.graphics.Color.BLACK else android.graphics.Color.WHITE
    }
    Bitmap.createBitmap(pixels, matrix.width, matrix.height, Bitmap.Config.ARGB_8888).asImageBitmap()
}.getOrNull()

/** إضافة برابط منسوخ: يلصق المستخدم رابط صديقه ثم تظهر بطاقة الإضافة. */
@Composable
fun PasteLinkSheet(onDismiss: () -> Unit) {
    val context = LocalContext.current
    var link by remember { mutableStateOf("") }
    var invalid by remember { mutableStateOf(false) }

    MawjaSheet(tr("إضافة برابط", "Add by link"), onDismiss, closeTitle = tr("إلغاء", "Cancel")) {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            FieldLabel(tr("رابط صديقك", "Your friend's link"))
            CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
                GlassField(link, { link = it; invalid = false }, "https://mawja.alshaye.ai/u/…",
                           keyboard = KeyboardOptions(keyboardType = KeyboardType.Uri, autoCorrectEnabled = false))
            }
            if (invalid) {
                Text(tr("الرابط غير صالح. الصق رابط الدعوة كاملًا.", "This link is not valid. Paste the full invite link."),
                     style = tajawal(13, color = Brand.decline))
            }
            GlassButton(
                tr("لصق من الحافظة", "Paste from clipboard"),
                icon = { Icon(Icons.Filled.ContentPaste, null, tint = Brand.glow, modifier = Modifier.size(18.dp)) },
            ) {
                val clip = context.getSystemService(ClipboardManager::class.java).primaryClip
                if (clip != null && clip.itemCount > 0) clip.getItemAt(0).coerceToText(context)?.toString()?.let { link = it; invalid = false }
            }
            PrimaryButton(tr("متابعة", "Continue"), Modifier.padding(top = 6.dp)) {
                // بطاقة الإضافة تحل محل هذه النافذة
                if (AppModel.openLink(link)) onDismiss() else invalid = true
            }
        }
    }
}

/** بطاقة الإضافة بضغطة: تظهر عند فتح رابط دعوة في التطبيق. */
@Composable
fun AddContactSheet(pending: PendingContact) {
    var name by remember(pending) { mutableStateOf(pending.name) }
    var myName by remember(pending) { mutableStateOf("") }
    val needsName = AppModel.needsName
    // الإضافة ترسل اسمك للطرف الآخر، فلا تتم بلا اسم صالح
    val canAdd = !needsName || AppModel.isValidName(myName)

    MawjaSheet(null, onDismiss = { AppModel.pendingContact = null }) {
        Column(Modifier.fillMaxWidth().padding(horizontal = 8.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Spacer(Modifier.height(20.dp))
            AvatarView(name.ifEmpty { "?" }, pending.id, size = 84.dp, color = Brand.green)
            BasicTextField(
                name, { name = it }, singleLine = true, cursorBrush = SolidColor(Brand.glow),
                textStyle = tajawal(30, FontWeight.Bold).copy(textAlign = TextAlign.Center),
                modifier = Modifier.fillMaxWidth(),
                decorationBox = { field ->
                    Box(contentAlignment = Alignment.Center) {
                        if (name.isEmpty()) Text(tr("اسم جهة الاتصال", "Contact name"), style = tajawal(30, FontWeight.Bold, Brand.text.copy(alpha = 0.35f)))
                        field()
                    }
                },
            )
            Text(tr("يدعوك للتواصل عبر موجة.", "invites you to connect on Mawja."), style = tajawal(15, color = Brand.secondaryText))
            if (needsName) {
                GlassField(myName, { myName = it }, tr("اسمك كما سيظهر عنده (3 أحرف على الأقل)", "Your name as they will see it (at least 3 characters)"),
                           modifier = Modifier.padding(top = 6.dp), centered = true)
            } else {
                Text(tr("ستظهر عنده باسمك «${AppModel.displayName}».", "You will appear to them as “${AppModel.displayName}”."),
                     style = tajawal(15, color = Brand.secondaryText), textAlign = TextAlign.Center)
            }
            Spacer(Modifier.height(12.dp))
            Box(Modifier.alpha(if (canAdd) 1f else 0.45f)) {
                PrimaryButton(tr("إضافة", "Add"), enabled = canAdd) {
                    if (needsName) AppModel.displayName = Config.cleanName(myName)
                    AppModel.confirmAdd(pending, name)
                }
            }
            Text(
                tr("ليس الآن", "Not now"), style = tajawal(17, color = Brand.secondaryText),
                modifier = Modifier.clip(CircleShape).clickable { AppModel.pendingContact = null }.padding(horizontal = 16.dp, vertical = 8.dp),
            )
        }
    }
}

/** عن التطبيق: الشعار، الجملة الدعائية، المطوّر، والموقع. الإعدادات في SettingsSheet. */
@Composable
fun AboutSheet(onDismiss: () -> Unit) {
    val open = rememberUrlOpener()
    MawjaSheet(tr("عن التطبيق", "About"), onDismiss) {
        Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
            LogoView(112.dp, Modifier.padding(top = 10.dp))
            Text(AppText.appName, style = tajawal(44, FontWeight.Bold), modifier = Modifier.padding(top = 12.dp))
            // تباعد الحروف يناسب اللاتينية فقط
            Text(tr("MAWJA", "موجة"), style = tajawal(12, color = Brand.secondaryText).copy(letterSpacing = if (L10n.current == Lang.AR) 6.sp else 0.sp))
            Text(AppText.tagline, style = tajawal(20, FontWeight.Medium, Brand.glow), modifier = Modifier.padding(top = 18.dp))
            Text(
                tr("مكالمات صوتية بين جوالك وجوال من تحب،\nبلا وسيط وبلا تسجيل.", "Voice calls between your phone and theirs,\nwith no middleman and no sign-up."),
                style = tajawal(15, color = Brand.secondaryText), textAlign = TextAlign.Center, modifier = Modifier.padding(top = 4.dp),
            )
            WaveRibbon(Modifier.fillMaxWidth().padding(vertical = 8.dp).height(70.dp), mirrored = L10n.current == Lang.EN, animated = false)
            Text(tr("تطوير", "BY"), style = tajawal(12, color = Brand.secondaryText).copy(letterSpacing = 1.sp))
            Text(AppText.developer, style = tajawal(22, FontWeight.Bold))
            Text(AppText.developerRole, style = tajawal(15, color = Brand.secondaryText))
            Text(
                "alshaye.ai", style = tajawal(16, FontWeight.Medium, Brand.glow),
                modifier = Modifier.padding(top = 14.dp).glass(CircleShape).clickable { open(Config.DEVELOPER_SITE) }.padding(horizontal = 24.dp, vertical = 8.dp),
            )
            Row(Modifier.padding(top = 20.dp), verticalAlignment = Alignment.CenterVertically) {
                LinkText(tr("سياسة الخصوصية", "Privacy Policy")) { open(Config.privacyURL) }
                Text("·", style = tajawal(15, color = Brand.secondaryText))
                LinkText(tr("الدعم", "Support")) { open(Config.supportURL) }
            }
            Text(
                tr("الإصدار", "Version") + " ${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})",
                style = tajawal(12, color = Brand.text.copy(alpha = 0.35f)), modifier = Modifier.padding(top = 18.dp),
            )
        }
    }
}

/** الإعدادات: نغمة الرنين، المحظورون، وحذف البيانات. تُفتح من الترس في الشاشة الرئيسية. */
@Composable
fun SettingsSheet(onDismiss: () -> Unit) {
    var page by remember { mutableStateOf("") } // "" الإعدادات، أو نافذة فرعية
    var confirmDelete by remember { mutableStateOf(false) }
    when (page) {
        "blocked" -> { BlockedSheet(onDismiss = { page = "" }); return }
        "ringtone" -> { RingtoneSheet(onDismiss = { page = "" }); return }
        "appearance" -> { AppearanceSheet(onDismiss = { page = "" }); return }
    }
    MawjaSheet(tr("الإعدادات", "Settings"), onDismiss) {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            SettingsRow(tr("المظهر", "Appearance"), ai.alshaye.mawja.Appearance.accent.title, Icons.Filled.Palette) { page = "appearance" }
            SettingsRow(tr("نغمة الرنين", "Ringtone"), AppModel.ringtone.title, Icons.Filled.Notifications) { page = "ringtone" }
            SettingsRow(tr("المحظورون", "Blocked"), if (AppModel.blocked.isEmpty()) "" else "${AppModel.blocked.size}", Icons.Filled.Block) { page = "blocked" }
            Spacer(Modifier.height(4.dp))
            SettingsToggle(tr("نص الرسالة في الإشعار", "Message text in notifications"), Icons.Filled.Notifications, ai.alshaye.mawja.ChatNotifications.preview) { ai.alshaye.mawja.ChatNotifications.preview = it }
            SettingsToggle(tr("إشعارات القراءة", "Read receipts"), Icons.Filled.CheckCircle, ChatCenter.readReceipts) { ChatCenter.readReceipts = it }
            Text(
                tr("نص الرسالة يُفك تشفيره داخل جوالك قبل عرضه. بإطفاء إشعارات القراءة لا يعرف الطرف الآخر أنك قرأت رسالته.",
                   "Message text is decrypted on your phone before it is shown. With read receipts off, the other person cannot tell that you read their message."),
                style = tajawal(13, color = Brand.secondaryText), modifier = Modifier.fillMaxWidth().padding(horizontal = 6.dp),
            )
            Spacer(Modifier.height(4.dp))
            SettingsRow(tr("حذف بياناتي", "Delete my data"), "", Icons.Filled.Delete, destructive = true) { confirmDelete = true }
            Text(
                tr("يحذف معرّفك من الخادم، وجهات الاتصال وسجل المكالمات والمحادثات من هذا الجوال.",
                   "Deletes your identifier from the server, and your contacts, call history, and chats from this phone."),
                style = tajawal(13, color = Brand.secondaryText), modifier = Modifier.fillMaxWidth().padding(horizontal = 6.dp),
            )
        }
    }
    if (confirmDelete) {
        MawjaDialog(
            title = tr("حذف بياناتي", "Delete my data"),
            text = tr("يُحذف معرّفك من الخادم، وتُحذف من جوالك جهات الاتصال وسجل المكالمات والمحادثات واسمك. يبدأ التطبيق بمعرّف جديد، وروابط دعوتك القديمة تتوقف عن العمل. لا يمكن التراجع.",
                      "Your identifier is deleted from the server, and your contacts, call history, chats, and name are deleted from this phone. The app starts with a new identifier, and your old invite links stop working. This cannot be undone."),
            confirm = tr("حذف كل بياناتي", "Delete all my data"), destructive = true,
            onConfirm = { confirmDelete = false; onDismiss(); AppModel.deleteMyData() },
            dismiss = tr("إلغاء", "Cancel"), onDismiss = { confirmDelete = false },
        )
    }
}

/** صف زجاجي بمفتاح تشغيل */
@Composable
private fun SettingsToggle(title: String, icon: ImageVector, checked: Boolean, onChange: (Boolean) -> Unit) {
    Row(
        Modifier.fillMaxWidth().glass(RoundedCornerShape(22.dp)).toggleable(checked, role = Role.Switch, onValueChange = onChange).padding(horizontal = 14.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.size(36.dp).background(Brand.glow.copy(alpha = 0.12f), CircleShape), contentAlignment = Alignment.Center) {
            Icon(icon, null, tint = Brand.glow, modifier = Modifier.size(18.dp))
        }
        Spacer(Modifier.width(12.dp))
        Text(title, style = tajawal(17, FontWeight.Medium), modifier = Modifier.weight(1f))
        Switch(checked, onCheckedChange = null, colors = SwitchDefaults.colors(checkedThumbColor = Color.White, checkedTrackColor = Brand.mint))
    }
}

/** صف زجاجي: أيقونة في دائرة، العنوان، القيمة الحالية، وسهم */
@Composable
private fun SettingsRow(title: String, value: String, icon: ImageVector, destructive: Boolean = false, onClick: () -> Unit) {
    val tint = if (destructive) Brand.decline else Brand.glow
    Row(
        Modifier.fillMaxWidth().glass(RoundedCornerShape(22.dp)).clickable(role = Role.Button, onClick = onClick).padding(horizontal = 14.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.size(36.dp).background(tint.copy(alpha = 0.12f), CircleShape), contentAlignment = Alignment.Center) {
            Icon(icon, null, tint = tint, modifier = Modifier.size(18.dp))
        }
        Spacer(Modifier.width(12.dp))
        Text(title, style = tajawal(17, FontWeight.Medium, if (destructive) Brand.decline else Brand.text), modifier = Modifier.weight(1f))
        if (value.isNotEmpty()) Text(value, style = tajawal(15, color = Brand.secondaryText), maxLines = 1)
        if (!destructive) {
            Spacer(Modifier.width(6.dp))
            Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, null, tint = Brand.secondaryText, modifier = Modifier.size(20.dp))
        }
    }
}

/** اختيار نغمة الرنين: ضغطة على النغمة تختارها وتُسمعها */
@Composable
fun RingtoneSheet(onDismiss: () -> Unit) {
    val context = LocalContext.current
    val player = remember { mutableStateOf<MediaPlayer?>(null) }
    fun stop() {
        player.value?.let { runCatching { it.stop() }; it.release() }
        player.value = null
    }
    DisposableEffect(Unit) { onDispose { stop() } }
    MawjaSheet(tr("نغمة الرنين", "Ringtone"), onDismiss = { stop(); onDismiss() }) {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Ringtone.entries.forEach { tone ->
                val selected = AppModel.ringtone == tone
                Row(
                    Modifier.fillMaxWidth().glass(RoundedCornerShape(22.dp))
                        .clickable(role = Role.RadioButton) {
                            AppModel.ringtone = tone
                            stop()
                            // التجربة تُسمع بصوت الوسائط، لأن المستخدم طلبها بنفسه
                            player.value = runCatching { MediaPlayer.create(context, tone.resource)?.apply { start() } }.getOrNull()
                        }
                        .semantics { this.selected = selected }
                        .padding(horizontal = 14.dp, vertical = 11.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Box(Modifier.size(36.dp).glass(CircleShape), contentAlignment = Alignment.Center) {
                        Icon(Icons.Filled.PlayArrow, null, tint = Brand.glow, modifier = Modifier.size(18.dp))
                    }
                    Spacer(Modifier.width(12.dp))
                    Column(Modifier.weight(1f)) {
                        Text(tone.title, style = tajawal(17, FontWeight.Medium))
                        Text(tone.detail, style = tajawal(12, color = Brand.secondaryText))
                    }
                    if (selected) Icon(Icons.Filled.CheckCircle, null, tint = Brand.glow, modifier = Modifier.size(24.dp))
                }
            }
            Text(
                tr("في الوضع الصامت لا ترنّ المكالمات، مثل مكالمات الجوال العادية.", "In silent mode calls do not ring, just like regular phone calls."),
                style = tajawal(13, color = Brand.secondaryText), textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth().padding(top = 8.dp),
            )
        }
    }
}

@Composable
private fun LinkText(text: String, color: Color = Brand.glow, onClick: () -> Unit) {
    Text(text, style = tajawal(15, color = color), modifier = Modifier.clip(CircleShape).clickable(onClick = onClick).padding(horizontal = 10.dp, vertical = 8.dp))
}

/** المحظورون: من حظرتهم، مع زر إلغاء الحظر لكل واحد. */
@Composable
fun BlockedSheet(onDismiss: () -> Unit) {
    MawjaSheet(tr("المحظورون", "Blocked"), onDismiss) {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(
                tr("المحظور لا تصلك مكالماته ولا إضافاته، ولا يُبلَّغ بالحظر.", "Blocked people cannot call or add you, and they are not told."),
                style = tajawal(13, color = Brand.secondaryText), modifier = Modifier.fillMaxWidth().padding(horizontal = 4.dp),
            )
            if (AppModel.blocked.isEmpty()) {
                Text(
                    tr("لا يوجد محظورون", "No one is blocked"), style = tajawal(17, FontWeight.Medium, Brand.secondaryText),
                    textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth().glass(RoundedCornerShape(26.dp)).padding(26.dp),
                )
            } else {
                AppModel.blocked.forEach { person ->
                    Row(
                        Modifier.fillMaxWidth().glass(RoundedCornerShape(24.dp)).padding(horizontal = 14.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        AvatarView(person.name, person.id)
                        Spacer(Modifier.width(12.dp))
                        Text(person.name, style = tajawal(17, FontWeight.Medium), maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                        Spacer(Modifier.width(8.dp))
                        Text(
                            tr("إلغاء الحظر", "Unblock"), style = tajawal(15, FontWeight.Medium, Brand.glow),
                            modifier = Modifier.glass(CircleShape).clickable { AppModel.unblock(person) }.padding(horizontal = 14.dp, vertical = 8.dp),
                        )
                    }
                }
            }
        }
    }
}

/** شاشة حجب عامة: شعار، عنوان، شرح، وزر اختياري */
@Composable
fun BlockingScreen(title: String, message: String, action: @Composable () -> Unit) {
    Box(Modifier.fillMaxSize().blockTouches()) {
        AppBackground()
        Column(
            Modifier.fillMaxSize().systemBarsPadding().padding(28.dp),
            horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Spacer(Modifier.weight(1f))
            LogoView(104.dp)
            Text(title, style = tajawal(28, FontWeight.Bold), textAlign = TextAlign.Center, modifier = Modifier.padding(top = 10.dp))
            Text(message, style = tajawal(15, color = Brand.secondaryText), textAlign = TextAlign.Center)
            Spacer(Modifier.weight(1f))
            action()
        }
    }
}

/** تحديث إلزامي: يغطي التطبيق كله، وفيه زر التحديث فقط. */
@Composable
fun UpdateRequiredScreen(url: String) {
    val open = rememberUrlOpener()
    BlockingScreen(
        tr("يتوفر تحديث ضروري", "An update is required"),
        tr("حدّث موجة لتستمر المكالمات بالعمل مع أصدقائك.", "Update Mawja to keep calling your friends."),
    ) {
        PrimaryButton(tr("تحديث", "Update")) { open(url) }
    }
}

/** الخدمة متوقفة مؤقتًا: يظهر عندما يوقفها صاحب التطبيق، ويختفي تلقائيًا عند عودتها. */
@Composable
fun ServicePausedScreen() {
    BlockingScreen(
        tr("الخدمة متوقفة مؤقتًا", "Service is temporarily paused"),
        tr("نعمل على إعادتها. سيعود التطبيق للعمل تلقائيًا عند تشغيلها.", "We are working on bringing it back. The app will resume automatically."),
    ) {
        GlassButton(tr("إعادة المحاولة", "Try again")) { AppModel.checkStatus() }
    }
}
