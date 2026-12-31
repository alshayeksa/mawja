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
import androidx.compose.material.icons.filled.Cameraswitch
import androidx.compose.material.icons.filled.MicOff
import androidx.compose.material.icons.filled.Videocam
import androidx.compose.material.icons.filled.VideocamOff
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.viewinterop.AndroidView
import org.webrtc.RendererCommon
import org.webrtc.SurfaceViewRenderer
import org.webrtc.VideoTrack
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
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
        val outgoing = AppModel.outgoing
        val incoming = AppModel.incoming
        val update = AppModel.requiredUpdate
        val paused = AppModel.servicePaused
        Box(Modifier.fillMaxSize()) {
            HomeScreen(sheetsAllowed = call == null && outgoing == null && incoming == null && update == null && !paused)
            when {
                call != null -> CallScreen(call)
                outgoing != null -> DialingScreen(outgoing.name)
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

/** ما قبل المكالمة: تظهر منذ الضغط على الاتصال، ومنها يتراجع عن ضغطة بالخطأ قبل أن يرن عند الطرف الآخر. */
@Composable
private fun DialingScreen(name: String) {
    BackHandler {}
    Box(Modifier.fillMaxSize().blockTouches()) {
        AppBackground()
        Column(Modifier.fillMaxSize().systemBarsPadding(), horizontalAlignment = Alignment.CenterHorizontally) {
            Text(
                name, style = tajawal(42, FontWeight.Bold), textAlign = TextAlign.Center,
                modifier = Modifier.padding(top = 64.dp).padding(horizontal = 24.dp),
            )
            Text(tr("جاري الاتصال…", "Calling…"), style = tajawal(20, color = Brand.text.copy(alpha = 0.75f)), modifier = Modifier.padding(top = 2.dp))
            WaveRibbon(Modifier.fillMaxWidth().padding(top = 22.dp).height(150.dp), mirrored = L10n.current == Lang.EN)
            Spacer(Modifier.weight(1f))
            CallButton(tr("إنهاء", "End"), Icons.Filled.CallEnd, background = Brand.decline, foreground = Color.White, size = 72.dp, modifier = Modifier.padding(bottom = 44.dp)) {
                AppModel.hangUp()
            }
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

    val remoteTrack = call.remoteVideoTrack
    val localTrack = call.localVideoTrack
    val showsRemote = call.isRemoteVideoOn && !ended && remoteTrack != null
    val showsOwn = call.isCameraOn && !ended && localTrack != null
    val showsVideo = showsRemote || showsOwn
    // فوق الفيديو نص أبيض وأزرار بألوان المظهر الداكن مهما كان مظهر التطبيق
    val text = if (showsVideo) Color.White else Brand.text
    val ink = if (showsVideo) Color(0xFF04241A) else Brand.ink
    val glow = if (showsVideo) Color(0xFF4FF0B0) else Brand.glow
    val idle = if (showsVideo) Color.Black.copy(alpha = 0.40f) else text.copy(alpha = 0.10f) // خلفية مقروءة فوق أي صورة
    val trailing = LocalLayoutDirection.current == LayoutDirection.Rtl // الزاوية اليمنى في اللغتين
    Box(Modifier.fillMaxSize().blockTouches()) {
        AppBackground()
        // فيديو الطرف الآخر يملأ الشاشة وصورتك في زاوية صغيرة. ما دامت كاميرته متوقفة تملأ صورتك أنت الشاشة.
        if (showsRemote) {
            key("remote") { VideoView(remoteTrack!!, Modifier.fillMaxSize(), mirrored = false, overlay = false) }
        } else if (showsOwn) {
            key("own") { VideoView(localTrack!!, Modifier.fillMaxSize(), mirrored = call.isFrontCamera, overlay = false) }
        }
        if (AppModel.isFloating) return@Box // النافذة العائمة: الفيديو وحده، بلا أزرار ولا نص
        if (showsVideo) {
            Box(Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(Color.Black.copy(alpha = 0.55f), Color.Transparent, Color.Black.copy(alpha = 0.65f)))))
        }
        if (showsRemote && showsOwn) {
            // فوق الأزرار، بعيدًا عن الاسم وحالة الاتصال والتنبيهات في الأعلى
            Box(Modifier.fillMaxSize().systemBarsPadding().padding(bottom = 272.dp, start = 16.dp, end = 16.dp), contentAlignment = if (trailing) Alignment.BottomStart else Alignment.BottomEnd) {
                Box(Modifier.size(104.dp, 150.dp).clip(RoundedCornerShape(16.dp)).border(1.dp, Color.White.copy(alpha = 0.25f), RoundedCornerShape(16.dp))) {
                    key("small") { VideoView(localTrack!!, Modifier.fillMaxSize(), mirrored = call.isFrontCamera, overlay = true) }
                    SwitchCameraButton(Modifier.align(Alignment.BottomEnd).padding(6.dp), 32.dp) { call.switchCamera() }
                }
            }
        }
        Column(Modifier.fillMaxSize().systemBarsPadding(), horizontalAlignment = Alignment.CenterHorizontally) {
            Text(
                call.peerName, style = tajawal(if (showsVideo) 26 else 42, FontWeight.Bold, text), textAlign = TextAlign.Center,
                modifier = Modifier.padding(top = 64.dp).padding(horizontal = 24.dp),
            )
            CallStatus(call, text, Modifier.padding(top = 2.dp).padding(horizontal = 24.dp))
            if (phase == CallSession.Phase.Connected) {
                Row(
                    Modifier.padding(top = 12.dp).then(if (showsVideo) Modifier.clip(CircleShape).background(idle) else Modifier.glass(CircleShape)).padding(horizontal = 12.dp, vertical = 5.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Box(Modifier.size(6.dp).background(glow, CircleShape))
                    Spacer(Modifier.width(6.dp))
                    Text(
                        if (call.isRelayed) tr("اتصال مشفّر عبر خادم ترحيل", "Encrypted connection through a relay server")
                        else tr("اتصال مباشر بين الجوالين", "Direct phone-to-phone connection"),
                        style = tajawal(12, color = glow),
                    )
                }
            }
            if (call.videoNotice.isNotEmpty() && !ended) {
                Text(
                    call.videoNotice, style = tajawal(13, color = text.copy(alpha = 0.85f)), textAlign = TextAlign.Center,
                    modifier = Modifier.padding(top = 10.dp).padding(horizontal = 24.dp).then(if (showsVideo) Modifier.clip(RoundedCornerShape(14.dp)).background(idle) else Modifier.glass(RoundedCornerShape(14.dp))).padding(horizontal = 14.dp, vertical = 8.dp),
                )
            }
            // الموجة تتحرك أثناء الاتصال والمكالمة، وتسكن عند الانتهاء
            // أثناء المكالمة موجتان تتحركان مع صوت الطرفين: موجتي بلون السمة وموجة الطرف الآخر بالأزرق
            if (showsVideo) {
                Spacer(Modifier.height(172.dp))
            } else if (phase == CallSession.Phase.Connected) {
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
                Row(Modifier.padding(bottom = 26.dp), horizontalArrangement = Arrangement.spacedBy(if (call.videoAvailable) 30.dp else 46.dp)) {
                    CallButton(
                        if (call.isMuted) tr("إلغاء الكتم", "Unmute") else tr("كتم", "Mute"),
                        if (call.isMuted) Icons.Filled.MicOff else Icons.Filled.Mic,
                        background = if (call.isMuted) text else idle,
                        foreground = if (call.isMuted) ink else text, label = text,
                    ) { call.toggleMute() }
                    CallButton(
                        tr("مكبّر الصوت", "Speaker"), Icons.AutoMirrored.Filled.VolumeUp,
                        background = if (call.isSpeakerOn) text else idle,
                        foreground = if (call.isSpeakerOn) ink else text, label = text,
                    ) { call.toggleSpeaker() }
                    // زر الكاميرا يظهر فقط حين يدعم الطرفان الفيديو والخادم يسمح به. كاميرتك لا تعمل إلا بضغطتك.
                    if (call.videoAvailable) {
                        CallButton(
                            if (call.isCameraOn) tr("إيقاف الكاميرا", "Camera off") else tr("الكاميرا", "Camera"),
                            if (call.isCameraOn) Icons.Filled.Videocam else Icons.Filled.VideocamOff,
                            background = if (call.isCameraOn) text else idle,
                            foreground = if (call.isCameraOn) ink else text, label = text,
                        ) { call.toggleCamera() }
                    }
                }
                CallButton(tr("إنهاء", "End"), Icons.Filled.CallEnd, background = Brand.decline, foreground = Color.White, label = text, size = 72.dp, modifier = Modifier.padding(bottom = 44.dp)) {
                    AppModel.hangUp()
                }
            }
        }
        if (showsOwn && !showsRemote) {
            Box(Modifier.fillMaxSize().systemBarsPadding().padding(12.dp), contentAlignment = if (trailing) Alignment.TopStart else Alignment.TopEnd) {
                SwitchCameraButton(Modifier, 44.dp) { call.switchCamera() }
            }
        }
    }
}

@Composable
private fun SwitchCameraButton(modifier: Modifier, size: Dp, onClick: () -> Unit) {
    Box(
        modifier.size(size).clip(CircleShape).background(Color.Black.copy(alpha = 0.45f))
            .clickable(role = Role.Button, onClickLabel = tr("تبديل الكاميرا", "Switch camera"), onClick = onClick),
        contentAlignment = Alignment.Center,
    ) { Icon(Icons.Filled.Cameraswitch, tr("تبديل الكاميرا", "Switch camera"), tint = Color.White, modifier = Modifier.size(size * 0.56f)) }
}

@Composable
private fun CallStatus(call: CallSession, color: Color, modifier: Modifier = Modifier) {
    val phase = call.phase
    val start = call.connectedAt
    val style = tajawal(20, color = color.copy(alpha = 0.75f))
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

/** عرض مسار فيديو من WebRTC (بتسريع العتاد). لا يُسجَّل شيء: الإطارات تُعرض فقط. */
@Composable
private fun VideoView(track: VideoTrack, modifier: Modifier, mirrored: Boolean, overlay: Boolean) {
    val egl = CallSession.eglBase ?: return
    val holder = remember { arrayOfNulls<SurfaceViewRenderer>(1) }
    AndroidView(
        modifier = modifier,
        factory = { context ->
            SurfaceViewRenderer(context).apply {
                init(egl.eglBaseContext, null)
                setScalingType(RendererCommon.ScalingType.SCALE_ASPECT_FILL)
                setMirror(mirrored)
                setEnableHardwareScaler(true)
                setZOrderMediaOverlay(overlay)
                holder[0] = this
            }
        },
        update = { it.setMirror(mirrored) }, // تتبدل مع الكاميرا الخلفية
    )
    DisposableEffect(track) {
        val renderer = holder[0]
        if (renderer != null) runCatching { track.addSink(renderer) }
        onDispose { if (renderer != null) runCatching { track.removeSink(renderer) } }
    }
    DisposableEffect(Unit) { onDispose { runCatching { holder[0]?.release() }; holder[0] = null } }
}

/** زر دائري في شاشة المكالمة مع عنوان تحته */
@Composable
fun CallButton(
    title: String,
    icon: ImageVector,
    background: Color,
    modifier: Modifier = Modifier,
    foreground: Color = Brand.text,
    label: Color = Brand.text,
    size: Dp = 64.dp,
    onClick: () -> Unit,
) {
    Column(modifier, horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(7.dp)) {
        Box(
            Modifier.size(size).clip(CircleShape).background(background).border(1.dp, label.copy(alpha = 0.18f), CircleShape)
                .clickable(role = Role.Button, onClickLabel = title, onClick = onClick),
            contentAlignment = Alignment.Center,
        ) {
            Icon(icon, null, tint = foreground, modifier = Modifier.size(size * 0.42f))
        }
        Text(title, style = tajawal(12, color = label.copy(alpha = 0.75f)))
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
