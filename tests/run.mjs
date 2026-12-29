// اختبارات محلية: تشغّل `wrangler dev` ثم:
//  1) اختبارات خادم التنسيق مباشرة عبر WebSocket
//  2) مكالمات WebRTC حقيقية بين متصفحين (Chrome أو Edge) بميكروفون وهمي على نفس الجهاز
// ملاحظة: كل هذا على جهاز واحد، فلا يثبت عبور NAT بين شبكتين مختلفتين.
import { spawn, execSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// تخزين جديد لكل تشغيل: حالة تشغيل سابق (مثل «نُبِّه عن الحصة هذا الشهر») لا تؤثر في النتيجة
const STATE_DIR = mkdtempSync(join(tmpdir(), "mawja-test-"));

const PORT = Number(process.env.TEST_PORT) || 8799;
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
function startDev(extraArgs = []) {
  return new Promise((resolve, reject) => {
    const proc = spawn("npx", ["wrangler", "dev", "--ip", "127.0.0.1", "--port", String(PORT), "--persist-to", JSON.stringify(STATE_DIR), ...extraArgs], {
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
function client(room, role, origin = BASE, country = null) {
  // origin = null يحاكي التطبيق الأصلي الذي لا يرسل ترويسة Origin
  const path = role ? `/room/${room}?role=${role}` : `/user/${room}`; // role = null ← قناة مستخدم
  const headers = { ...(origin ? { Origin: origin } : {}), ...(country ? { "X-Test-Country": country } : {}) };
  const ws = new WebSocket(WS_BASE + path, Object.keys(headers).length ? { headers } : undefined);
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
  await test("الموقع: الرئيسية والخصوصية والدعم بالعربية والإنجليزية", async () => {
    const pages = { "/": ['dir="rtl"', "صوتك يصل مباشرة"], "/en/": ['dir="ltr"', "Your voice, delivered directly"],
      "/privacy/": ["سياسة الخصوصية", "ما لا نجمعه"], "/en/privacy/": ["Privacy Policy", "What we do not collect"],
      "/support/": ["الدعم", "كيف أضيف صديقًا"], "/en/support/": ["Support", "How do I add a friend"],
      "/terms/": ["شروط الاستخدام", "لا تسامح مع المحتوى المسيء"], "/en/terms/": ["Terms of Use", "Zero tolerance for objectionable content"] };
    for (const [path, expected] of Object.entries(pages)) {
      const r = await fetch(BASE + path);
      const html = await r.text();
      assert(r.ok, path + " status " + r.status);
      for (const text of expected) assert(html.includes(text), path + " missing: " + text);
      assert(!/<script|style=|https:\/\/fonts\./.test(html), path + " must have no scripts, inline styles, or third-party fonts");
      assert((r.headers.get("content-security-policy") || "").includes("default-src 'none'"), path + " missing CSP");
    }
    for (const asset of ["/assets/site.css", "/assets/wave.svg", "/assets/icon.svg", "/assets/shots/home-ar.png", "/assets/shots/call-en.png", "/assets/fonts/Tajawal-Bold.ttf"]) {
      assert((await fetch(BASE + asset)).ok, asset + " not served");
    }
  });
  await test("التحديث الإلزامي /update: JSON للتطبيق وصفحة للمتصفح", async () => {
    const info = await (await fetch(BASE + "/update", { headers: { Accept: "application/json" } })).json();
    assert(Number.isInteger(info.minBuild) && info.url.startsWith("https://"), JSON.stringify(info));
    // خوادم مساعدة الاتصال تأتي من الخادم، وافتراضيًا STUN فقط
    const urls = (info.iceServers || []).flatMap((s) => s.urls);
    assert(urls.length > 0 && urls.every((u) => u.startsWith("stun:")) && info.iceServers.every((s) => !s.credential), "iceServers: " + JSON.stringify(info.iceServers));
    const html = await (await fetch(BASE + "/update")).text();
    assert(html.includes("تحديث") && html.includes(info.url), "update page");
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
    const named = await (await fetch(`${BASE}/u/${id}?n=${encodeURIComponent('محمد <b>"x"')}`)).text();
    assert(named.includes("محمد &lt;b&gt;") && !named.includes('<b>"x"'), "name must be escaped");
    assert(named.includes(`mawja://u/${id}?n=`), "name passed to the app link");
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
  await test("الحظر: دعوة المحظور وإضافته لا تصلان، ويرى «غير متاح»، وإلغاء الحظر يعيدهما", async () => {
    const mId = roomId(), kId = roomId(), otherId = roomId();
    const m = await app(mId, key()); await m.next("registered");
    const k = await app(kId, key()); await k.next("registered");
    const other = await app(otherId, key()); await other.next("registered");
    k.send({ type: "blocked", ids: [mId, "not-an-id", kId] });
    assert((await k.next("blocked-saved")).count === 1, "only valid ids of other users are stored");
    m.send({ type: "invite", to: kId, name: "محمد" });
    assert((await m.next("invite-failed")).reason === "offline", "a blocked caller sees the same answer as an offline user");
    m.send({ type: "hello", to: kId, name: "محمد" });
    other.send({ type: "invite", to: kId, name: "سعد" });
    assert((await k.next("invite")).from === otherId, "other users still reach the blocker");
    await other.next("invite-sent");
    assert(!k.has("hello"), "hello from a blocked user must not be delivered");
    // الحظر باتجاه واحد: من حظر يستطيع الاتصال بمن حظره
    k.send({ type: "invite", to: mId, name: "خالد" });
    assert((await m.next("invite")).from === kId, "blocking is one way");
    await k.next("invite-sent");
    k.send({ type: "blocked", ids: [] });
    assert((await k.next("blocked-saved")).count === 0, "empty list clears the block");
    m.send({ type: "invite", to: kId, name: "محمد" });
    await m.next("invite-sent");
    for (const c of [m, k, other]) c.close();
  });
  await test("متاح للحديث: يراه من يسأل عنه، لا المحظور، وينطفئ بالإيقاف وبحذف البيانات", async () => {
    const aId = roomId(), bId = roomId(), cId = roomId();
    const a = await app(aId, key()); await a.next("registered");
    const b = await app(bId, key()); await b.next("registered");
    const c = await app(cId, key()); await c.next("registered");
    b.send({ type: "presence", ids: [aId] });
    assert((await b.next("presence")).available.length === 0, "nobody is available at first");
    const before = Date.now();
    a.send({ type: "available", on: true });
    const on = await a.next("available");
    assert(on.until >= before + 29 * 60000 && on.until <= Date.now() + 31 * 60000, "half an hour: " + JSON.stringify(on));
    b.send({ type: "presence", ids: [aId, cId, roomId(), "not-an-id", bId] });
    const seen = (await b.next("presence")).available;
    assert(seen.length === 1 && seen[0].id === aId && seen[0].until === on.until, JSON.stringify(seen));
    // أكثر من 40 معرّفًا في سؤال واحد: يُسأل عن الأربعين الأولى فقط
    b.send({ type: "presence", ids: [...Array.from({ length: 39 }, roomId), aId] });
    assert((await b.next("presence")).available.length === 1, "the fortieth id is checked");
    b.send({ type: "presence", ids: [...Array.from({ length: 40 }, roomId), aId] });
    assert((await b.next("presence")).available.length === 0, "only the first forty ids are checked");
    // المحظور لا يرى أن من حظره متاح
    a.send({ type: "blocked", ids: [cId] }); await a.next("blocked-saved");
    c.send({ type: "presence", ids: [aId] });
    assert((await c.next("presence")).available.length === 0, "a blocked user must not see availability");
    a.send({ type: "available", on: false });
    assert((await a.next("available")).until === 0, "turning off");
    b.send({ type: "presence", ids: [aId] });
    assert((await b.next("presence")).available.length === 0, "off after turning off");
    // «حذف بياناتي» يمحو الحالة أيضًا
    a.send({ type: "available", on: true }); await a.next("available");
    a.send({ type: "delete-account" }); await a.next("account-deleted");
    b.send({ type: "presence", ids: [aId] });
    assert((await b.next("presence")).available.length === 0, "deleted account is not available");
    for (const socket of [a, b, c]) socket.close();
  });
  await test("المحادثات: مفاتيح التشفير، تمرير للمتصل، انتظار لغير المتصل، وإشعارات الوصول والقراءة", async () => {
    const aId = roomId(), bId = roomId(), aKey = key(), bKey = key();
    const chatKey = (seed) => Buffer.alloc(65, seed).toString("base64url"); // 87 حرفًا، بطول مفتاح P-256
    let a = await app(aId, aKey); await a.next("registered");
    let b = await app(bId, bKey); await b.next("registered");
    // المفاتيح العامة: من نشر مفتاحه يظهر، ومن لم ينشر لا يظهر
    a.send({ type: "chat-key", key: chatKey(1) }); await a.next("chat-key-saved");
    b.send({ type: "chat-key", key: "short" });
    b.send({ type: "chat-keys", ids: [aId, roomId()] });
    const keys = (await b.next("chat-keys")).keys;
    assert(keys.length === 1 && keys[0].id === aId && keys[0].key === chatKey(1), JSON.stringify(keys));
    a.send({ type: "chat-keys", ids: [bId] });
    assert((await a.next("chat-keys")).keys.length === 0, "an invalid key must not be stored");
    // الطرفان متصلان: تُمرَّر فورًا بلا تخزين، والمحتوى كما هو
    const m1 = roomId();
    a.send({ type: "chat", to: bId, id: m1, payload: "ciphertext-1" });
    const got = await b.next("chat");
    assert(got.from === aId && got.id === m1 && got.payload === "ciphertext-1" && got.at > 0, JSON.stringify(got));
    assert((await a.next("chat-sent")).status === "relayed", "online recipient: relayed");
    b.send({ type: "chat-ack", to: aId, ids: [m1], state: "delivered" });
    const ack = await a.next("chat-ack");
    assert(ack.from === bId && ack.ids[0] === m1 && ack.state === "delivered", JSON.stringify(ack));
    // «يكتب الآن» يُمرَّر
    a.send({ type: "typing", to: bId, on: true });
    const typing = await b.next("typing");
    assert(typing.from === aId && typing.on === true, JSON.stringify(typing));
    // المستلم غير متصل: تنتظره، وتصله عند اتصاله، وتبقى حتى يؤكد استلامها
    b.close(); await b.closed; await sleep(300);
    const m2 = roomId(), m3 = roomId();
    a.send({ type: "chat", to: bId, id: m2, payload: "ciphertext-2" });
    assert((await a.next("chat-sent")).status === "stored", "offline recipient: stored");
    a.send({ type: "chat", to: bId, id: m3, payload: "ciphertext-3" }); await a.next("chat-sent");
    a.send({ type: "chat", to: bId, id: m2, payload: "ciphertext-2", store: true }); await a.next("chat-sent"); // إعادة إرسال: لا تتكرر
    b = await app(bId, bKey); await b.next("registered");
    const first = await b.next("chat"), second = await b.next("chat");
    assert(first.id === m2 && second.id === m3 && first.payload === "ciphertext-2", "queued messages arrive in order");
    await sleep(300);
    assert(!b.has("chat"), "a resent message must not be delivered twice");
    b.close(); await b.closed; await sleep(300);
    b = await app(bId, bKey); await b.next("registered");
    assert((await b.next("chat")).id === m2, "unacknowledged messages stay queued");
    await b.next("chat");
    b.send({ type: "chat-ack", to: aId, ids: [m2, m3], state: "delivered" });
    assert((await a.next("chat-ack")).ids.length === 2, "sender learns of delivery");
    b.close(); await b.closed; await sleep(300);
    b = await app(bId, bKey); await b.next("registered");
    await sleep(400);
    assert(!b.has("chat"), "acknowledged messages are deleted from the queue");
    // إشعار القراءة ينتظر المرسل غير المتصل، ويُحذف حين يؤكد استلامه
    a.close(); await a.closed; await sleep(300);
    b.send({ type: "chat-ack", to: aId, ids: [m2, m3], state: "read" });
    await sleep(300);
    a = await app(aId, aKey); await a.next("registered");
    const read = await a.next("chat-ack");
    assert(read.state === "read" && read.from === bId && read.ids.length === 2, JSON.stringify(read));
    a.send({ type: "chat-ack-got", from: bId, ids: read.ids });
    a.close(); await a.closed; await sleep(300);
    a = await app(aId, aKey); await a.next("registered");
    await sleep(400);
    assert(!a.has("chat-ack"), "received acks are deleted from the queue");
    // المحظور: يرى «أُرسلت» ولا تصل رسالته ولا كتابته، ولا يأخذ المفتاح
    b.send({ type: "chat-key", key: chatKey(2) }); await b.next("chat-key-saved");
    b.send({ type: "blocked", ids: [aId] }); await b.next("blocked-saved");
    a.send({ type: "chat", to: bId, id: roomId(), payload: "blocked" });
    assert((await a.next("chat-sent")).status === "stored", "a blocked sender sees the same answer as a stored message");
    a.send({ type: "typing", to: bId, on: true });
    a.send({ type: "chat-keys", ids: [bId] });
    assert((await a.next("chat-keys")).keys.length === 0, "a blocked user gets no key");
    await sleep(300);
    assert(!b.has("chat") && !b.has("typing"), "nothing from a blocked user is delivered");
    // «حذف بياناتي» يمحو ما ينتظر صاحبه في الخادم: من يأخذ المعرّف بعده لا يستلم شيئًا
    const cId = roomId(), cKey = key();
    let c = await app(cId, cKey); await c.next("registered");
    c.close(); await c.closed; await sleep(300);
    a.send({ type: "chat", to: cId, id: roomId(), payload: "waiting" });
    while ((await a.next("chat-sent")).status !== "stored") { /* ردود رسائل سابقة */ }
    c = await app(cId, cKey); await c.next("registered");
    assert((await c.next("chat")).payload === "waiting", "the message was queued");
    c.send({ type: "delete-account" }); await c.next("account-deleted");
    await c.closed; await sleep(300);
    c = await app(cId, key());
    assert((await c.next("registered")).created === true, "the identifier is free again");
    await sleep(400);
    assert(!c.has("chat"), "queued messages must be deleted with the account");
    c.close();
    // مستخدم غير موجود، ورسالة أكبر من الحد
    a.send({ type: "chat", to: roomId(), id: roomId(), payload: "x" });
    assert((await a.next("chat-sent")).status === "not-found", "unknown recipient");
    a.send({ type: "chat", to: bId, id: roomId(), payload: "x".repeat(12001) });
    await sleep(300);
    assert(!a.has("chat-sent"), "oversized payload is ignored");
    for (const socket of [a, b]) socket.close();
  });
  await test("تشفير المحادثات: المرجع يطابق المتجه الثابت، والرسالة تُفك عند المستلم وحده عبر الخادم", async () => {
    const { generateKeyPair, seal, open, unb64, b64, VECTOR } = await import("./chat-crypto.mjs");
    // المتجه الثابت: الناتج نفسه في كل مرة، وهو ما يفكّه التطبيق في selfTest
    const fixed = { private: unb64(VECTOR.senderPrivate), public: unb64(VECTOR.senderPublic) };
    const fixedRecipient = { private: unb64(VECTOR.recipientPrivate), public: unb64(VECTOR.recipientPublic) };
    const again = await seal(VECTOR.content, { ...VECTOR, sender: fixed, recipientPublic: fixedRecipient.public,
      ephemeral: { private: unb64(VECTOR.ephemeralPrivate), public: unb64(VECTOR.ephemeralPublic) }, nonce: unb64(VECTOR.nonce) });
    assert(again === VECTOR.payload, "the reference no longer produces the fixed vector");
    const opened = await open(VECTOR.payload, { ...VECTOR, recipient: fixedRecipient });
    assert(opened.content.b === VECTOR.content.b && opened.senderPublic === VECTOR.senderPublic, JSON.stringify(opened));
    // رسالة حقيقية عبر الخادم: الخادم يمرّر نصًا لا يحمل المحتوى، والمستلم وحده يفكّه
    const aId = roomId(), bId = roomId(), messageId = roomId();
    const aKeys = await generateKeyPair(), bKeys = await generateKeyPair(), stranger = await generateKeyPair();
    const a = await app(aId, key()); await a.next("registered");
    const b = await app(bId, key()); await b.next("registered");
    b.send({ type: "chat-key", key: b64(bKeys.public) }); await b.next("chat-key-saved");
    a.send({ type: "chat-keys", ids: [bId] });
    const published = (await a.next("chat-keys")).keys[0].key;
    const secret = "رسالة سرية " + roomId();
    a.send({ type: "chat", to: bId, id: messageId, payload: await seal({ t: "text", b: secret, ts: Date.now() }, { fromId: aId, toId: bId, messageId, sender: aKeys, recipientPublic: unb64(published) }) });
    const wire = await b.next("chat");
    assert(!wire.payload.includes(secret) && !Buffer.from(wire.payload).toString("base64").includes(Buffer.from(secret).toString("base64")), "the server must not see the text");
    const received = await open(wire.payload, { fromId: wire.from, toId: bId, messageId: wire.id, recipient: bKeys });
    assert(received.content.b === secret && received.senderPublic === b64(aKeys.public), "recipient decrypts and sees the sender key");
    // غير المستلم لا يفك، والتلاعب بالمعرّفات أو المحتوى يُكشف
    const fails = async (work) => { try { await work(); return false; } catch { return true; } };
    assert(await fails(() => open(wire.payload, { fromId: aId, toId: bId, messageId, recipient: stranger })), "another key must not decrypt");
    assert(await fails(() => open(wire.payload, { fromId: roomId(), toId: bId, messageId, recipient: bKeys })), "a different sender id must fail");
    assert(await fails(() => open(wire.payload, { fromId: aId, toId: bId, messageId: roomId(), recipient: bKeys })), "a different message id must fail");
    const tampered = JSON.parse(wire.payload); tampered.c = tampered.c.slice(0, -2) + (tampered.c.endsWith("AA") ? "BB" : "AA");
    assert(await fails(() => open(JSON.stringify(tampered), { fromId: aId, toId: bId, messageId, recipient: bKeys })), "tampered ciphertext must fail");
    for (const socket of [a, b]) socket.close();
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
    k.send({ type: "hello", to: mId, name: "خالد" });
    const hello = await m.next("hello");
    assert(hello.from === kId && hello.name === "خالد", JSON.stringify(hello));
    m.send({ type: "cancel", to: kId, room: inv.room });
    assert((await k.next("cancelled")).from === mId, "cancel not relayed");
    m.close(); k.close();
  });
  await test("حذف بياناتي: صاحب المعرّف يحذفه من الخادم، وغيره لا يستطيع", async () => {
    const id = roomId(), k = key();
    const owner = await app(id, k); await owner.next("registered");
    const stranger = client(id, null, null); // يعرف المعرّف (من رابط الدعوة) لكنه لا يملك المفتاح
    await new Promise((r) => stranger.ws.addEventListener("open", r));
    stranger.send({ type: "delete-account" });
    await stranger.closed; // يُغلق لأنه لم يسجّل
    const other = await app(roomId(), key()); await other.next("registered");
    other.send({ type: "invite", to: id });
    await owner.next("invite"); // الهوية ما زالت موجودة
    owner.send({ type: "delete-account" });
    await owner.next("account-deleted");
    await owner.closed;
    other.send({ type: "invite", to: id });
    assert((await other.next("invite-failed")).reason === "not-found", "identity should be gone from the server");
    const fresh = await app(id, key()); // المعرّف صار حرًا: مفتاح جديد يسجّله من جديد
    assert((await fresh.next("registered")).created === true, "deleted identifier should be claimable again");
    fresh.close(); other.close();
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

// ---------- وضع Cloudflare Access ----------
// نحاكي Access: خادم مفاتيح محلي (JWKS) ورموز JWT موقّعة بمفتاح اختبار
// المنافذ المساعدة تُغيَّر بـ TEST_AUX_PORT إن كانت مشغولة ببرنامج آخر
const AUX = Number(process.env.TEST_AUX_PORT) || 8795;
const ACCESS = { team: "test-team.cloudflareaccess.com", aud: "test-aud-tag", certsPort: AUX + 2, apnsPort: AUX + 1, fcmPort: AUX, cfPort: AUX + 3 };
async function accessTests() {
  const { generateKeyPairSync, createSign } = await import("node:crypto");
  const { createServer } = await import("node:http");
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid: "test-key", alg: "RS256", use: "sig" };
  const other = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const certs = createServer((req, res) => { res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify({ keys: [jwk] })); });
  await new Promise((r) => certs.listen(ACCESS.certsPort, "127.0.0.1", r));
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const token = (claims = {}, key = privateKey) => {
    const body = `${b64({ alg: "RS256", kid: "test-key", typ: "JWT" })}.${b64({
      aud: [ACCESS.aud], iss: `https://${ACCESS.team}`, email: "owner@example.com", exp: Math.floor(Date.now() / 1000) + 300, ...claims })}`;
    return `${body}.${createSign("RSA-SHA256").update(body).sign(key).toString("base64url")}`;
  };
  const get = (jwt) => fetch(BASE + "/forceupdate", { headers: jwt ? { "Cf-Access-Jwt-Assertion": jwt } : {} });
  // مثل المتصفح: حفظ النموذج يرسل Origin الصفحة
  const save = (jwt, fields, origin = BASE) => fetch(BASE + "/forceupdate", { method: "POST", body: new URLSearchParams(fields),
    headers: { ...(jwt ? { "Cf-Access-Jwt-Assertion": jwt } : {}), ...(origin ? { Origin: origin } : {}) } });
  const minBuild = async () => (await (await fetch(BASE + "/update", { headers: { Accept: "application/json" } })).json()).minBuild;
  try {
    await test("Access: بدون دخول أو برمز غير صالح تُرفض الصفحة والحفظ", async () => {
      assert((await get()).status === 403, "no token");
      assert((await get(token({ aud: ["another-app"] }))).status === 403, "wrong audience");
      assert((await get(token({ exp: Math.floor(Date.now() / 1000) - 10 }))).status === 403, "expired");
      assert((await get(token({ iss: "https://evil.cloudflareaccess.com" }))).status === 403, "wrong issuer");
      assert((await get(token({}, other.privateKey))).status === 403, "forged signature");
      const before = await minBuild();
      assert((await save(null, { enabled: "1", build: "77" })).status === 403, "save without token");
      assert((await minBuild()) === before, "state changed without Access");
    });
    await test("Access: دخول صالح يعرض الصفحة بلا كلمة سر ويحفظ", async () => {
      const page = await get(token());
      const html = await page.text();
      assert(page.ok && html.includes("owner@example.com") && !html.includes('type="password"'), "page for signed-in user");
      const on = await save(token(), { enabled: "1", build: "77" });
      assert(on.ok && (await minBuild()) === 77, "enable via Access");
      assert((await save(token(), { enabled: "1", build: "abc" })).status === 400, "invalid build");
      for (const origin of ["https://evil.example", "null", null]) {
        const cross = await save(token(), { enabled: "1", build: "9" }, origin);
        assert(cross.status === 403 && (await minBuild()) === 77, "form post with origin " + origin + " must be refused");
      }
      const page2 = await get(token());
      assert(page2.headers.get("referrer-policy") === "same-origin", "admin page must let the browser send its Origin");
      const off = await save(token(), { build: "77" });
      assert(off.ok && (await minBuild()) === 0, "disable via Access");
    });
    await test("التحديث الإلزامي لأندرويد مستقل عن الآيفون", async () => {
      const info = async () => (await fetch(BASE + "/update", { headers: { Accept: "application/json" } })).json();
      const start = await info();
      assert(start.minBuildAndroid === 0 && start.urlAndroid.startsWith("https://"), JSON.stringify(start));
      assert((await save(null, { section: "update-android", enabled: "1", build: "5" })).status === 403, "save without token");
      const on = await save(token(), { section: "update-android", enabled: "1", build: "5" });
      const afterOn = await info();
      assert(on.ok && afterOn.minBuildAndroid === 5 && afterOn.minBuild === 0, "android only: " + JSON.stringify(afterOn));
      await save(token(), { section: "update", enabled: "1", build: "77" });
      const both = await info();
      assert(both.minBuild === 77 && both.minBuildAndroid === 5, "iphone save must keep android: " + JSON.stringify(both));
      await save(token(), { section: "service", serviceOn: "1" });
      assert((await info()).minBuildAndroid === 5, "service switch must keep android");
      await save(token(), { section: "update", build: "77" });
      const off = await save(token(), { section: "update-android", build: "5" });
      const end = await info();
      assert(off.ok && end.minBuildAndroid === 0 && end.minBuild === 0, "disable: " + JSON.stringify(end));
      const page = await (await fetch(BASE + "/update", { headers: { "User-Agent": "Mozilla/5.0 (Linux; Android 15)" } })).text();
      assert(page.includes("play.google.com"), "android browser should get the Play link");
    });
    await test("إلزام الخادم برقم النسخة: يرفض الأقدم والتي لا ترسل رقمها عند التفعيل فقط", async () => {
      const key = () => roomId() + roomId();
      // يسجّل ويعيد أول رد: registered أو rejected
      const register = async (extra) => {
        const c = client(roomId(), null, null);
        await new Promise((r) => c.ws.addEventListener("open", r));
        c.send({ type: "register", key: key(), ...extra });
        const answer = await Promise.race([c.next("registered", 4000).catch(() => null), c.next("rejected", 4000).catch(() => null)]);
        c.close();
        return answer ? answer.type + (answer.reason ? ":" + answer.reason : "") : "none";
      };
      // الإعدادات تُحفظ في ذاكرة الخادم ثوانيَ، فننتظر حتى يسري التغيير
      const until = async (extra, expected) => {
        let got;
        for (let i = 0; i < 14; i++) { got = await register(extra); if (got === expected) return; await sleep(1000); }
        throw new Error(`expected ${expected} for ${JSON.stringify(extra)}, got ${got}`);
      };
      // الإلزام مفعّل بلا رفض من الخادم: الكل يُقبل كما كان
      await save(token(), { section: "update", enabled: "1", build: "30" });
      await until({}, "registered");
      await until({ build: 5, platform: "ios" }, "registered");
      // مع الرفض: الأقدم والتي لا ترسل رقمها تُرفضان، والأحدث تُقبل، وأندرويد لا يتأثر برقم الآيفون
      const on = await save(token(), { section: "update", enabled: "1", build: "30", enforce: "1" });
      assert(on.ok && (await on.text()).includes("والخادم يرفض اتصاله أيضًا"), "page should show enforcement");
      await until({ build: 29, platform: "ios" }, "rejected:update-required");
      await until({}, "rejected:update-required");
      await until({ build: 30, platform: "ios" }, "registered");
      await until({ build: 1, platform: "android" }, "registered");
      // إيقاف الإلزام كله يوقف الرفض
      await save(token(), { section: "update", build: "30" });
      await until({ build: 29, platform: "ios" }, "registered");
      await until({}, "registered");
    });
    await test("المحادثات: إيقاف التخزين من صفحة التحكم يُبقي الرسالة عند المرسل", async () => {
      const key = () => roomId() + roomId();
      const open = async (id, k) => { const c = client(id, null, null); await new Promise((r) => c.ws.addEventListener("open", r)); c.send({ type: "register", key: k }); await c.next("registered"); return c; };
      const aId = roomId(), bId = roomId(), bKey = key();
      const a = await open(aId, key());
      (await open(bId, bKey)).close(); // المستلم موجود لكنه غير متصل
      await sleep(400);
      // الإعدادات تُحفظ في ذاكرة الخادم ثوانيَ، فنعيد المحاولة حتى يسري التغيير
      const statusBecomes = async (expected) => {
        let status;
        for (let i = 0; i < 14; i++) {
          a.send({ type: "chat", to: bId, id: roomId(), payload: "ciphertext" });
          status = (await a.next("chat-sent")).status;
          if (status === expected) return;
          await sleep(1000);
        }
        throw new Error(`expected ${expected}, got ${status}`);
      };
      await statusBecomes("stored");
      const off = await save(token(), { section: "chat-store", chatStore: "0" });
      assert(off.ok && (await off.text()).includes("تخزين الرسائل المنتظرة <b>متوقف</b>"), "page should show storage as stopped");
      await statusBecomes("unavailable");
      // المتصل ما زال يستلم بلا تخزين
      const b = await open(bId, bKey);
      const id = roomId();
      a.send({ type: "chat", to: bId, id, payload: "live" });
      let live; do { live = await b.next("chat"); } while (live.id !== id);
      assert(live.payload === "live", "online delivery works without storage");
      await save(token(), { section: "chat-store", chatStore: "1" });
      b.close();
      await sleep(400);
      await statusBecomes("stored");
      a.close();
    });
    await test("البلاغات: بلاغ يظهر في صفحة التحكم، وإيقاف الحساب يمنع اتصاله، وإعادته تعيده", async () => {
      const key = () => roomId() + roomId();
      const open = async (id, k) => { const c = client(id, null, null); await new Promise((r) => c.ws.addEventListener("open", r)); c.send({ type: "register", key: k }); return c; };
      const aId = roomId(), bId = roomId(), bKey = key();
      const a = await open(aId, key()); await a.next("registered");
      const b = await open(bId, bKey); await b.next("registered");
      a.send({ type: "report", id: bId, reason: "abuse", text: "رسالة مسيئة <script>" });
      assert((await a.next("report-saved")).id === bId, "report acknowledged");
      a.send({ type: "report", id: aId, reason: "spam" }); // لا يبلّغ عن نفسه
      const page = await (await fetch(BASE + "/forceupdate", { headers: { "Cf-Access-Jwt-Assertion": token() } })).text();
      assert(page.includes("البلاغات") && page.includes(bId) && page.includes("محتوى مسيء"), "report listed on the admin page");
      assert(page.includes("رسالة مسيئة &lt;script&gt;") && !page.includes("مسيئة <script>"), "report text must be escaped");
      assert((await save(null, { section: "ban", banned: "1", id: bId })).status === 403, "ban without token");
      assert((await save(token(), { section: "ban", banned: "1", id: "not-an-id" })).status === 400, "invalid id");
      // الإيقاف: يُقطع اتصاله فورًا، ولا يسجّل من جديد
      const banned = await save(token(), { section: "ban", banned: "1", id: bId });
      assert(banned.ok && (await banned.text()).includes("أُوقف الحساب"), "ban saved");
      assert((await b.next("rejected")).reason === "banned", "open connection is told and closed");
      const again = await open(bId, bKey);
      assert((await again.next("rejected")).reason === "banned", "a banned account cannot register");
      a.send({ type: "chat", to: bId, id: roomId(), payload: "x" }); await a.next("chat-sent");
      // الإعادة
      await save(token(), { section: "ban", banned: "0", id: bId });
      const back = await open(bId, bKey);
      await back.next("registered");
      for (const socket of [a, back]) socket.close();
    });
    await test("إيقاف الخدمة من صفحة التحكم يرفض الاتصالات، وتشغيلها يعيدها", async () => {
      const info = async () => (await fetch(BASE + "/update", { headers: { Accept: "application/json" } })).json();
      const opens = async (path) => { const c = client(roomId(), path === "user" ? null : "host", null); const e = await Promise.race([c.closed, new Promise((r) => c.ws.addEventListener("open", () => r({ open: true })))]); c.close(); return Boolean(e.open); };
      assert((await info()).serviceOn === true, "service should start enabled");
      const off = await save(token(), { section: "service", serviceOn: "0" });
      assert(off.ok && (await off.text()).includes("متوقفة"), "stop service");
      assert((await info()).serviceOn === false, "/update should report the service as stopped");
      assert(!(await opens("user")) && !(await opens("room")), "connections must be refused while stopped");
      assert((await save(null, { section: "service", serviceOn: "1" })).status === 403, "restart needs Access");
      const on = await save(token(), { section: "service", serviceOn: "1" });
      assert(on.ok && (await info()).serviceOn === true, "start service");
      assert((await opens("user")) && (await opens("room")), "connections must work again");
      assert((await info()).minBuild === 0, "service switch must not touch the forced update setting");
    });
    await test("منع دول: من الدولة الممنوعة يرى الخدمة متوقفة ويُرفض اتصاله، وغيرها يعمل", async () => {
      const info = async (country) => (await fetch(BASE + "/update", { headers: { Accept: "application/json", "X-Test-Country": country } })).json();
      const opens = async (path, country) => { const c = client(roomId(), path === "user" ? null : "host", null, country); const e = await Promise.race([c.closed, new Promise((r) => c.ws.addEventListener("open", () => r({ open: true })))]); c.close(); return Boolean(e.open); };
      const bad = await save(token(), { section: "countries", countries: "IR, Iran" });
      assert(bad.status === 400 && (await bad.text()).includes("IRAN"), "invalid code must be refused");
      assert((await info("IR")).serviceOn === true, "invalid save must not change anything");
      assert((await save(null, { section: "countries", countries: "IR" })).status === 403, "country list needs Access");
      const on = await save(token(), { section: "countries", countries: "ir،kp  ir" });
      const page = await on.text();
      assert(on.ok && page.includes("KP") && page.includes("إيران"), "save list");
      assert((await info("IR")).serviceOn === false && (await info("KP")).serviceOn === false, "blocked countries see the pause screen");
      assert((await info("SA")).serviceOn === true, "other countries unaffected");
      assert(!(await opens("user", "IR")) && !(await opens("room", "KP")), "blocked countries cannot connect");
      assert((await opens("user", "SA")) && (await opens("room", "SA")), "other countries connect");
      await save(token(), { section: "service", serviceOn: "1" });
      assert((await info("IR")).serviceOn === false, "service switch must keep the country list");
      const off = await save(token(), { section: "countries", countries: "" });
      assert(off.ok && (await info("IR")).serviceOn === true && (await opens("user", "IR")), "clearing the list lifts the block");
    });
    await test("إشعار المحادثة: رسالة لمن تطبيقه مغلق تصله بإشعار عادي يحمل النص المشفّر", async () => {
      const calls = [];
      let status = 200, reason = "";
      const apns = createServer((req, res) => {
        let body = ""; req.on("data", (d) => { body += d; });
        req.on("end", () => { calls.push({ url: req.url, headers: req.headers, body: JSON.parse(body) }); res.statusCode = status; res.end(reason ? JSON.stringify({ reason }) : ""); });
      });
      await new Promise((r) => apns.listen(ACCESS.apnsPort, "127.0.0.1", r));
      try {
        const reg = async (id, k) => { const c = client(id, null, null); await new Promise((r) => c.ws.addEventListener("open", r)); c.send({ type: "register", key: k }); await c.next("registered"); return c; };
        const key = () => roomId() + roomId();
        const aId = roomId(), bId = roomId(), bKey = key(), deviceToken = "cd".repeat(32);
        const a = await reg(aId, key());
        let b = await reg(bId, bKey);
        b.send({ type: "alert-token", token: deviceToken, sandbox: false });
        await sleep(300);
        // المستلم متصل: لا إشعار
        const live = roomId();
        a.send({ type: "chat", to: bId, id: live, payload: "live" });
        assert((await a.next("chat-sent")).status === "relayed", "online recipient");
        await sleep(300);
        assert(calls.length === 0, "no push while the recipient is connected");
        b.close(); await b.closed; await sleep(300);
        // المستلم مغلق: إشعار عادي (لا VoIP) يحمل الرسالة المشفّرة كما هي
        const id = roomId();
        a.send({ type: "chat", to: bId, id, payload: "ciphertext-for-push" });
        assert((await a.next("chat-sent")).status === "stored", "offline recipient");
        await sleep(500);
        assert(calls.length === 1, "one push expected, got " + calls.length);
        const call = calls[0];
        assert(call.url === "/3/device/" + deviceToken, call.url);
        assert(call.headers["apns-push-type"] === "alert" && call.headers["apns-topic"] === "ai.alshaye.mawja", "alert push headers: " + JSON.stringify(call.headers));
        assert(call.body.from === aId && call.body.id === id && call.body.payload === "ciphertext-for-push", JSON.stringify(call.body));
        assert(call.body.aps["mutable-content"] === 1 && call.body.aps.alert.body && call.body.aps["thread-id"] === aId, JSON.stringify(call.body.aps));
        // رسالة أكبر من الإشعار: يصل الإشعار بلا المحتوى، والرسالة تنتظر في الطابور
        a.send({ type: "chat", to: bId, id: roomId(), payload: "x".repeat(3001) }); await a.next("chat-sent");
        await sleep(500);
        assert(calls.length === 2 && calls[1].body.payload === undefined, "oversized payload must not ride in the push");
        // رسالة تحكم صامتة (حذف عند الطرفين مثلًا) تُخزَّن بلا إشعار
        a.send({ type: "chat", to: bId, id: roomId(), payload: "control", silent: true });
        assert((await a.next("chat-sent")).status === "stored", "silent message is stored");
        await sleep(500);
        assert(calls.length === 2, "a silent message must not push");
        // تأكيدات الوصول لا تُرسل إشعارًا، والرمز الذي لم يعد صالحًا يُحذف
        a.send({ type: "chat-ack", to: bId, ids: [roomId()], state: "read" });
        status = 410; reason = "Unregistered";
        a.send({ type: "chat", to: bId, id: roomId(), payload: "gone" }); await a.next("chat-sent");
        await sleep(500);
        assert(calls.length === 3, "ack must not push; a third push tried the dead token");
        status = 200; reason = "";
        a.send({ type: "chat", to: bId, id: roomId(), payload: "after-gone" }); await a.next("chat-sent");
        await sleep(500);
        assert(calls.length === 3, "a dead token must be removed");
        // الرسائل كلها ما زالت تنتظره
        b = await reg(bId, bKey);
        assert((await b.next("chat")).id === id, "queued message arrives when the app opens");
        for (const socket of [a, b]) socket.close();
      } finally {
        await new Promise((r) => apns.close(r));
      }
    });
    await test("إشعار VoIP: الدعوة تُرسل عبر Apple لمن سجّل رمزًا، حتى وتطبيقه مغلق", async () => {
      const calls = [];
      let status = 200, reason = "";
      const apns = createServer((req, res) => {
        let body = ""; req.on("data", (d) => { body += d; });
        req.on("end", () => { calls.push({ url: req.url, headers: req.headers, body: JSON.parse(body) }); res.statusCode = status; res.end(reason ? JSON.stringify({ reason }) : ""); });
      });
      await new Promise((r) => apns.listen(ACCESS.apnsPort, "127.0.0.1", r));
      try {
        const reg = async (id, k) => { const c = client(id, null, null); await new Promise((r) => c.ws.addEventListener("open", r)); c.send({ type: "register", key: k }); await c.next("registered"); return c; };
        const key = () => roomId() + roomId();
        const mId = roomId(), kId = roomId(), kKey = key(), deviceToken = "ab".repeat(32);
        const m = await reg(mId, key());
        let k = await reg(kId, kKey);
        k.send({ type: "push-token", token: deviceToken, sandbox: false });
        await sleep(300);
        k.close(); await k.closed; await sleep(300); // تطبيق خالد مغلق الآن
        m.send({ type: "invite", to: kId, name: "محمد" });
        const sent = await m.next("invite-sent");
        assert(sent.via === "push" && calls.length === 1, "invite should go through the push service: " + JSON.stringify(sent));
        const call = calls[0];
        assert(call.url === "/3/device/" + deviceToken, call.url);
        assert(call.headers["apns-push-type"] === "voip" && call.headers["apns-topic"] === "ai.alshaye.mawja.voip", "apns headers");
        assert(/^bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(call.headers.authorization), "provider token");
        assert(call.body.from === mId && call.body.name === "محمد" && call.body.room === sent.room, JSON.stringify(call.body));
        // المتصل يلغي قبل أن يتصل تطبيق خالد: يصله الإلغاء عند اتصاله
        m.send({ type: "cancel", to: kId, room: sent.room });
        await sleep(300);
        k = await reg(kId, kKey);
        assert((await k.next("cancelled")).room === sent.room, "stored cancel not delivered on connect");
        // رمز لم يعد صالحًا: يُحذف وتعود الدعوة إلى الاتصال المفتوح
        status = 410; reason = "Unregistered";
        m.send({ type: "invite", to: kId, name: "محمد" });
        const viaSocket = await m.next("invite-sent");
        assert(viaSocket.via === "socket" && (await k.next("invite")).room === viaSocket.room, "fallback to socket after token is gone");
        m.send({ type: "invite", to: kId, name: "محمد" });
        await m.next("invite-sent");
        assert(calls.length === 2, "dead token must not be used again, calls: " + calls.length);
        m.close(); k.close();
      } finally {
        apns.close();
      }
    });
    await test("إشعار أندرويد: الدعوة تُرسل عبر FCM لمن سجّل رمزًا، حتى وتطبيقه مغلق", async () => {
      const calls = [];
      let tokenRequests = 0, status = 200, error = "";
      const fcm = createServer((req, res) => {
        let body = ""; req.on("data", (d) => { body += d; });
        req.on("end", () => {
          res.setHeader("content-type", "application/json");
          if (req.url === "/token") {
            tokenRequests++;
            const assertion = new URLSearchParams(body).get("assertion") || "";
            const claims = JSON.parse(Buffer.from(assertion.split(".")[1] || "", "base64url").toString() || "{}");
            const good = claims.iss === "push@mawja-test.iam.gserviceaccount.com" && /firebase\.messaging/.test(claims.scope || "");
            res.statusCode = good ? 200 : 400;
            return res.end(JSON.stringify(good ? { access_token: "test-access-token", expires_in: 3600 } : { error: "invalid_grant" }));
          }
          calls.push({ url: req.url, headers: req.headers, body: JSON.parse(body) });
          res.statusCode = status;
          res.end(JSON.stringify(error ? { error: { status: error } } : { name: "ok" }));
        });
      });
      await new Promise((r) => fcm.listen(ACCESS.fcmPort, "127.0.0.1", r));
      try {
        const reg = async (id, k) => { const c = client(id, null, null); await new Promise((r) => c.ws.addEventListener("open", r)); c.send({ type: "register", key: k }); await c.next("registered"); return c; };
        const key = () => roomId() + roomId();
        const mId = roomId(), kId = roomId(), kKey = key(), deviceToken = "fcm_Token-01:" + "aB3".repeat(50);
        const m = await reg(mId, key());
        let k = await reg(kId, kKey);
        k.send({ type: "push-token", token: deviceToken, platform: "fcm" });
        await sleep(300);
        k.close(); await k.closed; await sleep(300); // التطبيق مغلق الآن
        m.send({ type: "invite", to: kId, name: "محمد" });
        const sent = await m.next("invite-sent");
        assert(sent.via === "push" && calls.length === 1, "invite should go through FCM: " + JSON.stringify(sent));
        const call = calls[0], message = call.body.message;
        assert(call.url === "/v1/projects/mawja-test/messages:send", call.url);
        assert(call.headers.authorization === "Bearer test-access-token", "access token");
        assert(message.token === deviceToken && message.android.priority === "HIGH" && !message.notification, JSON.stringify(message));
        assert(message.data.caller === mId && message.data.name === "محمد" && message.data.room === sent.room, JSON.stringify(message.data));
        // Google يرفض مفاتيح محجوزة في data: from و notification و message_type وما يبدأ بـ google أو gcm
        assert(!Object.keys(message.data).some((k) => /^(from|notification|message_type)$|^(google|gcm)/.test(k)), "reserved FCM data key");
        // رمز الدخول يُعاد استخدامه ولا يُطلب لكل إشعار
        k = await reg(kId, kKey); k.close(); await k.closed; await sleep(300);
        m.send({ type: "invite", to: kId, name: "محمد" });
        await m.next("invite-sent");
        assert(calls.length === 2 && tokenRequests === 1, "access token must be cached, requests: " + tokenRequests);
        // رمز لم يعد صالحًا: يُحذف وتعود الدعوة إلى الاتصال المفتوح
        k = await reg(kId, kKey);
        status = 404; error = "UNREGISTERED";
        m.send({ type: "invite", to: kId, name: "محمد" });
        const viaSocket = await m.next("invite-sent");
        assert(viaSocket.via === "socket" && (await k.next("invite")).room === viaSocket.room, "fallback to socket after token is gone");
        m.send({ type: "invite", to: kId, name: "محمد" });
        await m.next("invite-sent");
        assert(calls.length === 3, "dead token must not be used again, calls: " + calls.length);
        m.close(); k.close();
        // رسالة محادثة لأندرويد مغلق: إشعار بيانات FCM يحمل النص المشفّر، والمرسل في sender لا from
        status = 200; error = "";
        const rId = roomId(), rKey = key(), rToken = "fcm_Token-02:" + "xY7".repeat(50);
        let r = await reg(rId, rKey);
        r.send({ type: "push-token", token: rToken, platform: "fcm" });
        await sleep(300);
        r.close(); await r.closed; await sleep(300);
        const sender = await reg(roomId(), key());
        const chatId = roomId();
        sender.send({ type: "chat", to: rId, id: chatId, payload: "ciphertext-for-android" });
        assert((await sender.next("chat-sent")).status === "stored", "offline android recipient");
        await sleep(500);
        const chatPush = calls.at(-1).body.message;
        assert(calls.length === 4 && chatPush.token === rToken && chatPush.android.priority === "HIGH" && !chatPush.notification, JSON.stringify(chatPush));
        assert(chatPush.data.type === "chat" && chatPush.data.id === chatId && chatPush.data.payload === "ciphertext-for-android", JSON.stringify(chatPush.data));
        assert(!Object.keys(chatPush.data).some((k) => /^(from|notification|message_type)$|^(google|gcm)/.test(k)), "reserved FCM data key in chat push");
        // رسالة صامتة (حذف عند الطرفين) وتأكيدات الوصول لا تُرسل إشعارًا
        sender.send({ type: "chat", to: rId, id: roomId(), payload: "control", silent: true });
        await sender.next("chat-sent"); await sleep(400);
        assert(calls.length === 4, "silent chat must not push");
        sender.close();
      } finally {
        fcm.close();
      }
    });
    await test("الإحصاءات: أعداد يومية حسب الدولة بلا تكرار، وكل دولة باسمها", async () => {
      // دولتان وهميتان خاصتان بهذا الاختبار حتى لا تتأثر الأرقام ببقية الاختبارات
      // دولة صغيرة برمز عشوائي من الرموز غير المخصصة لدول، حتى لا تتراكم أجهزتها بين مرات التشغيل
      const letters = "ABCDEFGHIJKLMNOPQRSTUVWYZ";
      const SMALL = "X" + letters[Math.floor(Math.random() * letters.length)];
      const reg = async (id, k, country) => { const c = client(id, null, null, country); await new Promise((r) => c.ws.addEventListener("open", r)); c.send({ type: "register", key: k }); await c.next("registered"); return c; };
      const key = () => roomId() + roomId();
      const table = async () => {
        const html = await (await fetch(BASE + "/forceupdate?view=stats&range=1", { headers: { "Cf-Access-Jwt-Assertion": token() } })).text();
        const row = (code) => { const m = html.match(new RegExp(`<tr data-country="${code}">(.*?)</tr>`)); if (!m) return null;
          return Object.fromEntries([...m[1].matchAll(/data-m="(\w+)">(\d+)</g)].map((x) => [x[1], Number(x[2])])); };
        return { html, qa: row("QA"), small: row(SMALL) };
      };
      // البيانات المحلية تبقى بين مرات التشغيل، فنقارن الزيادة لا الرقم المطلق
      const zero = { active: 0, new: 0, attempts: 0, accepted: 0 };
      const start = await table();
      const before = start.small || zero, qaBefore = start.qa || zero;
      const delta = (now, was) => Object.fromEntries(Object.keys(zero).map((k) => [k, now[k] - was[k]]));
      // خمسة أجهزة من QA (تحقق العتبة)، وجهاز واحد من KW (يبقى تحت «أخرى»)
      const qa = [];
      for (let i = 0; i < 5; i++) qa.push({ id: roomId(), key: key() });
      const sockets = [];
      for (const d of qa) sockets.push(await reg(d.id, d.key, "QA"));
      const kwId = roomId(), kwKey = key();
      const kw = await reg(kwId, kwKey, SMALL);
      // إعادة اتصال نفس الجهاز، ومن دولة أخرى: لا يُعدّ مرة ثانية ولا ينتقل لدولة أخرى
      sockets[0].close(); await sockets[0].closed; await sleep(200);
      sockets[0] = await reg(qa[0].id, qa[0].key, SMALL);
      // خالد (أول جهاز QA) يتصل بجهاز KW ثلاث مرات، ويُقبل اتصالان
      const caller = await reg(qa[1].id, qa[1].key, "QA"); await sockets[1].next("replaced");
      for (let i = 0; i < 3; i++) {
        caller.send({ type: "invite", to: kwId, name: "خالد" });
        const inv = await kw.next("invite"); const sent = await caller.next("invite-sent");
        if (i < 2) {
          const host = client(sent.room, "host", null, "QA"); await host.next("joined");
          const guest = client(inv.room, "guest", null, SMALL); await guest.next("joined");
          guest.send({ type: "accept" }); await host.next("accept");
          guest.send({ type: "accept" }); await sleep(100); // قبول مكرر لنفس المكالمة لا يُعدّ
          host.close(); guest.close();
        } else {
          caller.send({ type: "cancel", to: kwId, room: sent.room });
        }
      }
      await sleep(600);
      const t = await table();
      assert(t.qa, "QA row should be shown (5 active devices)");
      const qaDelta = delta(t.qa, qaBefore);
      assert(qaDelta.active === 5 && qaDelta.new === 5, "QA devices: " + JSON.stringify(qaDelta));
      assert(qaDelta.attempts === 3 && qaDelta.accepted === 2, "calls are attributed to the caller's country: " + JSON.stringify(qaDelta));
      assert(t.small && t.small.active - before.active === 1 && t.small.new - before.new === 1, "a country with one device is listed by its own name: " + JSON.stringify([before, t.small]));
      assert(!t.html.includes('data-country="OTHER"'), "no folded other-countries row");
      assert(t.html.includes("بتوقيت الرياض") && !t.html.includes(qa[0].id), "dashboard must show the time zone and no identifiers");
      assert((await get()).status === 403, "stats need Access");
      const admin = (path) => fetch(BASE + path, { headers: { "Cf-Access-Jwt-Assertion": token() } });
      assert((await fetch(BASE + "/forceupdate?view=stats")).status === 403 && (await fetch(BASE + "/forceupdate?export=csv")).status === 403, "dashboard and export need Access");
      assert((await (await get(token())).text()).includes("/forceupdate?view=stats"), "control page should link to the dashboard");
      // لوحة الإحصاءات: مخطط دائري، مدد، بحث، وفلترة بدولة
      const week = await (await admin("/forceupdate?view=stats&range=7&metric=attempts")).text();
      assert(week.includes("<svg") && week.includes("التوزيع حسب الدولة") && week.includes("تصدير CSV"), "dashboard charts");
      for (const range of ["1", "30", "90", "all"]) assert((await admin("/forceupdate?view=stats&range=" + range)).ok, "range " + range);
      const found = await (await admin("/forceupdate?view=stats&range=1&q=" + encodeURIComponent("قطر"))).text();
      assert(found.includes('data-country="QA"') && !found.includes(`data-country="${SMALL}"`), "search by Arabic country name");
      const none = await (await admin("/forceupdate?view=stats&range=1&q=zzzz")).text();
      assert(none.includes("لا توجد دولة مطابقة"), "search with no match");
      const filtered = await (await admin("/forceupdate?view=stats&range=1&country=QA")).text();
      assert(filtered.includes("إلغاء الفلتر"), "country filter");
      const smallOnly = await (await admin("/forceupdate?view=stats&range=1&country=" + SMALL)).text();
      assert(smallOnly.includes("إلغاء الفلتر") && !smallOnly.includes("لا توجد بيانات لهذه الدولة"), "a small country can be filtered on its own");
      // التصدير: كل الأيام وكل الدول، بلا معرّفات
      const exported = await admin("/forceupdate?export=csv");
      const csv = await exported.text();
      assert(exported.headers.get("content-type").includes("text/csv") && csv.startsWith("day,country,active_devices"), "csv export");
      assert(/,QA,\d+,/.test(csv) && csv.includes("," + SMALL + ",") && !csv.includes(",OTHER,") && !csv.includes(qa[0].id), "csv content: " + csv.slice(0, 200));
      for (const c of [...sockets, kw, caller]) c.close();
    });
    await turnTests({ createServer, token, save });
  } finally {
    certs.close();
  }
}

// ---------- الترحيل (TURN) وتحليلات الاتصال ----------
async function turnTests({ createServer, token, save }) {
  const cf = { issued: [], revoked: [], alerts: [], gb: 10, fail: false, graphqlFail: false, queries: 0 };
  const server = createServer((req, res) => {
    let body = ""; req.on("data", (d) => { body += d; });
    req.on("end", () => {
      res.setHeader("Content-Type", "application/json");
      if (req.url === "/v1/turn/keys/test-turn-key/credentials/generate-ice-servers" && req.method === "POST") {
        if (req.headers.authorization !== "Bearer k1-test-secret" || cf.fail) { res.statusCode = cf.fail ? 500 : 401; return res.end("{}"); }
        const username = "user-" + cf.issued.length;
        cf.issued.push({ username, ttl: JSON.parse(body).ttl });
        res.statusCode = 201;
        return res.end(JSON.stringify({ iceServers: [
          { urls: ["stun:stun.cloudflare.com:3478", "stun:stun.cloudflare.com:53"] },
          { urls: ["turn:turn.cloudflare.com:3478?transport=udp", "turn:turn.cloudflare.com:53?transport=udp", "turn:turn.cloudflare.com:3478?transport=tcp",
            "turn:turn.cloudflare.com:80?transport=tcp", "turns:turn.cloudflare.com:5349?transport=tcp", "turns:turn.cloudflare.com:443?transport=tcp"],
            username, credential: "secret-" + username }] }));
      }
      const revoke = /^\/v1\/turn\/keys\/test-turn-key\/credentials\/([^/]+)\/revoke$/.exec(req.url);
      if (revoke && req.method === "POST") { cf.revoked.push(decodeURIComponent(revoke[1])); res.statusCode = 204; return res.end(); }
      if (req.url === "/graphql") {
        cf.queries++;
        if (cf.graphqlFail || req.headers.authorization !== "Bearer test-analytics") { res.statusCode = 403; return res.end(JSON.stringify({ errors: [{ message: "not allowed" }] })); }
        const q = JSON.parse(body);
        if (q.variables.account !== "test-account" || !q.query.includes("callsTurnUsageAdaptiveGroups")) { res.statusCode = 400; return res.end("{}"); }
        const day = new Date().toISOString().slice(0, 10);
        return res.end(JSON.stringify({ data: { viewer: { accounts: [{ callsTurnUsageAdaptiveGroups: [
          { dimensions: { datetimeHour: day + "T00:00:00Z" }, sum: { egressBytes: cf.gb * 0.25e9, ingressBytes: 5 } },
          { dimensions: { datetimeHour: day + "T01:00:00Z" }, sum: { egressBytes: cf.gb * 0.75e9, ingressBytes: 5 } }] }] } } }));
      }
      if (req.url === "/alert") { cf.alerts.push(JSON.parse(body).text); return res.end("{}"); }
      res.statusCode = 404; res.end("{}");
    });
  });
  await new Promise((r) => server.listen(ACCESS.cfPort, "127.0.0.1", r));
  const key = () => roomId() + roomId();
  const reg = async (id, k) => {
    const c = client(id, null, null);
    await new Promise((r) => c.ws.addEventListener("open", r));
    c.send({ type: "register", key: k });
    await c.next("registered");
    return c;
  };
  const turn = (body, init = {}) => fetch(BASE + "/turn", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), ...init });
  // مكالمة جديدة بين مستخدمَين مسجَّلَين: يعيد الهويتين والغرفة
  const newCall = async () => {
    const a = { id: roomId(), key: key() }, b = { id: roomId(), key: key() };
    a.ws = await reg(a.id, a.key); b.ws = await reg(b.id, b.key);
    a.ws.send({ type: "invite", to: b.id, name: "أ" });
    const sent = await a.ws.next("invite-sent");
    await b.ws.next("invite");
    return { a, b, room: sent.room, close: () => { a.ws.close(); b.ws.close(); } };
  };
  const room2 = (room, role, extra = "") => {
    const ws = new WebSocket(`${WS_BASE}/room/${room}?role=${role}&v=2&platform=ios${extra.includes("net=") ? "" : "&net=cell"}${extra}`, { headers: { "X-Test-Country": "QT" } });
    const inbox = [], waiters = [];
    ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); const i = waiters.findIndex((w) => w.type === m.type); if (i >= 0) waiters.splice(i, 1)[0].resolve(m); else inbox.push(m); });
    return { ws, send: (m) => ws.send(JSON.stringify(m)), has: (type) => inbox.some((m) => m.type === type), close: () => ws.close(),
      next: (type, ms = 6000) => { const i = inbox.findIndex((m) => m.type === type); if (i >= 0) return Promise.resolve(inbox.splice(i, 1)[0]);
        return new Promise((resolve, reject) => { waiters.push({ type, resolve }); setTimeout(() => reject(new Error(`no "${type}" within ${ms}ms; got ${JSON.stringify(inbox)}`)), ms); }); } };
  };
  try {
    await test("الترحيل متوقف افتراضيًا: /turn يشترط الهوية ويعيد STUN فقط، و /update بلا بيانات ترحيل", async () => {
      assert((await fetch(BASE + "/turn")).status === 405, "GET must be refused");
      assert((await turn("not json")).status === 400, "bad json");
      assert((await turn({ id: roomId(), key: key() })).status === 400, "missing room");
      assert((await turn({ id: roomId(), key: key(), room: roomId() })).status === 401, "unknown identity must be refused");
      assert((await turn({ id: roomId(), key: key(), room: roomId() }, { headers: { Origin: "https://evil.example" } })).status === 403, "cross-origin");
      const call = await newCall();
      assert((await turn({ id: call.a.id, key: key(), room: call.room })).status === 401, "wrong key must be refused");
      const r = await turn({ id: call.a.id, key: call.a.key, room: call.room });
      const info = await r.json();
      assert(r.status === 200 && info.turn === false && info.reason === "off", JSON.stringify(info));
      assert(info.iceServers.length && info.iceServers.every((s) => !s.credential && !s.username && s.urls.every((u) => u.startsWith("stun:"))), "STUN only: " + JSON.stringify(info.iceServers));
      assert(info.video.enabled === false && info.video.relay === false, JSON.stringify(info.video));
      assert(cf.issued.length === 0, "no credential may be requested while TURN is off");
      const update = await (await fetch(BASE + "/update", { headers: { Accept: "application/json" } })).json();
      assert(update.video.enabled === false && update.video.maxHeight === 720 && update.video.maxFps === 24, JSON.stringify(update.video));
      assert(!JSON.stringify(update).includes("credential") && !JSON.stringify(update).includes("turn:"), "/update must never carry relay data");
      call.close();
    });
    // بعد التفعيل قد تبقى الإعدادات القديمة في ذاكرة الخادم ثوانيَ: نكرر مكالمة جديدة حتى يسري
    const callWithTurn = async () => {
      let last;
      for (let i = 0; i < 14; i++) {
        const call = await newCall();
        last = await (await turn({ id: call.a.id, key: call.a.key, room: call.room })).json();
        if (last.turn) return { call, info: last };
        call.close();
        await sleep(1000);
      }
      throw new Error("TURN never issued: " + JSON.stringify(last));
    };
    await test("الترحيل مفعّل: بيانات مؤقتة لطرفَي الغرفة فقط، بحد لكل غرفة، ولا يتعطل شيء إن تعطل Cloudflare", async () => {
      assert((await save(null, { section: "turn-switch", turnEnabled: "1" })).status === 403, "enable without Access");
      const on = await save(token(), { section: "turn-switch", turnEnabled: "1" });
      assert(on.ok && (await on.text()).includes("فُعّل الترحيل"), "enable");
      const { call, info } = await callWithTurn();
      const relay = info.iceServers.find((s) => s.credential);
      assert(info.ttl === 7200 && cf.issued.at(-1).ttl === 7200, "ttl " + info.ttl);
      assert(relay && relay.username === cf.issued.at(-1).username && relay.credential === "secret-" + relay.username, JSON.stringify(relay));
      assert(["turn:turn.cloudflare.com:3478?transport=udp", "turn:turn.cloudflare.com:3478?transport=tcp", "turns:turn.cloudflare.com:5349?transport=tcp", "turns:turn.cloudflare.com:443?transport=tcp"].every((u) => relay.urls.includes(u))
        && relay.urls.length === 4, "UDP, TCP and TLS only: " + relay.urls);
      assert(info.iceServers.some((s) => !s.credential && s.urls.some((u) => u.startsWith("stun:"))), "STUN stays first choice");
      const callee = await (await turn({ id: call.b.id, key: call.b.key, room: call.room })).json();
      assert(callee.turn === true, "callee: " + JSON.stringify(callee));
      const stranger = { id: roomId(), key: key() };
      const sws = await reg(stranger.id, stranger.key);
      const outside = await (await turn({ id: stranger.id, key: stranger.key, room: call.room })).json();
      assert(outside.turn === false && outside.reason === "no-room" && outside.iceServers.every((s) => !s.credential), "a user outside the room: " + JSON.stringify(outside));
      const before = cf.issued.length;
      let limited;
      for (let i = 0; i < 6; i++) limited = await (await turn({ id: call.a.id, key: call.a.key, room: call.room })).json();
      assert(limited.turn === false && limited.reason === "rate-limited" && cf.issued.length === before + 5, "per-room limit: " + JSON.stringify(limited) + " issued " + (cf.issued.length - before));
      cf.fail = true;
      const other = await newCall();
      const down = await (await turn({ id: other.a.id, key: other.a.key, room: other.room })).json();
      cf.fail = false;
      assert(down.turn === false && down.reason === "upstream" && down.iceServers.length > 0, "Cloudflare down must fall back to STUN: " + JSON.stringify(down));
      sws.close(); call.close(); other.close();
    });
    await test("حماية الحصة: تنبيه ثم تحذير ثم إيقاف الإصدار عند الحد، والمكالمات المباشرة مستمرة، والعودة بعد انخفاض الاستهلاك", async () => {
      const refresh = async () => (await save(token(), { section: "turn-refresh" })).text();
      const ask = async () => { const call = await newCall(); const info = await (await turn({ id: call.a.id, key: call.a.key, room: call.room })).json(); call.close(); return info; };
      cf.alerts.length = 0;
      cf.gb = 510;
      let html = await refresh();
      assert(cf.alerts.length === 1 && cf.alerts[0].includes("510.0 GB") && html.includes("510"), "warning at 500 GB: " + JSON.stringify(cf.alerts));
      await refresh();
      assert(cf.alerts.length === 1, "the same level must not alert twice");
      assert((await ask()).turn === true, "still issuing between 500 and 800");
      cf.gb = 705; await refresh();
      assert(cf.alerts.length === 2 && cf.alerts[1].includes("تحذير"), "critical at 700 GB: " + JSON.stringify(cf.alerts));
      cf.gb = 801; html = await refresh();
      assert(cf.alerts.length === 3 && cf.alerts[2].includes("أُوقف إصدار"), "stop at 800 GB: " + JSON.stringify(cf.alerts));
      assert(html.includes("بلغ الاستهلاك حد الإيقاف"), "admin page must show the stop");
      const blocked = await ask();
      assert(blocked.turn === false && blocked.reason === "quota" && blocked.iceServers.every((s) => !s.credential), "no credentials past the limit: " + JSON.stringify(blocked));
      const raised = await save(token(), { section: "turn-limits", turnWarnGB: "850", turnCriticalGB: "900", turnLimitGB: "950", turnAudio: "1" });
      assert(raised.ok && (await ask()).turn === true, "raising the limit resumes issuing");
      await save(token(), { section: "turn-limits", turnWarnGB: "500", turnCriticalGB: "700", turnLimitGB: "800", turnAudio: "1" });
      assert((await ask()).reason === "quota", "limit restored");
      await refresh();
      assert(cf.alerts.length === 4 && cf.alerts[3].includes("أُوقف إصدار"), "changing the limits re-arms the alerts, one alert for the highest level: " + JSON.stringify(cf.alerts));
      await refresh();
      assert(cf.alerts.length === 4, "re-armed alert fires once");
      cf.graphqlFail = true;
      html = await refresh();
      cf.graphqlFail = false;
      assert(html.includes("تعذّرت قراءة الاستهلاك") && (await ask()).reason === "quota", "a failed reading must not reopen issuing");
      cf.gb = 10; await refresh(); // شهر جديد أو استهلاك منخفض
      assert((await ask()).turn === true, "issuing resumes when usage is back under the limit");
      const stats = await (await fetch(BASE + "/forceupdate?view=stats", { headers: { "Cf-Access-Jwt-Assertion": token() } })).text();
      assert(stats.includes("Connection Analytics") && stats.includes("المتبقي من الحصة المجانية") && stats.includes("990"), "usage in the dashboard");
    });
    await test("تحليلات الاتصال: المكالمة تُحسب مرة واحدة بمسارها الفعلي، وعودة طرف انقطع تنسيقه لا تنهيها، والبيانات تُلغى بعد انتهائها", async () => {
      const { call, info } = await callWithTurn();
      const username = info.iceServers.find((s) => s.credential).username;
      const host = room2(call.room, "host");
      const joined = await host.next("joined");
      assert(/^[A-Za-z0-9_-]{22}$/.test(joined.token), "v2 join must get a resume token");
      const guest = room2(call.room, "guest"); await guest.next("joined");
      guest.send({ type: "accept" }); await host.next("accept");
      host.send({ type: "offer", round: 1, sdp: "v=0" }); await guest.next("offer");
      host.send({ type: "report", event: "connected", path: "direct" });
      guest.send({ type: "report", event: "connected", path: "direct" });
      host.send({ type: "offer", round: 2, sdp: "v=0" }); // إعادة محاولة: لا تُحسب مكالمة ثانية
      host.send({ type: "report", event: "connected", path: "direct" });
      host.send({ type: "report", event: "path", path: "relay" }); // تحوّل المسار إلى الترحيل أثناء المكالمة
      await sleep(300);
      assert(!guest.has("report"), "reports must not be relayed to the peer");
      const thief = room2(call.room, "host", "&token=" + roomId());
      assert((await thief.next("rejected")).reason === "full", "a wrong token must not take the host's place");
      host.close(); // انقطع تنسيق المتصل والمكالمة قائمة
      await guest.next("peer-away");
      assert(!guest.has("peer-left"), "peer-left must wait for the grace period");
      const back = room2(call.room, "host", "&token=" + joined.token);
      assert((await back.next("joined")).resumed === true, "host resumes with its token");
      await guest.next("peer-back");
      back.send({ type: "restart" }); await guest.next("restart");
      back.send({ type: "video", on: true }); assert((await guest.next("video")).on === true, "video state is relayed");
      back.send({ type: "end" }); await guest.next("end");
      back.close(); guest.close();
      // مكالمة ثانية: طرف يغيب ولا يعود ← peer-left بعد المهلة، وتُحسب «انقطعت»
      const second = await newCall();
      const h2 = room2(second.room, "host"); await h2.next("joined");
      const g2 = room2(second.room, "guest"); await g2.next("joined");
      g2.send({ type: "accept" }); await h2.next("accept");
      h2.send({ type: "report", event: "connected", path: "direct" });
      await sleep(200);
      g2.close();
      await h2.next("peer-away");
      await h2.next("peer-left", 6000);
      h2.close();
      // ثالثة: لم يوجد مسار
      const third = await newCall();
      const h3 = room2(third.room, "host"); await h3.next("joined");
      const g3 = room2(third.room, "guest"); await g3.next("joined");
      g3.send({ type: "accept" }); await h3.next("accept");
      h3.send({ type: "no-path" }); await g3.next("no-path");
      h3.close(); g3.close();
      let csv = "";
      for (let i = 0; i < 20; i++) {
        await sleep(500);
        csv = await (await fetch(BASE + "/forceupdate?export=conn", { headers: { "Cf-Access-Jwt-Assertion": token() } })).text();
        if (/,QT,ios,cell,relay,/.test(csv) && /,QT,ios,cell,direct,/.test(csv) && /,QT,ios,cell,failed,/.test(csv) && cf.revoked.includes(username)) break;
      }
      const row = (outcome) => (new RegExp(`,QT,ios,cell,${outcome},(\\d+),(\\d+),(\\d+)`).exec(csv) || []).slice(1).map(Number);
      assert(row("relay")[0] >= 1 && row("relay")[0] >= 1, "one relayed call, not dropped: " + csv);
      assert(row("direct")[0] >= 1 && row("direct")[2] >= 1, "the vanished call counts as dropped: " + csv);
      assert(row("failed")[0] >= 1, "no-path counts as failed: " + csv);
      assert(cf.revoked.includes(username), "credentials must be revoked after the call: " + JSON.stringify(cf.revoked));
      assert(!csv.includes(call.a.id) && !csv.includes(call.room) && !csv.includes(username), "no identifiers in the export");
      const stats = await (await fetch(BASE + "/forceupdate?view=stats&country=QT", { headers: { "Cf-Access-Jwt-Assertion": token() } })).text();
      assert(stats.includes('id="conn-platform"') && stats.includes("آيفون") && stats.includes("بيانات الجوال"), "breakdown by platform and network");
      call.close(); second.close(); third.close();
    });
    await test("انقطاع التنسيق قبل تأسيس الاتصال: عودة الطرفين بالرمز، ودخول المدعو والمتصل غائب، بلا انتظار بعد الإنهاء ولا مع النسخ الأقدم", async () => {
      const setup = "&setup=1";
      const pair = async (extraHost = setup, extraGuest = setup) => {
        const room = roomId();
        const host = room2(room, "host", extraHost), hostToken = (await host.next("joined")).token;
        const guest = room2(room, "guest", extraGuest), guestToken = (await guest.next("joined")).token;
        return { room, host, guest, hostToken, guestToken };
      };
      // المتصل ينقطع وهو يرن وحده، ثم يدخل المدعو قبل عودته
      const alone = roomId();
      const h0 = room2(alone, "host", setup), t0 = (await h0.next("joined")).token;
      h0.close(); await sleep(150);
      const g0 = room2(alone, "guest", setup); await g0.next("joined");
      g0.send({ type: "accept", v: 2 });
      const h0b = room2(alone, "host", setup + "&token=" + t0);
      assert((await h0b.next("joined")).resumed === true, "ringing host resumes");
      await g0.next("peer-back");
      g0.send({ type: "accept", v: 2 }); await h0b.next("accept"); // المدعو يعيد القبول
      await sleep(1800); // بعد انقضاء المهلة: لا إبلاغ متأخر بمغادرة من عاد
      assert(!g0.has("peer-left") && !h0b.has("peer-left"), "no late peer-left after a resume");
      // المدعو ينقطع بعد القبول ويعود، والرسائل تصل بعدها
      const a = await pair();
      a.guest.send({ type: "accept", v: 2 }); await a.host.next("accept");
      a.guest.close(); await a.host.next("peer-away");
      const back = room2(a.room, "guest", setup + "&token=" + a.guestToken);
      assert((await back.next("joined")).resumed === true, "guest resumes before the connection");
      await a.host.next("peer-back");
      a.host.send({ type: "offer", round: 2, sdp: "v=0" }); assert((await back.next("offer")).round === 2, "offer reaches the resumed guest");
      // لم يعد: peer-left بعد المهلة
      back.close(); await a.host.next("peer-away"); await a.host.next("peer-left", 4000);
      // إنهاء ثم إغلاق، من المرسل أو من المستقبل: لا انتظار
      for (const type of ["end", "no-path", "mic-denied"]) {
        const b = await pair();
        b.guest.send({ type }); await b.host.next(type);
        b.host.close(); await b.guest.next("peer-left", 1000);
        assert(!b.guest.has("peer-away"), type + " must not leave the room waiting");
        b.guest.close();
      }
      // أُنهيت أثناء غيابه: يعلم فور عودته
      const c = await pair();
      c.guest.close(); await c.host.next("peer-away");
      c.host.send({ type: "end" }); await sleep(100); c.host.close(); await sleep(100);
      const late = room2(c.room, "guest", setup + "&token=" + c.guestToken);
      await late.next("end", 1500);
      // نسخة v=2 لا تعلن setup (آيفون 37 وأندرويد 6): إبلاغ فوري كما كان
      const d = await pair(setup, "");
      d.guest.close(); await d.host.next("peer-left", 1000);
      assert(!d.host.has("peer-away"), "a client that cannot come back must be reported at once");
      const e = await pair("", setup);
      e.host.close(); await e.guest.next("peer-left", 1000);
      // انقطع الطرفان معًا: كل واحد يعرف عند عودته ما فاته عن الآخر
      const f = await pair();
      f.guest.close(); await f.host.next("peer-away"); f.host.close(); await sleep(150);
      const f1 = room2(f.room, "guest", setup + "&token=" + f.guestToken); await f1.next("joined"); await f1.next("peer-away");
      const f2 = room2(f.room, "host", setup + "&token=" + f.hostToken); await f2.next("joined"); await f2.next("peer-back"); await f1.next("peer-back");
      // دخول جديد (بلا رمز) مكان الغائب: عودة لا غياب معلّق
      f1.close(); await f2.next("peer-away");
      const f3 = room2(f.room, "guest", setup); await f3.next("joined"); await f2.next("peer-back");
      // غاب الأول ثم الثاني، وانقضت مهلة الأول قبل عودة الثاني
      f3.close(); await f2.next("peer-away"); await sleep(900); f2.close(); await sleep(1000);
      const f4 = room2(f.room, "host", setup + "&token=" + f.hostToken); await f4.next("joined"); await f4.next("peer-left", 1500);
      f4.close();
      for (const x of [g0, h0b, a.host, late, d.host, e.guest]) x.close();
    });
    await test("مكالمة لم تتأسس وغاب طرفها: تُحسب «فشلت» لا «انقطعت»", async () => {
      const call = await newCall();
      const cell = async () => {
        const csv = await (await fetch(BASE + "/forceupdate?export=conn", { headers: { "Cf-Access-Jwt-Assertion": token() } })).text();
        return (/,QT,ios,wifi,failed,(\d+),(\d+),(\d+)/.exec(csv) || [0, 0, 0, 0]).slice(1).map(Number);
      };
      const before = await cell();
      const host = room2(call.room, "host", "&setup=1&net=wifi"); await host.next("joined");
      const guest = room2(call.room, "guest", "&setup=1&net=wifi"); await guest.next("joined");
      guest.send({ type: "accept", v: 2 }); await host.next("accept");
      guest.close(); await host.next("peer-left", 4000);
      host.close(); call.close();
      let after = before;
      for (let i = 0; i < 20 && after[0] === before[0]; i++) { await sleep(400); after = await cell(); }
      assert(after[0] === before[0] + 1, "counted once as failed: " + before + " → " + after);
      assert(after[2] === before[2], "not counted as dropped: " + before + " → " + after);
    });
    await test("إيقاف الترحيل يدويًا: يتوقف الإصدار فورًا وتبقى المكالمات", async () => {
      const off = await save(token(), { section: "turn-switch", turnEnabled: "0" });
      assert(off.ok, "manual stop");
      let info;
      for (let i = 0; i < 14; i++) {
        const call = await newCall();
        info = await (await turn({ id: call.a.id, key: call.a.key, room: call.room })).json();
        call.close();
        if (!info.turn) break;
        await sleep(1000);
      }
      assert(info.turn === false && info.reason === "off", JSON.stringify(info));
      const video = await save(token(), { section: "video", videoEnabled: "1", videoMaxHeight: "480", videoMaxFps: "20" });
      const update = await (await fetch(BASE + "/update", { headers: { Accept: "application/json" } })).json();
      assert(video.ok && update.video.enabled === true && update.video.maxHeight === 480 && update.video.maxFps === 20 && update.video.relay === false, JSON.stringify(update.video));
      await save(token(), { section: "video", videoMaxHeight: "720", videoMaxFps: "24" });
    });
  } finally {
    await save(token(), { section: "turn-switch", turnEnabled: "0" }).catch(() => {});
    server.close();
  }
}

let dev;
// حارس: إذا علق أي اختبار نوقف wrangler dev ونخرج بدل ترك عمليات معلّقة
setTimeout(() => { console.error("TIMEOUT: test run exceeded 420s"); stopDev(dev); process.exit(2); }, 420000).unref();
try {
  // قيم Access الحقيقية تُستبدل بقيم اختبار وخادم مفاتيح محلي
  // مفتاح اختبار لتوقيع رمز APNs، وخادم محلي يقوم مقام Apple
  const { generateKeyPairSync } = await import("node:crypto");
  const apnsKey = generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ type: "pkcs8", format: "der" }).toString("base64");
  // حساب خدمة اختباري لـFCM، وخادم محلي يقوم مقام Google
  const fcmKey = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ type: "pkcs8", format: "pem" });
  const fcmAccount = Buffer.from(JSON.stringify({ project_id: "mawja-test", client_email: "push@mawja-test.iam.gserviceaccount.com", private_key: fcmKey })).toString("base64");
  dev = await startDev(["--var", `ACCESS_TEAM_DOMAIN:${ACCESS.team}`, "--var", `ACCESS_AUD:${ACCESS.aud}`,
    "--var", `ACCESS_CERTS_URL:http://127.0.0.1:${ACCESS.certsPort}/certs`,
    "--var", `APNS_KEY:${apnsKey}`, "--var", `APNS_URL:http://127.0.0.1:${ACCESS.apnsPort}`,
    "--var", `FCM_SERVICE_ACCOUNT:${fcmAccount}`, "--var", `FCM_URL:http://127.0.0.1:${ACCESS.fcmPort}`,
    "--var", "STATS_TEST_HEADER:X-Test-Country",
    // الترحيل: خادم محلي يقوم مقام Cloudflare (إصدار البيانات وإلغاؤها، وتحليلات الاستهلاك، ومستقبل التنبيهات)
    "--var", "TURN_KEY_ID:test-turn-key", "--var", "TURN_KEY_API_TOKEN:k1-test-secret", "--var", `TURN_API_URL:http://127.0.0.1:${ACCESS.cfPort}`,
    "--var", "CF_ACCOUNT_ID:test-account", "--var", "CF_ANALYTICS_TOKEN:test-analytics", "--var", `CF_GRAPHQL_URL:http://127.0.0.1:${ACCESS.cfPort}/graphql`,
    "--var", `ALERT_WEBHOOK:http://127.0.0.1:${ACCESS.cfPort}/alert`, "--var", "ROOM_GRACE_MS:1500", "--var", "ROOM_FINAL_MS:2500"]); // الاختبارات تحدد الدولة بترويسة
  console.log("wrangler dev ready on", BASE);
  await signalingTests();
  await accessTests();
} catch (e) {
  console.error(e);
  failures++;
} finally {
  stopDev(dev);
}
console.log(`\n${results.filter((r) => r.ok).length}/${results.length} passed`);
process.exit(failures ? 1 : 0);
