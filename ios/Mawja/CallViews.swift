import SwiftUI

// الدعوة الواردة تعرضها شاشة مكالمات النظام (CallKit)، حتى على شاشة القفل.

/// شاشة المكالمة: الاسم، المدة، كتم، مكبّر الصوت، إنهاء.
struct CallView: View {
    @EnvironmentObject private var model: AppModel
    @ObservedObject var call: CallSession

    var body: some View {
        ZStack {
            AppBackground()
            VStack(spacing: 0) {
                Text(call.peerName)
                    .font(.tajawal(size: 42, weight: .bold))
                    .foregroundStyle(Brand.text)
                    .multilineTextAlignment(.center)
                    .padding(.top, 64)
                    .padding(.horizontal, 24)
                status.padding(.top, 2).padding(.horizontal, 24)
                if call.phase == .connected {
                    HStack(spacing: 6) {
                        Circle().fill(Brand.glow).frame(width: 6, height: 6)
                        Text(tr("اتصال مباشر بين الجوالين", "Direct phone-to-phone connection")).font(.tajawal(.caption)).foregroundStyle(Brand.glow)
                    }
                    .padding(.horizontal, 12)
                    .padding(.vertical, 5)
                    .glass(Capsule())
                    .padding(.top, 12)
                }
                // الموجة تتحرك مع صوت الطرفين أثناء المكالمة، وتسكن عند الانتهاء
                Group {
                    if isEnded {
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
                    HStack(spacing: 46) {
                        CallButton(title: call.isMuted ? tr("إلغاء الكتم", "Unmute") : tr("كتم", "Mute"),
                                   systemImage: call.isMuted ? "mic.slash.fill" : "mic.fill",
                                   background: call.isMuted ? Brand.text : Brand.text.opacity(0.10),
                                   foreground: call.isMuted ? Brand.ink : Brand.text) { call.toggleMute() }
                        CallButton(title: tr("مكبّر الصوت", "Speaker"), systemImage: "speaker.wave.2.fill",
                                   background: call.isSpeakerOn ? Brand.text : Brand.text.opacity(0.10),
                                   foreground: call.isSpeakerOn ? Brand.ink : Brand.text) { call.toggleSpeaker() }
                    }
                    .padding(.bottom, 26)
                    CallButton(title: tr("إنهاء", "End"), systemImage: "phone.down.fill", background: Brand.decline, foreground: .white, size: 72) { model.hangUp() }
                        .padding(.bottom, 44)
                }
            }
        }
        .environment(\.layoutDirection, Lang.current.direction)
        .interactiveDismissDisabled()
    }

    private var isEnded: Bool {
        if case .ended = call.phase { return true }
        return false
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
