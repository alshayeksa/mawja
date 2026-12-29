// يرسم صور المتجر (App Store) بمقاس 1290×2796: عنوان تسويقي فوق شاشة من التطبيق
// (الرئيسية، المحادثة، المظهر، الودجت، المكالمة، الفيديو، الإضافة، الدعوة).
// الشاشات نفسها من site/render-shots.mjs، وهي رسم مطابق لتصميم التطبيق لا لقطات من جهاز حقيقي.
// التشغيل: node site/render-store.mjs   (يحتاج Chrome؛ المسار في CHROME_PATH إن اختلف)
import { chromium } from "playwright-core";
import { mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { home2, widgets, call, video, add, invite, chat, appearance } from "./render-shots.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "store/app-store/screenshots");
const font = (w) => readFileSync(join(root, `ios/Mawja/Fonts/Tajawal-${w}.ttf`)).toString("base64");
const fonts = [["Regular", 400], ["Medium", 500], ["Bold", 700]]
  .map(([n, w]) => `@font-face{font-family:Tajawal;font-weight:${w};src:url(data:font/ttf;base64,${font(n)})}`).join("");

// مقاس آيفون 6.9 بوصة المقبول في App Store: 430×932 نقطة × 3
const W = 430, H = 932, SCALE = 3;

const slides = {
  ar: [
    ["home", "اتصل بمن تحب\nبضغطة واحدة", "صوت وفيديو، بلا رقم جوال وبلا تسجيل"],
    ["video", "شاهد من تحب\nأثناء المكالمة", "تبدأ المكالمة صوتية، ولا تعمل كاميرتك إلا بضغطتك"],
    ["chat", "محادثات لا يقرؤها\nأحد غيركما", "مشفّرة بين الجوالين، حتى نحن لا نستطيع قراءتها"],
    ["appearance", "موجة بلونك", "ستة ألوان، ووضع داكن أو فاتح"],
    ["widget", "اتصل من الشاشة الرئيسية", "ودجت موجة يتصل بمن تختار بضغطة"],
    ["call", "صوتك يصل مباشرة", "مشفّر بين الجوالين، فلا يسمعه أحد غيركما"],
    ["add", "أضف صديقك برابط", "يضغط رابطك فيُضاف كل منكما عند الآخر"],
    ["invite", "ادعُ صديقك\nبرابط أو رمز QR", "شاركه بأي تطبيق مراسلة، أو دعه يمسح الرمز"],
  ],
  en: [
    ["home", "Call the people you love\nin one tap", "Voice and video. No phone number, no sign-up"],
    ["video", "See them while you talk", "Every call starts as audio. Your camera only turns on when you tap it"],
    ["chat", "Chats no one else\ncan read", "Encrypted between the two phones. Not even we can read them"],
    ["appearance", "Mawja in your color", "Six colors, with dark or light mode"],
    ["widget", "Call from your Home Screen", "The Mawja widget calls the people you choose in one tap"],
    ["call", "Your voice,\ndelivered directly", "Encrypted, so only the two of you can hear it"],
    ["add", "Add a friend with a link", "They tap your link and you are both added"],
    ["invite", "Invite a friend\nwith a link or QR code", "Share it in any messaging app, or let them scan it"],
  ],
};

const iconData = "data:image/png;base64," + readFileSync(join(root, "brand/mawja-icon-1024.png")).toString("base64");
const screens = { home: home2, chat, appearance, widget: (lang) => widgets(lang, iconData), call, video, add, invite };

function slide(lang, [name, title, sub]) {
  const dir = lang === "ar" ? "rtl" : "ltr";
  const heading = `
    <div style="position:relative;padding:74px 30px 0;text-align:center">
      <div style="font-size:35px;font-weight:700;line-height:1.3;white-space:pre-line">${title}</div>
      ${sub ? `<div style="font-size:17px;color:rgba(255,255,255,.62);margin-top:10px;line-height:1.5;text-wrap:balance">${sub}</div>` : ""}
    </div>`;
  // كل صورة شاشة من التطبيق نفسه تحت العنوان
  const body = `<div style="position:absolute;top:${sub ? 232 : 200}px;left:0;right:0;display:flex;justify-content:center;filter:drop-shadow(0 0 46px rgba(47,235,160,.22))">${screens[name](lang)}</div>`;
  return `<div id="slide" dir="${dir}" style="width:${W}px;height:${H}px;position:relative;overflow:hidden;color:#fff;background:radial-gradient(130% 55% at 50% 0%,#0B2A20 0%,#04100C 55%,#020504 100%)">${heading}${body}</div>`;
}

// مقاسان تطلبهما Apple: 6.9 بوصة (1290×2796) و 6.1/6.3 بوصة (1179×2556). الشريحة نفسها تُصغَّر للمقاس الثاني.
const SIZES = [
  { dir: "", w: W, h: H },
  { dir: "iphone-6.1-6.3", w: 393, h: 852 },
];

const exe = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const browser = await chromium.launch({ executablePath: exe, headless: true });
for (const size of SIZES) {
  const page = await browser.newPage({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: SCALE });
  const zoom = size.w / W;
  for (const lang of ["ar", "en"]) {
    const folder = join(out, size.dir, lang);
    mkdirSync(folder, { recursive: true });
    let index = 1;
    for (const item of slides[lang]) {
      await page.setContent(`<style>${fonts}body{margin:0;background:#020504;font-family:Tajawal,sans-serif}</style>
        <div id="frame" style="width:${size.w}px;height:${size.h}px;overflow:hidden;background:#020504"><div style="zoom:${zoom}">${slide(lang, item)}</div></div>`);
      await page.evaluate(() => document.fonts.ready);
      await page.locator("#frame").screenshot({ path: join(folder, `${index}-${item[0]}.png`) });
      index++;
    }
  }
  await page.close();
}
await browser.close();
console.log("store screenshots rendered to", out);
