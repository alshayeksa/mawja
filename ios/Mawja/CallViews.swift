import SwiftUI
import WebRTC

// الدعوة الواردة تعرضها شاشة مكالمات النظام (CallKit)، حتى على شاشة القفل.

/// ما قبل المكالمة: تظهر منذ الضغط على الاتصال، ومنها يتراجع عن ضغطة بالخطأ قبل أن يرن عند الطرف الآخر.
struct DialingView: View {
    @EnvironmentObject private var model: AppModel
    let name: String

    var body: some View {
        ZStack {
            AppBackground()
            VStack(spacing: 0) {
                Text(name)
                    .font(.tajawal(size: 42, weight: .bold))
                    .foregroundStyle(Brand.text)
                    .multilineTextAlignment(.center)
                    .padding(.top, 64)
                    .padding(.horizontal, 24)
                Text(tr("جاري الاتصال…", "Calling…"))
                    .font(.tajawal(.title3))
                    .foregroundStyle(Brand.text.opacity(0.75))
                    .padding(.top, 2)
                WaveRibbon(mirrored: Lang.current == .en)
                    .frame(height: 150)
                    .padding(.top, 22)
                Spacer()
                CallButton(title: tr("إنهاء", "End"), systemImage: "phone.down.fill", background: Brand.decline, foreground: .white, size: 72) { model.hangUp() }
                    .padding(.bottom, 44)
            }
        }
        .environment(\.layoutDirection, Lang.current.direction)
        .interactiveDismissDisabled()
    }
}

/// شاشة المكالمة: الاسم، المدة، كتم، مكبّر الصوت، إنهاء.
struct CallView: View {
    @EnvironmentObject private var model: AppModel
    @ObservedObject var call: CallSession

    var body: some View {
        ZStack {
            AppBackground()
            // فيديو الطرف الآخر يملأ الشاشة وصورتك في زاوية صغيرة. ما دامت كاميرته متوقفة تملأ صورتك أنت الشاشة.
            if showsRemoteVideo, let track = call.remoteVideoTrack {
                VideoView(track: track).id("remote").ignoresSafeArea()
                shade
            } else if showsOwnVideo, let track = call.localVideoTrack {
                VideoView(track: track).id("own").scaleEffect(x: call.isFrontCamera ? -1 : 1).ignoresSafeArea()
                shade
                switchCameraButton(size: 19, padding: 12)
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topTrailing)
                    .padding(.top, 12).padding(.horizontal, 16)
                    .environment(\.layoutDirection, .leftToRight)
            }
            CallPiPAnchor(call: call).ignoresSafeArea().allowsHitTesting(false).accessibilityHidden(true) // مصدر النافذة العائمة
            if showsRemoteVideo, showsOwnVideo, let track = call.localVideoTrack {
                VideoView(track: track).scaleEffect(x: call.isFrontCamera ? -1 : 1)
                    .frame(width: 104, height: 150)
                    .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).strokeBorder(.white.opacity(0.25), lineWidth: 1))
                    .overlay(alignment: .bottomTrailing) { switchCameraButton(size: 15, padding: 8).padding(6) }
                    // فوق الأزرار، بعيدًا عن الاسم وحالة الاتصال والتنبيهات في الأعلى
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomTrailing)
                    .padding(.bottom, 272).padding(.horizontal, 16)
                    .environment(\.layoutDirection, .leftToRight)
            }
            VStack(spacing: 0) {
                Text(call.peerName)
                    .font(.tajawal(size: showsVideo ? 26 : 42, weight: .bold))
                    .foregroundStyle(Brand.text)
                    .multilineTextAlignment(.center)
                    .padding(.top, 64)
                    .padding(.horizontal, 24)
                status.padding(.top, 2).padding(.horizontal, 24)
                if call.phase == .connected {
                    HStack(spacing: 6) {
                        Circle().fill(Brand.glow).frame(width: 6, height: 6)
                        Text(call.isRelayed ? tr("اتصال مشفّر عبر خادم ترحيل", "Encrypted connection through a relay server")
                             : tr("اتصال مباشر بين الجوالين", "Direct phone-to-phone connection")).font(.tajawal(.caption)).foregroundStyle(Brand.glow)
                    }
                    .padding(.horizontal, 12)
                    .padding(.vertical, 5)
                    .modifier(Plate(shape: Capsule(), overVideo: showsVideo))
                    .padding(.top, 12)
                }
                // الموجة تتحرك مع صوت الطرفين أثناء المكالمة، وتسكن عند الانتهاء
                if !call.videoNotice.isEmpty, !isEnded {
                    Text(call.videoNotice)
                        .font(.tajawal(.footnote)).foregroundStyle(Brand.text.opacity(0.85))
                        .multilineTextAlignment(.center)
                        .padding(.horizontal, 14).padding(.vertical, 8)
                        .modifier(Plate(shape: RoundedRectangle(cornerRadius: 14, style: .continuous), overVideo: showsVideo))
                        .padding(.top, 10).padding(.horizontal, 24)
                }
                Group {
                    if showsVideo {
                        Color.clear
                    } else if isEnded {
                        WaveRibbon(mirrored: Lang.current == .en, animated: false).opacity(0.35)
                    } else {
                        VoiceWave(meter: call.meter, mirrored: Lang.current == .en)
                    }
                }
                .frame(height: 150)
                .padding(.top, 22)
                Spacer()
                if isEnded {
                    Button(tr("إغلاق", "Close")) { model.hangUp() }
                        .buttonStyle(PrimaryButtonStyle())
                        .padding(.horizontal, 24)
                        .padding(.bottom, 54)
                } else {
                    HStack(spacing: call.videoAvailable ? 30 : 46) {
                        CallButton(title: call.isMuted ? tr("إلغاء الكتم", "Unmute") : tr("كتم", "Mute"),
                                   systemImage: call.isMuted ? "mic.slash.fill" : "mic.fill",
                                   background: call.isMuted ? Brand.text : idle,
                                   foreground: call.isMuted ? Brand.ink : Brand.text) { call.toggleMute() }
                        CallButton(title: tr("مكبّر الصوت", "Speaker"), systemImage: "speaker.wave.2.fill",
                                   background: call.isSpeakerOn ? Brand.text : idle,
                                   foreground: call.isSpeakerOn ? Brand.ink : Brand.text) { call.toggleSpeaker() }
                        // زر الكاميرا يظهر فقط حين يدعم الطرفان الفيديو والخادم يسمح به. كاميرتك لا تعمل إلا بضغطتك.
                        if call.videoAvailable {
                            CallButton(title: call.isCameraOn ? tr("إيقاف الكاميرا", "Camera off") : tr("الكاميرا", "Camera"),
                                       systemImage: call.isCameraOn ? "video.fill" : "video.slash.fill",
                                       background: call.isCameraOn ? Brand.text : idle,
                                       foreground: call.isCameraOn ? Brand.ink : Brand.text) { call.toggleCamera() }
                        }
                    }
                    .padding(.bottom, 26)
                    CallButton(title: tr("إنهاء", "End"), systemImage: "phone.down.fill", background: Brand.decline, foreground: .white, size: 72) { model.hangUp() }
                        .padding(.bottom, 44)
                }
            }
            .modifier(OverVideo(active: showsVideo))
        }
        .environment(\.layoutDirection, Lang.current.direction)
        .interactiveDismissDisabled()
    }

    private var isEnded: Bool {
        if case .ended = call.phase { return true }
        return false
    }

    private var showsRemoteVideo: Bool { call.isRemoteVideoOn && !isEnded && call.remoteVideoTrack != nil }
    private var showsOwnVideo: Bool { call.isCameraOn && !isEnded && call.localVideoTrack != nil }
    private var showsVideo: Bool { showsRemoteVideo || showsOwnVideo }

    /// خلفية الزر غير المفعّل: داكنة فوق الفيديو لتُقرأ على أي صورة
    private var idle: Color { showsVideo ? .black.opacity(0.40) : Brand.text.opacity(0.10) }

    /// تظليل خفيف أعلى الفيديو وأسفله ليبقى النص والأزرار مقروءة
    private var shade: some View {
        LinearGradient(colors: [.black.opacity(0.55), .clear, .black.opacity(0.65)], startPoint: .top, endPoint: .bottom)
            .ignoresSafeArea().allowsHitTesting(false)
    }

    private func switchCameraButton(size: CGFloat, padding: CGFloat) -> some View {
        Button { call.switchCamera() } label: {
            Image(systemName: "arrow.triangle.2.circlepath.camera.fill").font(.system(size: size))
                .foregroundStyle(.white).padding(padding).background(.black.opacity(0.45), in: Circle())
        }
        .accessibilityLabel(tr("تبديل الكاميرا", "Switch camera"))
    }

    @ViewBuilder
    private var status: some View {
        if call.phase == .connected, let start = call.connectedAt, !call.isUnstable {
            TimelineView(.periodic(from: start, by: 1)) { context in
                Text(CallText.duration(max(0, Int(context.date.timeIntervalSince(start)))))
                    .font(.tajawal(.title3))
                    .monospacedDigit()
                    .foregroundStyle(Brand.text.opacity(0.75))
            }
        } else {
            Text(statusText)
                .font(.tajawal(.title3))
                .foregroundStyle(Brand.text.opacity(0.75))
                .multilineTextAlignment(.center)
        }
    }

    private var statusText: String {
        switch call.phase {
        case .ringing:
            return tr("جاري الاتصال…", "Calling…")
        case .connecting(let round):
            return round == 1 ? tr("جاري إنشاء الاتصال المباشر…", "Setting up a direct connection…")
                : tr("جاري إعادة محاولة الاتصال…", "Retrying the connection…")
        case .connected:
            return tr("الاتصال غير مستقر…", "Connection is unstable…")
        case .ended(let message):
            return message
        }
    }
}

/// فوق الفيديو تُستعمل ألوان المظهر الداكن (نص أبيض) مهما كان مظهر التطبيق
private struct OverVideo: ViewModifier {
    let active: Bool
    @Environment(\.colorScheme) private var scheme

    func body(content: Content) -> some View {
        content.environment(\.colorScheme, active ? .dark : scheme)
    }
}

/// خلفية بطاقة صغيرة: زجاجية على خلفية التطبيق، وداكنة فوق الفيديو
private struct Plate<S: InsettableShape>: ViewModifier {
    let shape: S
    let overVideo: Bool

    @ViewBuilder
    func body(content: Content) -> some View {
        if overVideo { content.background(.black.opacity(0.40), in: shape) } else { content.glass(shape) }
    }
}

/// موجة المكالمة: شريطان متقاطعان، الأخضر لصوتك والأزرق الفاتح لصوت الطرف الآخر.
/// كل شريط يهدأ في الصمت ويكبر ويضيء مع الكلام. قبل الاتصال يتحركان بهدوء.
struct VoiceWave: View {
    let meter: VoiceMeter
    var mirrored = false

    private static let theirs: [Gradient.Stop] = [
        .init(color: Color(red: 0.239, green: 0.659, blue: 0.918), location: 0),
        .init(color: Color(red: 0.588, green: 0.867, blue: 1.0), location: 0.42),
        .init(color: Color(red: 0.949, green: 0.984, blue: 1.0), location: 0.55),
        .init(color: Color(red: 0.471, green: 0.808, blue: 0.980), location: 0.68),
        .init(color: Color(red: 0.180, green: 0.561, blue: 0.839), location: 1),
    ]

    var body: some View {
        TimelineView(.animation(minimumInterval: 1.0 / 30)) { timeline in
            Canvas { context, size in
                let levels = meter.step()
                let phase = timeline.date.timeIntervalSinceReferenceDate * 0.22
                WaveRibbon.draw(in: &context, size: size, phase: phase + 1.7, mirrored: !mirrored,
                                gain: 0.40 + 0.95 * levels.remote, strength: 0.45 + 0.75 * levels.remote, stops: Self.theirs)
                WaveRibbon.draw(in: &context, size: size, phase: phase, mirrored: mirrored,
                                gain: 0.40 + 0.95 * levels.local, strength: 0.45 + 0.75 * levels.local)
            }
        }
        .accessibilityHidden(true)
    }
}

/// عرض مسار فيديو من WebRTC (Metal، بتسريع العتاد). لا يُسجَّل شيء: الإطارات تُعرض فقط.
struct VideoView: UIViewRepresentable {
    let track: RTCVideoTrack

    final class Coordinator { var track: RTCVideoTrack? }
    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> RTCMTLVideoView {
        let view = RTCMTLVideoView()
        view.videoContentMode = .scaleAspectFill
        view.clipsToBounds = true
        track.add(view)
        context.coordinator.track = track
        return view
    }

    func updateUIView(_ view: RTCMTLVideoView, context: Context) {
        guard context.coordinator.track !== track else { return }
        context.coordinator.track?.remove(view)
        track.add(view)
        context.coordinator.track = track
    }

    static func dismantleUIView(_ view: RTCMTLVideoView, coordinator: Coordinator) {
        coordinator.track?.remove(view)
    }
}

/// زر دائري في شاشة المكالمة مع عنوان تحته
struct CallButton: View {
    let title: String
    let systemImage: String
    let background: Color
    var foreground: Color = Brand.text
    var size: CGFloat = 64
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            VStack(spacing: 7) {
                Image(systemName: systemImage)
                    .font(.system(size: size * 0.38))
                    .foregroundStyle(foreground)
                    .frame(width: size, height: size)
                    .background(background, in: Circle())
                    .overlay(Circle().strokeBorder(Brand.text.opacity(0.18), lineWidth: 1))
                Text(title).font(.tajawal(.caption)).foregroundStyle(Brand.text.opacity(0.75))
            }
        }
        .accessibilityLabel(title)
    }
}
