import AppIntents
import SwiftUI
import WidgetKit

// ودجت موجة للشاشة الرئيسية: ضغطة تفتح التطبيق وتتصل بجهة الاتصال مباشرة.
// - «اتصال سريع» (صغير): جهة اتصال واحدة يختارها المستخدم من «تعديل الودجت».
// - «جهات الاتصال» (متوسط): حتى أربع جهات اتصال يختارها المستخدم. قبل الاختيار تظهر أول أربع.
// البيانات يكتبها التطبيق في WidgetShare. الودجت لا يتصل بالشبكة ولا يقرأ هوية الجهاز.

@main
struct MawjaWidgets: WidgetBundle {
    var body: some Widget {
        QuickCallWidget()
        ContactsWidget()
    }
}

// MARK: اختيار جهة الاتصال

struct ContactEntity: AppEntity {
    let id: String
    let name: String

    static var typeDisplayRepresentation: TypeDisplayRepresentation = "Contact"
    static var defaultQuery = ContactQuery()
    var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(name)") }
}

struct ContactQuery: EntityQuery {
    func entities(for identifiers: [String]) async throws -> [ContactEntity] {
        all().filter { identifiers.contains($0.id) }
    }

    func suggestedEntities() async throws -> [ContactEntity] { all() }

    func defaultResult() async -> ContactEntity? { all().first }

    private func all() -> [ContactEntity] {
        (WidgetShare.read()?.contacts ?? []).map { ContactEntity(id: $0.id, name: $0.name) }
    }
}

struct SelectContactIntent: WidgetConfigurationIntent {
    static var title: LocalizedStringResource = "Quick Call"
    static var description = IntentDescription("Choose who this widget calls.")

    @Parameter(title: "Contact")
    var contact: ContactEntity?
}

struct SelectContactsIntent: WidgetConfigurationIntent {
    static var title: LocalizedStringResource = "Contacts"
    static var description = IntentDescription("Choose up to four people to call.")

    @Parameter(title: "Contacts", size: 4)
    var contacts: [ContactEntity]?
}

// MARK: البيانات

struct CallEntry: TimelineEntry {
    let date: Date
    let arabic: Bool
    let token: String
    let contacts: [WidgetShare.Item]

    static let sample = CallEntry(date: Date(), arabic: true, token: "", contacts: [WidgetShare.Item(id: "sample", name: "سارة")])

    func url(for contact: WidgetShare.Item) -> URL? {
        token.isEmpty ? nil : WidgetShare.callURL(id: contact.id, token: token)
    }

    func text(_ ar: String, _ en: String) -> String { arabic ? ar : en }
}

/// chosen: ما اختاره المستخدم بترتيبه. nil أو فارغ يعني لم يختر بعد، فتظهر أول جهات الاتصال.
private func entry(choosing chosen: [String]?, limit: Int) -> CallEntry {
    guard let payload = WidgetShare.read() else {
        let arabic = (Locale.preferredLanguages.first ?? "en").lowercased().hasPrefix("ar")
        return CallEntry(date: Date(), arabic: arabic, token: "", contacts: [])
    }
    let contacts: [WidgetShare.Item]
    if let chosen, !chosen.isEmpty {
        // جهة اتصال حُذفت من التطبيق لا تُستبدل بغيرها: تختفي من الودجت حتى يُختار غيرها
        contacts = Array(chosen.compactMap { id in payload.contacts.first { $0.id == id } }.prefix(limit))
    } else {
        contacts = Array(payload.contacts.prefix(limit))
    }
    return CallEntry(date: Date(), arabic: payload.lang == "ar", token: payload.token, contacts: contacts)
}

struct QuickCallProvider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> CallEntry { .sample }

    func snapshot(for configuration: SelectContactIntent, in context: Context) async -> CallEntry {
        let current = entry(choosing: configuration.contact.map { [$0.id] }, limit: 1)
        return current.contacts.isEmpty && context.isPreview ? .sample : current
    }

    func timeline(for configuration: SelectContactIntent, in context: Context) async -> Timeline<CallEntry> {
        // التطبيق يطلب إعادة الرسم عند كل تغيير في جهات الاتصال، فلا حاجة لتحديث دوري
        Timeline(entries: [entry(choosing: configuration.contact.map { [$0.id] }, limit: 1)], policy: .never)
    }
}

struct ContactsProvider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> CallEntry { .sample }

    func snapshot(for configuration: SelectContactsIntent, in context: Context) async -> CallEntry {
        let current = entry(choosing: configuration.contacts?.map(\.id), limit: 4)
        return current.contacts.isEmpty && context.isPreview ? .sample : current
    }

    func timeline(for configuration: SelectContactsIntent, in context: Context) async -> Timeline<CallEntry> {
        Timeline(entries: [entry(choosing: configuration.contacts?.map(\.id), limit: 4)], policy: .never)
    }
}

// MARK: الودجت

struct QuickCallWidget: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "ai.alshaye.mawja.quick-call", intent: SelectContactIntent.self, provider: QuickCallProvider()) { entry in
            QuickCallView(entry: entry)
        }
        .configurationDisplayName("Quick Call")
        .description("Tap to call a contact right away.")
        .supportedFamilies([.systemSmall])
    }
}

struct ContactsWidget: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "ai.alshaye.mawja.contacts", intent: SelectContactsIntent.self, provider: ContactsProvider()) { entry in
            ContactsView(entry: entry)
        }
        .configurationDisplayName("Contacts")
        .description("Call one of four contacts with one tap.")
        .supportedFamilies([.systemMedium])
    }
}

// MARK: الواجهات

private enum Brand {
    static let glow = Color(red: 0.310, green: 0.941, blue: 0.690)
    static let mint = Color(red: 0.133, green: 0.690, blue: 0.522)
    static let ink = Color(red: 0.016, green: 0.141, blue: 0.102)

    static func avatarColor(for id: String) -> Color {
        let palette: [Color] = [
            Color(red: 0.118, green: 0.557, blue: 0.424), Color(red: 0.690, green: 0.478, blue: 0.247),
            Color(red: 0.302, green: 0.498, blue: 0.710), Color(red: 0.357, green: 0.294, blue: 0.541),
            Color(red: 0.741, green: 0.380, blue: 0.431), Color(red: 0.247, green: 0.580, blue: 0.627),
        ]
        let sum = id.unicodeScalars.reduce(0) { $0 + Int($1.value) }
        return palette[sum % palette.count]
    }
}

private func tajawal(_ size: CGFloat, bold: Bool = false) -> Font {
    .custom(bold ? "Tajawal-Bold" : "Tajawal-Medium", size: size)
}

private func initial(_ name: String) -> String {
    String(name.trimmingCharacters(in: .whitespaces).prefix(1)).uppercased()
}

private struct WidgetBackground: View {
    var body: some View {
        ZStack {
            Color(red: 0.008, green: 0.020, blue: 0.016)
            RadialGradient(colors: [Color(red: 0.043, green: 0.165, blue: 0.125), .clear], center: .top, startRadius: 0, endRadius: 190)
        }
    }
}

private struct Avatar: View {
    let contact: WidgetShare.Item
    let size: CGFloat

    var body: some View {
        Text(initial(contact.name))
            .font(tajawal(size * 0.42))
            .foregroundStyle(.white)
            .frame(width: size, height: size)
            .background(Brand.avatarColor(for: contact.id), in: Circle())
    }
}

/// شارة الاتصال الخضراء فوق زاوية الصورة
private struct CallBadge: View {
    let size: CGFloat

    var body: some View {
        Image(systemName: "phone.fill")
            .font(.system(size: size * 0.5, weight: .semibold))
            .foregroundStyle(Brand.ink)
            .frame(width: size, height: size)
            .background(LinearGradient(colors: [Brand.glow, Brand.mint], startPoint: .top, endPoint: .bottom), in: Circle())
    }
}

private struct EmptyState: View {
    let entry: CallEntry

    var body: some View {
        VStack(spacing: 6) {
            Image(systemName: "person.crop.circle.badge.plus")
                .font(.system(size: 26))
                .foregroundStyle(Brand.glow)
            Text(entry.text("أضف جهة اتصال من موجة", "Add a contact in Mawja"))
                .font(tajawal(13))
                .foregroundStyle(.white.opacity(0.7))
                .multilineTextAlignment(.center)
        }
    }
}

/// شعار موجة المصغّر بزوايا أيقونة iOS
private struct BrandLogo: View {
    let size: CGFloat

    var body: some View {
        Image("WidgetLogo")
            .resizable()
            .frame(width: size, height: size)
            .clipShape(RoundedRectangle(cornerRadius: size * 0.2237, style: .continuous))
            .accessibilityHidden(true)
    }
}

struct QuickCallView: View {
    let entry: CallEntry

    var body: some View {
        Group {
            if let contact = entry.contacts.first {
                VStack(spacing: 7) {
                    Avatar(contact: contact, size: 68)
                        .overlay(alignment: .bottomTrailing) { CallBadge(size: 26).offset(x: 4, y: 4) }
                    Text(contact.name)
                        .font(tajawal(16, bold: true))
                        .foregroundStyle(.white)
                        .lineLimit(1)
                        .minimumScaleFactor(0.7)
                }
                .padding(.top, 12) // يترك مكانًا للشعار في الزاوية
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(entry.text("اتصال بـ \(contact.name)", "Call \(contact.name)"))
            } else {
                EmptyState(entry: entry)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        // في الصغير المساحة ضيقة: الشعار وحده في الزاوية بلا اسم
        .overlay(alignment: .topLeading) { BrandLogo(size: 20) }
        .environment(\.layoutDirection, entry.arabic ? .rightToLeft : .leftToRight)
        .containerBackground(for: .widget) { WidgetBackground() }
        .widgetURL(entry.contacts.first.flatMap { entry.url(for: $0) })
    }
}

struct ContactsView: View {
    let entry: CallEntry

    var body: some View {
        VStack(spacing: 10) {
            // اسم التطبيق باللغتين دائمًا: لغة الواجهة مع الشعار، والأخرى خافتة في الطرف المقابل
            HStack(spacing: 6) {
                BrandLogo(size: 18)
                Text(entry.text("موجة", "Mawja"))
                    .font(tajawal(14, bold: true))
                    .foregroundStyle(Brand.glow)
                Spacer(minLength: 6)
                Text(entry.text("MAWJA", "موجة"))
                    .font(tajawal(12))
                    .tracking(entry.arabic ? 2 : 0)
                    .foregroundStyle(.white.opacity(0.5))
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(entry.text("موجة", "Mawja"))
            if entry.contacts.isEmpty {
                EmptyState(entry: entry).frame(maxHeight: .infinity)
            } else {
                HStack(alignment: .top, spacing: 0) {
                    ForEach(entry.contacts, id: \.id) { contact in
                        if let url = entry.url(for: contact) {
                            Link(destination: url) { cell(contact) }
                        } else {
                            cell(contact)
                        }
                    }
                }
                Spacer(minLength: 0)
            }
        }
        .environment(\.layoutDirection, entry.arabic ? .rightToLeft : .leftToRight)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .containerBackground(for: .widget) { WidgetBackground() }
    }

    private func cell(_ contact: WidgetShare.Item) -> some View {
        VStack(spacing: 6) {
            Avatar(contact: contact, size: 52)
                .overlay(alignment: .bottomTrailing) { CallBadge(size: 21).offset(x: 3, y: 3) }
            // الاسم الطويل ينزل سطرين بدل أن يتقلّص
            Text(contact.name)
                .font(tajawal(13, bold: true))
                .foregroundStyle(.white)
                .multilineTextAlignment(.center)
                .lineLimit(2)
                .minimumScaleFactor(0.85)
        }
        .frame(maxWidth: .infinity)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(entry.text("اتصال بـ \(contact.name)", "Call \(contact.name)"))
    }
}
