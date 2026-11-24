# موجة | Mawja — بيانات الرفع إلى App Store

هذا الملف فيه كل ما يُدخل في App Store Connect لتطبيق موجة، مرتبًا بترتيب صفحات الموقع، ومعه مكان الصور. أسماء الحقول بالإنجليزية كما تظهر في App Store Connect، والقيمة تحت كل حقل تُنسخ كما هي.

## تعليمات لمن ينفّذ الرفع

1. أدخل القيم كما هي، ولا تُعد صياغة النصوص ولا تترجمها: النص العربي للغة العربية، والإنجليزي للإنجليزية.
2. ما كُتب أمامه **«يملؤه صاحب التطبيق»** لا تخترع له قيمة. اتركه فارغًا واسأل.
3. ما كُتب أمامه **«قرار صاحب التطبيق»** فيه اقتراح، ولا يُعتمد إلا بعد موافقته.
4. **لا تضغط «Submit for Review» ولا «Add for Review»** إلا بعد أن يراجع صاحب التطبيق الصفحة كاملة ويطلب ذلك صراحة. احفظ فقط (Save).
5. لا تغيّر السعر ولا الاتفاقيات ولا بيانات الحساب البنكي والضريبي.
6. إن رفض الموقع قيمة (طول زائد، اسم محجوز، مقاس صورة) فتوقف وأبلغ بالرسالة كما ظهرت.

## 1. هوية التطبيق (ثابتة، للتحقق فقط)

| الحقل | القيمة |
|---|---|
| Bundle ID | `ai.alshaye.mawja` |
| Apple ID للتطبيق | `6838544206` |
| SKU | `mawja-ios` (إن لم يكن محددًا من قبل) |
| Primary Language | Arabic |
| اللغات المضافة | English (U.S.) |
| الأجهزة | iPhone فقط (لا iPad) |
| أقل نظام | iOS 16.0 |

التطبيق موجود في App Store Connect وله نسخ في TestFlight، فلا يُنشأ تطبيق جديد.

### آخر إصدار (يُرفع للمراجعة)

| الحقل | القيمة |
|---|---|
| Version | `1.0` |
| Build | `22` |
| رُفع إلى TestFlight | 24 نوفمبر 2026، 14:46 بتوقيت المحيط الهادئ (25 نوفمبر، 01:46 بتوقيت الرياض) |
| حالة المعالجة عند Apple | `VALID` (جاهز) |
| الاختبار الداخلي | `IN_BETA_TESTING` |
| الاختبار الخارجي | `READY_FOR_BETA_SUBMISSION` (لم يُرسل) |
| التشفير | معلَن أنه لا يستخدم تشفيرًا غير معفى (`usesNonExemptEncryption = false`) |

تحققت الحالة من App Store Connect API يوم 25 نوفمبر 2026.

ما في هذا الإصدار:
- مكالمات صوتية مباشرة بين جهازين (WebRTC، خوادم STUN فقط).
- رنين المكالمة الواردة بشاشة مكالمات النظام (CallKit) عبر إشعارات VoIP، حتى والتطبيق مغلق.
- دعوة صديق برابط أو رمز QR، وإضافة متبادلة بضغطة.
- جهات الاتصال وسجل المكالمات في الجوال فقط. سحب جهة الاتصال يُظهر تعديل الاسم والحذف والحظر.
- حظر متصل، وقائمة «المحظورون» في «عن التطبيق».
- «حذف بياناتي» من الجوال والخادم.
- العربية والإنجليزية بزر واحد.

البناء `22` يطابق البناء `21` في المحتوى، والفرق رقم الإصدار فقط (`1.0` بدل `0.1.0`).

## 2. App Information

### Name (30 حرفًا كحد أقصى)

- Arabic: `موجة`
- English (U.S.): `Mawja`

إن كان الاسم محجوزًا في المتجر فالبديل: `موجة: مكالمات مباشرة` و `Mawja: Direct Calls`.

### Subtitle (30 حرفًا كحد أقصى)

- Arabic: `مكالمات صوتية مباشرة`
- English (U.S.): `Direct voice calls`

### Category

- Primary: `Social Networking`
- Secondary: `Utilities`

### Content Rights

`No, it does not contain, show, or access third-party content`

### Privacy Policy URL

- Arabic: `https://mawja.alshaye.ai/privacy/`
- English (U.S.): `https://mawja.alshaye.ai/en/privacy/`

## 3. Pricing and Availability

| الحقل | القيمة |
|---|---|
| Price | Free (0.00) |
| Availability | كل الدول والمناطق **عدا China mainland** |

سبب استثناء الصين: التطبيق يعرض المكالمات عبر CallKit، وApple لا تقبل CallKit في متجر الصين. **قرار صاحب التطبيق.**

## 4. صفحة النسخة (Version Information)

### Version

`1.0`

### Build

اختر البناء `22` (النسخة `1.0`)، وهو جاهز عند Apple. لا تختر بناءً أقدم: البناءات الأقدم (21 وما قبله) رقمها `0.1.0` ولا تطابق خانة Version.

### Promotional Text (170 حرفًا كحد أقصى)

Arabic:

```
مكالمات صوتية مباشرة بين جوالك وجوال من تحب. بلا رقم جوال، بلا تسجيل، وبلا وسيط.
```

English (U.S.):

```
Direct voice calls between your phone and theirs. No phone number, no sign-up, no middleman.
```

### Description (4000 حرف كحد أقصى)

Arabic:

```
موجة تطبيق مكالمات صوتية بسيط: صوتك يذهب من جوالك إلى جوال الطرف الآخر مباشرة.

بلا تسجيل
لا رقم جوال، ولا بريد، ولا كلمة سر. تفتح التطبيق وتبدأ.

مباشر
الصوت يمر بين الجهازين مباشرة ومشفّرًا، ولا يمر بخوادمنا. خادمنا يوصل الدعوة فقط وينسّق بدء المكالمة.

بسيط
أرسل رابط دعوتك لمن تريد بأي تطبيق مراسلة، أو اعرض رمز QR. يضغط صديقك الرابط فيُضاف كل منكما عند الآخر، وبعدها الاتصال بضغطة واحدة.

كيف يعمل
١. اضغط (+) وأرسل رابط الدعوة.
٢. صديقك يضغط الرابط ثم «إضافة».
٣. اضغط على اسمه لتتصل. يرنّ جواله مثل أي مكالمة، حتى لو كان التطبيق مغلقًا.

الخصوصية أولًا
• لا نجمع رقمك ولا بريدك ولا جهات اتصال جوالك.
• لا نسجّل مكالماتك ولا نستطيع سماعها.
• جهات اتصالك وسجل مكالماتك تبقى في جوالك فقط.
• تحذف بياناتك من الخادم متى شئت من داخل التطبيق.
• تحظر من لا تريد أن يتصل بك.

ملاحظة
موجة يعتمد على الاتصال المباشر بين الجهازين دون خادم وسيط للصوت. بعض الشبكات المقيّدة تمنع هذا النوع من الاتصال، وعندها جرّب شبكة Wi‑Fi أخرى أو بيانات الجوال.

التطبيق بالعربية والإنجليزية، وتبدّل اللغة بزر واحد.
```

English (U.S.):

```
Mawja is a simple voice calling app: your voice travels straight from your phone to the other person's phone.

No sign-up
No phone number, no email, no password. Open the app and start.

Direct
Audio goes directly between the two devices, encrypted, and never passes through our servers. Our server only delivers the invitation and helps the call get started.

Simple
Send your invite link with any messaging app, or show your QR code. Your friend taps the link and you are both added to each other. After that, calling takes one tap.

How it works
1. Tap (+) and send your invite link.
2. Your friend taps the link, then “Add”.
3. Tap their name to call. Their phone rings like any other call, even when the app is closed.

Privacy first
• We do not collect your number, your email, or your phone's contacts.
• Calls are never recorded, and we cannot listen to them.
• Your contacts and call history stay on your phone.
• You can delete your data from the server at any time, from inside the app.
• You can block anyone you do not want to hear from.

Please note
Mawja relies on a direct connection between the two devices, with no relay server for audio. Some restricted networks block this kind of connection. If that happens, try another Wi‑Fi network or mobile data.

The app is available in Arabic and English, and you can switch with one button.
```

### Keywords (100 حرف كحد أقصى، مفصولة بفواصل بلا مسافات)

Arabic:

```
مكالمات,اتصال,مكالمة,صوت,مباشر,خصوصية,بدون رقم,أصدقاء,مجاني,واي فاي,إنترنت,صوتية,آمن
```

English (U.S.):

```
voice,call,calling,direct,private,p2p,no signup,friends,free,wifi,internet,audio,secure,phone
```

### Support URL

- Arabic: `https://mawja.alshaye.ai/support/`
- English (U.S.): `https://mawja.alshaye.ai/en/support/`

### Marketing URL

- Arabic: `https://mawja.alshaye.ai/`
- English (U.S.): `https://mawja.alshaye.ai/en/`

### Copyright

`2026 Shaye Alshaye`

### What's New in This Version

لا يُطلب في النسخة الأولى. إن ظهر الحقل:

- Arabic: `الإصدار الأول من موجة.`
- English (U.S.): `The first release of Mawja.`

## 5. الصور (Screenshots)

المقاس `1290 × 2796`، وهو مقبول في خانة **iPhone 6.9" Display** (وتأخذ الخانات الأصغر منه تلقائيًا). الصور PNG بلا شفافية. تُرفع بالترتيب المرقّم.

للغة العربية، من المجلد `d:\projects\mawja\store\app-store\screenshots\ar\`:

1. `1-home.png` — الشاشة الرئيسية
2. `2-add.png` — إضافة صديق برابط
3. `3-call.png` — أثناء المكالمة
4. `4-invite.png` — دعوة صديق برابط أو رمز QR

للغة الإنجليزية، من المجلد `d:\projects\mawja\store\app-store\screenshots\en\`:

1. `1-home.png`
2. `2-add.png`
3. `3-call.png`
4. `4-invite.png`

أيقونة التطبيق تأتي من البناء نفسه ولا تُرفع. نسخة منها للاستخدام عند الحاجة: `d:\projects\mawja\brand\mawja-icon-1024.png`.

لا يوجد فيديو (App Preview)، ولا صور لـ iPad.

**تنبيه لصاحب التطبيق:** الصور الأربع كلها شاشات من التطبيق (الرئيسية، الإضافة، المكالمة، الدعوة)، مرسومة مطابقة لتصميمه داخل إطار جوال مع عنوان، وليست لقطات من جهاز حقيقي. رمز QR في الصورة الرابعة لرابط تجريبي بمعرّف وهمي. Apple تشترط أن تعكس الصور التطبيق كما هو، وهذا النمط شائع ومقبول عادة، لكن لقطات حقيقية من الآيفون أضمن إن طلبها المراجع.

## 6. App Review Information

### Sign-in required

`No` (لا يوجد حساب ولا تسجيل دخول).

### Contact Information

الاسم والهاتف والبريد في الملف المرافق `review-contact.md` (في المجلد نفسه). هذه بيانات خاصة يراها فريق المراجعة فقط، فأدخلها من ذلك الملف كما هي.

### Notes (بالإنجليزية كما هي)

```
Mawja is a one-to-one voice calling app. There is no account, no sign-in, and no demo credentials are needed.

How to test (two iPhones are needed):
1. Install the app on both devices and open it once on each. Allow the microphone when asked.
2. On device A, tap the (+) button, choose “Invite a friend”, enter a name (at least 3 characters), and share or copy the invite link. A QR code for the same link is shown on that screen.
3. Open the link on device B (or scan the QR code with the Camera app). The app opens on an “Add” card. Tap “Add”. Both devices now have each other as a contact.
4. On either device, tap the contact to call. The other device rings through the system call screen (CallKit), even if the app is closed.

Technical notes:
- Audio is sent directly between the two devices with WebRTC, using STUN servers only. There is no TURN or media relay, so audio never passes through our server. On some restricted networks a direct path cannot be found, and the app shows “A direct connection could not be made”. Testing on ordinary Wi‑Fi works.
- Incoming calls use PushKit VoIP notifications and are always reported to CallKit.
- The microphone is the only sensor used. The camera usage string exists only because the WebRTC library contains camera code; the app is audio only and never opens the camera.
- Local Network access is requested so that two devices on the same Wi‑Fi can connect directly.
- Users can block a caller, and can delete all their data from the server from About > “Delete my data”.
- The app is available in Arabic and English. The language button is at the top of the home screen.
```

### Attachment

لا يوجد.

## 7. Age Rating (قرار صاحب التطبيق)

التطبيق لا يعرض أي محتوى، فكل أسئلة المحتوى جوابها `None`:

| السؤال | الجواب المقترح |
|---|---|
| Violence, Sexual Content, Profanity, Drugs, Gambling, Horror, Medical, وما شابه | `None` لكل واحد |
| Unrestricted Web Access | `No` |
| Gambling / Contests | `No` |
| User-Generated Content | `No` (لا منشورات ولا محتوى عام) |
| Messaging / Chat / تواصل بين المستخدمين | `Yes`: مكالمات صوتية بين شخصين تبادلا رابط الدعوة |
| Advertising | `No` |
| Age Assurance / Parental Controls | `No` |

سؤال التواصل بين المستخدمين يرفع التصنيف العمري تلقائيًا، وجوابه الصادق `Yes`.

## 8. App Privacy (قرار صاحب التطبيق)

المصدر: `d:\projects\mawja\docs\store-privacy.md`. الجدول اقتراح مبني على ما يفعله الكود، وليس رأيًا قانونيًا.

**Do you or your third-party partners collect data from this app?** `Yes`

| Data type | Purpose | Linked to the user | Used for tracking |
|---|---|---|---|
| Identifiers → User ID | App Functionality | Yes | No |
| Contact Info → Name | App Functionality | Yes | No |
| Location → Coarse Location | Analytics | No | No |
| Usage Data → Product Interaction | Analytics | No | No |

توضيح لكل بند:

- **User ID**: معرّف عشوائي يُنشأ في الجهاز ويُستخدم لتوجيه المكالمات. لا حساب ولا رقم ولا بريد.
- **Name**: اسم العرض الذي يكتبه المستخدم. يمر عبر الخادم إلى الطرف الآخر ولا يُخزَّن. إدراجه هو الخيار الأحوط.
- **Coarse Location**: الدولة فقط، من عنوان الاتصال، لإحصاءات مجمّعة. لا تُخزَّن مع المعرّف.
- **Product Interaction**: أعداد يومية للأجهزة والمكالمات حسب الدولة.

ما لا يُجمع إطلاقًا: رقم الجوال، البريد، دفتر العناوين، الموقع الدقيق، محتوى المكالمات، معرّف الإعلانات. لا إعلانات، ولا أدوات تحليل من أطراف أخرى، ولا تتبّع.

## 9. أسئلة أخرى قد تظهر

| السؤال | الجواب |
|---|---|
| Export Compliance / Encryption | التطبيق يستخدم تشفيرًا قياسيًا فقط (HTTPS وWebRTC). البناء معلَّم بـ`ITSAppUsesNonExemptEncryption = false`، فالغالب ألا يُسأل. إن سُئل: يستخدم تشفيرًا معفى (standard encryption) |
| Advertising Identifier (IDFA) | `No` |
| Does this app use third-party content? | `No` |
| Made for Kids | `No` |
| In-App Purchases / Subscriptions | لا يوجد |
| Game Center | لا |
| App Clip | لا |
| Version Release | `Manually release this version` (**قرار صاحب التطبيق**) |

## 10. ما ينقص قبل الإرسال للمراجعة

1. **بريد الدعم** `support@alshaye.ai` ظاهر في صفحتي الدعم والخصوصية على الموقع الحي. يجب أن يكون صندوقه يستقبل الرسائل فعلًا.
2. **قرارات صاحب التطبيق**: استثناء الصين، التصنيف العمري، إجابات App Privacy.
3. **تجربة على آيفون حقيقي قبل الإرسال**: الرنين والتطبيق مغلق (CallKit)، والصوت بعد الرد من شاشة النظام. ملاحظات المراجعة تذكرهما، والمراجع سيجرّبهما.
4. **رابط التحديث**: بعد النشر يُحدَّث رابط زر «تحديث» في الخادم من TestFlight إلى صفحة المتجر. لا علاقة له بهذه الصفحة ولا يؤخر الرفع.
