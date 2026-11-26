# موجة | Mawja — رفع التحديث 1.2 إلى App Store

هذا الملف لمن يُدخل بيانات التحديث في App Store Connect. فيه كل ما يتغير في الإصدار 1.2، مرتبًا بترتيب الخطوات. ما لم يُذكر هنا يبقى كما هو في الإصدار 1.1، وبياناته في `update-1.1.md` و`listing.md` بالمجلد نفسه.

أسماء الحقول بالإنجليزية كما تظهر في App Store Connect، والقيمة تحت كل حقل تُنسخ كما هي.

## تعليمات لمن ينفّذ الرفع

1. أدخل القيم كما هي، ولا تُعد صياغة النصوص ولا تترجمها: النص العربي للغة العربية، والإنجليزي للإنجليزية.
2. ما كُتب أمامه **«قرار صاحب التطبيق»** فيه اقتراح، ولا يُعتمد إلا بعد موافقته.
3. **لا تضغط «Add for Review» ولا «Submit for Review»** حتى يراجع صاحب التطبيق الصفحة ويطلب الإرسال صراحة. احفظ فقط (Save).
4. لا تغيّر السعر ولا الدول ولا الاتفاقيات ولا بيانات الحساب البنكي والضريبي.
5. إن رفض الموقع قيمة (طول زائد، مقاس صورة، بناء غير ظاهر) فتوقف وأبلغ بالرسالة كما ظهرت.

## الخطوات باختصار

1. في App Store Connect افتح التطبيق **موجة** (Apple ID `6838544206`).
2. في القائمة الجانبية اضغط **(+)** بجانب **iOS App**، واكتب رقم الإصدار `1.2`، ثم Create.
3. املأ الحقول من القسم 2 للغتين: Arabic و English (U.S.).
4. بدّل الصور من القسم 3.
5. في قسم **Build** اختر البناء `33` (القسم 1).
6. حدّث ملاحظات المراجعة من القسم 4.
7. حدّث App Privacy من القسم 5، وأجب عن أسئلة التصنيف العمري من القسم 6، مع صاحب التطبيق.
8. اضغط Save، ثم توقف وأبلغ صاحب التطبيق.

## 1. الإصدار والبناء

| الحقل | القيمة |
|---|---|
| Version | `1.2` |
| Build | `33` |
| رُفع إلى TestFlight | 26 نوفمبر 2026 |
| بُني بـ | Xcode 27.1 و iOS 27 SDK |
| التشفير | `ITSAppUsesNonExemptEncryption = false` (انظر القسم 6) |

اختر البناء `33` تحديدًا. البناءان `31` و`32` يحملان الرقم `1.2` أيضًا لكنهما تجريبيان، ولا تظهر فيهما نافذة الموافقة على الشروط التي تطلبها Apple للمحادثات.

ما في هذا الإصدار:
- **محادثات نصية مشفّرة بين الطرفين:**
  - مؤشر «يكتب الآن»، وعلامات الإرسال والوصول والقراءة.
  - إشعارات بنص الرسالة يُفك تشفيرها داخل الجوال (Notification Service Extension).
  - الرد على رسالة، والتفاعل بالرموز، والحذف عند الجميع أو عندي.
  - البلاغ والحظر.
- **نافذة موافقة على شروط الاستخدام** تظهر مرة واحدة قبل أول محادثة.
- **صفحة «المظهر»:** ستة ألوان، ووضع داكن أو فاتح أو تلقائي.
- **إعدادات جديدة:** نص الرسالة في الإشعار، وإشعارات القراءة.

## 2. نصوص صفحة النسخة

### What's New in This Version (مطلوب)

Arabic:

```
الجديد في موجة:

• المحادثات: راسل أصدقاءك برسائل مشفّرة بين الجوالين، لا يستطيع أحد قراءتها حتى نحن.
• تعرف متى يكتب صديقك، ومتى وصلت رسالتك ومتى قُرئت.
• رُد على رسالة بعينها، وتفاعل بالرموز، واحذف الرسالة عندك أو عند الجميع.
• إشعار بنص الرسالة حتى والتطبيق مغلق، ويمكنك إخفاء النص من الإعدادات.
• المظهر: اختر من ستة ألوان، ووضعًا داكنًا أو فاتحًا أو تلقائيًا.
• البلاغ والحظر من داخل المحادثة.
```

English (U.S.):

```
What's new in Mawja:

• Chats: message your friends with encryption between the two phones. No one can read them, not even us.
• See when your friend is typing, and when your message is delivered and read.
• Reply to a specific message, react with emoji, and delete a message for you or for everyone.
• Message notifications even when the app is closed. You can hide the text in Settings.
• Appearance: choose from six colors, and dark, light, or automatic mode.
• Report and block from inside the chat.
```

### Promotional Text (170 حرفًا كحد أقصى)

Arabic:

```
مكالمات ومحادثات مباشرة بلا رقم جوال وبلا تسجيل. الجديد: محادثات مشفّرة بين الجوالين، وستة ألوان مع وضع فاتح وداكن.
```

English (U.S.):

```
Direct calls and chats with no phone number and no sign-up. New: chats encrypted between the two phones, and six colors with light and dark mode.
```

### Description (يُستبدل النص الحالي كاملًا)

Arabic:

```
موجة تطبيق مكالمات ومحادثات بسيط: صوتك ورسائلك تذهب من جوالك إلى جوال الطرف الآخر، ولا يستطيع أحد غيركما سماعها أو قراءتها.

بلا تسجيل
لا رقم جوال، ولا بريد، ولا كلمة سر. تفتح التطبيق وتبدأ.

مكالمات مباشرة
الصوت يمر بين الجهازين مباشرة ومشفّرًا، ولا يمر بخوادمنا. خادمنا يوصل الدعوة فقط وينسّق بدء المكالمة.

محادثات مشفّرة
الرسائل مشفّرة بين الجوالين، ومفتاح فك التشفير لا يغادر جوالك. تعرف متى يكتب صديقك ومتى قرأ رسالتك، وتستطيع الرد على رسالة بعينها والتفاعل بالرموز والحذف عند الجميع.

بسيط
أرسل رابط دعوتك لمن تريد بأي تطبيق مراسلة، أو اعرض رمز QR. يضغط صديقك الرابط فيُضاف كل منكما عند الآخر، وبعدها الاتصال أو المراسلة بضغطة واحدة.

كيف يعمل
١. اضغط (+) وأرسل رابط الدعوة.
٢. صديقك يضغط الرابط ثم «إضافة».
٣. اضغط على اسمه لتتصل، أو على أيقونة الرسالة لتراسله. يرنّ جواله مثل أي مكالمة، حتى لو كان التطبيق مغلقًا.

أقرب من ضغطة
• ودجت للشاشة الرئيسية يتصل بمن تختار مباشرة.
• المفضّلة: من تتصل بهم كثيرًا في أعلى الشاشة.
• متاح للحديث: أخبر أصدقاءك أنك فاضٍ الآن لنصف ساعة.
• سبع نغمات رنين، وستة ألوان للتطبيق مع وضع فاتح وداكن.

الخصوصية أولًا
• لا نجمع رقمك ولا بريدك ولا جهات اتصال جوالك.
• لا نسجّل مكالماتك ولا نستطيع سماعها، ولا نستطيع قراءة رسائلك.
• جهات اتصالك وسجل مكالماتك ومحادثاتك تبقى في جوالك.
• تحذف بياناتك من الخادم متى شئت من داخل التطبيق.
• تحظر من لا تريد أن يتصل بك أو يراسلك، وتبلّغ عن أي إساءة.

ملاحظة
موجة يعتمد على الاتصال المباشر بين الجهازين دون خادم وسيط للصوت. بعض الشبكات المقيّدة تمنع هذا النوع من الاتصال، وعندها جرّب شبكة Wi‑Fi أخرى أو بيانات الجوال. الودجت يحتاج iOS 17 أو أحدث.

التطبيق بالعربية والإنجليزية، وتبدّل اللغة بزر واحد.
```

English (U.S.):

```
Mawja is a simple app for calls and chats: your voice and your messages go from your phone to the other person's phone, and no one else can hear or read them.

No sign-up
No phone number, no email, no password. Open the app and start.

Direct calls
Audio goes directly between the two devices, encrypted, and never passes through our servers. Our server only delivers the invitation and helps the call get started.

Encrypted chats
Messages are encrypted between the two phones, and the key to decrypt them never leaves your phone. See when your friend is typing and when they read your message, reply to a specific message, react with emoji, and delete for everyone.

Simple
Send your invite link with any messaging app, or show your QR code. Your friend taps the link and you are both added to each other. After that, calling or messaging takes one tap.

How it works
1. Tap (+) and send your invite link.
2. Your friend taps the link, then “Add”.
3. Tap their name to call, or the message icon to chat. Their phone rings like any other call, even when the app is closed.

Closer than one tap
• A Home Screen widget that calls the people you choose right away.
• Favorites: the people you call most, at the top of the screen.
• Available to talk: let your friends know you are free for the next half hour.
• Seven ringtones, and six app colors with light and dark mode.

Privacy first
• We do not collect your number, your email, or your phone's contacts.
• Calls are never recorded and we cannot listen to them, and we cannot read your messages.
• Your contacts, call history, and chats stay on your phone.
• You can delete your data from the server at any time, from inside the app.
• You can block anyone you do not want to hear from, and report any abuse.

Please note
Mawja relies on a direct connection between the two devices, with no relay server for audio. Some restricted networks block this kind of connection. If that happens, try another Wi‑Fi network or mobile data. The widget requires iOS 17 or later.

The app is available in Arabic and English, and you can switch with one button.
```

### Keywords (100 حرف كحد أقصى، مفصولة بفواصل بلا مسافات)

Arabic (86 حرفًا):

```
مكالمات,اتصال,محادثة,رسائل,صوت,مباشر,خصوصية,بدون رقم,أصدقاء,مجاني,مشفرة,آمن,ودجت,دردشة
```

English (U.S.) (95 حرفًا):

```
voice,call,chat,messages,direct,private,encrypted,no signup,friends,free,wifi,secure,widget,p2p
```

### حقول لا تتغير

Name، Subtitle، Category، Support URL، Marketing URL، Privacy Policy URL، Copyright، السعر، والدول.

**قرار صاحب التطبيق — Subtitle:** العنوان الفرعي الحالي عن المكالمات. يمكن أن يصير «مكالمات ومحادثات مشفّرة» / “Encrypted calls and chats” (30 حرفًا كحد أقصى). تغييره اختياري.

## 3. الصور (Screenshots)

احذف صور الإصدار 1.1 الخمس من خانة **iPhone 6.9" Display** في كل لغة، وارفع السبع الجديدة بالترتيب المرقّم. المقاس `1290 × 2796`، PNG بلا شفافية.

للغة العربية، من المجلد `d:\projects\mawja\store\app-store\screenshots\ar\`:

1. `1-home.png`: الشاشة الرئيسية
2. `2-chat.png`: المحادثة (**جديدة**)
3. `3-appearance.png`: صفحة المظهر (**جديدة**)
4. `4-widget.png`: ودجت الشاشة الرئيسية
5. `5-call.png`: أثناء المكالمة
6. `6-add.png`: إضافة صديق برابط
7. `7-invite.png`: دعوة صديق برابط أو رمز QR

للغة الإنجليزية، من المجلد `d:\projects\mawja\store\app-store\screenshots\en\`، بالأسماء نفسها والترتيب نفسه.

### خانة iPhone 6.1" أو 6.3" Display

احذف الصور القديمة في هذه الخانة لكل لغة، وارفع السبع نفسها بمقاس `1179 × 2556`، بالأسماء والترتيب نفسيهما:

- العربية: `d:\projects\mawja\store\app-store\screenshots\iphone-6.1-6.3\ar\`
- الإنجليزية: `d:\projects\mawja\store\app-store\screenshots\iphone-6.1-6.3\en\`

**تنبيه لصاحب التطبيق:** الصور مرسومة مطابقة لتصميم التطبيق، وليست لقطات من جهاز حقيقي، والأسماء فيها وهمية.

## 4. App Review Information

### Sign-in required

`No`

### Contact Information

لا تتغير. إن طُلبت من جديد فهي في `review-contact.md` بالمجلد نفسه.

### Notes (يُستبدل النص الحالي، بالإنجليزية كما هي)

```
Mawja is a one-to-one voice calling and chat app. There is no account, no sign-in, and no demo credentials are needed. People can only call or message someone who added them with a personal invite link; there is no public directory, no search for strangers, and no group chats.

What is new in 1.2:
- Text chats between two contacts, end-to-end encrypted with Apple CryptoKit (P-256 key agreement and AES-GCM). The server relays encrypted messages and cannot read them. If the recipient is offline, the encrypted message waits on the server for up to 7 days.
- Typing indicator, delivered and read receipts, replies, emoji reactions, and delete for everyone.
- Message notifications: the push carries the encrypted message, and a Notification Service Extension decrypts it on the device.
- Settings > Appearance: six color themes and dark, light, or automatic mode.

User-generated content safeguards (Guideline 1.2):
- Terms of Use: before the first chat, the app shows a one-time sheet that the user must accept (“I agree, start chatting”). It states zero tolerance for objectionable content and links to the full Terms of Use: https://mawja.alshaye.ai/en/terms/
- Reporting: in any chat, tap the (⋯) button at the top, then “Report”, and choose a reason. The report reaches us with the last three messages the user received from that person, since messages are otherwise unreadable to us.
- Blocking: in the same (⋯) menu, tap “Block”. A blocked person can no longer call or message the user. Blocking is also available from Contacts and Recents.
- Moderation: we review reports within 24 hours and suspend abusive accounts from our admin console. A suspended account can no longer connect, call, or send messages.
- Contact: support@alshaye.ai and https://mawja.alshaye.ai/en/support/

How to test (two iPhones are needed):
1. Install the app on both devices and open it once on each. Allow the microphone when asked.
2. On device A, tap the (+) button, choose “Invite a friend”, enter a name (at least 3 characters), and share or copy the invite link. A QR code for the same link is shown on that screen.
3. Open the link on device B (or scan the QR code with the Camera app). The app opens on an “Add” card. Tap “Add”. Both devices now have each other as a contact.
4. Calls: tap “Contacts”, then tap the contact to call. The other device rings through the system call screen (CallKit), even if the app is closed.
5. Chats: in “Contacts”, tap the message icon next to the contact. Accept the Terms of Use sheet, then send a message. Allow notifications when asked. Close the app on the other device and send another message to see the notification.
6. Reactions and replies: touch and hold a message. Report and block: the (⋯) button at the top of the chat.
7. Appearance: tap the gear at the top of the home screen, then “Appearance”.

Technical notes:
- Audio is sent directly between the two devices with WebRTC, using STUN servers only. There is no TURN or media relay, so audio never passes through our server. On some restricted networks a direct path cannot be found, and the app shows “A direct connection could not be made”. Testing on ordinary Wi‑Fi works.
- Incoming calls use PushKit VoIP notifications and are always reported to CallKit. Message notifications are regular alert notifications.
- The microphone is the only sensor used. The camera usage string exists only because the WebRTC library contains camera code; the app is audio only and never opens the camera.
- Local Network access is requested so that two devices on the same Wi‑Fi can connect directly.
- Users can delete all their data, including waiting messages, from Settings > “Delete my data”.
- The app is available in Arabic and English. The language button is at the top of the home screen.
```

### Attachment

لا يوجد.

## 5. App Privacy (قرار صاحب التطبيق)

الإجابات الحالية من 1.1 تبقى، ويُضاف ما يخص المحادثات:

| Data type | Purpose | Linked to the user | Used for tracking | الحالة |
|---|---|---|---|---|
| Identifiers → User ID | App Functionality | Yes | No | موجود |
| Contact Info → Name | App Functionality | Yes | No | موجود |
| Location → Coarse Location | Analytics | No | No | موجود |
| Usage Data → Product Interaction | Analytics | No | No | موجود |
| Other Data → Other Data Types | App Functionality | Yes | No | من 1.1 إن اعتُمد |
| **User Content → Emails or Text Messages** | **App Functionality** | **Yes** | **No** | **جديد** |

سبب البند الجديد: البلاغ يرسل إلينا آخر ثلاث رسائل وصلت المبلِّغ من الشخص المبلَّغ عنه، بنص مقروء ومع المعرّفين. هذه بيانات نجمعها فعلًا، فيجب الإفصاح عنها.

أما الرسائل العادية فلا نستطيع قراءتها لأنها مشفّرة بين الطرفين، والرسالة المنتظرة تُحذف بعد استلامها. هذه لا تُعدّ بيانات «مجموعة».

سياسة الخصوصية في الموقع محدَّثة وتشرح المحادثات والإشعارات والبلاغ (آخر تحديث 26 نوفمبر 2026).

## 6. أسئلة أخرى قد تظهر

| السؤال | الجواب |
|---|---|
| Age Rating | **يتغير غالبًا.** في الاستبيان أجب `Yes` عن وجود محادثة أو محتوى من المستخدمين (Messaging and Chat / User-Generated Content). قد يرتفع التصنيف إلى 13+، وهذا مناسب لأن الشروط تشترط 13 عامًا. **قرار صاحب التطبيق** |
| Export Compliance / Encryption | تبقى `ITSAppUsesNonExemptEncryption = false`. تشفير المحادثات يستخدم CryptoKit من نظام Apple بخوارزميات قياسية، وتشفير الصوت قياسي في WebRTC. إن سألت Apple فالجواب: التشفير مقتصر على ما في نظام التشغيل وبروتوكولات قياسية (معفى). **قرار صاحب التطبيق** |
| Advertising Identifier (IDFA) | `No` |
| In-App Purchases / Subscriptions | لا يوجد |
| Version Release | `Manually release this version` (**قرار صاحب التطبيق**) |
| Phased Release for Automatic Updates | `Release update to all users immediately` |
| Reset iOS Summary Rating | `Keep existing rating` |

## 7. ما يفعله صاحب التطبيق قبل الإرسال وبعده

قبل الضغط على Submit:

1. **تجربة البناء 33 على آيفونين:**
   - تظهر نافذة الشروط أول مرة فقط، ويعمل «ليس الآن».
   - الإرسال والإشعار والتطبيق مغلق.
   - البلاغ والحظر.
   - المظهر الفاتح.
2. **قرارات** App Privacy والتصنيف العمري والعنوان الفرعي.
3. **صفحة البلاغات في لوحة الإدارة:** تأكد أنك تعرف مكانها. الشروط تعد بمراجعة البلاغات خلال 24 ساعة، والمراجع قد يسأل عن ذلك.

بعد موافقة Apple:

1. الضغط على Release.
2. **أندرويد:** المحادثات غير موجودة فيه بعد. من يراسل صديقًا على أندرويد تظهر له المحادثة غير متاحة، والمكالمات تعمل بين الجميع.
3. **التحديث الإلزامي إلى 33:** اختياري. 1.1 و1.2 تعملان معًا، ويُرفع الرقم بعد ظهور التحديث في المتجر بيوم إن أراد صاحب التطبيق.
