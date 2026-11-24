import SwiftUI

/// الشاشة الرئيسية: علامة المطوّر وأزرار المعلومات واللغة في الأعلى، موجة العلامة،
/// بطاقات جهات الاتصال أو المكالمات الأخيرة، وفي الأسفل زر الإضافة وشريط التبويب العائم.
struct HomeView: View {
    private enum Tab { case contacts, recents }

    @EnvironmentObject private var model: AppModel
    @State private var tab: Tab = .contacts
    @State private var showInvite = false
    @State private var showPaste = false
    @State private var showAbout = false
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
                    Text(tab == .contacts ? tr("جهات الاتصال", "Contacts") : tr("الأخيرة", "Recents"))
                        .font(.tajawal(.title2, weight: .bold))
                        .foregroundStyle(.white)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .overlay(alignment: .trailing) { clearButton.buttonStyle(.borderless) }
                        .padding(.horizontal, 20)
                        .padding(.bottom, 10)
                }
                .clearRow()
                if tab == .contacts { contactsList } else { recentsList }
                Color.clear.frame(height: 110).clearRow() // مساحة للشريط السفلي العائم
            }
            .listStyle(.plain)
            .scrollContentBackground(.hidden)
            .environment(\.defaultMinListRowHeight, 1)
            .alert(tr("تعديل الاسم", "Edit name"), isPresented: renameBinding) {
                TextField(tr("الاسم", "Name"), text: $renameText)
                Button(tr("حفظ", "Save")) {
                    if let contact = renaming { model.rename(contact, to: renameText) }
                    renaming = nil
                }
                Button(tr("إلغاء", "Cancel"), role: .cancel) { renaming = nil }
            }
            // الحذف لا يتم إلا بعد تأكيد صريح
            .alert(tr("حذف جهة الاتصال؟", "Delete contact?"), isPresented: deleteBinding, presenting: deleting) { contact in
                Button(tr("حذف", "Delete"), role: .destructive) { delete(contact) }
                Button(tr("إلغاء", "Cancel"), role: .cancel) {}
            } message: { contact in
                Text(tr("سيُحذف «\(contact.name)» من جهات اتصالك على هذا الجوال، ويبقى سجل المكالمات. لإعادته تحتاج إلى رابط دعوته من جديد.",
                        "“\(contact.name)” will be removed from your contacts on this phone. Call history is kept. To add them back you will need their invite link again."))
            }
            .alert(tr("حظر هذا الشخص؟", "Block this person?"), isPresented: blockBinding, presenting: blocking) { person in
                Button(tr("حظر", "Block"), role: .destructive) { model.block(id: person.id, name: person.name) }
                Button(tr("إلغاء", "Cancel"), role: .cancel) {}
            } message: { person in
                Text(tr("لن تصلك مكالمات «\(person.name)» ولا إضافاته، ولن يُبلَّغ بأنك حظرته. سيُحذف من جهات اتصالك، ويمكنك إلغاء الحظر في أي وقت من «عن التطبيق» ← «المحظورون».",
                        "You will no longer receive calls or add requests from “\(person.name)”, and they will not be told. They will be removed from your contacts. You can unblock them at any time from About > Blocked."))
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
        .sheet(item: $model.pendingContact) { pending in AddContactCard(pending: pending) }
        .fullScreenCover(isPresented: callBinding) {
            if let call = model.call { CallView(call: call) }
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
            DeveloperMark()
            Spacer()
            HStack(spacing: 10) {
                Button { showAbout = true } label: {
                    Image(systemName: "info.circle").font(.system(size: 19))
                }
                .accessibilityLabel(tr("عن التطبيق", "About"))
                Rectangle().fill(.white.opacity(0.2)).frame(width: 1, height: 16)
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
            Text(AppText.appName).font(.tajawal(size: 46, weight: .bold)).foregroundStyle(.white)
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
                Text(tr("ادعُ أول صديق", "Invite your first friend")).font(.tajawal(.title3, weight: .bold)).foregroundStyle(.white)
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
            ForEach(model.contacts) { contact in
                Button { model.call(contact) } label: {
                    PersonCard(name: contact.name, id: contact.id, subtitle: subtitle(for: contact), subtitleIsAlert: false) {
                        Image(systemName: "phone.fill")
                            .font(.system(size: 16))
                            .foregroundStyle(Brand.glow)
                            .frame(width: 40, height: 40)
                            .glass(Circle())
                    }
                }
                .buttonStyle(.plain)
                .accessibilityLabel(tr("اتصال بـ \(contact.name)", "Call \(contact.name)"))
                .clearRow(horizontal: 14)
                // سحب جهة الاتصال (لليسار في العربية) يُظهر الخيارين، مثل تطبيق جهات الاتصال في الآيفون
                .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                    // بلا role: .destructive حتى لا يختفي الصف قبل تأكيد الحذف
                    Button { deleting = contact } label: {
                        Label(tr("حذف", "Delete"), systemImage: "trash")
                    }
                    .tint(Brand.decline)
                    Button { startRenaming(contact) } label: {
                        Label(tr("تعديل", "Edit"), systemImage: "pencil")
                    }
                    .tint(Brand.mint)
                    Button { blocking = contact } label: {
                        Label(tr("حظر", "Block"), systemImage: "hand.raised.fill")
                    }
                    .tint(.gray)
                }
                // والضغط المطوّل يعرض الخيارين نفسيهما
                .contextMenu {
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
        }
    }

    private func startRenaming(_ contact: Contact) {
        renameText = contact.name
        renaming = contact
    }

    private func delete(_ contact: Contact) {
        model.contacts.removeAll { $0.id == contact.id }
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

    private func subtitle(for contact: Contact) -> String {
        if let record = model.lastCall(with: contact.id) { return CallText.summary(record) }
        return contact.viaLink == true ? tr("أضافك عبر رابطك", "Added you via your link") : ""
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
                        RadialGradient(colors: [Color(red: 0.482, green: 1.0, blue: 0.788), Color(red: 0.122, green: 0.827, blue: 0.557), Color(red: 0.043, green: 0.420, blue: 0.306)],
                                       center: UnitPoint(x: 0.35, y: 0.3), startRadius: 0, endRadius: 46),
                        in: Circle())
                    .overlay(Circle().strokeBorder(.white.opacity(0.6), lineWidth: 1))
                    .shadow(color: Brand.glow.opacity(0.55), radius: 12)
            }
            .accessibilityLabel(tr("إضافة", "Add"))

            HStack(spacing: 6) {
                tabButton(.contacts, tr("جهات الاتصال", "Contacts"), "person.2.fill")
                tabButton(.recents, tr("الأخيرة", "Recents"), "clock.fill")
            }
            .padding(6)
            .background(.ultraThinMaterial, in: Capsule())
            .glass(Capsule())
        }
    }

    private func tabButton(_ value: Tab, _ title: String, _ systemImage: String) -> some View {
        let selected = tab == value
        return Button { tab = value } label: {
            VStack(spacing: 2) {
                Image(systemName: systemImage).font(.system(size: 18))
                Text(title).font(.tajawal(size: 11, weight: .medium)).lineLimit(1)
            }
            .foregroundStyle(selected ? Color.white : Color.white.opacity(0.6))
            .padding(.horizontal, 18)
            .padding(.vertical, 7)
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

    private var callBinding: Binding<Bool> {
        Binding(get: { model.call != nil }, set: { if !$0 { model.hangUp() } })
    }

    /// تحديث إلزامي أو خدمة متوقفة: شاشة تغطي التطبيق ولا تُغلق يدويًا
    private var blockedBinding: Binding<Bool> {
        Binding(get: { model.requiredUpdate != nil || model.servicePaused }, set: { _ in })
    }

    private var blockBinding: Binding<Bool> {
        Binding(get: { blocking != nil }, set: { if !$0 { blocking = nil } })
    }

    private var deleteBinding: Binding<Bool> {
        Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } })
    }

    private var renameBinding: Binding<Bool> {
        Binding(get: { renaming != nil }, set: { if !$0 { renaming = nil } })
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
                Text(name).font(.tajawal(.headline, weight: .medium)).foregroundStyle(.white).lineLimit(1)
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
