import AVFoundation

/// نغمة الانتظار عند المتصل إلى أن يرد الطرف الآخر.
/// رنين المكالمة الواردة يشغّله النظام عبر CallKit برنّة موجة (ring.wav).
/// جلسة الصوت يديرها CallKit، فلا نغيّر إعداداتها هنا: النغمة تُسمع من سماعة الأذن مثل أي مكالمة.
@MainActor
final class Ringer {
    private var player: AVAudioPlayer?

    func startRingback() {
        guard player == nil, let url = Bundle.main.url(forResource: "ringback", withExtension: "wav") else { return }
        let player = try? AVAudioPlayer(contentsOf: url)
        player?.numberOfLoops = -1
        player?.volume = 0.5
        player?.play()
        self.player = player
    }

    func stop() {
        player?.stop()
        player = nil
    }
}
