// يبني موقع موجة الثابت في public/ : الرئيسية، الخصوصية، الدعم — بالعربية والإنجليزية.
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
// رابط التطبيق في App Store (يحوّل الزائر إلى متجر بلده)؛ الصفحة العربية تفتح المتجر بواجهته العربية
const APP_STORE_URL = {
  ar: "https://apps.apple.com/app/id6838544206?l=ar",
  en: "https://apps.apple.com/app/id6838544206",
};
// صفحة التطبيق في Google Play بلغة الصفحة
const PLAY_URL = {
  ar: "https://play.google.com/store/apps/details?id=ai.alshaye.mawja&hl=ar",
  en: "https://play.google.com/store/apps/details?id=ai.alshaye.mawja&hl=en",
};
// شارة PeerPush في تذييل الرئيسية: الصورة نسخة محلية لأن الموقع لا يحمّل شيئًا من أطراف ثالثة
const PEERPUSH_URL = "https://peerpush.com/p/mawja-direct-calls-ewnk";
const UPDATED = { ar: "28 ديسمبر 2026", en: "December 28, 2026" };

const paths = {
  ar: { home: "/", privacy: "/privacy/", support: "/support/", terms: "/terms/" },
  en: { home: "/en/", privacy: "/en/privacy/", support: "/en/support/", terms: "/en/terms/" },
};

const common = {
  ar: {
    dir: "rtl", name: "موجة", latin: "MAWJA", other: "English", otherLang: "en",
    nav: { privacy: "الخصوصية", support: "الدعم", terms: "شروط الاستخدام" },
    peerpush: "موجة على PeerPush",
    by: "تطوير", dev: "شايع الشايع", role: "مطوّر وخبير ذكاء اصطناعي",
    rights: "جميع الحقوق محفوظة.", updated: "آخر تحديث",
    contactTitle: "التواصل",
    contact: CONTACT_EMAIL
      ? `راسلنا على <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>، أو عبر موقع المطوّر <a href="${DEV_SITE}">alshaye.ai</a>.`
      : `تواصل معنا عبر موقع المطوّر <a href="${DEV_SITE}">alshaye.ai</a>.`,
  },
  en: {
    dir: "ltr", name: "Mawja", latin: "موجة", other: "العربية", otherLang: "ar",
    nav: { privacy: "Privacy", support: "Support", terms: "Terms of Use" },
    peerpush: "Mawja: Direct Calls on PeerPush",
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
    title: "موجة — مكالمات ومحادثات",
    description: "موجة: مكالمات ومحادثات مشفّرة بين جوالك وجوال من تحب.",
    tagline: "صوتك يصل مباشرة",
    lead: "مكالمات ومحادثات مشفّرة بين جوالك وجوال من تحب.",
    appStore: "حمّل من App Store",
    play: "حمّل من Google Play",
    features: [
      ["مباشر", "صوتك يذهب من جوالك إلى جوال الطرف الآخر مباشرة متى أمكن، ومشفّرًا بين الجهازين دائمًا، فلا يسمعه أحد غيركما."],
      ["محادثات مشفّرة", "الرسائل مشفّرة بين الجوالين، ومفتاح فك التشفير لا يغادر جوالك."],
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
    title: "Mawja — Calls &amp; Chats",
    description: "Mawja: direct calls and encrypted chats with your people.",
    tagline: "Your voice, delivered directly",
    lead: "Direct calls and encrypted chats with your people.",
    appStore: "Download on the App Store",
    play: "Get it on Google Play",
    features: [
      ["Direct", "Your voice travels straight from your phone to theirs whenever possible, and it is always encrypted between the two devices, so no one else can hear it."],
      ["Encrypted chats", "Messages are encrypted between the two phones, and the key to decrypt them never leaves your phone."],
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
        "لا نسجّل الصوت ولا الفيديو ولا نخزّنهما. المكالمة تنتقل مباشرة بين الجهازين متى أمكن، وإن تعذّر ذلك قد تمر مشفّرة عبر خادم ترحيل لا يملك مفاتيحها (التفاصيل أدناه).",
        "لا إعلانات، ولا تتبّع إعلاني، ولا أدوات تحليل من أطراف أخرى، ولا نبيع أي بيانات. نحتفظ بإحصاءات استخدام مجمّعة نشرحها أدناه.",
      ]],
      ["ما يبقى في جوالك فقط", [
        "جهات الاتصال التي تضيفها داخل التطبيق وأسماؤها، وسجل مكالماتك، ومحادثاتك النصية، واللغة المختارة.",
        "هذه البيانات لا تُرفع إلى خادمنا.",
      ]],
      ["ما يصل إلى خادمنا", [
        "معرّف عشوائي ينشئه التطبيق عند أول فتح. يحتفظ به الخادم، وهو لا يدل على هويتك.",
        "مفتاح سري ينشئه التطبيق ويحفظه في سلسلة المفاتيح (Keychain) في الآيفون، ومشفّرًا بمفتاح في Android Keystore في أندرويد. يرسله التطبيق إلى الخادم عبر اتصال مشفّر عند كل اتصال ليثبت أن المعرّف لك. الخادم يحتفظ ببصمة مشفّرة (hash) للمفتاح فقط، لا بالمفتاح نفسه.",
        "اسم العرض الذي تكتبه محفوظ في جوالك. عند الدعوة أو الاتصال أو الإضافة يُرسل مع معرّفك إلى الطرف الآخر عبر خادمنا، وهو أيضًا جزء من رابط الدعوة الذي تشاركه. الخادم يمرّره ولا يخزّنه.",
        "رسائل إعداد المكالمة بين الجهازين تمر عبر الخادم ولا تُخزَّن.",
        "قبل كل مكالمة يطلب التطبيق من الخادم عناوين خوادم الاتصال، ويثبت هويته بمعرّفه ومفتاحه. إن كان الترحيل متاحًا يعيد الخادم بيانات دخول مؤقتة لخادم الترحيل، تبقى في ذاكرة التطبيق حتى تنتهي المكالمة ولا تُحفظ في الجوال. ولهذا يحتفظ الخادم ساعات قليلة برقم غرفة المكالمة مع معرّف كل من طرفيها، وباسم المستخدم المؤقت لخادم الترحيل حتى تنتهي المكالمة ليلغيه.",
        "رمز إشعارات المكالمات لجهازك، ليصلك الاتصال والتطبيق مغلق. عند ورود اتصال نرسل إشعارًا يحمل معرّف المتصل واسمه ورقم غرفة المكالمة، عبر خدمة Apple للإشعارات في الآيفون، وعبر Firebase Cloud Messaging من Google في أندرويد. نحتفظ بآخر رمز فقط، ويُستبدل أو يُحذف عند تغيّره.",
        "يسأل التطبيق الخادم عند فتحه عن حالة الخدمة وأحدث إصدار مطلوب.",
        "«متاح للحديث» اختياري. إذا فعّلته يحفظ الخادم مع معرّفك وقت انتهاء الحالة فقط (نصف ساعة)، ثم يتجاهله. ويراك متاحًا من أضافك إلى جهات اتصاله، إلا من حظرته.",
        "ليعرف تطبيقك من هو متاح، يسأل الخادم وهو مفتوح عن معرّفات مفضّليك، وعن معرّفات بقية جهات اتصالك حين تفتح قائمتها. الخادم يجيب ولا يحفظ السؤال ولا هذه المعرّفات، ولا تُرسل الأسماء.",
        "المحادثات النصية مشفّرة بين الجوالين. مفتاح التشفير الخاص يبقى في جوالك، والخادم يحتفظ بمفتاحك العام فقط ليشفّر لك أصدقاؤك رسائلهم. لا نستطيع قراءة رسائلك.",
        "رسالة لمن تطبيقه مفتوح تُمرَّر ولا تُخزَّن. وإن كان غير متصل تنتظره مشفّرة في خادمنا حتى يستلمها ثم تُحذف، وبحد أقصى 7 أيام. ومعها تأكيدات الوصول والقراءة إن كانت مفعّلة. «يكتب الآن» يُمرَّر ولا يُخزَّن.",
        "إشعار الرسالة يمر عبر خدمة Apple للإشعارات حاملًا الرسالة مشفّرة، ويفك جوالك تشفيرها قبل عرضها. نحتفظ برمز إشعارات جهازك لهذا الغرض، ونحذفه إن لم يعد صالحًا.",
        "إذا بلّغت عن مستخدم نحتفظ ببلاغك: معرّفك ومعرّفه والسبب ودولتك التقريبية وآخر ثلاث رسائل وصلتك منه. نحتفظ بآخر 100 بلاغ، وقد نوقف حسابًا مسيئًا.",
      ]],
      ["إحصاءات الاستخدام", [
        "نعدّ يوميًا لكل دولة: الأجهزة التي اتصل تطبيقها بالخادم، والأجهزة الجديدة، ومحاولات الاتصال، والمكالمات التي قبلها الطرف الآخر. هذا العدّ تلقائي لكل المستخدمين، وغرضه معرفة حجم الاستخدام وتوزيعه.",
        "نعرف الدولة من رمز دولة توفّره Cloudflare مع كل اتصال، وهي تستنتجه من عنوان IP. نظام الإحصاءات عندنا لا يقرأ عنوان IP ولا يخزّنه. الدولة تقريبية وقد لا تطابق مكانك الفعلي، مثلًا عند استخدام VPN أو التجوال.",
        "رمز الدولة يبقى مع اتصال تطبيقك المفتوح بالخادم ومع غرفة المكالمة ما داما نشطين، ثم يزول. لا نخزّنه مع معرّفك.",
        "حتى لا يُعدّ جهازك مرتين في اليوم نحتفظ ببصمة مشفّرة لمعرّفك بمفتاح يتغير كل يوم، وتُحذف مع بداية اليوم التالي.",
        "ما يبقى بعد ذلك أعداد مجمّعة لكل دولة فقط، بلا معرّفات ولا عناوين.",
        "نعدّ كذلك يوميًا لكل دولة عدد الرسائل النصية التي انتظرت في الخادم، بلا محتوى ولا معرّفات.",
        "ونعدّ نتيجة المكالمات: هل تأسس الاتصال، وهل كان مباشرًا أم عبر خادم الترحيل، وهل انقطع، وكم استغرق تأسيسه. يرسل التطبيق نوع المسار (مباشر أو ترحيل) إلى غرفة المكالمة، وتُحفظ النتيجة أعدادًا يومية حسب دولة المتصل ونظام جواله (آيفون أو أندرويد) ونوع شبكته (Wi‑Fi أو بيانات الجوال). لا تُحفظ نتيجة مكالمة بعينها، ولا معرّفات ولا عناوين.",
        "ونقرأ من Cloudflare الحجم الإجمالي للبيانات التي مرّت بخادم الترحيل لكل الخدمة، لمراقبة التكلفة. هو رقم واحد للخدمة كلها، لا لكل مستخدم.",
      ]],
      ["المكالمات: اتصال مباشر، وترحيل عند الحاجة", [
        "الصوت، والفيديو إن شغّلت الكاميرا، مشفّران بين الجهازين (DTLS-SRTP). التطبيق يحاول المسار المباشر بين الجهازين أولًا ويفضّله، والوسائط لا تمر بخادم التنسيق.",
        "إذا تعذّر المسار المباشر بسبب شبكة أحد الطرفين، قد تمر المكالمة عبر خادم ترحيل (TURN) تشغّله Cloudflare. خادم الترحيل ينقل الحزم المشفّرة كما هي ولا يملك مفاتيحها. لتشغيله تعالج Cloudflare عنوان IP لجهازك وأرقام المنافذ وتوقيت الجلسة وحجم البيانات المنقولة، وفق سياستها. شاشة المكالمة تبيّن إن كان الاتصال مباشرًا أو عبر خادم ترحيل.",
        "لا نسجّل الصوت ولا الفيديو ولا نخزّنهما في أي مكان.",
        "الفيديو اختياري في الإصدارات التي تدعمه: تبدأ المكالمة صوتية، ولا تعمل كاميرتك إلا إذا شغّلتها أنت بزرها. تتوقف عند إيقافها، أو خروج التطبيق إلى الخلفية، أو انتهاء المكالمة. تشغيل الطرف الآخر كاميرته لا يشغّل كاميرتك.",
        "لإنشاء اتصال مباشر يتبادل الجهازان عناوين الشبكة (IP) عبر خادمنا دون تخزينها، ولذلك يعرف جهاز الطرف الآخر عنوان IP الخاص بك أثناء المكالمة. هذه طبيعة أي اتصال مباشر بين جهازين.",
        "لمعرفة عنوانك العام يتصل التطبيق بخوادم STUN تشغّلها Cloudflare و Google. ترى هذه الخوادم عنوان IP فقط، ولا يمر بها الصوت.",
      ]],
      ["الأذونات", [
        "الميكروفون: يُستخدم أثناء المكالمة فقط.",
        "الشبكة المحلية (الآيفون): للاتصال المباشر بطرف على نفس شبكة Wi‑Fi.",
        "الإشعارات (أندرويد): لعرض المكالمة الواردة والمكالمة الفائتة، وشاشة المكالمة الواردة فوق القفل.",
        "الخدمة الظاهرة أثناء المكالمة (أندرويد): تُبقي الرنين والصوت يعملان إذا خرجت من التطبيق، وتظهر بإشعار فيه زر الإنهاء. تتوقف بانتهاء المكالمة.",
        "الكاميرا: تُستخدم فقط حين تشغّلها أنت أثناء مكالمة، ويُطلب إذنها عند أول مرة. في الإصدارات التي لا تدعم الفيديو لا تُستخدم إطلاقًا.",
      ]],
      ["الأطراف الأخرى", [
        "خادمنا يعمل على شبكة Cloudflare، التي تعالج بيانات الاتصال التقنية (مثل عنوان IP) لتوصيل الطلبات وحماية الخدمة، وفق سياسة Cloudflare. لم نفعّل تسجيل الطلبات في خدمتنا. وتشغّل Cloudflare كذلك خوادم STUN وخادم الترحيل المذكورة أعلاه.",
        "خدمة Apple للإشعارات (الآيفون) وFirebase Cloud Messaging من Google (أندرويد) توصلان إشعار المكالمة إلى جهازك وفق سياستيهما. لا نستخدم من Firebase غير الإشعارات: لا تحليلات ولا تقارير أعطال.",
        "متاجر التطبيقات (Apple و Google) تعالج بيانات التنزيل والتحديث وفق سياساتها.",
        "رابط الدعوة الذي تشاركه يحتوي معرّفك واسم العرض. من يحصل عليه يستطيع الاتصال بك.",
      ]],
      ["الاحتفاظ والحذف", [
        "المعرّف وبصمة المفتاح ورمز الإشعارات وقائمة الحظر تبقى في الخادم إلى أن تحذفها.",
        "أرقام غرف المكالمات المحفوظة مع معرّفك تُحذف خلال ساعات، وبيانات الترحيل المؤقتة تُلغى بعد انتهاء المكالمة أو تنتهي صلاحيتها خلال ساعتين.",
        "من داخل التطبيق: «الإعدادات» ثم «حذف بياناتي» (في الإصدارات الأقدم: «عن التطبيق»). يحذف هذا من الخادم معرّفك وبصمة المفتاح ورمز الإشعارات وقائمة الحظر، ويحذف من جوالك المعرّف والمفتاح واسم العرض وجهات الاتصال وسجل المكالمات والمحادثات ومفتاح التشفير، ثم يبدأ التطبيق بمعرّف جديد. الرسائل التي تنتظرك في الخادم تُحذف معه. التطبيق يثبت ملكيتك للمعرّف بالمفتاح المحفوظ في جوالك.",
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
        "We do not record or store audio or video. A call travels directly between the two devices whenever possible. When that is not possible, it may pass, encrypted, through a relay server that does not hold its keys (details below).",
        "No ads, no advertising tracking, no third-party analytics tools, and we do not sell any data. We keep aggregated usage statistics, described below.",
      ]],
      ["What stays on your phone only", [
        "The contacts you add inside the app and their names, your call history, your text chats, and your chosen language.",
        "This data is not uploaded to our server.",
      ]],
      ["What reaches our server", [
        "A random identifier that the app creates the first time it opens. The server keeps it, and it does not reveal who you are.",
        "A secret key that the app creates and stores in the Keychain on iPhone, and encrypted with an Android Keystore key on Android. The app sends it to the server over an encrypted connection each time it connects, to prove the identifier is yours. The server keeps only a hash of the key, not the key itself.",
        "The display name you type is stored on your phone. When you invite, call, or add someone, it is sent with your identifier to the other person through our server, and it is also part of the invite link you share. The server relays it and does not store it.",
        "Call setup messages between the two devices pass through the server and are not stored.",
        "Before each call the app asks the server for the addresses of connection servers, proving its identity with its identifier and key. If relaying is available, the server returns temporary credentials for the relay server. They stay in the app's memory until the call ends and are not saved on the phone. For this purpose the server keeps, for a few hours, the call room number with the identifier of each of its two participants, and the temporary relay username until the call ends so it can revoke it.",
        "Your device's call notification token, so calls can reach you when the app is closed. When someone calls you, we send a notification containing the caller's identifier, name, and call room number, through Apple's push service on iPhone and through Google's Firebase Cloud Messaging on Android. We keep only the latest token, and it is replaced or deleted when it changes.",
        "When the app opens, it asks the server for the service status and the minimum required version.",
        "“Available to talk” is optional. If you turn it on, the server stores only the time the status ends (half an hour) alongside your identifier, then ignores it. People who have you in their contacts can see that you are available, except anyone you blocked.",
        "To show who is available, your app asks the server while it is open about the identifiers of your favorites, and about the identifiers of your other contacts when you open the contacts list. The server answers and does not store the question or those identifiers. Names are never sent.",
        "Text chats are encrypted between the two phones. The private encryption key stays on your phone, and the server keeps only your public key so friends can encrypt their messages to you. We cannot read your messages.",
        "A message to someone whose app is open is passed along and not stored. If they are offline, it waits encrypted on our server until they receive it and is then deleted, after 7 days at most. Delivery and read receipts, if enabled, travel the same way. “Typing” is passed along and never stored.",
        "The notification for a message goes through Apple's push service carrying the encrypted message, and your phone decrypts it before showing it. We keep your device's notification token for this purpose and delete it when it stops working.",
        "If you report a user, we keep your report: your identifier, theirs, the reason, your approximate country, and the last three messages you received from them. We keep the latest 100 reports and may suspend an abusive account.",
      ]],
      ["Usage statistics", [
        "Each day, per country, we count: devices whose app connected to the server, new devices, call attempts, and calls the other person accepted. This counting is automatic for all users, and its purpose is to understand how much the app is used and where.",
        "We learn the country from a country code that Cloudflare provides with each connection, which it derives from the IP address. Our statistics system does not read or store IP addresses. The country is approximate and may not match where you actually are, for example when you use a VPN or are roaming.",
        "The country code stays with your app's open connection to the server and with the call room while they are active, then it is gone. We do not store it with your identifier.",
        "So that your device is not counted twice in a day, we keep a hash of your identifier made with a key that changes every day. It is deleted at the start of the next day.",
        "What remains afterwards is aggregated counts per country only, with no identifiers and no addresses.",
        "We also count, per day and country, how many text messages waited on the server, with no content and no identifiers.",
        "We count call outcomes too: whether the connection was established, whether it was direct or through the relay server, whether it dropped, and how long setup took. The app sends the path type (direct or relay) to the call room, and the outcome is kept as daily counts by the caller's country, phone system (iPhone or Android), and network type (Wi‑Fi or mobile data). No individual call record is kept, and no identifiers or addresses.",
        "We read from Cloudflare the total amount of data that passed through the relay server for the whole service, to monitor cost. It is a single figure for the service, not per user.",
      ]],
      ["Calls: direct connection, relay when needed", [
        "Audio, and video if you turn on the camera, are encrypted between the two devices (DTLS-SRTP). The app tries the direct path between the two devices first and prefers it. Media does not pass through the signalling server.",
        "If a direct path is not possible because of either person's network, the call may pass through a relay (TURN) server operated by Cloudflare. The relay server forwards the encrypted packets as they are and does not hold their keys. To run it, Cloudflare processes your device's IP address, port numbers, session timing, and the amount of data relayed, under its own policy. The call screen shows whether the connection is direct or through a relay server.",
        "We do not record or store audio or video anywhere.",
        "Video is optional in the versions that support it: a call starts as audio, and your camera works only if you turn it on with its button. It stops when you turn it off, when the app goes to the background, or when the call ends. The other person turning on their camera does not turn on yours.",
        "To set up a direct connection, the two devices exchange network (IP) addresses through our server, which does not store them. As a result, the other person's device learns your IP address during a call. This is inherent to any direct device-to-device connection.",
        "To discover your public address, the app contacts STUN servers operated by Cloudflare and Google. These servers see your IP address only. No audio passes through them.",
      ]],
      ["Permissions", [
        "Microphone: used only during a call.",
        "Local network (iPhone): to connect directly to someone on the same Wi‑Fi network.",
        "Notifications (Android): to show incoming and missed calls, and the incoming call screen over the lock screen.",
        "Foreground service during a call (Android): keeps ringing and audio working if you leave the app, shown as a notification with an End button. It stops when the call ends.",
        "Camera: used only when you turn it on during a call. Permission is requested the first time. Versions without video do not use it at all.",
      ]],
      ["Other parties", [
        "Our server runs on Cloudflare's network, which processes technical connection data (such as IP addresses) to deliver requests and protect the service, under Cloudflare's own policy. We have not enabled request logging on our service. Cloudflare also operates the STUN servers and the relay server described above.",
        "Apple's push notification service (iPhone) and Google's Firebase Cloud Messaging (Android) deliver the call notification to your device under their own policies. We use Firebase for notifications only: no analytics and no crash reporting.",
        "App stores (Apple and Google) process download and update data under their own policies.",
        "The invite link you share contains your identifier and display name. Anyone who has it can call you.",
      ]],
      ["Retention and deletion", [
        "The identifier, key hash, notification token, and block list remain on the server until you delete them.",
        "Call room numbers kept with your identifier are deleted within hours. Temporary relay credentials are revoked after the call ends, or expire within two hours.",
        "Inside the app: “Settings”, then “Delete my data” (in older versions: “About”). This deletes your identifier, key hash, notification token, and block list from the server, and deletes the identifier, key, display name, contacts, call history, chats, and encryption key from your phone. The app then starts with a new identifier. Messages waiting for you on the server are deleted with it. The app proves you own the identifier with the key stored on your phone.",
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


// ---------- شروط الاستخدام ----------
const terms = {
  ar: {
    title: "شروط الاستخدام — موجة",
    description: "شروط استخدام تطبيق موجة للمكالمات الصوتية والمحادثات المباشرة.",
    heading: "شروط الاستخدام",
    intro: "باستخدامك تطبيق موجة توافق على هذه الشروط. يطلب التطبيق موافقتك الصريحة عليها قبل أول محادثة نصية. إن لم توافق عليها فلا تستخدم المحادثات.",
    sections: [
      ["الخدمة", [
        "موجة تطبيق مكالمات صوتية ومحادثات نصية مباشرة بين أشخاص أضاف بعضهم بعضًا برابط دعوة.",
        "المكالمات تنتقل مباشرة بين الجهازين متى أمكن، وإلا مشفّرة عبر خادم ترحيل، والرسائل مشفّرة بين الجوالين. لا نستطيع الاستماع إلى مكالماتك ولا قراءة رسائلك. التفاصيل في سياسة الخصوصية.",
        "موجة ليس بديلًا عن الاتصال بخدمات الطوارئ، ولا يتصل بأرقام الهاتف.",
      ]],
      ["العمر", [
        "يجب أن يكون عمرك 13 عامًا على الأقل لاستخدام التطبيق، أو السن الأدنى المطلوب في بلدك إن كان أعلى.",
      ]],
      ["لا تسامح مع المحتوى المسيء", [
        "يُمنع منعًا باتًا إرسال أي محتوى مسيء أو مرفوض عبر المكالمات أو الرسائل أو الاسم الظاهر، ومن ذلك:",
        "الإساءة والتحرش والتهديد والتنمر، أو إهانة أي شخص بسبب دينه أو أصله أو جنسه أو غير ذلك.",
        "المحتوى الإباحي أو الجنسي، وأي محتوى يستغل الأطفال أو يعرّضهم للخطر.",
        "الدعوة إلى العنف أو الإرهاب أو إيذاء النفس، أو الترويج للمخدرات أو الأسلحة أو أي نشاط مخالف للأنظمة.",
        "الاحتيال والتصيّد وانتحال شخصية غيرك، والرسائل المزعجة والإعلانات غير المرغوبة.",
        "نشر بيانات شخص آخر الخاصة دون إذنه.",
      ]],
      ["البلاغ والحظر والإيقاف", [
        "تستطيع حظر أي شخص من داخل المحادثة أو من جهات الاتصال، فلا تصلك مكالماته ولا رسائله.",
        "تستطيع الإبلاغ عن أي شخص من قائمة المحادثة. يصلنا البلاغ مع آخر ثلاث رسائل وصلتك منه، لأننا لا نستطيع قراءة الرسائل بغير ذلك.",
        "نراجع البلاغات خلال 24 ساعة. ومن يخالف هذه الشروط نوقف حسابه فورًا ودون إنذار، فلا يستطيع الاتصال ولا المراسلة.",
      ]],
      ["مسؤوليتك", [
        "أنت مسؤول عن كل ما ترسله وعن الأشخاص الذين تشارك معهم رابط دعوتك. من يحصل على رابطك يستطيع إضافتك.",
        "لا تحاول تعطيل الخدمة أو اختراقها أو استخدامها بطريقة آلية.",
      ]],
      ["إخلاء المسؤولية", [
        "نقدّم الخدمة كما هي، ونعمل على استمرارها وجودتها، لكننا لا نضمن أن تعمل دائمًا دون انقطاع، لأن المكالمات المباشرة تعتمد على الشبكات بين الجهازين.",
        "لسنا مسؤولين عن محتوى يرسله المستخدمون بعضهم لبعض، لكننا نتخذ الإجراء المناسب عند البلاغ.",
      ]],
      ["التغييرات والإنهاء", [
        "قد نحدّث هذه الشروط، وننشر النسخة الجديدة في هذه الصفحة مع تاريخ التحديث. استمرارك في الاستخدام بعد التحديث موافقة عليها.",
        "تستطيع التوقف عن استخدام موجة متى شئت، وحذف بياناتك من «الإعدادات» ثم «حذف بياناتي».",
        "تخضع هذه الشروط لأنظمة المملكة العربية السعودية.",
      ]],
    ],
  },
  en: {
    title: "Terms of Use — Mawja",
    description: "Terms of use for Mawja, the direct voice calling and chat app.",
    heading: "Terms of Use",
    intro: "By using Mawja you agree to these terms. The app asks for your explicit agreement before your first text chat. If you do not agree, do not use chats.",
    sections: [
      ["The service", [
        "Mawja is an app for direct voice calls and text chats between people who added each other with an invite link.",
        "Calls travel directly between the two devices whenever possible, otherwise encrypted through a relay server, and messages are encrypted between the two phones. We cannot listen to your calls or read your messages. See the privacy policy for details.",
        "Mawja is not a replacement for calling emergency services, and it does not call phone numbers.",
      ]],
      ["Age", [
        "You must be at least 13 years old to use the app, or the minimum age required in your country if it is higher.",
      ]],
      ["Zero tolerance for objectionable content", [
        "Sending any abusive or objectionable content through calls, messages, or your display name is strictly prohibited, including:",
        "Abuse, harassment, threats, or bullying, or insulting anyone because of their religion, origin, gender, or anything else.",
        "Pornographic or sexual content, and any content that exploits or endangers children.",
        "Promoting violence, terrorism, or self-harm, or promoting drugs, weapons, or any unlawful activity.",
        "Fraud, phishing, impersonating someone else, spam, and unwanted advertising.",
        "Sharing someone else's private information without their permission.",
      ]],
      ["Reporting, blocking, and suspension", [
        "You can block anyone from the chat or from your contacts, so their calls and messages no longer reach you.",
        "You can report anyone from the chat menu. The report reaches us with the last three messages you received from them, because we cannot otherwise read messages.",
        "We review reports within 24 hours. Anyone who violates these terms has their account suspended immediately and without notice, so they can no longer call or send messages.",
      ]],
      ["Your responsibility", [
        "You are responsible for everything you send and for the people you share your invite link with. Anyone who has your link can add you.",
        "Do not try to disrupt or break into the service, or use it in an automated way.",
      ]],
      ["Disclaimer", [
        "We provide the service as is. We work to keep it running well, but we cannot guarantee it will always work without interruption, because direct calls depend on the networks between the two devices.",
        "We are not responsible for content users send to each other, but we take appropriate action when it is reported.",
      ]],
      ["Changes and termination", [
        "We may update these terms and will publish the new version on this page with the update date. Continuing to use the app after an update means you accept it.",
        "You can stop using Mawja at any time and delete your data from “Settings”, then “Delete my data”.",
        "These terms are governed by the laws of the Kingdom of Saudi Arabia.",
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
      ["لماذا لا تكتمل المكالمة أحيانًا وتظهر «تعذّر الاتصال المباشر»؟", "موجة يوصل المكالمة مباشرة بين الجهازين متى أمكن. بعض الشبكات، خصوصًا بعض شبكات بيانات الجوال والشبكات المقيّدة، تمنع هذا النوع من الاتصال. عندها قد تمر المكالمة مشفّرة عبر خادم ترحيل إن كان متاحًا، وإن لم يتوفر يرن الجوال ثم لا تكتمل المكالمة. يكفي أن يبدّل أحد الطرفين شبكته: من بيانات الجوال إلى Wi‑Fi أو العكس، ثم يُعاد الاتصال. وأغلق أي VPN."],
      ["لا أسمع الطرف الآخر أو لا يسمعني", "تأكد من السماح للميكروفون: في الآيفون الإعدادات ← موجة ← الميكروفون، وفي أندرويد الإعدادات ← التطبيقات ← موجة ← الأذونات. تأكد أن الصوت مرفوع، وجرّب زر «مكبّر الصوت» أثناء المكالمة. إذا ظهر طلب إذن «الشبكة المحلية» فاختر «سماح»."],
      ["لا أسمع الرنين", "في الآيفون تظهر المكالمة الواردة بشاشة مكالمات النظام وترنّ مثل أي مكالمة. في أندرويد تظهر بإشعار مكالمة واردة فيه «قبول» و«رفض»، فتأكد من السماح لموجة بالإشعارات. إذا كان الجوال على الصامت أو في وضع تركيز أو عدم الإزعاج فقد لا تسمع الرنين."],
      ["كيف أغيّر اللغة؟", "من الشاشة الرئيسية اضغط زر 🌐 في الأعلى. يتبدل التطبيق بين العربية والإنجليزية فورًا ويحفظ اختيارك."],
      ["كيف أحذف جهة اتصال أو بياناتي؟", "لحذف جهة اتصال: اضغط عليها مطوّلًا ثم «حذف». لحذف كل بياناتك من الجوال ومن الخادم: اضغط علامة الترس لفتح «الإعدادات»، ثم «حذف بياناتي». في الإصدارات الأقدم تجدها في «عن التطبيق» (i). بعدها يبدأ التطبيق بمعرّف جديد، وروابط دعوتك القديمة تتوقف عن العمل."],
      ["هل يستطيع أحد قراءة رسائلي؟", "لا. الرسائل مشفّرة بين جوالك وجوال صديقك، ولا نستطيع نحن قراءتها. إذا كان صديقك غير متصل تنتظره الرسالة مشفّرة في الخادم حتى 7 أيام ثم تُحذف."],
      ["كيف أبلّغ عن شخص أو أحظره؟", "افتح المحادثة معه واضغط (⋯) في الأعلى، ثم «إبلاغ» أو «حظر». نراجع البلاغات خلال 24 ساعة، ونوقف حساب من يخالف شروط الاستخدام."],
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
      ["Why do some calls not connect and show “A direct connection could not be made”?", "Mawja sends the call directly between the two devices whenever possible. Some networks, especially certain mobile data and restricted networks, block this kind of connection. The call may then pass, encrypted, through a relay server if one is available. If none is, the phone rings but the call does not connect. It is enough for one of you to switch networks: mobile data to Wi‑Fi or the reverse, then call again. Also turn off any VPN."],
      ["I can't hear the other person, or they can't hear me", "Make sure microphone access is allowed: on iPhone, Settings > Mawja > Microphone; on Android, Settings > Apps > Mawja > Permissions. Check that the volume is up, and try the “Speaker” button during the call. If you are asked for “Local Network” access, choose “Allow”."],
      ["I can't hear the ringtone", "On iPhone, an incoming call appears on the system call screen and rings like any other call. On Android, it appears as an incoming call notification with Accept and Decline, so make sure Mawja is allowed to show notifications. If the phone is on silent, in a Focus mode, or in Do Not Disturb, you may not hear it ring."],
      ["How do I change the language?", "On the home screen, tap the 🌐 button at the top. The app switches between Arabic and English immediately and remembers your choice."],
      ["How do I delete a contact or my data?", "To delete a contact, touch and hold it, then choose “Delete”. To delete all your data from the phone and the server, tap the gear to open “Settings”, then “Delete my data”. In older versions it is under “About” (i). The app then starts with a new identifier, and your old invite links stop working."],
      ["Can anyone read my messages?", "No. Messages are encrypted between your phone and your friend's, and we cannot read them. If your friend is offline, the message waits encrypted on the server for up to 7 days and is then deleted."],
      ["How do I report or block someone?", "Open your chat with them, tap (⋯) at the top, then “Report” or “Block”. We review reports within 24 hours and suspend accounts that violate the Terms of Use."],
      ["I see “Service is temporarily paused” or “An update is required”", "The first means we have paused the service for maintenance, and the app will resume automatically. The second means your version is out of date, so tap “Update”."],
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
    <a href="${p.privacy}">${c.nav.privacy}</a>
    <a href="${p.support}">${c.nav.support}</a>
    <a class="lang" href="${otherPath}" lang="${c.otherLang}" hreflang="${c.otherLang}">${c.other}</a>
  </nav>
</header>
${body}
<footer>
  <img class="wave" src="/assets/wave.svg" alt="">
  <p class="by">${c.by} <a href="${DEV_SITE}"><b>${c.dev}</b></a><span>${c.role}</span></p>
  <p class="links"><a href="${p.home}">${c.name}</a> · <a href="${p.privacy}">${c.nav.privacy}</a> · <a href="${p.support}">${c.nav.support}</a> · <a href="${p.terms}">${c.nav.terms}</a> · <a href="${DEV_SITE}">alshaye.ai</a></p>
${page === "home" ? `  <p class="badge"><a href="${PEERPUSH_URL}" target="_blank" rel="noopener"><img src="/assets/peerpush-badge.png" alt="${c.peerpush}" width="230" height="65" loading="lazy"></a></p>\n` : ""}  <p class="copy">© 2026 ${c.dev}. ${c.rights}</p>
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
      <p class="stores"><a class="store" href="${APP_STORE_URL[lang]}">${h.appStore}</a><a class="store" href="${PLAY_URL[lang].replace("&", "&amp;")}">${h.play}</a></p>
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

function termsPage(lang) {
  const d = terms[lang], c = common[lang];
  return layout(lang, "terms", d, `<main class="doc">
  <h1>${d.heading}</h1>
  <p class="updated">${c.updated}: ${UPDATED[lang]}</p>
  <p>${d.intro}</p>
  ${d.sections.map(([t, items]) => `<section><h2>${t}</h2><ul>${items.map((i) => `<li>${i}</li>`).join("")}</ul></section>`).join("\n  ")}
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
.stores{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin:0}
.store{display:inline-block;padding:10px 22px;border-radius:24px;background:var(--glow);color:var(--ink);font-weight:700;text-decoration:none;font-size:1.02rem}
.store:hover{background:#7ff5c8}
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
footer{text-align:center;padding:10px 20px 40px;color:var(--sub)}
footer .wave{height:110px;opacity:.7}
footer .badge img{width:230px;height:auto;vertical-align:middle}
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
  .features,.how ol{grid-template-columns:1fr}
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
  write(`${prefix}terms/index.html`, termsPage(lang));
}
write("assets/site.css", css);
write("assets/wave.svg", ribbon(1200, 150, false, "w"));
write("_headers", headers);
mkdirSync(join(out, "assets/fonts"), { recursive: true });
for (const w of ["Regular", "Medium", "Bold"]) copyFileSync(join(root, `ios/Mawja/Fonts/Tajawal-${w}.ttf`), join(out, `assets/fonts/Tajawal-${w}.ttf`));
// أيقونة الموقع: شعار موجة بزوايا مستديرة
write("assets/icon.svg", `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0B4F3D"/><stop offset="1" stop-color="#22B085"/></linearGradient></defs><rect width="1024" height="1024" rx="230" fill="url(#g)"/><path d="M192 512 C 262 512, 282 352, 352 352 S 442 672, 512 672 S 602 352, 672 352 S 762 512, 832 512" fill="none" stroke="#fff" stroke-width="36" stroke-linecap="round"/><circle cx="192" cy="512" r="44" fill="#fff"/><circle cx="832" cy="512" r="44" fill="#fff"/></svg>`);
console.log("site built in", out);
