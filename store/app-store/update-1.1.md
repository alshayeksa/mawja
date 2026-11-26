# موجة | Mawja — رفع التحديث 1.1 إلى App Store

هذا الملف لمن يُدخل بيانات التحديث في App Store Connect. فيه كل ما يتغير في الإصدار 1.1، مرتبًا بترتيب الخطوات. ما لم يُذكر هنا يبقى كما هو في الإصدار 1.0، وبياناته في `listing.md` بالمجلد نفسه.

أسماء الحقول بالإنجليزية كما تظهر في App Store Connect، والقيمة تحت كل حقل تُنسخ كما هي.

## تعليمات لمن ينفّذ الرفع

1. أدخل القيم كما هي، ولا تُعد صياغة النصوص ولا تترجمها: النص العربي للغة العربية، والإنجليزي للإنجليزية.
2. ما كُتب أمامه **«قرار صاحب التطبيق»** فيه اقتراح، ولا يُعتمد إلا بعد موافقته.
3. **لا تضغط «Add for Review» ولا «Submit for Review»** حتى يراجع صاحب التطبيق الصفحة ويطلب الإرسال صراحة. احفظ فقط (Save).
4. لا تغيّر السعر ولا الدول ولا الاتفاقيات ولا بيانات الحساب البنكي والضريبي.
5. إن رفض الموقع قيمة (طول زائد، مقاس صورة، بناء غير ظاهر) فتوقف وأبلغ بالرسالة كما ظهرت.

## الخطوات باختصار

1. في App Store Connect افتح التطبيق **موجة** (Apple ID `6838544206`).
2. في القائمة الجانبية اضغط **(+)** بجانب **iOS App**، واكتب رقم الإصدار `1.1`، ثم Create.
3. املأ الحقول من القسم 2 في هذا الملف للغتين: Arabic و English (U.S.).
4. بدّل الصور من القسم 3.
5. في قسم **Build** اختر البناء `28` (القسم 1).
6. حدّث ملاحظات المراجعة من القسم 4.
7. راجع القسم 5 (App Privacy) مع صاحب التطبيق.
8. اضغط Save، ثم توقف وأبلغ صاحب التطبيق.

## 1. الإصدار والبناء

| الحقل | القيمة |
|---|---|
| Version | `1.1` |
| Build | `28` |
| رُفع إلى TestFlight | 26 نوفمبر 2026 |
| بُني بـ | Xcode 27.1 و iOS 27 SDK (لا تحذير من Apple عند الرفع) |
| التشفير | لا يستخدم تشفيرًا غير معفى (`ITSAppUsesNonExemptEncryption = false`) |

اختر البناء `28` تحديدًا. البناءات `24` و`25` و`26` تحمل الرقم `1.1` أيضًا لكنها أقدم، ومبنية بـ SDK سابق. لا يوجد بناء برقم `27`.

إن لم يظهر البناء `28` في القائمة فهو ما زال في المعالجة عند Apple. انتظر ثم حدّث الصفحة.

ما في هذا الإصدار:
- ودجت للشاشة الرئيسية (صغير ومتوسط) يتصل بضغطة واحدة. يعمل على iOS 17 فأحدث.
- شاشة رئيسية جديدة: صف «المفضّلة» وزر يفتح جهات الاتصال مع بحث.
- «متاح للحديث»: حالة اختيارية تدوم نصف ساعة، يراها من أضاف المستخدم.
- ست نغمات رنين جديدة.
- صفحة «الإعدادات»: نغمة الرنين، المحظورون، حذف بياناتي.
- موجة شاشة المكالمة تتحرك مع صوت الطرفين.

## 2. نصوص صفحة النسخة

### What's New in This Version (مطلوب)

Arabic:

```
الجديد في موجة:

• ودجت للشاشة الرئيسية: اتصل بمن تختار بضغطة واحدة دون فتح التطبيق أولًا.
• المفضّلة: ضع نجمة على من تتصل بهم كثيرًا ليظهروا في أعلى الشاشة.
• متاح للحديث: أخبر أصدقاءك أنك فاضٍ الآن لنصف ساعة، ليتصلوا بك دون خوف من إزعاجك.
• نغمات رنين جديدة: اختر من سبع نغمات.
• شاشة رئيسية أخف، وبحث في جهات الاتصال.
• صفحة إعدادات جديدة تجمع نغمة الرنين والمحظورين وحذف البيانات.
• موجة شاشة المكالمة تتحرك مع صوتك وصوت الطرف الآخر.
```

English (U.S.):

```
What's new in Mawja:

• Home Screen widget: call the people you choose in one tap, without opening the app first.
• Favorites: star the people you call most to keep them at the top.
• Available to talk: let your friends know you are free for the next half hour, so they can call without worrying about disturbing you.
• New ringtones: choose from seven tones.
• A lighter home screen, and search in your contacts.
• A new Settings page for ringtone, blocked people, and deleting your data.
• The wave on the call screen now moves with your voice and theirs.
```

### Promotional Text (170 حرفًا كحد أقصى)

Arabic:

```
مكالمات صوتية مباشرة بلا رقم جوال وبلا تسجيل. الجديد: ودجت يتصل بضغطة، مفضّلة، «متاح للحديث»، ونغمات رنين.
```

English (U.S.):

```
Direct voice calls with no phone number and no sign-up. New: a one-tap calling widget, favorites, “Available to talk”, and ringtones.
```

### Description (يُستبدل النص الحالي كاملًا)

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

أقرب من ضغطة
• ودجت للشاشة الرئيسية يتصل بمن تختار مباشرة.
• المفضّلة: من تتصل بهم كثيرًا في أعلى الشاشة.
• متاح للحديث: أخبر أصدقاءك أنك فاضٍ الآن لنصف ساعة. بلا إشعارات، ومن يفتح موجة يرى من هو متاح.
• سبع نغمات رنين تختار منها.

الخصوصية أولًا
• لا نجمع رقمك ولا بريدك ولا جهات اتصال جوالك.
• لا نسجّل مكالماتك ولا نستطيع سماعها.
• جهات اتصالك وسجل مكالماتك تبقى في جوالك فقط.
• تحذف بياناتك من الخادم متى شئت من داخل التطبيق.
• تحظر من لا تريد أن يتصل بك.

ملاحظة
موجة يعتمد على الاتصال المباشر بين الجهازين دون خادم وسيط للصوت. بعض الشبكات المقيّدة تمنع هذا النوع من الاتصال، وعندها جرّب شبكة Wi‑Fi أخرى أو بيانات الجوال. الودجت يحتاج iOS 17 أو أحدث.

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

Closer than one tap
• A Home Screen widget that calls the people you choose right away.
• Favorites: the people you call most, at the top of the screen.
• Available to talk: let your friends know you are free for the next half hour. No notifications. Whoever opens Mawja sees who is available.
• Seven ringtones to choose from.

Privacy first
• We do not collect your number, your email, or your phone's contacts.
• Calls are never recorded, and we cannot listen to them.
• Your contacts and call history stay on your phone.
• You can delete your data from the server at any time, from inside the app.
• You can block anyone you do not want to hear from.

Please note
Mawja relies on a direct connection between the two devices, with no relay server for audio. Some restricted networks block this kind of connection. If that happens, try another Wi‑Fi network or mobile data. The widget requires iOS 17 or later.

The app is available in Arabic and English, and you can switch with one button.
```

### Keywords (100 حرف كحد أقصى، مفصولة بفواصل بلا مسافات)

Arabic:

```
مكالمات,اتصال,مكالمة,صوت,مباشر,خصوصية,بدون رقم,أصدقاء,مجاني,واي فاي,إنترنت,صوتية,آمن,ودجت
```

English (U.S.):

```
voice,call,calling,direct,private,p2p,no signup,friends,free,wifi,internet,audio,secure,widget
```

### حقول لا تتغير

Name، Subtitle، Category، Support URL، Marketing URL، Privacy Policy URL، Copyright، السعر، والدول. تبقى كما هي.

## 3. الصور (Screenshots)

احذف صور الإصدار 1.0 الأربع من خانة **iPhone 6.9" Display** في كل لغة، وارفع الخمس الجديدة بالترتيب المرقّم. المقاس `1290 × 2796`، PNG بلا شفافية.

للغة العربية، من المجلد `d:\projects\mawja\store\app-store\screenshots\ar\`:

1. `1-home.png` — الشاشة الرئيسية الجديدة
2. `2-widget.png` — ودجت الشاشة الرئيسية
3. `3-call.png` — أثناء المكالمة
4. `4-add.png` — إضافة صديق برابط
5. `5-invite.png` — دعوة صديق برابط أو رمز QR

للغة الإنجليزية، من المجلد `d:\projects\mawja\store\app-store\screenshots\en\`، بالأسماء نفسها والترتيب نفسه.

لا يوجد فيديو (App Preview)، ولا صور لـ iPad.

**تنبيه لصاحب التطبيق:** الصور مرسومة مطابقة لتصميم التطبيق داخل إطار جوال مع عنوان، وليست لقطات من جهاز حقيقي. الأسماء فيها وهمية. في صورة الودجت الخلفية والأيقونات المحيطة مربعات عامة بلا علامات. إن طلب المراجع لقطات حقيقية تُؤخذ من الآيفون.

## 4. App Review Information

### Sign-in required

`No`

### Contact Information

لا تتغير. إن طُلبت من جديد فهي في `review-contact.md` بالمجلد نفسه.

### Notes (يُستبدل النص الحالي، بالإنجليزية كما هي)

```
Mawja is a one-to-one voice calling app. There is no account, no sign-in, and no demo credentials are needed.

What is new in 1.1:
- Home Screen widgets (iOS 17 or later): “Quick Call” (small, one contact) and “Contacts” (medium, up to four contacts). Tapping a contact in the widget opens the app and starts the call. Contacts are chosen with “Edit Widget”.
- Favorites: star a contact in the Contacts sheet to show it at the top of the home screen.
- “Available to talk”: an optional status the user turns on from the home screen. It lasts 30 minutes and then turns off by itself. People who have the user in their contacts see a green ring around the user's picture. No notification is sent to anyone. The (i) button on that card explains it.
- Ringtones: seven tones in Settings > Ringtone. All tones are original sounds made for this app.
- Settings (the gear button at the top of the home screen): Ringtone, Blocked, and “Delete my data”.

How to test (two iPhones are needed):
1. Install the app on both devices and open it once on each. Allow the microphone when asked.
2. On device A, tap the (+) button, choose “Invite a friend”, enter a name (at least 3 characters), and share or copy the invite link. A QR code for the same link is shown on that screen.
3. Open the link on device B (or scan the QR code with the Camera app). The app opens on an “Add” card. Tap “Add”. Both devices now have each other as a contact.
4. On either device, tap “Contacts”, then tap the contact to call. The other device rings through the system call screen (CallKit), even if the app is closed.
5. Widget: long-press the Home Screen, tap Edit > Add Widget, search for Mawja, and add “Quick Call”. Tap it to call the contact.
6. Available to talk: on device B tap “Available to talk”. On device A open “Contacts”: device B shows a green ring within about 15 seconds.

Technical notes:
- Audio is sent directly between the two devices with WebRTC, using STUN servers only. There is no TURN or media relay, so audio never passes through our server. On some restricted networks a direct path cannot be found, and the app shows “A direct connection could not be made”. Testing on ordinary Wi‑Fi works.
- Incoming calls use PushKit VoIP notifications and are always reported to CallKit.
- The widget reads contact names and identifiers from a keychain group shared with the app. It makes no network requests.
- The microphone is the only sensor used. The camera usage string exists only because the WebRTC library contains camera code; the app is audio only and never opens the camera.
- Local Network access is requested so that two devices on the same Wi‑Fi can connect directly.
- Users can block a caller from the Contacts sheet or from Recents, and can delete all their data from the server from Settings > “Delete my data”.
- The app is available in Arabic and English. The language button is at the top of the home screen.
```

### Attachment

لا يوجد.

## 5. App Privacy (قرار صاحب التطبيق)

الإجابات الحالية من الإصدار 1.0 تبقى كما هي:

| Data type | Purpose | Linked to the user | Used for tracking |
|---|---|---|---|
| Identifiers → User ID | App Functionality | Yes | No |
| Contact Info → Name | App Functionality | Yes | No |
| Location → Coarse Location | Analytics | No | No |
| Usage Data → Product Interaction | Analytics | No | No |

الجديد في 1.1 الذي يمسّ هذا القسم ميزة «متاح للحديث»:

- **حالة «متاح»:** إذا فعّلها المستخدم يحفظ الخادم مع معرّفه وقت انتهاء الحالة (نصف ساعة) ثم يتجاهله. هذه معلومة مرتبطة بالمعرّف ومحفوظة مؤقتًا.
- **السؤال عن المتاحين:** التطبيق يرسل معرّفات جهات الاتصال للخادم ليعرف من هو متاح. الخادم يجيب ولا يحفظها، فلا تُعدّ «مجموعة» بتعريف Apple.

**الاقتراح الأحوط:** إضافة بند واحد:

| Data type | Purpose | Linked to the user | Used for tracking |
|---|---|---|---|
| Other Data → Other Data Types | App Functionality | Yes | No |

وصفه إن سُئل: `Optional “Available to talk” status and the time it ends.`

البديل: ترك الجدول كما هو، باعتبار الحالة مؤقتة جدًا. الاقتراح الأحوط أسلم عند المراجعة. **القرار لصاحب التطبيق.**

سياسة الخصوصية في الموقع محدَّثة وتذكر «متاح للحديث» (آخر تحديث 26 نوفمبر 2026).

## 6. أسئلة أخرى قد تظهر

| السؤال | الجواب |
|---|---|
| Age Rating | لا يتغير |
| Export Compliance / Encryption | لا يتغير: تشفير قياسي معفى. الغالب ألا يُسأل |
| Advertising Identifier (IDFA) | `No` |
| In-App Purchases / Subscriptions | لا يوجد |
| Version Release | `Manually release this version` (**قرار صاحب التطبيق**، والسبب في القسم 7) |
| Phased Release for Automatic Updates | `Release update to all users immediately` (**قرار صاحب التطبيق**) |
| Reset iOS Summary Rating | `Keep existing rating` |

## 7. ما يفعله صاحب التطبيق قبل الإرسال وبعده

قبل الضغط على Submit:

1. **تجربة البناء 28 على آيفون حقيقي.** هو أول بناء بـ iOS 27 SDK: مكالمة واردة والتطبيق مغلق، الصوت في الاتجاهين، الودجت، الإعدادات والنغمات، و«متاح للحديث».
2. **قرار App Privacy** في القسم 5.

بعد موافقة Apple وقبل النشر للناس (لهذا اختير النشر اليدوي):

1. **تحديث الموقع:** صفحتا الخصوصية والدعم تقولان إن «حذف بياناتي» و«المحظورون» في «عن التطبيق»، وفي 1.1 صارا في «الإعدادات». يُعدَّل النص ويُنشر الخادم مع صدور التحديث.
2. **الضغط على Release** في App Store Connect.
3. **التحديث الإلزامي:** غير مطلوب. الخادم يخدم 1.0 و1.1 معًا. يُفعَّل لاحقًا من صفحة `/forceupdate` إن أراد صاحب التطبيق.
