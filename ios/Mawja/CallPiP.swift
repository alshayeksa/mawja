import AVKit
import Combine
import SwiftUI
import WebRTC

/// نافذة الفيديو العائمة (صورة داخل صورة): تظهر وحدها حين يخرج المستخدم من موجة أثناء مكالمة فيها فيديو،
/// فيبقى الفيديو ظاهرًا وتستمر كاميرته فوق أي تطبيق آخر. iOS لا يسمح بالكاميرا خارج التطبيق إلا مع هذه النافذة.
/// من iOS 18 فقط: قبله لا يسمح النظام بالكاميرا ولا بعرض Metal فيها، فتتوقف الكاميرا مؤقتًا وتعود مع العودة للتطبيق.
struct CallPiPAnchor: UIViewRepresentable {
    let call: CallSession

    func makeCoordinator() -> CallPiP { CallPiP() }

    func makeUIView(context: Context) -> UIView {
        let view = UIView()
        view.isUserInteractionEnabled = false
        context.coordinator.attach(call, to: view)
        return view
    }

    func updateUIView(_ view: UIView, context: Context) {
        context.coordinator.attach(call, to: view)
    }

    static func dismantleUIView(_ view: UIView, coordinator: CallPiP) {
        coordinator.detach()
    }
}

@MainActor
final class CallPiP: NSObject, AVPictureInPictureControllerDelegate {
    private weak var call: CallSession?
    private weak var source: UIView?
    private var changes: AnyCancellable?
    private var controller: AVPictureInPictureController?
    private var renderer: RTCMTLVideoView?
    private var track: RTCVideoTrack?

    func attach(_ call: CallSession, to view: UIView) {
        guard self.call !== call || source !== view else { return }
        detach()
        self.call = call
        source = view
        guard #available(iOS 18.0, *), AVPictureInPictureController.isPictureInPictureSupported() else { return }
        // نتابع المكالمة مباشرة لا عبر SwiftUI، لأن واجهته قد لا تتحدث والتطبيق في الخلفية
        changes = call.objectWillChange.receive(on: DispatchQueue.main).sink { [weak self] _ in
            MainActor.assumeIsolated { self?.refresh() }
        }
        refresh()
    }

    func detach() {
        changes = nil
        close()
        call = nil
        source = nil
    }

    /// فيديو الطرف الآخر إن كان ظاهرًا، وإلا صورتك. وبلا فيديو لا نافذة.
    private func refresh() {
        guard let call, let source else { return close() }
        var ended = false
        if case .ended = call.phase { ended = true }
        let remote = call.isRemoteVideoOn ? call.remoteVideoTrack : nil
        guard !ended, let wanted = remote ?? (call.isCameraOn ? call.localVideoTrack : nil) else { return close() }
        if controller == nil { open(from: source) }
        guard let renderer else { return }
        if track !== wanted {
            track?.remove(renderer)
            wanted.add(renderer)
            track = wanted
        }
        renderer.transform = remote == nil && call.isFrontCamera ? CGAffineTransform(scaleX: -1, y: 1) : .identity
    }

    private func open(from source: UIView) {
        let content = AVPictureInPictureVideoCallViewController()
        content.preferredContentSize = CGSize(width: 720, height: 1280)
        content.view.backgroundColor = .black
        let view = RTCMTLVideoView(frame: content.view.bounds)
        view.videoContentMode = .scaleAspectFill
        view.clipsToBounds = true
        // قيود لا autoresizing: العكس كالمرآة (transform) يُفسد حساب الإطار التلقائي
        view.translatesAutoresizingMaskIntoConstraints = false
        content.view.addSubview(view)
        NSLayoutConstraint.activate([
            view.leadingAnchor.constraint(equalTo: content.view.leadingAnchor),
            view.trailingAnchor.constraint(equalTo: content.view.trailingAnchor),
            view.topAnchor.constraint(equalTo: content.view.topAnchor),
            view.bottomAnchor.constraint(equalTo: content.view.bottomAnchor),
        ])
        let pip = AVPictureInPictureController(contentSource: .init(activeVideoCallSourceView: source, contentViewController: content))
        pip.canStartPictureInPictureAutomaticallyFromInline = true
        pip.delegate = self
        renderer = view
        controller = pip
    }

    private func close() {
        if let renderer { track?.remove(renderer) }
        track = nil
        renderer = nil
        guard let controller else { return }
        self.controller = nil
        controller.stopPictureInPicture()
        controller.contentSource = nil // كي لا تفتح النافذة بعد انتهاء الفيديو أو المكالمة
    }

    nonisolated func pictureInPictureController(_ controller: AVPictureInPictureController,
                                                restoreUserInterfaceForPictureInPictureStopWithCompletionHandler done: @escaping (Bool) -> Void) {
        done(true) // شاشة المكالمة ما زالت معروضة في التطبيق
    }
}
