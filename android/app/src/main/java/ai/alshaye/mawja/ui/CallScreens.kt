package ai.alshaye.mawja.ui

import ai.alshaye.mawja.AppModel
import ai.alshaye.mawja.AppText
import ai.alshaye.mawja.CallSession
import ai.alshaye.mawja.IncomingInvite
import ai.alshaye.mawja.L10n
import ai.alshaye.mawja.Lang
import ai.alshaye.mawja.tr
import androidx.activity.compose.BackHandler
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
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.VolumeUp
import androidx.compose.material.icons.filled.Call
import androidx.compose.material.icons.filled.CallEnd
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.MicOff
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.runtime.produceState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay

/** يمنع وصول اللمس إلى ما تحت شاشة تغطي التطبيق */
fun Modifier.blockTouches(): Modifier = pointerInput(Unit) {}

/** جذر الواجهة: الشاشة الرئيسية، وفوقها شاشة المكالمة أو المكالمة الواردة أو الحجب، ثم رسائل التنبيه. */
@Composable
fun MawjaRoot() {
    MawjaTheme {
        val call = AppModel.call
        val incoming = AppModel.incoming
        val update = AppModel.requiredUpdate
        val paused = AppModel.servicePaused
        Box(Modifier.fillMaxSize()) {
            HomeScreen(sheetsAllowed = call == null && incoming == null && update == null && !paused)
            when {
                call != null -> CallScreen(call)
                incoming != null -> IncomingCallScreen(incoming)
                // تحديث إلزامي أو خدمة متوقفة: شاشة تغطي التطبيق ولا تُغلق يدويًا
                update != null -> UpdateRequiredScreen(update)
                paused -> ServicePausedScreen()
            }
        }
        // أثناء الرنين لا تُعرض رسالة فوق زرّي القبول والرفض؛ تظهر بعده
        if (incoming == null) AppModel.notice?.let { notice ->
            MawjaDialog(
                title = AppText.appName, text = notice,
                confirm = tr("حسنًا", "OK"), onConfirm = { AppModel.notice = null }, onDismiss = { AppModel.notice = null },
            )
        }
    }
}

/** شاشة المكالمة: الاسم، المدة، كتم، مكبّر الصوت، إنهاء. */
@Composable
fun CallScreen(call: CallSession) {
    val phase = call.phase
    val ended = phase is CallSession.Phase.Ended
    // زر الرجوع لا يغلق المكالمة؛ الإنهاء بزره
    BackHandler {}

    Box(Modifier.fillMaxSize().blockTouches()) {
        AppBackground()
        Column(Modifier.fillMaxSize().systemBarsPadding(), horizontalAlignment = Alignment.CenterHorizontally) {
            Text(
                call.peerName, style = tajawal(42, FontWeight.Bold), textAlign = TextAlign.Center,
                modifier = Modifier.padding(top = 64.dp).padding(horizontal = 24.dp),
            )
            CallStatus(call, Modifier.padding(top = 2.dp).padding(horizontal = 24.dp))
            if (phase == CallSession.Phase.Connected) {
                Row(
                    Modifier.padding(top = 12.dp).glass(CircleShape).padding(horizontal = 12.dp, vertical = 5.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Box(Modifier.size(6.dp).background(Brand.glow, CircleShape))
                    Spacer(Modifier.width(6.dp))
                    Text(tr("اتصال مباشر بين الجوالين", "Direct phone-to-phone connection"), style = tajawal(12, color = Brand.glow))
                }
            }
            // الموجة تتحرك أثناء الاتصال والمكالمة، وتسكن عند الانتهاء
            // أثناء المكالمة موجتان تتحركان مع صوت الطرفين: موجتي بلون السمة وموجة الطرف الآخر بالأزرق
            if (phase == CallSession.Phase.Connected) {
                VoiceWave(call.meter, Modifier.fillMaxWidth().padding(top = 22.dp).height(150.dp), mirrored = L10n.current == Lang.EN)
            } else {
                WaveRibbon(
                    Modifier.fillMaxWidth().padding(top = 22.dp).height(150.dp).alpha(if (ended) 0.35f else 1f),
                    mirrored = L10n.current == Lang.EN, animated = !ended,
                )
            }
            Spacer(Modifier.weight(1f))
            if (ended) {
                PrimaryButton(tr("إغلاق", "Close"), Modifier.padding(horizontal = 24.dp).padding(bottom = 54.dp)) { AppModel.hangUp() }
            } else {
                Row(Modifier.padding(bottom = 26.dp), horizontalArrangement = Arrangement.spacedBy(46.dp)) {
                    CallButton(
                        if (call.isMuted) tr("إلغاء الكتم", "Unmute") else tr("كتم", "Mute"),
                        if (call.isMuted) Icons.Filled.MicOff else Icons.Filled.Mic,
                        background = if (call.isMuted) Brand.text else Brand.text.copy(alpha = 0.10f),
                        foreground = if (call.isMuted) Brand.ink else Brand.text,
                    ) { call.toggleMute() }
                    CallButton(
                        tr("مكبّر الصوت", "Speaker"), Icons.AutoMirrored.Filled.VolumeUp,
                        background = if (call.isSpeakerOn) Brand.text else Brand.text.copy(alpha = 0.10f),
                        foreground = if (call.isSpeakerOn) Brand.ink else Brand.text,
                    ) { call.toggleSpeaker() }
                }
                CallButton(tr("إنهاء", "End"), Icons.Filled.CallEnd, background = Brand.decline, foreground = Color.White, size = 72.dp, modifier = Modifier.padding(bottom = 44.dp)) {
                    AppModel.hangUp()
                }
            }
        }
    }
}

@Composable
private fun CallStatus(call: CallSession, modifier: Modifier = Modifier) {
    val phase = call.phase
    val start = call.connectedAt
    val style = tajawal(20, color = Brand.text.copy(alpha = 0.75f))
    if (phase == CallSession.Phase.Connected && start != null && !call.isUnstable) {
        val seconds by produceState(0, start) {
            while (true) {
                value = ((System.currentTimeMillis() - start) / 1000).toInt().coerceAtLeast(0)
                delay(500)
            }
        }
        Text(CallText.duration(seconds), style = style, modifier = modifier)
    } else {
        val text = when (phase) {
            CallSession.Phase.Ringing -> tr("جاري الاتصال…", "Calling…")
            is CallSession.Phase.Connecting ->
                if (phase.round == 1) tr("جاري إنشاء الاتصال المباشر…", "Setting up a direct connection…")
                else tr("جاري إعادة محاولة الاتصال…", "Retrying the connection…")
            CallSession.Phase.Connected -> tr("الاتصال غير مستقر…", "Connection is unstable…")
            is CallSession.Phase.Ended -> phase.message
        }
        Text(text, style = style, textAlign = TextAlign.Center, modifier = modifier)
    }
}

/**
 * المكالمة الواردة والتطبيق مفتوح: اسم المتصل وزرا القبول والرفض.
 * (الرنين والتطبيق مغلق يأتي مع الإشعارات في المرحلة التالية.)
 */
@Composable
fun IncomingCallScreen(invite: IncomingInvite) {
    BackHandler {}
    Box(Modifier.fillMaxSize().blockTouches()) {
        AppBackground()
        Column(Modifier.fillMaxSize().systemBarsPadding(), horizontalAlignment = Alignment.CenterHorizontally) {
            Spacer(Modifier.height(64.dp))
            AvatarView(invite.name, invite.from, size = 96.dp)
            Text(
                invite.name, style = tajawal(42, FontWeight.Bold), textAlign = TextAlign.Center,
                modifier = Modifier.padding(top = 16.dp).padding(horizontal = 24.dp),
            )
            Text(tr("مكالمة موجة واردة…", "Incoming Mawja call…"), style = tajawal(20, color = Brand.text.copy(alpha = 0.75f)))
            WaveRibbon(Modifier.fillMaxWidth().padding(top = 22.dp).height(150.dp), mirrored = L10n.current == Lang.EN)
            Spacer(Modifier.weight(1f))
            Row(Modifier.padding(bottom = 54.dp), horizontalArrangement = Arrangement.spacedBy(72.dp)) {
                CallButton(tr("رفض", "Decline"), Icons.Filled.CallEnd, background = Brand.decline, foreground = Color.White, size = 72.dp) { AppModel.decline() }
                CallButton(tr("قبول", "Accept"), Icons.Filled.Call, background = Brand.accept, foreground = Color.White, size = 72.dp) { AppModel.answer() }
            }
        }
    }
}

/** زر دائري في شاشة المكالمة مع عنوان تحته */
@Composable
fun CallButton(
    title: String,
    icon: ImageVector,
    background: Color,
    modifier: Modifier = Modifier,
    foreground: Color = Brand.text,
    size: Dp = 64.dp,
    onClick: () -> Unit,
) {
    Column(modifier, horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(7.dp)) {
        Box(
            Modifier.size(size).clip(CircleShape).background(background).border(1.dp, Brand.text.copy(alpha = 0.18f), CircleShape)
                .clickable(role = Role.Button, onClickLabel = title, onClick = onClick),
            contentAlignment = Alignment.Center,
        ) {
            Icon(icon, null, tint = foreground, modifier = Modifier.size(size * 0.42f))
        }
        Text(title, style = tajawal(12, color = Brand.text.copy(alpha = 0.75f)))
    }
}

private val theirWave = arrayOf(
    0f to androidx.compose.ui.graphics.Color(0xFF3DA8EA), 0.42f to androidx.compose.ui.graphics.Color(0xFF96DDFF),
    0.55f to androidx.compose.ui.graphics.Color(0xFFF2FBFF), 0.68f to androidx.compose.ui.graphics.Color(0xFF78CEFA),
    1f to androidx.compose.ui.graphics.Color(0xFF2E8FD6),
)

/** موجتان تتحركان مع صوت الطرفين، كما في الآيفون */
@Composable
private fun VoiceWave(meter: ai.alshaye.mawja.VoiceMeter, modifier: Modifier, mirrored: Boolean) {
    var frame by androidx.compose.runtime.remember { androidx.compose.runtime.mutableLongStateOf(0L) }
    androidx.compose.runtime.LaunchedEffect(Unit) { while (true) androidx.compose.runtime.withFrameNanos { frame = it } }
    val mine = waveColors(ai.alshaye.mawja.Palette(ai.alshaye.mawja.Appearance.accent, ai.alshaye.mawja.Appearance.light))
    androidx.compose.foundation.Canvas(modifier.clearAndSetSemantics {}) {
        val (local, remote) = meter.step()
        val phase = frame / 1e9f * 0.22f
        drawWave(phase + 1.7f, !mirrored, theirWave, 0.6.dp.toPx(), alpha = 0.6f * (0.45f + 0.75f * remote), gain = 0.40f + 0.95f * remote)
        drawWave(phase, mirrored, mine, 0.6.dp.toPx(), alpha = 0.6f * (0.45f + 0.75f * local), gain = 0.40f + 0.95f * local)
    }
}
