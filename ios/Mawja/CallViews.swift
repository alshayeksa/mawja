import SwiftUI

/// دعوة واردة: قبول أو رفض.
struct IncomingCallView: View {
    @EnvironmentObject private var model: AppModel
    let invite: IncomingInvite

    var body: some View {
        VStack(spacing: 24) {
            Spacer()
            Image(systemName: "person.circle.fill").font(.system(size: 96)).foregroundStyle(.secondary)
            Text(invite.name).font(.tajawal(.largeTitle, weight: .light)).multilineTextAlignment(.center)
            Text("مكالمة صوتية واردة").font(.tajawal(.title3)).foregroundStyle(.secondary)
            Spacer()
            HStack(spacing: 56) {
                CircleButton(title: "رفض", systemImage: "phone.down.fill", color: .red) { model.declineIncoming() }
                CircleButton(title: "قبول", systemImage: "phone.fill", color: .green) { model.acceptIncoming() }
            }
            .padding(.bottom, 48)
        }
        .padding()
        .environment(\.layoutDirection, .rightToLeft)
        .interactiveDismissDisabled()
    }
}

/// شاشة المكالمة: الحالة، كتم، مكبّر الصوت، إنهاء.
struct CallView: View {
    @EnvironmentObject private var model: AppModel
    @ObservedObject var call: CallSession

    var body: some View {
        VStack(spacing: 20) {
            Spacer()
            Image(systemName: "person.circle.fill").font(.system(size: 96)).foregroundStyle(.secondary)
            Text(call.peerName).font(.tajawal(.largeTitle, weight: .light)).multilineTextAlignment(.center)
            Text(statusText)
                .font(.tajawal(.title3))
                .foregroundStyle(statusColor)
                .multilineTextAlignment(.center)
            if !call.detail.isEmpty, call.phase == .connected {
                Text(call.detail).font(.tajawal(.footnote)).foregroundStyle(.secondary)
            }
            Spacer()
            if isEnded {
                Button { model.endCall() } label: {
                    Text("إغلاق").font(.tajawal(.headline, weight: .medium)).frame(maxWidth: .infinity).padding()
                }
                .buttonStyle(.borderedProminent)
                .padding(.horizontal, 32)
                .padding(.bottom, 48)
            } else {
                HStack(spacing: 36) {
                    CircleButton(title: call.isMuted ? "إلغاء الكتم" : "كتم",
                                 systemImage: call.isMuted ? "mic.slash.fill" : "mic.fill",
                                 color: call.isMuted ? .orange : .gray) { call.toggleMute() }
                    CircleButton(title: "إنهاء", systemImage: "phone.down.fill", color: .red) { model.endCall() }
                    CircleButton(title: "مكبّر الصوت",
                                 systemImage: call.isSpeakerOn ? "speaker.wave.3.fill" : "speaker.fill",
                                 color: call.isSpeakerOn ? .blue : .gray) { call.toggleSpeaker() }
                }
                .padding(.bottom, 48)
            }
        }
        .padding()
        .environment(\.layoutDirection, .rightToLeft)
        .interactiveDismissDisabled()
    }

    private var isEnded: Bool {
        if case .ended = call.phase { return true }
        return false
    }

    private var statusText: String {
        switch call.phase {
        case .ringing:
            return "جاري الاتصال… بانتظار الرد"
        case .connecting(let round):
            return round == 1 ? "جاري إنشاء الاتصال المباشر…" : "تعذّرت المحاولة الأولى، جاري إعادة المحاولة…"
        case .connected:
            return call.isUnstable ? "الاتصال غير مستقر…" : "متصل مباشرة"
        case .ended(let message):
            return message
        }
    }

    private var statusColor: Color {
        switch call.phase {
        case .connected: return call.isUnstable ? .orange : .green
        case .ended: return .primary
        default: return .secondary
        }
    }
}

struct CircleButton: View {
    let title: String
    let systemImage: String
    let color: Color
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            VStack(spacing: 8) {
                Image(systemName: systemImage)
                    .font(.title)
                    .foregroundStyle(.white)
                    .frame(width: 72, height: 72)
                    .background(color, in: Circle())
                Text(title).font(.tajawal(.footnote)).foregroundStyle(.primary)
            }
        }
        .accessibilityLabel(title)
    }
}
