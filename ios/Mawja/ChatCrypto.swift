import CryptoKit
import Foundation

/// تشفير المحادثات بين الجوالين (الإصدار 1 من المواصفة في PROTOCOL.md، القسم 6).
/// لكل جهاز مفتاح P-256 يبقى الخاص منه في سلسلة المفاتيح. لكل رسالة مفتاح مؤقت جديد:
/// المفتاح = HKDF-SHA256(ECDH(مؤقت، مستلم) || ECDH(مرسل، مستلم))، ثم AES-256-GCM.
/// الخادم يمرّر الناتج نصًّا لا يستطيع فكّه. المرجع المطابق في tests/chat-crypto.mjs.
enum ChatCrypto {
    struct Opened {
        let content: [String: Any]
        /// مفتاح المرسل العام كما ورد في الرسالة، ليطابقه التطبيق مع المحفوظ لجهة الاتصال
        let senderPublic: String
    }

    enum Failure: Error { case malformed, unsupported }

    private static let keychainAccount = "chat.key"
    /// مجموعة Keychain يشاركها التطبيق مع امتداد الإشعارات فقط: فيها مفتاح التشفير الخاص ومعرّف صاحب الجوال
    static let groupSuffix = "ai.alshaye.mawja.chat"
    /// معرّف صاحب الجوال، يحتاجه الامتداد لفك الرسالة (يدخل في اشتقاق المفتاح)
    static let ownerAccount = "chat.owner"

    /// يحفظ معرّف صاحب الجوال حيث يقرؤه امتداد الإشعارات
    static func publishOwner(_ id: String) {
        if Keychain.read(ownerAccount) != id { Keychain.writeShared(ownerAccount, id, groupSuffix: groupSuffix) }
    }

    /// المفتاح المحفوظ إن وُجد، دون إنشاء مفتاح جديد. لامتداد الإشعارات.
    static func existingKey() -> P256.KeyAgreement.PrivateKey? {
        guard let saved = Keychain.read(keychainAccount), let raw = unb64(saved) else { return nil }
        return try? P256.KeyAgreement.PrivateKey(rawRepresentation: raw)
    }

    /// مفتاح هذا الجهاز. يُنشأ عند أول استخدام.
    private(set) static var deviceKey: P256.KeyAgreement.PrivateKey = loadOrCreateKey()

    /// المفتاح العام الذي يُنشر في الخادم (X9.63 غير مضغوط، 65 بايت، base64url)
    static var publicKey: String { b64(deviceKey.publicKey.x963Representation) }

    /// بعد «حذف بياناتي»: مفتاح جديد، فلا تُفك به رسائل الهوية السابقة
    static func resetKey() {
        Keychain.delete(keychainAccount)
        deviceKey = loadOrCreateKey()
    }

    private static func loadOrCreateKey() -> P256.KeyAgreement.PrivateKey {
        if let key = existingKey() { return key }
        let key = P256.KeyAgreement.PrivateKey()
        Keychain.writeShared(keychainAccount, b64(key.rawRepresentation), groupSuffix: groupSuffix)
        return key
    }

    // MARK: التشفير والفك

    static func seal(_ content: [String: Any], fromID: String, toID: String, messageID: String, recipientPublic: String,
                     sender: P256.KeyAgreement.PrivateKey = deviceKey) throws -> String {
        guard let recipientRaw = unb64(recipientPublic) else { throw Failure.malformed }
        let recipient = try P256.KeyAgreement.PublicKey(x963Representation: recipientRaw)
        let ephemeral = P256.KeyAgreement.PrivateKey()
        let key = messageKey(try ephemeral.sharedSecretFromKeyAgreement(with: recipient),
                             try sender.sharedSecretFromKeyAgreement(with: recipient),
                             fromID: fromID, toID: toID, messageID: messageID)
        let plain = try JSONSerialization.data(withJSONObject: content)
        let box = try AES.GCM.seal(plain, using: key)
        let envelope: [String: Any] = [
            "v": 1,
            "e": b64(ephemeral.publicKey.x963Representation),
            "k": b64(sender.publicKey.x963Representation),
            "n": b64(box.nonce.withUnsafeBytes { Data($0) }),
            "c": b64(box.ciphertext + box.tag),
        ]
        guard let text = String(data: try JSONSerialization.data(withJSONObject: envelope), encoding: .utf8) else { throw Failure.malformed }
        return text
    }

    static func open(_ payload: String, fromID: String, toID: String, messageID: String,
                     recipient: P256.KeyAgreement.PrivateKey = deviceKey) throws -> Opened {
        guard let envelope = try JSONSerialization.jsonObject(with: Data(payload.utf8)) as? [String: Any] else { throw Failure.malformed }
        guard envelope["v"] as? Int == 1 else { throw Failure.unsupported }
        guard let senderPublic = envelope["k"] as? String, let senderRaw = unb64(senderPublic),
              let ephemeralRaw = (envelope["e"] as? String).flatMap(unb64),
              let nonce = (envelope["n"] as? String).flatMap(unb64),
              let sealed = (envelope["c"] as? String).flatMap(unb64), sealed.count > 16 else { throw Failure.malformed }
        let key = messageKey(try recipient.sharedSecretFromKeyAgreement(with: P256.KeyAgreement.PublicKey(x963Representation: ephemeralRaw)),
                             try recipient.sharedSecretFromKeyAgreement(with: P256.KeyAgreement.PublicKey(x963Representation: senderRaw)),
                             fromID: fromID, toID: toID, messageID: messageID)
        let box = try AES.GCM.SealedBox(nonce: AES.GCM.Nonce(data: nonce), ciphertext: sealed.dropLast(16), tag: sealed.suffix(16))
        let plain = try AES.GCM.open(box, using: key)
        guard let content = try JSONSerialization.jsonObject(with: plain) as? [String: Any] else { throw Failure.malformed }
        return Opened(content: content, senderPublic: senderPublic)
    }

    /// المعرّفات ورقم الرسالة تدخل في اشتقاق المفتاح، فلا تُفك رسالة نُقلت إلى محادثة أخرى أو أُعيد استخدامها برقم آخر
    private static func messageKey(_ first: SharedSecret, _ second: SharedSecret, fromID: String, toID: String, messageID: String) -> SymmetricKey {
        var material = Data()
        first.withUnsafeBytes { material.append(contentsOf: $0) }
        second.withUnsafeBytes { material.append(contentsOf: $0) }
        return HKDF<SHA256>.deriveKey(inputKeyMaterial: SymmetricKey(data: material),
                                      salt: Data("mawja-chat-v1".utf8),
                                      info: Data("\(fromID)|\(toID)|\(messageID)".utf8),
                                      outputByteCount: 32)
    }

    // MARK: فحص ذاتي

    /// يفك متجهًا ثابتًا أنتجه المرجع (tests/chat-crypto.mjs) ثم يجرّب دورة كاملة.
    /// إن فشل فتشفير هذا الجهاز لا يطابق المواصفة، والمحادثات تُعطَّل بدل إرسال ما لا يُفك.
    static func selfTest() -> Bool {
        do {
            guard let raw = unb64("A5XcZxa-Ww99TZpmHu5wBkuLfjgWG6HFsrZz4Cpg-KA") else { return false }
            let recipient = try P256.KeyAgreement.PrivateKey(rawRepresentation: raw)
            let payload = #"{"v":1,"e":"BDwtwqzWepRJBbbc1vG_UwCblSmc8H9SYoohdn83zwl5jKBRQ7i9pE1LHPg_xZ_JtWVYlKU_abgOYoGQ4KG7na8","k":"BGYUMEQvMk846Lm-jKU1EACOZQaL9HcGMsiyWQep5BBmmzX2m-E0YsD2-9ZAlaTwdigIaZKLwoWyH6bWYKa5he8","n":"AQIDBAUGBwgJCgsM","c":"dwQqEMI5brTe1-FxM1ewBojORl27kLGTmVhbKGU0YrxMZYg_KvD4eP3B9--l37-q1WlmgsJEhaQckRanTc61PEU0OiYoqw"}"#
            let opened = try open(payload, fromID: "AAAAAAAAAAAAAAAAAAAAAA", toID: "BBBBBBBBBBBBBBBBBBBBBB",
                                  messageID: "CCCCCCCCCCCCCCCCCCCCCC", recipient: recipient)
            guard opened.content["b"] as? String == "مرحبا Mawja",
                  opened.senderPublic == "BGYUMEQvMk846Lm-jKU1EACOZQaL9HcGMsiyWQep5BBmmzX2m-E0YsD2-9ZAlaTwdigIaZKLwoWyH6bWYKa5he8" else { return false }
            // دورة كاملة بمفتاحين جديدين
            let mine = P256.KeyAgreement.PrivateKey(), theirs = P256.KeyAgreement.PrivateKey()
            let sealed = try seal(["t": "text", "b": "فحص"], fromID: "a", toID: "b", messageID: "m",
                                  recipientPublic: b64(theirs.publicKey.x963Representation), sender: mine)
            return try open(sealed, fromID: "a", toID: "b", messageID: "m", recipient: theirs).content["b"] as? String == "فحص"
        } catch {
            return false
        }
    }

    // MARK: base64url

    static func b64(_ data: Data) -> String {
        data.base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }

    static func unb64(_ text: String) -> Data? {
        var padded = text.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        while padded.count % 4 != 0 { padded.append("=") }
        return Data(base64Encoded: padded)
    }
}
