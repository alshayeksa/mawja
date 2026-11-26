import CoreImage.CIFilterBuiltins
import SwiftUI

/// قالب النوافذ: خلفية التطبيق الداكنة، عنوان، وزر إغلاق
struct SheetScaffold<Content: View>: View {
    let title: String
    var closeTitle: String = tr("تم", "Done")
    @ViewBuilder let content: () -> Content
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        ZStack {
            AppBackground()
            VStack(spacing: 0) {
                HStack {
                    Text(title).font(.tajawal(.title3, weight: .bold)).foregroundStyle(Brand.text)
                    Spacer()
                    Button(closeTitle) { dismiss() }
                        .font(.tajawal(.headline, weight: .medium))
                        .foregroundStyle(Brand.glow)
                }
                .padding(.horizontal, 20)
                .padding(.top, 22)
                .padding(.bottom, 12)
                ScrollView {
                    content().padding(.horizontal, 16).padding(.bottom, 24)
                }
            }
        }
        .environment(\.layoutDirection, Lang.current.direction)
    }
}

/// حقل نص زجاجي
struct GlassField: View {
    let placeholder: String
    @Binding var text: String

    var body: some View {
        TextField("", text: $text, prompt: Text(placeholder).foregroundColor(Brand.text.opacity(0.35)))
            .font(.tajawal(.body))
            .foregroundStyle(Brand.text)
            .padding(.horizontal, 16)
            .padding(.vertical, 14)
            .glass(RoundedRectangle(cornerRadius: 18, style: .continuous))
    }
}

/// دعوة صديق: اسمك، مشاركة رابطك، ورمز QR.
struct InviteView: View {
    @EnvironmentObject private var model: AppModel
    @State private var nameDraft = ""
    @State private var copied = false
    @State private var nameRequired = false
    @FocusState private var nameFocused: Bool

    /// الدعوة لا تُرسل إلا باسم صالح
    private var nameValid: Bool { AppModel.isValidName(nameDraft) }

    var body: some View {
        SheetScaffold(title: tr("دعوة صديق", "Invite a friend")) {
            VStack(alignment: .leading, spacing: 10) {
                label(tr("اسمك كما يظهر لأصدقائك", "Your name as friends will see it"))
                GlassField(placeholder: tr("اسمك", "Your name"), text: $nameDraft)
                    .focused($nameFocused)
                    .onAppear { nameDraft = model.displayName }
                    .onChange(of: nameDraft) { value in
                        // نحفظ الاسم فقط إذا كان صالحًا
                        if AppModel.isValidName(value) { model.displayName = Config.cleanName(value) }
                    }

                // الزر ظاهر دائمًا؛ بلا اسم صالح يعرض رسالة بدل فتح المشاركة
                Group {
                    if nameValid {
                        ShareLink(item: model.personalLink) {
                            Label(tr("مشاركة رابط الدعوة", "Share invite link"), systemImage: "square.and.arrow.up")
                        }
                    } else {
                        Button { nameRequired = true } label: {
                            Label(tr("مشاركة رابط الدعوة", "Share invite link"), systemImage: "square.and.arrow.up")
                        }
                    }
                }
                .buttonStyle(PrimaryButtonStyle())
                .padding(.top, 10)

                Button {
                    guard nameValid else { nameRequired = true; return }
                    UIPasteboard.general.string = model.personalLink
                    copied = true
                    Task { @MainActor in
                        try? await Task.sleep(nanoseconds: 2_000_000_000)
                        copied = false
                    }
                } label: {
                    Label(copied ? tr("تم نسخ الرابط", "Link copied") : tr("نسخ الرابط", "Copy link"),
                          systemImage: copied ? "checkmark" : "doc.on.doc")
                        .font(.tajawal(.headline, weight: .medium))
                        .foregroundStyle(Brand.glow)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 14)
                        .glass(RoundedRectangle(cornerRadius: 18, style: .continuous))
                }

                Text(tr("من يضغط الرابط يُضاف عندك وتُضاف عنده، ثم يكون الاتصال بضغطة واحدة.",
                        "Whoever taps the link is added to your contacts and you to theirs. After that, calling takes one tap."))
                    .font(.tajawal(.footnote))
                    .foregroundStyle(Brand.secondaryText)

                label(tr("أو امسح الرمز بكاميرا الآيفون الآخر", "Or scan this code with the other iPhone's camera")).padding(.top, 12)
                if let image = qrImage(model.personalLink) {
                    Image(uiImage: image)
                        .interpolation(.none)
                        .resizable()
                        .scaledToFit()
                        .padding(12)
                        .background(.white, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
                        .frame(maxWidth: 220)
                        .frame(maxWidth: .infinity)
                        .accessibilityLabel(tr("رمز QR لرابط الدعوة", "QR code for the invite link"))
                }
            }
            .alert(tr("الاسم مطلوب", "Name required"), isPresented: $nameRequired) {
                Button(tr("حسنًا", "OK"), role: .cancel) { nameFocused = true }
            } message: {
                Text(tr("يُرجى إدخال اسمك (3 أحرف على الأقل) قبل إرسال الدعوة، ليعرف صديقك من يدعوه.",
                        "Please enter your name (at least 3 characters) before sending the invite, so your friend knows who is inviting them."))
            }
        }
    }

    private func label(_ text: String) -> some View {
        Text(text).font(.tajawal(.footnote)).foregroundStyle(Brand.secondaryText).padding(.horizontal, 4)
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
        SheetScaffold(title: tr("إضافة برابط", "Add by link"), closeTitle: tr("إلغاء", "Cancel")) {
            VStack(alignment: .leading, spacing: 10) {
                Text(tr("رابط صديقك", "Your friend's link")).font(.tajawal(.footnote)).foregroundStyle(Brand.secondaryText).padding(.horizontal, 4)
                GlassField(placeholder: "https://mawja.alshaye.ai/u/…", text: $link)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .environment(\.layoutDirection, .leftToRight)
                if invalid {
                    Text(tr("الرابط غير صالح. الصق رابط الدعوة كاملًا.", "This link is not valid. Paste the full invite link."))
                        .font(.tajawal(.footnote))
                        .foregroundStyle(Brand.decline)
                }
                Button { link = UIPasteboard.general.string ?? link } label: {
                    Label(tr("لصق من الحافظة", "Paste from clipboard"), systemImage: "doc.on.clipboard")
                        .font(.tajawal(.headline, weight: .medium))
                        .foregroundStyle(Brand.glow)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 14)
                        .glass(RoundedRectangle(cornerRadius: 18, style: .continuous))
                }
                Button(tr("متابعة", "Continue")) {
                    guard let parsed = Config.parseLink(link), parsed.id != model.identity.id else { invalid = true; return }
                    let text = link
                    dismiss()
                    // ننتظر إغلاق هذه النافذة قبل فتح بطاقة الإضافة
                    Task { @MainActor in
                        try? await Task.sleep(nanoseconds: 500_000_000)
                        model.openLink(text)
                    }
                }
                .buttonStyle(PrimaryButtonStyle())
                .padding(.top, 6)
            }
        }
    }
}

/// بطاقة الإضافة بضغطة: تظهر عند فتح رابط دعوة في التطبيق.
struct AddContactCard: View {
    @EnvironmentObject private var model: AppModel
    let pending: PendingContact
    @State private var name: String
    @State private var myName = ""

    /// الإضافة ترسل اسمك للطرف الآخر، فلا تتم بلا اسم صالح
    private var canAdd: Bool { !model.needsName || AppModel.isValidName(myName) }

    init(pending: PendingContact) {
        self.pending = pending
        _name = State(initialValue: pending.name)
    }

    var body: some View {
        ZStack {
            AppBackground()
            VStack(spacing: 10) {
                AvatarView(name: name.isEmpty ? "?" : name, id: pending.id, size: 84, color: Brand.green)
                    .padding(.top, 30)
                TextField("", text: $name, prompt: Text(tr("اسم جهة الاتصال", "Contact name")).foregroundColor(Brand.text.opacity(0.35)))
                    .font(.tajawal(size: 30, weight: .bold))
                    .foregroundStyle(Brand.text)
                    .multilineTextAlignment(.center)
                Text(tr("يدعوك للتواصل عبر موجة.", "invites you to connect on Mawja."))
                    .font(.tajawal(.subheadline))
                    .foregroundStyle(Brand.secondaryText)
                if model.needsName {
                    GlassField(placeholder: tr("اسمك كما سيظهر عنده (3 أحرف على الأقل)", "Your name as they will see it (at least 3 characters)"), text: $myName)
                        .multilineTextAlignment(.center)
                        .padding(.top, 6)
                } else {
                    Text(tr("ستظهر عنده باسمك «\(model.displayName)».", "You will appear to them as “\(model.displayName)”."))
                        .font(.tajawal(.subheadline))
                        .foregroundStyle(Brand.secondaryText)
                        .multilineTextAlignment(.center)
                }
                Spacer(minLength: 12)
                Button(tr("إضافة", "Add")) {
                    guard canAdd else { return }
                    if model.needsName { model.displayName = Config.cleanName(myName) }
                    model.confirmAdd(pending, name: name)
                }
                .buttonStyle(PrimaryButtonStyle())
                .disabled(!canAdd)
                .opacity(canAdd ? 1 : 0.45)
                Button(tr("ليس الآن", "Not now")) { model.pendingContact = nil }
                    .font(.tajawal(.body))
                    .foregroundStyle(Brand.secondaryText)
                    .padding(.bottom, 14)
            }
            .padding(.horizontal, 24)
        }
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
        .environment(\.layoutDirection, Lang.current.direction)
    }
}

/// عن التطبيق: الشعار، الجملة الدعائية، المطوّر، والموقع. الإعدادات في نافذة SettingsView.
struct AboutView: View {

    private var version: String {
        let info = Bundle.main.infoDictionary
        let short = info?["CFBundleShortVersionString"] as? String ?? ""
        let build = info?["CFBundleVersion"] as? String ?? ""
        return tr("الإصدار", "Version") + " \(short) (\(build))"
    }

    var body: some View {
        SheetScaffold(title: tr("عن التطبيق", "About")) {
            VStack(spacing: 0) {
                LogoView(size: 112)
                    .shadow(color: Brand.glow.opacity(0.35), radius: 22)
                    .padding(.top, 10)
                Text(AppText.appName).font(.tajawal(size: 44, weight: .bold)).foregroundStyle(Brand.text).padding(.top, 12)
                Text(tr("MAWJA", "موجة"))
                    .font(.tajawal(.caption))
                    .tracking(subtitleTracking)
                    .foregroundStyle(Brand.secondaryText)
                Text(AppText.tagline)
                    .font(.tajawal(.title3, weight: .medium))
                    .foregroundStyle(Brand.glow)
                    .padding(.top, 18)
                Text(tr("مكالمات صوتية بين جوالك وجوال من تحب،\nبلا وسيط وبلا تسجيل.",
                        "Voice calls between your phone and theirs,\nwith no middleman and no sign-up."))
                    .font(.tajawal(.subheadline))
                    .foregroundStyle(Brand.secondaryText)
                    .multilineTextAlignment(.center)
                    .padding(.top, 4)
                WaveRibbon(mirrored: Lang.current == .en, animated: false)
                    .frame(height: 70)
                    .padding(.horizontal, -16)
                    .padding(.vertical, 8)
                VStack(spacing: 2) {
                    Text(tr("تطوير", "BY")).font(.tajawal(.caption)).tracking(1).foregroundStyle(Brand.secondaryText)
                    Text(AppText.developer).font(.tajawal(.title2, weight: .bold)).foregroundStyle(Brand.text)
                    Text(AppText.developerRole).font(.tajawal(.subheadline)).foregroundStyle(Brand.secondaryText)
                }
                Link(destination: Config.developerSite) {
                    Text("alshaye.ai")
                        .font(.tajawal(.callout, weight: .medium))
                        .foregroundStyle(Brand.glow)
                        .padding(.horizontal, 24)
                        .padding(.vertical, 8)
                        .glass(Capsule())
                }
                .padding(.top, 14)
                HStack(spacing: 10) {
                    Link(tr("سياسة الخصوصية", "Privacy Policy"), destination: Config.privacyURL)
                    Text("·").foregroundStyle(Brand.secondaryText)
                    Link(tr("الدعم", "Support"), destination: Config.supportURL)
                    Text("·").foregroundStyle(Brand.secondaryText)
                    Link(tr("الشروط", "Terms"), destination: Config.termsURL)
                }
                .font(.tajawal(.subheadline))
                .foregroundStyle(Brand.glow)
                .padding(.top, 24)
                Text(version).font(.tajawal(.caption)).foregroundStyle(Brand.text.opacity(0.35)).padding(.top, 18)
            }
            .frame(maxWidth: .infinity)
        }
    }

    /// تباعد الحروف يناسب اللاتينية فقط
    private var subtitleTracking: CGFloat { Lang.current == .ar ? 6 : 0 }
}

/// الإعدادات: المظهر، نغمة الرنين، المحظورون، وحذف البيانات.
struct SettingsView: View {
    @EnvironmentObject private var model: AppModel
    @Environment(\.dismiss) private var dismiss
    @State private var confirmDelete = false
    @State private var showBlocked = false
    @State private var showRingtone = false
    @State private var showAppearance = false

    var body: some View {
        SheetScaffold(title: tr("الإعدادات", "Settings")) {
            VStack(spacing: 10) {
                row(tr("المظهر", "Appearance"), value: Appearance.accent.name, systemImage: "paintpalette.fill") { showAppearance = true }
                row(tr("نغمة الرنين", "Ringtone"), value: model.ringtone.name, systemImage: "bell.fill") { showRingtone = true }
                row(tr("المحظورون", "Blocked"), value: model.blocked.isEmpty ? "" : "\(model.blocked.count)", systemImage: "hand.raised.fill") { showBlocked = true }
                toggle(tr("نص الرسالة في الإشعار", "Message text in notifications"), systemImage: "text.bubble.fill", isOn: $model.chatPreview)
                    .padding(.top, 14)
                toggle(tr("إشعارات القراءة", "Read receipts"), systemImage: "checkmark.circle.fill", isOn: Binding(get: { model.chat.readReceipts }, set: { model.chat.readReceipts = $0 }))
                Text(tr("نص الرسالة يُفك تشفيره داخل جوالك قبل عرضه. بإطفاء إشعارات القراءة لا يعرف الطرف الآخر أنك قرأت رسالته.",
                        "Message text is decrypted on your phone before it is shown. With read receipts off, the other person cannot tell that you read their message."))
                    .font(.tajawal(.footnote))
                    .foregroundStyle(Brand.secondaryText)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, 6)
                row(tr("حذف بياناتي", "Delete my data"), value: "", systemImage: "trash.fill", destructive: true) { confirmDelete = true }
                    .padding(.top, 14)
                Text(tr("يحذف معرّفك من الخادم، وجهات الاتصال وسجل المكالمات والمحادثات من هذا الجوال.",
                        "Deletes your identifier from the server, and your contacts, call history, and chats from this phone."))
                    .font(.tajawal(.footnote))
                    .foregroundStyle(Brand.secondaryText)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, 6)
            }
            .sheet(isPresented: $showBlocked) { BlockedListView() }
            .sheet(isPresented: $showRingtone) { RingtoneView() }
            .sheet(isPresented: $showAppearance) { AppearanceView() }
            .confirmationDialog(tr("حذف بياناتي", "Delete my data"), isPresented: $confirmDelete, titleVisibility: .visible) {
                Button(tr("حذف كل بياناتي", "Delete all my data"), role: .destructive) {
                    dismiss()
                    model.deleteMyData()
                }
                Button(tr("إلغاء", "Cancel"), role: .cancel) {}
            } message: {
                Text(tr("يُحذف معرّفك من الخادم، وتُحذف من جوالك جهات الاتصال وسجل المكالمات واسمك. يبدأ التطبيق بمعرّف جديد، وروابط دعوتك القديمة تتوقف عن العمل. لا يمكن التراجع.",
                        "Your identifier is deleted from the server, and your contacts, call history, and name are deleted from this phone. The app starts with a new identifier, and your old invite links stop working. This cannot be undone."))
            }
        }
    }

    /// صف زجاجي بمفتاح تشغيل
    private func toggle(_ title: String, systemImage: String, isOn: Binding<Bool>) -> some View {
        HStack(spacing: 12) {
            Image(systemName: systemImage)
                .font(.system(size: 15))
                .foregroundStyle(Brand.glow)
                .frame(width: 36, height: 36)
                .background(Brand.glow.opacity(0.12), in: Circle())
            Toggle(isOn: isOn) {
                Text(title).font(.tajawal(.headline, weight: .medium)).foregroundStyle(Brand.text)
            }
            .tint(Brand.mint)
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        .glass(RoundedRectangle(cornerRadius: 22, style: .continuous))
    }

    /// صف زجاجي: أيقونة في دائرة، العنوان، القيمة الحالية، وسهم
    private func row(_ title: String, value: String, systemImage: String, destructive: Bool = false, action: @escaping () -> Void) -> some View {
        let tint = destructive ? Brand.decline : Brand.glow
        return Button(action: action) {
            HStack(spacing: 12) {
                Image(systemName: systemImage)
                    .font(.system(size: 15))
                    .foregroundStyle(tint)
                    .frame(width: 36, height: 36)
                    .background(tint.opacity(0.12), in: Circle())
                Text(title).font(.tajawal(.headline, weight: .medium)).foregroundStyle(destructive ? Brand.decline : Brand.text)
                Spacer(minLength: 8)
                if !value.isEmpty {
                    Text(value).font(.tajawal(.subheadline)).foregroundStyle(Brand.secondaryText).lineLimit(1)
                }
                if !destructive {
                    Image(systemName: "chevron.forward").font(.system(size: 13, weight: .semibold)).foregroundStyle(Brand.secondaryText)
                }
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 12)
            .glass(RoundedRectangle(cornerRadius: 22, style: .continuous))
        }
    }
}

/// المحظورون: من حظرتهم، مع زر إلغاء الحظر لكل واحد.
struct BlockedListView: View {
    @EnvironmentObject private var model: AppModel

    var body: some View {
        SheetScaffold(title: tr("المحظورون", "Blocked")) {
            VStack(spacing: 10) {
                Text(tr("المحظور لا تصلك مكالماته ولا إضافاته، ولا يُبلَّغ بالحظر.",
                        "Blocked people cannot call or add you, and they are not told."))
                    .font(.tajawal(.footnote))
                    .foregroundStyle(Brand.secondaryText)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, 4)
                if model.blocked.isEmpty {
                    Text(tr("لا يوجد محظورون", "No one is blocked"))
                        .font(.tajawal(.headline, weight: .medium))
                        .foregroundStyle(Brand.secondaryText)
                        .frame(maxWidth: .infinity)
                        .padding(26)
                        .glass(RoundedRectangle(cornerRadius: 26, style: .continuous))
                } else {
                    ForEach(model.blocked) { person in
                        HStack(spacing: 12) {
                            AvatarView(name: person.name, id: person.id)
                            Text(person.name).font(.tajawal(.headline, weight: .medium)).foregroundStyle(Brand.text).lineLimit(1)
                            Spacer(minLength: 8)
                            Button(tr("إلغاء الحظر", "Unblock")) { model.unblock(person) }
                                .font(.tajawal(.subheadline, weight: .medium))
                                .foregroundStyle(Brand.glow)
                                .padding(.horizontal, 14)
                                .padding(.vertical, 8)
                                .glass(Capsule())
                        }
                        .padding(.horizontal, 14)
                        .padding(.vertical, 12)
                        .glass(RoundedRectangle(cornerRadius: 24, style: .continuous))
                    }
                }
            }
        }
    }
}

/// شاشة حجب عامة: شعار، عنوان، شرح، وزر اختياري
struct BlockingScreen<Action: View>: View {
    let title: String
    let message: String
    @ViewBuilder let action: () -> Action

    var body: some View {
        ZStack {
            AppBackground()
            VStack(spacing: 12) {
                Spacer()
                LogoView(size: 104).shadow(color: Brand.glow.opacity(0.35), radius: 22)
                Text(title).font(.tajawal(.title, weight: .bold)).foregroundStyle(Brand.text).multilineTextAlignment(.center).padding(.top, 10)
                Text(message)
                    .font(.tajawal(.subheadline))
                    .foregroundStyle(Brand.secondaryText)
                    .multilineTextAlignment(.center)
                Spacer()
                action()
            }
            .padding(28)
        }
        .interactiveDismissDisabled()
        .environment(\.layoutDirection, Lang.current.direction)
    }
}

/// تحديث إلزامي: يغطي التطبيق كله، وفيه زر التحديث فقط.
struct UpdateRequiredView: View {
    @EnvironmentObject private var model: AppModel

    var body: some View {
        BlockingScreen(title: tr("يتوفر تحديث ضروري", "An update is required"),
                       message: tr("حدّث موجة لتستمر المكالمات بالعمل مع أصدقائك.", "Update Mawja to keep calling your friends.")) {
            if let url = model.requiredUpdate {
                Link(destination: url) {
                    Text(tr("تحديث", "Update"))
                        .font(.tajawal(.headline, weight: .bold))
                        .foregroundStyle(Brand.ink)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 15)
                        .background(LinearGradient(colors: [Brand.glow, Brand.mint], startPoint: .top, endPoint: .bottom),
                                    in: RoundedRectangle(cornerRadius: 18, style: .continuous))
                }
            }
        }
    }
}

/// الخدمة متوقفة مؤقتًا: يظهر عندما يوقفها صاحب التطبيق، ويختفي تلقائيًا عند عودتها.
struct ServicePausedView: View {
    @EnvironmentObject private var model: AppModel

    var body: some View {
        BlockingScreen(title: tr("الخدمة متوقفة مؤقتًا", "Service is temporarily paused"),
                       message: tr("نعمل على إعادتها. سيعود التطبيق للعمل تلقائيًا عند تشغيلها.",
                                   "We are working on bringing it back. The app will resume automatically.")) {
            Button(tr("إعادة المحاولة", "Try again")) { model.checkStatus() }
                .font(.tajawal(.headline, weight: .medium))
                .foregroundStyle(Brand.glow)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 14)
                .glass(RoundedRectangle(cornerRadius: 18, style: .continuous))
        }
    }
}
