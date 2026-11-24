import CoreImage.CIFilterBuiltins
import SwiftUI

/// الشاشة الرئيسية: جهات الاتصال (اتصال بضغطة)، ورابطي الشخصي، وإضافة جهة اتصال.
struct HomeView: View {
    @EnvironmentObject private var model: AppModel
    @State private var showMyLink = false
    @State private var showAdd = false

    var body: some View {
        NavigationStack {
            List {
                if model.contacts.isEmpty {
                    Section {
                        VStack(alignment: .leading, spacing: 8) {
                            Text("لا توجد جهات اتصال بعد").font(.tajawal(.headline, weight: .medium))
                            Text("شارك رابطك مع من تريد، أو أضف رابط شخص آخر. بعدها يكون الاتصال بضغطة واحدة.")
                                .font(.tajawal(.subheadline)).foregroundStyle(.secondary)
                        }
                        .padding(.vertical, 6)
                    }
                } else {
                    Section("جهات الاتصال") {
                        ForEach(model.contacts) { contact in
                            Button { model.call(contact) } label: {
                                HStack {
                                    Image(systemName: "person.circle.fill").font(.title2).foregroundStyle(.secondary)
                                    Text(contact.name).foregroundStyle(.primary)
                                    Spacer()
                                    Image(systemName: "phone.fill").foregroundStyle(.green)
                                }
                            }
                            .accessibilityLabel("اتصال بـ \(contact.name)")
                        }
                        .onDelete { model.contacts.remove(atOffsets: $0) }
                    }
                }

                Section {
                    Button { showMyLink = true } label: { Label("رابطي الشخصي", systemImage: "qrcode") }
                    Button { showAdd = true } label: { Label("إضافة جهة اتصال", systemImage: "person.badge.plus") }
                }

                Section {
                    HStack(spacing: 8) {
                        Circle().fill(statusColor).frame(width: 10, height: 10)
                        Text(statusText).font(.tajawal(.footnote)).foregroundStyle(.secondary)
                    }
                } footer: {
                    Text("الصوت مباشر بين الجوالين ولا يمر بأي خادم. تصلك الدعوات ما دام التطبيق مفتوحًا.")
                }
            }
            .navigationTitle("موجة")
            .sheet(isPresented: $showMyLink) { MyLinkView() }
            .sheet(isPresented: $showAdd) { AddContactView(prefilledID: nil) }
            .sheet(item: pendingContact) { item in AddContactView(prefilledID: item.id) }
            .fullScreenCover(item: $model.incoming) { invite in IncomingCallView(invite: invite) }
            .fullScreenCover(isPresented: callBinding) {
                if let call = model.call { CallView(call: call) }
            }
            .alert("تنبيه", isPresented: noticeBinding) {
                Button("حسنًا", role: .cancel) {}
            } message: {
                Text(model.notice ?? "")
            }
        }
    }

    private var statusColor: Color {
        switch model.channelState {
        case .online: return .green
        case .connecting: return .orange
        case .offline: return .red
        }
    }

    private var statusText: String {
        switch model.channelState {
        case .online: return "متصل بالخادم وجاهز لاستقبال الدعوات"
        case .connecting: return "جاري الاتصال بالخادم…"
        case .offline: return "غير متصل بالخادم"
        }
    }

    private var callBinding: Binding<Bool> {
        Binding(get: { model.call != nil }, set: { if !$0 { model.endCall() } })
    }

    private var noticeBinding: Binding<Bool> {
        Binding(get: { model.notice != nil }, set: { if !$0 { model.notice = nil } })
    }

    private var pendingContact: Binding<PendingContact?> {
        Binding(get: { model.pendingContactID.map(PendingContact.init) }, set: { if $0 == nil { model.pendingContactID = nil } })
    }
}

private struct PendingContact: Identifiable { let id: String }

/// رابطي الشخصي: اسم العرض، رمز QR، ومشاركة الرابط.
struct MyLinkView: View {
    @EnvironmentObject private var model: AppModel
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            Form {
                Section("اسمك كما يظهر لمن تتصل به") {
                    TextField("الاسم", text: $model.displayName)
                }
                Section {
                    if let image = qrImage(model.personalLink) {
                        Image(uiImage: image)
                            .interpolation(.none)
                            .resizable()
                            .scaledToFit()
                            .frame(maxWidth: 240)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 8)
                            .accessibilityLabel("رمز QR لرابطك الشخصي")
                    }
                    ShareLink(item: model.personalLink) { Label("مشاركة الرابط", systemImage: "square.and.arrow.up") }
                    Button { UIPasteboard.general.string = model.personalLink } label: { Label("نسخ الرابط", systemImage: "doc.on.doc") }
                } footer: {
                    Text("من يحصل على هذا الرابط يستطيع الاتصال بك عندما يكون تطبيقك مفتوحًا.")
                }
            }
            .navigationTitle("رابطي الشخصي")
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

/// إضافة جهة اتصال بلصق رابطها الشخصي، أو بعد فتح الرابط في التطبيق.
struct AddContactView: View {
    @EnvironmentObject private var model: AppModel
    @Environment(\.dismiss) private var dismiss
    let prefilledID: String?
    @State private var link = ""
    @State private var name = ""
    @State private var invalid = false

    var body: some View {
        NavigationStack {
            Form {
                Section("الاسم") {
                    TextField("مثال: خالد", text: $name)
                }
                if prefilledID == nil {
                    Section {
                        TextField("https://call.alshaye.ai/u/…", text: $link, axis: .vertical)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                            .environment(\.layoutDirection, .leftToRight)
                        Button("لصق من الحافظة") { link = UIPasteboard.general.string ?? link }
                    } header: {
                        Text("الرابط الشخصي")
                    } footer: {
                        if invalid { Text("الرابط غير صالح. الصق الرابط الشخصي كاملًا.").foregroundStyle(.red) }
                    }
                }
            }
            .navigationTitle("إضافة جهة اتصال")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("إلغاء") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("حفظ") {
                        if model.addContact(linkOrID: prefilledID ?? link, name: name) { dismiss() } else { invalid = true }
                    }
                }
            }
        }
        .environment(\.layoutDirection, .rightToLeft)
    }
}
