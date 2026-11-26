import SwiftUI

/// نافذة «جهات الاتصال»: كل الأسماء في بطاقة واحدة، مع بحث ونجمة المفضّلة وزر اتصال.
/// السحب على الاسم أو الضغط المطوّل يعرض الحذف والتعديل والحظر.
struct ContactsView: View {
    /// الاتصال يبدأ بعد إغلاق النافذة، لأن شاشة المكالمة تُعرض من الشاشة الرئيسية
    let onCall: (Contact) -> Void

    @EnvironmentObject private var model: AppModel
    @Environment(\.dismiss) private var dismiss
    @State private var search = ""
    @State private var renaming: Contact?
    @State private var renameText = ""
    @State private var deleting: Contact?
    @State private var blocking: Contact?
    @State private var favoritesFull = false

    private var shown: [Contact] {
        let text = search.trimmingCharacters(in: .whitespaces)
        return text.isEmpty ? model.contacts : model.contacts.filter { $0.name.localizedCaseInsensitiveContains(text) }
    }

    var body: some View {
        ZStack {
            AppBackground()
            VStack(spacing: 0) {
                HStack {
                    Text(tr("جهات الاتصال", "Contacts")).font(.tajawal(.title2, weight: .bold)).foregroundStyle(.white)
                    Spacer()
                    Button(tr("تم", "Done")) { dismiss() }
                        .font(.tajawal(.headline, weight: .medium))
                        .foregroundStyle(Brand.glow)
                }
                .padding(.horizontal, 20)
                .padding(.top, 22)
                .padding(.bottom, 12)

                HStack(spacing: 8) {
                    Image(systemName: "magnifyingglass").font(.system(size: 16)).foregroundStyle(Brand.secondaryText)
                    TextField("", text: $search, prompt: Text(tr("بحث بالاسم", "Search by name")).foregroundColor(.white.opacity(0.35)))
                        .font(.tajawal(.body))
                        .foregroundStyle(.white)
                        .autocorrectionDisabled()
                }
                .padding(.horizontal, 14)
                .padding(.vertical, 12)
                .glass(RoundedRectangle(cornerRadius: 18, style: .continuous))
                .padding(.horizontal, 16)

                if shown.isEmpty {
                    Text(tr("لا توجد نتائج", "No results"))
                        .font(.tajawal(.headline, weight: .medium))
                        .foregroundStyle(Brand.secondaryText)
                        .padding(.top, 40)
                    Spacer()
                } else {
                    list
                }
            }
        }
        .environment(\.layoutDirection, Lang.current.direction)
        .modifier(ContactAlerts(renaming: $renaming, renameText: $renameText, deleting: $deleting, blocking: $blocking))
        .alert(tr("المفضّلة ممتلئة", "Favorites are full"), isPresented: $favoritesFull) {
            Button(tr("حسنًا", "OK"), role: .cancel) {}
        } message: {
            Text(tr("تتسع المفضّلة لأربعة أشخاص. أزل النجمة عن أحدهم أولًا.", "Favorites hold four people. Remove the star from one of them first."))
        }
    }

    private var list: some View {
        List {
            Section {
                ForEach(shown) { contact in
                    row(contact)
                        .listRowBackground(Color.white.opacity(0.055))
                        .listRowSeparatorTint(.white.opacity(0.09))
                        // بلا role: .destructive حتى لا يختفي الصف قبل تأكيد الحذف
                        .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                            Button { deleting = contact } label: { Label(tr("حذف", "Delete"), systemImage: "trash") }
                                .tint(Brand.decline)
                            Button { startRenaming(contact) } label: { Label(tr("تعديل", "Edit"), systemImage: "pencil") }
                                .tint(Brand.mint)
                            Button { blocking = contact } label: { Label(tr("حظر", "Block"), systemImage: "hand.raised.fill") }
                                .tint(.gray)
                        }
                        .contextMenu {
                            Button { startRenaming(contact) } label: { Label(tr("تعديل الاسم", "Edit name"), systemImage: "pencil") }
                            Button { blocking = contact } label: { Label(tr("حظر", "Block"), systemImage: "hand.raised") }
                            Button(role: .destructive) { deleting = contact } label: { Label(tr("حذف", "Delete"), systemImage: "trash") }
                        }
                }
            }
        }
        .listStyle(.insetGrouped)
        .scrollContentBackground(.hidden)
    }

    private func row(_ contact: Contact) -> some View {
        let favorite = contact.favorite == true
        return HStack(spacing: 11) {
            Button { onCall(contact) } label: {
                HStack(spacing: 11) {
                    AvatarView(name: contact.name, id: contact.id, size: 38)
                    VStack(alignment: .leading, spacing: 1) {
                        Text(contact.name).font(.tajawal(.headline, weight: .medium)).foregroundStyle(.white).lineLimit(1)
                        let subtitle = model.subtitle(for: contact)
                        if !subtitle.isEmpty {
                            Text(subtitle).font(.tajawal(.caption)).foregroundStyle(Brand.secondaryText).lineLimit(1)
                        }
                    }
                    Spacer(minLength: 6)
                }
                .contentShape(Rectangle())
            }
            .accessibilityLabel(tr("اتصال بـ \(contact.name)", "Call \(contact.name)"))

            Button {
                if !model.toggleFavorite(contact) { favoritesFull = true }
            } label: {
                Image(systemName: favorite ? "star.fill" : "star")
                    .font(.system(size: 18))
                    .foregroundStyle(favorite ? Brand.glow : Color.white.opacity(0.3))
                    .frame(width: 34, height: 38)
            }
            .accessibilityLabel(favorite ? tr("إزالة \(contact.name) من المفضّلة", "Remove \(contact.name) from favorites")
                                         : tr("إضافة \(contact.name) إلى المفضّلة", "Add \(contact.name) to favorites"))

            Button { onCall(contact) } label: {
                Image(systemName: "phone.fill")
                    .font(.system(size: 15))
                    .foregroundStyle(Brand.glow)
                    .frame(width: 36, height: 36)
                    .glass(Circle())
            }
            .accessibilityHidden(true)
        }
        .buttonStyle(.borderless) // لكل زر في الصف ضغطته، بدل أن يُفعَّل الصف كله
        .padding(.vertical, 2)
    }

    private func startRenaming(_ contact: Contact) {
        renameText = contact.name
        renaming = contact
    }
}

/// نوافذ تأكيد جهة الاتصال: تعديل الاسم، الحذف، والحظر. تُستخدم في الشاشة الرئيسية وفي نافذة جهات الاتصال.
struct ContactAlerts: ViewModifier {
    @EnvironmentObject private var model: AppModel
    @Binding var renaming: Contact?
    @Binding var renameText: String
    @Binding var deleting: Contact?
    @Binding var blocking: Contact?

    func body(content: Content) -> some View {
        content
            .alert(tr("تعديل الاسم", "Edit name"), isPresented: present($renaming)) {
                TextField(tr("الاسم", "Name"), text: $renameText)
                Button(tr("حفظ", "Save")) {
                    if let contact = renaming { model.rename(contact, to: renameText) }
                    renaming = nil
                }
                Button(tr("إلغاء", "Cancel"), role: .cancel) { renaming = nil }
            }
            // الحذف لا يتم إلا بعد تأكيد صريح
            .alert(tr("حذف جهة الاتصال؟", "Delete contact?"), isPresented: present($deleting), presenting: deleting) { contact in
                Button(tr("حذف", "Delete"), role: .destructive) { model.contacts.removeAll { $0.id == contact.id } }
                Button(tr("إلغاء", "Cancel"), role: .cancel) {}
            } message: { contact in
                Text(tr("سيُحذف «\(contact.name)» من جهات اتصالك على هذا الجوال، ويبقى سجل المكالمات. لإعادته تحتاج إلى رابط دعوته من جديد.",
                        "“\(contact.name)” will be removed from your contacts on this phone. Call history is kept. To add them back you will need their invite link again."))
            }
            .alert(tr("حظر هذا الشخص؟", "Block this person?"), isPresented: present($blocking), presenting: blocking) { person in
                Button(tr("حظر", "Block"), role: .destructive) { model.block(id: person.id, name: person.name) }
                Button(tr("إلغاء", "Cancel"), role: .cancel) {}
            } message: { person in
                Text(tr("لن تصلك مكالمات «\(person.name)» ولا إضافاته، ولن يُبلَّغ بأنك حظرته. سيُحذف من جهات اتصالك، ويمكنك إلغاء الحظر في أي وقت من «عن التطبيق» ← «المحظورون».",
                        "You will no longer receive calls or add requests from “\(person.name)”, and they will not be told. They will be removed from your contacts. You can unblock them at any time from About > Blocked."))
            }
    }

    private func present(_ item: Binding<Contact?>) -> Binding<Bool> {
        Binding(get: { item.wrappedValue != nil }, set: { if !$0 { item.wrappedValue = nil } })
    }
}

/// صف المفضّلة في الشاشة الرئيسية: دائرة كبيرة بالحرف الأول وشارة اتصال، والاسم تحتها
struct FavoriteCell: View {
    let contact: Contact

    var body: some View {
        VStack(spacing: 6) {
            AvatarView(name: contact.name, id: contact.id, size: 62)
                .shadow(color: Brand.glow.opacity(0.18), radius: 8)
                .overlay(alignment: .bottomTrailing) {
                    Image(systemName: "phone.fill")
                        .font(.system(size: 10, weight: .semibold))
                        .foregroundStyle(Brand.ink)
                        .frame(width: 22, height: 22)
                        .background(LinearGradient(colors: [Brand.glow, Brand.mint], startPoint: .top, endPoint: .bottom), in: Circle())
                        .overlay(Circle().strokeBorder(Color(red: 0.016, green: 0.063, blue: 0.047), lineWidth: 2))
                        .offset(x: 3, y: 3)
                }
            Text(contact.name)
                .font(.tajawal(size: 13, weight: .medium))
                .foregroundStyle(.white)
                .lineLimit(1)
        }
        .frame(maxWidth: .infinity)
        .contentShape(Rectangle())
    }
}

/// زر زجاجي يفتح نافذة جهات الاتصال: صور مصغّرة متراكبة، العنوان والعدد، وسهم
struct AllContactsButton: View {
    let contacts: [Contact]

    private var countText: String {
        let count = contacts.count
        if Lang.current == .en { return count == 1 ? "1 person" : "\(count) people" }
        switch count {
        case 1: return "شخص واحد"
        case 2: return "شخصان"
        case 3...10: return "\(count) أشخاص"
        default: return "\(count) شخصًا"
        }
    }

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: 26, style: .continuous)
        let edge = Color(red: 0.039, green: 0.086, blue: 0.071)
        return HStack(spacing: 14) {
            HStack(spacing: -11) {
                ForEach(Array(contacts.prefix(3).enumerated()), id: \.element.id) { index, contact in
                    AvatarView(name: contact.name, id: contact.id, size: 32)
                        .overlay(Circle().strokeBorder(edge, lineWidth: 2))
                        .zIndex(Double(3 - index))
                }
            }
            VStack(alignment: .leading, spacing: 1) {
                Text(tr("جهات الاتصال", "Contacts")).font(.tajawal(.headline, weight: .bold)).foregroundStyle(.white).lineLimit(1)
                Text(countText).font(.tajawal(.caption)).foregroundStyle(Brand.secondaryText).lineLimit(1)
            }
            Spacer(minLength: 6)
            Image(systemName: "chevron.forward")
                .font(.system(size: 14, weight: .semibold))
                .foregroundStyle(Brand.glow)
                .frame(width: 34, height: 34)
                .glass(Circle())
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 14)
        .background {
            ZStack {
                shape.fill(LinearGradient(colors: [Color(red: 0.086, green: 0.173, blue: 0.141), Color(red: 0.027, green: 0.063, blue: 0.051)],
                                          startPoint: .topLeading, endPoint: .bottomTrailing))
                // لمعة خفيفة من الأعلى
                shape.fill(LinearGradient(colors: [.white.opacity(0.08), .clear], startPoint: .top, endPoint: .center))
            }
        }
        // حافة مضيئة تخفت في الوسط
        .overlay(shape.strokeBorder(
            LinearGradient(stops: [.init(color: Color(red: 0.482, green: 1.0, blue: 0.788).opacity(0.75), location: 0),
                                   .init(color: Brand.glow.opacity(0.12), location: 0.4),
                                   .init(color: Brand.glow.opacity(0.08), location: 0.62),
                                   .init(color: Color(red: 0.482, green: 1.0, blue: 0.788).opacity(0.5), location: 1)],
                           startPoint: .topLeading, endPoint: .bottomTrailing), lineWidth: 1))
        .shadow(color: Brand.mint.opacity(0.18), radius: 14, y: 6)
        .contentShape(shape)
    }
}
