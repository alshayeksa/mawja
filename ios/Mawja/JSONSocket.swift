import Foundation

/// WebSocket بسيط لرسائل JSON مع نبضة ping كل 25 ثانية. كل الاستدعاءات (callbacks) على الخيط الرئيسي.
/// URLSession لا يرسل ترويسة Origin، والخادم يقبل التطبيق الأصلي بدونها.
final class JSONSocket: NSObject, URLSessionWebSocketDelegate {
    var onOpen: (() -> Void)?
    var onMessage: (([String: Any]) -> Void)?
    var onClose: (() -> Void)?

    private var session: URLSession?
    private var task: URLSessionWebSocketTask?
    private var pingTimer: Timer?
    private var finished = false
    private(set) var isOpen = false

    func connect(to url: URL) {
        let session = URLSession(configuration: .default, delegate: self, delegateQueue: .main)
        self.session = session
        let task = session.webSocketTask(with: url)
        self.task = task
        task.resume()
        receive()
    }

    func send(_ message: [String: Any]) {
        guard isOpen, let data = try? JSONSerialization.data(withJSONObject: message),
              let text = String(data: data, encoding: .utf8) else { return }
        task?.send(.string(text)) { _ in }
    }

    /// يغلق بدون استدعاء onClose (إغلاق مقصود من طرفنا)
    func close() {
        finished = true
        cleanup()
    }

    private func receive() {
        task?.receive { [weak self] result in
            DispatchQueue.main.async {
                guard let self, !self.finished else { return }
                switch result {
                case .success(let message):
                    if case .string(let text) = message, text != "pong",
                       let data = text.data(using: .utf8),
                       let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
                        self.onMessage?(object)
                    }
                    self.receive()
                case .failure:
                    self.closedByRemote()
                }
            }
        }
    }

    /// الإغلاق قد يُبلَّغ قبل تسليم آخر رسالة سبقته (مثل rejected التي يتبعها إغلاق فوري)، فنمهلها لحظة لتصل أولًا.
    /// الأصل أن receive يفشل بعد آخر رسالة فينهي الأمر قبل هذه المهلة.
    private func closedAfterPending() {
        isOpen = false
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { [weak self] in self?.closedByRemote() }
    }

    private func closedByRemote() {
        guard !finished else { return }
        finished = true
        cleanup()
        onClose?()
    }

    private func cleanup() {
        isOpen = false
        pingTimer?.invalidate()
        pingTimer = nil
        task?.cancel(with: .normalClosure, reason: nil)
        task = nil
        session?.invalidateAndCancel() // الجلسة تمسك المفوَّض بقوة، فيجب إبطالها
        session = nil
    }

    // MARK: URLSessionWebSocketDelegate

    func urlSession(_ session: URLSession, webSocketTask: URLSessionWebSocketTask, didOpenWithProtocol protocol: String?) {
        guard !finished else { return }
        isOpen = true
        pingTimer = Timer.scheduledTimer(withTimeInterval: Config.pingInterval, repeats: true) { [weak self] _ in
            self?.task?.send(.string("ping")) { _ in }
        }
        onOpen?()
    }

    func urlSession(_ session: URLSession, webSocketTask: URLSessionWebSocketTask, didCloseWith closeCode: URLSessionWebSocketTask.CloseCode, reason: Data?) {
        closedAfterPending()
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        closedAfterPending()
    }
}
