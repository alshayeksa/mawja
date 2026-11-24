import CoreImage.CIFilterBuiltins
import SwiftUI

/// دعوة صديق: اسمك، مشاركة رابطك، ورمز QR.
struct InviteView: View {
    @EnvironmentObject private var model: AppModel
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("اسمك", text: $model.displayName)
                } header: {
                    Text("اسمك كما يظهر لأصدقائك")
                }
                Section {
                    ShareLink(item: model.personalLink) { Label("مشاركة رابط الدعوة", systemImage: "square.and.arrow.up") }
                    Button { UIPasteboard.general.string = model.personalLink } label: { Label("نسخ الرابط", systemImage: "doc.on.doc") }
                } footer: {
                    Text("من يضغط الرابط يُضاف عندك وتُضاف عنده، ثم يكون الاتصال بضغطة واحدة.")
                }
                Section("أو امسح الرمز بكاميرا الآيفون الآخر") {
                    if let image = qrImage(model.personalLink) {
                        Image(uiImage: image)
                            .interpolation(.none)
                            .resizable()
                            .scaledToFit()
                            .frame(maxWidth: 220)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 8)
                            .accessibilityLabel("رمز QR لرابط الدعوة")
                    }
                }
            }
            .navigationTitle("دعوة صديق")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("تم") { dismiss() } } }
        }
        .environment(\.layoutDirection, .rightToLeft)
    }

    private func qrImage(_ text: String) -> UIImage? {
        let filter = CIFilter.qrCodeGenerator()
        filter.message = Data(text.utf8)
        guard let output = filter.outputImage?.transformed(by: CGAffineTransform(scaleX: 10, y: 10)),
              let cgImage = CIContext().createCGImage(output, from: output.extent) else { return nil }
        return UIImage(cgImage: cgImage)
    }
}

/// إضافة برابط منسوخ: يلصق المستخدم رابط صديقه ثم تظهر بطاقة الإضافة.
struct PasteLinkView: View {
    @EnvironmentObject private var model: AppModel
    @Environment(\.dismiss) private var dismiss
    @State private var link = ""
    @State private var invalid = false

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("https://mawja.alshaye.ai/u/…", text: $link, axis: .vertical)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .environment(\.layoutDirection, .leftToRight)
                    Button("لصق من الحافظة") { link = UIPasteboard.general.string ?? link }
                } header: {
                    Text("رابط صديقك")
                } footer: {
                    if invalid { Text("الرابط غير صالح. الصق رابط الدعوة كاملًا.").foregroundStyle(.red) }
                }
            }
            .navigationTitle("إضافة برابط")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("إلغاء") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("متابعة") {
                        guard let parsed = Config.parseLink(link), parsed.id != model.identity.id else { invalid = true; return }
                        let text = link
                        dismiss()
                        // ننتظر إغلاق هذه النافذة قبل فتح بطاقة الإضافة
                        Task { @MainActor in
                            try? await Task.sleep(nanoseconds: 500_000_000)
                            model.openLink(text)
                        }
                    }
                }
            }
        }
        .environment(\.layoutDirection, .rightToLeft)
    }
}

/// بطاقة الإضافة بضغطة: تظهر عند فتح رابط دعوة في التطبيق.
struct AddContactCard: View {
    @EnvironmentObject private var model: AppModel
    let pending: PendingContact
    @State private var name: String
    @State private var myName = ""

    init(pending: PendingContact) {
        self.pending = pending
        _name = State(initialValue: pending.name)
    }

    var body: some View {
        VStack(spacing: 10) {
            AvatarView(name: name.isEmpty ? "؟" : name, id: pending.id, size: 84, color: Brand.green)
                .padding(.top, 28)
            TextField("اسم جهة الاتصال", text: $name)
                .font(.tajawal(size: 30, weight: .light))
                .multilineTextAlignment(.center)
            Text("يدعوك للتواصل عبر موجة.")
                .font(.tajawal(.subheadline))
                .foregroundStyle(.secondary)
            if model.displayName.isEmpty {
                TextField("اسمك كما سيظهر عنده", text: $myName)
                    .multilineTextAlignment(.center)
                    .padding(12)
                    .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 12))
                    .padding(.top, 6)
            } else {
                Text("ستظهر عنده باسمك «\(model.displayName)».")
                    .font(.tajawal(.subheadline))
                    .foregroundStyle(.secondary)
            }
            Spacer(minLength: 12)
            Button {
                if model.displayName.isEmpty { model.displayName = Config.cleanName(myName) }
                model.confirmAdd(pending, name: name)
            } label: {
                Text("إضافة").font(.tajawal(.headline, weight: .medium)).frame(maxWidth: .infinity).padding(.vertical, 6)
            }
            .buttonStyle(.borderedProminent)
            .controlSize(.large)
            Button("ليس الآن") { model.pendingContact = nil }
                .foregroundStyle(.secondary)
                .padding(.bottom, 12)
        }
        .padding(.horizontal, 24)
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
        .environment(\.layoutDirection, .rightToLeft)
    }
}

/// عن التطبيق: الشعار، الجملة الدعائية، المطوّر، والموقع.
struct AboutView: View {
    @Environment(\.dismiss) private var dismiss

    private var version: String {
        let info = Bundle.main.infoDictionary
        let short = info?["CFBundleShortVersionString"] as? String ?? ""
        let build = info?["CFBundleVersion"] as? String ?? ""
        return "الإصدار \(short) (\(build))"
    }

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                LogoView(size: 112)
                    .shadow(color: Brand.green.opacity(0.28), radius: 18, y: 10)
                    .padding(.top, 24)
                Text("موجة").font(.tajawal(size: 44, weight: .light)).padding(.top, 12)
                Text("MAWJA")
                    .font(.tajawal(.caption))
                    .tracking(6)
                    .foregroundStyle(.secondary)
                    .environment(\.layoutDirection, .leftToRight)
                Text("صوتك يصل مباشرة")
                    .font(.tajawal(.title3, weight: .medium))
                    .foregroundStyle(Brand.green)
                    .padding(.top, 18)
                Text("مكالمات صوتية بين جوالك وجوال من تحب،\nبلا وسيط وبلا تسجيل.")
                    .font(.tajawal(.subheadline))
                    .foregroundStyle(.secondary)
                    .multilineTextAlignment(.center)
                    .padding(.top, 4)
                Rectangle().fill(Color(.separator)).frame(width: 46, height: 1).padding(.vertical, 20)
                VStack(spacing: 2) {
                    Text("BY").font(.tajawal(.caption)).tracking(1).foregroundStyle(.secondary)
                    Text("Shaye Alshaye").font(.tajawal(.title2, weight: .medium))
                    Text("Developer & AI Expert").font(.tajawal(.subheadline)).foregroundStyle(.secondary)
                }
                .environment(\.layoutDirection, .leftToRight)
                Link(destination: Config.developerSite) {
                    Text("alshaye.ai")
                        .font(.tajawal(.callout))
                        .padding(.horizontal, 22)
                        .padding(.vertical, 7)
                        .overlay(Capsule().stroke(Brand.green, lineWidth: 1))
                }
                .padding(.top, 14)
                Spacer()
                Text(version).font(.tajawal(.caption)).foregroundStyle(.tertiary).padding(.bottom, 18)
            }
            .frame(maxWidth: .infinity)
            .padding(.horizontal, 28)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("تم") { dismiss() } } }
        }
        .environment(\.layoutDirection, .rightToLeft)
    }
}

/// تحديث إلزامي: يغطي التطبيق كله، وفيه زر التحديث فقط.
struct UpdateRequiredView: View {
    @EnvironmentObject private var model: AppModel

    var body: some View {
        VStack(spacing: 12) {
            Spacer()
            LogoView(size: 104)
            Text("يتوفر تحديث ضروري").font(.tajawal(.title, weight: .light)).padding(.top, 10)
            Text("حدّث موجة لتستمر المكالمات بالعمل مع أصدقائك.")
                .font(.tajawal(.subheadline))
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
            Spacer()
            if let url = model.requiredUpdate {
                Link(destination: url) {
                    Text("تحديث")
                        .font(.tajawal(.headline, weight: .medium))
                        .foregroundStyle(.white)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 15)
                        .background(Brand.green, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                }
            }
        }
        .padding(28)
        .interactiveDismissDisabled()
        .environment(\.layoutDirection, .rightToLeft)
    }
}
