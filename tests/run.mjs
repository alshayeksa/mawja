// اختبارات محلية: تشغّل `wrangler dev` ثم:
//  1) اختبارات خادم التنسيق مباشرة عبر WebSocket
//  2) مكالمات WebRTC حقيقية بين متصفحين (Chrome أو Edge) بميكروفون وهمي على نفس الجهاز
// ملاحظة: كل هذا على جهاز واحد، فلا يثبت عبور NAT بين شبكتين مختلفتين.
import { spawn, execSync } from "node:child_process";
import { existsSync } from "node:fs";
import { chromium } from "playwright-core";

const PORT = 8799;
const BASE = `http://127.0.0.1:${PORT}`;
const WS_BASE = `ws://127.0.0.1:${PORT}`;
const results = [];
let failures = 0;

function log(ok, name, extra = "") {
  results.push({ ok, name });
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? "  — " + extra : ""}`);
}
async function test(name, fn) {
  try { const extra = await fn(); log(true, name, extra || ""); }
  catch (e) { log(false, name, e.message); }
}
function assert(cond, msg) { if (!cond) throw new Error(msg); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const roomId = () => Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("base64url");

// ---------- wrangler dev ----------
function startDev() {
  return new Promise((resolve, reject) => {
    const proc = spawn("npx", ["wrangler", "dev", "--ip", "127.0.0.1", "--port", String(PORT)], {
      shell: true, env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
    });
    let out = "";
    const timer = setTimeout(() => reject(new Error("wrangler dev did not start:\n" + out)), 90000);
    const onData = (d) => {
      out += d;
      if (/Ready on/i.test(out)) { clearTimeout(timer); resolve(proc); }
    };
    proc.stdout.on("data", onData);
    proc.stderr.on("data", onData);
    proc.on("exit", (code) => reject(new Error("wrangler dev exited " + code + "\n" + out)));
  });
}
function stopDev(proc) {
  if (!proc) return;
  try {
    if (process.platform === "win32") execSync(`taskkill /pid ${proc.pid} /T /F`, { stdio: "ignore" });
    else proc.kill("SIGTERM");
  } catch {}
}

// ---------- عميل WebSocket بسيط ----------
function client(room, role, origin = BASE) {
  // origin = null يحاكي التطبيق الأصلي الذي لا يرسل ترويسة Origin
  const path = role ? `/room/${room}?role=${role}` : `/user/${room}`; // role = null ← قناة مستخدم
  const ws = new WebSocket(WS_BASE + path, origin ? { headers: { Origin: origin } } : undefined);
  const inbox = [];
  const waiters = [];
  ws.addEventListener("message", (e) => {
    const msg = e.data === "pong" ? { type: "pong" } : JSON.parse(e.data);
    const i = waiters.findIndex((w) => w.type === msg.type);
    if (i >= 0) waiters.splice(i, 1)[0].resolve(msg); else inbox.push(msg);
  });
  // undici يطلق error فقط (بدون close) عند رد غير 101، فننتظر أيهما أولًا
  const closed = new Promise((r) => {
    ws.addEventListener("close", (e) => r(e));
    ws.addEventListener("error", () => r({ code: -1, error: true }));
  });
  return {
    ws, closed,
    send: (m) => ws.send(typeof m === "string" ? m : JSON.stringify(m)),
    next(type, ms = 5000) {
      const i = inbox.findIndex((m) => m.type === type);
      if (i >= 0) return Promise.resolve(inbox.splice(i, 1)[0]);
      return new Promise((resolve, reject) => {
        const w = { type, resolve };
        waiters.push(w);
        setTimeout(() => { const j = waiters.indexOf(w); if (j >= 0) { waiters.splice(j, 1); reject(new Error(`no "${type}" within ${ms}ms; got ${JSON.stringify(inbox)}`)); } }, ms);
      });
    },
    has: (type) => inbox.some((m) => m.type === type),
    close: () => ws.close(),
  };
}

async function signalingTests() {
  await test("الصفحة الرئيسية تُخدم مع ترويسات الأمان", async () => {
    const r = await fetch(BASE + "/");
    const html = await r.text();
    assert(r.ok && html.includes('dir="rtl"'), "index not served");
    assert((r.headers.get("permissions-policy") || "").includes("microphone=(self)"), "missing Permissions-Policy");
    assert((r.headers.get("content-security-policy") || "").includes("default-src 'self'"), "missing CSP");
  });
  await test("مسار غرفة بمعرّف غير صالح ← 404، وبدون WebSocket ← 426", async () => {
    assert((await fetch(BASE + "/room/short")).status === 404, "expected 404");
    assert((await fetch(`${BASE}/room/${roomId()}?role=host`)).status === 426, "expected 426");
  });
  await test("رفض WebSocket من موقع آخر (Origin مختلف)", async () => {
    const c = client(roomId(), "host", "https://evil.example");
    const e = await c.closed;
    assert(e.error && !c.has("joined"), "cross-origin socket was accepted");
  });
  await test("تطبيق أصلي (بدون Origin) مع متصفح في نفس الغرفة", async () => {
    const room = roomId();
    const app = client(room, "host", null);
    assert((await app.next("joined")).protocol === 1, "protocol version missing");
    const web = client(room, "guest");
    await web.next("joined");
    await app.next("peer-joined");
    web.send({ type: "accept" });
    await app.next("accept");
    app.send({ type: "offer", round: 1, sdp: "v=0" });
    await web.next("offer");
    app.close();
    await web.next("peer-left");
    web.close();
  });
  await test("صفحة الرابط الشخصي /u/<id> تفتح التطبيق", async () => {
    const id = roomId();
    const r = await fetch(`${BASE}/u/${id}`);
    const html = await r.text();
    assert(r.ok && html.includes(`mawja://u/${id}`) && html.includes('dir="rtl"'), "landing page");
    assert((await fetch(BASE + "/u/not-a-valid-id")).status === 404, "invalid id should 404");
  });
  // ---- هوية المستخدم والدعوات (ما سيستخدمه تطبيق iOS) ----
  const key = () => roomId() + roomId();
  const app = async (id, k) => {
    const c = client(id, null, null); // بدون Origin مثل التطبيق الأصلي
    await new Promise((r) => c.ws.addEventListener("open", r));
    c.send({ type: "register", key: k });
    return c;
  };
  await test("تسجيل الهوية: أول مفتاح يملك المعرّف، ومفتاح آخر يُرفض", async () => {
    const id = roomId(), k = key();
    const a = await app(id, k);
    const reg = await a.next("registered");
    assert(reg.created === true && reg.id === id && reg.protocol === 1, JSON.stringify(reg));
    const thief = await app(id, key());
    assert((await thief.next("rejected")).reason === "wrong-key", "second key accepted");
    const again = await app(id, k); // نفس الجهاز يعيد الاتصال: يستبدل الاتصال القديم
    assert((await again.next("registered")).created === false, "re-register");
    await a.next("replaced");
    again.close();
  });
  await test("دعوة بين تطبيقين ← غرفة مشتركة ← تنسيق المكالمة", async () => {
    const mId = roomId(), kId = roomId();
    const m = await app(mId, key()); await m.next("registered");
    const k = await app(kId, key()); await k.next("registered");
    m.send({ type: "invite", to: kId, name: "محمد" });
    const inv = await k.next("invite");
    const sent = await m.next("invite-sent");
    assert(inv.from === mId && inv.name === "محمد" && inv.room === sent.room && /^[A-Za-z0-9_-]{22}$/.test(inv.room), JSON.stringify(inv));
    const host = client(sent.room, "host", null); await host.next("joined");
    const guest = client(inv.room, "guest", null); await guest.next("joined");
    await host.next("peer-joined");
    guest.send({ type: "accept" }); await host.next("accept");
    host.send({ type: "offer", round: 1, sdp: "v=0" }); await guest.next("offer");
    for (const c of [host, guest, m, k]) c.close();
  });
  await test("دعوة لمستخدم غير متصل أو غير موجود، والرفض والإلغاء", async () => {
    const mId = roomId(), kId = roomId(), kKey = key();
    const m = await app(mId, key()); await m.next("registered");
    m.send({ type: "invite", to: roomId() });
    assert((await m.next("invite-failed")).reason === "not-found", "unknown id");
    let k = await app(kId, kKey); await k.next("registered"); k.close(); await k.closed; await sleep(300);
    m.send({ type: "invite", to: kId });
    assert((await m.next("invite-failed")).reason === "offline", "offline id");
    m.send({ type: "invite", to: mId });
    assert((await m.next("invite-failed")).reason === "bad-id", "self invite");
    k = await app(kId, kKey); await k.next("registered");
    m.send({ type: "invite", to: kId });
    const inv = await k.next("invite"); await m.next("invite-sent");
    k.send({ type: "decline", to: mId, room: inv.room, reason: "busy" });
    const d = await m.next("declined");
    assert(d.from === kId && d.room === inv.room && d.reason === "busy", JSON.stringify(d));
    m.send({ type: "cancel", to: kId, room: inv.room });
    assert((await k.next("cancelled")).from === mId, "cancel not relayed");
    m.close(); k.close();
  });
  await test("اتصال لم يسجّل لا يرسل دعوات ولا يستقبلها", async () => {
    const kId = roomId();
    const k = await app(kId, key()); await k.next("registered");
    const lurker = client(kId, null, null); // نفس المعرّف بدون register
    await new Promise((r) => lurker.ws.addEventListener("open", r));
    const m = await app(roomId(), key()); await m.next("registered");
    m.send({ type: "invite", to: kId });
    await k.next("invite");
    await sleep(300);
    assert(!lurker.has("invite"), "unregistered socket received an invite");
    lurker.send({ type: "invite", to: kId });
    await lurker.closed; // يُغلق لأنه لم يسجّل
    for (const c of [k, m]) c.close();
  });
  await test("ضيف بدون صاحب دعوة ← no-host", async () => {
    const g = client(roomId(), "guest");
    const m = await g.next("rejected");
    assert(m.reason === "no-host", m.reason);
  });

  await test("جهازان كحد أقصى، تمرير الرسائل، والإبلاغ عند المغادرة", async () => {
    const room = roomId();
    const host = client(room, "host");
    await host.next("joined");
    const guest = client(room, "guest");
    await guest.next("joined");
    await host.next("peer-joined");

    const third = client(room, "guest");
    assert((await third.next("rejected")).reason === "full", "third device not rejected as full");
    const secondHost = client(room, "host");
    assert((await secondHost.next("rejected")).reason === "full", "second host not rejected");

    guest.send({ type: "accept" });
    await host.next("accept");
    host.send({ type: "offer", round: 1, sdp: "v=0" });
    assert((await guest.next("offer")).round === 1, "offer not relayed");
    guest.send({ type: "ice-candidate", round: 1, candidate: { candidate: "candidate:1 1 udp 1 x.local 9 typ host", sdpMid: "0" } });
    assert((await host.next("ice-candidate")).round === 1, "ice-candidate not relayed");
    guest.send({ type: "evil-type" });
    host.send("ping");
    await host.next("pong");
    await sleep(200);
    assert(!host.has("evil-type"), "unknown type was relayed");

    guest.close();
    await host.next("peer-left");
    host.close();
    return "3rd device rejected, unknown types dropped, ping→pong";
  });

  await test("بعد مغادرة صاحب الدعوة لا يمكن الانضمام لنفس الغرفة كضيف", async () => {
    const room = roomId();
    const host = client(room, "host");
    await host.next("joined");
    host.close();
    await host.closed;
    await sleep(300);
    const g = client(room, "guest");
    assert((await g.next("rejected")).reason === "no-host", "guest joined an abandoned room");
  });
}

// ---------- اختبارات المتصفح ----------
function browserPath() {
  const candidates = [
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "/usr/bin/google-chrome", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ];
  return process.env.CHROME_PATH || candidates.find(existsSync);
}

const IP_RE = /\b(?:\d{1,3}\.){3}\d{1,3}\b|\b[0-9a-f]{1,4}(?::[0-9a-f]{1,4}){4,7}\b|\.local\b/i;

async function browserTests() {
  const exe = browserPath();
  if (!exe) { console.log("SKIP  اختبارات المتصفح (لم يُعثر على Chrome/Edge؛ حدّد CHROME_PATH)"); return; }
  const browser = await chromium.launch({
    executablePath: exe, headless: true,
    args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--autoplay-policy=no-user-gesture-required"],
  });
  const newPage = async (init) => {
    const ctx = await browser.newContext({ permissions: ["microphone"] });
    if (init) await ctx.addInitScript(init);
    const page = await ctx.newPage();
    page.on("pageerror", (e) => console.log("   [pageerror]", e.message));
    return page;
  };
  const status = (p) => p.locator("#status").textContent();
  const result = (p, kind, ms = 20000) => p.waitForFunction((k) => document.body.dataset.result === k, kind, { timeout: ms });
  const stageState = (p, name) => p.locator(`[data-stage="${name}"]`).getAttribute("data-state");

  async function setupCall(hostInit, guestInit) {
    const host = await newPage(hostInit);
    await host.goto(BASE + "/");
    await host.click("#startCall");
    await host.waitForFunction(() => document.getElementById("link").value.includes("#"));
    const link = (await host.inputValue("#link")).replace(/^https?:\/\/[^/]+/, BASE);
    assert(/#[A-Za-z0-9_-]{22}$/.test(link), "bad invite link " + link);
    const guest = await newPage(guestInit);
    await guest.goto(link);
    await guest.waitForSelector("#startCall:not([hidden]):not([disabled])");
    assert((await guest.textContent("#startCall")).trim() === "قبول المكالمة", "guest button label");
    await host.waitForFunction(() => document.getElementById("status").textContent.includes("فتح الدعوة"));
    return { host, guest };
  }

  await test("مكالمة كاملة: قبول ← مسار مباشر ← حزم صوت بالاتجاهين ← إنهاء يصل للطرف الآخر", async () => {
    const { host, guest } = await setupCall();
    await guest.click("#startCall");
    for (const p of [host, guest]) {
      await p.waitForFunction(() => document.querySelector('[data-stage="audio"]').dataset.state === "ok", null, { timeout: 20000 });
      assert((await stageState(p, "signal")) === "ok", "signal stage not ok");
      assert((await stageState(p, "path")) === "ok", "path stage not ok");
    }
    await sleep(3500); // لتصل إحصاءات الطرف الآخر
    const details = await host.locator("#details").textContent();
    const counts = await host.evaluate(() => [...document.querySelectorAll("#localStats dd")].map((d) => d.textContent));
    assert(/host|srflx|prflx/.test(details), "candidate type not shown");
    assert(!/relay/.test(await host.locator("#localStats").textContent()), "relay candidate in use?!");
    assert((await host.locator("#remoteStats").textContent()).includes("حزم أرسلها"), "remote stats not shared");
    await host.click("#details summary");
    await guest.click("#details summary");
    for (const p of [host, guest]) {
      const text = await p.locator("body").innerText();
      assert(!IP_RE.test(text), "page shows something that looks like an IP / mDNS address");
    }
    await host.click("#end");
    await result(host, "ended");
    await result(guest, "peer");
    assert((await status(guest)).includes("أنهى الطرف الآخر"), await status(guest));
    // الميكروفون أُوقف عند الطرفين
    await host.context().close(); await guest.context().close();
    return counts.join(" | ");
  });

  await test("مغادرة الصفحة أثناء المكالمة تُبلغ الطرف الآخر", async () => {
    const { host, guest } = await setupCall();
    await guest.click("#startCall");
    await host.waitForFunction(() => document.querySelector('[data-stage="path"]').dataset.state === "ok", null, { timeout: 20000 });
    await guest.goto("about:blank"); // pagehide
    await result(host, "peer");
    const s = await status(host);
    assert(s.includes("أنهى الطرف الآخر") || s.includes("غادر الطرف الآخر"), s);
    await host.context().close(); await guest.context().close();
    return s;
  });

  // نحاكي شبكة تمنع المسار المباشر: نحذف كل مرشحي ICE من الوصف البعيد، ونقصّر المهلة
  const blockIce = `
    window.__dcConfig = { attemptTimeoutMs: 4000, gatherTimeoutMs: 1500 };
    window.__attempts = 0;
    const orig = RTCPeerConnection.prototype.setRemoteDescription;
    RTCPeerConnection.prototype.setRemoteDescription = function (d) {
      window.__attempts++;
      const sdp = d.sdp.split(/\\r?\\n/).filter(l => !l.startsWith("a=candidate")).join("\\r\\n");
      return orig.call(this, { type: d.type, sdp });
    };
    RTCPeerConnection.prototype.addIceCandidate = async function () {};
  `;
  await test("فشل المسار المباشر ← إعادة محاولة واحدة تلقائيًا ← رسالة للطرفين", async () => {
    const { host, guest } = await setupCall(blockIce, blockIce);
    await guest.click("#startCall");
    await result(host, "no-path", 30000);
    await result(guest, "no-path", 10000);
    for (const p of [host, guest]) {
      assert((await status(p)) === "تعذّر الاتصال المباشر، جرّب شبكة ثانية.", await status(p));
      assert((await p.textContent("#hint")).includes("إنشاء مسار الصوت"), "stage hint missing");
      assert((await stageState(p, "signal")) === "ok", "signal should be ok (distinguish from signaling failure)");
      assert((await stageState(p, "mic")) === "ok", "mic should be ok");
      await p.waitForFunction(() => document.getElementById("hint").textContent.includes("السبب المرجّح"), null, { timeout: 5000 });
      const text = await p.locator("body").innerText(); // التفاصيل مفتوحة تلقائيًا عند الفشل
      assert(text.includes("مرشّحات هذا الجهاز"), "candidate summary missing");
      assert(!IP_RE.test(text), "failure diagnostics show an address");
    }
    console.log("   host hint:", await host.textContent("#hint"));
    console.log("   host candidates:", await host.evaluate(() => [...document.querySelectorAll("#localStats div")].slice(-3).map(d => d.textContent).join(" | ")));
    const remoteText = await host.locator("#remoteStats").textContent();
    assert(remoteText.includes("سلوك NAT عنده") && remoteText.includes("مرشّحاته"), "peer diagnostics not shared before connection: " + remoteText);
    await host.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });
    await host.click("#copyDiag");
    const copied = await host.evaluate(() => navigator.clipboard.readText());
    assert(copied.includes("تعذّر الاتصال المباشر") && copied.includes("الطرف الآخر:"), "copy diagnosis text: " + copied.slice(0, 80));
    assert(!IP_RE.test(copied), "copied diagnosis contains an address");
    console.log("   copied diagnosis:\n" + copied.split("\n").map((l) => "     " + l).join("\n"));
    // تقارير التشخيص التلقائية: وصلت من الطرفين، ومحمية بمفتاح، وبلا عناوين
    await sleep(1500);
    assert((await fetch(BASE + "/reports")).status === 401, "reports readable without key");
    const reports = await (await fetch(BASE + "/reports", { headers: { Authorization: "Bearer local-test-key" } })).json();
    const mine = reports.filter((r) => r.kind === "no-path").slice(0, 2);
    assert(mine.length === 2 && new Set(mine.map((r) => r.role)).size === 2, "expected no-path reports from host and guest");
    assert(mine[0].text.includes("فحوص الاتصال") && !IP_RE.test(mine[0].text), "report content");
    assert(mine[0].text.includes("مرشحات وصلت عبر التنسيق:") && /srflx IPv4 udp|host (IPv4|mDNS) udp/.test(mine[0].text), "signaling candidate log missing");
    console.log("   report candidate log:", mine[0].text.slice(mine[0].text.lastIndexOf("مرشحات أُرسلت عبر التنسيق:")).split("\n").slice(0, 8).join(" / "));
    const forged = await fetch(BASE + "/report", { method: "POST", body: "{}", headers: { Origin: "https://evil.example" } });
    assert(forged.status === 403, "cross-origin report accepted");
    const attempts = await guest.evaluate(() => window.__attempts);
    assert(attempts === 2, "expected exactly 2 offers at guest, got " + attempts);
    await host.context().close(); await guest.context().close();
    return "offers received by guest: " + attempts;
  });

  const denyMic = `
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("denied", "NotAllowedError"));
  `;
  await test("رفض إذن الميكروفون عند الضيف ← رسالة ميكروفون للطرفين (لا رسالة مسار)", async () => {
    const { host, guest } = await setupCall(null, denyMic);
    await guest.click("#startCall");
    await result(guest, "mic");
    await result(host, "mic");
    assert((await status(guest)).includes("رُفض إذن الميكروفون"), await status(guest));
    assert((await status(host)).includes("لم يسمح الطرف الآخر بالميكروفون"), await status(host));
    await host.context().close(); await guest.context().close();
  });

  await test("رفض الميكروفون عند صاحب الدعوة ← لا تُنشأ غرفة ويمكن إعادة المحاولة", async () => {
    const host = await newPage(denyMic);
    await host.goto(BASE + "/");
    await host.click("#startCall");
    await host.waitForFunction(() => document.getElementById("status").textContent.includes("رُفض إذن الميكروفون"));
    assert(await host.locator("#invite").isHidden(), "invite shown despite mic failure");
    assert(!(await host.locator("#startCall").isDisabled()), "retry button disabled");
    await host.context().close();
  });

  await test("رابط دعوة قديم أو مشوّه", async () => {
    const p = await newPage();
    await p.goto(`${BASE}/#${roomId()}`);
    await result(p, "signal");
    assert((await status(p)).includes("الدعوة غير متاحة"), await status(p));
    await p.goto(`${BASE}/#abc`);
    await p.waitForFunction(() => document.getElementById("status").textContent.includes("غير صالح"));
    await p.context().close();
  });

  await browser.close();
}

let dev;
// حارس: إذا علق أي اختبار نوقف wrangler dev ونخرج بدل ترك عمليات معلّقة
setTimeout(() => { console.error("TIMEOUT: test run exceeded 240s"); stopDev(dev); process.exit(2); }, 240000).unref();
try {
  dev = await startDev();
  console.log("wrangler dev ready on", BASE);
  await signalingTests();
  await browserTests();
} catch (e) {
  console.error(e);
  failures++;
} finally {
  stopDev(dev);
}
console.log(`\n${results.filter((r) => r.ok).length}/${results.length} passed`);
process.exit(failures ? 1 : 0);
