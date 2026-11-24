// بديل server.js (Express + Socket.IO) في المستودع الأصلي aozk/voice-chat-demo.
// خادم التنسيق فقط: يمرّر رسائل WebRTC النصية (الدعوة، القبول، offer/answer/ice-candidate، الإنهاء) بين جهازين في غرفة خاصة.
// لا يمر عبره أي صوت، ولا يوجد TURN أو SFU في هذا المشروع.
import { DurableObject } from "cloudflare:workers";

// معرّف الغرفة: 22 حرفًا base64url = 128 بت عشوائية من crypto.getRandomValues
const ROOM_PATH = /^\/room\/([A-Za-z0-9_-]{22})$/;
const RELAYED = new Set(["accept", "mic-denied", "offer", "answer", "ice-candidate", "failed", "no-path", "end", "stats"]);
const MAX_MESSAGE = 64 * 1024;
const PROTOCOL = 1;

// هوية المستخدم: معرّف عشوائي (128 بت) ينشئه التطبيق عند أول فتح، مثل معرّف الغرفة
const USER_PATH = /^\/user\/([A-Za-z0-9_-]{22})$/;
const ID_RE = /^[A-Za-z0-9_-]{22}$/;
const LINK_PATH = /^\/u\/([A-Za-z0-9_-]{22})$/;

function landingPage(id) {
  return `<!doctype html>
<html lang="ar" dir="rtl">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>موجة — مكالمات صوتية مباشرة</title>
<style>
  body { margin: 0; font: 17px/1.7 -apple-system, system-ui, sans-serif; background: #eef3f1; color: #17312a; }
  main { max-width: 30rem; margin: 12vh auto; padding: 0 16px; text-align: center; }
  a.btn { display: block; margin: 1.5rem 0 1rem; padding: 1rem; border-radius: 14px; background: #13684f; color: #fff; font-weight: 600; text-decoration: none; }
  p { color: #5b6f68; }
  @media (prefers-color-scheme: dark) { body { background: #0f1715; color: #e3eee9; } p { color: #9db0a9; } a.btn { background: #2fa37c; color: #06120e; } }
</style>
<main>
  <h1>موجة</h1>
  <p>مكالمات صوتية مباشرة</p>
  <p>افتح هذا الرابط على آيفون مثبّت عليه تطبيق «موجة» لإضافة صاحبه إلى جهات اتصالك.</p>
  <a class="btn" href="mawja://u/${id}">فتح في التطبيق</a>
  <p>إذا لم يُفتح التطبيق، فهو غير مثبّت على هذا الجهاز.</p>
</main>
</html>`;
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

// المتصفحات ترسل Origin دائمًا مع WebSocket وPOST من موقع آخر، فنرفض ما لا يطابق موقعنا.
// التطبيق الأصلي (iOS) لا يرسل Origin أصلًا، فنقبله. الحماية الفعلية هي معرّف الغرفة العشوائي.
function originAllowed(request, url) {
  const origin = request.headers.get("Origin");
  return origin === null || origin === url.origin;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    // الرابط الشخصي: صفحة صغيرة تفتح التطبيق على جهة الاتصال (المعرّف مقيَّد بالنمط، فلا حقن في الصفحة)
    const link = LINK_PATH.exec(url.pathname);
    if (link && request.method === "GET") {
      return new Response(landingPage(link[1]), {
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
          "Referrer-Policy": "no-referrer",
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "public, max-age=3600",
        },
      });
    }
    // قناة المستخدم: يبقيها التطبيق مفتوحة ليستقبل الدعوات
    const user = USER_PATH.exec(url.pathname);
    if (user) {
      if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return new Response("WebSocket required", { status: 426 });
      if (!originAllowed(request, url)) return new Response("Forbidden", { status: 403 });
      return env.USER.get(env.USER.idFromName(user[1])).fetch(request);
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
    return env.ROOM.get(env.ROOM.idFromName(match[1])).fetch(request);
  },
};

// كائن لكل مستخدم: يثبت ملكية المعرّف بمفتاح سري، ويوصل الدعوات لصاحبه ما دام تطبيقه مفتوحًا.
// لا يمر عبره صوت ولا وصف SDP؛ المكالمة نفسها تتم في غرفة Room ثم مباشرة بين الجهازين.
export class User extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    this.recentInvites = []; // حد بسيط للإزعاج: 10 دعوات في الدقيقة لكل مستخدم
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
      for (const ws of sockets) { try { ws.send(body); } catch {} }
      return Response.json({ claimed, delivered: sockets.length > 0 });
    }
    const id = USER_PATH.exec(url.pathname)[1];
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ id, authed: false });
    return new Response(null, { status: 101, webSocket: client });
  }

  deliver(to, message) {
    return this.env.USER.get(this.env.USER.idFromName(to))
      .fetch("https://user/deliver", { method: "POST", body: JSON.stringify(message) })
      .then((r) => r.json());
  }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== "string" || raw.length > 4096) return ws.close(1008, "Invalid");
    let msg;
    try { msg = JSON.parse(raw); } catch { return ws.close(1008, "Invalid"); }
    const att = ws.deserializeAttachment();
    const reply = (m) => ws.send(JSON.stringify(m));

    if (!att.authed) {
      // أول رسالة يجب أن تكون register. أول من يسجّل المعرّف يملكه، وبعدها لا يدخل إلا بنفس المفتاح.
      if (msg?.type !== "register" || typeof msg.key !== "string" || msg.key.length < 32 || msg.key.length > 200) {
        return ws.close(1008, "Register first");
      }
      const hash = await sha256(msg.key);
      const stored = await this.ctx.storage.get("keyHash");
      if (stored === undefined) await this.ctx.storage.put("keyHash", hash);
      else if (stored !== hash) { reply({ type: "rejected", reason: "wrong-key" }); return ws.close(4001, "wrong-key"); }
      for (const other of this.online()) { // جهاز واحد لكل معرّف
        try { other.send(JSON.stringify({ type: "replaced" })); other.close(4002, "replaced"); } catch {}
      }
      ws.serializeAttachment({ ...att, authed: true });
      return reply({ type: "registered", id: att.id, created: stored === undefined, protocol: PROTOCOL });
    }

    const to = msg?.to;
    if (!["invite", "decline", "cancel"].includes(msg?.type)) return;
    if (typeof to !== "string" || !ID_RE.test(to) || to === att.id) return reply({ type: "invite-failed", to, reason: "bad-id" });

    if (msg.type === "invite") {
      const now = Date.now();
      this.recentInvites = this.recentInvites.filter((t) => now - t < 60000);
      if (this.recentInvites.length >= 10) return reply({ type: "invite-failed", to, reason: "rate-limited" });
      this.recentInvites.push(now);
      const name = typeof msg.name === "string" ? msg.name.slice(0, MAX_NAME) : "";
      const room = randomId();
      const res = await this.deliver(to, { type: "invite", from: att.id, name, room });
      if (res.delivered) return reply({ type: "invite-sent", to, room });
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

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    // نبضات الإبقاء على الاتصال يرد عليها Cloudflare دون إيقاظ الكائن
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  peers() {
    return this.ctx.getWebSockets().filter((ws) => ws.readyState === WebSocket.OPEN);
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

  async fetch(request) {
    const role = new URL(request.url).searchParams.get("role");
    const peers = this.peers();
    const roles = peers.map((ws) => this.roleOf(ws));

    if (peers.length >= 2) return this.reject("full");
    if (role === "host" && peers.length > 0) return this.reject("in-use");
    if (role === "guest") {
      if (!roles.includes("host")) return this.reject("no-host");
      if (roles.includes("guest")) return this.reject("full");
    }

    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server); // Hibernation API: لا رسوم مدة أثناء الخمول
    server.serializeAttachment({ role });
    server.send(JSON.stringify({ type: "joined", role, protocol: PROTOCOL }));
    if (role === "guest") this.broadcast(server, { type: "peer-joined" });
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

  webSocketMessage(sender, raw) {
    if (typeof raw !== "string" || raw.length > MAX_MESSAGE) return sender.close(1008, "Invalid");
    let msg;
    try { msg = JSON.parse(raw); } catch { return sender.close(1008, "Invalid"); }
    if (!RELAYED.has(msg?.type)) return;
    this.broadcast(sender, raw);
  }

  webSocketClose(ws) {
    try { ws.close(1000, "Bye"); } catch {}
    this.broadcast(ws, { type: "peer-left" });
  }

  webSocketError(ws) {
    this.webSocketClose(ws);
  }
}
