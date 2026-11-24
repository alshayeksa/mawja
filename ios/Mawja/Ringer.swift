import AudioToolbox
import AVFoundation

/// صوت الرنين داخل التطبيق: رنّة موجة مع اهتزاز عند ورود اتصال، ونغمة انتظار عند المتصل.
/// iOS لا يتيح للتطبيقات رنّات النظام إلا عبر CallKit (مرحلة لاحقة)، فالملفان مضمّنان في التطبيق.
@MainActor
final class Ringer {
    private var player: AVAudioPlayer?
    private var vibrationTimer: Timer?

    func startIncoming() {
        play("ring", volume: 1.0)
        AudioServicesPlaySystemSound(kSystemSoundID_Vibrate)
        vibrationTimer = Timer.scheduledTimer(withTimeInterval: 3, repeats: true) { _ in
            AudioServicesPlaySystemSound(kSystemSoundID_Vibrate)
        }
    }

    func startRingback() {
        play("ringback", volume: 0.5)
    }

    func stop() {
        player?.stop()
        player = nil
        vibrationTimer?.invalidate()
        vibrationTimer = nil
    }

    private func play(_ name: String, volume: Float) {
        stop()
        guard let url = Bundle.main.url(forResource: name, withExtension: "wav") else { return }
        // ambient: يحترم مفتاح الصامت مثل رنين الجوال. عند بدء المكالمة يضبط WebRTC جلسة الصوت من جديد.
        let session = AVAudioSession.sharedInstance()
        try? session.setCategory(.ambient, mode: .default, options: [])
        try? session.setActive(true)
        let player = try? AVAudioPlayer(contentsOf: url)
        player?.numberOfLoops = -1
        player?.volume = volume
        player?.play()
        self.player = player
    }
}
