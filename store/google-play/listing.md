# موجة | Mawja — بيانات الرفع إلى Google Play

هذا الملف فيه كل ما يُدخل في Google Play Console لتطبيق موجة، مرتبًا بترتيب أقسام الموقع، ومعه مكان الحزمة والصور. أسماء الحقول بالإنجليزية كما تظهر في Play Console، والقيمة تحت كل حقل تُنسخ كما هي.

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
| Version name | `1.0` |
| Version code | `1` |
| ملف الحزمة | `C:\Users\shaye\Downloads\Mawja-google-play\mawja-1.0-1.aab` |
| نسخة منها | `d:\projects\mawja\android\app\build\outputs\bundle\release\app-release.aab` |
| الصيغة | Android App Bundle (AAB) موقّعة بمفتاح الرفع (upload key) |
| أقل نظام | Android 8.0 (API 26) |
| Target SDK | 36 |

### App signing

اختر **Use Google-generated key** (Play App Signing، وهو الافتراضي). مفتاح الرفع الذي وُقّعت به الحزمة يبقى عند صاحب التطبيق ولا يُرفع.

### Internal testing ← Create new release

- App bundle: الملف أعلاه.
- Release name: `1.0 (1)`
- Release notes:

```
<ar>
الإصدار الأول من موجة.
</ar>
<en-US>
The first release of Mawja.
</en-US>
```

- Testers: قائمة بريد المختبِرين **يملؤها صاحب التطبيق**.

**قبل الإنتاج (Production):** حسابات المطوّرين الشخصية التي أُنشئت بعد 13 نوفمبر 2023 يشترط Google عليها اختبارًا مغلقًا (Closed testing) بـ12 مختبِرًا على الأقل لمدة 14 يومًا متواصلة قبل طلب النشر. يظهر هذا الشرط في لوحة التطبيق إن كان ينطبق على الحساب.

## 3. Main store listing

### App name (30 حرفًا كحد أقصى)

- Arabic: `موجة: مكالمات صوتية مباشرة`
- English (United States): `Mawja: Direct Voice Calls`

### Short description (80 حرفًا كحد أقصى)

Arabic:

```
مكالمات صوتية مباشرة بين جوالك وجوال من تحب. بلا رقم جوال وبلا تسجيل.
```

English (United States):

```
Direct voice calls between your phone and theirs. No phone number, no sign-up.
```

### Full description (4000 حرف كحد أقصى)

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
٣. اضغط على اسمه لتتصل. يصله إشعار مكالمة واردة فيه «قبول» و«رفض»، حتى لو كان التطبيق مغلقًا.

الخصوصية أولًا
• لا نجمع رقمك ولا بريدك ولا جهات اتصال جوالك.
• لا نسجّل مكالماتك ولا نستطيع سماعها.
• جهات اتصالك وسجل مكالماتك تبقى في جوالك فقط.
• تحذف بياناتك من الخادم متى شئت من داخل التطبيق.
• تحظر من لا تريد أن يتصل بك.

ملاحظة
موجة يعتمد على الاتصال المباشر بين الجهازين دون خادم وسيط للصوت. بعض الشبكات المقيّدة تمنع هذا النوع من الاتصال، وعندها جرّب شبكة Wi‑Fi أخرى أو بيانات الجوال.

يعمل بين أندرويد والآيفون. التطبيق بالعربية والإنجليزية، وتبدّل اللغة بزر واحد.
```

English (United States):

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
3. Tap their name to call. They get an incoming call notification with Accept and Decline, even when the app is closed.

Privacy first
• We do not collect your number, your email, or your phone's contacts.
• Calls are never recorded, and we cannot listen to them.
• Your contacts and call history stay on your phone.
• You can delete your data from the server at any time, from inside the app.
• You can block anyone you do not want to hear from.

Please note
Mawja relies on a direct connection between the two devices, with no relay server for audio. Some restricted networks block this kind of connection. If that happens, try another Wi‑Fi network or mobile data.

Works between Android and iPhone. The app is available in Arabic and English, and you can switch with one button.
```

### Graphics

| العنصر | المقاس المطلوب | الملف |
|---|---|---|
| App icon | 512×512 PNG | `d:\projects\mawja\store\google-play\icon-512.png` |
| Feature graphic (عربي) | 1024×500 | `d:\projects\mawja\store\google-play\feature-graphic-ar.png` |
| Feature graphic (إنجليزي) | 1024×500 | `d:\projects\mawja\store\google-play\feature-graphic-en.png` |
| Phone screenshots (عربي) | 1080×1920، أربع صور | `d:\projects\mawja\store\google-play\screenshots\ar\` |
| Phone screenshots (إنجليزي) | 1080×1920، أربع صور | `d:\projects\mawja\store\google-play\screenshots\en\` |

ترتيب صور الشاشة لكل لغة:

1. `1-home.png` — الشاشة الرئيسية
2. `2-add.png` — إضافة صديق برابط
3. `3-call.png` — أثناء المكالمة
4. `4-invite.png` — دعوة صديق برابط أو رمز QR

لا فيديو (YouTube URL فارغ)، ولا صور للأجهزة اللوحية أو الساعات أو التلفاز.

**تنبيه لصاحب التطبيق:** صور الشاشة رسم مطابق لتصميم التطبيق بنصوص نسخة أندرويد، داخل إطار جوال مع عنوان، وليست لقطات من جهاز. رمز QR فيها لرابط تجريبي بمعرّف وهمي.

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
No account, login, or password is needed. To test a call, two devices are needed.
1. Install the app on two devices (Android or iPhone) and open it once on each. Allow the microphone and notifications when asked.
2. On device A, tap (+), choose "Invite a friend", enter a name (at least 3 characters), and share or copy the invite link. A QR code for the same link is shown on that screen.
3. Open the link on device B, or scan the QR code with its camera. The app opens on an "Add" card. Tap "Add". Both devices now have each other as a contact.
4. Tap the contact to call. The other device shows an incoming call notification with Accept and Decline, even when the app is closed.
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
| Does the app allow users to interact or exchange content (voice, text, images)? | `Yes` (مكالمات صوتية بين شخصين) |
| Does the app share the user's current physical location with other users? | `No` |
| Does the app allow users to purchase digital goods? | `No` |
| Is the app a web browser or search engine? | `No` |

### Target audience and content — قرار صاحب التطبيق

- Target age groups: **18 and over** (مقترح، أبسط من جهة سياسات الأطفال. سياسة الخصوصية تقول إن التطبيق غير موجّه لمن هم دون 13).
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

**Do you provide a way for users to request that their data is deleted?** `Yes` (من داخل التطبيق: «عن التطبيق» ← «حذف بياناتي»، أو بمراسلة `support@alshaye.ai`).

| Data type | Collected | Shared | Processed ephemerally | Required or optional | Purpose |
|---|---|---|---|---|---|
| Personal info → Name | Yes | No | Yes | Required | App functionality |
| Location → Approximate location | Yes | No | No | Required | Analytics |
| App activity → App interactions | Yes | No | No | Required | Analytics |
| Device or other IDs | Yes | No | No | Required | App functionality |

توضيح لكل بند:

- **Name**: اسم العرض الذي يكتبه المستخدم. يمر عبر الخادم إلى الطرف الآخر ولا يُخزَّن (معالجة عابرة). وصوله للطرف الآخر بفعل المستخدم نفسه، فلا يُعدّ «مشاركة» حسب تعريف Google.
- **Approximate location**: الدولة فقط، يستنتجها Cloudflare من عنوان الاتصال، لإحصاءات يومية مجمّعة. لا تُخزَّن مع المعرّف.
- **App interactions**: أعداد يومية للأجهزة والمكالمات حسب الدولة.
- **Device or other IDs**: معرّف عشوائي يُنشأ في الجهاز ويُستخدم لتوجيه المكالمات، ورمز إشعارات Firebase ليصل الاتصال والتطبيق مغلق.

ما لا يُجمع إطلاقًا: رقم الجوال، البريد، جهات الاتصال، الموقع الدقيق، الصوت ومحتوى المكالمات، الصور، معرّف الإعلانات. لا إعلانات، ولا تحليلات Firebase، ولا تقارير أعطال.

### Foreground service permissions

التطبيق يعلن نوعين للخدمة الظاهرة. Play Console يطلب لكل نوع وصفًا ورابط فيديو قصير يُظهر الاستخدام.

| النوع | الوصف المقترح |
|---|---|
| `microphone` | `Keeps the microphone and call audio active during an ongoing voice call when the user leaves the app. Shown as an ongoing call notification with an End button. Stops when the call ends.` |
| `phoneCall` | `Rings for an incoming voice call when the app is not in the foreground, showing an incoming call notification with Accept and Decline. Mawja is a voice calling app that manages its own calls. Stops when the call is answered, declined, or missed.` |

- Video link: **يملؤه صاحب التطبيق** (فيديو قصير من الجوال: مكالمة واردة والتطبيق مغلق، ثم الخروج من التطبيق أثناء المكالمة. يُرفع إلى YouTube كغير مدرج أو Google Drive برابط عام).

### Full-screen intent permission

اختر الاستخدام **Calling** (التطبيق يعرض شاشة المكالمة الواردة فوق القفل).

## 6. الدول والسعر

| الحقل | القيمة |
|---|---|
| Countries / regions | كل الدول المتاحة |
| Price | Free |
| In-app products / Subscriptions | لا يوجد |

## 7. ما ينقص قبل الإرسال للمراجعة

1. **نشر الخادم**: سياسة الخصوصية وصفحة الدعم حُدّثتا لتشملا أندرويد (Firebase، Keystore، أذونات الإشعارات والخدمة الظاهرة)، لكن التحديث في الكود فقط حتى يُنشر الخادم. Google يراجع رابط السياسة.
2. **فيديو الخدمة الظاهرة** (القسم 5).
3. **قائمة المختبِرين** للاختبار الداخلي.
4. **قرارات صاحب التطبيق**: التصنيف العمري، الجمهور المستهدف، Data safety.
5. **تجربة نسخة النشر على جوال حقيقي** قبل الإنتاج: جُرّبت على المحاكي فقط (الإضافة والمكالمة)، ولم تُجرَّب إشعاراتها.
6. **رابط التحديث**: بعد النشر في Google Play يعمل زر «تحديث» تلقائيًا، فهو يشير من الآن إلى صفحة التطبيق في المتجر.
