import SwiftUI

/// دعوة واردة: خلفية داكنة بلون العلامة، رفض وقبول.
struct IncomingCallView: View {
    @EnvironmentObject private var model: AppModel
    let invite: IncomingInvite

    var body: some View {
        ZStack {
            Brand.callBackground.ignoresSafeArea()
            VStack(spacing: 0) {
                Text("مكالمة موجة واردة")
                    .font(.tajawal(.subheadline))
                    .foregroundStyle(.white.opacity(0.65))
                    .padding(.top, 64)
                Text(invite.name)
                    .font(.tajawal(size: 42, weight: .light))
                    .foregroundStyle(.white)
                    .multilineTextAlignment(.center)
                    .padding(.top, 4)
                AvatarView(name: invite.name, id: invite.from, size: 118, color: .white.opacity(0.14))
                    .padding(.top, 40)
                Spacer()
                HStack(spacing: 82) {
                    CallButton(title: "رفض", systemImage: "phone.down.fill", background: Brand.decline, size: 72) { model.declineIncoming() }
                    CallButton(title: "قبول", systemImage: "phone.fill", background: Brand.accept, size: 72) { model.acceptIncoming() }
                }
                .padding(.bottom, 54)
            }
            .padding(.horizontal, 24)
        }
        .environment(\.layoutDirection, .rightToLeft)
        .interactiveDismissDisabled()
    }
}

/// شاشة المكالمة: الاسم، المدة، كتم، مكبّر الصوت، إنهاء.
struct CallView: View {
    @EnvironmentObject private var model: AppModel
    @ObservedObject var call: CallSession

    var body: some View {
        ZStack {
            Brand.callBackground.ignoresSafeArea()
            VStack(spacing: 0) {
                Text(call.peerName)
                    .font(.tajawal(size: 42, weight: .light))
                    .foregroundStyle(.white)
                    .multilineTextAlignment(.center)
                    .padding(.top, 64)
                status.padding(.top, 2)
                if call.phase == .connected {
                    HStack(spacing: 6) {
                        Circle().fill(Brand.callGlow).frame(width: 6, height: 6)
                        Text("اتصال مباشر بين الجوالين").font(.tajawal(.caption)).foregroundStyle(Brand.callGlow)
                    }
                    .padding(.horizontal, 12)
                    .padding(.vertical, 5)
                    .background(.white.opacity(0.08), in: Capsule())
                    .padding(.top, 12)
                    WaveShape()
                        .stroke(Brand.callGlow.opacity(0.55), style: StrokeStyle(lineWidth: 3, lineCap: .round))
                        .frame(width: 210, height: 70)
                        .padding(.top, 30)
                        .accessibilityHidden(true)
                }
                Spacer()
                if isEnded {
                    Button { model.endCall() } label: {
                        Text("إغلاق")
                            .font(.tajawal(.headline, weight: .medium))
                            .foregroundStyle(Brand.green)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 15)
                            .background(.white, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                    }
                    .padding(.bottom, 54)
                } else {
                    HStack(spacing: 46) {
                        CallButton(title: call.isMuted ? "إلغاء الكتم" : "كتم",
                                   systemImage: call.isMuted ? "mic.slash.fill" : "mic.fill",
                                   background: call.isMuted ? .white : .white.opacity(0.16),
                                   foreground: call.isMuted ? Brand.green : .white) { call.toggleMute() }
                        CallButton(title: "مكبّر الصوت", systemImage: "speaker.wave.2.fill",
                                   background: call.isSpeakerOn ? .white : .white.opacity(0.16),
                                   foreground: call.isSpeakerOn ? Brand.green : .white) { call.toggleSpeaker() }
                    }
                    .padding(.bottom, 26)
                    CallButton(title: "إنهاء", systemImage: "phone.down.fill", background: Brand.decline, size: 72) { model.endCall() }
                        .padding(.bottom, 44)
                }
            }
            .padding(.horizontal, 24)
        }
        .environment(\.layoutDirection, .rightToLeft)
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
            return "جاري الاتصال…"
        case .connecting(let round):
            return round == 1 ? "جاري إنشاء الاتصال المباشر…" : "تعذّرت المحاولة الأولى، جاري إعادة المحاولة…"
        case .connected:
            return "الاتصال غير مستقر…"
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
                Text(title).font(.tajawal(.caption)).foregroundStyle(.white.opacity(0.75))
            }
        }
        .accessibilityLabel(title)
    }
}

/// موجة صوت زخرفية: تبدأ وتنتهي هادئة وتعلو في الوسط
struct WaveShape: Shape {
    func path(in rect: CGRect) -> Path {
        var path = Path()
        let steps = 120
        for step in 0...steps {
            let t = CGFloat(step) / CGFloat(steps)
            let envelope = sin(t * .pi)
            let y = rect.midY + sin(t * 5 * .pi) * envelope * rect.height * 0.46
            let point = CGPoint(x: rect.minX + t * rect.width, y: y)
            if step == 0 { path.move(to: point) } else { path.addLine(to: point) }
        }
        return path
    }
}
