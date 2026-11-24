import SwiftUI

/// الشاشة الرئيسية بتبويبين مثل تطبيق الهاتف: جهات الاتصال، والمكالمات الأخيرة.
struct HomeView: View {
    @EnvironmentObject private var model: AppModel
    @State private var showInvite = false
    @State private var showPaste = false
    @State private var showAbout = false

    var body: some View {
        TabView {
            contactsTab.tabItem { Label("جهات الاتصال", systemImage: "person.2.fill") }
            recentsTab.tabItem { Label("الأخيرة", systemImage: "clock.fill") }
        }
        .sheet(isPresented: $showInvite) { InviteView() }
        .sheet(isPresented: $showPaste) { PasteLinkView() }
        .sheet(isPresented: $showAbout) { AboutView() }
        .sheet(item: $model.pendingContact) { pending in AddContactCard(pending: pending) }
        .fullScreenCover(item: $model.incoming) { invite in IncomingCallView(invite: invite) }
        .fullScreenCover(isPresented: callBinding) {
            if let call = model.call { CallView(call: call) }
        }
        .fullScreenCover(isPresented: updateBinding) { UpdateRequiredView() }
        .alert("موجة", isPresented: noticeBinding) {
            Button("حسنًا", role: .cancel) {}
        } message: {
            Text(model.notice ?? "")
        }
    }

    // MARK: جهات الاتصال

    private var contactsTab: some View {
        NavigationStack {
            List {
                header
                    .listRowSeparator(.hidden)
                    .listRowInsets(EdgeInsets(top: 0, leading: 20, bottom: 10, trailing: 20))
                if model.contacts.isEmpty {
                    emptyContacts.listRowSeparator(.hidden)
                } else {
                    ForEach(model.contacts) { contact in
                        Button { model.call(contact) } label: {
                            PersonRow(name: contact.name, id: contact.id, subtitle: subtitle(for: contact), subtitleIsAlert: false) {
                                Image(systemName: "phone.fill")
                                    .font(.system(size: 16))
                                    .foregroundStyle(Brand.green)
                                    .frame(width: 38, height: 38)
                                    .background(Brand.green.opacity(0.12), in: Circle())
                            }
                        }
                        .accessibilityLabel("اتصال بـ \(contact.name)")
                    }
                    .onDelete { model.contacts.remove(atOffsets: $0) }
                }
            }
            .listStyle(.plain)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItemGroup(placement: .navigationBarTrailing) {
                    Menu {
                        Button { showInvite = true } label: { Label("دعوة صديق", systemImage: "square.and.arrow.up") }
                        Button { showPaste = true } label: { Label("إضافة برابط", systemImage: "link") }
                    } label: {
                        Image(systemName: "plus").accessibilityLabel("إضافة")
                    }
                    Button { showAbout = true } label: { Image(systemName: "info.circle").accessibilityLabel("عن التطبيق") }
                }
            }
        }
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text("موجة").font(.tajawal(size: 40, weight: .light))
            HStack(spacing: 6) {
                Circle().fill(statusColor).frame(width: 7, height: 7)
                Text(statusText).font(.tajawal(.footnote)).foregroundStyle(.secondary)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var emptyContacts: some View {
        VStack(spacing: 10) {
            LogoView(size: 76).padding(.top, 36)
            Text("ادعُ أول صديق").font(.tajawal(.title2, weight: .medium))
            Text("أرسل رابطك لمن تريد. يضغط الرابط فيُضاف كل منكما عند الآخر، وبعدها الاتصال بضغطة واحدة.")
                .font(.tajawal(.subheadline))
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
            Button { showInvite = true } label: {
                Text("دعوة صديق").font(.tajawal(.headline, weight: .medium)).padding(.horizontal, 18).padding(.vertical, 4)
            }
            .buttonStyle(.borderedProminent)
            .padding(.top, 8)
        }
        .frame(maxWidth: .infinity)
    }

    private func subtitle(for contact: Contact) -> String {
        if let record = model.lastCall(with: contact.id) { return CallText.summary(record) }
        return contact.viaLink == true ? "أضافك عبر رابطك" : ""
    }

    // MARK: الأخيرة

    private var recentsTab: some View {
        NavigationStack {
            Group {
                if model.calls.isEmpty {
                    VStack(spacing: 8) {
                        Image(systemName: "clock").font(.system(size: 40)).foregroundStyle(.tertiary)
                        Text("لا توجد مكالمات بعد").font(.tajawal(.headline, weight: .medium)).foregroundStyle(.secondary)
                    }
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                } else {
                    List(model.calls) { record in
                        Button { model.call(record) } label: {
                            PersonRow(name: record.name, id: record.contactID, subtitle: CallText.summary(record),
                                      subtitleIsAlert: !record.outgoing && !record.answered) {
                                if record.duration > 0 {
                                    Text(CallText.duration(record.duration))
                                        .font(.tajawal(.footnote))
                                        .monospacedDigit()
                                        .foregroundStyle(.secondary)
                                }
                            }
                        }
                    }
                    .listStyle(.plain)
                }
            }
            .navigationTitle("الأخيرة")
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    if !model.calls.isEmpty { Button("مسح") { model.clearCalls() } }
                }
            }
        }
    }

    // MARK: الحالة

    private var statusColor: Color {
        switch model.channelState {
        case .online: return Brand.mint
        case .connecting: return .orange
        case .offline: return .red
        }
    }

    private var statusText: String {
        switch model.channelState {
        case .online: return "متصل وجاهز لاستقبال المكالمات"
        case .connecting: return "جاري الاتصال…"
        case .offline: return "غير متصل"
        }
    }

    private var callBinding: Binding<Bool> {
        Binding(get: { model.call != nil }, set: { if !$0 { model.endCall() } })
    }

    private var updateBinding: Binding<Bool> {
        Binding(get: { model.requiredUpdate != nil }, set: { _ in })
    }

    private var noticeBinding: Binding<Bool> {
        Binding(get: { model.notice != nil }, set: { if !$0 { model.notice = nil } })
    }
}

/// صف شخص: صورة بالحرف الأول، الاسم، سطر صغير، وعنصر في الطرف (زر اتصال أو مدة)
struct PersonRow<Trailing: View>: View {
    let name: String
    let id: String
    let subtitle: String
    let subtitleIsAlert: Bool
    @ViewBuilder let trailing: () -> Trailing

    var body: some View {
        HStack(spacing: 12) {
            AvatarView(name: name, id: id)
            VStack(alignment: .leading, spacing: 1) {
                Text(name).font(.tajawal(.title3)).foregroundStyle(.primary)
                if !subtitle.isEmpty {
                    Text(subtitle).font(.tajawal(.footnote)).foregroundStyle(subtitleIsAlert ? Brand.decline : Color.secondary)
                }
            }
            Spacer()
            trailing()
        }
        .padding(.vertical, 4)
        .contentShape(Rectangle())
    }
}

/// نصوص سجل المكالمات
enum CallText {
    private static let relative: RelativeDateTimeFormatter = {
        let formatter = RelativeDateTimeFormatter()
        formatter.locale = Locale(identifier: "ar")
        formatter.unitsStyle = .full
        return formatter
    }()

    static func summary(_ record: CallRecord) -> String {
        let kind: String
        if record.outgoing { kind = record.answered ? "مكالمة صادرة" : "لم يُرد" }
        else { kind = record.answered ? "مكالمة واردة" : "مكالمة فائتة" }
        return "\(kind) · \(relative.localizedString(for: record.date, relativeTo: Date()))"
    }

    static func duration(_ seconds: Int) -> String {
        String(format: "%02d:%02d", seconds / 60, seconds % 60)
    }
}
