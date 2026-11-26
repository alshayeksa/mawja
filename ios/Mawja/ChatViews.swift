import SwiftUI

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
    @FocusState private var focused: Bool

    private var messages: [ChatMessage] { chat.messages(with: peer.id) }
    private var isTyping: Bool { chat.typing.contains(peer.id) }
    private var isAvailable: Bool { (model.availableFriends[peer.id] ?? .distantPast) > Date() }

    var body: some View {
        ZStack {
            AppBackground()
            VStack(spacing: 0) {
                header
                Divider().overlay(Color.white.opacity(0.08))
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
            model.prepareNotifications(prompt: true) // يسأل النظام مرة واحدة، عند أول محادثة
        }
        .onDisappear {
            chat.typingChanged("", to: peer.id)
            if chat.openPeer == peer.id { chat.openPeer = nil }
        }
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
                Text(peer.name).font(.tajawal(.headline, weight: .bold)).foregroundStyle(.white).lineLimit(1)
                if isTyping {
                    Text(tr("يكتب الآن…", "typing…")).font(.tajawal(.caption)).foregroundStyle(Brand.glow)
                } else if isAvailable {
                    Text(tr("متاح للحديث", "Available to talk")).font(.tajawal(.caption)).foregroundStyle(Brand.glow)
                }
            }
            Spacer(minLength: 8)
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

    private func bubble(_ message: ChatMessage) -> some View {
        let mine = message.mine
        let shape = RoundedRectangle(cornerRadius: 18, style: .continuous)
        // الوقت وعلامات الصح في طرف الفقاعة. الفقاعة بعرض محتواها، لا بعرض الشاشة.
        return VStack(alignment: .trailing, spacing: 2) {
            if message.unreadable == true {
                Text(tr("رسالة تعذّر فكّ تشفيرها", "This message could not be decrypted"))
                    .font(.tajawal(.subheadline)).italic().foregroundStyle(Brand.secondaryText)
            } else {
                Text(message.text)
                    .font(.tajawal(.body))
                    .foregroundStyle(mine ? Brand.ink : .white)
                    .textSelection(.enabled)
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
                shape.fill(Color.white.opacity(0.055))
            }
        }
        .overlay { if !mine { shape.strokeBorder(Brand.glow.opacity(0.22), lineWidth: 1) } }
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
        HStack(alignment: .bottom, spacing: 9) {
            TextField("", text: $draft, prompt: Text(tr("اكتب رسالة", "Message")).foregroundColor(.white.opacity(0.4)), axis: .vertical)
                .font(.tajawal(.body))
                .foregroundStyle(.white)
                .lineLimit(1...5)
                .focused($focused)
                .padding(.horizontal, 16)
                .padding(.vertical, 12)
                .glass(RoundedRectangle(cornerRadius: 24, style: .continuous))
                .onChange(of: draft) { value in chat.typingChanged(value, to: peer.id) }
            Button {
                chat.send(draft, to: peer.id)
                draft = ""
            } label: {
                Image(systemName: "paperplane.fill")
                    .font(.system(size: 18))
                    .foregroundStyle(Brand.ink)
                    .frame(width: 46, height: 46)
                    .background(
                        RadialGradient(colors: [Color(red: 0.482, green: 1.0, blue: 0.788), Color(red: 0.122, green: 0.827, blue: 0.557), Color(red: 0.043, green: 0.420, blue: 0.306)],
                                       center: UnitPoint(x: 0.35, y: 0.3), startRadius: 0, endRadius: 38),
                        in: Circle())
                    .shadow(color: Brand.glow.opacity(0.5), radius: 8)
            }
            .disabled(draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || !chat.available)
            .opacity(draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? 0.5 : 1)
            .accessibilityLabel(tr("إرسال", "Send"))
        }
        .padding(.horizontal, 12)
        .padding(.top, 8)
        .padding(.bottom, 10)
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
                    Text(name).font(.tajawal(.headline, weight: unread > 0 ? .bold : .medium)).foregroundStyle(.white).lineLimit(1)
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
                        Text(last.unreadable == true ? tr("رسالة تعذّر فكّها", "Undecryptable message") : last.text)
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
