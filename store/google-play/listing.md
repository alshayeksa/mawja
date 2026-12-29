# موجة | Mawja — بيانات الرفع إلى Google Play

هذا الملف فيه كل ما يُدخل في Google Play Console لتطبيق موجة، للإصدار **1.2** (المكالمات، والمحادثات المشفّرة، والمظهر، والودجت)، مرتبًا بترتيب أقسام الموقع، ومعه مكان الحزمة والصور. أسماء الحقول بالإنجليزية كما تظهر في Play Console، والقيمة تحت كل حقل تُنسخ كما هي.

## تعليمات لمن ينفّذ الرفع

1. أدخل القيم كما هي، ولا تُعد صياغة النصوص ولا تترجمها: النص العربي للغة العربية، والإنجليزي للإنجليزية.
2. ما كُتب أمامه **«يملؤه صاحب التطبيق»** لا تخترع له قيمة. اتركه فارغًا واسأل.
3. ما كُتب أمامه **«قرار صاحب التطبيق»** فيه اقتراح، ولا يُعتمد إلا بعد موافقته.
4. ارفع الحزمة إلى مسار **Internal testing** فقط. **لا تنشئ إصدارًا في Production ولا تضغط «Send for review» أو «Start rollout to Production»** إلا بطلب صريح من صاحب التطبيق.
5. لا تغيّر السعر بعد ضبطه مجانيًا (التطبيق المجاني لا يمكن جعله مدفوعًا لاحقًا)، ولا بيانات الحساب والدفع.
6. **اسم الحزمة `ai.alshaye.mawja` يصير دائمًا عند أول رفع للحزمة.** تأكد أنه هو قبل الرفع.
7. إن رفض الموقع قيمة (طول زائد، مقاس صورة، خطأ في الحزمة) فتوقف وأبلغ بالرسالة كما ظهرت.

## 1. إنشاء التطبيق (Create app)

| الحقل | القيمة |
|---|---|
| App name | `موجة` (للعربية) و`Mawja` (للإنجليزية) |
| Default language | Arabic – ar |
| App or game | App |
| Free or paid | Free |
| الإقرارات (Developer Program Policies, US export laws) | يوافق عليها صاحب التطبيق بنفسه |

## 2. آخر إصدار (الحزمة)

| الحقل | القيمة |
|---|---|
| Package name | `ai.alshaye.mawja` |
| Version name | `1.2` |
| Version code | `3` |
| ملف الحزمة | `C:\Users\shaye\Downloads\Mawja-google-play\mawja-1.2-3.aab` |
| نسخة منها | `d:\projects\mawja\android\app\build\outputs\bundle\release\app-release.aab` |
| الصيغة | Android App Bundle (AAB) موقّعة بمفتاح الرفع (upload key) |
| أقل نظام | Android 8.0 (API 26) |
| Target SDK | 36 |

### App signing

اختر **Use Google-generated key** (Play App Signing، وهو الافتراضي). مفتاح الرفع الذي وُقّعت به الحزمة يبقى عند صاحب التطبيق ولا يُرفع.

### Internal testing ← Create new release

- App bundle: الملف أعلاه.
- Release name: `1.2 (3)`
- Release notes:

```
<ar>
موجة 1.2: مكالمات صوتية مباشرة، ومحادثات مشفّرة بين الجوالين، وودجت للشاشة الرئيسية، وستة ألوان مع وضع فاتح وداكن.
</ar>
<en-US>
Mawja 1.2: direct voice calls, chats encrypted between the two phones, Home screen widgets, and six colors with light and dark mode.
</en-US>
```

إن كان في Play Console إصدار سابق بالرقم `1` أو `2`، فالرقم `3` أكبر منهما ويُقبل. إن رُفض لأن الرقم مستخدم، فتوقف وأبلغ: يُبنى بالرقم التالي.

- Testers: قائمة بريد المختبِرين **يملؤها صاحب التطبيق**.

**قبل الإنتاج (Production):** حسابات المطوّرين الشخصية التي أُنشئت بعد 13 نوفمبر 2023 يشترط Google عليها اختبارًا مغلقًا (Closed testing) بـ12 مختبِرًا على الأقل لمدة 14 يومًا متواصلة قبل طلب النشر. يظهر هذا الشرط في لوحة التطبيق إن كان ينطبق على الحساب.

## 3. Main store listing

### App name (30 حرفًا كحد أقصى) — قرار صاحب التطبيق

مقترح يذكر المحادثات:

- Arabic: `موجة: مكالمات ومحادثات` (22 حرفًا)
- English (United States): `Mawja: Calls & Chats` (20 حرفًا)

البديل الحالي: `موجة: مكالمات صوتية مباشرة` و`Mawja: Direct Voice Calls`.

### Short description (80 حرفًا كحد أقصى)

Arabic (72 حرفًا):

```
مكالمات ومحادثات مشفّرة بين جوالك وجوال من تحب. بلا رقم جوال وبلا تسجيل.
```

English (United States) (79 حرفًا):

```
Direct calls and encrypted chats with your people. No phone number, no sign-up.
```

### Full description (4000 حرف كحد أقصى)

Arabic:

```
موجة تطبيق مكالمات ومحادثات بسيط: صوتك ورسائلك تذهب من جوالك إلى جوال الطرف الآخر، ولا يستطيع أحد غيركما سماعها أو قراءتها.

بلا تسجيل
لا رقم جوال، ولا بريد، ولا كلمة سر. تفتح التطبيق وتبدأ.

مكالمات مباشرة
الصوت يمر بين الجهازين مباشرة متى أمكن، ومشفّرًا دائمًا فلا يسمعه أحد غيركما. وأثناء المكالمة تستطيع تشغيل الكاميرا ليراك من تكلّمه، ولا تعمل إلا بضغطتك. خادمنا يوصل الدعوة فقط وينسّق بدء المكالمة. يصلك إشعار مكالمة واردة فيه «قبول» و«رفض»، حتى لو كان التطبيق مغلقًا.

محادثات مشفّرة
الرسائل مشفّرة بين الجوالين، ومفتاح فك التشفير لا يغادر جوالك. تعرف متى يكتب صديقك ومتى قرأ رسالتك، وتستطيع الرد على رسالة بعينها والتفاعل بالرموز والحذف عند الجميع. وإشعار الرسالة يُفك تشفيره داخل جوالك.

بسيط
أرسل رابط دعوتك لمن تريد بأي تطبيق مراسلة، أو اعرض رمز QR. يضغط صديقك الرابط فيُضاف كل منكما عند الآخر، وبعدها الاتصال أو المراسلة بضغطة واحدة.

كيف يعمل
١. اضغط (+) وأرسل رابط الدعوة.
٢. صديقك يضغط الرابط ثم «إضافة».
٣. اضغط على اسمه لتتصل، أو على أيقونة الرسالة لتراسله.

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
موجة يفضّل الاتصال المباشر بين الجهازين. بعض الشبكات المقيّدة تمنع هذا النوع من الاتصال، وعندها جرّب شبكة Wi‑Fi أخرى أو بيانات الجوال.

يعمل بين أندرويد والآيفون. التطبيق بالعربية والإنجليزية، وتبدّل اللغة بزر واحد.
```

English (United States):

```
Mawja is a simple app for calls and chats: your voice and your messages go from your phone to the other person's phone, and no one else can hear or read them.

No sign-up
No phone number, no email, no password. Open the app and start.

Direct calls
Audio goes directly between the two devices whenever possible, and it is always encrypted so no one else can hear it. During a call you can turn on your camera so they can see you. It only turns on when you tap it. Our server only delivers the invitation and helps the call get started. You get an incoming call notification with Accept and Decline, even when the app is closed.

Encrypted chats
Messages are encrypted between the two phones, and the key to decrypt them never leaves your phone. See when your friend is typing and when they read your message, reply to a specific message, react with emoji, and delete for everyone. Message notifications are decrypted on your phone.

Simple
Send your invite link with any messaging app, or show your QR code. Your friend taps the link and you are both added to each other. After that, calling or messaging takes one tap.

How it works
1. Tap (+) and send your invite link.
2. Your friend taps the link, then “Add”.
3. Tap their name to call, or the message icon to chat.

Closer than one tap
• Home screen widgets that call the people you choose right away.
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
Mawja prefers a direct connection between the two devices. Some restricted networks block this kind of connection. If that happens, try another Wi‑Fi network or mobile data.

Works between Android and iPhone. The app is available in Arabic and English, and you can switch with one button.
```

### Graphics

| العنصر | المقاس المطلوب | الملف |
|---|---|---|
| App icon | 512×512 PNG | `d:\projects\mawja\store\google-play\icon-512.png` |
| Feature graphic (عربي) | 1024×500 | `d:\projects\mawja\store\google-play\feature-graphic-ar.png` |
| Feature graphic (إنجليزي) | 1024×500 | `d:\projects\mawja\store\google-play\feature-graphic-en.png` |
| Phone screenshots (عربي) | 1080×1920، سبع صور | `d:\projects\mawja\store\google-play\screenshots\ar\` |
| Phone screenshots (إنجليزي) | 1080×1920، سبع صور | `d:\projects\mawja\store\google-play\screenshots\en\` |
| Foldable screenshots (عربي) | 1536×1536، 1600×1200، 1200×1920 | `d:\projects\mawja\store\google-play\screenshots\foldable\ar\` |
| Foldable screenshots (إنجليزي) | 1536×1536، 1600×1200، 1200×1920 | `d:\projects\mawja\store\google-play\screenshots\foldable\en\` |

احذف صور الإصدار السابق إن وُجدت، وارفع السبع بالترتيب:

1. `1-home.png`: الشاشة الرئيسية
2. `2-video.png`: مكالمة الفيديو (رسم توضيحي، لا صورة شخص)
3. `3-chat.png`: المحادثة
4. `4-appearance.png`: صفحة المظهر
5. `5-add.png`: إضافة صديق برابط
6. `6-call.png`: أثناء المكالمة
7. `7-invite.png`: دعوة صديق برابط أو رمز QR

لا فيديو (YouTube URL فارغ)، ولا صور للأجهزة اللوحية أو الساعات أو التلفاز.

**صور الأجهزة القابلة للطي** لقطات من التطبيق نفسه (نسخة debug) على محاكي أندرويد بأسماء تجريبية، لا رسم: الرئيسية 1536×1536 (كثافة 320)، والمحادثة 1600×1200 (كثافة 320)، والرئيسية 1200×1920 (كثافة 400)، بأمري `wm size` و`wm density` ووضع العرض التجريبي لشريط الحالة. لقطة 1600×1200 بنسخة مؤقتة بلا `screenOrientation="portrait"`، لأن أندرويد 16 يتجاهل هذا القفل على الشاشات الكبيرة، والمحاكي أندرويد 11. في الأنظمة الأقدم يظهر التطبيق في الوضع الأفقي بشريطين على الجانبين.

**تنبيه لصاحب التطبيق:** صور شاشة الجوال رسم مطابق لتصميم التطبيق بنصوص نسخة أندرويد، داخل إطار جوال مع عنوان، وليست لقطات من جهاز. رمز QR فيها لرابط تجريبي بمعرّف وهمي.

## 4. Store settings

| الحقل | القيمة |
|---|---|
| App category | `Communication` |
| Tags | يختار صاحب التطبيق حتى 5 من قائمة Google (مقترح: Calling، Communication) |
| Email address | `support@alshaye.ai` |
| Phone number | فارغ (يظهر للعامة في المتجر) |
| Website | `https://mawja.alshaye.ai` |
| External marketing | يُترك على الافتراضي |

## 5. App content (Policy)

### Privacy policy

`https://mawja.alshaye.ai/privacy/`

(النسخة الإنجليزية: `https://mawja.alshaye.ai/en/privacy/`. السياسة تذكر أندرويد وFirebase وKeystore.)

### App access

اختر **All or some functionality is restricted** واكتب التعليمات التالية (لا يوجد حساب ولا كلمة سر، لكن الاتصال يحتاج جهازين):

```
No account, login, or password is needed. To test calls and chats, two devices are needed. People can only call or message someone who added them with a personal invite link; there is no public directory and no search for strangers.
1. Install the app on two devices (Android or iPhone) and open it once on each. Allow the microphone and notifications when asked.
2. On device A, tap (+), choose "Invite a friend", enter a name (at least 3 characters), and share or copy the invite link. A QR code for the same link is shown on that screen.
3. Open the link on device B, or scan the QR code with its camera. The app opens on an "Add" card. Tap "Add". Both devices now have each other as a contact.
4. Tap the contact to call. The other device shows an incoming call notification with Accept and Decline, even when the app is closed.
5. Chats: in Contacts, tap the message icon next to the contact. Accept the one-time Terms of Use sheet, then send a message. Messages are end-to-end encrypted.
6. Report and block: in a chat, tap the menu (three dots) at the top, then Report or Block. Reports reach us with the last three messages received from that person; we review them within 24 hours and suspend abusive accounts.
Terms of Use: https://mawja.alshaye.ai/en/terms/
Audio goes directly between the two devices (WebRTC, STUN servers only). Some restricted networks block direct connections; ordinary Wi-Fi works.
```

### Ads

`No, my app does not contain ads`

### Content rating (IARC questionnaire) — قرار صاحب التطبيق

| السؤال | الجواب المقترح |
|---|---|
| Email address | `support@alshaye.ai` |
| Category | الفئة الخاصة بتطبيقات التواصل أو «All other app types» حسب ما يعرضه الاستبيان |
| Violence, fear, sexuality, language, controlled substances, gambling | `No` لكل واحد |
| Does the app allow users to interact or exchange content (voice, text, images)? | `Yes` (مكالمات صوتية ومحادثات نصية بين شخصين أضاف أحدهما الآخر برابط) |
| Does the app share the user's current physical location with other users? | `No` |
| Does the app allow users to purchase digital goods? | `No` |
| Is the app a web browser or search engine? | `No` |

### Target audience and content — قرار صاحب التطبيق

- Target age groups: **18 and over** (مقترح، أبسط من جهة سياسات الأطفال. شروط الاستخدام وسياسة الخصوصية تشترطان 13 عامًا على الأقل، فيمكن أيضًا اختيار 13–15 و16–17 و18+، وكلاهما خارج سياسة الأسرة لأنهما فوق 13).
- Appeals to children: `No`

### News app

`No`

### Health apps / Financial features / Government apps

`No` / لا شيء / `No`

### Data safety — قرار صاحب التطبيق

المصدر: `d:\projects\mawja\docs\store-privacy.md`. اقتراح مبني على ما يفعله الكود، وليس رأيًا قانونيًا.

**Does your app collect or share any of the required user data types?** `Yes`

**Is all of the user data collected by your app encrypted in transit?** `Yes`

**Which of the following methods of account creation does your app support?** `My app does not allow users to create an account` (المعرّف يُنشأ تلقائيًا في الجهاز، بلا تسجيل ولا دخول).

**Do you provide a way for users to request that their data is deleted?** `Yes` (من داخل التطبيق: «الإعدادات» ← «حذف بياناتي»، أو بمراسلة `support@alshaye.ai`).

| Data type | Collected | Shared | Processed ephemerally | Required or optional | Purpose |
|---|---|---|---|---|---|
| Personal info → Name | Yes | No | Yes | Required | App functionality |
| Location → Approximate location | Yes | No | No | Required | Analytics |
| App activity → App interactions | Yes | No | No | Required | Analytics |
| Device or other IDs | Yes | No | No | Required | App functionality |
| Messages → Other in-app messages | Yes | No | No | Optional | Fraud prevention, security, and compliance |

توضيح لكل بند:

- **Name**: اسم العرض الذي يكتبه المستخدم. يمر عبر الخادم إلى الطرف الآخر ولا يُخزَّن (معالجة عابرة). وصوله للطرف الآخر بفعل المستخدم نفسه، فلا يُعدّ «مشاركة» حسب تعريف Google.
- **Approximate location**: الدولة فقط، يستنتجها Cloudflare من عنوان الاتصال، لإحصاءات يومية مجمّعة. لا تُخزَّن مع المعرّف.
- **App interactions**: أعداد يومية للأجهزة والمكالمات حسب الدولة.
- **Device or other IDs**: معرّف عشوائي يُنشأ في الجهاز ويُستخدم لتوجيه المكالمات والرسائل، ورمز إشعارات Firebase ليصل الاتصال والرسالة والتطبيق مغلق.
- **Other in-app messages**: عند البلاغ عن شخص تصلنا آخر ثلاث رسائل وصلت المبلِّغ منه، بنص مقروء، لنراجع البلاغ. اختياري (بفعل المستخدم). الرسائل العادية مشفّرة بين الطرفين ولا نستطيع قراءتها، والمنتظرة منها تُحذف بعد استلامها، فلا تُعدّ بيانات «مجموعة» بتعريف Google.

ما لا يُجمع إطلاقًا: رقم الجوال، البريد، جهات الاتصال، الموقع الدقيق، الصوت ومحتوى المكالمات، محتوى المحادثات (عدا البلاغ)، الصور، معرّف الإعلانات. لا إعلانات، ولا تحليلات Firebase، ولا تقارير أعطال.

### Foreground service permissions

التطبيق يعلن نوعين للخدمة الظاهرة. Play Console يطلب لكل نوع وصفًا ورابط فيديو قصير يُظهر الاستخدام.

| النوع | الوصف المقترح |
|---|---|
| `microphone` | `Keeps the microphone and call audio active during an ongoing voice call when the user leaves the app. Shown as an ongoing call notification with an End button. Stops when the call ends.` |
| `phoneCall` | `Rings for an incoming voice call when the app is not in the foreground, showing an incoming call notification with Accept and Decline. Mawja is a voice calling app that manages its own calls. Stops when the call is answered, declined, or missed.` |

- Video link: **يملؤه صاحب التطبيق**. الفيديو جاهز في `C:\Users\shaye\Downloads\Mawja-google-play\mawja-foreground-service-demo.mp4`، ويُرفع إلى YouTube كغير مدرج (Unlisted) ثم يُلصق رابطه.

### Full-screen intent permission

اختر الاستخدام **Calling** (التطبيق يعرض شاشة المكالمة الواردة فوق القفل).

## 6. الدول والسعر

| الحقل | القيمة |
|---|---|
| Countries / regions | كل الدول المتاحة |
| Price | Free |
| In-app products / Subscriptions | لا يوجد |

## 7. ما ينقص قبل الإرسال للمراجعة

1. **رابط فيديو الخدمة الظاهرة** على YouTube (القسم 5). الملف جاهز.
2. **قائمة المختبِرين** للاختبار الداخلي، ثم الاختبار المغلق إن طلبه Google (12 مختبِرًا لمدة 14 يومًا للحسابات الشخصية الجديدة).
3. **قرارات صاحب التطبيق**: اسم التطبيق، التصنيف العمري، الجمهور المستهدف، Data safety.
4. **المكالمات على جوال حقيقي**: جُرّبت المحادثات والإشعارات على Galaxy A56 مع الخادم الحقيقي. المكالمات في 1.2 لم تُجرَّب بعد بين جهازين.
5. **رابط التحديث**: بعد النشر يعمل زر «تحديث» في التطبيق تلقائيًا، فهو يشير إلى صفحة التطبيق في المتجر.

سياسة الخصوصية وشروط الاستخدام وصفحة الدعم منشورة وتشمل المحادثات وأندرويد.
