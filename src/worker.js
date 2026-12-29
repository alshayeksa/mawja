// بديل server.js (Express + Socket.IO) في المستودع الأصلي aozk/voice-chat-demo.
// خادم التنسيق فقط: يمرّر رسائل WebRTC النصية (الدعوة، القبول، offer/answer/ice-candidate، الإنهاء) بين جهازين في غرفة خاصة.
// لا يمر عبره أي صوت ولا فيديو. المسار المباشر هو الأصل، وعند تعذّره يصدر الخادم بيانات ترحيل مؤقتة (Cloudflare TURN) إن فُعّل من صفحة التحكم. لا SFU.
import { DurableObject } from "cloudflare:workers";

// معرّف الغرفة: 22 حرفًا base64url = 128 بت عشوائية من crypto.getRandomValues
const ROOM_PATH = /^\/room\/([A-Za-z0-9_-]{22})$/;
const RELAYED = new Set(["accept", "mic-denied", "offer", "answer", "ice-candidate", "failed", "no-path", "end", "stats", "restart", "video"]);
const MAX_MESSAGE = 64 * 1024;
const PROTOCOL = 1;

// هوية المستخدم: معرّف عشوائي (128 بت) ينشئه التطبيق عند أول فتح، مثل معرّف الغرفة
const USER_PATH = /^\/user\/([A-Za-z0-9_-]{22})$/;
const ID_RE = /^[A-Za-z0-9_-]{22}$/;
const LINK_PATH = /^\/u\/([A-Za-z0-9_-]{22})$/;

const PAGE_HEADERS = {
  "Content-Type": "text/html; charset=utf-8",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "Cache-Control": "public, max-age=600",
};
const CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

const escapeHtml = (text) => text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// شعار موجة: نقطتان تصل بينهما موجة صوت
const LOGO = `<svg class="logo" viewBox="0 0 1024 1024" role="img" aria-label="موجة"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0B4F3D"/><stop offset="1" stop-color="#22B085"/></linearGradient></defs><rect width="1024" height="1024" rx="230" fill="url(#g)"/><path d="M192 512 C 262 512, 282 352, 352 352 S 442 672, 512 672 S 602 352, 672 352 S 762 512, 832 512" fill="none" stroke="#fff" stroke-width="36" stroke-linecap="round"/><circle cx="192" cy="512" r="44" fill="#fff"/><circle cx="832" cy="512" r="44" fill="#fff"/></svg>`;

function page(body, extraHead = "") {
  return `<!doctype html>
<html lang="ar" dir="rtl">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>موجة — مكالمات صوتية مباشرة</title>
${extraHead}<style>
  body { margin: 0; font: 17px/1.7 -apple-system, system-ui, sans-serif; background: #f3f7f5; color: #12261f; }
  main { max-width: 26rem; margin: 9vh auto; padding: 0 20px; text-align: center; }
  .logo { width: 112px; height: 112px; }
  h1 { font-size: 2.6rem; font-weight: 300; margin: .4rem 0 0; }
  .latin { letter-spacing: .4em; font-size: .75rem; color: #7b8c86; direction: ltr; }
  .tagline { color: #13684f; font-size: 1.2rem; font-weight: 600; margin: 1.2rem 0 .2rem; }
  p { color: #5b6f68; margin: .3rem 0; }
  a.btn { display: block; margin: 1.6rem 0 1rem; padding: .95rem; border-radius: 16px; background: #13684f; color: #fff; font-weight: 600; text-decoration: none; }
  form { text-align: right; margin-top: 1.4rem; }
  label { display: block; margin: 1rem 0 .3rem; color: #5b6f68; font-size: .95rem; }
  input[type=number], input[type=password] { width: 100%; box-sizing: border-box; font: inherit; padding: .7rem .8rem; border: 1px solid #c9d6d1; border-radius: 12px; background: #fff; color: #12261f; direction: ltr; text-align: right; }
  .switch { display: flex; align-items: center; gap: .6rem; margin-top: 1rem; font-weight: 600; color: #12261f; }
  .switch input { width: 1.4rem; height: 1.4rem; accent-color: #13684f; }
  button.btn { display: block; width: 100%; margin: 1.4rem 0 .6rem; padding: .95rem; border: 0; border-radius: 16px; background: #13684f; color: #fff; font: inherit; font-weight: 600; }
  button.btn.danger { background: #b3261e; color: #fff; }
  a.btn.stats-link { background: #0d1a16; color: #4FF0B0; border: 1px solid #22B085; font-size: 1.1rem; }
  .stats { overflow-x: auto; margin: .4rem 0 1rem; }
  .stats table { width: 100%; border-collapse: collapse; font-size: .8rem; direction: rtl; }
  .stats th, .stats td { padding: .45rem .15rem; border-bottom: 1px solid #c9d6d133; text-align: center; white-space: nowrap; }
  .stats tr > th:first-child { text-align: right; }
  .stats-title { font-size: 1rem; margin: 1.2rem 0 0; text-align: right; }
  .state { margin-top: 1.2rem; padding: .8rem 1rem; border-radius: 14px; background: #e6efeb; color: #12261f; }
  .state.on { background: #fde8e8; color: #8a1c1c; }
  .msg { font-weight: 600; margin-top: 1rem; }
  .msg.ok { color: #13684f; } .msg.err { color: #b3261e; }
  .by { margin-top: 2.2rem; direction: ltr; font-size: .9rem; color: #7b8c86; }
  .by b { display: block; font-size: 1.15rem; color: #12261f; font-weight: 600; }
  .by a { color: #13684f; }
  @media (prefers-color-scheme: dark) {
    body { background: #0f1715; color: #e3eee9; } p, .latin, .by { color: #9db0a9; } .by b { color: #e3eee9; }
    .tagline, .by a { color: #5fd3aa; } a.btn, button.btn { background: #2fa37c; color: #06120e; }
    label { color: #9db0a9; } .switch { color: #e3eee9; }
    input[type=number], input[type=password] { background: #18231f; color: #e3eee9; border-color: #2b3a35; }
    .state { background: #18231f; color: #e3eee9; } .state.on { background: #3a1616; color: #ffb4ab; }
    .msg.ok { color: #5fd3aa; } .msg.err { color: #ffb4ab; }
  }
</style>
<main>
  ${LOGO}
  <h1>موجة</h1>
  <div class="latin">MAWJA</div>
  ${body}
  <div class="by">By <b>Shaye Alshaye</b>Developer &amp; AI Expert · <a href="https://alshaye.ai">alshaye.ai</a></div>
</main>
</html>`;
}

const homePage = () => page(`<div class="tagline">صوتك يصل مباشرة</div>
  <p>مكالمات صوتية بين جوالك وجوال من تحب، بلا وسيط وبلا تسجيل.</p>`);

// الرابط الشخصي: يحاول فتح التطبيق تلقائيًا، وإن لم يُفتح يبقى الزر.
// storeUrl رابط تحميل التطبيق لنظام الزائر، وفارغ إن لم يُنشر عليه بعد (أندرويد حتى النشر في Google Play).
function landingPage(id, name, storeUrl) {
  const target = `mawja://u/${id}${name ? "?n=" + encodeURIComponent(name) : ""}`;
  const who = name ? `<b>${escapeHtml(name)}</b> يدعوك للتواصل عبر موجة.` : "دعوة للتواصل عبر موجة.";
  const install = storeUrl
    ? `<p>إذا لم يُفتح التطبيق، فهو غير مثبّت على هذا الجهاز. حمّله ثم ارجع إلى هذا الرابط واضغطه مرة أخرى.</p>
  <a class="btn" href="${escapeHtml(storeUrl)}">تحميل موجة</a>`
    : `<p>إذا لم يُفتح التطبيق، فهو غير مثبّت على هذا الجهاز.</p>`;
  return page(`<p style="margin-top:1.2rem">${who}</p>
  <a class="btn" href="${escapeHtml(target)}">فتح في التطبيق</a>
  ${install}`,
  `<meta http-equiv="refresh" content="0;url=${escapeHtml(target)}">\n`);
}

// ---------- صفحة التحكم (/forceupdate) ----------
// نماذج HTML عادية بلا JavaScript، محمية بـ Cloudflare Access. كل نظام في بطاقة مستقلة لأن أرقام البناء مستقلة.

const pill = (on, onText, offText, tone = "ok") =>
  `<span class="pill ${on ? tone : "off"}">${on ? onText : offText}</span>`;

// بطاقة التحديث الإلزامي لنظام واحد
function platformCard({ icon, name, section, enabled, build, enforce, storeUrl, buildHelp, example }) {
  const summary = enabled
    ? `<div class="big"><span>أقل رقم بناء مسموح</span><b dir="ltr">${build}</b></div>
    <p class="state on">التحديث الإلزامي <b>مفعّل</b>: كل تطبيق رقم بنائه أقل من <b>${build}</b> تظهر له شاشة «يتوفر تحديث ضروري».${enforce ? " <b>والخادم يرفض اتصاله أيضًا.</b>" : ""}</p>`
    : `<div class="big"><span>أقل رقم بناء مسموح</span><b>—</b></div>
    <p class="state">التحديث الإلزامي <b>متوقف</b>: لا أحد محجوب.</p>`;
  return `<section class="card platform" id="${section}">
    <div class="card-head">
      <h2><span class="icon" aria-hidden="true">${icon}</span>${name}</h2>
      ${pill(enabled, "إلزامي مفعّل", "إلزامي متوقف", "warn")}${enforce ? pill(true, "رفض من الخادم", "", "bad") : ""}
    </div>
    ${summary}
    <form method="post" action="/forceupdate" class="form">
      <input type="hidden" name="section" value="${section}">
      <label class="field" for="build-${section}">رقم البناء المطلوب
        <input id="build-${section}" name="build" type="number" inputmode="numeric" min="1" max="100000" value="${build || ""}" required>
      </label>
      <p class="help">${buildHelp} <span class="example">${example}</span></p>
      <label class="check"><input type="checkbox" name="enabled" value="1"${enabled ? " checked" : ""}> تفعيل التحديث الإلزامي</label>
      <details class="advanced"${enforce ? " open" : ""}>
        <summary>خيار متقدم: الرفض من الخادم</summary>
        <label class="check"><input type="checkbox" name="enforce" value="1"${enforce ? " checked" : ""}> ارفض النسخ القديمة من الخادم أيضًا</label>
        <p class="help warn-text">مع هذا الخيار لا تتصل النسخة الأقدم بالخدمة إطلاقًا، حتى لو تجاوزت شاشة التحديث. النسخ التي لا ترسل رقمها (آيفون 1.0 و1.1، وأندرويد 1.0) تُعامل كقديمة وتنقطع بلا شاشة تحديث، فلا تفعّله قبل أن تكون كل النسخ المستخدمة ترسل رقمها.</p>
      </details>
      <button class="btn" type="submit">حفظ ${name}</button>
    </form>
    <p class="note">فعّله فقط بعد أن يظهر هذا البناء في المتجر، وإلا يُحجب المستخدمون بلا تحديث.${storeUrl ? ` <a href="${escapeHtml(storeUrl)}" target="_blank" rel="noopener">صفحة المتجر ↗</a>` : ""}</p>
  </section>`;
}

// بطاقة تشغيل/إيقاف بزر واحد
function toggleCard({ title, section, field, on, onText, offText, offButton, onButton, help }) {
  return `<section class="card toggle">
    <div class="card-head"><h2>${title}</h2>${pill(on, "يعمل", "متوقف", "ok").replace('class="pill off"', 'class="pill bad"')}</div>
    <p class="state${on ? "" : " on"}">${on ? onText : offText}</p>
    <form method="post" action="/forceupdate">
      <input type="hidden" name="section" value="${section}"><input type="hidden" name="${field}" value="${on ? "0" : "1"}">
      <button class="btn${on ? " danger" : ""}" type="submit">${on ? offButton : onButton}</button>
    </form>
    ${help ? `<p class="note">${help}</p>` : ""}
  </section>`;
}

// بطاقة منع الدول
function countriesCard(codes = []) {
  const chips = codes.length
    ? `<div class="chips">${codes.map((c) => `<span class="chip">${escapeHtml(countryName(c))} <b dir="ltr">${c}</b></span>`).join("")}</div>`
    : "";
  return `<section class="card" id="countries">
    <div class="card-head"><h2>منع دول</h2>${pill(codes.length > 0, `${codes.length} ممنوعة`, "لا منع", "bad")}</div>
    <p class="state${codes.length ? " on" : ""}">${codes.length
      ? "من شبكته في هذه الدول يرى «الخدمة متوقفة مؤقتًا»، والخادم يرفض اتصالاته ومكالماته."
      : "الخدمة متاحة في كل الدول."}</p>
    ${chips}
    <form method="post" action="/forceupdate" class="inline">
      <input type="hidden" name="section" value="countries">
      <label class="field" for="countries-input">رموز الدول الممنوعة
        <input id="countries-input" name="countries" type="text" dir="ltr" maxlength="1000" value="${escapeHtml(codes.join(", "))}" placeholder="IR, KP" autocomplete="off">
      </label>
      <button class="btn ghost-btn" type="submit">حفظ القائمة</button>
    </form>
    <p class="help">رمز كل دولة من حرفين إنجليزيين، بينها فاصلة أو مسافة. أمثلة: IR إيران، KP كوريا الشمالية، SY سوريا. لإلغاء المنع امسح الحقل واحفظ. الرموز نفسها في لوحة الإحصاءات.</p>
    <p class="note">الدولة تُعرف من شبكة المستخدم: من يستعمل VPN يتجاوز المنع، والمسافر إلى دولة ممنوعة يُمنع ما دام فيها. من كان التطبيق مفتوحًا عنده لحظة الحفظ يُمنع عند اتصاله التالي.</p>
  </section>`;
}

// بطاقة الترحيل: تشغيل وإيقاف فوري، وحدود الاستهلاك، وحالة القياس
function turnCard(state, usage, env) {
  const level = turnLevel(state, usage);
  const used = usage.month === utcMonth() ? usage.bytes || 0 : 0;
  const ready = turnConfigured(env), measured = usageConfigured(env);
  const status = !state.turnEnabled ? pill(false, "", "متوقف")
    : level === "ok" ? pill(true, "يعمل", "") : pill(true, LEVEL_TEXT[level], "", level === "warn" ? "warn" : "bad");
  const issues = [
    !ready ? "مفتاح الترحيل غير مضبوط (TURN_KEY_ID و TURN_KEY_API_TOKEN): لن تصدر بيانات ترحيل حتى مع التفعيل." : "",
    !measured ? "رمز قراءة الاستهلاك غير مضبوط (CF_ACCOUNT_ID و CF_ANALYTICS_TOKEN): بلا قياس لا يصدر الخادم بيانات ترحيل." : "",
    state.turnEnabled && level === "unknown" && measured ? "تعذّر قياس الاستهلاك منذ أكثر من 6 ساعات، فأُوقف الإصدار احتياطًا." + (usage.error ? " الخطأ: " + escapeHtml(usage.error) : "") : "",
    state.turnEnabled && level === "blocked" ? "بلغ الاستهلاك حد الإيقاف: لا تصدر بيانات ترحيل جديدة حتى الشهر القادم (UTC) أو رفع الحد." : "",
  ].filter(Boolean);
  const number = (name, label, value) => `<label class="field" for="${name}">${label}<input id="${name}" name="${name}" type="number" inputmode="numeric" min="1" max="100000" value="${value}" required></label>`;
  return `<section class="card" id="turn">
    <div class="card-head"><h2>الترحيل TURN</h2>${status}</div>
    <div class="big"><span>استهلاك هذا الشهر</span><b dir="ltr">${gb(used)} GB</b></div>
    <p class="state${state.turnEnabled ? " on" : ""}">${state.turnEnabled
      ? "الترحيل <b>مفعّل</b>: يُستعمل فقط حين يتعذّر المسار المباشر. بياناته مؤقتة تصدر لكل مكالمة."
      : "الترحيل <b>متوقف</b>: كل المكالمات بالمسار المباشر فقط، كما كانت."}</p>
    ${issues.map((t) => `<p class="help warn-text">${t}</p>`).join("")}
    <form method="post" action="/forceupdate">
      <input type="hidden" name="section" value="turn-switch"><input type="hidden" name="turnEnabled" value="${state.turnEnabled ? "0" : "1"}">
      <button class="btn${state.turnEnabled ? " danger" : ""}" type="submit">${state.turnEnabled ? "إيقاف الترحيل الآن" : "تشغيل الترحيل"}</button>
    </form>
    <form method="post" action="/forceupdate" class="form">
      <input type="hidden" name="section" value="turn-limits">
      ${number("turnWarnGB", "تنبيه عند (GB)", state.turnWarnGB)}
      ${number("turnCriticalGB", "تحذير عند (GB)", state.turnCriticalGB)}
      ${number("turnLimitGB", "إيقاف الإصدار عند (GB)", state.turnLimitGB)}
      <label class="check"><input type="checkbox" name="turnAudio" value="1"${state.turnAudio ? " checked" : ""}> السماح بترحيل المكالمات الصوتية</label>
      <label class="check"><input type="checkbox" name="turnVideo" value="1"${state.turnVideo ? " checked" : ""}> السماح بترحيل الفيديو (استهلاكه أعلى بكثير)</label>
      <button class="btn ghost-btn" type="submit">حفظ حدود الترحيل</button>
    </form>
    <form method="post" action="/forceupdate"><input type="hidden" name="section" value="turn-refresh"><button class="btn ghost-btn" type="submit">تحديث قراءة الاستهلاك الآن</button></form>
    <p class="note">الإيقاف يمنع إصدار بيانات جديدة فورًا، لكنه لا يقطع مكالمة مرحَّلة قائمة: بياناتها تبقى صالحة حتى تنتهي المكالمة (تُلغى عندها) أو تنتهي صلاحيتها (ساعتان). وقراءة الاستهلاك تتأخر دقائق. لذلك حد الإيقاف ليس سقفًا ماليًا مضمونًا، فاجعله أقل من الحصة المجانية بهامش.</p>
  </section>`;
}

// بطاقة الفيديو
function videoCard(state) {
  const option = (value, label, current) => `<option value="${value}"${Number(current) === value ? " selected" : ""}>${label}</option>`;
  return `<section class="card" id="video">
    <div class="card-head"><h2>المكالمات المرئية</h2>${pill(state.videoEnabled, "مفعّلة", "متوقفة")}</div>
    <p class="state${state.videoEnabled ? " on" : ""}">${state.videoEnabled
      ? "زر الكاميرا <b>ظاهر</b> في المكالمات بين النسخ التي تدعمه. الفيديو مباشر بين الجوالين."
      : "الفيديو <b>متوقف</b>: المكالمات صوتية فقط، وزر الكاميرا مخفي."}</p>
    <form method="post" action="/forceupdate" class="form">
      <input type="hidden" name="section" value="video">
      <label class="check"><input type="checkbox" name="videoEnabled" value="1"${state.videoEnabled ? " checked" : ""}> تفعيل المكالمات المرئية</label>
      <label class="field" for="videoMaxHeight">أقصى دقة<select id="videoMaxHeight" name="videoMaxHeight">${VIDEO_HEIGHTS.map((h) => option(h, h + "p", state.videoMaxHeight)).join("")}</select></label>
      <label class="field" for="videoMaxFps">أقصى عدد إطارات في الثانية<input id="videoMaxFps" name="videoMaxFps" type="number" inputmode="numeric" min="10" max="30" value="${state.videoMaxFps}" required></label>
      <button class="btn ghost-btn" type="submit">حفظ إعدادات الفيديو</button>
    </form>
    <p class="note">يسري عند فتح التطبيق التالي. إذا كانت المكالمة عبر الترحيل فلا يُرسل الفيديو إلا إذا سُمح بترحيله من بطاقة الترحيل.</p>
  </section>`;
}

const REASON_LABEL = { spam: "إزعاج", abuse: "محتوى مسيء", fraud: "احتيال", other: "سبب آخر" };
// البلاغات: آخر 30 بلاغًا، مع زر إيقاف الحساب المبلَّغ عنه
function abuseSection(reports) {
  const rows = reports.length ? reports.map((r) => `<article class="report">
      <div class="report-head"><b>${escapeHtml(REASON_LABEL[r.reason] || "سبب آخر")}</b>
        <span dir="ltr">${escapeHtml(String(r.at).slice(0, 16).replace("T", " "))}</span>${r.country ? `<span>${escapeHtml(r.country)}</span>` : ""}</div>
      ${r.text ? `<blockquote>${escapeHtml(r.text)}</blockquote>` : ""}
      <dl><dt>المبلَّغ عنه</dt><dd dir="ltr">${escapeHtml(r.reported || "")}</dd><dt>المبلِّغ</dt><dd dir="ltr">${escapeHtml(r.reporter || "")}</dd></dl>
      <form method="post" action="/forceupdate">
        <input type="hidden" name="section" value="ban"><input type="hidden" name="banned" value="1"><input type="hidden" name="id" value="${escapeHtml(r.reported || "")}">
        <button class="btn danger small" type="submit">إيقاف هذا الحساب</button>
      </form>
    </article>`).join("") : `<div class="empty">لا توجد بلاغات.</div>`;
  return `<section class="card" id="reports">
    <div class="card-head"><h2>البلاغات</h2>${pill(reports.length > 0, `${reports.length} بلاغ`, "لا شيء", "warn")}</div>
    <p class="note" style="margin:0 0 12px">حسب شروط الاستخدام: يُراجع كل بلاغ خلال 24 ساعة.</p>
    <div class="reports">${rows}</div>
    <form method="post" action="/forceupdate" class="inline">
      <input type="hidden" name="section" value="ban"><input type="hidden" name="banned" value="0">
      <label class="field" for="unban">إعادة حساب موقوف
        <input id="unban" name="id" type="text" dir="ltr" maxlength="22" placeholder="المعرّف (22 حرفًا)" required>
      </label>
      <button class="btn ghost-btn" type="submit">إعادة الحساب</button>
    </form>
    <p class="note">الحساب الموقوف لا يتصل بالخدمة. صاحبه يستطيع إعادة تثبيت التطبيق بمعرّف جديد، فالإيقاف يردع ولا يمنع نهائيًا.</p>
  </section>`;
}

function forceUpdatePage(state, message, ok, accessUser, stats, reports = [], urls = {}, extra = {}) {
  return adminShell(`
  <header class="head">
    <div class="brand">${LOGO}<div><h1>لوحة تحكم موجة</h1><p>دخلت عبر Cloudflare Access باسم <b dir="ltr">${escapeHtml(accessUser)}</b></p></div></div>
    <div class="actions">${stats || ""}</div>
  </header>
  ${message ? `<div class="banner ${ok ? "ok" : "err"}" role="status">${escapeHtml(message)}</div>` : ""}

  <h3 class="group">عام · للنظامين</h3>
  <div class="grid two">
    ${toggleCard({ title: "حالة الخدمة", section: "service", field: "serviceOn", on: state.serviceOn,
      onText: "الخدمة <b>تعمل</b>: الاتصالات والدعوات والمحادثات متاحة.",
      offText: "الخدمة <b>متوقفة</b>: لا اتصالات ولا دعوات، والمستخدمون يرون «الخدمة متوقفة مؤقتًا».",
      offButton: "إيقاف الخدمة", onButton: "تشغيل الخدمة", help: "للصيانة أو الطوارئ فقط. يسري خلال ثوانٍ على الآيفون وأندرويد." })}
    ${toggleCard({ title: "تخزين الرسائل المنتظرة", section: "chat-store", field: "chatStore", on: state.chatStore,
      onText: "تخزين الرسائل المنتظرة <b>يعمل</b>: رسالة من تطبيقه مغلق تنتظر مشفّرة في الخادم حتى 7 أيام، ثم تُحذف.",
      offText: "تخزين الرسائل المنتظرة <b>متوقف</b>: الخادم يمرّر الرسائل للمتصلين فقط، وما عداها ينتظر في جوال المرسل.",
      offButton: "إيقاف تخزين الرسائل", onButton: "تشغيل تخزين الرسائل", help: "الرسائل مشفّرة بين الجوالين ولا يقرؤها الخادم في الحالتين." })}
  </div>
  ${countriesCard(state.blockedCountries)}

  <h3 class="group">الترحيل والفيديو · متوقفان حتى تفعّلهما</h3>
  <div class="grid two">
    ${turnCard(state, extra.usage || {}, extra.env || {})}
    ${videoCard(state)}
  </div>

  <h3 class="group">التحديث الإلزامي · كل نظام مستقل</h3>
  <div class="grid two">
    ${platformCard({ icon: "📱", name: "الآيفون", section: "update", enabled: state.enabled, build: state.build, enforce: state.enforce, storeUrl: urls.ios,
      buildHelp: "رقم البناء هو الرقم بين القوسين: في «عن التطبيق»، أو في App Store Connect ← صفحة الإصدار ← Build.",
      example: "مثال: 1.2 (33) ← اكتب 33" })}
    ${platformCard({ icon: "🤖", name: "أندرويد", section: "update-android", enabled: state.androidEnabled, build: state.androidBuild, enforce: state.androidEnforce, storeUrl: urls.android,
      buildHelp: "رقم البناء هو Version code في Google Play Console، وهو الرقم بين القوسين في «عن التطبيق».",
      example: "مثال: 4 (1.2) ← اكتب 4" })}
  </div>

  <h3 class="group">الإشراف</h3>
  ${abuseSection(reports)}`, "لوحة تحكم موجة");
}

function updatePage(url) {
  return page(`<div class="tagline">يتوفر تحديث لتطبيق موجة</div>
  <p>حدّث التطبيق لتستمر المكالمات بالعمل.</p>
  <a class="btn" href="${escapeHtml(url)}">تحديث</a>`);
}

const MAX_NAME = 40;

function randomId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
async function sha256(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Cloudflare Access: يضع أمام الصفحة تسجيل دخول، ويرسل للخادم رمزًا موقّعًا (JWT) في ترويسة.
// نتحقق من التوقيع والجمهور (AUD) والمُصدر حتى لا يُقبل طلب لم يمر عبر Access. يعيد بريد المستخدم أو null.
let accessKeys = { at: 0, keys: [] };
async function verifyAccess(request, env) {
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  const [h, p, s] = (token || "").split(".");
  if (!h || !p || !s) return null;
  const bytes = (part) => Uint8Array.from(atob(part.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  let header, payload;
  try {
    header = JSON.parse(new TextDecoder().decode(bytes(h)));
    payload = JSON.parse(new TextDecoder().decode(bytes(p)));
  } catch { return null; }
  if (header.alg !== "RS256") return null;
  const audience = [].concat(payload.aud || []);
  if (!audience.includes(env.ACCESS_AUD)) return null;
  if (!(payload.exp > Date.now() / 1000)) return null;
  if (payload.iss !== `https://${env.ACCESS_TEAM_DOMAIN}`) return null;
  if (Date.now() - accessKeys.at > 3600000 || !accessKeys.keys.some((k) => k.kid === header.kid)) {
    const certsUrl = env.ACCESS_CERTS_URL || `https://${env.ACCESS_TEAM_DOMAIN}/cdn-cgi/access/certs`;
    try { accessKeys = { at: Date.now(), keys: (await (await fetch(certsUrl)).json()).keys || [] }; } catch { return null; }
  }
  const jwk = accessKeys.keys.find((k) => k.kid === header.kid);
  if (!jwk) return null;
  try {
    const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, bytes(s), new TextEncoder().encode(`${h}.${p}`));
    return valid ? (payload.email || "مستخدم Access") : null;
  } catch { return null; }
}

// الإعدادات العامة (التحديث الإلزامي وحالة الخدمة). تُحفظ دقائق قليلة في الذاكرة لتخفيف الطلبات؛
// الحفظ من صفحة التحكم يحدّثها فورًا في هذه النسخة من الخادم، وخلال ثوانٍ في بقية النسخ.
const SETTINGS_TTL = 10000;
let settingsCache = { at: 0, value: null };

// خوادم مساعدة الاتصال للتطبيقات (آيفون 1.3 وأندرويد بناء 5 فأحدث). تُرسل في /update حتى يتغير المسار
// من الخادم وحده بلا رفع للتطبيقات. الافتراضي STUN فقط (قرار المشروع: لا ترحيل).
// ICE_SERVERS (اختياري) مصفوفة JSON بصيغة WebRTC: [{"urls":["turn:…"],"username":"…","credential":"…"}]
const DEFAULT_ICE_SERVERS = [{ urls: ["stun:stun.cloudflare.com:3478", "stun:stun.l.google.com:19302"] }];
// /update عنوان عام بلا مصادقة، فلا يخرج منه إلا STUN: لا عناوين ترحيل ولا بيانات دخول، حتى لو وُضعت في ICE_SERVERS.
const STUN_URL = /^stun:[^\s]+$/;
function iceServers(env) {
  if (!env.ICE_SERVERS) return DEFAULT_ICE_SERVERS;
  try {
    const list = (JSON.parse(env.ICE_SERVERS) || []).map((s) => {
      const urls = (Array.isArray(s?.urls) ? s.urls : [s?.urls]).filter((u) => typeof u === "string" && STUN_URL.test(u));
      return urls.length ? { urls } : null;
    }).filter(Boolean);
    return list.length ? list : DEFAULT_ICE_SERVERS;
  } catch {
    return DEFAULT_ICE_SERVERS;
  }
}

// ---------- الترحيل (Cloudflare Realtime TURN) والفيديو ----------
// المسار المباشر هو الأصل. الترحيل احتياط عند تعذّره، وبياناته مؤقتة تُصدر لكل مكالمة من POST /turn
// بعد التحقق من هوية المستخدم ومن أن الغرفة غرفته. المفتاح الدائم سرّ في الخادم (TURN_KEY_ID و TURN_KEY_API_TOKEN).
// كل شيء هنا متوقف افتراضيًا، ويُفعَّل من صفحة التحكم بعد الاختبار وموافقة صاحب المشروع.
const GB = 1e9; // فوترة Cloudflare بالجيجابايت العشري
const TURN_TTL_DEFAULT = 7200;          // صلاحية بيانات الترحيل بالثواني (ساعتان). التطبيق يجددها قبل انتهائها في المكالمات الأطول
const TURN_STALE_MS = 6 * 3600000;      // إن لم يُعرف الاستهلاك منذ 6 ساعات يتوقف الإصدار (الأمان قبل الاتصال)
const TURN_ROOM_MS = 6 * 3600000;       // الغرفة تصلح لطلب بيانات الترحيل 6 ساعات من الدعوة
const TURN_PER_ROOM = 6;                // أقصى عدد إصدارات لمستخدم في غرفة واحدة (محاولتان + تجديدات)
const TURN_PER_HOUR = 20, TURN_PER_DAY = 80;                 // لكل مستخدم
const TURN_GLOBAL_HOUR = 300, TURN_GLOBAL_DAY = 3000;        // لكل الخدمة، ويمكن تغييرهما بمتغيرَي TURN_MAX_PER_HOUR و TURN_MAX_PER_DAY
const TURN_URL = /^turns?:turn\.cloudflare\.com:(3478\?transport=(udp|tcp)|5349\?transport=tcp|443\?transport=tcp)$/;
const VIDEO_HEIGHTS = [360, 480, 720, 1080];

const SETTING_DEFAULTS = { turnEnabled: false, turnAudio: true, turnVideo: false, turnLimitGB: 800, turnWarnGB: 500, turnCriticalGB: 700,
  videoEnabled: false, videoMaxHeight: 720, videoMaxFps: 24 };
const clampInt = (value, min, max, fallback) => { const n = Math.round(Number(value)); return Number.isFinite(n) && n >= min && n <= max ? n : fallback; };
function normalizeSettings(saved = {}) {
  const d = SETTING_DEFAULTS;
  const limit = clampInt(saved.turnLimitGB, 1, 100000, d.turnLimitGB);
  const critical = Math.min(limit, clampInt(saved.turnCriticalGB, 1, 100000, Math.min(limit, d.turnCriticalGB)));
  const warn = Math.min(critical, clampInt(saved.turnWarnGB, 1, 100000, Math.min(critical, d.turnWarnGB)));
  return { enabled: Boolean(saved.enabled), build: Number(saved.build) || 0,
    androidEnabled: Boolean(saved.androidEnabled), androidBuild: Number(saved.androidBuild) || 0, serviceOn: saved.serviceOn !== false,
    enforce: Boolean(saved.enforce), androidEnforce: Boolean(saved.androidEnforce), chatStore: saved.chatStore !== false,
    blockedCountries: parseCountries(saved.blockedCountries).codes,
    turnEnabled: saved.turnEnabled === true, turnAudio: saved.turnAudio !== false, turnVideo: saved.turnVideo === true,
    turnLimitGB: limit, turnWarnGB: warn, turnCriticalGB: critical,
    videoEnabled: saved.videoEnabled === true,
    videoMaxHeight: VIDEO_HEIGHTS.includes(Number(saved.videoMaxHeight)) ? Number(saved.videoMaxHeight) : d.videoMaxHeight,
    videoMaxFps: clampInt(saved.videoMaxFps, 10, 30, d.videoMaxFps) };
}
// ما يحتاجه التطبيق عن الفيديو. أعلام عامة لا سرّ فيها، تُرسل في /update وفي رد /turn.
const videoInfo = (s) => ({ enabled: s.videoEnabled, maxHeight: s.videoMaxHeight, maxFps: s.videoMaxFps, relay: s.turnEnabled && s.turnVideo });

const utcMonth = (time = Date.now()) => new Date(time).toISOString().slice(0, 7);
// مستوى الاستهلاك الشهري: ok ثم warn ثم critical ثم blocked. unknown إن لم يُقرأ الاستهلاك حديثًا.
function turnLevel(settings, usage, now = Date.now()) {
  if (!usage?.okAt || now - usage.okAt > TURN_STALE_MS) return "unknown";
  const used = (usage.month === utcMonth(now) ? usage.bytes : 0) / GB;
  if (used >= settings.turnLimitGB) return "blocked";
  if (used >= settings.turnCriticalGB) return "critical";
  return used >= settings.turnWarnGB ? "warn" : "ok";
}
const turnConfigured = (env) => Boolean(env.TURN_KEY_ID && env.TURN_KEY_API_TOKEN);
const usageConfigured = (env) => Boolean(env.CF_ACCOUNT_ID && env.CF_ANALYTICS_TOKEN);
const settingsStub = (env) => env.SETTINGS.get(env.SETTINGS.idFromName("global"));
const turnApi = (env) => `${env.TURN_API_URL || "https://rtc.live.cloudflare.com"}/v1/turn/keys/${env.TURN_KEY_ID}/credentials`;
const turnHeaders = (env) => ({ Authorization: `Bearer ${env.TURN_KEY_API_TOKEN}`, "Content-Type": "application/json" });

// يطلب من Cloudflare بيانات ترحيل مؤقتة. يعيد خادم ICE واحدًا (UDP و TCP و TLS) أو null عند أي عطل.
async function issueTurn(env) {
  const ttl = clampInt(env.TURN_TTL, 300, 172800, TURN_TTL_DEFAULT);
  try {
    const response = await fetch(`${turnApi(env)}/generate-ice-servers`, { method: "POST", headers: turnHeaders(env),
      body: JSON.stringify({ ttl }), signal: AbortSignal.timeout(5000) });
    if (!response.ok) return null;
    const entry = ((await response.json()).iceServers || []).find((s) => typeof s?.username === "string" && typeof s?.credential === "string");
    const urls = [].concat(entry?.urls || []).filter((u) => typeof u === "string" && TURN_URL.test(u));
    return urls.length ? { ttl, server: { urls, username: entry.username, credential: entry.credential } } : null;
  } catch { return null; }
}
// إلغاء بيانات صدرت لمكالمة انتهت، حتى لا تُستعمل بقية صلاحيتها. الفشل يُتجاهل: الصلاحية تنتهي وحدها.
async function revokeTurn(env, username) {
  if (!turnConfigured(env)) return;
  try {
    await fetch(`${turnApi(env)}/${encodeURIComponent(username)}/revoke`, { method: "POST", headers: turnHeaders(env), signal: AbortSignal.timeout(5000) });
  } catch {}
}

// استهلاك الترحيل لهذا الشهر على مستوى الحساب كله (كل المفاتيح) من واجهة التحليلات الرسمية، مجمّعًا بالساعة.
// يُستدعى من المهمة المجدولة كل 15 دقيقة ومن زر «تحديث الآن»، لا عند كل مكالمة.
async function fetchTurnUsage(env, now = Date.now()) {
  const month = utcMonth(now);
  const query = `query ($account: string!, $from: Date!, $to: Date!) { viewer { accounts(filter: { accountTag: $account }) {
    callsTurnUsageAdaptiveGroups(limit: 10000, filter: { date_geq: $from, date_leq: $to }) { dimensions { datetimeHour } sum { egressBytes ingressBytes } } } } }`;
  const response = await fetch(env.CF_GRAPHQL_URL || "https://api.cloudflare.com/client/v4/graphql", { method: "POST",
    headers: { Authorization: `Bearer ${env.CF_ANALYTICS_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables: { account: env.CF_ACCOUNT_ID, from: month + "-01", to: new Date(now).toISOString().slice(0, 10) } }),
    signal: AbortSignal.timeout(15000) });
  const data = await response.json();
  const groups = data?.data?.viewer?.accounts?.[0]?.callsTurnUsageAdaptiveGroups;
  if (!response.ok || !Array.isArray(groups)) throw new Error((data?.errors?.[0]?.message || "HTTP " + response.status).slice(0, 200));
  const daily = {};
  let bytes = 0, ingress = 0;
  for (const group of groups) {
    const day = String(group?.dimensions?.datetimeHour || "").slice(0, 10);
    const egress = Number(group?.sum?.egressBytes) || 0;
    if (!day.startsWith(month)) continue;
    daily[day] = (daily[day] || 0) + egress;
    bytes += egress;
    ingress += Number(group?.sum?.ingressBytes) || 0;
  }
  return { month, bytes, ingress, daily };
}

const LEVEL_TEXT = { warn: "تنبيه", critical: "تحذير", blocked: "إيقاف", unknown: "تعذّر القياس" };
// التنبيه يظهر دائمًا في صفحة التحكم. وإن ضُبط ALERT_WEBHOOK (سرّ) يُرسل له نص التنبيه مرة واحدة لكل مستوى في الشهر.
async function sendAlert(env, text) {
  if (!env.ALERT_WEBHOOK) return;
  try {
    await fetch(env.ALERT_WEBHOOK, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, content: text }), signal: AbortSignal.timeout(8000) });
  } catch {}
}

async function refreshTurnUsage(env) {
  if (!usageConfigured(env)) return { skipped: true };
  let patch;
  try { patch = { ...(await fetchTurnUsage(env)), okAt: Date.now(), error: "" }; }
  catch (e) { patch = { error: String(e?.message || e).slice(0, 200) }; }
  const result = await (await settingsStub(env).fetch("https://settings/turn-usage", { method: "POST", body: JSON.stringify(patch) })).json();
  for (const level of result.alerts || []) {
    const used = (result.usage.bytes / GB).toFixed(1);
    await sendAlert(env, level === "unknown"
      ? `موجة: ${LEVEL_TEXT.unknown} — تعذّرت قراءة استهلاك الترحيل أكثر من 6 ساعات، وأُوقف إصدار بيانات ترحيل جديدة حتى تعود القراءة. المكالمات المباشرة مستمرة.`
      : level === "blocked"
      ? `موجة: ${LEVEL_TEXT.blocked} — استهلاك الترحيل بلغ ${used} GB هذا الشهر، وأُوقف إصدار بيانات ترحيل جديدة. المكالمات المباشرة مستمرة.`
      : `موجة: ${LEVEL_TEXT[level]} — استهلاك الترحيل بلغ ${used} GB هذا الشهر.`);
  }
  return result;
}

// POST /turn: خوادم ICE لمكالمة واحدة. لا يُعطّل المكالمة أبدًا: عند أي منع أو عطل يعيد STUN فقط مع السبب.
async function turnResponse(request, env) {
  const json = (body, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
  let body;
  try {
    const raw = await request.text();
    if (raw.length > 2000) return json({ error: "too-large" }, 413);
    body = JSON.parse(raw);
  } catch { return json({ error: "bad-json" }, 400); }
  const { id, key, room } = body || {};
  if (typeof id !== "string" || !ID_RE.test(id) || typeof key !== "string" || key.length < 32 || key.length > 200
    || typeof room !== "string" || !ID_RE.test(room)) return json({ error: "bad-request" }, 400);
  const settings = await readSettings(env);
  if (!serviceOnFor(settings, request, env)) return paused();
  const wanted = settings.turnEnabled && settings.turnAudio && turnConfigured(env);
  // الهوية أولًا، حتى والترحيل متوقف: من لا يملك المفتاح لا يعرف شيئًا عن حالة الخدمة
  const auth = await (await env.USER.get(env.USER.idFromName(id)).fetch("https://user/turn-auth", { method: "POST",
    body: JSON.stringify({ key, room, issue: wanted }) })).json();
  if (!auth.ok && auth.status !== 429 && auth.status !== 409) return json({ error: auth.reason }, auth.status);
  const direct = (reason) => json({ turn: false, reason, iceServers: iceServers(env), video: videoInfo(settings) });
  if (!wanted) return direct("off");
  if (!auth.ok) return direct(auth.reason); // تجاوز حد الطلبات أو غرفة ليست له: مسار مباشر فقط
  const gate = await (await settingsStub(env).fetch("https://settings/turn-gate", { method: "POST",
    body: JSON.stringify({ hour: clampInt(env.TURN_MAX_PER_HOUR, 1, 1e6, TURN_GLOBAL_HOUR), day: clampInt(env.TURN_MAX_PER_DAY, 1, 1e7, TURN_GLOBAL_DAY) }) })).json();
  if (!gate.ok) return direct(gate.reason);
  const issued = await issueTurn(env);
  if (!issued) return direct("upstream");
  // اسم المستخدم المؤقت يُحفظ مع الغرفة حتى تنتهي المكالمة ليُلغى عندها. كلمة السر لا تُحفظ في أي مكان.
  await env.ROOM.get(env.ROOM.idFromName(room)).fetch("https://room/turn-issued", { method: "POST", body: JSON.stringify({ username: issued.server.username }) }).catch(() => {});
  return json({ turn: true, ttl: issued.ttl, iceServers: [...iceServers(env), issued.server], video: videoInfo(settings) });
}
async function readSettings(env) {
  if (settingsCache.value && Date.now() - settingsCache.at < SETTINGS_TTL) return settingsCache.value;
  const value = await (await env.SETTINGS.get(env.SETTINGS.idFromName("global")).fetch("https://settings/get")).json();
  settingsCache = { at: Date.now(), value };
  return value;
}
async function writeSettings(env, value) {
  await env.SETTINGS.get(env.SETTINGS.idFromName("global")).fetch("https://settings/set", { method: "POST", body: JSON.stringify(value) });
  settingsCache = { at: Date.now(), value };
}
const paused = () => new Response("Service paused", { status: 503 });

// منع دول: من شبكته في دولة ممنوعة يُعامل كأن الخدمة متوقفة (شاشة التوقف موجودة في كل النسخ منذ 1.0).
// الدولة من Cloudflare حسب شبكة الطلب، ولا تُخزَّن. القائمة تُعدَّل من صفحة التحكم.
function parseCountries(value) {
  const tokens = (Array.isArray(value) ? value : String(value || "").split(/[\s,،;]+/)).map((t) => String(t).trim().toUpperCase()).filter(Boolean);
  const codes = [...new Set(tokens.filter((t) => /^[A-Z]{2}$/.test(t) && t !== "ZZ" && t !== "XX"))].sort().slice(0, 250);
  return { codes, invalid: tokens.filter((t) => !codes.includes(t)) };
}
const serviceOnFor = (settings, request, env) =>
  settings.serviceOn && !(settings.blockedCountries || []).includes(countryOf(request, env));

// ---------- إحصاءات الاستخدام المجمّعة ----------
// أعداد يومية حسب الدولة لكل المستخدمين. لا نقرأ عنوان IP: نأخذ رمز الدولة الذي توفّره Cloudflare للطلب.
// رمز الدولة يبقى مع الاتصال المفتوح أو غرفة المكالمة فقط، ولا يُخزَّن مع المعرّف.
const STAT_METRICS = ["active", "new", "attempts", "accepted", "stored"];
const CONN_OUTCOMES = ["direct", "relay", "failed", "aborted"];

function countryOf(request, env) {
  const test = env.STATS_TEST_HEADER ? request.headers.get(env.STATS_TEST_HEADER) : null; // للاختبارات المحلية فقط
  const code = test || request.cf?.country || "";
  return /^[A-Z]{2}$/.test(code) && code !== "XX" ? code : "ZZ"; // ZZ = غير محدد
}

// اليوم بتوقيت الرياض (UTC+3)
const riyadhDay = (time = Date.now()) => new Date(time + 3 * 3600000).toISOString().slice(0, 10);

function withCountry(request, country) {
  const forwarded = new Request(request);
  forwarded.headers.set("X-Mawja-Country", country);
  return forwarded;
}

// عطل الإحصاءات لا يعطّل أي مكالمة: لا ننتظر النتيجة ونتجاهل الخطأ
function bumpStat(env, ctx, event) {
  try {
    ctx.waitUntil(env.STATS.get(env.STATS.idFromName("global"))
      .fetch("https://stats/event", { method: "POST", body: JSON.stringify(event) }).catch(() => {}));
  } catch {}
}

const statsStub = (env) => env.STATS.get(env.STATS.idFromName("global"));

// زر واضح في صفحة التحكم يفتح لوحة الإحصاءات
const STATS_BUTTON = `<a class="stats-link" href="/forceupdate?view=stats">📊 لوحة الإحصاءات</a>`;

const METRIC_LABEL = { active: "نشاط الأجهزة", new: "أجهزة جديدة", attempts: "محاولات الاتصال", accepted: "مكالمات مقبولة", stored: "رسائل مخزَّنة" };
const RANGES = [["1", "اليوم"], ["7", "7 أيام"], ["30", "30 يومًا"], ["90", "90 يومًا"], ["all", "الكل"]];
const CHART_COLORS = ["#4FF0B0", "#5B8DEF", "#F2B84B", "#E5687A", "#A78BFA", "#38BDF8", "#F472B6", "#94A3B8"];

function countryName(code, locale = "ar") {
  if (code === "OTHER") return locale === "ar" ? "دول أخرى" : "Other countries";
  if (code === "ZZ") return locale === "ar" ? "غير محدد" : "Unknown";
  try { return new Intl.DisplayNames([locale], { type: "region" }).of(code) || code; } catch { return code; }
}

const fmt = (n) => Number(n).toLocaleString("en-US");
const pct = (part, whole) => (whole > 0 ? Math.round((part / whole) * 100) + "%" : "—");

// مخطط دائري (SVG) لتوزيع مؤشر على الدول
function donutChart(items, total) {
  if (!total) return `<div class="empty">لا توجد بيانات لهذه المدة.</div>`;
  const R = 80, C = 100, W = 34;
  let angle = -Math.PI / 2;
  const arcs = items.filter((i) => i.value > 0).map((item, index) => {
    const share = item.value / total;
    const color = CHART_COLORS[index % CHART_COLORS.length];
    if (share >= 0.9999) return `<circle cx="${C}" cy="${C}" r="${R}" fill="none" stroke="${color}" stroke-width="${W}"/>`;
    const start = angle, end = angle + share * 2 * Math.PI;
    angle = end;
    const point = (a) => `${(C + R * Math.cos(a)).toFixed(2)} ${(C + R * Math.sin(a)).toFixed(2)}`;
    return `<path d="M ${point(start)} A ${R} ${R} 0 ${share > 0.5 ? 1 : 0} 1 ${point(end)}" fill="none" stroke="${color}" stroke-width="${W}"/>`;
  }).join("");
  const legend = items.filter((i) => i.value > 0).map((item, index) =>
    `<li><span class="dot" style="background:${CHART_COLORS[index % CHART_COLORS.length]}"></span><span class="name">${escapeHtml(item.label)}</span><b>${fmt(item.value)}</b><em>${pct(item.value, total)}</em></li>`).join("");
  return `<div class="donut"><svg viewBox="0 0 200 200" role="img" aria-label="التوزيع حسب الدولة">${arcs}<text x="100" y="96" text-anchor="middle" class="donut-total">${fmt(total)}</text><text x="100" y="116" text-anchor="middle" class="donut-label">الإجمالي</text></svg><ul class="legend">${legend}</ul></div>`;
}

// أعمدة يومية: المحاولات والمقبولة
function dailyBars(days) {
  const max = Math.max(1, ...days.map((d) => d.attempts));
  if (!days.some((d) => d.attempts || d.accepted || d.active)) return `<div class="empty">لا توجد بيانات لهذه المدة.</div>`;
  const W = 720, H = 180, slot = W / days.length, bar = Math.max(1.5, Math.min(18, slot * 0.36));
  const bars = days.map((d, i) => {
    const x = i * slot + slot / 2;
    const h1 = (d.attempts / max) * (H - 10), h2 = (d.accepted / max) * (H - 10);
    return `<rect x="${(x - bar).toFixed(1)}" y="${(H - h1).toFixed(1)}" width="${bar.toFixed(1)}" height="${h1.toFixed(1)}" fill="#5B8DEF" rx="2"><title>${d.day} · محاولات ${d.attempts}</title></rect>` +
           `<rect x="${x.toFixed(1)}" y="${(H - h2).toFixed(1)}" width="${bar.toFixed(1)}" height="${h2.toFixed(1)}" fill="#4FF0B0" rx="2"><title>${d.day} · مقبولة ${d.accepted}</title></rect>`;
  }).join("");
  return `<svg class="bars" viewBox="0 0 ${W} ${H + 4}" preserveAspectRatio="none" role="img" aria-label="المكالمات يوميًا">${bars}<line x1="0" y1="${H}" x2="${W}" y2="${H}" stroke="#ffffff33"/></svg>
  <div class="bars-axis"><span>${days[0].day}</span><span class="keys" dir="rtl"><i class="k1"></i>محاولات <i class="k2"></i>مقبولة</span><span>${days[days.length - 1].day}</span></div>`;
}

const gb = (bytes) => (Number(bytes || 0) / GB).toLocaleString("en-US", { maximumFractionDigits: bytes >= 10 * GB ? 0 : 2 });
const FREE_GB_DEFAULT = 1000, PRICE_GB_DEFAULT = 0.05; // من وثائق Cloudflare Realtime TURN؛ يُتحقق منهما قبل التفعيل، ويمكن تعديلهما بمتغيرَي TURN_FREE_GB و TURN_PRICE_PER_GB
const turnPricing = (env) => ({ free: Number(env.TURN_FREE_GB) || FREE_GB_DEFAULT, price: Number(env.TURN_PRICE_PER_GB) || PRICE_GB_DEFAULT });
const turnState = (env) => settingsStub(env).fetch("https://settings/turn-state").then((r) => r.json()).catch(() => ({}));

// قسم «تحليلات الاتصال»: نتيجة المكالمات بعد قبولها، والمسار الفعلي من getStats في التطبيق، واستهلاك الترحيل
function connectionSection(report, settings, usage, env, selected) {
  const c = report.conn?.total || { direct: 0, relay: 0, failed: 0, aborted: 0, dropped: 0, ms: 0 };
  const established = c.direct + c.relay, tracked = established + c.failed + c.aborted, decided = established + c.failed;
  const kpi = (label, value, note = "") => `<div class="kpi"><span>${label}</span><b>${value}</b>${note ? `<em>${note}</em>` : ""}</div>`;
  const row = (name, r) => { const ok = r.direct + r.relay; return `<tr><th>${escapeHtml(name)}</th><td>${ok + r.failed + r.aborted}</td><td>${ok}</td><td>${r.direct}</td><td>${r.relay}</td><td>${r.failed}</td><td>${r.dropped}</td><td>${pct(ok, ok + r.failed)}</td><td>${pct(r.relay, ok)}</td><td>${ok ? (r.ms / ok / 1000).toFixed(1) + " ث" : "—"}</td></tr>`; };
  const head = (first) => `<tr><th>${first}</th><th>مقبولة</th><th>نجحت</th><th>مباشرة</th><th>ترحيل</th><th>فشلت</th><th>انقطعت</th><th>النجاح</th><th>الترحيل</th><th>زمن التأسيس</th></tr>`;
  const table = (id, first, map, label) => { const keys = Object.keys(map).sort((a, b) => (map[b].direct + map[b].relay + map[b].failed) - (map[a].direct + map[a].relay + map[a].failed));
    return `<div class="scroll"><table id="${id}">${head(first)}${keys.length ? keys.map((k) => row(label(k), map[k])).join("") : `<tr><td colspan="10" class="empty">لا توجد بيانات بعد.</td></tr>`}</table></div>`; };
  const PLATFORM = { ios: "آيفون", android: "أندرويد", web: "متصفح" }, NET = { wifi: "Wi‑Fi", cell: "بيانات الجوال", other: "أخرى" };
  const { free, price } = turnPricing(env);
  const month = utcMonth();
  const used = usage.month === month ? usage.bytes || 0 : 0;
  const today = new Date().toISOString().slice(0, 10);
  const level = turnLevel(settings, usage);
  const days = Object.entries(usage.month === month ? usage.daily || {} : {}).sort().reverse();
  const measured = usage.okAt ? `آخر قراءة ${new Date(usage.okAt + 3 * 3600000).toISOString().slice(0, 16).replace("T", " ")} بتوقيت الرياض` : "لم يُقرأ الاستهلاك بعد";
  return `<h2 class="section" id="connection">تحليلات الاتصال · Connection Analytics</h2>
  <section class="kpis" id="conn-kpis">
    ${kpi("محاولات الاتصال", fmt(report.days.reduce((t, d) => t + d.attempts, 0)), "كل النسخ")}
    ${kpi("مكالمات مقبولة", fmt(report.days.reduce((t, d) => t + d.accepted, 0)), `منها ${fmt(tracked)} من النسخ الجديدة`)}
    ${kpi("تأسس فيها الاتصال", fmt(established), "نسبة النجاح بعد القبول " + pct(established, decided))}
    ${kpi("مباشرة P2P", fmt(c.direct), pct(c.direct, established))}
    ${kpi("عبر الترحيل TURN", fmt(c.relay), "نسبة استخدام الترحيل " + pct(c.relay, established))}
    ${kpi("فشل تأسيسها", fmt(c.failed), c.aborted ? `و${fmt(c.aborted)} أُنهيت قبل الاتصال` : "")}
    ${kpi("انقطعت بعد نجاحها", fmt(c.dropped), pct(c.dropped, established))}
    ${kpi("متوسط زمن التأسيس", established ? (c.ms / established / 1000).toFixed(1) + " ث" : "—", "من القبول إلى الاتصال")}
  </section>
  <section class="kpis" id="turn-kpis">
    ${kpi("استهلاك الترحيل اليوم", gb(usage.month === month ? usage.daily?.[today] : 0) + " GB", "بتوقيت UTC")}
    ${kpi("استهلاك الترحيل هذا الشهر", gb(used) + " GB", measured)}
    ${kpi("المتبقي من الحصة المجانية", gb(Math.max(0, free * GB - used)) + " GB", `من ${fmt(free)} GB · حد الإيقاف ${fmt(settings.turnLimitGB)} GB`)}
    ${kpi("التكلفة الشهرية التقديرية", "$" + (Math.max(0, used / GB - free) * price).toFixed(2), `${price} لكل GB بعد الحصة`)}
    ${kpi("حالة الترحيل", !settings.turnEnabled ? "متوقف" : level === "ok" ? "يعمل" : LEVEL_TEXT[level], usage.error ? "خطأ القراءة: " + escapeHtml(usage.error) : "")}
  </section>
  <section class="grid">
    <div class="card"><div class="card-head"><h2>حسب النظام · ${escapeHtml(selected)}</h2></div>${table("conn-platform", "النظام", report.conn?.platform || {}, (k) => PLATFORM[k] || k)}</div>
    <div class="card"><div class="card-head"><h2>حسب نوع الشبكة · ${escapeHtml(selected)}</h2></div>${table("conn-net", "الشبكة", report.conn?.net || {}, (k) => NET[k] || k)}</div>
  </section>
  <section class="card"><div class="card-head"><h2>نتائج الاتصال حسب الدولة</h2><a class="ghost" href="/forceupdate?export=conn">⬇ تصدير CSV</a></div>
    ${table("conn-country", "الدولة", report.conn?.country || {}, (k) => countryName(k, "ar"))}</section>
  ${days.length ? `<section class="card"><div class="card-head"><h2>استهلاك الترحيل اليومي · ${month}</h2></div>
    <div class="scroll"><table id="turn-daily"><tr><th>اليوم (UTC)</th><th>الخارج من Cloudflare (GB)</th></tr>${days.map(([d, b]) => `<tr><th>${d}</th><td>${gb(b)}</td></tr>`).join("")}</table></div></section>` : ""}
  <p class="note">نتائج الاتصال من النسخ التي ترسل تقرير المسار فقط (آيفون 1.4 وأندرويد 1.3 فأحدث)، وتُنسب إلى دولة المتصل ونظامه وشبكته. المسار يُقرأ من الزوج المختار فعلًا في WebRTC (getStats)، فتوفّر الترحيل لا يعني استخدامه. كل مكالمة تُحسب مرة واحدة مهما أُعيدت المحاولة. «فشلت» تشمل من لم يجد مسارًا ومن انقطع قبل الاتصال. الاستهلاك من تحليلات Cloudflare لكل مفاتيح الترحيل في الحساب، ويتأخر دقائق، والتكلفة تقدير لا فاتورة. لا تُحفظ معرّفات ولا عناوين IP ولا بيانات ترحيل.</p>`;
}

async function statsPage(env, url) {
  const range = RANGES.some(([v]) => v === url.searchParams.get("range")) ? url.searchParams.get("range") : "7";
  const metric = STAT_METRICS.includes(url.searchParams.get("metric")) ? url.searchParams.get("metric") : "attempts";
  const country = /^[A-Z]{2,5}$/.test(url.searchParams.get("country") || "") ? url.searchParams.get("country") : "";
  const q = (url.searchParams.get("q") || "").trim().slice(0, 40);
  const sort = STAT_METRICS.includes(url.searchParams.get("sort")) ? url.searchParams.get("sort") : "active";
  let report;
  try {
    report = await (await statsStub(env).fetch(`https://stats/report?range=${range}&country=${country}`)).json();
  } catch {
    return dashboardShell(`<div class="card"><div class="empty">تعذّر قراءة الإحصاءات الآن.</div></div>`);
  }
  const link = (changes) => {
    const params = { view: "stats", range, metric, country, q, sort, ...changes };
    return "/forceupdate?" + Object.entries(params).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");
  };
  const [settings, usage] = await Promise.all([readSettings(env), turnState(env)]);
  const total = report.days.reduce((t, d) => { for (const m of STAT_METRICS) t[m] += d[m]; return t; }, { active: 0, new: 0, attempts: 0, accepted: 0, stored: 0 });
  const peak = report.days.reduce((best, d) => (d.active > best.active ? d : best), report.days[0]);
  const average = report.days.length ? Math.round((total.active / report.days.length) * 10) / 10 : 0;
  const kpi = (label, value, note = "") => `<div class="kpi"><span>${label}</span><b>${value}</b>${note ? `<em>${note}</em>` : ""}</div>`;

  // جدول الدول: بحث وفرز
  const needle = q.toLowerCase();
  const rows = report.countries
    .map((r) => ({ ...r, nameAr: countryName(r.country, "ar"), nameEn: countryName(r.country, "en") }))
    .filter((r) => !needle || r.country.toLowerCase().includes(needle) || r.nameAr.includes(q) || r.nameEn.toLowerCase().includes(needle))
    .sort((x, y) => y[sort] - x[sort]);
  const th = (m, label) => `<th><a href="${link({ sort: m })}" class="${sort === m ? "on" : ""}">${label}</a></th>`;
  const table = rows.length
    ? rows.map((r) => `<tr data-country="${r.country}"><th><a href="${link({ country: r.country === country ? "" : r.country })}" class="${r.country === country ? "on" : ""}">${escapeHtml(r.nameAr)}</a> <small>${r.country === "OTHER" ? "" : r.country}</small></th><td data-m="active">${r.active}</td><td data-m="new">${r.new}</td><td data-m="attempts">${r.attempts}</td><td data-m="accepted">${r.accepted}</td><td>${pct(r.accepted, r.attempts)}</td><td data-m="stored">${r.stored}</td></tr>`).join("")
    : `<tr><td colspan="7" class="empty">لا توجد دولة مطابقة.</td></tr>`;

  const selected = country ? countryName(country, "ar") : "كل الدول";
  const donutItems = report.countries.map((r) => ({ label: countryName(r.country, "ar"), value: r[metric] })).sort((x, y) => y.value - x.value);
  const donutTotal = donutItems.reduce((t, i) => t + i.value, 0);
  const hidden = (name, value) => (value ? `<input type="hidden" name="${name}" value="${escapeHtml(value)}">` : "");

  return dashboardShell(`
  <header class="head">
    <div><h1>إحصاءات موجة</h1><p>${report.from === report.to ? report.from : `${report.from} ← ${report.to}`} · بتوقيت الرياض</p></div>
    <div class="actions"><a class="ghost" href="/forceupdate">→ صفحة التحكم</a><a class="ghost" href="/forceupdate?export=csv">⬇ تصدير CSV</a></div>
  </header>
  <nav class="chips">${RANGES.map(([v, label]) => `<a href="${link({ range: v })}" class="${v === range ? "on" : ""}">${label}</a>`).join("")}</nav>
  ${country ? `<p class="filter">الأرقام اليومية والبطاقات لـ <b>${escapeHtml(selected)}</b> فقط. <a href="${link({ country: "" })}">إلغاء الفلتر</a></p>` : ""}
  ${country && !report.filterAvailable ? `<p class="filter">لا توجد بيانات لهذه الدولة في المدة المختارة.</p>` : ""}
  <section class="kpis">
    ${kpi("محاولات الاتصال", fmt(total.attempts))}
    ${kpi("مكالمات مقبولة", fmt(total.accepted), "نسبة القبول " + pct(total.accepted, total.attempts))}
    ${kpi("أجهزة جديدة", fmt(total.new))}
    ${kpi("متوسط الأجهزة النشطة يوميًا", fmt(average), peak && peak.active ? `الأعلى ${fmt(peak.active)} يوم ${peak.day}` : "")}
    ${kpi("رسائل انتظرت في الخادم", fmt(total.stored), "الحد المجاني نحو 40 ألف رسالة مخزَّنة يوميًا")}
  </section>
  <section class="grid">
    <div class="card">
      <div class="card-head"><h2>التوزيع حسب الدولة</h2>
        <nav class="tabs">${STAT_METRICS.map((m) => `<a href="${link({ metric: m })}" class="${m === metric ? "on" : ""}">${METRIC_LABEL[m]}</a>`).join("")}</nav></div>
      ${donutChart(donutItems, donutTotal)}
    </div>
    <div class="card">
      <div class="card-head"><h2>المكالمات يوميًا · ${escapeHtml(selected)}</h2></div>
      ${dailyBars(report.days)}
    </div>
  </section>
  <section class="card">
    <div class="card-head"><h2>الدول</h2>
      <form method="get" action="/forceupdate" class="search">${hidden("view", "stats")}${hidden("range", range)}${hidden("metric", metric)}${hidden("sort", sort)}
        <input type="search" name="q" value="${escapeHtml(q)}" placeholder="ابحث عن دولة (السعودية، SA، Kuwait)" aria-label="بحث عن دولة">
        <button type="submit">بحث</button>${q ? `<a href="${link({ q: "" })}">مسح</a>` : ""}
      </form></div>
    <div class="scroll"><table id="by-country"><tr><th>الدولة</th>${th("active", "نشاط الأجهزة")}${th("new", "جديدة")}${th("attempts", "محاولات")}${th("accepted", "مقبولة")}<th>القبول</th>${th("stored", "رسائل مخزَّنة")}</tr>${table}</table></div>
    <p class="note">اضغط على اسم دولة لفلترة البطاقات والمخطط اليومي بها، وعلى عنوان العمود للترتيب. «نشاط الأجهزة» لمدة أطول من يوم هو مجموع الأجهزة النشطة في كل يوم، فالجهاز الذي استُخدم ثلاثة أيام يُعدّ ثلاث مرات.</p>
  </section>
  <section class="card">
    <div class="card-head"><h2>الأيام · ${escapeHtml(selected)}</h2></div>
    <div class="scroll"><table id="by-day"><tr><th>اليوم</th><th>أجهزة نشطة</th><th>جديدة</th><th>محاولات</th><th>مقبولة</th><th>القبول</th></tr>
      ${[...report.days].reverse().map((d) => `<tr data-day="${d.day}"><th>${d.day}</th><td>${d.active}</td><td>${d.new}</td><td>${d.attempts}</td><td>${d.accepted}</td><td>${pct(d.accepted, d.attempts)}</td></tr>`).join("")}
    </table></div>
  </section>
  ${connectionSection(report, settings, usage, env, selected)}
  <p class="note">الدولة من رمز توفّره Cloudflare مع الاتصال، وهي تقريبية (VPN والتجوال يغيّرانها). المحاولة والقبول يُنسبان إلى دولة المتصل، والمكالمة المقبولة لا تعني بالضرورة نجاح الصوت. لا تُحفظ معرّفات ولا عناوين IP.</p>`);
}

// صفحة التحكم بنفس مظهر لوحة الإحصاءات، مع أنماط النماذج
const adminShell = (body, title) => dashboardShell(body, title, ADMIN_CSS);
const ADMIN_CSS = `
  .field select { display: block; width: 100%; margin-top: 6px; padding: 10px 12px; border-radius: 12px; border: 1px solid #2b3a35; background: #06100d; color: #e8f3ee; font: inherit; font-size: 1.05rem; }
  .card form + form { margin-top: 12px; }
  main { max-width: 64rem; }
  .brand { display: flex; align-items: center; gap: 14px; } .brand .logo { width: 52px; height: 52px; flex: none; }
  .group { margin: 26px 0 10px; font-size: .85rem; font-weight: 600; color: #9db0a9; }
  .grid.two { grid-template-columns: 1fr 1fr; }
  .card h2 { display: flex; align-items: center; gap: 8px; } .icon { font-size: 1.1rem; color: #4FF0B0; }
  .card-head { justify-content: flex-start; } .card-head h2 { margin-inline-end: auto; }
  .pill { padding: 3px 10px; border-radius: 999px; font-size: .78rem; font-weight: 700; border: 1px solid transparent; white-space: nowrap; }
  .pill.ok { background: #0f3b2c; color: #4FF0B0; border-color: #1d6b51; } .pill.off { background: #141f1c; color: #9db0a9; border-color: #2b3a35; }
  .pill.warn { background: #3a2c0c; color: #F2B84B; border-color: #6b5218; } .pill.bad { background: #3a1616; color: #ffb4ab; border-color: #6b2a2a; }
  .big { display: flex; align-items: baseline; justify-content: space-between; padding: 6px 0 2px; }
  .big span { color: #9db0a9; font-size: .88rem; } .big b { font-size: 2.4rem; line-height: 1.1; font-variant-numeric: tabular-nums; }
  .state { margin: 8px 0 12px; padding: 10px 12px; border-radius: 12px; background: #0a1512; border: 1px solid #1f2e29; color: #cfe3da; font-size: .92rem; }
  .state.on { background: #2a1f0a; border-color: #5a4515; color: #f6dca6; }
  .toggle .state.on { background: #3a1616; border-color: #6b2a2a; color: #ffd6d1; }
  .form { border-top: 1px solid #1f2e29; padding-top: 12px; }
  .field { display: block; color: #9db0a9; font-size: .88rem; margin: 4px 0; }
  .field input { display: block; width: 100%; margin-top: 6px; padding: 10px 12px; border-radius: 12px; border: 1px solid #2b3a35; background: #06100d; color: #e8f3ee; font: inherit; font-size: 1.05rem; direction: ltr; text-align: right; }
  .field input:focus { outline: 2px solid #4FF0B0; outline-offset: 1px; }
  .help { color: #9db0a9; font-size: .82rem; margin: 6px 0 10px; } .example { display: inline-block; color: #4FF0B0; }
  .warn-text { color: #f6dca6; }
  .check { display: flex; align-items: center; gap: 10px; margin: 10px 0; font-weight: 600; cursor: pointer; }
  .check input { width: 1.25rem; height: 1.25rem; accent-color: #4FF0B0; }
  .advanced { margin: 10px 0 4px; padding: 8px 12px; border: 1px dashed #2b3a35; border-radius: 12px; }
  .advanced summary { cursor: pointer; color: #9db0a9; font-size: .88rem; }
  .btn { display: block; width: 100%; margin-top: 12px; padding: 11px; border: 0; border-radius: 12px; background: #4FF0B0; color: #04241A; font: inherit; font-weight: 700; cursor: pointer; }
  .btn:hover { filter: brightness(1.08); }
  .btn.danger { background: #b3261e; color: #fff; } .btn.small { width: auto; padding: 7px 14px; font-size: .88rem; display: inline-block; }
  .btn.ghost-btn { background: #0d1a16; color: #4FF0B0; border: 1px solid #1d6b51; width: auto; padding: 10px 18px; }
  .banner { margin: 16px 0 0; padding: 12px 16px; border-radius: 12px; font-weight: 600; }
  .banner.ok { background: #0f3b2c; color: #4FF0B0; border: 1px solid #1d6b51; } .banner.err { background: #3a1616; color: #ffb4ab; border: 1px solid #6b2a2a; }
  .reports { display: grid; gap: 10px; }
  .report { background: #0a1512; border: 1px solid #1f2e29; border-radius: 12px; padding: 12px; }
  .report-head { display: flex; gap: 12px; flex-wrap: wrap; align-items: baseline; color: #9db0a9; font-size: .88rem; } .report-head b { color: #ffb4ab; font-size: 1rem; }
  .report blockquote { margin: 8px 0; padding: 8px 12px; border-inline-start: 3px solid #6b2a2a; background: #06100d; border-radius: 8px; white-space: pre-wrap; }
  .report dl { display: grid; grid-template-columns: auto 1fr; gap: 2px 10px; margin: 8px 0; font-size: .8rem; color: #9db0a9; word-break: break-all; } .report dd { margin: 0; color: #cfe3da; font-family: ui-monospace, monospace; text-align: right; }
  .inline { display: flex; gap: 10px; align-items: flex-end; flex-wrap: wrap; margin-top: 16px; border-top: 1px solid #1f2e29; padding-top: 12px; } .inline .field { flex: 1; min-width: 14rem; margin: 0; }
  #countries { margin-top: 14px; }
  .chips { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 4px; }
  .chip { padding: 5px 12px; border-radius: 999px; background: #3a1616; border: 1px solid #6b2a2a; color: #ffd6d1; font-size: .88rem; }
  .chip b { color: #ffb4ab; font-weight: 700; margin-inline-start: 4px; }
  .stats-link { padding: 9px 16px; border-radius: 999px; background: #0d1a16; border: 1px solid #1d6b51; color: #4FF0B0; font-weight: 600; white-space: nowrap; }
  @media (max-width: 820px) { .grid.two { grid-template-columns: 1fr; } }
`;
function dashboardShell(body, title = "إحصاءات موجة", extraCss = "") {
  return `<!doctype html>
<html lang="ar" dir="rtl">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark">
<title>${title}</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; background: #06100d; color: #e8f3ee; font: 15px/1.6 -apple-system, system-ui, "Segoe UI", sans-serif; }
  main { max-width: 72rem; margin: 0 auto; padding: 22px 16px 40px; }
  a { color: #4FF0B0; text-decoration: none; }
  h1 { margin: 0; font-size: 1.7rem; } h2 { margin: 0; font-size: 1.05rem; } h2.section { margin: 30px 0 4px; font-size: 1.25rem; }
  .head { display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; flex-wrap: wrap; }
  .head p { margin: 2px 0 0; color: #9db0a9; }
  .actions { display: flex; gap: 8px; flex-wrap: wrap; }
  .ghost, .chips a, .tabs a, .search button, .search a { padding: 7px 14px; border-radius: 999px; border: 1px solid #2b3a35; background: #0d1a16; color: #cfe3da; font: inherit; font-size: .9rem; cursor: pointer; white-space: nowrap; }
  .chips { display: flex; gap: 8px; margin: 18px 0 6px; flex-wrap: wrap; }
  .chips a.on, .tabs a.on { background: #4FF0B0; color: #04241A; border-color: #4FF0B0; font-weight: 700; }
  .filter { margin: 8px 0 0; color: #F2B84B; }
  .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin: 14px 0; }
  .kpi, .card { background: #0d1a16; border: 1px solid #1f2e29; border-radius: 16px; }
  .kpi { padding: 14px 16px; display: flex; flex-direction: column; }
  .kpi span { color: #9db0a9; font-size: .88rem; } .kpi b { font-size: 2rem; line-height: 1.25; font-variant-numeric: tabular-nums; } .kpi em { font-style: normal; color: #4FF0B0; font-size: .82rem; }
  .grid { display: grid; grid-template-columns: 1fr 1.25fr; gap: 12px; }
  .card { padding: 16px; margin-bottom: 12px; min-width: 0; }
  .card-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 12px; }
  .tabs { display: flex; gap: 6px; flex-wrap: wrap; } .tabs a { padding: 4px 10px; font-size: .8rem; }
  .donut { display: flex; align-items: center; gap: 18px; flex-wrap: wrap; justify-content: center; }
  .donut svg { width: 190px; height: 190px; flex: none; }
  .donut-total { fill: #fff; font-size: 26px; font-weight: 700; } .donut-label { fill: #9db0a9; font-size: 12px; }
  .legend { list-style: none; margin: 0; padding: 0; flex: 1; min-width: 190px; }
  .legend li { display: flex; align-items: center; gap: 8px; padding: 4px 0; border-bottom: 1px solid #1f2e29; }
  .legend .dot { width: 10px; height: 10px; border-radius: 50%; flex: none; } .legend .name { flex: 1; } .legend b { font-variant-numeric: tabular-nums; } .legend em { font-style: normal; color: #9db0a9; width: 3.2em; text-align: left; }
  .bars { width: 100%; height: 190px; display: block; }
  .bars-axis { display: flex; justify-content: space-between; color: #9db0a9; font-size: .8rem; margin-top: 6px; direction: ltr; }
  .keys i { display: inline-block; width: 10px; height: 10px; border-radius: 2px; margin: 0 4px 0 10px; } .k1 { background: #5B8DEF; } .k2 { background: #4FF0B0; }
  .search { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
  .search input { padding: 7px 14px; border-radius: 999px; border: 1px solid #2b3a35; background: #06100d; color: #e8f3ee; font: inherit; font-size: .9rem; min-width: 15rem; }
  .scroll { overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
  th, td { padding: 9px 8px; border-bottom: 1px solid #1f2e29; text-align: center; white-space: nowrap; }
  tr > th:first-child { text-align: right; font-weight: 600; } tr:first-child th { color: #9db0a9; font-weight: 500; font-size: .85rem; }
  th a.on { text-decoration: underline; font-weight: 700; } small { color: #9db0a9; font-weight: 400; }
  .empty { color: #9db0a9; text-align: center; padding: 28px 0; }
  .note { color: #9db0a9; font-size: .85rem; margin: 10px 0 0; }
  @media (max-width: 820px) { .kpis { grid-template-columns: repeat(2, 1fr); } .grid { grid-template-columns: 1fr; } .kpi b { font-size: 1.6rem; } .search input { min-width: 0; flex: 1; } }
${extraCss}</style>
<main>${body}</main>
</html>`;
}

// ---------- إشعارات VoIP عبر Apple (APNs) ----------
// الخادم يرسل إشعارًا يوقظ تطبيق المدعو ليعرض المكالمة بشاشة النظام. الصوت نفسه يبقى مباشرًا بين الجهازين.
let apnsAuth = { at: 0, token: "" };
async function apnsToken(env) {
  if (apnsAuth.token && Date.now() - apnsAuth.at < 40 * 60000) return apnsAuth.token; // Apple تقبل الرمز ساعة
  const body = env.APNS_KEY.replace(/-----(BEGIN|END) PRIVATE KEY-----|\s/g, "");
  const der = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const b64 = (data) => btoa(typeof data === "string" ? data : String.fromCharCode(...new Uint8Array(data))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const unsigned = `${b64(JSON.stringify({ alg: "ES256", kid: env.APNS_KEY_ID }))}.${b64(JSON.stringify({ iss: env.APNS_TEAM_ID, iat: Math.floor(Date.now() / 1000) }))}`;
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(unsigned));
  apnsAuth = { at: Date.now(), token: `${unsigned}.${b64(signature)}` };
  return apnsAuth.token;
}

/// يعيد "sent" أو "gone" (الرمز لم يعد صالحًا) أو "failed"
async function sendVoipPush(env, push, payload) {
  if (!env.APNS_KEY || !env.APNS_KEY_ID || !env.APNS_TEAM_ID) return "failed";
  const host = env.APNS_URL || (push.sandbox ? "https://api.sandbox.push.apple.com" : "https://api.push.apple.com");
  try {
    const response = await fetch(`${host}/3/device/${push.token}`, {
      method: "POST",
      headers: {
        authorization: `bearer ${await apnsToken(env)}`,
        "apns-topic": `${env.APNS_BUNDLE_ID}.voip`,
        "apns-push-type": "voip",
        "apns-priority": "10",
        "apns-expiration": String(Math.floor(Date.now() / 1000) + 30), // مكالمة قديمة لا تُسلَّم
      },
      body: JSON.stringify({ aps: {}, ...payload }),
    });
    if (response.ok) return "sent";
    const reason = (await response.json().catch(() => ({}))).reason || "";
    if (response.status === 410 || reason === "BadDeviceToken" || reason === "Unregistered" || reason === "DeviceTokenNotForTopic") return "gone";
    if (reason === "ExpiredProviderToken" || reason === "InvalidProviderToken") apnsAuth = { at: 0, token: "" };
    return "failed";
  } catch {
    return "failed";
  }
}

// إشعار رسالة محادثة للآيفون (إشعار عادي، لا VoIP). يحمل الرسالة المشفّرة كما هي إن اتسع لها الإشعار،
// فيفكّها امتداد الإشعارات في الجوال ويعرض اسم المرسل والنص. Apple وخادمنا لا يريان إلا نصًا مشفّرًا.
// النص الظاهر هنا احتياطي يُعرض إن لم يستطع الجوال فكّها. يعيد "sent" أو "gone" أو "failed".
const MAX_PUSH_PAYLOAD = 3000; // حد إشعار Apple 4 كيلوبايت
async function sendChatPush(env, push, message) {
  if (!env.APNS_KEY || !env.APNS_KEY_ID || !env.APNS_TEAM_ID) return "failed";
  const host = env.APNS_URL || (push.sandbox ? "https://api.sandbox.push.apple.com" : "https://api.push.apple.com");
  const body = { aps: { alert: { title: "موجة · Mawja", body: "رسالة جديدة · New message" }, sound: "default", "mutable-content": 1, "thread-id": message.from },
    from: message.from, id: message.id };
  if (message.payload.length <= MAX_PUSH_PAYLOAD) body.payload = message.payload;
  try {
    const response = await fetch(`${host}/3/device/${push.token}`, {
      method: "POST",
      headers: {
        authorization: `bearer ${await apnsToken(env)}`,
        "apns-topic": env.APNS_BUNDLE_ID,
        "apns-push-type": "alert",
        "apns-priority": "10",
        "apns-expiration": String(Math.floor(Date.now() / 1000) + 86400),
      },
      body: JSON.stringify(body),
    });
    if (response.ok) return "sent";
    const reason = (await response.json().catch(() => ({}))).reason || "";
    if (response.status === 410 || reason === "BadDeviceToken" || reason === "Unregistered" || reason === "DeviceTokenNotForTopic") return "gone";
    if (reason === "ExpiredProviderToken" || reason === "InvalidProviderToken") apnsAuth = { at: 0, token: "" };
    return "failed";
  } catch {
    return "failed";
  }
}

// ---------- إشعارات أندرويد عبر Firebase (FCM) ----------
// رسالة بيانات عالية الأولوية توقظ تطبيق المدعو ليعرض المكالمة. الخطة المجانية، والصوت يبقى مباشرًا بين الجهازين.
// FCM_SERVICE_ACCOUNT سرّ: ملف حساب الخدمة (JSON كما هو أو بترميز base64).
let fcmAuth = { at: 0, token: "", project: "" };
async function fcmAccess(env) {
  if (fcmAuth.token && Date.now() - fcmAuth.at < 45 * 60000) return fcmAuth; // Google تقبل الرمز ساعة
  const raw = env.FCM_SERVICE_ACCOUNT.trim();
  const account = JSON.parse(raw.startsWith("{") ? raw : new TextDecoder().decode(Uint8Array.from(atob(raw), (c) => c.charCodeAt(0))));
  const der = Uint8Array.from(atob(account.private_key.replace(/-----(BEGIN|END) PRIVATE KEY-----|\s/g, "")), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const b64 = (data) => btoa(typeof data === "string" ? data : String.fromCharCode(...new Uint8Array(data))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const tokenUrl = env.FCM_URL ? `${env.FCM_URL}/token` : "https://oauth2.googleapis.com/token";
  const now = Math.floor(Date.now() / 1000);
  const claims = { iss: account.client_email, scope: "https://www.googleapis.com/auth/firebase.messaging", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 };
  const unsigned = `${b64(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${b64(JSON.stringify(claims))}`;
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(unsigned));
  const response = await fetch(tokenUrl, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${b64(signature)}` }) });
  const token = (await response.json()).access_token;
  if (!token) throw new Error("no access token");
  fcmAuth = { at: Date.now(), token, project: account.project_id };
  return fcmAuth;
}

/// رسالة بيانات عالية الأولوية. القيم في data نصوص فقط، والمفاتيح from و notification و google* محجوزة في FCM.
/// يعيد "sent" أو "gone" (الرمز لم يعد صالحًا) أو "failed"
async function fcmSend(env, token, data, ttl) {
  if (!env.FCM_SERVICE_ACCOUNT) return "failed";
  try {
    const auth = await fcmAccess(env);
    const response = await fetch(`${env.FCM_URL || "https://fcm.googleapis.com"}/v1/projects/${auth.project}/messages:send`, {
      method: "POST",
      headers: { authorization: `Bearer ${auth.token}`, "content-type": "application/json" },
      body: JSON.stringify({ message: { token, android: { priority: "HIGH", ttl }, data } }),
    });
    if (response.ok) return "sent";
    const status = (await response.json().catch(() => ({}))).error?.status || "";
    if (response.status === 404 || status === "UNREGISTERED" || status === "NOT_FOUND") return "gone";
    if (response.status === 401) fcmAuth = { at: 0, token: "", project: "" };
    return "failed";
  } catch {
    return "failed";
  }
}

// دعوة مكالمة: مكالمة قديمة لا تُسلَّم. المتصل في المفتاح caller لأن from محجوز.
function sendFcmPush(env, push, payload) {
  return fcmSend(env, push.token, { type: "invite", caller: payload.from, name: payload.name || "", room: payload.room }, "30s");
}

// إشعار رسالة محادثة لأندرويد: يحمل الرسالة المشفّرة إن اتسع لها (حد FCM 4 كيلوبايت)، فيفكّها التطبيق ويعرض الاسم والنص.
// المرسل في المفتاح sender لأن from محجوز. تبقى صالحة يومًا، والرسالة نفسها تنتظر في الطابور حتى 7 أيام.
function sendFcmChatPush(env, push, message) {
  const data = { type: "chat", sender: message.from, id: message.id };
  if (message.payload.length <= MAX_PUSH_PAYLOAD) data.payload = message.payload;
  return fcmSend(env, push.token, data, "86400s");
}

/// يرسل الإشعار بخدمة نظام الجهاز: FCM لأندرويد، وAPNs للآيفون
function sendPush(env, push, payload) {
  return push.platform === "fcm" ? sendFcmPush(env, push, payload) : sendVoipPush(env, push, payload);
}

// المتصفحات ترسل Origin دائمًا مع WebSocket وPOST من موقع آخر، فنرفض ما لا يطابق موقعنا.
// التطبيق الأصلي (iOS) لا يرسل Origin أصلًا، فنقبله. الحماية الفعلية هي معرّف الغرفة العشوائي.
function originAllowed(request, url) {
  const origin = request.headers.get("Origin");
  return origin === null || origin === url.origin;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const html = (body) => new Response(body, { headers: { ...PAGE_HEADERS, "Content-Security-Policy": CSP } });
    if (request.method === "GET" && url.pathname === "/") return html(homePage());

    // صفحة التحكم: تفعيل التحديث الإلزامي ورقم آخر إصدار. محمية بـ Cloudflare Access، والحفظ يسري فورًا.
    if (url.pathname === "/forceupdate" && (request.method === "GET" || request.method === "POST")) {
      const adminHtml = (body, status = 200) => new Response(body, {
        status,
        // same-origin: مع no-referrer يرسل المتصفح Origin: null عند حفظ النموذج، فيُرفض كأنه من موقع آخر
        headers: { ...PAGE_HEADERS, "Referrer-Policy": "same-origin", "Cache-Control": "no-store", "Content-Security-Policy": CSP.replace("form-action 'none'", "form-action 'self'") },
      });
      // Cloudflare Access هو الحماية الوحيدة: لا تُعرض الصفحة ولا يُحفظ شيء بلا دخول صالح.
      // إذا لم تُضبط قيم Access في الإعداد تبقى الصفحة مغلقة.
      const accessOn = Boolean(env.ACCESS_AUD && env.ACCESS_TEAM_DOMAIN);
      const accessUser = accessOn ? await verifyAccess(request, env) : null;
      if (accessUser === null) {
        return adminHtml(page(`<div class="tagline">صفحة محمية</div><p>هذه الصفحة محمية بـ Cloudflare Access. سجّل الدخول بحساب مصرّح له.</p>`), 403);
      }
      // (الإحصاءات تُقرأ بعد التحقق من الدخول فقط)
      settingsCache = { at: 0, value: null }; // صفحة التحكم تقرأ الحالة الفعلية دائمًا
      const current = await readSettings(env);
      const stats = STATS_BUTTON;
      const urls = { ios: env.UPDATE_URL || "", android: env.UPDATE_URL_ANDROID || "" };
      const reports = await env.REPORTS.get(env.REPORTS.idFromName("abuse")).fetch("https://reports/list").then((r) => r.json()).catch(() => []);
      const extra = { usage: await turnState(env), env };
      if (request.method === "GET" && url.searchParams.get("view") === "stats") return adminHtml(await statsPage(env, url));
      if (request.method === "GET" && url.searchParams.get("export") === "csv") {
        const csv = await (await statsStub(env).fetch("https://stats/export")).text();
        return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Cache-Control": "no-store",
          "Content-Disposition": `attachment; filename="mawja-stats-${riyadhDay()}.csv"` } });
      }
      if (request.method === "GET" && url.searchParams.get("export") === "conn") {
        const csv = await (await statsStub(env).fetch("https://stats/export-conn")).text();
        return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Cache-Control": "no-store",
          "Content-Disposition": `attachment; filename="mawja-connections-${riyadhDay()}.csv"` } });
      }
      if (request.method === "GET") return adminHtml(forceUpdatePage(current, "", true, accessUser, stats, reports, urls, extra));
      // الحفظ يجب أن يأتي من الصفحة نفسها (حماية من نموذج في موقع آخر يستغل دخولك)
      if (request.headers.get("Origin") !== url.origin) {
        return adminHtml(forceUpdatePage(current, "رُفض الحفظ: الطلب لم يأتِ من هذه الصفحة. حدّث الصفحة وحاول مرة ثانية.", false, accessUser, stats, reports, urls, extra), 403);
      }
      const form = await request.formData();
      if (form.get("section") === "ban") {
        const target = String(form.get("id") || "").trim();
        if (!ID_RE.test(target)) return adminHtml(forceUpdatePage(current, "المعرّف غير صالح.", false, accessUser, stats, reports, urls, extra), 400);
        const banned = form.get("banned") === "1";
        await env.USER.get(env.USER.idFromName(target)).fetch("https://user/ban", { method: "POST", body: JSON.stringify({ banned }) });
        return adminHtml(forceUpdatePage(current, banned ? "أُوقف الحساب، ولن يتصل بالخدمة." : "أُعيد الحساب.", true, accessUser, stats, reports, urls, extra));
      }
      if (form.get("section") === "chat-store") {
        const next = { ...current, chatStore: form.get("chatStore") === "1" };
        await writeSettings(env, next);
        return adminHtml(forceUpdatePage(next, next.chatStore ? "تخزين الرسائل المنتظرة يعمل الآن." : "أُوقف تخزين الرسائل. تنتظر في جوال المرسل حتى يتصل الطرفان.", true, accessUser, stats, reports, urls, extra));
      }
      if (form.get("section") === "countries") {
        const { codes, invalid } = parseCountries(form.get("countries"));
        if (invalid.length) {
          return adminHtml(forceUpdatePage(current, `رموز غير صالحة: ${invalid.join("، ")}. اكتب رمز كل دولة من حرفين إنجليزيين، مثل IR.`, false, accessUser, stats, reports, urls, extra), 400);
        }
        const next = { ...current, blockedCountries: codes };
        await writeSettings(env, next);
        return adminHtml(forceUpdatePage(next, codes.length ? `حُفظ. الخدمة ممنوعة الآن في: ${codes.map((c) => countryName(c)).join("، ")}.` : "أُلغي منع الدول. الخدمة متاحة في كل الدول.", true, accessUser, stats, reports, urls, extra));
      }
      // الترحيل: زر تشغيل وإيقاف فوري
      if (form.get("section") === "turn-switch") {
        const next = { ...current, turnEnabled: form.get("turnEnabled") === "1" };
        await writeSettings(env, next);
        if (next.turnEnabled) extra.usage = (await refreshTurnUsage(env).catch(() => null))?.usage || extra.usage;
        return adminHtml(forceUpdatePage(next, next.turnEnabled ? "فُعّل الترحيل. يُستعمل فقط حين يتعذّر المسار المباشر." : "أُوقف الترحيل. لن تصدر بيانات ترحيل جديدة، والمكالمات المباشرة مستمرة.", true, accessUser, stats, reports, urls, extra));
      }
      if (form.get("section") === "turn-limits") {
        const next = normalizeSettings({ ...current, turnWarnGB: form.get("turnWarnGB"), turnCriticalGB: form.get("turnCriticalGB"), turnLimitGB: form.get("turnLimitGB"),
          turnAudio: form.get("turnAudio") === "1", turnVideo: form.get("turnVideo") === "1" });
        await writeSettings(env, next);
        return adminHtml(forceUpdatePage(next, `حُفظت حدود الترحيل: تنبيه ${next.turnWarnGB}، تحذير ${next.turnCriticalGB}، إيقاف ${next.turnLimitGB} GB.`, true, accessUser, stats, reports, urls, extra));
      }
      if (form.get("section") === "turn-refresh") {
        const result = await refreshTurnUsage(env).catch(() => null);
        if (result?.usage) extra.usage = result.usage;
        const failed = !result || result.skipped || result.usage?.error;
        return adminHtml(forceUpdatePage(current, result?.skipped ? "رمز قراءة الاستهلاك غير مضبوط في الخادم." : failed ? "تعذّرت قراءة الاستهلاك من Cloudflare." : "حُدّثت قراءة الاستهلاك.", !failed, accessUser, stats, reports, urls, extra));
      }
      if (form.get("section") === "video") {
        const next = normalizeSettings({ ...current, videoEnabled: form.get("videoEnabled") === "1", videoMaxHeight: form.get("videoMaxHeight"), videoMaxFps: form.get("videoMaxFps") });
        await writeSettings(env, next);
        return adminHtml(forceUpdatePage(next, next.videoEnabled ? `فُعّلت المكالمات المرئية (حتى ${next.videoMaxHeight}p و${next.videoMaxFps} إطارًا).` : "أُوقفت المكالمات المرئية.", true, accessUser, stats, reports, urls, extra));
      }
      if (form.get("section") === "service") {
        const next = { ...current, serviceOn: form.get("serviceOn") === "1" };
        await writeSettings(env, next);
        return adminHtml(forceUpdatePage(next, next.serviceOn ? "الخدمة تعمل الآن." : "أُوقفت الخدمة. المستخدمون يرون شاشة التوقف.", true, accessUser, stats, reports, urls, extra));
      }
      const build = Number(form.get("build"));
      if (!Number.isInteger(build) || build < 1 || build > 100000) {
        return adminHtml(forceUpdatePage(current, "رقم الإصدار غير صالح.", false, accessUser, stats, reports, urls, extra), 400);
      }
      const on = form.get("enabled") === "1";
      const enforce = form.get("enforce") === "1";
      const next = form.get("section") === "update-android" ? { ...current, androidEnabled: on, androidBuild: build, androidEnforce: enforce }
        : { ...current, enabled: on, build, enforce };
      await writeSettings(env, next);
      return adminHtml(forceUpdatePage(next, "تم الحفظ، والتغيير يسري الآن.", true, accessUser, stats, reports, urls, extra));
    }

    // التحديث الإلزامي: التطبيق يسأل عن أقل رقم بناء مسموح. من يفتح العنوان في المتصفح يرى صفحة التحديث.
    if (request.method === "GET" && url.pathname === "/update") {
      const state = await readSettings(env);
      // minBuild و url للآيفون (النسخ المنشورة تقرؤهما)، ولأندرويد حقلان مستقلان
      const info = { minBuild: state.enabled ? state.build : 0, url: env.UPDATE_URL || "",
        minBuildAndroid: state.androidEnabled ? state.androidBuild : 0, urlAndroid: env.UPDATE_URL_ANDROID || "", serviceOn: serviceOnFor(state, request, env),
        iceServers: iceServers(env), video: videoInfo(state) };
      if ((request.headers.get("Accept") || "").includes("application/json")) {
        return Response.json(info, { headers: { "Cache-Control": "no-store" } });
      }
      const android = /Android/i.test(request.headers.get("User-Agent") || "");
      return html(updatePage((android && info.urlAndroid) || info.url));
    }

    // خوادم ICE لمكالمة واحدة، ومعها بيانات الترحيل المؤقتة إن كان مفعّلًا ومسموحًا. بمصادقة الهوية (id + key).
    if (url.pathname === "/turn") {
      if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
      if (!originAllowed(request, url)) return new Response("Forbidden", { status: 403 });
      return turnResponse(request, env);
    }

    // الرابط الشخصي: يفتح التطبيق على بطاقة الإضافة. الاسم اختياري ويُعرض بعد تنظيفه.
    const link = LINK_PATH.exec(url.pathname);
    if (link && request.method === "GET") {
      const name = (url.searchParams.get("n") || "").trim().slice(0, MAX_NAME);
      // أندرويد بلا زر تحميل حتى يُنشر في Google Play؛ غيره يُعرض له رابط App Store
      const android = /Android/i.test(request.headers.get("User-Agent") || "");
      return html(landingPage(link[1], name, android ? "" : env.UPDATE_URL || ""));
    }
    // قناة المستخدم: يبقيها التطبيق مفتوحة ليستقبل الدعوات
    const user = USER_PATH.exec(url.pathname);
    if (user) {
      if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return new Response("WebSocket required", { status: 426 });
      if (!originAllowed(request, url)) return new Response("Forbidden", { status: 403 });
      if (!serviceOnFor(await readSettings(env), request, env)) return paused();
      return env.USER.get(env.USER.idFromName(user[1])).fetch(withCountry(request, countryOf(request, env)));
    }
    // تقارير التشخيص: POST من الصفحة نفسها، وقراءتها بمفتاح سري (REPORT_KEY)
    if (url.pathname === "/report" && request.method === "POST") {
      if (!originAllowed(request, url)) return new Response("Forbidden", { status: 403 });
      const body = await request.text();
      if (body.length > 16000) return new Response("Too large", { status: 413 });
      try { JSON.parse(body); } catch { return new Response("Bad JSON", { status: 400 }); }
      return env.REPORTS.get(env.REPORTS.idFromName("reports")).fetch("https://reports/add", { method: "POST", body });
    }
    if (url.pathname === "/reports" && request.method === "GET") {
      const key = request.headers.get("Authorization")?.replace(/^Bearer /, "");
      if (!env.REPORT_KEY || key !== env.REPORT_KEY) return new Response("Unauthorized", { status: 401 });
      return env.REPORTS.get(env.REPORTS.idFromName("reports")).fetch("https://reports/list");
    }
    const match = ROOM_PATH.exec(url.pathname);
    if (!match) return new Response("Not found", { status: 404 });
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("WebSocket required", { status: 426 });
    }
    // يمنع صفحات من مواقع أخرى من فتح غرف على حسابك
    if (!originAllowed(request, url)) return new Response("Forbidden", { status: 403 });
    const role = url.searchParams.get("role");
    if (role !== "host" && role !== "guest") return new Response("Bad role", { status: 400 });
    if (!serviceOnFor(await readSettings(env), request, env)) return paused();
    return env.ROOM.get(env.ROOM.idFromName(match[1])).fetch(withCountry(request, countryOf(request, env)));
  },

  // مهمة مجدولة (wrangler.toml: كل 15 دقيقة): تقرأ استهلاك الترحيل وتطبّق حدوده. بلا رمز التحليلات لا تفعل شيئًا.
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(refreshTurnUsage(env).catch(() => {}));
  },
};

// عدّادات يومية مجمّعة حسب الدولة. لا تخزّن معرّفات ولا عناوين.
// لمنع عدّ الجهاز مرتين في اليوم: بصمة للمعرّف بمفتاح سري يتغير كل يوم، تُحذف مع انتهاء اليوم.
export class Stats extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    const sql = ctx.storage.sql;
    sql.exec("CREATE TABLE IF NOT EXISTS counts (day TEXT, country TEXT, metric TEXT, n INTEGER NOT NULL, PRIMARY KEY (day, country, metric))");
    sql.exec("CREATE TABLE IF NOT EXISTS seen (day TEXT, h TEXT, PRIMARY KEY (day, h))");
    sql.exec("CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)");
    // نتائج الاتصال: عدد المكالمات لكل (يوم، دولة المتصل، نظامه، نوع شبكته، النتيجة). لا شيء عن مكالمة بعينها.
    sql.exec("CREATE TABLE IF NOT EXISTS conn (day TEXT, country TEXT, platform TEXT, net TEXT, outcome TEXT, n INTEGER NOT NULL, ms INTEGER NOT NULL, dropped INTEGER NOT NULL, PRIMARY KEY (day, country, platform, net, outcome))");
  }

  async daySecret(day) {
    const sql = this.ctx.storage.sql;
    const row = sql.exec("SELECT v FROM meta WHERE k = ?", "secret:" + day).toArray()[0];
    if (row) return row.v;
    // يوم جديد: نحذف بصمات ومفاتيح الأيام السابقة
    sql.exec("DELETE FROM seen WHERE day <> ?", day);
    sql.exec("DELETE FROM meta WHERE k LIKE 'secret:%'");
    const secret = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, "0")).join("");
    sql.exec("INSERT INTO meta (k, v) VALUES (?, ?)", "secret:" + day, secret);
    return secret;
  }

  async fetch(request) {
    const url = new URL(request.url);
    const sql = this.ctx.storage.sql;
    if (url.pathname === "/event") {
      const event = await request.json();
      if (!STAT_METRICS.includes(event.metric)) return new Response(null, { status: 400 });
      const country = /^[A-Z]{2}$/.test(event.country || "") ? event.country : "ZZ";
      const today = riyadhDay();
      const day = /^\d{4}-\d{2}-\d{2}$/.test(event.day || "") ? event.day : today;
      if (event.metric === "active") {
        if (typeof event.uid !== "string") return new Response(null, { status: 400 });
        const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(await this.daySecret(today)), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
        const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(event.uid));
        const h = [...new Uint8Array(mac)].slice(0, 16).map((b) => b.toString(16).padStart(2, "0")).join("");
        if (sql.exec("SELECT 1 FROM seen WHERE day = ? AND h = ?", today, h).toArray().length) return new Response(null, { status: 204 });
        sql.exec("INSERT INTO seen (day, h) VALUES (?, ?)", today, h); // أول نشاط اليوم: يُنسب لدولته ولا يُعدّ ثانية
      }
      sql.exec("INSERT INTO counts (day, country, metric, n) VALUES (?, ?, ?, 1) ON CONFLICT (day, country, metric) DO UPDATE SET n = n + 1",
        event.metric === "active" ? today : day, country, event.metric);
      return new Response(null, { status: 204 });
    }

    // نتيجة مكالمة واحدة من غرفتها بعد انتهائها (مرة لكل غرفة)
    if (url.pathname === "/conn") {
      const e = await request.json();
      if (!CONN_OUTCOMES.includes(e.outcome)) return new Response(null, { status: 400 });
      const today = riyadhDay();
      sql.exec("INSERT INTO conn (day, country, platform, net, outcome, n, ms, dropped) VALUES (?, ?, ?, ?, ?, 1, ?, ?) ON CONFLICT (day, country, platform, net, outcome) DO UPDATE SET n = n + 1, ms = ms + excluded.ms, dropped = dropped + excluded.dropped",
        /^\d{4}-\d{2}-\d{2}$/.test(e.day || "") ? e.day : today, /^[A-Z]{2}$/.test(e.country || "") ? e.country : "ZZ",
        PLATFORMS.includes(e.platform) ? e.platform : "web", NETS.includes(e.net) ? e.net : "other", e.outcome,
        Math.max(0, Math.min(120000, Math.round(Number(e.ms) || 0))), e.dropped ? 1 : 0);
      return new Response(null, { status: 204 });
    }

    const empty = () => ({ active: 0, new: 0, attempts: 0, accepted: 0, stored: 0 });
    const today = riyadhDay();

    if (url.pathname === "/export-conn") {
      const lines = ["day,country,platform,network,outcome,calls,setup_ms_total,dropped"];
      for (const r of sql.exec("SELECT * FROM conn ORDER BY day, country, platform, net, outcome")) lines.push([r.day, r.country, r.platform, r.net, r.outcome, r.n, r.ms, r.dropped].join(","));
      return new Response(lines.join("\n") + "\n");
    }

    // تصدير كل الأيام وكل الدول
    if (url.pathname === "/export") {
      const table = {};
      for (const row of sql.exec("SELECT day, country, metric, n FROM counts ORDER BY day, country")) {
        ((table[row.day] ||= {})[row.country] ||= empty())[row.metric] = row.n;
      }
      const lines = ["day,country,active_devices,new_devices,call_attempts,accepted_calls,stored_messages"];
      for (const [dayKey, countries] of Object.entries(table)) {
        for (const [code, r] of Object.entries(countries)) lines.push([dayKey, code, r.active, r.new, r.attempts, r.accepted, r.stored].join(","));
      }
      return new Response(lines.join("\n") + "\n");
    }

    // تقرير لمدة: أيام متصلة، ومجاميع الدول
    if (url.pathname === "/report") {
      const range = url.searchParams.get("range") || "7";
      const filter = url.searchParams.get("country") || "";
      const first = sql.exec("SELECT MIN(day) AS d FROM counts").toArray()[0]?.d || today;
      let from = range === "all" ? first : riyadhDay(Date.now() - (Math.max(1, Math.min(400, Number(range) || 7)) - 1) * 86400000);
      if (from > today) from = today;
      const table = {};
      for (const row of sql.exec("SELECT day, country, metric, n FROM counts WHERE day >= ? AND day <= ?", from, today)) {
        ((table[row.day] ||= {})[row.country] ||= empty())[row.metric] = row.n;
      }
      const totals = {};
      const dayList = [];
      for (let time = Date.parse(from + "T00:00:00Z"), guard = 0; guard < 400; time += 86400000, guard++) {
        const dayKey = new Date(time).toISOString().slice(0, 10);
        if (dayKey > today) break;
        const entry = { day: dayKey, ...empty() };
        for (const [code, r] of Object.entries(table[dayKey] || {})) {
          const key = code; // كل دولة تظهر باسمها
          const sum = (totals[key] ||= { country: key, ...empty() });
          for (const m of STAT_METRICS) sum[m] += r[m];
          if (!filter || filter === key) for (const m of STAT_METRICS) entry[m] += r[m];
        }
        dayList.push(entry);
      }
      const countries = Object.values(totals).sort((x, y) => y.active - x.active);
      // نتائج الاتصال للمدة نفسها (وللدولة المختارة): الإجمالي، ثم حسب النظام ونوع الشبكة والدولة
      const blank = () => ({ direct: 0, relay: 0, failed: 0, aborted: 0, dropped: 0, ms: 0 });
      const conn = { total: blank(), platform: {}, net: {}, country: {} };
      for (const row of sql.exec("SELECT * FROM conn WHERE day >= ? AND day <= ?", from, today)) {
        const targets = [(conn.country[row.country] ||= blank())];
        if (!filter || filter === row.country) targets.push(conn.total, (conn.platform[row.platform] ||= blank()), (conn.net[row.net] ||= blank()));
        for (const t of targets) { t[row.outcome] += row.n; t.dropped += row.dropped; t.ms += row.ms; }
      }
      return Response.json({ from, to: today, days: dayList, countries, conn, filterAvailable: !filter || Boolean(totals[filter]) });
    }

    return new Response(null, { status: 404 });
  }
}

// إعدادات عامة يغيّرها صاحب التطبيق من صفحة /forceupdate
export class Settings extends DurableObject {
  async fetch(request) {
    const path = new URL(request.url).pathname;
    const storage = this.ctx.storage;
    if (path === "/set") {
      const before = normalizeSettings((await storage.get("forceUpdate")) || {});
      const next = normalizeSettings(await request.json());
      await storage.put("forceUpdate", next);
      // تغيّرت الحدود: يُعاد تسليح التنبيهات، فبلوغ الحد الجديد ينبّه من جديد
      if (["turnWarnGB", "turnCriticalGB", "turnLimitGB"].some((k) => before[k] !== next[k])) {
        const turn = await storage.get("turn");
        if (turn?.alerted) await storage.put("turn", { ...turn, alerted: { month: turn.alerted.month, ...(turn.alerted.unknown ? { unknown: true } : {}) } });
      }
      return new Response(null, { status: 204 });
    }
    // حالة استهلاك الترحيل: { month, bytes, ingress, daily, okAt, error, alerted: { warn, critical, blocked }, hour, day }
    if (path === "/turn-state") return Response.json((await storage.get("turn")) || {});
    // نتيجة قراءة الاستهلاك من المهمة المجدولة. يعيد المستويات التي بلغها الاستهلاك لأول مرة هذا الشهر ليُنبَّه عنها.
    if (path === "/turn-usage") {
      const patch = await request.json();
      const usage = { ...((await storage.get("turn")) || {}), ...patch, checkedAt: Date.now() };
      const settings = normalizeSettings((await storage.get("forceUpdate")) || {});
      const level = turnLevel(settings, usage);
      const alerts = [];
      const alerted = usage.alerted?.month === usage.month ? usage.alerted : { month: usage.month };
      let top = null;
      for (const step of ["warn", "critical", "blocked"]) {
        const reached = level === step || (step === "warn" && (level === "critical" || level === "blocked")) || (step === "critical" && level === "blocked");
        if (reached && !alerted[step]) { alerted[step] = true; top = step; }
      }
      if (top) alerts.push(top); // قفزة تتجاوز أكثر من مستوى: تنبيه واحد بأعلاها
      // تعذّر القياس والترحيل مفعّل: الإصدار متوقف، فيُنبَّه مرة حتى تعود القراءة
      if (level === "unknown" && settings.turnEnabled) { if (!alerted.unknown) { alerted.unknown = true; alerts.push("unknown"); } }
      else if (level !== "unknown") delete alerted.unknown;
      usage.alerted = alerted;
      await storage.put("turn", usage);
      return Response.json({ usage, level, alerts });
    }
    // بوابة الإصدار: تُسأل قبل كل طلب بيانات ترحيل. ترفض عند بلوغ الحد الشهري أو تعذّر القياس أو تجاوز حد الإصدار العام.
    if (path === "/turn-gate") {
      const max = await request.json();
      const settings = normalizeSettings((await storage.get("forceUpdate")) || {});
      const usage = (await storage.get("turn")) || {};
      if (!settings.turnEnabled || !settings.turnAudio) return Response.json({ ok: false, reason: "off" });
      const level = turnLevel(settings, usage);
      if (level === "blocked") return Response.json({ ok: false, reason: "quota" });
      if (level === "unknown") return Response.json({ ok: false, reason: "usage-unknown" });
      const now = Date.now();
      const hourKey = Math.floor(now / 3600000), dayKey = Math.floor(now / 86400000);
      const hour = usage.hour?.k === hourKey ? usage.hour : { k: hourKey, n: 0 };
      const day = usage.day?.k === dayKey ? usage.day : { k: dayKey, n: 0 };
      if (hour.n >= max.hour || day.n >= max.day) return Response.json({ ok: false, reason: "busy" });
      hour.n++; day.n++;
      await storage.put("turn", { ...usage, hour, day });
      return Response.json({ ok: true });
    }
    return Response.json(normalizeSettings((await storage.get("forceUpdate")) || {}));
  }
}

// إلزام الخادم برقم النسخة: التطبيق يرسل رقم بنائه ونظامه في register، والخادم يرفض الأقدم من المطلوب
// إذا فعّل صاحب التطبيق «ارفض النسخ القديمة» لذلك النظام. نسخة لا تعرّف بنفسها (قبل 1.2) تُعامل كقديمة
// متى فُعّل الرفض لأي نظام، لأننا لا نعرف نظامها.
function buildRejected(settings, msg) {
  const build = Number.isInteger(msg.build) ? msg.build : 0;
  const ios = settings.enabled && settings.enforce;
  const android = settings.androidEnabled && settings.androidEnforce;
  if (msg.platform === "ios") return ios && build < settings.build;
  if (msg.platform === "android") return android && build < settings.androidBuild;
  return ios || android;
}

// كائن لكل مستخدم: يثبت ملكية المعرّف بمفتاح سري، ويوصل الدعوات لصاحبه ما دام تطبيقه مفتوحًا.
// لا يمر عبره صوت ولا وصف SDP؛ المكالمة نفسها تتم في غرفة Room ثم مباشرة بين الجهازين.
const MAX_BLOCKED = 100; // أقصى عدد للمعرّفات المحظورة لكل مستخدم
const AVAILABLE_MS = 30 * 60000; // «متاح للحديث» يدوم نصف ساعة ثم ينطفئ وحده
// المحادثات النصية: الخادم يمرّر رسائل مشفّرة بين الجوالين ولا يملك مفاتيحها.
// المستلم المتصل تصله فورًا بلا تخزين. غير المتصل تنتظره مشفّرة ثم تُحذف عند استلامه.
const CHAT_KEY_RE = /^[A-Za-z0-9_-]{80,100}$/;   // مفتاح التشفير العام (P-256، 65 بايت base64url)
const MAX_CHAT_PAYLOAD = 12000;                  // أقصى حجم لرسالة مشفّرة واحدة
const MAX_QUEUE = 500;                           // أقصى عدد من الرسائل المنتظرة لكل مستخدم
const QUEUE_TTL_MS = 7 * 86400000;               // الرسالة المنتظرة تُحذف بعد 7 أيام إن لم تُستلم
const MAX_PRESENCE = 40;         // أقصى عدد معرّفات في سؤال واحد عن المتاحين (أقل من حد الطلبات الفرعية في الخطة المجانية)

export class User extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    this.recentInvites = []; // حد بسيط للإزعاج: 10 دعوات في الدقيقة لكل مستخدم
    this.recentPresence = []; // و30 سؤالًا عن المتاحين في الدقيقة
    this.recentChat = [];     // و120 رسالة محادثة في الدقيقة
    this.recentReports = [];  // و5 بلاغات في الساعة
  }

  // ---- طابور الرسائل المنتظرة (SQLite). الجدول يُنشأ عند أول رسالة فقط، حتى لا تُنشأ قاعدة لمعرّف لا صاحب له ----
  queueRows(query, ...params) {
    try { return this.ctx.storage.sql.exec(query, ...params).toArray(); } catch { return []; } // لا جدول بعد
  }

  queueAdd(sender, id, kind, payload) {
    const sql = this.ctx.storage.sql;
    sql.exec("CREATE TABLE IF NOT EXISTS queue (seq INTEGER PRIMARY KEY AUTOINCREMENT, sender TEXT NOT NULL, id TEXT NOT NULL, kind TEXT NOT NULL, payload TEXT NOT NULL, at INTEGER NOT NULL, UNIQUE(sender, id, kind))");
    sql.exec("DELETE FROM queue WHERE at < ?", Date.now() - QUEUE_TTL_MS);
    if (sql.exec("SELECT COUNT(*) AS n FROM queue").toArray()[0].n >= MAX_QUEUE) return false;
    sql.exec("INSERT OR IGNORE INTO queue (sender, id, kind, payload, at) VALUES (?, ?, ?, ?, ?)", sender, id, kind, payload, Date.now());
    return true;
  }

  /// ما ينتظر صاحب هذا المعرّف، بالترتيب: رسائل، وإشعارات وصول وقراءة
  queueFlush(ws) {
    for (const row of this.queueRows("SELECT sender, id, kind, payload, at FROM queue WHERE at >= ? ORDER BY seq", Date.now() - QUEUE_TTL_MS)) {
      const message = row.kind === "chat" ? { type: "chat", from: row.sender, id: row.id, payload: row.payload, at: row.at }
        : { type: "chat-ack", from: row.sender, ids: JSON.parse(row.payload), state: row.kind };
      try { ws.send(JSON.stringify(message)); } catch {}
    }
  }

  online() {
    return this.ctx.getWebSockets().filter((ws) => ws.readyState === WebSocket.OPEN && ws.deserializeAttachment()?.authed);
  }

  async fetch(request) {
    const url = new URL(request.url);
    // تسليم داخلي من كائن مستخدم آخر (لا يصل من الإنترنت: المسار العام دائمًا /user/<id>)
    if (url.pathname === "/deliver") {
      const claimed = (await this.ctx.storage.get("keyHash")) !== undefined;
      const sockets = this.online();
      const body = await request.text();
      const message = JSON.parse(body);
      // الحظر: دعوة أو إضافة من معرّف محظور لا تُسلَّم ولا يُرسل لها إشعار.
      // الرد مطابق لحالة «غير متصل»، فلا يعرف المرسل أنه محظور.
      if (message.type === "invite" || message.type === "hello" || message.type === "typing") {
        const blocked = (await this.ctx.storage.get("blocked")) || [];
        if (blocked.includes(message.from)) return Response.json({ claimed, delivered: false });
      }
      // الدعوة تذهب بإشعار (APNs للآيفون، FCM لأندرويد) إن سجّل التطبيق رمزًا: يصل والتطبيق مغلق أو في الخلفية،
      // ولا نعتمد على اتصال قد يكون معلّقًا في تطبيق نائم.
      let pushResult;
      if (message.type === "invite") {
        if (claimed) await this.noteTurnRoom(message.room);
        const push = await this.ctx.storage.get("push");
        if (push) {
          const result = pushResult = await sendPush(this.env, push, { from: message.from, name: message.name, room: message.room });
          if (result === "sent") return Response.json({ claimed, delivered: true, via: "push" });
          if (result === "gone") await this.ctx.storage.delete("push");
        }
      }
      // الإلغاء قد يسبق اتصال التطبيق الذي أيقظه الإشعار، فنحفظه لحظات ليُسلَّم عند اتصاله
      if (message.type === "cancelled") await this.ctx.storage.put("lastCancelled", { room: message.room, from: message.from, at: Date.now() });
      for (const ws of sockets) { try { ws.send(body); } catch {} }
      return Response.json({ claimed, delivered: sockets.length > 0, push: pushResult });
    }
    // تحقق داخلي لطلب بيانات الترحيل (POST /turn): المفتاح مفتاح صاحب المعرّف، والحساب غير موقوف.
    // وعند الإصدار: الغرفة من دعوة حديثة أرسلها أو استقبلها هذا المستخدم، وضمن حدوده. العدّادات محفوظة لا في الذاكرة.
    if (url.pathname === "/turn-auth") {
      const { key, room, issue } = await request.json();
      const stored = await this.ctx.storage.get("keyHash");
      if (stored === undefined || stored !== await sha256(String(key))) return Response.json({ ok: false, status: 401, reason: "unauthorized" });
      if (await this.ctx.storage.get("banned")) return Response.json({ ok: false, status: 403, reason: "banned" });
      if (!issue) return Response.json({ ok: true });
      const now = Date.now();
      const state = (await this.ctx.storage.get("turnRooms")) || { rooms: [], log: [] };
      const rooms = state.rooms.filter((r) => now - r.at < TURN_ROOM_MS);
      const log = state.log.filter((t) => now - t < 86400000);
      const entry = rooms.find((r) => r.room === room);
      if (!entry) return Response.json({ ok: false, status: 409, reason: "no-room" });
      if (entry.n >= TURN_PER_ROOM || log.length >= TURN_PER_DAY || log.filter((t) => now - t < 3600000).length >= TURN_PER_HOUR) {
        return Response.json({ ok: false, status: 429, reason: "rate-limited" });
      }
      entry.n++;
      log.push(now);
      await this.ctx.storage.put("turnRooms", { rooms, log });
      return Response.json({ ok: true });
    }
    // سؤال داخلي من كائن مستخدم آخر: هل صاحب هذا المعرّف «متاح للحديث»؟ من حظره صاحب المعرّف يُجاب بلا.
    if (url.pathname === "/available") {
      const until = (await this.ctx.storage.get("availableUntil")) || 0;
      if (until <= Date.now()) return Response.json({ until: 0 });
      const blocked = (await this.ctx.storage.get("blocked")) || [];
      return Response.json({ until: blocked.includes(url.searchParams.get("from")) ? 0 : until });
    }
    // إيقاف حساب مسيء أو إعادته، من صفحة التحكم فقط (لا يصل من الإنترنت: المسار العام دائمًا /user/<id>)
    if (url.pathname === "/ban") {
      const { banned } = await request.json();
      if (banned) {
        await this.ctx.storage.put("banned", true);
        for (const ws of this.ctx.getWebSockets()) {
          try { ws.send(JSON.stringify({ type: "rejected", reason: "banned" })); ws.close(4005, "banned"); } catch {}
        }
      } else {
        await this.ctx.storage.delete("banned");
      }
      return new Response(null, { status: 204 });
    }
    // مفتاح التشفير العام لصاحب هذا المعرّف. من حظره صاحب المعرّف لا يأخذه.
    if (url.pathname === "/chat-key") {
      const blocked = (await this.ctx.storage.get("blocked")) || [];
      if (blocked.includes(url.searchParams.get("from"))) return Response.json({ key: null });
      return Response.json({ key: (await this.ctx.storage.get("chatKey")) || null });
    }
    // رسالة محادثة مشفّرة، أو إشعار وصول/قراءة، من كائن مستخدم آخر
    if (url.pathname === "/chat") {
      const message = await request.json();
      const blocked = (await this.ctx.storage.get("blocked")) || [];
      // المحظور لا يعرف أنه محظور: يرى الرسالة «أُرسلت» ولا تصل
      if (blocked.includes(message.from)) return Response.json({ status: "stored", masked: true });
      if ((await this.ctx.storage.get("keyHash")) === undefined) return Response.json({ status: "not-found" });
      const sockets = this.online();
      const isAck = message.type === "chat-ack";
      const wire = isAck ? { type: "chat-ack", from: message.from, ids: message.ids, state: message.state }
        : { type: "chat", from: message.from, id: message.id, payload: message.payload, at: Date.now() };
      // المتصل تصله فورًا بلا تخزين. المرسل يعيد الإرسال مع store إن لم يصله تأكيد الاستلام (اتصال معلّق في تطبيق نائم).
      if (sockets.length && !message.store) {
        for (const ws of sockets) { try { ws.send(JSON.stringify(wire)); } catch {} }
        return Response.json({ status: "relayed" });
      }
      // غير متصل: تنتظر مشفّرة، إن لم يوقف صاحب التطبيق التخزين ولم يمتلئ الطابور. أي خطأ في التخزين لا يُفشل الطلب.
      let stored = false;
      if ((await readSettings(this.env)).chatStore) {
        try {
          stored = isAck ? this.queueAdd(message.from, message.ids[0], message.state, JSON.stringify(message.ids))
            : this.queueAdd(message.from, message.id, "chat", message.payload);
        } catch {}
      }
      if (stored) for (const ws of sockets) { try { ws.send(JSON.stringify(wire)); } catch {} }
      // رسالة تنتظر صاحبها: إشعار يوقظ جواله. لا إشعار لتأكيدات الوصول والقراءة.
      if (stored && !isAck && !message.silent) {
        const alert = await this.ctx.storage.get("alertPush");
        const push = alert ? null : await this.ctx.storage.get("push");
        if (alert) {
          this.ctx.waitUntil(sendChatPush(this.env, alert, message).then(async (result) => {
            if (result === "gone") await this.ctx.storage.delete("alertPush");
          }));
        } else if (push?.platform === "fcm") {
          // أندرويد: رمز Firebase نفسه الذي يوقظ التطبيق للمكالمات
          this.ctx.waitUntil(sendFcmChatPush(this.env, push, message).then(async (result) => {
            if (result === "gone") await this.ctx.storage.delete("push");
          }));
        }
      }
      return Response.json({ status: stored ? "stored" : "unavailable" });
    }
    const id = USER_PATH.exec(url.pathname)[1];
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ id, authed: false, country: request.headers.get("X-Mawja-Country") || "ZZ" });
    return new Response(null, { status: 101, webSocket: client });
  }

  // غرفة مكالمة هذا المستخدم طرف فيها: تُحفظ ساعات قليلة ليُسمح له وحده بطلب بيانات الترحيل لها.
  // لا تُحفظ والترحيل متوقف، فلا يتغير شيء في الخادم قبل التفعيل.
  async noteTurnRoom(room) {
    try {
      if (!(await readSettings(this.env)).turnEnabled) return;
      const now = Date.now();
      const state = (await this.ctx.storage.get("turnRooms")) || { rooms: [], log: [] };
      const rooms = state.rooms.filter((r) => now - r.at < TURN_ROOM_MS && r.room !== room).slice(-19);
      rooms.push({ room, at: now, n: 0 });
      await this.ctx.storage.put("turnRooms", { rooms, log: state.log.filter((t) => now - t < 86400000) });
    } catch {}
  }

  deliver(to, message) {
    return this.env.USER.get(this.env.USER.idFromName(to))
      .fetch("https://user/deliver", { method: "POST", body: JSON.stringify(message) })
      .then((r) => r.json());
  }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== "string" || raw.length > 16384) return ws.close(1008, "Invalid");
    let msg;
    try { msg = JSON.parse(raw); } catch { return ws.close(1008, "Invalid"); }
    const att = ws.deserializeAttachment();
    const reply = (m) => ws.send(JSON.stringify(m));

    if (!att.authed) {
      // أول رسالة يجب أن تكون register. أول من يسجّل المعرّف يملكه، وبعدها لا يدخل إلا بنفس المفتاح.
      if (msg?.type !== "register" || typeof msg.key !== "string" || msg.key.length < 32 || msg.key.length > 200) {
        return ws.close(1008, "Register first");
      }
      if (await this.ctx.storage.get("banned")) {
        reply({ type: "rejected", reason: "banned" });
        return ws.close(4005, "banned");
      }
      if (buildRejected(await readSettings(this.env), msg)) {
        reply({ type: "rejected", reason: "update-required" });
        return ws.close(4004, "update-required");
      }
      const hash = await sha256(msg.key);
      const stored = await this.ctx.storage.get("keyHash");
      if (stored === undefined) await this.ctx.storage.put("keyHash", hash);
      else if (stored !== hash) { reply({ type: "rejected", reason: "wrong-key" }); return ws.close(4001, "wrong-key"); }
      for (const other of this.online()) { // جهاز واحد لكل معرّف
        try { other.send(JSON.stringify({ type: "replaced" })); other.close(4002, "replaced"); } catch {}
      }
      ws.serializeAttachment({ ...att, authed: true });
      reply({ type: "registered", id: att.id, created: stored === undefined, protocol: PROTOCOL });
      bumpStat(this.env, this.ctx, { metric: "active", country: att.country, uid: att.id });
      if (stored === undefined) bumpStat(this.env, this.ctx, { metric: "new", country: att.country });
      const cancelled = await this.ctx.storage.get("lastCancelled");
      if (cancelled) {
        await this.ctx.storage.delete("lastCancelled");
        if (Date.now() - cancelled.at < 60000) reply({ type: "cancelled", from: cancelled.from, room: cancelled.room });
      }
      this.queueFlush(ws); // رسائل المحادثة التي انتظرت صاحبها. تُحذف حين يؤكد استلامها
      return;
    }

    const to = msg?.to;
    // «حذف بياناتي»: يمحو كل ما يحتفظ به الخادم عن هذا المعرّف (بصمة المفتاح ورمز الإشعارات)
    if (msg?.type === "delete-account") {
      this.queueRows("DELETE FROM queue"); // الرسائل المنتظرة تُحذف صراحة مع بقية البيانات
      await this.ctx.storage.deleteAll();
      reply({ type: "account-deleted" });
      for (const socket of this.ctx.getWebSockets()) { try { socket.close(4003, "deleted"); } catch {} }
      return;
    }
    // رمز إشعارات هذا الجهاز: VoIP من Apple، أو FCM لأندرويد (platform: "fcm"). رمز فارغ يلغي التسجيل.
    if (msg?.type === "push-token") {
      const raw = typeof msg.token === "string" ? msg.token : "";
      if (msg.platform === "fcm") {
        if (/^[\w:-]{100,512}$/.test(raw)) await this.ctx.storage.put("push", { token: raw, platform: "fcm" });
        else await this.ctx.storage.delete("push");
        return;
      }
      const token = raw.toLowerCase();
      if (/^[0-9a-f]{64,200}$/.test(token)) await this.ctx.storage.put("push", { token, sandbox: msg.sandbox === true });
      else await this.ctx.storage.delete("push");
      return;
    }
    // رمز الإشعارات العادية للآيفون (غير رمز VoIP)، لإشعار رسائل المحادثة. رمز فارغ يلغي التسجيل.
    if (msg?.type === "alert-token") {
      const token = (typeof msg.token === "string" ? msg.token : "").toLowerCase();
      if (/^[0-9a-f]{64,200}$/.test(token)) await this.ctx.storage.put("alertPush", { token, sandbox: msg.sandbox === true });
      else await this.ctx.storage.delete("alertPush");
      return;
    }
    // قائمة الحظر كاملة كما هي في الجوال (معرّفات فقط، بلا أسماء). قائمة فارغة تلغي الحظر كله.
    if (msg?.type === "blocked") {
      const ids = Array.isArray(msg.ids) ? [...new Set(msg.ids.filter((id) => typeof id === "string" && ID_RE.test(id) && id !== att.id))].slice(0, MAX_BLOCKED) : [];
      if (ids.length) await this.ctx.storage.put("blocked", ids);
      else await this.ctx.storage.delete("blocked");
      return reply({ type: "blocked-saved", count: ids.length });
    }
    // ---- المحادثات النصية ----
    // مفتاح التشفير العام لهذا الجهاز. الخاص لا يغادر الجوال.
    if (msg?.type === "chat-key") {
      if (typeof msg.key !== "string" || !CHAT_KEY_RE.test(msg.key)) return;
      if ((await this.ctx.storage.get("chatKey")) !== msg.key) await this.ctx.storage.put("chatKey", msg.key);
      return reply({ type: "chat-key-saved" });
    }
    // مفاتيح جهات الاتصال، ليشفّر التطبيق لهم. من لم ينشر مفتاحًا (نسخة قديمة) لا يظهر في الرد.
    if (msg?.type === "chat-keys") {
      const now = Date.now();
      this.recentPresence = this.recentPresence.filter((t) => now - t < 60000);
      if (this.recentPresence.length >= 30) return;
      this.recentPresence.push(now);
      const ids = Array.isArray(msg.ids) ? [...new Set(msg.ids.filter((id) => typeof id === "string" && ID_RE.test(id) && id !== att.id))].slice(0, MAX_PRESENCE) : [];
      const answers = await Promise.all(ids.map((id) => this.env.USER.get(this.env.USER.idFromName(id))
        .fetch("https://user/chat-key?from=" + att.id).then((r) => r.json()).catch(() => ({ key: null }))));
      return reply({ type: "chat-keys", keys: ids.map((id, i) => ({ id, key: answers[i]?.key })).filter((entry) => typeof entry.key === "string") });
    }
    // رسالة مشفّرة لمستخدم آخر. payload نص لا يفهمه الخادم. store: إعادة إرسال تطلب التخزين لأن تأكيد الاستلام لم يصل.
    if (msg?.type === "chat") {
      if (typeof to !== "string" || !ID_RE.test(to) || to === att.id || typeof msg.id !== "string" || !ID_RE.test(msg.id)
        || typeof msg.payload !== "string" || !msg.payload || msg.payload.length > MAX_CHAT_PAYLOAD) return;
      const now = Date.now();
      this.recentChat = this.recentChat.filter((t) => now - t < 60000);
      if (this.recentChat.length >= 120) return reply({ type: "chat-sent", to, id: msg.id, status: "rate-limited" });
      this.recentChat.push(now);
      const res = await this.env.USER.get(this.env.USER.idFromName(to))
        .fetch("https://user/chat", { method: "POST", body: JSON.stringify({ type: "chat", from: att.id, id: msg.id, payload: msg.payload, store: msg.store === true, silent: msg.silent === true }) })
        .then((r) => r.json()).catch(() => ({ status: "unavailable" }));
      // عدّاد يومي للرسائل التي انتظرت في الخادم، ليرى صاحب التطبيق قربه من الحد المجاني
      if (res.status === "stored" && !res.masked) bumpStat(this.env, this.ctx, { metric: "stored", country: att.country });
      return reply({ type: "chat-sent", to, id: msg.id, status: res.status });
    }
    // تأكيد من المستلم: delivered (وصلت جواله) أو read (قرأها). يحذف الرسائل من طابوره ويبلّغ المرسل.
    if (msg?.type === "chat-ack") {
      const ids = Array.isArray(msg.ids) ? [...new Set(msg.ids.filter((id) => typeof id === "string" && ID_RE.test(id)))].slice(0, 100) : [];
      const state = msg.state === "read" ? "read" : "delivered";
      if (typeof to !== "string" || !ID_RE.test(to) || to === att.id || !ids.length) return;
      for (const id of ids) this.queueRows("DELETE FROM queue WHERE sender = ? AND id = ? AND kind = 'chat'", to, id);
      await this.env.USER.get(this.env.USER.idFromName(to))
        .fetch("https://user/chat", { method: "POST", body: JSON.stringify({ type: "chat-ack", from: att.id, ids, state }) }).catch(() => {});
      return;
    }
    // المرسل استلم إشعارات الوصول/القراءة التي انتظرته، فتُحذف من طابوره
    if (msg?.type === "chat-ack-got") {
      const ids = Array.isArray(msg.ids) ? msg.ids.filter((id) => typeof id === "string" && ID_RE.test(id)).slice(0, 100) : [];
      if (typeof msg.from !== "string" || !ID_RE.test(msg.from)) return;
      for (const id of ids) this.queueRows("DELETE FROM queue WHERE sender = ? AND id = ? AND kind != 'chat'", msg.from, id);
      return;
    }
    // «يكتب الآن»: يُمرَّر للمتصل فقط ولا يُخزَّن
    if (msg?.type === "typing") {
      if (typeof to !== "string" || !ID_RE.test(to) || to === att.id) return;
      await this.deliver(to, { type: "typing", from: att.id, on: msg.on === true });
      return;
    }
    // بلاغ عن مستخدم مسيء. المحتوى مشفّر بين الجوالين فلا يراه الخادم: المبلِّغ يرفق ما يختاره من نص.
    // يُحفظ آخر 100 بلاغ، ويراها صاحب التطبيق في صفحة التحكم ليوقف الحساب إن لزم.
    if (msg?.type === "report") {
      const reported = msg.id;
      if (typeof reported !== "string" || !ID_RE.test(reported) || reported === att.id) return;
      const now = Date.now();
      this.recentReports = this.recentReports.filter((t) => now - t < 3600000);
      if (this.recentReports.length >= 5) return reply({ type: "report-saved", id: reported });
      this.recentReports.push(now);
      const reason = ["spam", "abuse", "fraud", "other"].includes(msg.reason) ? msg.reason : "other";
      const text = typeof msg.text === "string" ? msg.text.slice(0, 1500) : "";
      await this.env.REPORTS.get(this.env.REPORTS.idFromName("abuse"))
        .fetch("https://reports/add", { method: "POST", body: JSON.stringify({ reporter: att.id, reported, reason, text, country: att.country }) }).catch(() => {});
      return reply({ type: "report-saved", id: reported });
    }
    // «متاح للحديث»: يضيء نصف ساعة ثم ينطفئ وحده. نحفظ وقت الانتهاء فقط.
    if (msg?.type === "available") {
      const until = msg.on === true ? Date.now() + AVAILABLE_MS : 0;
      if (until) await this.ctx.storage.put("availableUntil", until);
      else await this.ctx.storage.delete("availableUntil");
      return reply({ type: "available", until });
    }
    // من مِن هؤلاء متاح الآن؟ التطبيق يسأل عن جهات اتصاله. نجيب ولا نحفظ السؤال ولا المعرّفات.
    if (msg?.type === "presence") {
      const now = Date.now();
      this.recentPresence = this.recentPresence.filter((t) => now - t < 60000);
      if (this.recentPresence.length >= 30) return;
      this.recentPresence.push(now);
      const ids = Array.isArray(msg.ids) ? [...new Set(msg.ids.filter((id) => typeof id === "string" && ID_RE.test(id) && id !== att.id))].slice(0, MAX_PRESENCE) : [];
      const answers = await Promise.all(ids.map((id) => this.env.USER.get(this.env.USER.idFromName(id))
        .fetch("https://user/available?from=" + att.id).then((r) => r.json()).catch(() => ({ until: 0 }))));
      const available = ids.map((id, i) => ({ id, until: Number(answers[i]?.until) || 0 })).filter((entry) => entry.until > now);
      return reply({ type: "presence", available });
    }
    if (!["invite", "decline", "cancel", "hello"].includes(msg?.type)) return;
    if (typeof to !== "string" || !ID_RE.test(to) || to === att.id) return reply({ type: "invite-failed", to, reason: "bad-id" });

    // إضافة متبادلة: من أضافك عبر رابطك يعرّفك بنفسه، فيُحفظ عندك إن كان تطبيقك مفتوحًا
    if (msg.type === "hello") {
      const now = Date.now();
      this.recentInvites = this.recentInvites.filter((t) => now - t < 60000);
      if (this.recentInvites.length >= 10) return;
      this.recentInvites.push(now);
      const name = typeof msg.name === "string" ? msg.name.slice(0, MAX_NAME) : "";
      await this.deliver(to, { type: "hello", from: att.id, name });
      return;
    }

    if (msg.type === "invite") {
      const now = Date.now();
      this.recentInvites = this.recentInvites.filter((t) => now - t < 60000);
      if (this.recentInvites.length >= 10) return reply({ type: "invite-failed", to, reason: "rate-limited" });
      this.recentInvites.push(now);
      const name = typeof msg.name === "string" ? msg.name.slice(0, MAX_NAME) : "";
      const room = randomId();
      const res = await this.deliver(to, { type: "invite", from: att.id, name, room });
      // push: نتيجة محاولة الإشعار إن فشلت ("gone" أو "failed")، للتشخيص
      if (res.delivered) {
        await this.noteTurnRoom(room);
        bumpStat(this.env, this.ctx, { metric: "attempts", country: att.country }); // كل مكالمة جديدة قبلها الخادم
        return reply({ type: "invite-sent", to, room, via: res.via || "socket", push: res.push });
      }
      return reply({ type: "invite-failed", to, reason: res.claimed ? "offline" : "not-found" });
    }
    // رفض من المدعو أو إلغاء من المتصل: يُمرَّر للطرف الآخر إن كان متصلًا
    if (typeof msg.room !== "string" || !ID_RE.test(msg.room)) return;
    const reason = typeof msg.reason === "string" ? msg.reason.slice(0, 20) : undefined;
    await this.deliver(to, { type: msg.type === "decline" ? "declined" : "cancelled", from: att.id, room: msg.room, reason });
  }

  webSocketClose(ws) { try { ws.close(1000, "Bye"); } catch {} }
  webSocketError(ws) { this.webSocketClose(ws); }
}

// يحفظ آخر 100 تقرير فقط في SQLite (متاح في الخطة المجانية). لا عناوين IP في التقارير.
export class Reports extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS reports (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, body TEXT NOT NULL)");
  }
  async fetch(request) {
    const sql = this.ctx.storage.sql;
    if (new URL(request.url).pathname === "/add") {
      sql.exec("INSERT INTO reports (at, body) VALUES (?, ?)", new Date().toISOString(), await request.text());
      sql.exec("DELETE FROM reports WHERE id <= (SELECT MAX(id) - 100 FROM reports)");
      return new Response(null, { status: 204 });
    }
    const rows = sql.exec("SELECT at, body FROM reports ORDER BY id DESC LIMIT 30").toArray();
    return Response.json(rows.map((r) => ({ at: r.at, ...JSON.parse(r.body) })));
  }
}

// غرفة المكالمة: جهازان، وتمرير رسائل التنسيق بينهما.
// للنسخ الجديدة (v=2 في عنوان الغرفة) تضيف: عودة طرف انقطع تنسيقه أثناء مكالمة قائمة (برمز يُسلَّم له عند الدخول)،
// ونتيجة المكالمة للإحصاءات المجمّعة (مرة واحدة لكل غرفة مهما تكررت المحاولات)، وإلغاء بيانات الترحيل عند انتهائها.
// النسخ الأقدم لا يتغير معها شيء.
const ROOM_GRACE_MS = 20000;  // مهلة عودة طرف انقطع تنسيقه والمكالمة قائمة، قبل إبلاغ الآخر بمغادرته
const ROOM_SETUP_MS = 12000;  // المهلة نفسها قبل تأسيس الاتصال: أقصر، لأن الطرف الآخر ينتظر أمام الشاشة
const ROOM_FINAL_MS = 90000;  // بعد فراغ الغرفة: تُحسب النتيجة وتُلغى بيانات الترحيل
const PLATFORMS = ["ios", "android", "web"];
const NETS = ["wifi", "cell", "other"];

// حال الطرف الآخر إن تغيّرت وهذا الطرف غائب أيضًا: آخرها يصله عند عودته، فلا ينتظر من عاد أو غادر
function noteMissed(left, role, type) {
  const other = left[role === "host" ? "guest" : "host"];
  if (other) other.missed = type;
  return Boolean(other);
}

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    // نبضات الإبقاء على الاتصال يرد عليها Cloudflare دون إيقاظ الكائن
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    // المهلتان تُقصَّران في الاختبارات المحلية فقط
    this.graceMs = clampInt(env.ROOM_GRACE_MS, 200, 600000, ROOM_GRACE_MS);
    this.setupMs = Math.min(this.graceMs, ROOM_SETUP_MS);
    this.finalMs = clampInt(env.ROOM_FINAL_MS, 200, 600000, ROOM_FINAL_MS);
  }

  peers() {
    return this.ctx.getWebSockets().filter((ws) => ws.readyState === WebSocket.OPEN && !ws.deserializeAttachment()?.replaced);
  }

  roleOf(ws) {
    return ws.deserializeAttachment()?.role;
  }

  reject(reason) {
    // نقبل الاتصال لحظيًا فقط لنخبر المتصفح بالسبب، لأن المتصفح لا يرى رمز HTTP عند فشل WebSocket
    const [client, server] = Object.values(new WebSocketPair());
    server.accept();
    server.send(JSON.stringify({ type: "rejected", reason }));
    server.close(4000, reason);
    return new Response(null, { status: 101, webSocket: client });
  }

  // يوقظ الكائن بعد مدة، ولا يؤخّر إيقاظًا أقرب
  async wake(ms) {
    const at = Date.now() + ms;
    const current = await this.ctx.storage.getAlarm();
    if (current === null || current > at) await this.ctx.storage.setAlarm(at);
  }

  async fetch(request) {
    const url = new URL(request.url);
    const storage = this.ctx.storage;
    // داخلي من POST /turn: اسم مستخدم مؤقت صدر لهذه الغرفة، يُلغى عند انتهائها
    if (url.pathname === "/turn-issued") {
      const { username } = await request.json();
      const list = (await storage.get("turn")) || [];
      if (typeof username === "string" && username.length <= 200 && list.length < 16) {
        list.push(username);
        await storage.put("turn", list);
      }
      await this.wake(this.finalMs);
      return new Response(null, { status: 204 });
    }

    const role = url.searchParams.get("role");
    const version = url.searchParams.get("v") === "2" ? 2 : 1;
    const token = url.searchParams.get("token") || "";
    const peers = this.peers();
    const roles = peers.map((ws) => this.roleOf(ws));

    const left = (await storage.get("left")) || {}; // من انقطع تنسيقهم وننتظر عودتهم
    const saveLeft = () => Object.keys(left).length ? storage.put("left", left) : storage.delete("left");

    // عودة طرف بالرمز الذي استلمه: يستبدل اتصاله القديم إن بقي معلّقًا، أو يملأ مكانه خلال المهلة
    let resumed = null, missed = null;
    if (version === 2 && ID_RE.test(token)) {
      const same = peers.find((ws) => this.roleOf(ws) === role);
      if (same) {
        const old = same.deserializeAttachment();
        if (old?.token === token) {
          resumed = old;
          same.serializeAttachment({ ...old, replaced: true });
          try { same.close(4002, "replaced"); } catch {}
        }
      } else if (left[role]?.att?.token === token) {
        resumed = left[role].att;
        missed = left[role].missed;
        delete left[role];
        await saveLeft();
      }
    }
    let returned = Boolean(resumed);
    if (!resumed) {
      if (peers.length >= 2) return this.reject("full");
      if (role === "host" && peers.length > 0) return this.reject("in-use");
      if (role === "guest") {
        // المتصل الذي انقطع لحظيًا وننتظر عودته يُعدّ حاضرًا: يدخل المدعو ويعيد إرسال القبول عند peer-back
        if (!roles.includes("host") && !left.host) return this.reject("no-host");
        if (roles.includes("guest")) return this.reject("full");
      }
      if (left[role]) { delete left[role]; await saveLeft(); returned = true; } // دخول جديد يحل محل الغائب، فلا يُبلَّغ بمغادرته لاحقًا
    }

    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server); // Hibernation API: لا رسوم مدة أثناء الخمول
    const platform = url.searchParams.get("platform"), net = url.searchParams.get("net");
    const att = resumed || { role, country: request.headers.get("X-Mawja-Country") || "ZZ", day: riyadhDay(),
      ...(version === 2 ? { v: 2, token: randomId(), platform: PLATFORMS.includes(platform) ? platform : "web", net: NETS.includes(net) ? net : "other" } : {}),
      // setup=1: النسخة تعود إلى الغرفة أيضًا إن انقطع تنسيقها قبل تأسيس الاتصال
      ...(version === 2 && url.searchParams.get("setup") === "1" ? { setup: true } : {}) };
    server.serializeAttachment(att);
    server.send(JSON.stringify({ type: "joined", role, protocol: PROTOCOL, ...(att.token ? { token: att.token } : {}), ...(resumed ? { resumed: true } : {}) }));
    if (missed) server.send(JSON.stringify({ type: missed }));
    if (returned) {
      this.broadcast(server, { type: "peer-back" });
      if (noteMissed(left, role, "peer-back")) await saveLeft();
    } else if (role === "guest") this.broadcast(server, { type: "peer-joined" });
    // انتهت المكالمة أثناء غيابه: يُبلَّغ فور عودته بدل أن ينتظر
    const over = await storage.get("over");
    if (over) server.send(JSON.stringify({ type: over }));
    return new Response(null, { status: 101, webSocket: client });
  }

  broadcast(sender, message) {
    const raw = typeof message === "string" ? message : JSON.stringify(message);
    for (const peer of this.peers()) {
      if (peer !== sender) {
        try { peer.send(raw); } catch {}
      }
    }
  }

  async webSocketMessage(sender, raw) {
    if (typeof raw !== "string" || raw.length > MAX_MESSAGE) return sender.close(1008, "Invalid");
    let msg;
    try { msg = JSON.parse(raw); } catch { return sender.close(1008, "Invalid"); }
    // تقرير من التطبيق عن حال الاتصال (لا يُمرَّر للطرف الآخر): أعداد مجمّعة فقط، بلا عناوين ولا معرّفات
    if (msg?.type === "report") return this.report(msg);
    if (!RELAYED.has(msg?.type)) return;
    if (msg.type === "accept" && this.roleOf(sender) === "guest") {
      const host = this.peers().find((ws) => this.roleOf(ws) === "host");
      const info = host?.deserializeAttachment();
      if (host && info && !info.accepted) {
        host.serializeAttachment({ ...info, accepted: true });
        bumpStat(this.env, this.ctx, { metric: "accepted", country: info.country, day: info.day });
        // نتيجة المكالمة تُتابَع حين يكون المتصل نسخة جديدة ترسل التقارير
        if (info.v === 2) await this.ctx.storage.put("call", { day: info.day, country: info.country, platform: info.platform, net: info.net, at: Date.now() });
      }
    }
    // نهاية المكالمة تخص الغرفة كلها: من يغلق بعدها (المرسل أو المستقبل) لا تُنتظر عودته
    if (msg.type === "end" || msg.type === "no-path" || msg.type === "mic-denied") {
      await this.ctx.storage.put("over", msg.type);
    }
    if (msg.type === "end" || msg.type === "no-path") {
      const call = await this.ctx.storage.get("call");
      if (call && !call.ended) await this.ctx.storage.put("call", { ...call, ended: true, nopath: msg.type === "no-path" });
    }
    this.broadcast(sender, raw);
  }

  // connected: تأسس الاتصال (مرة واحدة مهما أُعيدت المحاولة أو أُعيد بناء المسار). path: تغيّر المسار. dropped: انقطعت بعد نجاحها.
  // مدة التأسيس يحسبها الخادم من لحظة القبول. المكالمة تُعدّ «عبر الترحيل» إن استعملته في أي وقت.
  async report(msg) {
    const call = await this.ctx.storage.get("call");
    if (!call) return;
    const next = { ...call };
    if (msg.event === "connected" && !call.connected) {
      next.connected = true;
      next.ms = Math.max(0, Math.min(120000, Date.now() - call.at));
    }
    if ((msg.event === "connected" || msg.event === "path") && msg.path === "relay") next.relay = true;
    if (msg.event === "dropped" && call.connected) next.dropped = true;
    if (JSON.stringify(next) !== JSON.stringify(call)) await this.ctx.storage.put("call", next);
  }

  async webSocketClose(ws) {
    const att = ws.deserializeAttachment() || {};
    try { ws.close(1000, "Bye"); } catch {}
    if (att.replaced) return; // استُبدل باتصال أحدث من الطرف نفسه
    const others = this.peers().filter((peer) => peer !== ws);
    if (att.v === 2) {
      const storage = this.ctx.storage;
      const call = await storage.get("call");
      const left = (await storage.get("left")) || {};
      const peerIsNew = others.some((peer) => peer.deserializeAttachment()?.v === 2) || Object.keys(left).length > 0;
      const over = await storage.get("over");
      // المكالمة قائمة والصوت لا يمر بالخادم: انقطاع التنسيق لا ينهيها. ننتظر عودة الطرف قبل إبلاغ الآخر.
      // قبل تأسيس الاتصال ننتظر من يعرف كيف يعود (setup). النسخ الأقدم تنهي المكالمة عندها، فيُبلَّغ الآخر فورًا.
      const wait = over || call?.ended ? 0 : call?.connected ? (peerIsNew ? this.graceMs : 0) : att.setup ? this.setupMs : 0;
      if (wait) {
        left[att.role] = { att, until: Date.now() + wait };
        noteMissed(left, att.role, "peer-away");
        await storage.put("left", left);
        this.broadcast(ws, { type: "peer-away" });
        return this.wake(wait);
      }
      if (call?.connected && !call.ended) await storage.put("call", { ...call, dropped: true });
    }
    this.broadcast(ws, { type: "peer-left" });
    if (!others.length) await this.wake(this.finalMs);
  }

  webSocketError(ws) {
    return this.webSocketClose(ws);
  }

  async alarm() {
    const storage = this.ctx.storage;
    const now = Date.now();
    const left = (await storage.get("left")) || {};
    let expired = false;
    for (const role of Object.keys(left)) {
      if (now >= left[role].until - 50) { delete left[role]; noteMissed(left, role, "peer-left"); expired = true; }
    }
    if (expired) {
      if (Object.keys(left).length) await storage.put("left", left); else await storage.delete("left");
      const call = await storage.get("call");
      if (call?.connected && !call.ended) await storage.put("call", { ...call, dropped: true }); // لم تتأسس بعد: تُحسب «فشلت» لا «انقطعت»
      this.broadcast(null, { type: "peer-left" });
    }
    const pending = Object.values(left).map((entry) => entry.until);
    if (pending.length) return storage.setAlarm(Math.min(...pending));
    if (this.peers().length) return; // ما زال أحدهما هنا: الحساب عند فراغ الغرفة
    // الغرفة فارغة: نتيجة المكالمة للإحصاءات، وإلغاء بيانات الترحيل، ثم لا يبقى للغرفة أثر
    const call = await storage.get("call");
    if (call) {
      const outcome = call.connected ? (call.relay ? "relay" : "direct") : call.nopath ? "failed" : call.ended ? "aborted" : "failed";
      await statsStub(this.env).fetch("https://stats/conn", { method: "POST", body: JSON.stringify({ day: call.day, country: call.country,
        platform: call.platform, net: call.net, outcome, ms: call.connected ? call.ms || 0 : 0, dropped: Boolean(call.dropped) }) }).catch(() => {});
    }
    const usernames = (await storage.get("turn")) || [];
    await Promise.all(usernames.map((username) => revokeTurn(this.env, username)));
    await storage.deleteAll();
  }
}
