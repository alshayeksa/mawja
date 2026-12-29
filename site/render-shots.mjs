// يرسم صور شاشات توضيحية للموقع (ليست لقطات من جهاز حقيقي) ويحفظها في public/assets/shots
// التشغيل: node site/render-shots.mjs   (يحتاج Chrome؛ المسار في CHROME_PATH إن اختلف)
import { chromium } from "playwright-core";
import { mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "public/assets/shots");
mkdirSync(out, { recursive: true });
const font = (w) => readFileSync(join(root, `ios/Mawja/Fonts/Tajawal-${w}.ttf`)).toString("base64");
const fonts = [["Regular", 400], ["Medium", 500], ["Bold", 700]]
  .map(([n, w]) => `@font-face{font-family:Tajawal;font-weight:${w};src:url(data:font/ttf;base64,${font(n)})}`).join("");

const P = {
  phone: "M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z",
  plus: "M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z",
  info: "M11 17h2v-6h-2v6zm1-15C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8zM11 9h2V7h-2v2z",
  people: "M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z",
  clock: "M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67z",
  globe: "M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zm6.93 6h-2.95c-.32-1.25-.78-2.45-1.38-3.56 1.84.63 3.37 1.91 4.33 3.56zM12 4.04c.83 1.2 1.48 2.53 1.91 3.96h-3.82c.43-1.43 1.08-2.76 1.91-3.96zM4.26 14C4.1 13.36 4 12.69 4 12s.1-1.36.26-2h3.38c-.08.66-.14 1.32-.14 2 0 .68.06 1.34.14 2H4.26zm.82 2h2.95c.32 1.25.78 2.45 1.38 3.56-1.84-.63-3.37-1.9-4.33-3.56zm2.95-8H5.08c.96-1.66 2.49-2.93 4.33-3.56C8.81 5.55 8.35 6.75 8.03 8zM12 19.96c-.83-1.2-1.48-2.53-1.91-3.96h3.82c-.43 1.43-1.08 2.76-1.91 3.96zM14.34 14H9.66c-.09-.66-.16-1.32-.16-2 0-.68.07-1.35.16-2h4.68c.09.65.16 1.32.16 2 0 .68-.07 1.34-.16 2zm.25 5.56c.6-1.11 1.06-2.31 1.38-3.56h2.95c-.96 1.65-2.49 2.93-4.33 3.56zM16.36 14c.08-.66.14-1.32.14-2 0-.68-.06-1.34-.14-2h3.38c.16.64.26 1.31.26 2s-.1 1.36-.26 2h-3.38z",
  mic: "M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3zm5.3-3c0 3-2.54 5.1-5.3 5.1S6.7 14 6.7 11H5c0 3.41 2.72 6.23 6 6.72V21h2v-3.28c3.28-.48 6-3.3 6-6.72h-1.7z",
  share: "M16 5l-1.42 1.42-1.59-1.59V16h-1.98V4.83L9.42 6.42 8 5l4-4 4 4zm4 5v11c0 1.1-.9 2-2 2H6c-1.11 0-2-.9-2-2V10c0-1.11.89-2 2-2h3v2H6v11h12V10h-3V8h3c1.1 0 2 .89 2 2z",
  copy: "M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z",
  speaker: "M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z",
};
const ic = (name, size, color, rotate = 0) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" style="flex:none;transform:rotate(${rotate}deg)"><path d="${P[name]}" fill="${color}"/></svg>`;
const MINT = "#4FF0B0", EDGE = "rgba(110,255,190,.22)", SUB = "rgba(255,255,255,.55)", INK = "#04241A";
const glass = `background:rgba(255,255,255,.055);border:1px solid ${EDGE}`;

export function ribbon(w, h, mirror, id = "rg") {
  const lines = [];
  const N = 30;
  for (let i = 0; i < N; i++) {
    const k = i / (N - 1) - 0.5;
    let d = "";
    for (let x = -10; x <= w + 10; x += 6) {
      const t = (mirror ? w - x : x) / w;
      const center = h * 0.5 + h * 0.26 * Math.sin(t * Math.PI * 2 * 0.95 + 0.4) - h * 0.06 * t;
      const spread = h * 0.3 * Math.sin(t * Math.PI * 2 * 0.72 + 1.15) * (0.75 + 0.25 * Math.cos(t * 5));
      d += (d ? " L" : "M") + x.toFixed(1) + " " + (center + k * spread + k * k * 14).toFixed(1);
    }
    lines.push(d);
  }
  const paths = (width, opacity) => lines.map((d) => `<path d="${d}" fill="none" stroke="url(#${id})" stroke-width="${width}" opacity="${opacity}"/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" style="display:block">
    <defs>
      <linearGradient id="${id}" x1="${mirror ? 1 : 0}" y1="0" x2="${mirror ? 0 : 1}" y2="0">
        <stop offset="0" stop-color="#1FD38E"/><stop offset=".42" stop-color="#7BFFC9"/><stop offset=".55" stop-color="#F2FFF9"/><stop offset=".68" stop-color="#5BF0B4"/><stop offset="1" stop-color="#17B57A"/>
      </linearGradient>
      <filter id="${id}-glow" x="-20%" y="-40%" width="140%" height="180%"><feGaussianBlur stdDeviation="7"/></filter>
    </defs>
    <g filter="url(#${id}-glow)">${paths(1.6, 0.13)}</g>
    <g>${paths(0.5, 0.55)}</g>
  </svg>`;
}

const T = {
  ar: { dir: "rtl", other: "English", title: "موجة", ready: "جاهز لاستقبال المكالمات", contacts: "جهات الاتصال", chats: "المحادثات", recents: "الأخيرة", camera: "الكاميرا", cameraOff: "إيقاف الكاميرا",
        rows: [["خ", "#1E8E6C", "خالد", "مكالمة صادرة · قبل ٢٥ دقيقة"], ["ن", "#B07A3F", "نورة", "مكالمة فائتة · أمس"], ["ع", "#5B4B8A", "عبدالله", "أضافك عبر رابطك"]],
        peer: "خالد", direct: "اتصال مباشر بين الجوالين", mute: "كتم", speaker: "مكبّر الصوت", end: "إنهاء",
        inviter: "محمد", invites: "يدعوك للتواصل عبر موجة.", shown: "ستظهر عنده باسمك «خالد».", add: "إضافة", later: "ليس الآن",
        inviteTitle: "دعوة صديق", done: "تم", nameLabel: "اسمك كما يظهر لأصدقائك", myName: "خالد", share: "مشاركة رابط الدعوة", copy: "نسخ الرابط",
        inviteNote: "من يضغط الرابط يُضاف عندك وتُضاف عنده، ثم يكون الاتصال بضغطة واحدة.", scan: "أو امسح الرمز بكاميرا الآيفون الآخر" },
  en: { dir: "ltr", other: "العربية", title: "Mawja", ready: "Ready to receive calls", contacts: "Contacts", chats: "Chats", recents: "Recents", camera: "Camera", cameraOff: "Camera off",
        rows: [["K", "#1E8E6C", "Khalid", "Outgoing call · 25 min ago"], ["N", "#B07A3F", "Noura", "Missed call · Yesterday"], ["A", "#5B4B8A", "Abdullah", "Added you via your link"]],
        peer: "Khalid", direct: "Direct phone-to-phone connection", mute: "Mute", speaker: "Speaker", end: "End",
        inviter: "Mohammed", invites: "invites you to connect on Mawja.", shown: "You will appear to them as “Khalid”.", add: "Add", later: "Not now",
        inviteTitle: "Invite a friend", done: "Done", nameLabel: "Your name as friends will see it", myName: "Khalid", share: "Share invite link", copy: "Copy link",
        inviteNote: "Whoever taps the link is added to your contacts and you to theirs. After that, calling takes one tap.", scan: "Or scan this code with the other iPhone's camera" },
};

const statusBar = `<div style="position:relative;height:44px;display:flex;align-items:center;justify-content:space-between;padding:0 26px;font-size:14px;font-weight:500;direction:ltr"><span>9:41</span><span style="letter-spacing:2px">●●● ▮</span></div>`;
const frame = (t, inner) => `<div id="shot" dir="${t.dir}" style="width:320px;height:680px;border-radius:46px;background:radial-gradient(120% 60% at 50% 0%,#06140F 0%,#020504 60%);overflow:hidden;border:9px solid #1b1f1e;box-sizing:content-box;position:relative;color:#fff">${inner}</div>`;

// ---------- الشاشة الرئيسية: المفضّلة، زر جهات الاتصال الزجاجي، «متاح للحديث»، وترس الإعدادات ----------
Object.assign(P, {
  chevron: "M15.41 7.41L14 6l-6 6 6 6 1.41-1.41L10.83 12z",
  star: "M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z",
  chat: "M21 6h-2v9H6v2c0 .55.45 1 1 1h11l4 4V7c0-.55-.45-1-1-1zm-4 6V3c0-.55-.45-1-1-1H3c-.55 0-1 .45-1 1v14l4-4h10c.55 0 1-.45 1-1z",
  video: "M17 10.5V7c0-.55-.45-1-1-1H4c-.55 0-1 .45-1 1v10c0 .55.45 1 1 1h12c.55 0 1-.45 1-1v-3.5l4 4v-11l-4 4z",
  videoOff: "M21 6.5l-4 4V7c0-.55-.45-1-1-1H9.82L21 17.18V6.5zM3.27 2L2 3.27 4.73 6H4c-.55 0-1 .45-1 1v10c0 .55.45 1 1 1h12c.21 0 .39-.08.54-.18L19.73 21 21 19.73 3.27 2z",
  flip: "M20 5h-3.17L15 3H9L7.17 5H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm-8 13c-2.76 0-5-2.24-5-5H5l2.5-2.5L10 13H8c0 2.21 1.79 4 4 4 .58 0 1.13-.13 1.62-.35l.74.74c-.71.37-1.51.61-2.36.61zm4.5-2.5L14 13h2c0-2.21-1.79-4-4-4-.58 0-1.13.13-1.62.35l-.74-.73C10.35 8.24 11.15 8 12 8c2.76 0 5 2.24 5 5h2l-2.5 2.5z",
  gear: "M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z",
});
const T2 = {
  ar: { favorites: "المفضّلة", people: [["خ", "#1E8E6C", "خالد"], ["ن", "#B07A3F", "نورة"], ["ع", "#5B4B8A", "عبدالله"], ["س", "#4D7FB5", "سارة"]],
        others: [["م", "#BD616E"], ["ف", "#3F94A0"], ["ر", "#5B4B8A"]], count: "٩ أشخاص", available: "متاح للحديث", half: "لنصف ساعة", now: "متاح الآن",
        mawja: "موجة", latin: "MAWJA", widgetNames: ["خالد", "نورة", "عبدالله", "سارة"] },
  en: { favorites: "Favorites", people: [["K", "#1E8E6C", "Khalid"], ["N", "#B07A3F", "Noura"], ["A", "#5B4B8A", "Abdullah"], ["S", "#4D7FB5", "Sarah"]],
        others: [["M", "#BD616E"], ["F", "#3F94A0"], ["R", "#5B4B8A"]], count: "9 people", available: "Available to talk", half: "For half an hour", now: "Available",
        mawja: "Mawja", latin: "موجة", widgetNames: ["Khalid", "Noura", "Abdullah", "Sarah"] },
};
const callBadge = (size) => `<span style="position:absolute;bottom:-3px;inset-inline-end:-3px;width:${size}px;height:${size}px;border-radius:50%;background:linear-gradient(180deg,#4FF0B0,#22B085);display:flex;align-items:center;justify-content:center;border:2px solid #04100C;box-sizing:border-box">${ic("phone", size * 0.5, INK)}</span>`;
const premium = (inner) => `<div style="border-radius:26px;padding:1px;background:linear-gradient(135deg,rgba(123,255,201,.75),rgba(79,240,176,.12) 38%,rgba(79,240,176,.08) 62%,rgba(123,255,201,.5));box-shadow:0 8px 30px rgba(31,211,142,.16)">
    <div style="position:relative;overflow:hidden;border-radius:25px;padding:11px 16px;display:flex;align-items:center;gap:14px;background:linear-gradient(160deg,rgba(22,44,36,.96),rgba(7,16,13,.96))">
      <div style="position:absolute;top:0;left:0;right:0;height:50%;background:linear-gradient(180deg,rgba(255,255,255,.07),rgba(255,255,255,0))"></div>${inner}
    </div></div>`;

export function home2(lang) {
  const t = T[lang], u = T2[lang];
  const tab = (name, label, active) => `<div style="display:flex;flex-direction:column;align-items:center;gap:2px;padding:7px 11px;border-radius:26px;font-size:11px;white-space:nowrap;color:${active ? "#fff" : "rgba(255,255,255,.6)"};${active ? "background:linear-gradient(180deg,rgba(31,211,142,.55),rgba(11,79,61,.75));box-shadow:0 0 18px rgba(31,211,142,.35)" : ""}">${ic(name, 22, active ? "#fff" : "rgba(170,230,205,.8)")}${label}</div>`;
  const gear = `<svg width="19" height="19" viewBox="0 0 24 24" style="flex:none;filter:drop-shadow(0 0 5px rgba(79,240,176,.75))"><defs><linearGradient id="gear-${lang}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#C6FFE6"/><stop offset=".5" stop-color="#4FF0B0"/><stop offset="1" stop-color="#22B085"/></linearGradient></defs><path d="${P.gear}" fill="url(#gear-${lang})"/></svg>`;
  const divider = `<span style="width:1px;height:16px;background:rgba(255,255,255,.2)"></span>`;
  const cell = ([letter, bg, name], i) => {
    const available = i === 1;
    return `<div style="flex:1;min-width:0;display:flex;flex-direction:column;align-items:center;gap:${available ? 3 : 6}px">
      <div style="position:relative;width:58px;height:58px;border-radius:50%;background:${bg};display:flex;align-items:center;justify-content:center;font-size:24px;font-weight:500;${available ? `box-shadow:0 0 0 3px #04100C,0 0 0 5.5px ${MINT},0 0 20px 6px rgba(79,240,176,.5)` : "box-shadow:0 0 16px rgba(47,235,160,.18)"}">${letter}${callBadge(22)}</div>
      <div style="font-size:13px;font-weight:500;white-space:nowrap;margin-top:${available ? 5 : 0}px">${name}</div>
      ${available ? `<div style="font-size:10.5px;font-weight:700;color:${MINT};line-height:1">${u.now}</div>` : ""}
    </div>`;
  };
  const stack = u.others.map(([letter, bg], i) => `<span style="width:30px;height:30px;border-radius:50%;background:${bg};display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:500;border:2px solid #0A1612;margin-inline-start:${i ? -12 : 0}px;position:relative;z-index:${3 - i}">${letter}</span>`).join("");
  const text = (title, sub) => `<div style="position:relative;flex:1;min-width:0"><div style="font-size:17px;font-weight:700;white-space:nowrap">${title}</div><div style="font-size:12px;color:${SUB};white-space:nowrap">${sub}</div></div>`;
  return frame(t, `
    <div style="position:absolute;top:148px;left:0">${ribbon(320, 150, lang === "en", "rg2")}</div>
    ${statusBar}
    <div style="position:relative;display:flex;align-items:center;justify-content:flex-end;padding:4px 12px 0">
      <div style="display:flex;align-items:center;gap:8px;padding:7px 10px;border-radius:24px;${glass}">${ic("info", 19, MINT)}${divider}${gear}${divider}<span style="display:flex;align-items:center;gap:4px;font-size:12px;font-weight:500;color:${MINT};white-space:nowrap">${ic("globe", 17, MINT)}${t.other}</span></div>
    </div>
    <div style="position:relative;padding:4px 20px 0">
      <div style="font-size:46px;font-weight:700;line-height:1.15">${t.title}</div>
      <div style="display:flex;align-items:center;gap:7px;font-size:14px;color:${MINT}"><span style="width:8px;height:8px;border-radius:50%;background:${MINT};box-shadow:0 0 8px ${MINT}"></span>${t.ready}</div>
    </div>
    <div style="position:relative;padding:112px 14px 0">
      <div style="display:flex;align-items:center;gap:6px;font-size:15px;font-weight:700;color:${SUB};padding:0 6px 10px">${ic("star", 14, MINT)}${u.favorites}</div>
      <div style="display:flex;gap:4px;padding:0 2px">${u.people.map(cell).join("")}</div>
      <div style="margin-top:14px">${premium(`<div style="position:relative;display:flex;align-items:center">${stack}</div>${text(t.contacts, u.count)}<div style="position:relative;width:34px;height:34px;border-radius:50%;background:rgba(79,240,176,.12);border:1px solid ${EDGE};display:flex;align-items:center;justify-content:center">${ic("chevron", 20, MINT, lang === "en" ? 180 : 0)}</div>`)}</div>
      <div style="margin-top:10px">${premium(`<span style="position:relative;width:66px;display:flex;justify-content:center"><span style="width:38px;height:38px;border-radius:50%;background:rgba(79,240,176,.10);border:1px solid ${EDGE};box-sizing:border-box;display:flex;align-items:center;justify-content:center"><span style="width:13px;height:13px;border-radius:50%;border:1.5px solid ${MINT};box-sizing:border-box"></span></span></span>${text(u.available, u.half)}<div style="position:relative;width:34px;height:34px;display:flex;align-items:center;justify-content:center">${ic("info", 22, "rgba(255,255,255,.5)")}</div>`)}</div>
    </div>
    <div style="position:absolute;bottom:22px;left:0;right:0;display:flex;justify-content:center;align-items:center;gap:10px">
      <div style="width:58px;height:58px;flex:none;border-radius:50%;display:flex;align-items:center;justify-content:center;background:radial-gradient(circle at 35% 30%,#7BFFC9 0%,#1FD38E 38%,#0B6B4E 100%);border:1px solid rgba(190,255,225,.7);box-shadow:0 0 22px rgba(47,235,160,.55)">${ic("plus", 30, INK)}</div>
      <div style="display:flex;gap:2px;padding:6px;border-radius:34px;background:rgba(20,30,27,.92);border:1px solid ${EDGE}">${tab("people", t.contacts, true)}${tab("chat", t.chats, false)}${tab("clock", t.recents, false)}</div>
    </div>`);
}

// ودجت موجة على شاشة الآيفون الرئيسية: المتوسط (أربعة أشخاص) والصغير (شخص واحد). الخلفية والأيقونات عامة بلا علامات.
export function widgets(lang, iconData) {
  const t = T[lang], u = T2[lang];
  const WBG = "radial-gradient(120% 90% at 50% 0%,#0B2A20 0%,#04100C 60%,#020504 100%)";
  const logo = (size) => `<img src="${iconData}" style="width:${size}px;height:${size}px;border-radius:${size * 0.2237}px;display:block">`;
  const avatar = ([letter, bg], size, badge) => `<div style="position:relative;width:${size}px;height:${size}px;border-radius:50%;background:${bg};display:flex;align-items:center;justify-content:center;font-size:${size * 0.42}px;font-weight:500;flex:none">${letter}${callBadge(badge)}</div>`;
  const cell = (p) => `<div style="flex:1;min-width:0;display:flex;flex-direction:column;align-items:center;gap:6px">${avatar(p, 46, 19)}<div style="font-size:12px;font-weight:700;white-space:nowrap">${p[2]}</div></div>`;
  const medium = `<div style="height:140px;border-radius:24px;background:${WBG};border:1px solid rgba(255,255,255,.1);box-sizing:border-box;padding:12px 13px 0">
      <div style="display:flex;align-items:center;justify-content:space-between"><div style="display:flex;align-items:center;gap:6px">${logo(17)}<span style="font-size:13px;font-weight:700;color:${MINT}">${u.mawja}</span></div><span style="font-size:11px;font-weight:500;letter-spacing:${lang === "ar" ? 2 : 0}px;color:rgba(255,255,255,.5)">${u.latin}</span></div>
      <div style="display:flex;gap:2px;margin-top:11px">${u.people.map(cell).join("")}</div>
    </div>`;
  const small = `<div style="position:relative;width:140px;height:140px;border-radius:24px;background:${WBG};border:1px solid rgba(255,255,255,.1);box-sizing:border-box;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:7px;padding-top:12px">
      <div style="position:absolute;top:11px;inset-inline-start:12px">${logo(18)}</div>${avatar(u.people[0], 60, 23)}<div style="font-size:14px;font-weight:700">${u.people[0][2]}</div>
    </div>`;
  const tile = (color) => `<div style="width:60px;height:60px;border-radius:14px;background:${color};box-shadow:inset 0 1px 0 rgba(255,255,255,.18)"></div>`;
  const tiles = ["#3b4a56", "#56483b", "#3b5648", "#4a3b56"].map(tile).join("");
  return `<div id="shot" dir="${t.dir}" style="width:320px;height:680px;border-radius:46px;background:linear-gradient(165deg,#31404a 0%,#1c2a26 45%,#3a3423 100%);overflow:hidden;border:9px solid #1b1f1e;box-sizing:content-box;position:relative;color:#fff">
    ${statusBar}
    <div style="padding:14px 16px 0;display:flex;flex-direction:column;gap:16px">
      ${medium}
      <div style="display:flex;gap:8px;justify-content:space-between">${small}<div style="width:140px;display:grid;grid-template-columns:60px 60px;gap:20px;align-content:start">${tiles}</div></div>
      <div style="display:flex;justify-content:space-between">${["#4a5a3b", "#3b4a56", "#563b3b", "#3b5652"].map(tile).join("")}</div>
    </div>
    <div style="position:absolute;bottom:20px;left:14px;right:14px;height:84px;border-radius:30px;background:rgba(255,255,255,.14);display:flex;align-items:center;justify-content:space-around;padding:0 12px">${["#2f6b55", "#3b4a56", "#56483b", "#4a3b56"].map(tile).join("")}</div>
  </div>`;
}

const round = (icon, label, bg, color = "#fff", size = 64, rotate = 0) => `
    <div style="display:flex;flex-direction:column;align-items:center;gap:7px;width:${size + 14}px">
      <div style="width:${size}px;height:${size}px;border-radius:50%;background:${bg};border:1px solid rgba(255,255,255,.18);box-sizing:border-box;display:flex;align-items:center;justify-content:center">${ic(icon, size * 0.42, color, rotate)}</div>
      <div style="font-size:12px;color:rgba(255,255,255,.75);white-space:nowrap">${label}</div>
    </div>`;

// موجة المكالمة: شريطان متقاطعان، الأخضر لصوتك والأزرق الفاتح لصوت الطرف الآخر
const blue = (svg) => svg.replace(/#1FD38E/g, "#3DA8EA").replace(/#7BFFC9/g, "#96DDFF").replace(/#F2FFF9/g, "#F2FBFF").replace(/#5BF0B4/g, "#78CEFA").replace(/#17B57A/g, "#2E8FD6");

export function call(lang) {
  const t = T[lang], idle = "rgba(255,255,255,.10)";
  return frame(t, `
    ${statusBar}
    <div style="display:flex;flex-direction:column;align-items:center;height:636px">
      <div style="font-size:42px;font-weight:700;margin-top:22px">${t.peer}</div>
      <div style="font-size:19px;color:rgba(255,255,255,.75);direction:ltr">02:47</div>
      <div style="display:flex;align-items:center;gap:6px;font-size:12px;color:${MINT};margin-top:12px;padding:5px 12px;border-radius:20px;${glass}"><span style="width:6px;height:6px;border-radius:50%;background:${MINT}"></span>${t.direct}</div>
      <div style="position:relative;margin-top:22px;width:320px;height:150px"><div style="position:absolute;inset:0;opacity:.75">${blue(ribbon(320, 150, lang !== "en", "cg2"))}</div><div style="position:absolute;inset:0">${ribbon(320, 150, lang === "en", "cg1")}</div></div>
      <div style="flex:1"></div>
      <div style="display:flex;gap:16px;margin-bottom:26px">${round("mic", t.mute, idle)}${round("speaker", t.speaker, idle)}${round("videoOff", t.camera, idle)}</div>
      <div style="margin-bottom:44px">${round("phone", t.end, "#E5484D", "#fff", 72, 135)}</div>
    </div>`);
}

// ---------- مكالمة الفيديو (1.4): صورة الطرف الآخر تملأ الشاشة وصورتك في زاوية ----------
// الشخصان رسم مبسّط بلا ملامح، لا صورة أحد.
const personA = `<svg viewBox="0 0 320 680" width="320" height="680" preserveAspectRatio="xMidYMid slice" style="display:block">
  <defs>
    <linearGradient id="va-wall" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#E9C9A0"/><stop offset=".55" stop-color="#C98F68"/><stop offset="1" stop-color="#7C4A3C"/></linearGradient>
    <linearGradient id="va-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6E7FC4"/><stop offset=".6" stop-color="#F0A583"/><stop offset="1" stop-color="#FFD9A0"/></linearGradient>
    <radialGradient id="va-lamp"><stop offset="0" stop-color="#FFF1CF" stop-opacity=".85"/><stop offset="1" stop-color="#FFF1CF" stop-opacity="0"/></radialGradient>
    <linearGradient id="va-skin" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#D9A27C"/><stop offset="1" stop-color="#B87D59"/></linearGradient>
    <linearGradient id="va-white" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#FFFDF8"/><stop offset="1" stop-color="#D5D0CB"/></linearGradient>
  </defs>
  <rect width="320" height="680" fill="url(#va-wall)"/>
  <rect x="24" y="120" width="112" height="190" rx="56" fill="#8E5B47"/><rect x="32" y="128" width="96" height="182" rx="48" fill="url(#va-sky)"/>
  <circle cx="80" cy="262" r="15" fill="#FFF0C8"/><path d="M32 286 q24 -20 48 -6 t48 -8 V310 H32z" fill="#5E4A6E"/>
  <circle cx="276" cy="208" r="120" fill="url(#va-lamp)"/><path d="M252 210 h48 l-10 -40 h-28z" fill="#FFF1CF"/><rect x="274" y="210" width="4" height="190" fill="#5E3A2F"/>
  <path d="M-10 470 q170 -46 340 0 V690 H-10z" fill="#0E5A48"/><path d="M-10 470 q170 -46 340 0" fill="none" stroke="#17775F" stroke-width="5"/>
  <g transform="translate(-30 2) scale(.9)"><path d="M22 790 C22 540 76 476 160 474 C244 476 298 540 298 790z" fill="url(#va-white)"/>
  <path d="M136 420 h48 v52 q-24 26 -48 0z" fill="#A86F4E"/>
  <path d="M130 470 q30 34 60 0 l6 14 q-36 38 -72 0z" fill="#F4F0EA"/><path d="M160 498 v290" stroke="#C6C0B9" stroke-width="2"/>
  <path d="M84 340 C84 262 116 232 160 232 C204 232 236 262 236 340 C240 420 252 470 262 520 C232 506 214 480 206 440 L206 330 H114 L114 440 C106 480 88 506 58 520 C68 470 80 420 84 340z" fill="url(#va-white)"/>
  <path d="M112 330 C112 296 132 286 160 286 C188 286 208 296 208 330 V378 C208 418 184 440 160 440 C136 440 112 418 112 378z" fill="url(#va-skin)"/>
  <path d="M112 380 C112 420 136 444 160 444 C184 444 208 420 208 380 C202 396 190 402 178 400 Q160 392 142 400 C130 402 118 396 112 380z" fill="#33231D"/>
  <path d="M146 409 q14 11 28 0" fill="none" stroke="#F3D6C3" stroke-width="4" stroke-linecap="round"/>
  <path d="M127 338 q10 -7 20 0 M173 338 q10 -7 20 0" fill="none" stroke="#33231D" stroke-width="4.5" stroke-linecap="round"/>
  <path d="M130 356 q7 -8 14 0 M176 356 q7 -8 14 0" fill="none" stroke="#33231D" stroke-width="3.5" stroke-linecap="round"/>
  <path d="M96 292 C108 262 212 262 224 292 L222 310 C200 286 120 286 98 310z" fill="url(#va-white)"/>
  <path d="M92 282 C116 256 204 256 228 282" fill="none" stroke="#191919" stroke-width="9" stroke-linecap="round"/><path d="M93 270 C118 245 202 245 227 270" fill="none" stroke="#262626" stroke-width="8" stroke-linecap="round"/></g>
</svg>`;
const personB = `<svg viewBox="0 0 104 150" width="104" height="150" style="display:block">
  <defs><linearGradient id="vb-bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7FA7C9"/><stop offset="1" stop-color="#33507A"/></linearGradient><linearGradient id="vb-sc" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#8E6BB5"/><stop offset="1" stop-color="#5B4B8A"/></linearGradient></defs>
  <rect width="104" height="150" fill="url(#vb-bg)"/><rect x="66" y="14" width="28" height="40" rx="3" fill="#E9EEF2" opacity=".55"/>
  <path d="M2 152 C4 116 26 104 52 104 C78 104 100 116 102 152z" fill="#3F3563"/>
  <path d="M24 72 C24 42 36 30 52 30 C68 30 80 42 80 72 C80 92 86 104 88 116 C70 128 34 128 16 116 C18 104 24 92 24 72z" fill="url(#vb-sc)"/>
  <path d="M34 66 C34 48 42 44 52 44 C62 44 70 48 70 66 C70 84 60 94 52 94 C44 94 34 84 34 66z" fill="#E0AE8A"/>
  <path d="M40 64 q4 -4 8 0 M56 64 q4 -4 8 0" fill="none" stroke="#33231D" stroke-width="2" stroke-linecap="round"/><path d="M45 79 q7 6 14 0" fill="none" stroke="#9B4A45" stroke-width="2.4" stroke-linecap="round"/>
</svg>`;

export function video(lang) {
  const t = T[lang], idle = "rgba(0,0,0,.40)";
  return frame(t, `
    <div style="position:absolute;inset:0">${personA}</div>
    <div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.55),transparent 40%,transparent 52%,rgba(0,0,0,.55) 78%,rgba(0,0,0,.75))"></div>
    <div style="position:absolute;right:16px;bottom:252px;width:104px;height:150px;border-radius:16px;overflow:hidden;box-shadow:0 0 0 1px rgba(255,255,255,.25)">${personB}<span style="position:absolute;right:6px;bottom:6px;width:31px;height:31px;border-radius:50%;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center">${ic("flip", 17, "#fff")}</span></div>
    <div style="position:relative">${statusBar}
    <div style="display:flex;flex-direction:column;align-items:center;height:636px">
      <div style="font-size:26px;font-weight:700;margin-top:18px">${t.peer}</div>
      <div style="font-size:19px;color:rgba(255,255,255,.8);direction:ltr">02:47</div>
      <div style="display:flex;align-items:center;gap:6px;font-size:12px;color:${MINT};margin-top:10px;padding:5px 12px;border-radius:20px;background:rgba(0,0,0,.40)"><span style="width:6px;height:6px;border-radius:50%;background:${MINT}"></span>${t.direct}</div>
      <div style="flex:1"></div>
      <div style="display:flex;gap:16px;margin-bottom:20px">${round("mic", t.mute, idle)}${round("speaker", t.speaker, "#fff", INK)}${round("video", t.cameraOff, "#fff", INK)}</div>
      <div style="margin-bottom:32px">${round("phone", t.end, "#E5484D", "#fff", 72, 135)}</div>
    </div></div>`);
}

// نافذة «دعوة صديق» (InviteView في التطبيق). رمز QR لرابط تجريبي بمعرّف وهمي، من site/qr-sample-<lang>.svg
export function invite(lang, platform = "ios") {
  const t = T[lang];
  // نص المسح في أندرويد يذكر «الجوال» لا «الآيفون»، كما في التطبيق
  const scan = platform === "android" ? (lang === "ar" ? "أو امسح الرمز بكاميرا الجوال الآخر" : "Or scan this code with the other phone's camera") : t.scan;
  const qr = readFileSync(join(root, `site/qr-sample-${lang}.svg`), "utf8").replace("<svg ", '<svg width="150" height="150" style="display:block" ');
  const label = (text) => `<div style="font-size:13px;color:${SUB};padding:0 4px">${text}</div>`;
  return frame(t, `
    ${statusBar}
    <div style="position:absolute;inset:0;background:rgba(0,0,0,.5)"></div>
    <div style="position:absolute;top:52px;bottom:0;left:0;right:0;border-radius:30px 30px 0 0;background:radial-gradient(120% 60% at 50% 0%,#06140F 0%,#020504 70%);border-top:1px solid ${EDGE};padding:0 16px">
      <div style="display:flex;align-items:center;justify-content:space-between;padding:20px 4px 12px">
        <div style="font-size:20px;font-weight:700">${t.inviteTitle}</div>
        <div style="font-size:17px;font-weight:500;color:${MINT}">${t.done}</div>
      </div>
      <div style="display:flex;flex-direction:column;gap:10px">
        ${label(t.nameLabel)}
        <div style="padding:13px 16px;border-radius:18px;${glass};font-size:17px">${t.myName}</div>
        <div style="margin-top:8px;padding:14px;border-radius:18px;display:flex;align-items:center;justify-content:center;gap:8px;font-size:17px;font-weight:700;color:${INK};background:linear-gradient(180deg,#4FF0B0,#22B085);box-shadow:0 2px 14px rgba(79,240,176,.35)">${ic("share", 19, INK)}${t.share}</div>
        <div style="padding:13px;border-radius:18px;display:flex;align-items:center;justify-content:center;gap:8px;font-size:17px;font-weight:500;color:${MINT};${glass}">${ic("copy", 18, MINT)}${t.copy}</div>
        <div style="font-size:13px;color:${SUB};padding:0 4px;line-height:1.5">${t.inviteNote}</div>
        <div style="margin-top:8px">${label(scan)}</div>
        <div style="align-self:center;padding:12px;border-radius:18px;background:#fff">${qr}</div>
      </div>
    </div>`);
}

export function add(lang) {
  const t = T[lang];
  return frame(t, `
    ${statusBar}
    <div style="position:absolute;inset:0;background:rgba(0,0,0,.45)"></div>
    <div style="position:absolute;bottom:0;left:0;right:0;border-radius:30px 30px 0 0;background:radial-gradient(120% 80% at 50% 0%,#0A1F18 0%,#030806 70%);border-top:1px solid ${EDGE};padding:14px 24px 34px;text-align:center">
      <div style="width:40px;height:5px;border-radius:3px;background:rgba(255,255,255,.25);margin:0 auto 26px"></div>
      <div style="width:84px;height:84px;border-radius:50%;background:#13684F;display:flex;align-items:center;justify-content:center;font-size:35px;font-weight:500;margin:0 auto">${t.inviter.slice(0, 1)}</div>
      <div style="font-size:30px;font-weight:700;margin-top:12px">${t.inviter}</div>
      <div style="font-size:15px;color:${SUB};line-height:1.7">${t.invites}<br>${t.shown}</div>
      <div style="margin-top:26px;padding:15px;border-radius:18px;font-size:17px;font-weight:700;color:${INK};background:linear-gradient(180deg,#4FF0B0,#22B085);box-shadow:0 2px 14px rgba(79,240,176,.35)">${t.add}</div>
      <div style="color:${SUB};font-size:16px;margin-top:16px">${t.later}</div>
    </div>`);
}

// ---------- المحادثة في الإصدار 1.2: فقاعات، رد، تفاعل، علامات القراءة، «يكتب الآن» ----------
Object.assign(P, {
  back: "M15.41 16.59L10.83 12l4.58-4.59L14 6l-6 6 6 6 1.41-1.41z",
  more: "M6 10c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm12 0c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm-6 0c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z",
  send: "M2.01 21L23 12 2.01 3 2 10l15 2-15 2z",
  ticks: "M18 7l-1.41-1.41-6.34 6.34 1.41 1.41L18 7zm4.24-1.41L11.66 16.17 7.48 12l-1.41 1.41L11.66 19l12-12-1.42-1.41zM.41 13.41L6 19l1.41-1.41L1.83 12 .41 13.41z",
  lock: "M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-6 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm3.1-9H8.9V6c0-1.71 1.39-3.1 3.1-3.1 1.71 0 3.1 1.39 3.1 3.1v2z",
});
const T3 = {
  ar: { peer: "نورة", typing: "تكتب الآن…", e2e: "الرسائل مشفّرة بين الجوالين", input: "اكتب رسالة",
        msgs: [[false, "وصلت البيت؟ 🌙", "9:12"], [true, "إيه الحمد لله، توني داخل", "9:13"], [false, "طيب نتقهوى بكرة الساعة ٥؟", "9:14"],
               [true, "أكيد ☕ نفس المكان", "9:14", "طيب نتقهوى بكرة الساعة ٥؟", "❤️"]] },
  en: { peer: "Noura", typing: "typing…", e2e: "Messages are encrypted between the two phones", input: "Message",
        msgs: [[false, "Home yet? 🌙", "9:12"], [true, "Yes, just walked in", "9:13"], [false, "Coffee tomorrow at 5?", "9:14"],
               [true, "Sure ☕ same place", "9:14", "Coffee tomorrow at 5?", "❤️"]] },
};

export function chat(lang) {
  const t = T[lang], c = T3[lang];
  const bubble = ([mine, text, time, reply, reaction]) => `
    <div style="align-self:${mine === (lang === "ar") ? "flex-start" : "flex-end"};max-width:230px;position:relative;margin-bottom:${reaction ? 14 : 0}px">
      <div style="padding:8px 12px 6px;border-radius:20px;${mine ? `border-bottom-right-radius:6px;background:linear-gradient(180deg,${MINT},#22B085);color:${INK}` : `border-bottom-left-radius:6px;${glass}`}">
        ${reply ? `<div style="border-inline-start:3px solid ${INK};background:rgba(4,36,26,.12);border-radius:9px;padding:4px 8px;margin-bottom:5px;font-size:12px"><div style="font-weight:700">${c.peer}</div><div style="opacity:.75">${reply}</div></div>` : ""}
        <div style="font-size:15.5px;line-height:1.35">${text}</div>
        <div style="display:flex;justify-content:flex-end;align-items:center;gap:3px;font-size:10.5px;opacity:.6;margin-top:2px" dir="ltr">${time}${mine ? ic("ticks", 15, INK) : ""}</div>
      </div>
      ${reaction ? `<span style="position:absolute;bottom:-14px;inset-inline-end:10px;padding:1px 7px;border-radius:12px;font-size:13px;background:#0E1E18;border:1px solid ${EDGE}">${reaction}</span>` : ""}
    </div>`;
  const dots = [1, 0.6, 0.35].map((o) => `<span style="width:7px;height:7px;border-radius:50%;background:${MINT};opacity:${o}"></span>`).join("");
  return frame(t, `
    ${statusBar}
    <div style="display:flex;align-items:center;gap:10px;padding:2px 12px 10px;border-bottom:1px solid rgba(255,255,255,.08)">
      ${ic("back", 26, MINT, lang === "ar" ? 180 : 0)}
      <div style="width:38px;height:38px;border-radius:50%;background:#B07A3F;display:flex;align-items:center;justify-content:center;font-size:16px;font-weight:500;flex:none">${c.peer[0]}</div>
      <div style="flex:1"><div style="font-size:17px;font-weight:700">${c.peer}</div><div style="font-size:12px;color:${MINT}">${c.typing}</div></div>
      <div style="width:36px;height:36px;border-radius:50%;${glass};display:flex;align-items:center;justify-content:center">${ic("phone", 18, MINT)}</div>
      <div style="width:36px;height:36px;border-radius:50%;${glass};display:flex;align-items:center;justify-content:center">${ic("more", 20, MINT)}</div>
    </div>
    <div style="display:flex;justify-content:center;padding:12px 0 4px"><span style="display:flex;align-items:center;gap:5px;font-size:11px;color:${SUB};padding:4px 10px;border-radius:12px;${glass}">${ic("lock", 12, MINT)}${c.e2e}</span></div>
    <div style="display:flex;flex-direction:column;gap:8px;padding:8px 12px">
      ${c.msgs.map(bubble).join("")}
      <div style="align-self:${lang === "ar" ? "flex-end" : "flex-start"};padding:12px 16px;border-radius:20px;${glass};display:flex;gap:5px">${dots}</div>
    </div>
    <div style="position:absolute;bottom:18px;left:10px;right:10px;display:flex;gap:8px;align-items:center">
      <div style="flex:1;padding:12px 16px;border-radius:24px;${glass};font-size:15px;color:rgba(255,255,255,.4)">${c.input}</div>
      <div style="width:46px;height:46px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:radial-gradient(circle at 35% 30%,#7BFFC9 0%,#1FD38E 38%,#0B6B4E 100%);box-shadow:0 0 16px rgba(47,235,160,.45)">${ic("send", 20, INK, lang === "ar" ? 180 : 0)}</div>
    </div>`);
}

// ---------- صفحة المظهر في الإصدار 1.2: معاينة بالذهبي، الوضع، والألوان الستة ----------
const T4 = {
  ar: { title: "المظهر", done: "تم", mode: "الوضع", color: "اللون", modes: ["داكن", "فاتح", "تلقائي"], apply: "تطبيق",
        names: ["الزمرّدي", "الذهبي الملكي", "الأزرق المحيطي", "البنفسجي الليلي", "المرجاني", "البلاتيني"], fav: ["خ", "ن", "ع"] },
  en: { title: "Appearance", done: "Done", mode: "Mode", color: "Color", modes: ["Dark", "Light", "Automatic"], apply: "Apply",
        names: ["Emerald", "Royal Gold", "Ocean Blue", "Night Violet", "Coral Rose", "Platinum"], fav: ["K", "N", "A"] },
};
// ألوان كل سمة كما في التطبيق: مضيء، أساسي، عميق
const SWATCH = [["#7BFFC9", "#4FF0B0", "#0B6B4E"], ["#FFE27B", "#F0C64F", "#6B520B"], ["#7BD5FF", "#4FC4F0", "#0B4F6B"],
  ["#C49BFF", "#A66FF0", "#3D0B6B"], ["#FF8C9E", "#F04F6A", "#6B0B1C"], ["#E6EAEE", "#C3CAD1", "#5A6068"]];

export function appearance(lang) {
  const t = T[lang], a = T4[lang];
  const [gb, gg, gd] = SWATCH[1];
  const goldWave = ribbon(300, 70, lang === "en", "gap")
    .replace(/#1FD38E/g, "#D3A61F").replace(/#7BFFC9/g, gb).replace(/#F2FFF9/g, "#FFFBF0").replace(/#5BF0B4/g, gg).replace(/#17B57A/g, "#B58717");
  const label = (x) => `<div style="font-size:12px;color:${SUB};padding:12px 4px 6px">${x}</div>`;
  const modeBtn = (name, i) => `<div style="flex:1;padding:9px 0;border-radius:16px;text-align:center;font-size:13px;font-weight:500;${i === 0 ? `color:${INK};background:linear-gradient(180deg,${MINT},#22B085)` : glass}">${["☾", "☀", "◐"][i]}<br>${name}</div>`;
  const sw = (name, i) => `<div style="padding:10px 2px;border-radius:18px;text-align:center;${glass};${i === 1 ? `outline:1.5px solid ${gg};outline-offset:-1.5px` : ""}">
      <div style="width:36px;height:36px;margin:0 auto;border-radius:50%;background:radial-gradient(circle at 35% 30%,${SWATCH[i][0]} 0%,${SWATCH[i][1]} 45%,${SWATCH[i][2]} 100%);border:1px solid rgba(255,255,255,.5);${i === 1 ? `box-shadow:0 0 12px ${gg};` : ""}display:flex;align-items:center;justify-content:center;font-size:15px;font-weight:700;color:#2A1F04">${i === 1 ? "✓" : ""}</div>
      <div style="font-size:11px;margin-top:6px;white-space:nowrap;${i === 1 ? "font-weight:700" : `color:${SUB}`}">${name}</div></div>`;
  const favs = a.fav.map((l, i) => `<span style="width:34px;height:34px;border-radius:50%;background:${["#1E8E6C", "#B07A3F", "#5B4B8A"][i]};display:flex;align-items:center;justify-content:center;font-size:14px;${i === 1 ? `box-shadow:0 0 0 2px #0A0803,0 0 0 4px ${gg}` : ""}">${l}</span>`).join("");
  return frame(t, `
    ${statusBar}
    <div style="display:flex;justify-content:space-between;align-items:center;padding:6px 18px 4px"><span style="font-size:19px;font-weight:700">${a.title}</span><span style="font-size:15px;font-weight:500;color:${MINT}">${a.done}</span></div>
    <div style="padding:0 14px">
      <div style="position:relative;height:200px;border-radius:24px;overflow:hidden;border:1px solid rgba(240,198,79,.35);background:radial-gradient(120% 80% at 50% 0%,#2A200A 0%,#0A0803 70%)">
        <div style="position:absolute;top:64px;left:0">${goldWave}</div>
        <div style="position:relative;padding:14px 16px">
          <div style="font-size:26px;font-weight:700">${t.title}</div>
          <div style="display:flex;align-items:center;gap:6px;font-size:11px;color:${gg}"><span style="width:6px;height:6px;border-radius:50%;background:${gg}"></span>${t.ready}</div>
        </div>
        <div style="position:absolute;bottom:14px;left:16px;right:16px;display:flex;align-items:center;gap:8px">
          ${favs}
          <span style="flex:1"></span>
          <span style="width:40px;height:40px;border-radius:50%;background:radial-gradient(circle at 35% 30%,${gb} 0%,${gg} 45%,${gd} 100%);display:flex;align-items:center;justify-content:center;box-shadow:0 0 14px rgba(240,198,79,.5)">${ic("plus", 22, "#2A1F04")}</span>
        </div>
      </div>
      ${label(a.mode)}
      <div style="display:flex;gap:7px">${a.modes.map(modeBtn).join("")}</div>
      ${label(a.color)}
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:7px">${a.names.map(sw).join("")}</div>
      <div style="margin-top:12px;padding:12px;border-radius:16px;text-align:center;font-size:15px;font-weight:700;color:${INK};background:linear-gradient(180deg,${MINT},#22B085)">${a.apply}</div>
    </div>`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1].replace(/\\/g, "/").replace(/^([a-z]):/, (m, d) => d.toUpperCase() + ":") || process.argv[1]?.endsWith("render-shots.mjs")) {
  const exe = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
  const browser = await chromium.launch({ executablePath: exe, headless: true });
  const page = await browser.newPage({ viewport: { width: 400, height: 760 }, deviceScaleFactor: 2 });
  for (const lang of ["ar", "en"]) {
    for (const [name, fn] of [["home", home2], ["call", call], ["add", add]]) {
      await page.setContent(`<style>${fonts}body{margin:20px;background:transparent;font-family:Tajawal,sans-serif}</style>${fn(lang)}`);
      await page.evaluate(() => document.fonts.ready);
      await page.locator("#shot").screenshot({ path: join(out, `${name}-${lang}.png`), omitBackground: true });
    }
  }
  await browser.close();
  console.log("shots rendered to", out);
}
