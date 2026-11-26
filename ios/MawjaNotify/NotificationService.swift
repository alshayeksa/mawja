import UserNotifications

/// امتداد إشعارات موجة: يستلم إشعار رسالة المحادثة قبل عرضه، ويفك تشفيرها داخل الجوال ليظهر اسم المرسل والنص.
/// الإشعار يحمل الرسالة مشفّرة كما أرسلها جوال الطرف الآخر، فلا Apple ولا خادمنا يرى نصها.
/// المفتاح الخاص ومعرّف صاحب الجوال في مجموعة Keychain يشاركها التطبيق مع هذا الامتداد فقط.
/// الأسماء واللغة وخيار إظهار النص من WidgetShare. الامتداد لا يتصل بالشبكة ولا يكتب شيئًا.
final class NotificationService: UNNotificationServiceExtension {
    private var handler: ((UNNotificationContent) -> Void)?
    private var content: UNMutableNotificationContent?

    override func didReceive(_ request: UNNotificationRequest, withContentHandler contentHandler: @escaping (UNNotificationContent) -> Void) {
        handler = contentHandler
        guard let content = request.content.mutableCopy() as? UNMutableNotificationContent else {
            contentHandler(request.content)
            return
        }
        self.content = content

        let info = request.content.userInfo
        let shared = WidgetShare.read()
        let arabic: Bool
        if let lang = shared?.lang {
            arabic = lang == "ar"
        } else {
            arabic = (Locale.preferredLanguages.first ?? "en").lowercased().hasPrefix("ar")
        }
        let from = info["from"] as? String
        let name = shared?.contacts.first { $0.id == from }?.name

        // النص العام أولًا، ثم نص الرسالة إن أمكن فكّها وسمح المستخدم بإظهاره
        content.title = name ?? (arabic ? "موجة" : "Mawja")
        content.body = arabic ? "رسالة جديدة" : "New message"
        if let from { content.threadIdentifier = from }

        if shared?.preview != false,
           let from, let id = info["id"] as? String, let payload = info["payload"] as? String,
           let me = Keychain.read(ChatCrypto.ownerAccount), let key = ChatCrypto.existingKey(),
           let opened = try? ChatCrypto.open(payload, fromID: from, toID: me, messageID: id, recipient: key) {
            if let text = opened.content["b"] as? String, !text.isEmpty {
                content.body = text
            } else if opened.content["t"] as? String == "react", let emoji = opened.content["e"] as? String, !emoji.isEmpty {
                content.body = arabic ? "تفاعل بـ \(emoji) على رسالتك" : "Reacted \(emoji) to your message"
            }
        }
        contentHandler(content)
    }

    /// النظام يمهل الامتداد ثوانيَ. إن انتهت نعرض ما وصلنا إليه.
    override func serviceExtensionTimeWillExpire() {
        if let handler, let content { handler(content) }
    }
}
