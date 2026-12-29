import SwiftUI

/// الشاشة الرئيسية: أزرار المعلومات واللغة في الأعلى، موجة العلامة،
/// ثم المفضّلة وزر زجاجي يفتح كل جهات الاتصال (أو المكالمات الأخيرة)، وفي الأسفل زر الإضافة وشريط التبويب العائم.
struct HomeView: View {
    private enum Tab { case contacts, chats, recents }

    @EnvironmentObject private var model: AppModel
    @State private var tab: Tab = .contacts
    @State private var showInvite = false
    @State private var showPaste = false
    @State private var showAbout = false
    @State private var showSettings = false
    @State private var showContacts = false
    @State private var showAvailableInfo = false
    @State private var showWhatsNew = false
    @Environment(\.scenePhase) private var scenePhase
    @State private var callAfterContacts: Contact? // اختير في نافذة جهات الاتصال، ويُتصل به بعد إغلاقها
    @State private var chatAfterContacts: ChatPeer? // اختيرت مراسلته في نافذة جهات الاتصال، وتُفتح بعد إغلاقها
    @State private var openChat: ChatPeer?
    @State private var callAfterChat: Contact?      // ضُغط زر الاتصال داخل المحادثة
    @State private var deletingChat: ChatPeer?
    @State private var renaming: Contact?
    @State private var renameText = ""
    @State private var deleting: Contact?
    @State private var blocking: Contact?
    @State private var confirmClear = false

    var body: some View {
        ZStack(alignment: .bottom) {
            AppBackground()
            // قائمة iOS الأصلية بصفوف شفافة، لتعمل حركة السحب على جهة الاتصال كما في تطبيق جهات الاتصال
            List {
                Group {
                    topBar.padding(.horizontal, 14).padding(.top, 6)
                        .buttonStyle(.borderless) // حتى لا يُفعَّل كل أزرار الصف بضغطة واحدة
                    header.padding(.horizontal, 20).padding(.top, 8)
                    WaveRibbon(mirrored: model.language == .en)
                        .frame(height: 150)
                        .padding(.top, 4)
                    if tab != .contacts {
                        Text(tab == .chats ? tr("المحادثات", "Chats") : tr("الأخيرة", "Recents"))
                            .font(.tajawal(.title2, weight: .bold))
                            .foregroundStyle(Brand.text)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .overlay(alignment: .trailing) { clearButton.buttonStyle(.borderless) }
                            .padding(.horizontal, 20)
                            .padding(.bottom, 10)
                    }
                }
                .clearRow()
                switch tab {
                case .contacts: contactsList
                case .chats: chatsList
                case .recents: recentsList
                }
                Color.clear.frame(height: 110).clearRow() // مساحة للشريط السفلي العائم
            }
            .listStyle(.plain)
            .scrollContentBackground(.hidden)
            .environment(\.defaultMinListRowHeight, 1)
            .modifier(ContactAlerts(renaming: $renaming, renameText: $renameText, deleting: $deleting, blocking: $blocking))
            .confirmationDialog(tr("حذف المحادثة؟", "Delete chat?"), isPresented: deletingChatBinding, titleVisibility: .visible, presenting: deletingChat) { peer in
                Button(tr("حذف المحادثة", "Delete chat"), role: .destructive) { model.chat.deleteConversation(peer.id) }
                Button(tr("إلغاء", "Cancel"), role: .cancel) {}
            } message: { peer in
                Text(tr("تُحذف رسائل محادثتك مع «\(peer.name)» من هذا الجوال فقط. لا يمكن التراجع.",
                        "Your messages with “\(peer.name)” are deleted from this phone only. This cannot be undone."))
            }
            .confirmationDialog(tr("مسح سجل المكالمات؟", "Clear call history?"), isPresented: $confirmClear, titleVisibility: .visible) {
                Button(tr("مسح السجل", "Clear history"), role: .destructive) { model.clearCalls() }
                Button(tr("إلغاء", "Cancel"), role: .cancel) {}
            } message: {
                Text(tr("ستُحذف كل المكالمات الأخيرة من هذا الجوال. لا يمكن التراجع.",
                        "All recent calls will be removed from this phone. This cannot be undone."))
            }
            bottomBar.padding(.bottom, 10)
        }
        .sheet(isPresented: $showInvite) { InviteView() }
        .sheet(isPresented: $showPaste) { PasteLinkView() }
        .sheet(isPresented: $showAbout) { AboutView() }
        .sheet(isPresented: $showSettings) { SettingsView() }
        .sheet(isPresented: $showAvailableInfo) { AvailableInfoView() }
        // تُعدّ معروضة حين يغلقها المستخدم. إن أغلقتها مكالمة تعود بعدها.
        .sheet(isPresented: $showWhatsNew, onDismiss: { if !model.isCalling { model.whatsNewShown() } }) { WhatsNewView() }
        .task(id: whatsNewReady) {
            guard whatsNewReady else { return }
            try? await Task.sleep(nanoseconds: 1_200_000_000) // تستقر الشاشة ويصل إعداد الفيديو من الخادم
            if !Task.isCancelled { showWhatsNew = true }
        }
        .sheet(isPresented: $showContacts, onDismiss: {
            // شاشة المكالمة تُعرض من هنا، فلا يبدأ الاتصال إلا بعد اكتمال إغلاق النافذة
            if let contact = callAfterContacts {
                callAfterContacts = nil
                model.call(contact)
            } else if let peer = chatAfterContacts {
                chatAfterContacts = nil
                openChat = peer
            }
        }) {
            ContactsView(onCall: { contact in
                callAfterContacts = contact
                showContacts = false
            }, onMessage: { contact in
                chatAfterContacts = ChatPeer(id: contact.id, name: contact.name)
                showContacts = false
            })
        }
        .sheet(item: $openChat, onDismiss: {
            if let contact = callAfterChat {
                callAfterChat = nil
                model.call(contact)
            }
        }) { peer in
            ChatView(peer: peer, onCall: {
                callAfterChat = model.contacts.first { $0.id == peer.id } ?? Contact(id: peer.id, name: peer.name)
                openChat = nil
            }, chat: model.chat)
        }
        // ضغطة على إشعار رسالة: تبويب المحادثات ثم محادثة المرسل
        .onChange(of: model.chatToOpen) { id in
            guard let id else { return }
            model.chatToOpen = nil
            showContacts = false
            showSettings = false
            showAbout = false
            tab = .chats
            openChat = ChatPeer(id: id, name: model.chatName(for: id))
        }
        .onAppear {
            if let id = model.chatToOpen {
                model.chatToOpen = nil
                tab = .chats
                openChat = ChatPeer(id: id, name: model.chatName(for: id))
            }
        }
        // مكالمة بدأت (رُدّ عليها من شاشة النظام مثلًا): تُغلق النوافذ لتظهر شاشة المكالمة
        .onChange(of: model.isCalling) { inCall in
            if inCall {
                openChat = nil
                showInvite = false
                showPaste = false
                showAvailableInfo = false
                showWhatsNew = false
                showContacts = false
                showSettings = false
                showAbout = false
            }
        }
        .sheet(item: $model.pendingContact) { pending in AddContactCard(pending: pending) }
        .fullScreenCover(isPresented: callBinding) {
            if let call = model.call { CallView(call: call) } else if let outgoing = model.outgoing { DialingView(name: outgoing.name) }
        }
        .fullScreenCover(isPresented: blockedBinding) {
            if model.requiredUpdate != nil { UpdateRequiredView() } else { ServicePausedView() }
        }
        .alert(AppText.appName, isPresented: noticeBinding) {
            Button(tr("حسنًا", "OK"), role: .cancel) {}
        } message: {
            Text(model.notice ?? "")
        }
    }

    // MARK: الأعلى

    private var topBar: some View {
        HStack {
            Spacer()
            HStack(spacing: 10) {
                Button { showAbout = true } label: {
                    Image(systemName: "info.circle").font(.system(size: 19))
                }
                .accessibilityLabel(tr("عن التطبيق", "About"))
                Rectangle().fill(Brand.text.opacity(0.2)).frame(width: 1, height: 16)
                // ترس الإعدادات: تدرّج مضيء مع توهج خفيف
                Button { showSettings = true } label: {
                    Image(systemName: "gearshape.fill")
                        .font(.system(size: 19))
                        .foregroundStyle(LinearGradient(colors: [Brand.tone(0.75, 1.0, 0.89), Brand.glow, Brand.mint],
                                                        startPoint: .topLeading, endPoint: .bottomTrailing))
                        .shadow(color: Brand.glow.opacity(0.55), radius: 5)
                }
                .accessibilityLabel(tr("الإعدادات", "Settings"))
                Rectangle().fill(Brand.text.opacity(0.2)).frame(width: 1, height: 16)
                // الزر يعرض اللغة الأخرى بلغتها، فيفهمه من لا يقرأ لغة الواجهة الحالية
                Button { model.toggleLanguage() } label: {
                    HStack(spacing: 4) {
                        Image(systemName: "globe").font(.system(size: 16))
                        Text(model.language == .ar ? "English" : "العربية").font(.tajawal(size: 13, weight: .medium))
                    }
                }
                .accessibilityLabel(model.language == .ar ? "Switch to English" : "التبديل إلى العربية")
            }
            .foregroundStyle(Brand.glow)
            .padding(.horizontal, 12)
            .padding(.vertical, 7)
            .glass(Capsule())
        }
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(AppText.appName).font(.tajawal(size: 46, weight: .bold)).foregroundStyle(Brand.text)
            HStack(spacing: 7) {
                Circle().fill(statusColor).frame(width: 8, height: 8).shadow(color: statusColor, radius: 4)
                Text(statusText).font(.tajawal(.subheadline)).foregroundStyle(statusColor)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    // MARK: القوائم

    @ViewBuilder
    private var contactsList: some View {
        if model.contacts.isEmpty {
            VStack(spacing: 10) {
                Text(tr("ادعُ أول صديق", "Invite your first friend")).font(.tajawal(.title3, weight: .bold)).foregroundStyle(Brand.text)
                Text(tr("أرسل رابطك لمن تريد. يضغط الرابط فيُضاف كل منكما عند الآخر، وبعدها الاتصال بضغطة واحدة.",
                        "Send your link to anyone. They tap it, you are both added to each other, and calling takes one tap."))
                    .font(.tajawal(.subheadline))
                    .foregroundStyle(Brand.secondaryText)
                    .multilineTextAlignment(.center)
                Button(tr("دعوة صديق", "Invite a friend")) { showInvite = true }
                    .buttonStyle(PrimaryButtonStyle())
                    .padding(.top, 8)
            }
            .padding(22)
            .frame(maxWidth: .infinity)
            .glass(RoundedRectangle(cornerRadius: 26, style: .continuous))
            .clearRow(horizontal: 14)
        } else {
            let favorites = model.favorites
            if !favorites.isEmpty {
                Label(tr("المفضّلة", "Favorites"), systemImage: "star.fill")
                    .font(.tajawal(.subheadline, weight: .bold))
                    .foregroundStyle(Brand.secondaryText)
                    .labelStyle(FavoritesLabelStyle())
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, 6)
                    .padding(.bottom, 10)
                    .clearRow(horizontal: 14)
                // أربع خانات متساوية دائمًا، فلا تتمدد الدوائر إذا كان المفضّلون أقل
                HStack(alignment: .top, spacing: 4) {
                    ForEach(favorites) { contact in
                        Button { model.call(contact) } label: { FavoriteCell(contact: contact, available: model.isAvailable(contact)) }
                            .accessibilityLabel(tr("اتصال بـ \(contact.name)", "Call \(contact.name)"))
                            // الضغط المطوّل يعرض ما كان يعرضه السحب على الاسم
                            .contextMenu {
                                Button { openChat = ChatPeer(id: contact.id, name: contact.name) } label: {
                                    Label(tr("مراسلة", "Message"), systemImage: "bubble.left")
                                }
                                Button { model.toggleFavorite(contact) } label: {
                                    Label(tr("إزالة من المفضّلة", "Remove from favorites"), systemImage: "star.slash")
                                }
                                Button { startRenaming(contact) } label: {
                                    Label(tr("تعديل الاسم", "Edit name"), systemImage: "pencil")
                                }
                                Button { blocking = contact } label: {
                                    Label(tr("حظر", "Block"), systemImage: "hand.raised")
                                }
                                Button(role: .destructive) { deleting = contact } label: {
                                    Label(tr("حذف", "Delete"), systemImage: "trash")
                                }
                            }
                    }
                    ForEach(0..<max(0, AppModel.maxFavorites - favorites.count), id: \.self) { _ in
                        Color.clear.frame(maxWidth: .infinity).frame(height: 1)
                    }
                }
                .buttonStyle(.borderless) // لكل دائرة ضغطتها
                .padding(.bottom, 22)
                .clearRow(horizontal: 14)
            }
            Button { showContacts = true } label: { AllContactsButton(contacts: model.contacts) }
                .buttonStyle(.plain)
                .accessibilityLabel(tr("عرض جهات الاتصال", "Show contacts"))
                .clearRow(horizontal: 14)
            AvailableCard(until: model.availableUntil, onToggle: { model.toggleAvailable() }, onInfo: { showAvailableInfo = true })
                .padding(.top, 10)
                .clearRow(horizontal: 14)
            if favorites.isEmpty {
                Text(tr("ضع نجمة على من تتصل بهم كثيرًا ليظهروا هنا، والاتصال بهم بضغطة واحدة.",
                        "Star the people you call most to see them here and call them in one tap."))
                    .font(.tajawal(.footnote))
                    .foregroundStyle(Brand.secondaryText)
                    .multilineTextAlignment(.center)
                    .frame(maxWidth: .infinity)
                    .padding(.top, 14)
                    .clearRow(horizontal: 26)
            }
        }
    }

    private func startRenaming(_ contact: Contact) {
        renameText = contact.name
        renaming = contact
    }

    // MARK: المحادثات

    @ViewBuilder
    private var chatsList: some View {
        let peers = model.chat.peers
        if peers.isEmpty {
            VStack(spacing: 8) {
                Text(tr("لا توجد محادثات بعد", "No chats yet")).font(.tajawal(.headline, weight: .medium)).foregroundStyle(Brand.text)
                Text(tr("افتح «جهات الاتصال» واضغط علامة المحادثة بجانب الاسم. الرسائل مشفّرة بين الجوالين.",
                        "Open Contacts and tap the chat button next to a name. Messages are encrypted between the two phones."))
                    .font(.tajawal(.subheadline))
                    .foregroundStyle(Brand.secondaryText)
                    .multilineTextAlignment(.center)
            }
            .frame(maxWidth: .infinity)
            .padding(24)
            .glass(RoundedRectangle(cornerRadius: 26, style: .continuous))
            .clearRow(horizontal: 14)
        } else {
            ForEach(peers, id: \.self) { id in
                let peer = ChatPeer(id: id, name: model.chatName(for: id))
                Button { openChat = peer } label: {
                    ChatRow(name: peer.name, id: id, last: model.chat.lastMessage(with: id),
                            unread: model.chat.unread(id), typing: model.chat.typing.contains(id))
                }
                .buttonStyle(.plain)
                .clearRow(horizontal: 14)
                .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                    // بلا role: .destructive حتى لا يختفي الصف قبل التأكيد
                    Button { deletingChat = peer } label: { Label(tr("حذف", "Delete"), systemImage: "trash") }
                        .tint(Brand.decline)
                }
                .contextMenu {
                    Button(role: .destructive) { deletingChat = peer } label: { Label(tr("حذف المحادثة", "Delete chat"), systemImage: "trash") }
                }
            }
        }
    }

    @ViewBuilder
    private var recentsList: some View {
        if model.calls.isEmpty {
            Text(tr("لا توجد مكالمات بعد", "No calls yet"))
                .font(.tajawal(.headline, weight: .medium))
                .foregroundStyle(Brand.secondaryText)
                .frame(maxWidth: .infinity)
                .padding(26)
                .glass(RoundedRectangle(cornerRadius: 26, style: .continuous))
                .clearRow(horizontal: 14)
        } else {
            ForEach(model.calls) { record in
                Button { model.call(record) } label: {
                    PersonCard(name: record.name, id: record.contactID, subtitle: CallText.summary(record),
                               subtitleIsAlert: !record.outgoing && !record.answered) {
                        if record.duration > 0 {
                            Text(CallText.duration(record.duration))
                                .font(.tajawal(.footnote))
                                .monospacedDigit()
                                .foregroundStyle(Brand.secondaryText)
                        }
                    }
                }
                .buttonStyle(.plain)
                .clearRow(horizontal: 14)
                // حظر المتصل من السجل، وهو الطريق لحظر متصل غير محفوظ
                .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                    if !model.isBlocked(record.contactID) {
                        Button { blocking = Contact(id: record.contactID, name: record.name) } label: {
                            Label(tr("حظر", "Block"), systemImage: "hand.raised.fill")
                        }
                        .tint(.gray)
                    }
                }
                .contextMenu {
                    if !model.isBlocked(record.contactID) {
                        Button(role: .destructive) { blocking = Contact(id: record.contactID, name: record.name) } label: {
                            Label(tr("حظر", "Block"), systemImage: "hand.raised")
                        }
                    }
                }
            }
        }
    }

    @ViewBuilder
    private var clearButton: some View {
        if tab == .recents, !model.calls.isEmpty {
            Button(tr("مسح", "Clear")) { confirmClear = true }
                .font(.tajawal(.subheadline))
                .foregroundStyle(Brand.glow)
        }
    }

    // MARK: الأسفل

    private var bottomBar: some View {
        HStack(spacing: 12) {
            Menu {
                Button { showInvite = true } label: { Label(tr("دعوة صديق", "Invite a friend"), systemImage: "square.and.arrow.up") }
                Button { showPaste = true } label: { Label(tr("إضافة برابط", "Add by link"), systemImage: "link") }
            } label: {
                Image(systemName: "plus")
                    .font(.system(size: 26, weight: .medium))
                    .foregroundStyle(Brand.ink)
                    .frame(width: 58, height: 58)
                    .background(
                        RadialGradient(colors: [Brand.tone(0.482, 1.0, 0.788), Brand.tone(0.122, 0.827, 0.557), Brand.tone(0.043, 0.420, 0.306)],
                                       center: UnitPoint(x: 0.35, y: 0.3), startRadius: 0, endRadius: 46),
                        in: Circle())
                    .overlay(Circle().strokeBorder(.white.opacity(0.6), lineWidth: 1))
                    .shadow(color: Brand.glow.opacity(0.55), radius: 12)
            }
            .accessibilityLabel(tr("إضافة", "Add"))

            HStack(spacing: 2) {
                tabButton(.contacts, tr("جهات الاتصال", "Contacts"), "person.2.fill")
                tabButton(.chats, tr("المحادثات", "Chats"), "bubble.left.and.bubble.right.fill", badge: model.chat.totalUnread)
                tabButton(.recents, tr("الأخيرة", "Recents"), "clock.fill")
            }
            .padding(6)
            .background(.ultraThinMaterial, in: Capsule())
            .glass(Capsule())
        }
    }

    private func tabButton(_ value: Tab, _ title: String, _ systemImage: String, badge: Int = 0) -> some View {
        let selected = tab == value
        return Button { tab = value } label: {
            VStack(spacing: 2) {
                Image(systemName: systemImage).font(.system(size: 18))
                Text(title).font(.tajawal(size: 11, weight: .medium)).lineLimit(1)
            }
            .foregroundStyle(selected ? Brand.text : Brand.text.opacity(0.6))
            .padding(.horizontal, 11)
            .padding(.vertical, 7)
            .overlay(alignment: .topTrailing) {
                if badge > 0 {
                    Text(badge > 99 ? "99+" : "\(badge)")
                        .font(.tajawal(size: 10, weight: .bold))
                        .foregroundStyle(Brand.ink)
                        .padding(.horizontal, 5)
                        .frame(minWidth: 17, minHeight: 17)
                        .background(Brand.glow, in: Capsule())
                        .offset(x: 2, y: -2)
                }
            }
            .background {
                if selected {
                    Capsule()
                        .fill(LinearGradient(colors: [Brand.mint.opacity(0.75), Brand.deepGreen.opacity(0.85)], startPoint: .top, endPoint: .bottom))
                        .shadow(color: Brand.glow.opacity(0.35), radius: 9)
                }
            }
        }
        .accessibilityAddTraits(selected ? .isSelected : [])
    }

    // MARK: الحالة

    private var statusColor: Color {
        switch model.channelState {
        case .online: return Brand.glow
        case .connecting: return .orange
        case .offline: return Brand.decline
        }
    }

    private var statusText: String {
        switch model.channelState {
        case .online: return tr("جاهز لاستقبال المكالمات", "Ready to receive calls")
        case .connecting: return tr("جاري الاتصال…", "Connecting…")
        case .offline: return tr("غير متصل", "Offline")
        }
    }

    /// لا نافذة ولا مكالمة ولا رسالة ظاهرة، والتطبيق أمام المستخدم
    private var whatsNewReady: Bool {
        model.whatsNewPending && !showWhatsNew && scenePhase == .active && !model.isCalling && model.incoming == nil
            && model.requiredUpdate == nil && !model.servicePaused && model.notice == nil && model.pendingContact == nil
            && model.chatToOpen == nil && openChat == nil && !showInvite && !showPaste && !showAbout && !showSettings
            && !showContacts && !showAvailableInfo
    }

    private var callBinding: Binding<Bool> {
        Binding(get: { model.isCalling }, set: { if !$0 { model.hangUp() } })
    }

    /// تحديث إلزامي أو خدمة متوقفة: شاشة تغطي التطبيق ولا تُغلق يدويًا
    private var blockedBinding: Binding<Bool> {
        Binding(get: { model.requiredUpdate != nil || model.servicePaused }, set: { _ in })
    }

    private var deletingChatBinding: Binding<Bool> {
        Binding(get: { deletingChat != nil }, set: { if !$0 { deletingChat = nil } })
    }

    private var noticeBinding: Binding<Bool> {
        Binding(get: { model.notice != nil }, set: { if !$0 { model.notice = nil } })
    }
}

private extension View {
    /// صف قائمة شفاف بلا فواصل، ليظهر تصميمنا فوق خلفية التطبيق
    func clearRow(horizontal: CGFloat = 0) -> some View {
        listRowInsets(EdgeInsets(top: 0, leading: horizontal, bottom: 0, trailing: horizontal))
            .listRowBackground(Color.clear)
            .listRowSeparator(.hidden)
    }
}

/// عنوان «المفضّلة»: نجمة خضراء صغيرة قبل النص
private struct FavoritesLabelStyle: LabelStyle {
    func makeBody(configuration: Configuration) -> some View {
        HStack(spacing: 6) {
            configuration.icon.font(.system(size: 12)).foregroundStyle(Brand.glow)
            configuration.title
        }
    }
}

/// بطاقة شخص زجاجية: صورة بالحرف الأول، الاسم، سطر صغير، وعنصر في الطرف (زر اتصال أو مدة)
struct PersonCard<Trailing: View>: View {
    let name: String
    let id: String
    let subtitle: String
    let subtitleIsAlert: Bool
    @ViewBuilder let trailing: () -> Trailing

    var body: some View {
        HStack(spacing: 12) {
            AvatarView(name: name, id: id)
            VStack(alignment: .leading, spacing: 1) {
                Text(name).font(.tajawal(.headline, weight: .medium)).foregroundStyle(Brand.text).lineLimit(1)
                if !subtitle.isEmpty {
                    Text(subtitle).font(.tajawal(.caption)).foregroundStyle(subtitleIsAlert ? Brand.decline : Brand.secondaryText).lineLimit(1)
                }
            }
            Spacer(minLength: 8)
            trailing()
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 12)
        .glass(RoundedRectangle(cornerRadius: 24, style: .continuous))
        .padding(.bottom, 10)
        .contentShape(Rectangle())
    }
}

/// نصوص سجل المكالمات
enum CallText {
    static func summary(_ record: CallRecord) -> String {
        let kind: String
        if record.outgoing { kind = record.answered ? tr("مكالمة صادرة", "Outgoing call") : tr("لم يُرد", "No answer") }
        else { kind = record.answered ? tr("مكالمة واردة", "Incoming call") : tr("مكالمة فائتة", "Missed call") }
        let formatter = RelativeDateTimeFormatter()
        formatter.locale = Lang.current.locale
        formatter.unitsStyle = .full
        return "\(kind) · \(formatter.localizedString(for: record.date, relativeTo: Date()))"
    }

    static func duration(_ seconds: Int) -> String {
        String(format: "%02d:%02d", seconds / 60, seconds % 60)
    }
}
