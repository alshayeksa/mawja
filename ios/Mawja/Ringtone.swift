import AVFoundation
import SwiftUI

/// نغمات الرنين المتاحة. الملفات في مجلد Sounds، وكلها أصلية مولّدة لموجة.
/// النظام (CallKit) هو من يشغّل النغمة عند ورود مكالمة، ويحترم الوضع الصامت.
enum Ringtone: String, CaseIterable, Identifiable {
    case mawja, nada, classic, nabd, watar, mawj, iqaa

    static let storageKey = "ringtone"
    static var saved: Ringtone {
        UserDefaults.standard.string(forKey: storageKey).flatMap(Ringtone.init(rawValue:)) ?? .mawja
    }

    var id: String { rawValue }

    var file: String { self == .mawja ? "ring.wav" : "ring-\(rawValue).wav" }

    var name: String {
        switch self {
        case .mawja: return tr("موجة", "Mawja")
        case .nada: return tr("ندى", "Dew")
        case .classic: return tr("كلاسيك", "Classic")
        case .nabd: return tr("نبض", "Pulse")
        case .watar: return tr("وتر", "Strings")
        case .mawj: return tr("موج", "Tide")
        case .iqaa: return tr("إيقاع", "Rhythm")
        }
    }

    var detail: String {
        switch self {
        case .mawja: return tr("النغمة الأصلية", "The original tone")
        case .nada: return tr("أجراس ناعمة هادئة", "Soft, calm bells")
        case .classic: return tr("رنين الهاتف القديم", "Old telephone ring")
        case .nabd: return tr("نبضات رقمية حديثة", "Modern digital pulses")
        case .watar: return tr("وتر منقور على مقام الحجاز", "Plucked string in Hijaz")
        case .mawj: return tr("نغمتان دافئتان كالموجة", "Two warm, swelling notes")
        case .iqaa: return tr("دُم وتَك مع جرس", "Drum beat with a bell")
        }
    }
}

/// نافذة اختيار نغمة الرنين: ضغطة على النغمة تختارها وتُسمعها
struct RingtoneView: View {
    @EnvironmentObject private var model: AppModel
    @State private var player: AVAudioPlayer?

    var body: some View {
        SheetScaffold(title: tr("نغمة الرنين", "Ringtone")) {
            VStack(spacing: 10) {
                ForEach(Ringtone.allCases) { tone in
                    Button {
                        model.ringtone = tone
                        preview(tone)
                    } label: {
                        HStack(spacing: 12) {
                            Image(systemName: "play.fill")
                                .font(.system(size: 13))
                                .foregroundStyle(Brand.glow)
                                .frame(width: 36, height: 36)
                                .glass(Circle())
                            VStack(alignment: .leading, spacing: 1) {
                                Text(tone.name).font(.tajawal(.headline, weight: .medium)).foregroundStyle(Brand.text)
                                Text(tone.detail).font(.tajawal(.caption)).foregroundStyle(Brand.secondaryText)
                            }
                            Spacer(minLength: 8)
                            if model.ringtone == tone {
                                Image(systemName: "checkmark.circle.fill").font(.system(size: 22)).foregroundStyle(Brand.glow)
                            }
                        }
                        .padding(.horizontal, 14)
                        .padding(.vertical, 11)
                        .glass(RoundedRectangle(cornerRadius: 22, style: .continuous))
                    }
                    .accessibilityLabel(tone.name)
                    .accessibilityAddTraits(model.ringtone == tone ? .isSelected : [])
                }
                Text(tr("في الوضع الصامت لا ترنّ المكالمات، مثل مكالمات الجوال العادية.",
                        "In silent mode calls do not ring, just like regular phone calls."))
                    .font(.tajawal(.footnote))
                    .foregroundStyle(Brand.secondaryText)
                    .multilineTextAlignment(.center)
                    .padding(.top, 8)
            }
        }
        .onDisappear { stop() }
    }

    /// التجربة تُسمع حتى في الوضع الصامت، لأن المستخدم طلبها بنفسه
    private func preview(_ tone: Ringtone) {
        player?.stop()
        guard let url = Bundle.main.url(forResource: tone.file, withExtension: nil) else { return }
        try? AVAudioSession.sharedInstance().setCategory(.playback, options: [.duckOthers])
        try? AVAudioSession.sharedInstance().setActive(true)
        player = try? AVAudioPlayer(contentsOf: url)
        player?.numberOfLoops = 1
        player?.play()
    }

    private func stop() {
        player?.stop()
        player = nil
        try? AVAudioSession.sharedInstance().setActive(false, options: [.notifyOthersOnDeactivation])
    }
}
