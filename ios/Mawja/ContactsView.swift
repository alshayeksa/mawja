import SwiftUI

/// نافذة «جهات الاتصال»: كل الأسماء في بطاقة واحدة، مع بحث ونجمة المفضّلة وزر اتصال.
/// السحب على الاسم أو الضغط المطوّل يعرض الحذف والتعديل والحظر.
struct ContactsView: View {
    /// الاتصال يبدأ بعد إغلاق النافذة، لأن شاشة المكالمة تُعرض من الشاشة الرئيسية
    let onCall: (Contact) -> Void
    /// فتح المحادثة، وهي أيضًا تُعرض من الشاشة الرئيسية بعد إغلاق النافذة
    let onMessage: (Contact) -> Void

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
                    Text(tr("جهات الاتصال", "Contacts")).font(.tajawal(.title2, weight: .bold)).foregroundStyle(Brand.text)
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
                    TextField("", text: $search, prompt: Text(tr("بحث بالاسم", "Search by name")).foregroundColor(Brand.text.opacity(0.35)))
                        .font(.tajawal(.body))
                        .foregroundStyle(Brand.text)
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
        .onAppear { model.watchingAllContacts = true }
        .onDisappear { model.watchingAllContacts = false }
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
                        .listRowBackground(Brand.text.opacity(0.055))
                        .listRowSeparatorTint(Brand.text.opacity(0.09))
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
                    // المتاح للحديث: حلقة خضراء حول الصورة و«متاح الآن» مكان السطر الصغير
                    let available = model.isAvailable(contact)
                    AvatarView(name: contact.name, id: contact.id, size: 38)
                        .overlay {
                            if available { Circle().strokeBorder(Brand.glow, lineWidth: 2).padding(-4) }
                        }
                        .shadow(color: Brand.glow.opacity(available ? 0.5 : 0), radius: 7)
                        .padding(.horizontal, 4)
                    VStack(alignment: .leading, spacing: 1) {
                        Text(contact.name).font(.tajawal(.headline, weight: .medium)).foregroundStyle(Brand.text).lineLimit(1)
                        let subtitle = model.subtitle(for: contact)
                        if available {
                            Text(tr("متاح الآن", "Available")).font(.tajawal(.caption, weight: .bold)).foregroundStyle(Brand.glow).lineLimit(1)
                        } else if !subtitle.isEmpty {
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
                    .foregroundStyle(favorite ? Brand.glow : Brand.text.opacity(0.3))
                    .frame(width: 28, height: 38)
            }
            .accessibilityLabel(favorite ? tr("إزالة \(contact.name) من المفضّلة", "Remove \(contact.name) from favorites")
                                         : tr("إضافة \(contact.name) إلى المفضّلة", "Add \(contact.name) to favorites"))

            Button { onMessage(contact) } label: {
                Image(systemName: "bubble.left.fill")
                    .font(.system(size: 14))
                    .foregroundStyle(Brand.glow)
                    .frame(width: 36, height: 36)
                    .glass(Circle())
            }
            .accessibilityLabel(tr("مراسلة \(contact.name)", "Message \(contact.name)"))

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
                Text(tr("لن تصلك مكالمات «\(person.name)» ولا إضافاته، ولن يُبلَّغ بأنك حظرته. سيُحذف من جهات اتصالك، ويمكنك إلغاء الحظر في أي وقت من «الإعدادات» ← «المحظورون».",
                        "You will no longer receive calls or add requests from “\(person.name)”, and they will not be told. They will be removed from your contacts. You can unblock them at any time from Settings > Blocked."))
            }
    }

    private func present(_ item: Binding<Contact?>) -> Binding<Bool> {
        Binding(get: { item.wrappedValue != nil }, set: { if !$0 { item.wrappedValue = nil } })
    }
}

/// صف المفضّلة في الشاشة الرئيسية: دائرة كبيرة بالحرف الأول وشارة اتصال، والاسم تحتها.
/// من هو «متاح للحديث» تحيط به حلقة خضراء مضيئة وتحت اسمه «متاح الآن».
struct FavoriteCell: View {
    let contact: Contact
    var available = false

    var body: some View {
        VStack(spacing: available ? 3 : 6) {
            AvatarView(name: contact.name, id: contact.id, size: 62)
                .shadow(color: Brand.glow.opacity(available ? 0.5 : 0.18), radius: available ? 12 : 8)
                .overlay {
                    if available { Circle().strokeBorder(Brand.glow, lineWidth: 2.5).padding(-6) }
                }
                .overlay(alignment: .bottomTrailing) {
                    Image(systemName: "phone.fill")
                        .font(.system(size: 10, weight: .semibold))
                        .foregroundStyle(Brand.ink)
                        .frame(width: 22, height: 22)
                        .background(LinearGradient(colors: [Brand.glow, Brand.mint], startPoint: .top, endPoint: .bottom), in: Circle())
                        .overlay(Circle().strokeBorder(Brand.tone(0.016, 0.063, 0.047), lineWidth: 2))
                        .offset(x: 3, y: 3)
                }
                .padding(.top, 6) // مكان الحلقة
                .padding(.bottom, available ? 5 : 0)
            Text(contact.name)
                .font(.tajawal(size: 13, weight: .medium))
                .foregroundStyle(Brand.text)
                .lineLimit(1)
            if available {
                Text(tr("متاح الآن", "Available"))
                    .font(.tajawal(size: 11, weight: .bold))
                    .foregroundStyle(Brand.glow)
                    .lineLimit(1)
            }
        }
        .frame(maxWidth: .infinity)
        .contentShape(Rectangle())
    }
}

/// البطاقة الزجاجية الفخمة: تدرّج داكن، لمعة من الأعلى، وحافة مضيئة تخفت في الوسط. lit = أخضر مضيء (الحالة مفعّلة).
struct PremiumGlass: ViewModifier {
    var lit = false

    func body(content: Content) -> some View {
        let shape = RoundedRectangle(cornerRadius: 26, style: .continuous)
        let bright = Brand.tone(0.482, 1.0, 0.788)
        return content
            .padding(.horizontal, 16)
            .padding(.vertical, 13)
            .background {
                ZStack {
                    shape.fill(LinearGradient(
                        colors: lit ? [Brand.tone(0.361, 0.961, 0.722), Brand.tone(0.122, 0.659, 0.486)]
                                    : [Brand.tone(0.086, 0.173, 0.141), Brand.tone(0.027, 0.063, 0.051)],
                        startPoint: .topLeading, endPoint: .bottomTrailing))
                    shape.fill(LinearGradient(colors: [.white.opacity(lit ? 0.25 : 0.08), .clear], startPoint: .top, endPoint: .center))
                }
            }
            .overlay(shape.strokeBorder(
                LinearGradient(stops: lit ? [.init(color: .white.opacity(0.85), location: 0), .init(color: Brand.mint, location: 1)]
                                          : [.init(color: bright.opacity(0.75), location: 0),
                                             .init(color: Brand.glow.opacity(0.12), location: 0.4),
                                             .init(color: Brand.glow.opacity(0.08), location: 0.62),
                                             .init(color: bright.opacity(0.5), location: 1)],
                               startPoint: .topLeading, endPoint: .bottomTrailing), lineWidth: 1))
            .shadow(color: lit ? Brand.glow.opacity(0.5) : Brand.mint.opacity(0.18), radius: 14, y: lit ? 0 : 6)
            .contentShape(shape)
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
        let edge = Brand.tone(0.039, 0.086, 0.071)
        return HStack(spacing: 14) {
            HStack(spacing: -11) {
                ForEach(Array(contacts.prefix(3).enumerated()), id: \.element.id) { index, contact in
                    AvatarView(name: contact.name, id: contact.id, size: 32)
                        .overlay(Circle().strokeBorder(edge, lineWidth: 2))
                        .zIndex(Double(3 - index))
                }
            }
            .frame(minWidth: 74, alignment: .leading) // عرض ثابت ليصطفّ العنوان مع زر «متاح للحديث»
            VStack(alignment: .leading, spacing: 1) {
                Text(tr("جهات الاتصال", "Contacts")).font(.tajawal(.headline, weight: .bold)).foregroundStyle(Brand.text).lineLimit(1)
                Text(countText).font(.tajawal(.caption)).foregroundStyle(Brand.secondaryText).lineLimit(1)
            }
            Spacer(minLength: 6)
            Image(systemName: "chevron.forward")
                .font(.system(size: 14, weight: .semibold))
                .foregroundStyle(Brand.glow)
                .frame(width: 34, height: 34)
                .glass(Circle())
        }
        .modifier(PremiumGlass())
    }
}

/// زر «متاح للحديث» تحت زر جهات الاتصال: ضغطة تشغّله نصف ساعة، وأخرى تطفئه. علامة i تشرح الميزة.
struct AvailableCard: View {
    let until: Date?
    let onToggle: () -> Void
    let onInfo: () -> Void

    var body: some View {
        // يُعاد الرسم كل 20 ثانية ليتحدّث الوقت الباقي
        TimelineView(.periodic(from: Date(), by: 20)) { context in
            let isOn = (until ?? .distantPast) > context.date
            HStack(spacing: 14) {
                Button(action: onToggle) {
                    HStack(spacing: 14) {
                        Circle()
                            .fill(isOn ? Brand.ink : Brand.glow.opacity(0.10))
                            .frame(width: 38, height: 38)
                            .overlay {
                                if isOn {
                                    Circle().fill(Brand.glow).frame(width: 13, height: 13).shadow(color: Brand.glow, radius: 5)
                                } else {
                                    Circle().strokeBorder(Brand.glow, lineWidth: 1.5).frame(width: 13, height: 13)
                                }
                            }
                            .overlay { if !isOn { Circle().strokeBorder(Brand.glow.opacity(0.22), lineWidth: 1) } }
                            .frame(minWidth: 74)
                        VStack(alignment: .leading, spacing: 1) {
                            Text(tr("متاح للحديث", "Available to talk"))
                                .font(.tajawal(.headline, weight: .bold))
                                .foregroundStyle(isOn ? Brand.ink : Brand.text)
                                .lineLimit(1)
                            Text(isOn ? Self.remaining(until: until ?? context.date, now: context.date) : tr("لنصف ساعة", "For half an hour"))
                                .font(.tajawal(.caption))
                                .foregroundStyle(isOn ? Brand.ink.opacity(0.75) : Brand.secondaryText)
                                .lineLimit(1)
                        }
                        Spacer(minLength: 6)
                    }
                    .contentShape(Rectangle())
                }
                .accessibilityLabel(tr("متاح للحديث", "Available to talk"))
                .accessibilityValue(isOn ? tr("مفعّل", "On") : tr("متوقف", "Off"))
                Button(action: onInfo) {
                    Image(systemName: "info.circle")
                        .font(.system(size: 20))
                        .foregroundStyle(isOn ? Brand.ink.opacity(0.7) : Brand.text.opacity(0.5))
                        .frame(width: 34, height: 34)
                }
                .accessibilityLabel(tr("شرح «متاح للحديث»", "About “Available to talk”"))
            }
            .buttonStyle(.borderless) // للزر ولعلامة i ضغطتان مستقلتان
            .modifier(PremiumGlass(lit: isOn))
        }
    }

    static func remaining(until: Date, now: Date) -> String {
        let minutes = max(1, Int((until.timeIntervalSince(now) / 60).rounded(.up)))
        if Lang.current == .en { return minutes == 1 ? "1 minute left" : "\(minutes) minutes left" }
        switch minutes {
        case 1: return "باقي دقيقة واحدة"
        case 2: return "باقي دقيقتان"
        case 3...10: return "باقي \(minutes) دقائق"
        default: return "باقي \(minutes) دقيقة"
        }
    }
}

/// نافذة شرح «متاح للحديث»
struct AvailableInfoView: View {
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        ZStack {
            AppBackground()
            VStack(alignment: .leading, spacing: 0) {
                Text(tr("متاح للحديث", "Available to talk"))
                    .font(.tajawal(.title2, weight: .bold))
                    .foregroundStyle(Brand.text)
                Text(tr("أخبر أصدقاءك أنك فاضٍ الآن، ليتصلوا بك دون خوف من إزعاجك.",
                        "Let your friends know you are free right now, so they can call without worrying about disturbing you."))
                    .font(.tajawal(.subheadline))
                    .foregroundStyle(Brand.secondaryText)
                    .padding(.top, 4)
                point(tr("نصف ساعة ثم ينطفئ وحده", "Half an hour, then it turns off"),
                      tr("ويمكنك إطفاؤه قبلها بضغطة.", "You can turn it off sooner with one tap."))
                point(tr("يراك من أضافك إلى جهات اتصاله", "Seen by people who have you in their contacts"),
                      tr("بحلقة خضراء حول صورتك. المحظورون لا يرونك.", "As a green ring around your picture. Blocked people never see it."))
                point(tr("بلا إشعارات", "No notifications"),
                      tr("لا يُرسل تنبيه لأحد. من يفتح موجة يرى من هو متاح.", "Nobody gets an alert. Whoever opens Mawja sees who is available."))
                Spacer(minLength: 18)
                Button(tr("شكرًا على التوضيح", "Thanks for the explanation")) { dismiss() }
                    .buttonStyle(PrimaryButtonStyle())
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 22)
            .padding(.top, 30)
            .padding(.bottom, 20)
        }
        .environment(\.layoutDirection, Lang.current.direction)
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
    }

    private func point(_ title: String, _ text: String) -> some View {
        HStack(alignment: .top, spacing: 10) {
            Circle().fill(Brand.glow).frame(width: 8, height: 8).padding(.top, 8)
            VStack(alignment: .leading, spacing: 1) {
                Text(title).font(.tajawal(.callout, weight: .bold)).foregroundStyle(Brand.text)
                Text(text).font(.tajawal(.footnote)).foregroundStyle(Brand.secondaryText)
            }
        }
        .padding(.top, 14)
    }
}

/// «الجديد»: تظهر مرة واحدة بعد التحديث (AppModel.whatsNewPending)
struct WhatsNewView: View {
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        ZStack {
            AppBackground()
            VStack(spacing: 0) {
                ScrollView {
                    VStack(alignment: .leading, spacing: 20) {
                        Text(tr("الجديد في موجة", "What’s new in Mawja"))
                            .font(.tajawal(.title, weight: .bold))
                            .foregroundStyle(Brand.text)
                            .padding(.bottom, 2)
                        if Config.video.enabled {
                            item("video.fill", tr("مكالمات الفيديو", "Video calls"),
                                 tr("أثناء المكالمة اضغط «الكاميرا» ليراك الطرف الآخر. تبدأ كل مكالمة صوتية، ولا تعمل كاميرتك إلا بضغطتك. يلزم أن يكون تطبيقه محدّثًا أيضًا.", "During a call, tap “Camera” so they can see you. Every call starts as audio, and your camera only turns on when you tap it. They need the latest version too."))
                        }
                        item("arrow.uturn.backward", tr("ضغطت بالخطأ؟", "Tapped by mistake?"),
                             tr("أنهِ الاتصال خلال ثانيتين، فلا يرن جوال الطرف الآخر ولا تصله مكالمة فائتة.", "End the call within two seconds and their phone never rings or shows a missed call."))
                        item("wifi", tr("مكالمات أكثر ثباتًا", "Steadier calls"),
                             tr("تستمر المكالمة عند انتقالك بين Wi‑Fi وبيانات الجوال.", "Your call keeps going when you move between Wi‑Fi and mobile data."))
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.top, 32)
                }
                Button(tr("حسنًا", "Got it")) { dismiss() }
                    .buttonStyle(PrimaryButtonStyle())
                    .padding(.vertical, 18)
            }
            .padding(.horizontal, 22)
        }
        .environment(\.layoutDirection, Lang.current.direction)
        .presentationDetents([.fraction(0.72), .large])
        .presentationDragIndicator(.visible)
    }

    private func item(_ icon: String, _ title: String, _ text: String) -> some View {
        HStack(alignment: .top, spacing: 14) {
            Image(systemName: icon)
                .font(.system(size: 18, weight: .medium))
                .foregroundStyle(Brand.glow)
                .frame(width: 44, height: 44)
                .glass(Circle())
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.tajawal(.headline, weight: .bold)).foregroundStyle(Brand.text)
                Text(text).font(.tajawal(.subheadline)).foregroundStyle(Brand.secondaryText)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .accessibilityElement(children: .combine)
    }
}
