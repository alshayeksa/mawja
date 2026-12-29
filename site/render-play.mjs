// يرسم رسوم Google Play: أيقونة 512×512، وصورة العرض 1024×500، وسبع صور شاشة 1080×1920 (9:16) لكل لغة.
// الشاشات من site/render-shots.mjs بنصوص تطبيق أندرويد، وهي رسم مطابق للتصميم لا لقطات من جهاز.
// التشغيل: node site/render-play.mjs   (يحتاج Chrome؛ المسار في CHROME_PATH إن اختلف)
import { chromium } from "playwright-core";
import { mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { home2, chat, appearance, call, video, add, invite, ribbon } from "./render-shots.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "store/google-play");
const font = (w) => readFileSync(join(root, `ios/Mawja/Fonts/Tajawal-${w}.ttf`)).toString("base64");
const fonts = [["Regular", 400], ["Medium", 500], ["Bold", 700]]
  .map(([n, w]) => `@font-face{font-family:Tajawal;font-weight:${w};src:url(data:font/ttf;base64,${font(n)})}`).join("");
const icon = readFileSync(join(root, "brand/mawja-icon-1024.png")).toString("base64");
const BG = "radial-gradient(130% 55% at 50% 0%,#0B2A20 0%,#04100C 55%,#020504 100%)";

const slides = {
  ar: [
    ["home", "اتصل بمن تحب بضغطة واحدة", "صوت وفيديو، بلا رقم جوال وبلا تسجيل"],
    ["video", "شاهد من تحب أثناء المكالمة", "تبدأ المكالمة صوتية، ولا تعمل كاميرتك إلا بضغطتك"],
    ["chat", "محادثات لا يقرؤها أحد غيركما", "مشفّرة بين الجوالين، حتى نحن لا نستطيع قراءتها"],
    ["appearance", "موجة بلونك", "ستة ألوان، ووضع داكن أو فاتح"],
    ["add", "أضف صديقك برابط", "يضغط رابطك فيُضاف كل منكما عند الآخر"],
    ["call", "صوتك يصل مباشرة", "مشفّر بين الجوالين، فلا يسمعه أحد غيركما"],
    ["invite", "ادعُ صديقك برابط أو رمز QR", "شاركه بأي تطبيق مراسلة، أو دعه يمسح الرمز"],
  ],
  en: [
    ["home", "Call the people you love in one tap", "Voice and video. No phone number, no sign-up"],
    ["video", "See them while you talk", "Every call starts as audio. Your camera only turns on when you tap it"],
    ["chat", "Chats no one else can read", "Encrypted between the two phones. Not even we can read them"],
    ["appearance", "Mawja in your color", "Six colors, with dark or light mode"],
    ["add", "Add a friend with a link", "They tap your link and you are both added"],
    ["call", "Your voice, delivered directly", "Encrypted, so only the two of you can hear it"],
    ["invite", "Invite a friend with a link or QR code", "Share it in any messaging app, or let them scan it"],
  ],
};
const screens = { home: home2, chat, appearance, call, video, add, invite: (lang) => invite(lang, "android") };

// صورة شاشة 9:16: العنوان في الأعلى، والجوال يُصغَّر ليملأ ما بقي
const W = 360, H = 640, SCALE = 3;
function slide(lang, [name, title, sub]) {
  return `<div id="slide" dir="${lang === "ar" ? "rtl" : "ltr"}" style="width:${W}px;height:${H}px;position:relative;overflow:hidden;color:#fff;background:${BG};display:flex;flex-direction:column;align-items:center">
    <div id="heading" style="padding:34px 24px 0;text-align:center">
      <div style="font-size:25px;font-weight:700;line-height:1.3">${title}</div>
      <div style="font-size:14px;color:rgba(255,255,255,.62);margin-top:6px;line-height:1.5;text-wrap:balance">${sub}</div>
    </div>
    <div id="room" style="flex:1;width:100%;position:relative">
      <div id="phone" style="position:absolute;top:14px;left:50%;transform-origin:top center;filter:drop-shadow(0 0 34px rgba(47,235,160,.22))">${screens[name](lang)}</div>
    </div>
  </div>`;
}

// صورة العرض (Feature graphic) 1024×500
function feature(lang) {
  const ar = lang === "ar";
  return `<div id="slide" dir="${ar ? "rtl" : "ltr"}" style="width:1024px;height:500px;position:relative;overflow:hidden;color:#fff;background:radial-gradient(90% 120% at ${ar ? "80%" : "20%"} 50%,#0B2A20 0%,#04100C 55%,#020504 100%)">
    <div style="position:absolute;top:255px;left:0">${ribbon(1024, 220, !ar, "fg")}</div>
    <div style="position:absolute;top:92px;${ar ? "right" : "left"}:80px;display:flex;align-items:center;gap:30px">
      <img src="data:image/png;base64,${icon}" style="width:150px;height:150px;border-radius:34px;box-shadow:0 0 50px rgba(79,240,176,.35)">
      <div>
        <div style="font-size:84px;font-weight:700;line-height:1">${ar ? "موجة" : "Mawja"}</div>
        <div style="font-size:34px;font-weight:500;color:#4FF0B0;margin-top:14px">${ar ? "صوتك يصل مباشرة" : "Your voice, delivered directly"}</div>
      </div>
    </div>
  </div>`;
}

const exe = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const browser = await chromium.launch({ executablePath: exe, headless: true });
const style = `<style>${fonts}body{margin:0;background:#020504;font-family:Tajawal,sans-serif}</style>`;

const shotPage = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: SCALE });
for (const lang of ["ar", "en"]) {
  mkdirSync(join(out, "screenshots", lang), { recursive: true });
  let index = 1;
  for (const item of slides[lang]) {
    await shotPage.setContent(style + slide(lang, item));
    await shotPage.evaluate(() => document.fonts.ready);
    // الإطار 338×698: يُصغَّر ليدخل في المساحة الباقية تحت العنوان
    await shotPage.evaluate(() => {
      const room = document.getElementById("room").getBoundingClientRect();
      const phone = document.getElementById("phone");
      const scale = Math.min((room.height - 14) / 698, (room.width - 40) / 338);
      phone.style.transform = `translateX(-50%) scale(${scale})`;
    });
    await shotPage.locator("#slide").screenshot({ path: join(out, "screenshots", lang, `${index}-${item[0]}.png`) });
    index++;
  }
}

const featurePage = await browser.newPage({ viewport: { width: 1024, height: 500 }, deviceScaleFactor: 1 });
for (const lang of ["ar", "en"]) {
  await featurePage.setContent(style + feature(lang));
  await featurePage.evaluate(() => document.fonts.ready);
  await featurePage.locator("#slide").screenshot({ path: join(out, `feature-graphic-${lang}.png`) });
}
// صور الأجهزة القابلة للطي: الشاشتان المفتوحتان (الرئيسية والمحادثة جنبًا إلى جنب)، والشاشة الخارجية
const FOLD = [["1-unfolded-1x1", 1536, 1536, 2], ["2-unfolded-4x3", 1600, 1200, 2], ["3-outer-folded-10x16", 1200, 1920, 1]];
for (const [name, w, h, panes] of FOLD) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  const edge = Math.round(h * 0.036), pw = (w - edge * 2 - 32 - (panes - 1) * 22) / panes, ph = h - edge * 2 - 32;
  const k = Math.min(pw / 320, ph / 680);
  const pane = (html) => `<div style="width:${pw}px;height:${ph}px;border-radius:18px;overflow:hidden;background:radial-gradient(120% 60% at 50% 0%,#06140F 0%,#020504 60%);display:flex;justify-content:center"><div style="zoom:${k};height:680px">${html}</div></div>`;
  for (const lang of ["ar", "en"]) {
    mkdirSync(join(out, "screenshots/foldable", lang), { recursive: true });
    const screensOf = panes === 2 ? [home2(lang), chat(lang)] : [home2(lang)];
    await page.setContent(`${style}<style>#shot{border:0!important;border-radius:0!important}</style><div id="slide" dir="${lang === "ar" ? "rtl" : "ltr"}" style="width:${w}px;height:${h}px;background:#06140F;display:flex;align-items:center;justify-content:center">
      <div style="display:flex;gap:22px;padding:10px;border:6px solid #22352E;border-radius:56px;background:#0E1A16">${screensOf.map(pane).join("")}</div></div>`);
    await page.evaluate(() => document.fonts.ready);
    await page.locator("#slide").screenshot({ path: join(out, "screenshots/foldable", lang, `${name}.png`) });
  }
  await page.close();
}
await browser.close();
console.log("Google Play graphics rendered to", out);
