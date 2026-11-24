import SwiftUI

/// دعوة واردة: خلفية التطبيق الداكنة مع موجة العلامة، رفض وقبول.
struct IncomingCallView: View {
    @EnvironmentObject private var model: AppModel
    let invite: IncomingInvite

    var body: some View {
        ZStack {
            AppBackground()
            VStack(spacing: 0) {
                Text(tr("مكالمة موجة واردة", "Incoming Mawja call"))
                    .font(.tajawal(.subheadline))
                    .foregroundStyle(Brand.glow)
                    .padding(.top, 64)
                Text(invite.name)
                    .font(.tajawal(size: 42, weight: .bold))
                    .foregroundStyle(.white)
                    .multilineTextAlignment(.center)
                    .padding(.top, 4)
                    .padding(.horizontal, 24)
                WaveRibbon(mirrored: Lang.current == .en)
                    .frame(height: 130)
                    .padding(.top, 18)
                AvatarView(name: invite.name, id: invite.from, size: 110, color: .white.opacity(0.10))
                    .overlay(Circle().strokeBorder(Brand.glow.opacity(0.3), lineWidth: 1))
                    .padding(.top, 10)
                Spacer()
                HStack(spacing: 82) {
                    CallButton(title: tr("رفض", "Decline"), systemImage: "phone.down.fill", background: Brand.decline, size: 72) { model.declineIncoming() }
                    CallButton(title: tr("قبول", "Accept"), systemImage: "phone.fill", background: Brand.accept, size: 72) { model.acceptIncoming() }
                }
                .padding(.bottom, 54)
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
            VStack(spacing: 0) {
                Text(call.peerName)
                    .font(.tajawal(size: 42, weight: .bold))
                    .foregroundStyle(.white)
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
                // الموجة تتحرك أثناء الاتصال والمكالمة، وتسكن عند الانتهاء
                WaveRibbon(mirrored: Lang.current == .en, animated: !isEnded)
                    .frame(height: 150)
                    .opacity(isEnded ? 0.35 : 1)
                    .padding(.top, 22)
                Spacer()
                if isEnded {
                    Button(tr("إغلاق", "Close")) { model.endCall() }
                        .buttonStyle(PrimaryButtonStyle())
                        .padding(.horizontal, 24)
                        .padding(.bottom, 54)
                } else {
                    HStack(spacing: 46) {
                        CallButton(title: call.isMuted ? tr("إلغاء الكتم", "Unmute") : tr("كتم", "Mute"),
                                   systemImage: call.isMuted ? "mic.slash.fill" : "mic.fill",
                                   background: call.isMuted ? .white : .white.opacity(0.10),
                                   foreground: call.isMuted ? Brand.ink : .white) { call.toggleMute() }
                        CallButton(title: tr("مكبّر الصوت", "Speaker"), systemImage: "speaker.wave.2.fill",
                                   background: call.isSpeakerOn ? .white : .white.opacity(0.10),
                                   foreground: call.isSpeakerOn ? Brand.ink : .white) { call.toggleSpeaker() }
                    }
                    .padding(.bottom, 26)
                    CallButton(title: tr("إنهاء", "End"), systemImage: "phone.down.fill", background: Brand.decline, size: 72) { model.endCall() }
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
                    .foregroundStyle(.white.opacity(0.75))
            }
        } else {
            Text(statusText)
                .font(.tajawal(.title3))
                .foregroundStyle(.white.opacity(0.75))
                .multilineTextAlignment(.center)
        }
    }

    private var statusText: String {
        switch call.phase {
        case .ringing:
            return tr("جاري الاتصال…", "Calling…")
        case .connecting(let round):
            return round == 1 ? tr("جاري إنشاء الاتصال المباشر…", "Setting up a direct connection…")
                : tr("تعذّرت المحاولة الأولى، جاري إعادة المحاولة…", "First attempt failed, trying again…")
        case .connected:
            return tr("الاتصال غير مستقر…", "Connection is unstable…")
        case .ended(let message):
            return message
        }
    }
}

/// زر دائري في شاشة المكالمة مع عنوان تحته
struct CallButton: View {
    let title: String
    let systemImage: String
    let background: Color
    var foreground: Color = .white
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
                    .overlay(Circle().strokeBorder(.white.opacity(0.18), lineWidth: 1))
                Text(title).font(.tajawal(.caption)).foregroundStyle(.white.opacity(0.75))
            }
        }
        .accessibilityLabel(title)
    }
}
