// يبني موقع موجة الثابت في public/ : الرئيسية، الأسعار، الخصوصية، الشروط، الاسترداد، الدعم — بالعربية والإنجليزية.
// التشغيل: node site/build.mjs   (الصور من site/render-shots.mjs)
// لا JavaScript في الموقع ولا طلبات لأطراف ثالثة: الخطوط والصور من نفس النطاق.
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { ribbon } from "./render-shots.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "public");

// بريد التواصل الذي يظهر في صفحتي الخصوصية والدعم. اتركه فارغًا لعرض رابط الموقع فقط.
const CONTACT_EMAIL = "support@alshaye.ai";
const DEV_SITE = "https://alshaye.ai";
const UPDATED = { ar: "25 نوفمبر 2026", en: "November 25, 2026" };

const paths = {
  ar: { home: "/", pricing: "/pricing/", privacy: "/privacy/", terms: "/terms/", refund: "/refund/", support: "/support/" },
  en: { home: "/en/", pricing: "/en/pricing/", privacy: "/en/privacy/", terms: "/en/terms/", refund: "/en/refund/", support: "/en/support/" },
};

// صاحب الخدمة كما يظهر في الشروط وصفحات الدفع
const OWNER = { ar: "شايع الشايع، مطوّر مستقل", en: "Shaye Alshaye, an independent developer" };

const common = {
  ar: {
    dir: "rtl", name: "موجة", latin: "MAWJA", other: "English", otherLang: "en",
    nav: { pricing: "الأسعار", privacy: "الخصوصية", terms: "الشروط", refund: "الاسترداد", support: "الدعم" },
    by: "تطوير", dev: "شايع الشايع", role: "مطوّر وخبير ذكاء اصطناعي",
    rights: "جميع الحقوق محفوظة.", updated: "آخر تحديث",
    contactTitle: "التواصل",
    contact: CONTACT_EMAIL
      ? `راسلنا على <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>، أو عبر موقع المطوّر <a href="${DEV_SITE}">alshaye.ai</a>.`
      : `تواصل معنا عبر موقع المطوّر <a href="${DEV_SITE}">alshaye.ai</a>.`,
  },
  en: {
    dir: "ltr", name: "Mawja", latin: "موجة", other: "العربية", otherLang: "ar",
    nav: { pricing: "Pricing", privacy: "Privacy", terms: "Terms", refund: "Refunds", support: "Support" },
    by: "By", dev: "Shaye Alshaye", role: "Developer & AI Expert",
    rights: "All rights reserved.", updated: "Last updated",
    contactTitle: "Contact",
    contact: CONTACT_EMAIL
      ? `Email us at <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>, or reach us through the developer's website <a href="${DEV_SITE}">alshaye.ai</a>.`
      : `Reach us through the developer's website <a href="${DEV_SITE}">alshaye.ai</a>.`,
  },
};

// ---------- الرئيسية ----------
const home = {
  ar: {
    title: "موجة — مكالمات صوتية مباشرة",
    description: "موجة: مكالمات صوتية مباشرة بين جوالك وجوال من تحب، بلا وسيط وبلا تسجيل.",
    tagline: "صوتك يصل مباشرة",
    lead: "مكالمات صوتية بين جوالك وجوال من تحب، بلا وسيط وبلا تسجيل.",
    soon: "قريبًا على App Store و Google Play",
    features: [
      ["مباشر", "صوتك يذهب من جوالك إلى جوال الطرف الآخر مباشرة، مشفّرًا بين الجهازين، ولا يمر بخوادمنا."],
      ["بلا تسجيل", "لا رقم جوال، ولا بريد، ولا كلمة سر. تفتح التطبيق وتبدأ."],
      ["بسيط", "أرسل رابطك لمن تريد. يضغطه فيُضاف كل منكما عند الآخر، ثم الاتصال بضغطة واحدة."],
    ],
    howTitle: "كيف يعمل",
    steps: [
      ["ادعُ صديقًا", "اضغط (+) وأرسل رابط الدعوة بأي تطبيق مراسلة."],
      ["إضافة بضغطة", "صديقك يضغط الرابط ثم «إضافة»، فتظهران في جهات اتصال بعضكما."],
      ["اتصل", "اضغط على الاسم. يرن عند صديقك، وبعد القبول تتحدثان مباشرة."],
    ],
    shots: ["الشاشة الرئيسية", "إضافة صديق بضغطة", "أثناء المكالمة"],
    privacyTitle: "الخصوصية أولًا",
    privacyText: "لا نجمع اسمك ولا رقمك ولا جهات اتصالك، ولا نسجّل مكالماتك. جهات الاتصال وسجل المكالمات تبقى في جوالك فقط.",
    privacyLink: "اقرأ سياسة الخصوصية",
  },
  en: {
    title: "Mawja — Direct voice calls",
    description: "Mawja: direct voice calls between your phone and theirs, with no middleman and no sign-up.",
    tagline: "Your voice, delivered directly",
    lead: "Voice calls between your phone and theirs, with no middleman and no sign-up.",
    soon: "Coming soon to the App Store and Google Play",
    features: [
      ["Direct", "Your voice travels straight from your phone to theirs, encrypted between the two devices. It never passes through our servers."],
      ["No sign-up", "No phone number, no email, no password. Open the app and start."],
      ["Simple", "Send your link to anyone. They tap it, you are both added to each other, and calling takes one tap."],
    ],
    howTitle: "How it works",
    steps: [
      ["Invite a friend", "Tap (+) and send your invite link with any messaging app."],
      ["Add in one tap", "Your friend taps the link, then “Add”. You both appear in each other's contacts."],
      ["Call", "Tap a name. Your friend's phone rings, and once they accept you talk directly."],
    ],
    shots: ["Home screen", "Add a friend in one tap", "During a call"],
    privacyTitle: "Privacy first",
    privacyText: "We do not collect your name, your number, or your contacts, and we never record calls. Your contacts and call history stay on your phone.",
    privacyLink: "Read the privacy policy",
  },
};

// ---------- سياسة الخصوصية ----------
const privacy = {
  ar: {
    title: "سياسة الخصوصية — موجة",
    description: "سياسة الخصوصية لتطبيق موجة للمكالمات الصوتية المباشرة.",
    heading: "سياسة الخصوصية",
    intro: "موجة تطبيق مكالمات صوتية مباشرة بين جهازين. صمّمناه ليعمل بأقل قدر ممكن من البيانات. توضّح هذه الصفحة ما يعالجه التطبيق وخادمه، وما لا يعالجانه.",
    sections: [
      ["ما لا نجمعه", [
        "لا حساب ولا تسجيل: لا نطلب رقم جوال ولا بريدًا ولا كلمة سر.",
        "لا نقرأ جهات الاتصال في جوالك ولا موقعك ولا صورك.",
        "لا نسجّل المكالمات ولا نحتفظ بمحتواها. الصوت لا يمر بخادمنا.",
        "لا إعلانات، ولا تتبّع إعلاني، ولا أدوات تحليل من أطراف أخرى، ولا نبيع أي بيانات. نحتفظ بإحصاءات استخدام مجمّعة نشرحها أدناه.",
      ]],
      ["ما يبقى في جوالك فقط", [
        "جهات الاتصال التي تضيفها داخل التطبيق وأسماؤها، وسجل مكالماتك، واللغة المختارة.",
        "هذه البيانات لا تُرفع إلى خادمنا.",
      ]],
      ["ما يصل إلى خادمنا", [
        "معرّف عشوائي ينشئه التطبيق عند أول فتح. يحتفظ به الخادم، وهو لا يدل على هويتك.",
        "مفتاح سري ينشئه التطبيق ويحفظه في سلسلة المفاتيح (Keychain) في الآيفون، ومشفّرًا بمفتاح في Android Keystore في أندرويد. يرسله التطبيق إلى الخادم عبر اتصال مشفّر عند كل اتصال ليثبت أن المعرّف لك. الخادم يحتفظ ببصمة مشفّرة (hash) للمفتاح فقط، لا بالمفتاح نفسه.",
        "اسم العرض الذي تكتبه محفوظ في جوالك. عند الدعوة أو الاتصال أو الإضافة يُرسل مع معرّفك إلى الطرف الآخر عبر خادمنا، وهو أيضًا جزء من رابط الدعوة الذي تشاركه. الخادم يمرّره ولا يخزّنه.",
        "رسائل إعداد المكالمة بين الجهازين تمر عبر الخادم ولا تُخزَّن.",
        "رمز إشعارات المكالمات لجهازك، ليصلك الاتصال والتطبيق مغلق. عند ورود اتصال نرسل إشعارًا يحمل معرّف المتصل واسمه ورقم غرفة المكالمة، عبر خدمة Apple للإشعارات في الآيفون، وعبر Firebase Cloud Messaging من Google في أندرويد. نحتفظ بآخر رمز فقط، ويُستبدل أو يُحذف عند تغيّره.",
        "يسأل التطبيق الخادم عند فتحه عن حالة الخدمة وأحدث إصدار مطلوب.",
      ]],
      ["إحصاءات الاستخدام", [
        "نعدّ يوميًا لكل دولة: الأجهزة التي اتصل تطبيقها بالخادم، والأجهزة الجديدة، ومحاولات الاتصال، والمكالمات التي قبلها الطرف الآخر. هذا العدّ تلقائي لكل المستخدمين، وغرضه معرفة حجم الاستخدام وتوزيعه.",
        "نعرف الدولة من رمز دولة توفّره Cloudflare مع كل اتصال، وهي تستنتجه من عنوان IP. نظام الإحصاءات عندنا لا يقرأ عنوان IP ولا يخزّنه. الدولة تقريبية وقد لا تطابق مكانك الفعلي، مثلًا عند استخدام VPN أو التجوال.",
        "رمز الدولة يبقى مع اتصال تطبيقك المفتوح بالخادم ومع غرفة المكالمة ما داما نشطين، ثم يزول. لا نخزّنه مع معرّفك.",
        "حتى لا يُعدّ جهازك مرتين في اليوم نحتفظ ببصمة مشفّرة لمعرّفك بمفتاح يتغير كل يوم، وتُحذف مع بداية اليوم التالي.",
        "ما يبقى بعد ذلك أعداد مجمّعة لكل دولة فقط، بلا معرّفات ولا عناوين.",
      ]],
      ["المكالمات والاتصال المباشر", [
        "الصوت ينتقل مباشرة بين الجهازين ومشفّرًا بينهما (DTLS-SRTP)، ولا يمر بخادمنا.",
        "لإنشاء اتصال مباشر يتبادل الجهازان عناوين الشبكة (IP) عبر خادمنا دون تخزينها، ولذلك يعرف جهاز الطرف الآخر عنوان IP الخاص بك أثناء المكالمة. هذه طبيعة أي اتصال مباشر بين جهازين.",
        "لمعرفة عنوانك العام يتصل التطبيق بخوادم STUN تشغّلها Cloudflare و Google. ترى هذه الخوادم عنوان IP فقط، ولا يمر بها الصوت.",
      ]],
      ["الأذونات", [
        "الميكروفون: يُستخدم أثناء المكالمة فقط.",
        "الشبكة المحلية (الآيفون): للاتصال المباشر بطرف على نفس شبكة Wi‑Fi.",
        "الإشعارات (أندرويد): لعرض المكالمة الواردة والمكالمة الفائتة، وشاشة المكالمة الواردة فوق القفل.",
        "الخدمة الظاهرة أثناء المكالمة (أندرويد): تُبقي الرنين والصوت يعملان إذا خرجت من التطبيق، وتظهر بإشعار فيه زر الإنهاء. تتوقف بانتهاء المكالمة.",
        "الكاميرا (الآيفون): التطبيق لا يستخدمها. قد يظهر إذنها في معلومات التطبيق لأن مكتبة الاتصال تدعمها تقنيًا.",
      ]],
      ["الأطراف الأخرى", [
        "خادمنا يعمل على شبكة Cloudflare، التي تعالج بيانات الاتصال التقنية (مثل عنوان IP) لتوصيل الطلبات وحماية الخدمة، وفق سياسة Cloudflare. لم نفعّل تسجيل الطلبات في خدمتنا.",
        "خدمة Apple للإشعارات (الآيفون) وFirebase Cloud Messaging من Google (أندرويد) توصلان إشعار المكالمة إلى جهازك وفق سياستيهما. لا نستخدم من Firebase غير الإشعارات: لا تحليلات ولا تقارير أعطال.",
        "متاجر التطبيقات (Apple و Google) تعالج بيانات التنزيل والتحديث وفق سياساتها.",
        "اشتراك «موجة بلس»، عند إطلاقه، يُدفع عبر App Store أو Google Play. المتجر يعالج الدفع وبياناته وفق سياسته، ولا تصلنا بيانات بطاقتك ولا حسابك في المتجر.",
        "رابط الدعوة الذي تشاركه يحتوي معرّفك واسم العرض. من يحصل عليه يستطيع الاتصال بك.",
      ]],
      ["الاحتفاظ والحذف", [
        "المعرّف وبصمة المفتاح ورمز الإشعارات وقائمة الحظر تبقى في الخادم إلى أن تحذفها.",
        "من داخل التطبيق: «عن التطبيق» ثم «حذف بياناتي». يحذف هذا من الخادم معرّفك وبصمة المفتاح ورمز الإشعارات وقائمة الحظر، ويحذف من جوالك المعرّف والمفتاح واسم العرض وجهات الاتصال وسجل المكالمات، ثم يبدأ التطبيق بمعرّف جديد. التطبيق يثبت ملكيتك للمعرّف بالمفتاح المحفوظ في جوالك.",
        "حذف التطبيق من الجوال يحذف جهات الاتصال وسجل المكالمات واسم العرض. في الآيفون، المعرّف والمفتاح محفوظان في سلسلة المفاتيح، وقد يُبقيهما النظام بعد حذف التطبيق فيُستخدمان من جديد عند إعادة التثبيت. في أندرويد يُحذفان مع التطبيق، ولا يُنسخان احتياطيًا. لحذفهما من الخادم أيضًا استخدم «حذف بياناتي» قبل حذف التطبيق.",
        "الأعداد المجمّعة السابقة تبقى بعد حذف بياناتك، لأنها لا ترتبط بك.",
        "إذا لم يعد التطبيق عندك، تواصل معنا. رابط الدعوة وحده لا يثبت أن المعرّف لك، فسنطلب تأكيدًا إضافيًا قبل الحذف.",
      ]],
      ["الأطفال", [
        "التطبيق غير موجّه للأطفال دون 13 عامًا، ولا نجمع عن قصد بيانات منهم.",
      ]],
      ["تغييرات هذه السياسة", [
        "إذا غيّرنا هذه السياسة سننشر النسخة الجديدة في هذه الصفحة مع تاريخ التحديث.",
      ]],
    ],
  },
  en: {
    title: "Privacy Policy — Mawja",
    description: "Privacy policy for Mawja, the direct voice calling app.",
    heading: "Privacy Policy",
    intro: "Mawja is an app for direct voice calls between two devices. It is designed to work with as little data as possible. This page explains what the app and its server process, and what they do not.",
    sections: [
      ["What we do not collect", [
        "No account and no sign-up: we do not ask for a phone number, an email address, or a password.",
        "We do not read your phone's contacts, your location, or your photos.",
        "We do not record calls or keep their content. Audio does not pass through our server.",
        "No ads, no advertising tracking, no third-party analytics tools, and we do not sell any data. We keep aggregated usage statistics, described below.",
      ]],
      ["What stays on your phone only", [
        "The contacts you add inside the app and their names, your call history, and your chosen language.",
        "This data is not uploaded to our server.",
      ]],
      ["What reaches our server", [
        "A random identifier that the app creates the first time it opens. The server keeps it, and it does not reveal who you are.",
        "A secret key that the app creates and stores in the Keychain on iPhone, and encrypted with an Android Keystore key on Android. The app sends it to the server over an encrypted connection each time it connects, to prove the identifier is yours. The server keeps only a hash of the key, not the key itself.",
        "The display name you type is stored on your phone. When you invite, call, or add someone, it is sent with your identifier to the other person through our server, and it is also part of the invite link you share. The server relays it and does not store it.",
        "Call setup messages between the two devices pass through the server and are not stored.",
        "Your device's call notification token, so calls can reach you when the app is closed. When someone calls you, we send a notification containing the caller's identifier, name, and call room number, through Apple's push service on iPhone and through Google's Firebase Cloud Messaging on Android. We keep only the latest token, and it is replaced or deleted when it changes.",
        "When the app opens, it asks the server for the service status and the minimum required version.",
      ]],
      ["Usage statistics", [
        "Each day, per country, we count: devices whose app connected to the server, new devices, call attempts, and calls the other person accepted. This counting is automatic for all users, and its purpose is to understand how much the app is used and where.",
        "We learn the country from a country code that Cloudflare provides with each connection, which it derives from the IP address. Our statistics system does not read or store IP addresses. The country is approximate and may not match where you actually are, for example when you use a VPN or are roaming.",
        "The country code stays with your app's open connection to the server and with the call room while they are active, then it is gone. We do not store it with your identifier.",
        "So that your device is not counted twice in a day, we keep a hash of your identifier made with a key that changes every day. It is deleted at the start of the next day.",
        "What remains afterwards is aggregated counts per country only, with no identifiers and no addresses.",
      ]],
      ["Calls and direct connection", [
        "Audio travels directly between the two devices, encrypted between them (DTLS-SRTP). It does not pass through our server.",
        "To set up a direct connection, the two devices exchange network (IP) addresses through our server, which does not store them. As a result, the other person's device learns your IP address during a call. This is inherent to any direct device-to-device connection.",
        "To discover your public address, the app contacts STUN servers operated by Cloudflare and Google. These servers see your IP address only. No audio passes through them.",
      ]],
      ["Permissions", [
        "Microphone: used only during a call.",
        "Local network (iPhone): to connect directly to someone on the same Wi‑Fi network.",
        "Notifications (Android): to show incoming and missed calls, and the incoming call screen over the lock screen.",
        "Foreground service during a call (Android): keeps ringing and audio working if you leave the app, shown as a notification with an End button. It stops when the call ends.",
        "Camera (iPhone): the app does not use it. The permission may be listed in the app's information because the calling library technically supports it.",
      ]],
      ["Other parties", [
        "Our server runs on Cloudflare's network, which processes technical connection data (such as IP addresses) to deliver requests and protect the service, under Cloudflare's own policy. We have not enabled request logging on our service.",
        "Apple's push notification service (iPhone) and Google's Firebase Cloud Messaging (Android) deliver the call notification to your device under their own policies. We use Firebase for notifications only: no analytics and no crash reporting.",
        "App stores (Apple and Google) process download and update data under their own policies.",
        "The Mawja Plus subscription, once launched, is paid through the App Store or Google Play. The store processes the payment and its data under its own policy. We never receive your card details or your store account.",
        "The invite link you share contains your identifier and display name. Anyone who has it can call you.",
      ]],
      ["Retention and deletion", [
        "The identifier, key hash, notification token, and block list remain on the server until you delete them.",
        "Inside the app: “About”, then “Delete my data”. This deletes your identifier, key hash, notification token, and block list from the server, and deletes the identifier, key, display name, contacts, and call history from your phone. The app then starts with a new identifier. The app proves you own the identifier with the key stored on your phone.",
        "Deleting the app from your phone deletes your contacts, call history, and display name. On iPhone, the identifier and key are stored in the Keychain, and the system may keep them after the app is deleted, so they can be used again if you reinstall. On Android they are deleted with the app and are not backed up. To delete them from the server as well, use “Delete my data” before deleting the app.",
        "Past aggregated counts remain after you delete your data, because they are not linked to you.",
        "If you no longer have the app, contact us. An invite link alone does not prove the identifier is yours, so we will ask for additional confirmation before deleting.",
      ]],
      ["Children", [
        "The app is not directed to children under 13, and we do not knowingly collect data from them.",
      ]],
      ["Changes to this policy", [
        "If we change this policy, we will publish the new version on this page with the updated date.",
      ]],
    ],
  },
};

// ---------- الدعم ----------
const support = {
  ar: {
    title: "الدعم — موجة",
    description: "الدعم والأسئلة الشائعة لتطبيق موجة.",
    heading: "الدعم",
    intro: "أجوبة لأكثر الأسئلة تكرارًا. إذا لم تجد ما تبحث عنه، تواصل معنا.",
    faq: [
      ["كيف أضيف صديقًا؟", "اضغط زر (+) ثم «دعوة صديق»، واكتب اسمك، وأرسل رابط الدعوة. عندما يضغط صديقك الرابط ويختار «إضافة» يظهر كل منكما في جهات اتصال الآخر. يمكنك أيضًا لصق رابط صديقك من (+) ثم «إضافة برابط»."],
      ["لماذا لا يصل اتصالي؟", "الاتصال يصل إلى الطرف الآخر حتى لو كان تطبيقه مغلقًا، بشرط أن يكون جواله متصلًا بالإنترنت وأن يكون قد فتح التطبيق مرة واحدة على الأقل بعد تثبيته. إذا ظهر أنه غير متاح، اطلب منه فتح التطبيق ثم أعد الاتصال."],
      ["ظهرت «تعذّر الاتصال المباشر». ماذا أفعل؟", "موجة يوصل الصوت مباشرة بين الجهازين دون خادم وسيط. بعض الشبكات، خصوصًا بعض شبكات الجوال والشبكات المقيّدة، تمنع هذا النوع من الاتصال. جرّب شبكة Wi‑Fi أخرى أو بدّل بين Wi‑Fi وبيانات الجوال، وأغلق أي VPN."],
      ["لا أسمع الطرف الآخر أو لا يسمعني", "تأكد من السماح للميكروفون: في الآيفون الإعدادات ← موجة ← الميكروفون، وفي أندرويد الإعدادات ← التطبيقات ← موجة ← الأذونات. تأكد أن الصوت مرفوع، وجرّب زر «مكبّر الصوت» أثناء المكالمة. إذا ظهر طلب إذن «الشبكة المحلية» فاختر «سماح»."],
      ["لا أسمع الرنين", "في الآيفون تظهر المكالمة الواردة بشاشة مكالمات النظام وترنّ مثل أي مكالمة. في أندرويد تظهر بإشعار مكالمة واردة فيه «قبول» و«رفض»، فتأكد من السماح لموجة بالإشعارات. إذا كان الجوال على الصامت أو في وضع تركيز أو عدم الإزعاج فقد لا تسمع الرنين."],
      ["كيف أغيّر اللغة؟", "من الشاشة الرئيسية اضغط زر 🌐 في الأعلى. يتبدل التطبيق بين العربية والإنجليزية فورًا ويحفظ اختيارك."],
      ["كيف أحذف جهة اتصال أو بياناتي؟", "لحذف جهة اتصال: اضغط عليها مطوّلًا ثم «حذف». لحذف كل بياناتك من الجوال ومن الخادم: اضغط (i) لفتح «عن التطبيق»، ثم «حذف بياناتي». بعدها يبدأ التطبيق بمعرّف جديد، وروابط دعوتك القديمة تتوقف عن العمل."],
      ["ظهرت «الخدمة متوقفة مؤقتًا» أو «يتوفر تحديث ضروري»", "الأولى تعني أننا أوقفنا الخدمة مؤقتًا للصيانة، وسيعود التطبيق تلقائيًا. الثانية تعني أن نسختك قديمة، فاضغط «تحديث»."],
    ],
  },
  en: {
    title: "Support — Mawja",
    description: "Support and frequently asked questions for Mawja.",
    heading: "Support",
    intro: "Answers to the most common questions. If you cannot find what you need, contact us.",
    faq: [
      ["How do I add a friend?", "Tap the (+) button, then “Invite a friend”, type your name, and send your invite link. When your friend taps the link and chooses “Add”, you both appear in each other's contacts. You can also paste a friend's link from (+), then “Add by link”."],
      ["Why doesn't my call go through?", "A call reaches the other person even when their app is closed, as long as their phone is online and they have opened the app at least once after installing it. If you see that they are not available, ask them to open the app and call again."],
      ["I see “A direct connection could not be made”. What should I do?", "Mawja sends audio directly between the two devices with no relay server. Some networks, especially certain mobile and restricted networks, block this kind of connection. Try another Wi‑Fi network, switch between Wi‑Fi and mobile data, and turn off any VPN."],
      ["I can't hear the other person, or they can't hear me", "Make sure microphone access is allowed: on iPhone, Settings > Mawja > Microphone; on Android, Settings > Apps > Mawja > Permissions. Check that the volume is up, and try the “Speaker” button during the call. If you are asked for “Local Network” access, choose “Allow”."],
      ["I can't hear the ringtone", "On iPhone, an incoming call appears on the system call screen and rings like any other call. On Android, it appears as an incoming call notification with Accept and Decline, so make sure Mawja is allowed to show notifications. If the phone is on silent, in a Focus mode, or in Do Not Disturb, you may not hear it ring."],
      ["How do I change the language?", "On the home screen, tap the 🌐 button at the top. The app switches between Arabic and English immediately and remembers your choice."],
      ["How do I delete a contact or my data?", "To delete a contact, touch and hold it, then choose “Delete”. To delete all your data from the phone and the server, tap (i) to open “About”, then “Delete my data”. The app then starts with a new identifier, and your old invite links stop working."],
      ["I see “Service is temporarily paused” or “An update is required”", "The first means we have paused the service for maintenance, and the app will resume automatically. The second means your version is out of date, so tap “Update”."],
    ],
  },
};


// ---------- الأسعار ----------
// موجة مجاني بالكامل الآن. «موجة بلس» سيُباع عبر App Store و Google Play (شهري وسنوي)، والسعر يُعلن عند إطلاقه.
const pricing = {
  ar: {
    title: "الأسعار — موجة",
    description: "أسعار موجة: التطبيق مجاني بالكامل حاليًا، وموجة بلس اشتراك شهري أو سنوي عبر App Store و Google Play.",
    heading: "الأسعار",
    intro: "موجة مجاني بالكامل الآن، بكل مزاياه، ولا يوجد اشتراك مدفوع بعد. «موجة بلس» اشتراك بخطة شهرية أو سنوية سيُباع عبر App Store و Google Play.",
    plans: [
      ["موجة بلس — شهري", "0", "شهريًا", "عند إطلاقه: يتجدد تلقائيًا كل شهر حتى تلغيه من متجرك."],
      ["موجة بلس — سنوي", "0", "سنويًا", "عند إطلاقه: يتجدد تلقائيًا كل سنة حتى تلغيه من متجرك."],
    ],
    freeNow: "مجاني حاليًا",
    includesTitle: "المتاح لك الآن مجانًا",
    includes: [
      "مكالمات صوتية مباشرة بين الجوالين، مشفّرة بين الجهازين.",
      "رنين المكالمة الواردة حتى والتطبيق مغلق.",
      "دعوة الأصدقاء برابط أو رمز QR، وإضافة متبادلة بضغطة.",
      "جهات الاتصال وسجل المكالمات في جوالك فقط.",
      "حظر المتصلين، وحذف بياناتك من الخادم متى شئت.",
      "العربية والإنجليزية، على الآيفون وأندرويد.",
    ],
    notesTitle: "الدفع والتجديد عند إطلاق موجة بلس",
    notes: [
      "الشراء داخل التطبيق عبر App Store في الآيفون، وعبر Google Play في أندرويد، ويُخصم المبلغ من حسابك في المتجر. السعر يظهر بعملة بلدك في المتجر قبل الشراء.",
      "الاشتراك يتجدد تلقائيًا بنهاية كل دورة (شهر أو سنة) ما لم تلغِه قبل نهايتها بـ24 ساعة على الأقل.",
      "الإلغاء من إعدادات متجرك: في الآيفون الإعدادات ← اسمك ← الاشتراكات، وفي أندرويد متجر Google Play ← الدفعات والاشتراكات ← الاشتراكات. يبقى الاشتراك فعالًا حتى نهاية الدورة المدفوعة.",
      "لا يُخصم أي مبلغ قبل إطلاق موجة بلس وموافقتك على الشراء في المتجر.",
      "الاسترداد يخضع لقواعد المتجر الذي اشتريت منه. التفاصيل في سياسة الاسترداد.",
    ],
    links: "اقرأ أيضًا",
  },
  en: {
    title: "Pricing — Mawja",
    description: "Mawja pricing: the app is completely free for now, and Mawja Plus is a monthly or yearly subscription through the App Store and Google Play.",
    heading: "Pricing",
    intro: "Mawja is completely free right now, with all of its features, and there is no paid subscription yet. Mawja Plus is a subscription with a monthly or yearly plan that will be sold through the App Store and Google Play.",
    plans: [
      ["Mawja Plus — Monthly", "0", "per month", "Once launched: renews automatically every month until you cancel in your store."],
      ["Mawja Plus — Yearly", "0", "per year", "Once launched: renews automatically every year until you cancel in your store."],
    ],
    freeNow: "Free for now",
    includesTitle: "Available to you now, for free",
    includes: [
      "Direct voice calls between phones, encrypted between the two devices.",
      "Incoming calls ring even when the app is closed.",
      "Invite friends with a link or a QR code, and add each other in one tap.",
      "Your contacts and call history stay on your phone.",
      "Block callers, and delete your data from the server at any time.",
      "Arabic and English, on iPhone and Android.",
    ],
    notesTitle: "Payment and renewal once Mawja Plus launches",
    notes: [
      "You buy inside the app through the App Store on iPhone, or Google Play on Android, and the payment is charged to your store account. The price is shown in your local currency in the store before you buy.",
      "The subscription renews automatically at the end of each period (month or year) unless you cancel at least 24 hours before it ends.",
      "Cancel from your store settings: on iPhone, Settings > your name > Subscriptions; on Android, Google Play > Payments & subscriptions > Subscriptions. The subscription stays active until the end of the paid period.",
      "Nothing is charged before Mawja Plus launches and you confirm a purchase in the store.",
      "Refunds follow the rules of the store you bought from. See the refund policy for details.",
    ],
    links: "See also",
  },
};

// ---------- الشروط ----------
const terms = {
  ar: {
    title: "شروط الاستخدام والاشتراك — موجة",
    description: "شروط استخدام تطبيق موجة والاشتراك في موجة بلس عبر App Store و Google Play.",
    heading: "شروط الاستخدام والاشتراك",
    intro: `تطبيق موجة وخدمته يقدّمهما ${OWNER.ar} («نحن»). باستخدامك التطبيق أو اشتراكك في موجة بلس توافق على هذه الشروط. إن لم توافق عليها فلا تستخدم الخدمة.`,
    sections: [
      ["الخدمة", [
        "موجة تطبيق مكالمات صوتية مباشرة بين جهازين. الصوت ينتقل بين الجهازين مباشرة، وخادمنا يوصل الدعوات وينسّق بدء المكالمة فقط.",
        "الاتصال المباشر قد يتعذّر على بعض الشبكات المقيّدة. لا نضمن نجاح كل مكالمة ولا جودة الصوت، فهما يعتمدان على شبكتي الطرفين.",
        "موجة ليس بديلًا عن خدمة الهاتف، ولا يتصل بأرقام الطوارئ.",
      ]],
      ["الاستخدام المقبول", [
        "تستخدم الخدمة لأغراض مشروعة فقط، ولا تستخدمها لإزعاج غيرك أو تهديده أو انتحال شخصيته.",
        "لا تحاول تعطيل الخادم أو الوصول إلى معرّفات غيرك أو التحايل على الحظر.",
        "نستطيع إيقاف الوصول إلى الخدمة لمن يخالف هذه الشروط.",
      ]],
      ["الحساب والبيانات", [
        "لا يوجد حساب ولا تسجيل. التطبيق ينشئ معرّفًا عشوائيًا في جوالك، وأنت مسؤول عن الجهاز الذي يحفظه.",
        "معالجة البيانات موضّحة في سياسة الخصوصية، وهي جزء من هذه الشروط.",
      ]],
      ["الاشتراك والدفع", [
        "موجة مجاني الآن. «موجة بلس» اشتراك بخطة شهرية أو سنوية، يُشترى داخل التطبيق عبر App Store أو Google Play بالسعر الذي يعرضه المتجر وقت الشراء.",
        "الدفع والفوترة يتولاهما المتجر، ويُخصم المبلغ من حسابك فيه. شراؤك يخضع أيضًا لشروط المتجر.",
        "الاشتراك يتجدد تلقائيًا بنهاية كل دورة ما لم تلغِه قبل نهايتها بـ24 ساعة على الأقل. تديره وتلغيه من إعدادات حسابك في المتجر، ويبقى فعالًا حتى نهاية الدورة المدفوعة.",
        "إن تغيّر السعر يبلغك المتجر وفق قواعده، ولا يُطبَّق السعر الأعلى دون موافقتك حيث يشترط المتجر ذلك.",
        "الاسترداد وفق سياسة الاسترداد وقواعد المتجر.",
      ]],
      ["الملكية", [
        "التطبيق وتصميمه واسمه وشعاره ملك لنا. تحصل على حق شخصي غير حصري لاستخدامه، ولا يحق لك نسخه أو بيعه أو إعادة نشره.",
      ]],
      ["إخلاء المسؤولية", [
        "نقدّم الخدمة «كما هي» و«حسب توفرها»، دون ضمان لاستمرارها دون انقطاع أو خلوّها من الأخطاء. قد نوقفها مؤقتًا للصيانة.",
        "في الحدود التي يسمح بها النظام، لا نتحمل مسؤولية أي ضرر غير مباشر ينتج عن استخدام الخدمة أو تعذّرها، ولا تتجاوز مسؤوليتنا المبلغ الذي دفعته في آخر 12 شهرًا.",
        "لا يحدّ هذا من أي حق يمنحه لك نظام حماية المستهلك في بلدك.",
      ]],
      ["إيقاف الاستخدام", [
        "تستطيع التوقف عن استخدام الخدمة في أي وقت، وحذف بياناتك من «عن التطبيق» ← «حذف بياناتي».",
        "إن أوقفنا الخدمة نهائيًا، نبلغ المشتركين مسبقًا ونوقف التجديد، ونطلب رد المبلغ عن الفترة غير المستخدمة حيث يسمح المتجر بذلك.",
      ]],
      ["تغييرات هذه الشروط", [
        "إذا غيّرنا هذه الشروط سننشر النسخة الجديدة في هذه الصفحة مع تاريخ التحديث. التغييرات الجوهرية على الاشتراك نبلغ بها المشتركين قبل سريانها.",
      ]],
    ],
  },
  en: {
    title: "Terms of Use and Subscription — Mawja",
    description: "Terms of use for the Mawja app and the Mawja Plus subscription through the App Store and Google Play.",
    heading: "Terms of Use and Subscription",
    intro: `The Mawja app and service are provided by ${OWNER.en} (“we”). By using the app or subscribing to Mawja Plus, you agree to these terms. If you do not agree, do not use the service.`,
    sections: [
      ["The service", [
        "Mawja is an app for direct voice calls between two devices. Audio travels directly between the devices; our server only delivers invitations and helps calls get started.",
        "A direct connection may not be possible on some restricted networks. We do not guarantee that every call connects or its audio quality, as both depend on the two parties' networks.",
        "Mawja is not a replacement for telephone service and cannot call emergency numbers.",
      ]],
      ["Acceptable use", [
        "Use the service for lawful purposes only. Do not use it to harass, threaten, or impersonate anyone.",
        "Do not try to disrupt the server, access other people's identifiers, or get around a block.",
        "We may stop access to the service for anyone who breaks these terms.",
      ]],
      ["Account and data", [
        "There is no account and no sign-up. The app creates a random identifier on your phone, and you are responsible for the device that holds it.",
        "How data is handled is described in the privacy policy, which forms part of these terms.",
      ]],
      ["Subscription and payment", [
        "Mawja is free now. Mawja Plus is a subscription with a monthly or yearly plan, bought inside the app through the App Store or Google Play at the price the store shows at the time of purchase.",
        "Payment and billing are handled by the store and charged to your store account. Your purchase is also subject to the store's terms.",
        "The subscription renews automatically at the end of each period unless you cancel at least 24 hours before it ends. Manage and cancel it in your store account settings; it stays active until the end of the paid period.",
        "If the price changes, the store will notify you under its rules, and a higher price will not apply without your consent where the store requires it.",
        "Refunds follow the refund policy and the store's rules.",
      ]],
      ["Ownership", [
        "The app, its design, name, and logo belong to us. You receive a personal, non-exclusive right to use it, and you may not copy, sell, or republish it.",
      ]],
      ["Disclaimer", [
        "We provide the service “as is” and “as available”, without any guarantee that it will be uninterrupted or error-free. We may pause it for maintenance.",
        "To the extent permitted by law, we are not liable for any indirect damage arising from using the service or from it being unavailable, and our liability does not exceed the amount you paid in the last 12 months.",
        "This does not limit any right you have under the consumer protection laws of your country.",
      ]],
      ["Ending use", [
        "You can stop using the service at any time, and delete your data from About > “Delete my data”.",
        "If we shut the service down permanently, we will tell subscribers in advance, stop renewals, and refund any unused paid period where the store allows it.",
      ]],
      ["Changes to these terms", [
        "If we change these terms, we will publish the new version on this page with the updated date. Material changes to the subscription will be announced to subscribers before they take effect.",
      ]],
    ],
  },
};

// ---------- الاسترداد ----------
// الشراء عبر المتجرين: Apple تقرر الاسترداد في App Store، وفي Google Play نرد خلال 7 أيام من الدفع.
const refund = {
  ar: {
    title: "سياسة الاسترداد — موجة",
    description: "سياسة الاسترداد لاشتراك موجة بلس عبر App Store و Google Play.",
    heading: "سياسة الاسترداد",
    intro: "اشتراك موجة بلس يُشترى عبر App Store أو Google Play، فالاسترداد يمر عبر المتجر الذي دفعت فيه. موجة مجاني الآن، فلا يوجد ما يُسترد حتى إطلاق موجة بلس.",
    sections: [
      ["App Store (الآيفون)", [
        "Apple تتولى طلبات الاسترداد وتقرر فيها، ولا نستطيع رد المبلغ مباشرة.",
        "اطلبه من <a href=\"https://reportaproblem.apple.com\">reportaproblem.apple.com</a>: سجّل الدخول بحساب Apple، واختر «طلب استرداد»، ثم الاشتراك.",
        "يُستحسن تقديم الطلب خلال 7 أيام من الدفع. إن واجهت مشكلة في الطلب راسلنا ونساعدك.",
      ]],
      ["Google Play (أندرويد)", [
        "خلال 48 ساعة من الدفع: تستطيع طلب الاسترداد بنفسك من صفحة الطلب في Google Play، أو من سجل الطلبات في حسابك على Google Play.",
        "بعد ذلك وحتى 7 أيام من تاريخ الدفع: راسلنا وسنرد المبلغ كاملًا عبر Google Play. اذكر رقم الطلب (يبدأ بـ GPA.) من رسالة الإيصال.",
        "بعد 7 أيام لا يُرد مبلغ تلك الدفعة، إلا إذا فرض ذلك نظام حماية المستهلك في بلدك.",
      ]],
      ["بعد الموافقة", [
        "يُرد المبلغ إلى وسيلة الدفع المسجلة في حسابك بالمتجر. مدة ظهوره تعتمد على المتجر والبنك.",
        "الاسترداد ينهي الاشتراك عن تلك الدفعة.",
      ]],
      ["الإلغاء دون استرداد", [
        "لإيقاف التجديد فقط ألغِ الاشتراك من إعدادات متجرك قبل نهاية الدورة بـ24 ساعة على الأقل. في الآيفون: الإعدادات ← اسمك ← الاشتراكات. في أندرويد: Google Play ← الدفعات والاشتراكات ← الاشتراكات.",
        "يبقى الاشتراك فعالًا حتى نهاية الدورة المدفوعة، ولا يُخصم بعدها شيء.",
      ]],
    ],
  },
  en: {
    title: "Refund Policy — Mawja",
    description: "Refund policy for the Mawja Plus subscription through the App Store and Google Play.",
    heading: "Refund Policy",
    intro: "Mawja Plus is bought through the App Store or Google Play, so refunds go through the store where you paid. Mawja is free right now, so there is nothing to refund until Mawja Plus launches.",
    sections: [
      ["App Store (iPhone)", [
        "Apple handles and decides refund requests, and we cannot refund App Store purchases directly.",
        "Request one at <a href=\"https://reportaproblem.apple.com\">reportaproblem.apple.com</a>: sign in with your Apple Account, choose “Request a refund”, then select the subscription.",
        "We recommend requesting within 7 days of payment. If you have trouble with the request, contact us and we will help.",
      ]],
      ["Google Play (Android)", [
        "Within 48 hours of payment, you can request a refund yourself from the order page in Google Play, or from your order history in your Google Play account.",
        "After that, up to 7 days from the payment date, contact us and we will issue a full refund through Google Play. Include the order number (starting with GPA.) from your receipt email.",
        "After 7 days, that payment is not refunded, unless the consumer protection laws of your country require it.",
      ]],
      ["Once approved", [
        "The money is returned to the payment method on your store account. How long it takes depends on the store and your bank.",
        "A refund ends the subscription for that payment.",
      ]],
      ["Cancelling without a refund", [
        "To stop renewal only, cancel in your store settings at least 24 hours before the period ends. On iPhone: Settings > your name > Subscriptions. On Android: Google Play > Payments & subscriptions > Subscriptions.",
        "The subscription stays active until the end of the paid period, and nothing further is charged.",
      ]],
    ],
  },
};

// ---------- القالب ----------
function layout(lang, page, content, body) {
  const c = common[lang];
  const p = paths[lang];
  const otherPath = paths[c.otherLang][page];
  return `<!doctype html>
<html lang="${lang}" dir="${c.dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark">
<meta name="theme-color" content="#020504">
<title>${content.title}</title>
<meta name="description" content="${content.description}">
<link rel="alternate" hreflang="ar" href="https://mawja.alshaye.ai${paths.ar[page]}">
<link rel="alternate" hreflang="en" href="https://mawja.alshaye.ai${paths.en[page]}">
<link rel="icon" href="/assets/icon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/assets/site.css">
</head>
<body class="${page}">
<header class="top">
  <a class="brand" href="${p.home}"><img src="/assets/icon.svg" alt="" width="34" height="34"><span>${c.name}</span></a>
  <nav>
    <a href="${p.pricing}">${c.nav.pricing}</a>
    <a href="${p.privacy}">${c.nav.privacy}</a>
    <a href="${p.support}">${c.nav.support}</a>
    <a class="lang" href="${otherPath}" lang="${c.otherLang}" hreflang="${c.otherLang}">${c.other}</a>
  </nav>
</header>
${body}
<footer>
  <img class="wave" src="/assets/wave.svg" alt="">
  <p class="by">${c.by} <a href="${DEV_SITE}"><b>${c.dev}</b></a><span>${c.role}</span></p>
  <p class="links"><a href="${p.home}">${c.name}</a> · <a href="${p.pricing}">${c.nav.pricing}</a> · <a href="${p.privacy}">${c.nav.privacy}</a> · <a href="${p.terms}">${c.nav.terms}</a> · <a href="${p.refund}">${c.nav.refund}</a> · <a href="${p.support}">${c.nav.support}</a> · <a href="${DEV_SITE}">alshaye.ai</a></p>
  <p class="copy">© 2026 ${c.dev}. ${c.rights}</p>
</footer>
</body>
</html>
`;
}

function homePage(lang) {
  const h = home[lang], c = common[lang], p = paths[lang];
  const shot = (name, alt) => `<figure><img src="/assets/shots/${name}-${lang}.png" alt="${alt}" width="338" height="698" loading="lazy"><figcaption>${alt}</figcaption></figure>`;
  return layout(lang, "home", h, `<main>
  <section class="hero">
    <div class="hero-text">
      <h1>${c.name}</h1>
      <p class="tagline">${h.tagline}</p>
      <p class="lead">${h.lead}</p>
      <p class="soon">${h.soon}</p>
    </div>
    <img class="hero-shot" src="/assets/shots/home-${lang}.png" alt="${h.shots[0]}" width="338" height="698">
  </section>
  <img class="wave" src="/assets/wave.svg" alt="">
  <section class="features">
    ${h.features.map(([t, d]) => `<article><h2>${t}</h2><p>${d}</p></article>`).join("\n    ")}
  </section>
  <section class="how">
    <h2>${h.howTitle}</h2>
    <ol>
      ${h.steps.map(([t, d]) => `<li><h3>${t}</h3><p>${d}</p></li>`).join("\n      ")}
    </ol>
    <div class="shots">
      ${shot("home", h.shots[0])}
      ${shot("add", h.shots[1])}
      ${shot("call", h.shots[2])}
    </div>
  </section>
  <section class="privacy-strip">
    <h2>${h.privacyTitle}</h2>
    <p>${h.privacyText}</p>
    <a class="button" href="${p.privacy}">${h.privacyLink}</a>
  </section>
</main>`);
}

function privacyPage(lang) {
  const d = privacy[lang], c = common[lang];
  return layout(lang, "privacy", d, `<main class="doc">
  <h1>${d.heading}</h1>
  <p class="updated">${c.updated}: ${UPDATED[lang]}</p>
  <p>${d.intro}</p>
  ${d.sections.map(([t, items]) => `<section><h2>${t}</h2><ul>${items.map((i) => `<li>${i}</li>`).join("")}</ul></section>`).join("\n  ")}
  <section><h2>${c.contactTitle}</h2><p>${c.contact}</p></section>
</main>`);
}

// صفحة وثيقة: أقسام كل منها قائمة نقاط، ثم التواصل
function docPage(lang, page, d) {
  const c = common[lang];
  return layout(lang, page, d, `<main class="doc">
  <h1>${d.heading}</h1>
  <p class="updated">${c.updated}: ${UPDATED[lang]}</p>
  <p>${d.intro}</p>
  ${d.sections.map(([t, items]) => `<section><h2>${t}</h2><ul>${items.map((i) => `<li>${i}</li>`).join("")}</ul></section>`).join("\n  ")}
  <section><h2>${c.contactTitle}</h2><p>${c.contact}</p></section>
</main>`);
}

function pricingPage(lang) {
  const d = pricing[lang], c = common[lang], p = paths[lang];
  const plan = ([name, price, period, renew]) => `<article class="plan">
      <h2>${name}</h2>
      <p class="price"><b>${price}</b> <span>${period}</span></p>
      <p class="free">${d.freeNow}</p>
      <p>${renew}</p>
    </article>`;
  return layout(lang, "pricing", d, `<main class="doc">
  <h1>${d.heading}</h1>
  <p class="updated">${c.updated}: ${UPDATED[lang]}</p>
  <p>${d.intro}</p>
  <div class="plans">
    ${d.plans.map(plan).join("\n    ")}
  </div>
  <section><h2>${d.includesTitle}</h2><ul>${d.includes.map((i) => `<li>${i}</li>`).join("")}</ul></section>
  <section><h2>${d.notesTitle}</h2><ul>${d.notes.map((i) => `<li>${i}</li>`).join("")}</ul></section>
  <section><h2>${d.links}</h2><p><a href="${p.terms}">${c.nav.terms}</a> · <a href="${p.refund}">${c.nav.refund}</a> · <a href="${p.privacy}">${c.nav.privacy}</a></p></section>
  <section><h2>${c.contactTitle}</h2><p>${c.contact}</p></section>
</main>`);
}

function supportPage(lang) {
  const d = support[lang], c = common[lang];
  return layout(lang, "support", d, `<main class="doc">
  <h1>${d.heading}</h1>
  <p>${d.intro}</p>
  ${d.faq.map(([q, a]) => `<section><h2>${q}</h2><p>${a}</p></section>`).join("\n  ")}
  <section class="contact"><h2>${c.contactTitle}</h2><p>${c.contact}</p></section>
</main>`);
}

const css = `@font-face{font-family:Tajawal;font-weight:400;font-display:swap;src:url(/assets/fonts/Tajawal-Regular.ttf)}
@font-face{font-family:Tajawal;font-weight:500;font-display:swap;src:url(/assets/fonts/Tajawal-Medium.ttf)}
@font-face{font-family:Tajawal;font-weight:700;font-display:swap;src:url(/assets/fonts/Tajawal-Bold.ttf)}
:root{--bg:#020504;--glow:#4FF0B0;--mint:#22B085;--ink:#04241A;--text:#fff;--sub:rgba(255,255,255,.62);--edge:rgba(110,255,190,.22);--glass:rgba(255,255,255,.055)}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:radial-gradient(120% 50rem at 50% 0,#06140F 0,var(--bg) 60%) no-repeat var(--bg);color:var(--text);font:17px/1.8 Tajawal,system-ui,sans-serif;overflow-x:hidden}
a{color:var(--glow)}
img{max-width:100%;height:auto}
.top{max-width:68rem;margin:0 auto;padding:18px 20px;display:flex;align-items:center;justify-content:space-between;gap:12px}
.brand{display:flex;align-items:center;gap:10px;color:#fff;text-decoration:none;font-weight:700;font-size:1.35rem}
.brand img{border-radius:9px;display:block}
nav{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
nav a{text-decoration:none;color:var(--sub);padding:6px 12px;border-radius:20px;font-size:.95rem}
nav a:hover{color:#fff}
nav a.lang{color:var(--glow);background:var(--glass);border:1px solid var(--edge);font-weight:500}
main{max-width:68rem;margin:0 auto;padding:0 20px}
.hero{display:grid;grid-template-columns:1.1fr .9fr;align-items:center;gap:28px;padding:36px 0 8px}
.hero h1{font-size:clamp(3.6rem,11vw,6.2rem);line-height:1.1;margin:0;font-weight:700}
.tagline{font-size:clamp(1.4rem,4vw,2rem);color:var(--glow);font-weight:500;margin:.2rem 0 .6rem}
.lead{font-size:1.2rem;color:var(--sub);margin:0 0 1.4rem;max-width:30rem}
.soon{display:inline-block;margin:0;padding:9px 18px;border-radius:24px;background:var(--glass);border:1px solid var(--edge);color:#fff;font-size:.98rem}
.hero-shot{justify-self:center;width:min(100%,300px);filter:drop-shadow(0 0 46px rgba(47,235,160,.22))}
.wave{display:block;width:100vw;max-width:none;height:150px;margin:8px calc(50% - 50vw)}
.features{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;padding:10px 0 26px}
.features article,.privacy-strip,.how li{background:var(--glass);border:1px solid var(--edge);border-radius:24px;padding:20px 22px}
.features h2{margin:0 0 .3rem;font-size:1.4rem;color:var(--glow)}
.features p,.how li p{margin:0;color:var(--sub)}
.how h2,.privacy-strip h2{font-size:1.9rem;margin:1.6rem 0 1rem}
.how ol{list-style:none;counter-reset:step;margin:0;padding:0;display:grid;grid-template-columns:repeat(3,1fr);gap:14px}
.how li{counter-increment:step}
.how li h3{margin:0 0 .3rem;font-size:1.2rem}
.how li h3::before{content:counter(step);display:inline-flex;align-items:center;justify-content:center;width:1.9rem;height:1.9rem;margin-inline-end:.55rem;border-radius:50%;background:linear-gradient(180deg,var(--glow),var(--mint));color:var(--ink);font-weight:700;font-size:1rem}
.shots{display:flex;justify-content:center;gap:22px;padding:34px 0 6px;overflow-x:auto;scroll-snap-type:x mandatory}
.shots figure{margin:0;flex:none;width:240px;text-align:center;scroll-snap-align:center}
.shots figcaption{color:var(--sub);font-size:.95rem;margin-top:.5rem}
.privacy-strip{margin:34px 0 10px;text-align:center;padding:30px 22px}
.privacy-strip h2{margin-top:0}
.privacy-strip p{color:var(--sub);max-width:40rem;margin:0 auto 1.2rem}
.button{display:inline-block;padding:12px 26px;border-radius:18px;background:linear-gradient(180deg,var(--glow),var(--mint));color:var(--ink);font-weight:700;text-decoration:none;box-shadow:0 2px 16px rgba(79,240,176,.3)}
.doc{max-width:46rem;padding-top:22px;padding-bottom:10px}
.doc h1{font-size:clamp(2.3rem,7vw,3.2rem);margin:.4rem 0 .2rem}
.doc h2{font-size:1.3rem;color:var(--glow);margin:0 0 .4rem}
.doc section{background:var(--glass);border:1px solid var(--edge);border-radius:22px;padding:18px 22px;margin:14px 0}
.doc p{color:rgba(255,255,255,.82);margin:.4rem 0}
.doc ul{margin:0;padding-inline-start:1.2rem;color:rgba(255,255,255,.82)}
.doc li{margin:.35rem 0}
.updated{color:var(--sub);font-size:.95rem}
.plans{display:grid;grid-template-columns:repeat(2,1fr);gap:14px;margin:18px 0 4px}
.plan{background:var(--glass);border:1px solid var(--edge);border-radius:22px;padding:20px 22px;text-align:center}
.plan h2{font-size:1.2rem;color:#fff;margin:0}
.price{margin:.5rem 0 0 !important;color:#fff !important}
.price b{font-size:3rem;line-height:1.1;color:var(--glow)}
.price span{color:var(--sub);font-size:1rem}
.free{display:inline-block;margin:.4rem 0 .6rem !important;padding:3px 14px;border-radius:16px;background:linear-gradient(180deg,var(--glow),var(--mint));color:var(--ink) !important;font-weight:700;font-size:.9rem}
.plan p:last-child{color:var(--sub);font-size:.95rem}
footer{text-align:center;padding:10px 20px 40px;color:var(--sub)}
footer .wave{height:110px;opacity:.7}
.by{margin:0;font-size:.95rem}
.by b{display:block;font-size:1.3rem;color:#fff}
.by a{text-decoration:none}
.by span{display:block}
.links{margin:1rem 0 .4rem;font-size:.95rem}
.links a{color:var(--sub);text-decoration:none}
.links a:hover{color:var(--glow)}
.copy{font-size:.85rem;margin:0;opacity:.7}
@media (max-width:760px){
  .hero{grid-template-columns:1fr;text-align:center;padding-top:14px}
  .lead{margin-inline:auto}
  .features,.how ol,.plans{grid-template-columns:1fr}
  .shots{justify-content:flex-start;padding-inline:8px}
  .top{padding:14px 14px}
  nav a{padding:6px 9px}
}
`;

const headers = `/*
  Content-Security-Policy: default-src 'none'; style-src 'self'; img-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
  Permissions-Policy: camera=(), microphone=(), geolocation=()

/assets/*
  Cache-Control: public, max-age=86400
`;

const write = (rel, text) => {
  const file = join(out, rel);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
};
for (const lang of ["ar", "en"]) {
  const prefix = lang === "ar" ? "" : "en/";
  write(`${prefix}index.html`, homePage(lang));
  write(`${prefix}privacy/index.html`, privacyPage(lang));
  write(`${prefix}support/index.html`, supportPage(lang));
  write(`${prefix}pricing/index.html`, pricingPage(lang));
  write(`${prefix}terms/index.html`, docPage(lang, "terms", terms[lang]));
  write(`${prefix}refund/index.html`, docPage(lang, "refund", refund[lang]));
}
write("assets/site.css", css);
write("assets/wave.svg", ribbon(1200, 150, false, "w"));
write("_headers", headers);
mkdirSync(join(out, "assets/fonts"), { recursive: true });
for (const w of ["Regular", "Medium", "Bold"]) copyFileSync(join(root, `ios/Mawja/Fonts/Tajawal-${w}.ttf`), join(out, `assets/fonts/Tajawal-${w}.ttf`));
// أيقونة الموقع: شعار موجة بزوايا مستديرة
write("assets/icon.svg", `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0B4F3D"/><stop offset="1" stop-color="#22B085"/></linearGradient></defs><rect width="1024" height="1024" rx="230" fill="url(#g)"/><path d="M192 512 C 262 512, 282 352, 352 352 S 442 672, 512 672 S 602 352, 672 352 S 762 512, 832 512" fill="none" stroke="#fff" stroke-width="36" stroke-linecap="round"/><circle cx="192" cy="512" r="44" fill="#fff"/><circle cx="832" cy="512" r="44" fill="#fff"/></svg>`);
console.log("site built in", out);
