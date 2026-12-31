import SwiftUI
import UIKit

/// طرف محادثة مفتوحة
struct ChatPeer: Identifiable, Equatable {
    let id: String
    let name: String
}

/// شاشة المحادثة: الاسم و«يكتب الآن…» في الأعلى، الرسائل، وحقل الكتابة.
/// رسائلي على اليمين بالأخضر المضيء، ورسائل الطرف الآخر على اليسار بالزجاج.
struct ChatView: View {
    let peer: ChatPeer
    /// الاتصال يبدأ بعد إغلاق المحادثة، لأن شاشة المكالمة تُعرض من الشاشة الرئيسية
    let onCall: () -> Void

    @EnvironmentObject private var model: AppModel
    @ObservedObject var chat: ChatCenter
    @Environment(\.dismiss) private var dismiss
    @State private var draft = ""
    @State private var replyingTo: ChatMessage?
    @State private var reactingTo: ChatMessage?
    @State private var reporting = false
    @State private var reported = false
    @State private var reportFailed = false
    @State private var blocking = false
    @State private var showTerms = !ChatTerms.accepted
    @FocusState private var focused: Bool

    private var messages: [ChatMessage] { chat.messages(with: peer.id) }
    private var isTyping: Bool { chat.typing.contains(peer.id) }
    private var isAvailable: Bool { (model.availableFriends[peer.id] ?? .distantPast) > Date() }

    var body: some View {
        ZStack {
            AppBackground()
            VStack(spacing: 0) {
                header
                Divider().overlay(Brand.text.opacity(0.08))
                ScrollViewReader { proxy in
                    ScrollView {
                        LazyVStack(spacing: 8) {
                            notice
                            ForEach(messages) { message in
                                bubble(message).id(message.id)
                            }
                            if isTyping { typingBubble.id("typing") }
                            Color.clear.frame(height: 1).id("bottom")
                        }
                        .padding(.horizontal, 12)
                        .padding(.top, 12)
                    }
                    .scrollDismissesKeyboard(.interactively)
                    .onAppear { proxy.scrollTo("bottom", anchor: .bottom) }
                    .onChange(of: messages.count) { _ in withAnimation { proxy.scrollTo("bottom", anchor: .bottom) } }
                    .onChange(of: isTyping) { _ in withAnimation { proxy.scrollTo("bottom", anchor: .bottom) } }
                }
                inputBar
            }
        }
        .environment(\.layoutDirection, Lang.current.direction)
        .onAppear {
            chat.openPeer = peer.id
            if ChatTerms.accepted { model.prepareNotifications(prompt: true) } // يسأل النظام مرة واحدة، عند أول محادثة
        }
        .onDisappear {
            chat.typingChanged("", to: peer.id)
            if chat.openPeer == peer.id { chat.openPeer = nil }
        }
        // الموافقة على الشروط قبل أول محادثة. بلا موافقة تُغلق المحادثة.
        .sheet(isPresented: $showTerms, onDismiss: {
            if ChatTerms.accepted { model.prepareNotifications(prompt: true) } else { dismiss() }
        }) { ChatTermsView() }
        .sheet(item: $reactingTo) { message in
            EmojiPickerView(selected: message.reactionMine) { emoji in
                reactingTo = nil
                chat.react(emoji, to: message.id, with: peer.id)
            }
        }
        // الإبلاغ: السبب، ثم يُرسل البلاغ ومعه آخر ثلاث رسائل وصلت من هذا الشخص
        .confirmationDialog(tr("الإبلاغ عن \(peer.name)", "Report \(peer.name)"), isPresented: $reporting, titleVisibility: .visible) {
            Button(tr("إزعاج", "Spam")) { sendReport("spam") }
            Button(tr("محتوى مسيء", "Abusive content")) { sendReport("abuse") }
            Button(tr("احتيال", "Fraud")) { sendReport("fraud") }
            Button(tr("سبب آخر", "Something else")) { sendReport("other") }
            Button(tr("إلغاء", "Cancel"), role: .cancel) {}
        } message: {
            Text(tr("رسائلك مشفّرة ولا نستطيع قراءتها. مع البلاغ تُرسل إلينا آخر ثلاث رسائل وصلتك من هذا الشخص، لنراجعها ونوقف الحساب إن لزم.",
                    "Your messages are encrypted and we cannot read them. The report sends us the last three messages you received from this person, so we can review them and suspend the account if needed."))
        }
        .alert(tr("وصل بلاغك", "Report received"), isPresented: $reported) {
            Button(tr("حظر \(peer.name)", "Block \(peer.name)"), role: .destructive) { block() }
            Button(tr("ليس الآن", "Not now"), role: .cancel) {}
        } message: {
            Text(tr("سنراجعه خلال 24 ساعة. يمكنك حظر هذا الشخص الآن فلا تصلك رسائله ولا مكالماته.",
                    "We will review it within 24 hours. You can block this person now so their messages and calls no longer reach you."))
        }
        .alert(tr("تعذّر إرسال البلاغ", "The report could not be sent"), isPresented: $reportFailed) {
            Button(tr("حسنًا", "OK"), role: .cancel) {}
        } message: {
            Text(tr("يتطلب الإبلاغ اتصالًا بالخدمة. تحقق من اتصالك بالإنترنت ثم حاول مرة أخرى.",
                    "Reporting requires a connection to the service. Check your internet connection and try again."))
        }
        .alert(tr("حظر هذا الشخص؟", "Block this person?"), isPresented: $blocking) {
            Button(tr("حظر", "Block"), role: .destructive) { block() }
            Button(tr("إلغاء", "Cancel"), role: .cancel) {}
        } message: {
            Text(tr("لن تصلك رسائل «\(peer.name)» ولا مكالماته، ولن يُبلَّغ بأنك حظرته. يمكنك إلغاء الحظر من «الإعدادات» ← «المحظورون».",
                    "You will no longer receive messages or calls from “\(peer.name)”, and they will not be told. You can unblock them from Settings > Blocked."))
        }
    }

    private func sendReport(_ reason: String) {
        if chat.report(peer.id, reason: reason, includeMessages: true) {
            reported = true
        } else {
            reportFailed = true
        }
    }

    private func block() {
        model.block(id: peer.id, name: peer.name)
        dismiss()
    }

    // MARK: الأعلى

    private var header: some View {
        HStack(spacing: 10) {
            Button { dismiss() } label: {
                Image(systemName: "chevron.backward").font(.system(size: 18, weight: .semibold)).foregroundStyle(Brand.glow)
                    .frame(width: 34, height: 40)
            }
            .accessibilityLabel(tr("رجوع", "Back"))
            AvatarView(name: peer.name, id: peer.id, size: 40)
                .overlay { if isAvailable { Circle().strokeBorder(Brand.glow, lineWidth: 2).padding(-4) } }
                .padding(.horizontal, 4)
            VStack(alignment: .leading, spacing: 0) {
                Text(peer.name).font(.tajawal(.headline, weight: .bold)).foregroundStyle(Brand.text).lineLimit(1)
                if isTyping {
                    Text(tr("يكتب الآن…", "typing…")).font(.tajawal(.caption)).foregroundStyle(Brand.glow)
                } else if isAvailable {
                    Text(tr("متاح للحديث", "Available to talk")).font(.tajawal(.caption)).foregroundStyle(Brand.glow)
                }
            }
            Spacer(minLength: 8)
            // الإبلاغ والحظر
            Menu {
                Button { reporting = true } label: { Label(tr("إبلاغ", "Report"), systemImage: "exclamationmark.bubble") }
                Button(role: .destructive) { blocking = true } label: { Label(tr("حظر", "Block"), systemImage: "hand.raised") }
            } label: {
                Image(systemName: "ellipsis").font(.system(size: 18, weight: .semibold)).foregroundStyle(Brand.glow)
                    .frame(width: 36, height: 40)
            }
            .accessibilityLabel(tr("خيارات", "Options"))
            Button(action: onCall) {
                Image(systemName: "phone.fill")
                    .font(.system(size: 17))
                    .foregroundStyle(Brand.ink)
                    .frame(width: 40, height: 40)
                    .background(LinearGradient(colors: [Brand.glow, Brand.mint], startPoint: .top, endPoint: .bottom), in: Circle())
                    .shadow(color: Brand.glow.opacity(0.4), radius: 7)
            }
            .accessibilityLabel(tr("اتصال بـ \(peer.name)", "Call \(peer.name)"))
        }
        .padding(.horizontal, 10)
        .padding(.top, 14)
        .padding(.bottom, 10)
    }

    @ViewBuilder
    private var notice: some View {
        if !chat.available {
            pill(tr("تعذّر تهيئة التشفير على هذا الجوال، فالمحادثات متوقفة.", "Encryption could not be set up on this phone, so chats are off."), systemImage: "exclamationmark.triangle.fill")
        } else if !chat.canMessage(peer.id) {
            pill(tr("\(peer.name) يحتاج تحديث موجة ليستقبل الرسائل. رسائلك تنتظر في جوالك حتى يحدّث.",
                    "\(peer.name) needs to update Mawja to receive messages. Yours wait on this phone until then."), systemImage: "clock")
        } else {
            pill(tr("الرسائل مشفّرة بين الجوالين، ولا يقرؤها الخادم", "Messages are encrypted between the two phones. The server cannot read them"), systemImage: "lock.fill")
        }
    }

    private func pill(_ text: String, systemImage: String) -> some View {
        HStack(spacing: 5) {
            Image(systemName: systemImage).font(.system(size: 10))
            Text(text).font(.tajawal(.caption2)).multilineTextAlignment(.center)
        }
        .foregroundStyle(Brand.secondaryText)
        .padding(.horizontal, 12)
        .padding(.vertical, 6)
        .glass(RoundedRectangle(cornerRadius: 14, style: .continuous))
        .padding(.bottom, 4)
    }

    // MARK: الرسائل

    /// رسائلي على اليمين دائمًا، في اللغتين
    private func edge(mine: Bool) -> Alignment {
        let right: Alignment = Lang.current == .ar ? .leading : .trailing
        let left: Alignment = Lang.current == .ar ? .trailing : .leading
        return mine ? right : left
    }

    /// نص مختصر لرسالة، للاقتباس في الرد
    private func snippet(_ message: ChatMessage) -> String {
        if message.deleted == true { return tr("رسالة محذوفة", "Deleted message") }
        if message.unreadable == true { return tr("رسالة تعذّر فكّها", "Undecryptable message") }
        return message.text
    }

    @ViewBuilder
    private func bubble(_ message: ChatMessage) -> some View {
        if message.note != nil {
            // تنبيه من التطبيق في وسط المحادثة
            pill(tr("تغيّر مفتاح تشفير \(peer.name). يحدث هذا عند تبديل الجوال أو إعادة تثبيت موجة.",
                    "\(peer.name)'s encryption key changed. This happens after switching phones or reinstalling Mawja."), systemImage: "key.fill")
                .frame(maxWidth: .infinity)
        } else {
            messageBubble(message)
        }
    }

    private func messageBubble(_ message: ChatMessage) -> some View {
        let mine = message.mine
        let shape = RoundedRectangle(cornerRadius: 18, style: .continuous)
        let gone = message.deleted == true || message.unreadable == true
        let quoted = message.replyTo.flatMap { id in messages.first { $0.id == id } }
        // الوقت وعلامات الصح في طرف الفقاعة. الفقاعة بعرض محتواها، لا بعرض الشاشة.
        return VStack(alignment: .trailing, spacing: 3) {
            VStack(alignment: .trailing, spacing: 2) {
                if let quoted {
                    // الرسالة المردود عليها: اسم صاحبها وسطر منها
                    VStack(alignment: .leading, spacing: 0) {
                        Text(quoted.mine ? tr("أنت", "You") : peer.name)
                            .font(.tajawal(.caption2, weight: .bold))
                            .foregroundStyle(mine ? Brand.ink : Brand.glow)
                        Text(snippet(quoted))
                            .font(.tajawal(.caption))
                            .foregroundStyle(mine ? Brand.ink.opacity(0.75) : Brand.secondaryText)
                            .lineLimit(2)
                    }
                    .padding(.horizontal, 8)
                    .padding(.vertical, 5)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background((mine ? Brand.ink.opacity(0.12) : Brand.text.opacity(0.07)), in: RoundedRectangle(cornerRadius: 9, style: .continuous))
                }
                if message.deleted == true {
                    Text(tr("حُذفت هذه الرسالة", "This message was deleted"))
                        .font(.tajawal(.subheadline)).italic().foregroundStyle(mine ? Brand.ink.opacity(0.6) : Brand.secondaryText)
                } else if message.unreadable == true {
                    Text(tr("رسالة تعذّر فكّ تشفيرها", "This message could not be decrypted"))
                        .font(.tajawal(.subheadline)).italic().foregroundStyle(Brand.secondaryText)
                } else {
                    Text(ChatLinks.styled(message.text)) // الروابط تُفتح بالضغط، ولونها من tint
                        .tint(mine ? Brand.ink : Brand.glow)
                        .font(.tajawal(.body))
                        .foregroundStyle(mine ? Brand.ink : Brand.text)
                }
                HStack(spacing: 4) {
                    Text(message.date, style: .time)
                        .font(.tajawal(.caption2))
                        .foregroundStyle(mine ? Brand.ink.opacity(0.6) : Brand.secondaryText)
                    if mine { ticks(message.state) }
                }
                .environment(\.layoutDirection, .leftToRight)
            }
            .padding(.horizontal, 12)
            .padding(.top, 8)
            .padding(.bottom, 6)
            .fixedSize(horizontal: false, vertical: true)
            .background {
                if mine {
                    shape.fill(LinearGradient(colors: [Brand.glow, Brand.mint], startPoint: .top, endPoint: .bottom))
                } else {
                    shape.fill(Brand.text.opacity(0.055))
                }
            }
            .overlay { if !mine { shape.strokeBorder(Brand.glow.opacity(0.22), lineWidth: 1) } }
            .contentShape(.contextMenuPreview, shape)
            // الضغط المطوّل: رد، تفاعل، نسخ، حذف
            .contextMenu {
                if !gone {
                    Button { replyingTo = message; focused = true } label: { Label(tr("رد", "Reply"), systemImage: "arrowshape.turn.up.left") }
                    Menu {
                        ForEach(ChatCenter.reactions, id: \.self) { emoji in
                            Button(emoji) { chat.react(emoji, to: message.id, with: peer.id) }
                        }
                        Button { reactingTo = message } label: { Label(tr("المزيد", "More"), systemImage: "plus.circle") }
                        if message.reactionMine != nil {
                            Button(role: .destructive) { chat.react(nil, to: message.id, with: peer.id) } label: {
                                Label(tr("إزالة تفاعلي", "Remove my reaction"), systemImage: "xmark")
                            }
                        }
                    } label: { Label(tr("تفاعل", "React"), systemImage: "face.smiling") }
                    Button { UIPasteboard.general.string = message.text } label: { Label(tr("نسخ", "Copy"), systemImage: "doc.on.doc") }
                }
                if mine, message.deleted != true {
                    Button(role: .destructive) { chat.deleteForBoth(message.id, with: peer.id) } label: {
                        Label(tr("حذف عند الجميع", "Delete for everyone"), systemImage: "trash")
                    }
                }
                Button(role: .destructive) { chat.deleteLocally(message.id, with: peer.id) } label: {
                    Label(tr("حذف عندي", "Delete for me"), systemImage: "trash.slash")
                }
            }
            // التفاعلان تحت الفقاعة
            if message.reactionMine != nil || message.reactionTheirs != nil {
                HStack(spacing: 3) {
                    if let emoji = message.reactionTheirs { Text(emoji) }
                    if let emoji = message.reactionMine, emoji != message.reactionTheirs { Text(emoji) }
                }
                .font(.system(size: 14))
                .padding(.horizontal, 7)
                .padding(.vertical, 2)
                .glass(Capsule())
            }
        }
        .frame(maxWidth: 290, alignment: edge(mine: mine))
        .frame(maxWidth: .infinity, alignment: edge(mine: mine))
        .accessibilityElement(children: .combine)
    }

    /// ساعة = لم تُرسل بعد، صح = أُرسلت، صحّان = وصلت، صحّان داكنان = قُرئت
    @ViewBuilder
    private func ticks(_ state: ChatMessage.State) -> some View {
        switch state {
        case .pending:
            Image(systemName: "clock").font(.system(size: 10)).foregroundStyle(Brand.ink.opacity(0.55))
                .accessibilityLabel(tr("بانتظار الإرسال", "Waiting to send"))
        case .failed:
            Image(systemName: "exclamationmark.circle.fill").font(.system(size: 11)).foregroundStyle(Brand.decline)
                .accessibilityLabel(tr("لم تُرسل", "Not sent"))
        case .sent:
            Image(systemName: "checkmark").font(.system(size: 10, weight: .bold)).foregroundStyle(Brand.ink.opacity(0.5))
                .accessibilityLabel(tr("أُرسلت", "Sent"))
        case .delivered, .read:
            HStack(spacing: -5) {
                Image(systemName: "checkmark")
                Image(systemName: "checkmark")
            }
            .font(.system(size: 10, weight: .bold))
            .foregroundStyle(state == .read ? Brand.ink : Brand.ink.opacity(0.5))
            .accessibilityLabel(state == .read ? tr("قُرئت", "Read") : tr("وصلت", "Delivered"))
        }
    }

    private var typingBubble: some View {
        TimelineView(.periodic(from: Date(), by: 0.4)) { context in
            let step = Int(context.date.timeIntervalSinceReferenceDate / 0.4) % 3
            HStack(spacing: 5) {
                ForEach(0..<3, id: \.self) { index in
                    Circle().fill(Brand.glow).frame(width: 7, height: 7).opacity(index == step ? 1 : 0.35)
                }
            }
            .padding(.horizontal, 15)
            .padding(.vertical, 13)
            .glass(RoundedRectangle(cornerRadius: 18, style: .continuous))
            .frame(maxWidth: .infinity, alignment: edge(mine: false))
        }
        .accessibilityLabel(tr("يكتب الآن", "Typing"))
    }

    // MARK: الكتابة

    private var inputBar: some View {
        VStack(spacing: 6) {
            if let replyingTo {
                // الرسالة التي أرد عليها، مع زر إلغاء الرد
                HStack(spacing: 8) {
                    Rectangle().fill(Brand.glow).frame(width: 3).clipShape(Capsule())
                    VStack(alignment: .leading, spacing: 0) {
                        Text(replyingTo.mine ? tr("أنت", "You") : peer.name).font(.tajawal(.caption2, weight: .bold)).foregroundStyle(Brand.glow)
                        Text(snippet(replyingTo)).font(.tajawal(.caption)).foregroundStyle(Brand.secondaryText).lineLimit(1)
                    }
                    Spacer(minLength: 6)
                    Button { self.replyingTo = nil } label: {
                        Image(systemName: "xmark").font(.system(size: 12, weight: .bold)).foregroundStyle(Brand.secondaryText).frame(width: 28, height: 28)
                    }
                    .accessibilityLabel(tr("إلغاء الرد", "Cancel reply"))
                }
                .padding(.horizontal, 12)
                .padding(.vertical, 6)
                .fixedSize(horizontal: false, vertical: true)
                .glass(RoundedRectangle(cornerRadius: 16, style: .continuous))
            }
            inputRow
        }
        .padding(.horizontal, 12)
        .padding(.top, 8)
        .padding(.bottom, 10)
    }

    private var inputRow: some View {
        HStack(alignment: .bottom, spacing: 9) {
            TextField("", text: $draft, prompt: Text(tr("اكتب رسالة", "Message")).foregroundColor(Brand.text.opacity(0.4)), axis: .vertical)
                .font(.tajawal(.body))
                .foregroundStyle(Brand.text)
                .lineLimit(1...5)
                .focused($focused)
                .padding(.horizontal, 16)
                .padding(.vertical, 12)
                .glass(RoundedRectangle(cornerRadius: 24, style: .continuous))
                .onChange(of: draft) { value in chat.typingChanged(value, to: peer.id) }
            Button {
                guard ChatTerms.accepted else { showTerms = true; return }
                chat.send(draft, to: peer.id, replyTo: replyingTo?.id)
                draft = ""
                replyingTo = nil
            } label: {
                Image(systemName: "paperplane.fill")
                    .font(.system(size: 18))
                    .foregroundStyle(Brand.ink)
                    .frame(width: 46, height: 46)
                    .background(
                        RadialGradient(colors: [Brand.tone(0.482, 1.0, 0.788), Brand.tone(0.122, 0.827, 0.557), Brand.tone(0.043, 0.420, 0.306)],
                                       center: UnitPoint(x: 0.35, y: 0.3), startRadius: 0, endRadius: 38),
                        in: Circle())
                    .shadow(color: Brand.glow.opacity(0.5), radius: 8)
            }
            .disabled(draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || !chat.available)
            .opacity(draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? 0.5 : 1)
            .accessibilityLabel(tr("إرسال", "Send"))
        }
    }
}

/// صف في قائمة المحادثات: الصورة، الاسم، آخر رسالة أو «يكتب الآن…»، الوقت، وعدد غير المقروء
struct ChatRow: View {
    let name: String
    let id: String
    let last: ChatMessage?
    let unread: Int
    let typing: Bool

    var body: some View {
        HStack(spacing: 11) {
            AvatarView(name: name, id: id, size: 44)
            VStack(alignment: .leading, spacing: 1) {
                HStack {
                    Text(name).font(.tajawal(.headline, weight: unread > 0 ? .bold : .medium)).foregroundStyle(Brand.text).lineLimit(1)
                    Spacer(minLength: 6)
                    if let last {
                        Text(Self.when(last.date)).font(.tajawal(.caption2)).foregroundStyle(unread > 0 ? Brand.glow : Brand.secondaryText)
                    }
                }
                HStack(spacing: 5) {
                    if typing {
                        Text(tr("يكتب الآن…", "typing…")).font(.tajawal(.footnote)).foregroundStyle(Brand.glow)
                    } else if let last {
                        if last.mine { Image(systemName: icon(last.state)).font(.system(size: 10, weight: .bold)).foregroundStyle(last.state == .read ? Brand.glow : Brand.secondaryText) }
                        Text(last.deleted == true ? tr("حُذفت هذه الرسالة", "This message was deleted")
                             : last.unreadable == true ? tr("رسالة تعذّر فكّها", "Undecryptable message") : last.text)
                            .font(.tajawal(.footnote)).foregroundStyle(Brand.secondaryText).lineLimit(1)
                    }
                    Spacer(minLength: 6)
                    if unread > 0 {
                        Text("\(unread)")
                            .font(.tajawal(size: 11, weight: .bold))
                            .foregroundStyle(Brand.ink)
                            .padding(.horizontal, 6)
                            .frame(minWidth: 20, minHeight: 20)
                            .background(Brand.glow, in: Capsule())
                    }
                }
            }
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 12)
        .glass(RoundedRectangle(cornerRadius: 24, style: .continuous))
        .padding(.bottom, 10)
        .contentShape(Rectangle())
    }

    private func icon(_ state: ChatMessage.State) -> String {
        switch state {
        case .pending: return "clock"
        case .failed: return "exclamationmark.circle"
        case .sent: return "checkmark"
        case .delivered, .read: return "checkmark.circle"
        }
    }

    /// اليوم: الساعة. غير ذلك: التاريخ القصير.
    static func when(_ date: Date) -> String {
        let formatter = DateFormatter()
        formatter.locale = Lang.current.locale
        if Calendar.current.isDateInToday(date) {
            formatter.timeStyle = .short
        } else {
            formatter.dateStyle = .short
        }
        return formatter.string(from: date)
    }
}

/// كل رموز التفاعل: الأخيرة ثم الأقسام. الرمز المختار حاليًا عليه حلقة، والضغط عليه يزيله.
struct EmojiPickerView: View {
    let selected: String?
    let onPick: (String) -> Void

    static let sections: [(String, String, [String])] = [
        ("الوجوه", "Faces", ["😀", "😃", "😄", "😁", "😆", "🥹", "😅", "🤣", "😂", "🙂", "😉", "😊", "😇", "🥰", "😍", "🤩", "😘", "😋", "😛", "😜", "🤪", "😎", "🥳", "🤗",
                            "🤭", "🫢", "🤫", "🤔", "🫡", "🤨", "😐", "😑", "😶", "🙄", "😏", "😬", "😮‍💨", "😌", "😔", "😪", "😴", "🤤", "😷", "🤒", "🥴", "😵‍💫", "🤯", "🥱",
                            "😕", "🫤", "😟", "🙁", "😮", "😯", "😲", "😳", "🥺", "😦", "😧", "😨", "😰", "😥", "😢", "😭", "😱", "😖", "😣", "😞", "😓", "😩", "😫", "😤",
                            "😡", "😠", "🤬", "😈", "💀", "🤡", "👻", "👽", "🤖", "💩", "🙈", "🙉", "🙊"]),
        ("القلوب", "Hearts", ["❤️", "🧡", "💛", "💚", "🩵", "💙", "💜", "🤎", "🖤", "🩶", "🤍", "🩷", "💔", "❤️‍🔥", "❤️‍🩹", "💕", "💞", "💓", "💗", "💖", "💘", "💝", "💯", "💢"]),
        ("الأيدي", "Hands", ["👍", "👎", "👏", "🙌", "🫶", "🙏", "🤝", "👌", "🤌", "🤏", "✌️", "🤞", "🫰", "🤟", "🤘", "🤙", "👋", "✋", "🖐️", "👊", "✊", "💪", "👆", "☝️",
                            "👇", "👈", "👉", "🫵", "✍️", "🫂"]),
        ("المناسبات", "Celebrate", ["🎉", "🎊", "🥳", "🎂", "🎁", "🎈", "✨", "🌟", "⭐", "🔥", "⚡", "🏆", "🥇", "🎯", "👑", "💐", "🌹", "🌸", "🌙", "☀️", "🌈", "🕌", "🤲", "📿"]),
        ("أشياء", "Things", ["☕", "🍵", "🫖", "🍽️", "🍰", "🍫", "🍉", "🌴", "🐪", "🏜️", "🚗", "✈️", "⚽", "🎮", "🎵", "📞", "📱", "💡", "📌", "✅", "❌", "❓", "❗", "👀",
                            "💤", "💬", "🇸🇦"]),
    ]

    var body: some View {
        SheetScaffold(title: tr("اختر تفاعلًا", "Choose a reaction"), closeTitle: tr("إلغاء", "Cancel")) {
            VStack(alignment: .leading, spacing: 8) {
                let recent = ChatCenter.recentReactions
                if !recent.isEmpty { section(tr("الأخيرة", "Recent"), recent) }
                ForEach(Self.sections, id: \.0) { item in
                    section(tr(item.0, item.1), item.2)
                }
            }
        }
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
    }

    private func section(_ title: String, _ emojis: [String]) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title).font(.tajawal(.footnote)).foregroundStyle(Brand.secondaryText).padding(.horizontal, 4).padding(.top, 8)
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 2), count: 8), spacing: 2) {
                ForEach(emojis, id: \.self) { emoji in
                    Button { onPick(emoji) } label: {
                        Text(emoji)
                            .font(.system(size: 30))
                            .frame(maxWidth: .infinity, minHeight: 44)
                            .background {
                                if emoji == selected { Circle().fill(Brand.glow.opacity(0.22)) }
                            }
                    }
                    .accessibilityLabel(emoji)
                }
            }
        }
    }
}

/// موافقة المستخدم على شروط المحادثة، محفوظة في الجوال. رفع الإصدار يطلب الموافقة من جديد.
enum ChatTerms {
    private static let key = "chat.termsAccepted"
    private static let version = 1

    static var accepted: Bool { UserDefaults.standard.integer(forKey: key) >= version }
    static func accept() { UserDefaults.standard.set(version, forKey: key) }
}

/// نافذة الموافقة على شروط الاستخدام: تظهر مرة واحدة قبل أول محادثة، كما تطلب Apple للتطبيقات التي فيها محتوى من المستخدمين
struct ChatTermsView: View {
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        ZStack {
            AppBackground()
            ScrollView {
                VStack(spacing: 0) {
                    Image(systemName: "bubble.left.and.bubble.right.fill")
                        .font(.system(size: 24, weight: .medium))
                        .foregroundStyle(Brand.ink)
                        .frame(width: 60, height: 60)
                        .background(LinearGradient(colors: [Brand.glow, Brand.mint], startPoint: .top, endPoint: .bottom), in: Circle())
                        .shadow(color: Brand.glow.opacity(0.45), radius: 14)
                        .padding(.top, 28)
                    Text(tr("قبل أن تبدأ المحادثة", "Before you start chatting"))
                        .font(.tajawal(.title2, weight: .bold))
                        .foregroundStyle(Brand.text)
                        .multilineTextAlignment(.center)
                        .padding(.top, 14)
                    Text(tr("موجة مكان آمن ومحترم للجميع", "Mawja is a safe, respectful place for everyone"))
                        .font(.tajawal(.subheadline))
                        .foregroundStyle(Brand.glow)
                        .multilineTextAlignment(.center)
                        .padding(.top, 2)

                    VStack(spacing: 8) {
                        point("lock.fill", tr("رسائلك مشفّرة بين الجوالين", "Your messages are encrypted"),
                              tr("لا نستطيع نحن ولا غيرنا قراءتها.", "Neither we nor anyone else can read them."))
                        point("nosign", tr("لا تسامح مع المحتوى المسيء", "Zero tolerance for abuse"),
                              tr("يُمنع المحتوى المهين أو المسيء أو المخالف للأنظمة.", "Offensive, abusive, or unlawful content is not allowed."))
                        point("shield.lefthalf.filled", tr("البلاغ والحظر بين يديك", "Report and block anytime"),
                              tr("بلّغ عن أي شخص أو احظره، وقد نوقف الحساب المسيء.", "Report or block anyone. We may suspend abusive accounts."))
                    }
                    .padding(.top, 20)

                    Link(tr("شروط الاستخدام كاملة", "Full Terms of Use"), destination: Config.termsURL)
                        .font(.tajawal(.subheadline, weight: .medium))
                        .foregroundStyle(Brand.glow)
                        .underline()
                        .padding(.top, 16)

                    Button(tr("أوافق وأبدأ", "I agree, start chatting")) {
                        ChatTerms.accept()
                        dismiss()
                    }
                    .buttonStyle(PrimaryButtonStyle())
                    .padding(.top, 16)

                    Button(tr("ليس الآن", "Not now")) { dismiss() }
                        .font(.tajawal(.subheadline))
                        .foregroundStyle(Brand.secondaryText)
                        .padding(.top, 12)

                    Text(tr("بالضغط على «أوافق» تقبل شروط الاستخدام وسياسة الخصوصية.",
                            "By tapping “I agree” you accept the Terms of Use and Privacy Policy."))
                        .font(.tajawal(.caption2))
                        .foregroundStyle(Brand.text.opacity(0.4))
                        .multilineTextAlignment(.center)
                        .padding(.top, 10)
                        .padding(.bottom, 20)
                }
                .padding(.horizontal, 18)
            }
        }
        .presentationDetents([.large])
        .presentationDragIndicator(.visible)
        .environment(\.layoutDirection, Lang.current.direction)
    }

    private func point(_ symbol: String, _ title: String, _ detail: String) -> some View {
        HStack(alignment: .top, spacing: 12) {
            Image(systemName: symbol)
                .font(.system(size: 16, weight: .medium))
                .foregroundStyle(Brand.glow)
                .frame(width: 38, height: 38)
                .background(Brand.glow.opacity(0.12), in: Circle())
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.tajawal(.headline, weight: .bold)).foregroundStyle(Brand.text)
                Text(detail).font(.tajawal(.footnote)).foregroundStyle(Brand.secondaryText).fixedSize(horizontal: false, vertical: true)
            }
            Spacer(minLength: 0)
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 12)
        .glass(RoundedRectangle(cornerRadius: 20, style: .continuous))
    }
}
