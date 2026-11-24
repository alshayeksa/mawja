// تجربة مكالمة صوتية مباشرة عبر WebRTC — مبنية على public/main.js في aozk/voice-chat-demo.
// التنسيق عبر WebSocket إلى Durable Object، والصوت نفسه نظير-لنظير فقط (STUN بدون TURN).

const cfg = {
  iceServers: [{ urls: ["stun:stun.cloudflare.com:3478", "stun:stun.l.google.com:19302"] }],
  attemptTimeoutMs: 30000, // مهلة كل محاولة قبل اعتبارها فاشلة
  gatherTimeoutMs: 6000,   // أقصى انتظار لجمع المرشحين قبل إرسال SDP
  statsMs: 1000,
  shareStatsMs: 3000,
  pingMs: 25000,
  maxAttempts: 2,          // محاولة أولى + إعادة محاولة تلقائية واحدة
  ...(window.__dcConfig || {}), // للاختبارات الآلية فقط
};
// شرط أساسي: لا خوادم ترحيل إطلاقًا
for (const s of cfg.iceServers) {
  for (const u of [].concat(s.urls)) if (!/^stuns?:/.test(u)) throw new Error("STUN only: " + u);
}

const $ = (id) => document.getElementById(id);
const ROOM_RE = /^[A-Za-z0-9_-]{22}$/;
const hashRoom = location.hash.slice(1);
const isGuest = hashRoom.length > 0;
const room = isGuest ? hashRoom : newRoomId();

let ws = null, stream = null, pc = null;
let attempt = 0, attemptTimer = 0, statsTimer = 0, shareTimer = 0, pingTimer = 0;
let done = false, connectedOnce = false, accepted = false, wsLost = false;
let lastStats = null, lastRecv = 0, lastSent = 0, lastDiag = null;
let pendingCandidates = [];
// سجل المرشحات التي مرّت عبر التنسيق في كل محاولة (النوع والعائلة والشبكة فقط، بلا عناوين) وأخطاء WebRTC
let sigLog = { sent: [], received: [], errors: [] };
let lastRemote = null; // آخر تشخيص أرسله الطرف الآخر
let audioInfo = {}; // إعدادات الميكروفون الفعلية: إلغاء الصدى وكتم الضوضاء
const BROWSER = browserName();
let wakeLock = null; // يبقي الشاشة مضاءة أثناء المكالمة (Safari 16.4+) // مرشحات وصلت قبل ضبط الوصف البعيد

function newRoomId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// ---------- الواجهة ----------
function say(text, tone = "") {
  const el = $("status");
  el.textContent = text;
  el.className = "status" + (tone ? " " + tone : "");
}
function hint(text) {
  $("hint").textContent = text || "";
  $("hint").hidden = !text;
}
function stage(name, state, note) {
  const li = document.querySelector(`[data-stage="${name}"]`);
  li.dataset.state = state;
  if (note) li.querySelector("small").textContent = note;
}
function show(id, visible) { $(id).hidden = !visible; }

const CANDIDATE_LABEL = {
  host: "host · شبكة محلية مباشرة",
  srflx: "srflx · عنوان عام عبر STUN (مباشر)",
  prflx: "prflx · مباشر اكتُشف أثناء الفحص",
  relay: "relay · ترحيل (غير متوقع!)",
};
const label = (t) => (t ? CANDIDATE_LABEL[t] || t : "غير متاح");
const num = (n) => (typeof n === "number" ? n.toLocaleString("ar") : "غير متاح");

function renderDl(id, rows) {
  const dl = $(id);
  dl.replaceChildren(...rows.map(([k, v]) => {
    const div = document.createElement("div");
    const dt = document.createElement("dt");
    const dd = document.createElement("dd");
    dt.textContent = k;
    dd.textContent = v;
    div.append(dt, dd);
    return div;
  }));
}

// ---------- التنسيق ----------
function send(type, data = {}) {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type, ...data }));
}

function connectSignaling(role) {
  stage("signal", "active", role === "host" ? "جاري فتح الغرفة…" : "جاري التحقق من الدعوة…");
  const proto = location.protocol === "https:" ? "wss://" : "ws://";
  ws = new WebSocket(`${proto}${location.host}/room/${room}?role=${role}`);
  ws.onmessage = (e) => {
    if (e.data === "pong") return;
    let msg;
    try { msg = JSON.parse(e.data); } catch { return; }
    handle(msg).catch((err) => {
      console.error(err);
      finish("path", "تعذّر تجهيز المسار الصوتي في المتصفح.", { notify: true });
    });
  };
  ws.onclose = () => {
    clearInterval(pingTimer);
    if (done) return;
    if (connectedOnce && pc && ["connected", "completed"].includes(pc.iceConnectionState)) {
      // الصوت مباشر ولا يعتمد على الخادم، فنكمل المكالمة
      wsLost = true;
      hint("انقطع خادم التنسيق، لكن المكالمة المباشرة مستمرة. الإنهاء من هنا قد لا يصل للطرف الآخر فورًا.");
      return;
    }
    finish("signal", "انقطع الاتصال بخادم التنسيق قبل اكتمال المكالمة.");
  };
  pingTimer = setInterval(() => { if (ws?.readyState === WebSocket.OPEN) ws.send("ping"); }, cfg.pingMs);
}

const REJECT_TEXT = {
  "no-host": "الدعوة غير متاحة: صاحب الدعوة أغلق الصفحة أو انتهت الجلسة. اطلب رابطًا جديدًا.",
  full: "الغرفة ممتلئة. هذه الدعوة مستخدمة بين جهازين بالفعل.",
  "in-use": "هذه الغرفة مستخدمة. أنشئ دعوة جديدة.",
};

async function handle(msg) {
  if (done) return;
  switch (msg.type) {
    case "joined":
      if (isGuest) {
        stage("signal", "active", "الدعوة صالحة، بانتظار قبولك");
        say("وصلتك دعوة لمكالمة صوتية.");
        $("startCall").textContent = "قبول المكالمة";
        $("startCall").disabled = false;
        show("startCall", true);
      } else {
        const link = `${location.origin}/#${room}`;
        $("link").value = link;
        show("invite", true);
        show("share", Boolean(navigator.share));
        show("callControls", true); show("micStatus", true);
        stage("signal", "active", "الغرفة جاهزة، بانتظار فتح الرابط");
        say("أرسل رابط الدعوة للطرف الآخر.");
      }
      break;
    case "rejected":
      stage("signal", "fail", "رُفض الدخول للغرفة");
      finish("signal", REJECT_TEXT[msg.reason] || "تعذّر الدخول للغرفة.");
      break;
    case "peer-joined":
      stage("signal", "active", "الطرف الآخر فتح الدعوة، بانتظار القبول");
      say("الطرف الآخر فتح الدعوة…");
      break;
    case "accept":
      if (isGuest || accepted) return;
      accepted = true;
      show("invite", false);
      stage("signal", "ok", "وصلت الدعوة وتم القبول");
      await startAttempt(1);
      break;
    case "mic-denied":
      stage("signal", "ok", "وصلت الدعوة");
      finish("mic", "لم يسمح الطرف الآخر بالميكروفون (أو تعذّر فتحه عنده)، فلم تبدأ المكالمة.");
      break;
    case "offer":
      if (!isGuest || msg.round <= attempt) return;
      await answerOffer(msg);
      break;
    case "answer":
      if (isGuest || msg.round !== attempt || !pc) return;
      logSdpCandidates("received", msg.sdp);
      await pc.setRemoteDescription({ type: "answer", sdp: msg.sdp }).catch((e) => { logError("setRemoteDescription(answer)", e); throw e; });
      flushCandidates(pc);
      break;
    case "ice-candidate":
      if (msg.round !== attempt || !pc) return;
      logCandidate("received", msg.candidate?.candidate, "trickle");
      if (pc.remoteDescription) pc.addIceCandidate(msg.candidate).catch((e) => logError("addIceCandidate", e));
      else pendingCandidates.push(msg.candidate);
      break;
    case "failed":
      if (!isGuest) attemptFailed(msg.round);
      break;
    case "no-path":
      noPath();
      break;
    case "stats":
      renderRemoteStats(msg);
      break;
    case "end":
      finish("peer", "أنهى الطرف الآخر المكالمة.");
      break;
    case "peer-left":
      finish("peer", "غادر الطرف الآخر الصفحة أو انقطع اتصاله.");
      break;
  }
}

// ---------- الميكروفون ----------
async function openMic() {
  stage("mic", "active", "بانتظار إذن الميكروفون…");
  if (!navigator.mediaDevices?.getUserMedia) {
    stage("mic", "fail", "المتصفح لا يتيح الميكروفون هنا");
    return { error: "المتصفح لا يسمح بالميكروفون في هذه الصفحة. افتحها عبر رابط https في Safari أو Chrome." };
  }
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    const st = stream.getAudioTracks()[0]?.getSettings?.() || {};
    audioInfo = { aec: st.echoCancellation, ns: st.noiseSuppression, agc: st.autoGainControl };
    stage("mic", "ok", audioInfo.aec === false ? "الميكروفون يعمل · إلغاء الصدى غير مفعّل!" : "الميكروفون يعمل");
    return {};
  } catch (err) {
    const texts = {
      NotAllowedError: "رُفض إذن الميكروفون. في الآيفون: اضغط «aA» في شريط العنوان ← إعدادات الموقع ← الميكروفون ← سماح، ثم أعد المحاولة.",
      SecurityError: "رُفض إذن الميكروفون لأسباب أمنية في المتصفح.",
      NotFoundError: "لم يُعثر على ميكروفون في هذا الجهاز.",
      NotReadableError: "الميكروفون مشغول بتطبيق آخر (مثل مكالمة جارية). أغلقه وأعد المحاولة.",
    };
    stage("mic", "fail", err.name === "NotAllowedError" ? "الإذن مرفوض" : "تعذّر فتح الميكروفون");
    return { error: texts[err.name] || "تعذّر فتح الميكروفون: " + err.name };
  }
}

// ---------- WebRTC ----------
function newPeer(round) {
  closePeer();
  attempt = round;
  const conn = new RTCPeerConnection({ iceServers: cfg.iceServers, iceTransportPolicy: "all" });
  pc = conn;
  for (const track of stream.getTracks()) conn.addTrack(track, stream);
  pendingCandidates = [];
  sigLog = { sent: [], received: [], errors: [] };
  // Trickle: المرشحات التي تتأخر بعد إرسال الوصف تُرسل وحدها، فلا يضيع مرشّح بطيء (مثل srflx على بيانات الجوال)
  conn.onicecandidate = (e) => {
    if (e.candidate && conn.descriptionSent && pc === conn && !done) {
      send("ice-candidate", { round, candidate: e.candidate.toJSON() });
      logCandidate("sent", e.candidate.candidate, "trickle");
    }
  };

  conn.ontrack = (e) => {
    const audio = $("audio");
    audio.srcObject = e.streams[0] || new MediaStream([e.track]);
    audio.play().then(() => show("play", false)).catch(() => show("play", true));
  };
  conn.oniceconnectionstatechange = () => {
    if (pc !== conn || done) return;
    const s = conn.iceConnectionState;
    if (s === "connected" || s === "completed") {
      clearTimeout(attemptTimer);
      connectedOnce = true;
      stage("path", "ok", `مسار مباشر · المحاولة ${round} من ${cfg.maxAttempts}`);
      say("متصل مباشرة. تكلموا وتأكدوا أن الصوت يُسمع بالاتجاهين.", "ok");
      hint("");
    } else if (s === "disconnected" && connectedOnce) {
      say("الاتصال غير مستقر… ننتظر عودته.", "warn");
    } else if (s === "failed") {
      if (connectedOnce) {
        stage("path", "fail", "انقطع المسار المباشر بعد أن عمل");
        finish("path", "انقطع مسار الصوت المباشر (تغيّرت الشبكة غالبًا).", { notify: true });
      } else if (isGuest) {
        send("failed", { round });
      } else {
        attemptFailed(round);
      }
    }
  };
  stage("path", "active", `جاري البحث عن مسار مباشر · المحاولة ${round} من ${cfg.maxAttempts}`);
  say(round === 1 ? "جاري إنشاء الاتصال المباشر…" : "تعذّرت المحاولة الأولى، جاري إعادة المحاولة تلقائيًا…", round === 1 ? "" : "warn");
  if (!isGuest) attemptTimer = setTimeout(() => attemptFailed(round), cfg.attemptTimeoutMs);
  startStats();
  startShareStats(); // نشارك التشخيص من البداية، ليظهر عند الطرفين حتى لو فشل الاتصال
  return conn;
}

// ننتظر جمع المرشحين حتى حد أقصى ثم نرسل الوصف؛ ما يتأخر بعده يُرسل كـ"candidate"
async function transmit(conn, description, round) {
  await conn.setLocalDescription(description);
  if (conn.iceGatheringState !== "complete") {
    await new Promise((resolve) => {
      const stop = () => { clearTimeout(limit); conn.removeEventListener("icegatheringstatechange", check); resolve(); };
      const check = () => { if (conn.iceGatheringState === "complete") stop(); };
      const limit = setTimeout(stop, cfg.gatherTimeoutMs);
      conn.addEventListener("icegatheringstatechange", check);
    });
  }
  if (pc !== conn || done) return;
  conn.descriptionSent = true; // ما بعده يُرسل عبر onicecandidate
  send(description.type, { round, sdp: conn.localDescription.sdp });
  logSdpCandidates("sent", conn.localDescription.sdp);
}

async function startAttempt(round) {
  const conn = newPeer(round);
  await transmit(conn, await conn.createOffer(), round);
}

async function answerOffer(msg) {
  const conn = newPeer(msg.round);
  logSdpCandidates("received", msg.sdp);
  await conn.setRemoteDescription({ type: "offer", sdp: msg.sdp }).catch((e) => { logError("setRemoteDescription(offer)", e); throw e; });
  flushCandidates(conn);
  await transmit(conn, await conn.createAnswer(), msg.round);
}

// "candidate:F 1 udp PRIO ADDR PORT typ TYPE ... network-cost N" → "srflx IPv4 udp Wi-Fi" (بدون العنوان)
function candidateSummary(str) {
  if (!str) return "نهاية المرشحات";
  const f = str.replace(/^a=/, "").split(" ");
  const addr = f[4] || "";
  const fam = addr.endsWith(".local") ? "mDNS" : addr.includes(":") ? "IPv6" : addr ? "IPv4" : "?";
  const costIdx = f.indexOf("network-cost");
  const cost = costIdx > 0 ? Number(f[costIdx + 1]) : null;
  // قيم libwebrtc: 0 سلكي، 10 Wi-Fi، 999 غير معروف (iOS يرسلها غالبًا)، وما بينها خلوي حسب الجيل — نعرض الرقم عند الشك
  const net = cost == null ? "" : cost === 0 ? "سلكي" : cost === 10 ? "Wi-Fi" : cost === 999 ? "شبكة غير معروفة" : `تكلفة شبكة ${cost}`;
  return [f[7] || "?", fam, (f[2] || "").toLowerCase(), net].filter(Boolean).join(" ");
}
function logCandidate(dir, str, via) {
  sigLog[dir].push(`${candidateSummary(str)} (${via})`);
}
function logSdpCandidates(dir, sdp) {
  for (const line of (sdp || "").split(/\r?\n/)) if (line.startsWith("a=candidate:")) logCandidate(dir, line, "SDP");
}
function logError(where, e) {
  sigLog.errors.push(`${where}: ${e?.name || "Error"} ${String(e?.message || "").slice(0, 120)}`);
}

function flushCandidates(conn) {
  const list = pendingCandidates;
  pendingCandidates = [];
  for (const c of list) conn.addIceCandidate(c).catch((e) => logError("addIceCandidate", e));
}

// صاحب الدعوة هو من يقرر إعادة المحاولة، حتى لا يبدأ الطرفان محاولتين متعارضتين
function attemptFailed(round) {
  if (done || connectedOnce || round !== attempt) return;
  clearTimeout(attemptTimer);
  if (attempt < cfg.maxAttempts) {
    startAttempt(attempt + 1).catch(() => noPath(true));
  } else {
    noPath(true);
  }
}

function noPath(notify = false) {
  if (done) return;
  if (notify) send("no-path");
  stage("path", "fail", `فشلت ${cfg.maxAttempts} محاولات لإنشاء مسار مباشر`);
  finish("no-path", "تعذّر الاتصال المباشر، جرّب شبكة ثانية.");
}

function closePeer() {
  clearTimeout(attemptTimer);
  const old = pc;
  pc = null;
  if (old) { old.ontrack = old.oniceconnectionstatechange = old.onicecandidate = null; old.close(); }
}

// ---------- الإحصاءات ----------
function startStats() {
  clearInterval(statsTimer);
  statsTimer = setInterval(collectStats, cfg.statsMs);
}
function startShareStats() {
  clearInterval(shareTimer);
  shareTimer = setInterval(() => { if (lastStats) send("stats", lastStats); }, cfg.shareStatsMs);
}

async function collectStats() {
  if (!pc) return;
  const conn = pc;
  const report = await conn.getStats();
  if (conn !== pc) return;
  let pair = null, outbound = null, inbound = null, remoteInbound = null;
  report.forEach((r) => {
    if (r.type === "transport" && r.selectedCandidatePairId) pair = report.get(r.selectedCandidatePairId) || pair;
    const kind = r.kind || r.mediaType;
    if (r.type === "outbound-rtp" && kind === "audio") outbound = r;
    if (r.type === "inbound-rtp" && kind === "audio") inbound = r;
    if (r.type === "remote-inbound-rtp" && kind === "audio") remoteInbound = r;
  });
  if (!pair) {
    report.forEach((r) => {
      if (r.type === "candidate-pair" && r.state === "succeeded" && (r.selected || r.nominated)) pair = pair || r;
    });
  }
  lastDiag = iceDiagnosis(report);
  const local = pair && report.get(pair.localCandidateId);
  const remote = pair && report.get(pair.remoteCandidateId);
  const rtt = pair?.currentRoundTripTime ?? remoteInbound?.roundTripTime;

  // نقرأ الأنواع والعدادات فقط، ولا نقرأ address/ip/port إطلاقًا
  lastStats = {
    local: local?.candidateType || null,
    remote: remote?.candidateType || null,
    protocol: local?.protocol || null,
    network: local?.networkType || null,
    sent: outbound?.packetsSent ?? null,
    recv: inbound?.packetsReceived ?? null,
    lost: inbound?.packetsLost ?? null,
    rtt: typeof rtt === "number" ? Math.round(rtt * 1000) : null,
    aec: audioInfo.aec ?? null,
    browser: BROWSER,
    jitter: typeof inbound?.jitter === "number" ? Math.round(inbound.jitter * 1000) : null,
    // نسبة الصوت الذي "رقّعه" المتصفح لتعويض حزم تأخرت أو ضاعت؛ ارتفاعها يُسمع كتقطّع أو صوت معدني
    concealed: inbound?.totalSamplesReceived > 0 && typeof inbound.concealedSamples === "number"
      ? Math.round((inbound.concealedSamples / inbound.totalSamplesReceived) * 1000) / 10 : null,
    buffer: inbound?.jitterBufferEmittedCount > 0 && typeof inbound.jitterBufferDelay === "number"
      ? Math.round((inbound.jitterBufferDelay / inbound.jitterBufferEmittedCount) * 1000) : null,
    cands: lastDiag.localText,
    nat: lastDiag.local.nat,
    ice: conn.iceConnectionState,
  };
  renderDl("localStats", [
    ["المحاولة", `${attempt} من ${cfg.maxAttempts}`],
    ["حالة ICE", conn.iceConnectionState],
    ["مرشّح هذا الجهاز المستخدم", label(lastStats.local)],
    ["مرشّح الطرف الآخر المستخدم", label(lastStats.remote)],
    ["البروتوكول", lastStats.protocol ? lastStats.protocol.toUpperCase() : "غير متاح"],
    ...(lastStats.network ? [["نوع الشبكة", lastStats.network]] : []),
    ["حزم صوت مرسلة", num(lastStats.sent)],
    ["حزم صوت مستقبلة", num(lastStats.recv)],
    ["حزم مفقودة", num(lastStats.lost)],
    ["زمن الذهاب والإياب", lastStats.rtt != null ? `${lastStats.rtt} ms` : "غير متاح"],
    ["تذبذب وصول الحزم (jitter)", lastStats.jitter != null ? `${lastStats.jitter} ms` : "غير متاح"],
    ["صوت مرقّع (تعويض تقطّع)", lastStats.concealed != null ? `${lastStats.concealed}%` : "غير متاح"],
    ["تأخير مخزن الصوت", lastStats.buffer != null ? `${lastStats.buffer} ms` : "غير متاح"],
    ["المتصفح", BROWSER],
    ["إلغاء الصدى", onOff(audioInfo.aec)],
    ["كتم الضوضاء", onOff(audioInfo.ns)],
    ["مرشّحات هذا الجهاز", lastDiag.localText],
    ["مرشّحات وصلت من الطرف الآخر", lastDiag.remoteText],
    ["أزواج مسارات مجرّبة", lastDiag.pairsText],
    ["فحوص الاتصال", lastDiag.checksText],
    ["مرشحات أُرسلت عبر التنسيق", String(sigLog.sent.length)],
    ["مرشحات وصلت عبر التنسيق", String(sigLog.received.length)],
    ["أخطاء WebRTC", sigLog.errors.length ? sigLog.errors.join(" | ") : "لا شيء"],
    ["سلوك NAT لهذا الجهاز", NAT_LABEL[lastDiag.local.nat]],
    ["سلوك NAT للطرف الآخر", NAT_LABEL[lastDiag.remote.nat]],
    ["الطرفان خلف نفس الشبكة العامة", lastDiag.sameNet == null ? "غير معروف" : lastDiag.sameNet ? "نعم" : "لا"],
  ]);

  if (connectedOnce) {
    const sending = (lastStats.sent || 0) > lastSent;
    const receiving = (lastStats.recv || 0) > lastRecv;
    if (sending && receiving) stage("audio", "ok", "حزم الصوت تُرسل وتُستقبل");
    else if (sending) stage("audio", "active", "نرسل الصوت، ولا تصل حزم من الطرف الآخر حاليًا");
    else if (receiving) stage("audio", "active", "تصل حزم، لكن لا يُرسل صوت من هنا");
    else stage("audio", "active", "لا تتحرك عدادات الحزم");
    lastSent = lastStats.sent || 0;
    lastRecv = lastStats.recv || 0;
  }
}

const NAT_LABEL = {
  none: "لا عنوان عام (بعد)",
  normal: "عادي: عنوان عام واحد، يسمح بالمسار المباشر غالبًا",
  symmetric: "متماثل: عنوانان عامان مختلفان، يمنع المسار المباشر غالبًا",
};

// عائلة العنوان فقط (IPv4/IPv6/mDNS) — العنوان نفسه لا يُعرض ولا يُخزَّن ولا يُرسل
function family(c) {
  const a = c.address || c.ip || "";
  if (!a) return "";
  if (a.endsWith(".local")) return "mDNS";
  return a.includes(":") ? "IPv6" : "IPv4";
}

function iceDiagnosis(report) {
  const collect = (type) => {
    const counts = {}, types = new Set(), fams = new Set(), srflxByFam = {}, publicAddrs = new Set();
    report.forEach((r) => {
      if (r.type !== type) return;
      const fam = family(r);
      const key = r.candidateType + (fam ? " " + fam : "");
      counts[key] = (counts[key] || 0) + 1;
      types.add(r.candidateType);
      if (fam && fam !== "mDNS") fams.add(fam);
      if (r.candidateType === "srflx") {
        srflxByFam[fam] = (srflxByFam[fam] || 0) + 1;
        publicAddrs.add(r.address || r.ip); // للمقارنة فقط داخل الذاكرة؛ لا يُعرض ولا يُرسل
      }
    });
    // سلوك NAT: من شبكة واحدة نسأل خادمي STUN. عنوان عام واحد = NAT عادي، وعنوانان مختلفان = NAT متماثل
    const srflxMax = Math.max(0, ...Object.values(srflxByFam));
    const nat = srflxMax === 0 ? "none" : srflxMax >= 2 ? "symmetric" : "normal";
    const text = Object.entries(counts).map(([k, n]) => `${k} ×${n}`).join("، ") || "لا شيء";
    return { text, types, fams, nat, publicAddrs, total: Object.values(counts).reduce((a, b) => a + b, 0) };
  };
  const local = collect("local-candidate");
  const remote = collect("remote-candidate");
  const states = {};
  const checks = { sent: 0, responses: 0, received: 0 };
  const pairLines = [];
  report.forEach((r) => {
    if (r.type !== "candidate-pair") return;
    states[r.state] = (states[r.state] || 0) + 1;
    checks.sent += r.requestsSent || 0;
    checks.responses += r.responsesReceived || 0;
    checks.received += r.requestsReceived || 0;
    const lc = report.get(r.localCandidateId) || {}, rc = report.get(r.remoteCandidateId) || {};
    pairLines.push(`${lc.candidateType || "?"} ${family(lc) || "?"} ${lc.protocol || ""} ↔ ${rc.candidateType || "?"} ${family(rc) || "?"}: ${r.state} (أرسل ${r.requestsSent ?? "?"}، ردود ${r.responsesReceived ?? "?"}، وصل ${r.requestsReceived ?? "?"})`);
  });
  const pairsText = Object.entries(states).map(([k, n]) => `${k} ${n}`).join("، ") || "لا شيء";
  const checksText = `أرسل ${checks.sent} · ردود ${checks.responses} · وصل من الطرف الآخر ${checks.received}`;
  let sameNet = null;
  if (local.publicAddrs.size && remote.publicAddrs.size) sameNet = [...local.publicAddrs].some((a) => remote.publicAddrs.has(a));
  // الطرف الآخر يرسل تقييمه لسلوك NAT عنده، وهو أدق من استنتاجنا من مرشحاته
  if (lastRemote?.nat && lastRemote.nat !== "none") remote.nat = lastRemote.nat;
  return { local, remote, sameNet, localText: local.text, remoteText: remote.text, pairsText, checksText, pairLines };
}

function explainNoPath(d) {
  if (!d) return "";
  const pub = (x) => x.types.has("srflx") || x.types.has("prflx");
  const sym = (x) => x.nat === "symmetric";
  if (d.sameNet) {
    return "السبب المرجّح: الجهازان خلف نفس الشبكة العامة (نفس الراوتر)، ومع ذلك لم يتصلا. غالبًا الراوتر يعزل الأجهزة عن بعضها (شبكة ضيوف، أو خيار «AP/Client Isolation»، أو شبكة عامة أو مكتبية). جرّبوا الشبكة الرئيسية للراوتر أو اجعلوا أحدهما على بيانات الجوال.";
  }
  if (sym(d.local) || sym(d.remote)) {
    const who = sym(d.local) && sym(d.remote) ? "الجهازان خلف" : sym(d.local) ? "هذا الجهاز خلف" : "الطرف الآخر خلف";
    return `السبب المرجّح: ${who} NAT متماثل (ظهر عنوانان عامان مختلفان من خادمي STUN لنفس الشبكة). هذا شائع في شبكات الجوال (CGNAT) ولا يسمح بمسار مباشر مع شبكة عادية بدون خادم ترحيل. جرّبوا شركة جوال أخرى أو اجعلوا الطرفين على واي فاي.`;
  }
  if (!pub(d.local)) return "السبب المرجّح: هذا الجهاز لم يحصل على عنوان عام من STUN. غالبًا UDP محجوب على شبكته (VPN أو جدار حماية أو شبكة عمل).";
  if (d.remote.total === 0) return "السبب المرجّح: لم تصل أي مرشحات من الطرف الآخر.";
  if (!pub(d.remote)) return "السبب المرجّح: الطرف الآخر لم يحصل على عنوان عام من STUN. غالبًا UDP محجوب على شبكته.";
  const common = [...d.local.fams].some((f) => d.remote.fams.has(f));
  if (d.local.fams.size && d.remote.fams.size && !common) {
    return `السبب المرجّح: هذا الجهاز على ${[...d.local.fams].join("/")} فقط، والطرف الآخر على ${[...d.remote.fams].join("/")} فقط. لا يوجد نوع عنوان مشترك، فلا يمكن مسار مباشر.`;
  }
  return "السبب المرجّح: الطرفان حصلا على عناوين عامة، لكن NAT منع المسار المباشر. غالبًا NAT متماثل (CGNAT) لدى مشغّل الجوال. بدون خادم ترحيل لن يتصل هذا الزوج من الشبكات، فجرّبوا مشغّلًا أو شبكة أخرى.";
}

function onOff(v) {
  return v === true ? "مفعّل" : v === false ? "غير مفعّل ⚠️" : "غير معروف";
}

function browserName() {
  const ua = navigator.userAgent;
  const os = /iPhone|iPad|iPod/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : "";
  const name = /SamsungBrowser/.test(ua) ? "Samsung Internet" : /CriOS/.test(ua) ? "Chrome" : /FxiOS|Firefox/.test(ua) ? "Firefox"
    : /EdgiOS|Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "متصفح آخر";
  return os ? `${name} (${os})` : name;
}

// تنبيه الصدى: من لا يعمل عنده إلغاء الصدى يُرجع صوت الطرف الآخر إليه
function echoHint(remote) {
  if (done || !connectedOnce) return;
  if (remote?.aec === false) hint("إلغاء الصدى غير مفعّل عند الطرف الآخر، لذلك قد تسمع صوتك يرجع إليك. الحل: سماعات عنده أو خفض صوت مكبره.");
  else if (audioInfo.aec === false) hint("إلغاء الصدى غير مفعّل في متصفحك، فالطرف الآخر قد يسمع صدى صوته. استخدم سماعات أو جرّب متصفحًا آخر.");
}

function renderRemoteStats(s) {
  lastRemote = s;
  echoHint(s);
  renderDl("remoteStats", [
    ["متصفحه", s.browser || "غير معروف"],
    ["حالة ICE عنده", s.ice || "غير معروف"],
    ["مرشّحاته", s.cands || "غير معروف"],
    ["سلوك NAT عنده", NAT_LABEL[s.nat] || "غير معروف"],
    ["إلغاء الصدى عنده", onOff(s.aec ?? undefined)],
    ["مرشّحه المستخدم", label(s.local)],
    ["مرشّحك كما يراه", label(s.remote)],
    ["حزم أرسلها", num(s.sent)],
    ["حزم استقبلها", num(s.recv)],
  ]);
}

// ---------- إبقاء الشاشة مضاءة ----------
// Safari يوقف الصوت إذا قُفلت الشاشة، فنطلب Wake Lock إن كان متاحًا
async function keepAwake() {
  try { if (!done && navigator.wakeLock && document.visibilityState === "visible") wakeLock = await navigator.wakeLock.request("screen"); }
  catch {}
}
document.addEventListener("visibilitychange", () => { if (stream && !done && document.visibilityState === "visible") keepAwake(); });

// ---------- الإنهاء ----------
// kind: ended | peer | no-path | mic | signal | path
function finish(kind, message, { notify = false } = {}) {
  if (done) return;
  if (notify) send("end");
  done = true;
  clearTimeout(attemptTimer);
  clearInterval(statsTimer);
  clearInterval(shareTimer);
  clearInterval(pingTimer);
  // آخر لقطة للعدادات ثم الإغلاق، ثم شرح سبب الفشل إن وُجد
  collectStats().catch(() => {}).finally(() => {
    closePeer();
    if (kind === "no-path") hint("توقفت التجربة عند: إنشاء مسار الصوت. " + explainNoPath(lastDiag));
    if (attempt > 0) sendReport(kind);
  });
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  wakeLock?.release().catch(() => {});
  wakeLock = null;
  try { ws?.close(1000, "done"); } catch {}
  $("audio").srcObject = null;

  const tone = kind === "ended" ? "" : kind === "peer" ? "warn" : "fail";
  say(message, tone);
  const where = { mic: "توقفت التجربة عند: الميكروفون.", signal: "توقفت التجربة عند: التنسيق.", "no-path": "توقفت التجربة عند: إنشاء مسار الصوت.", path: "توقفت التجربة عند: مسار الصوت." }[kind];
  hint(where || "");
  if (kind === "no-path" || kind === "path") $("details").open = true;
  if (kind === "peer" && !connectedOnce && attempt > 0) stage("path", "fail", "لم يكتمل قبل مغادرة الطرف الآخر");
  document.body.dataset.result = kind;

  for (const id of ["invite", "callControls", "micStatus", "play"]) show(id, false);
  const btn = $("startCall");
  btn.textContent = "دعوة جديدة";
  btn.disabled = false;
  btn.onclick = () => { location.href = "/"; };
  show("startCall", true);
}

// ---------- الأحداث ----------
$("copy").onclick = async () => {
  try { await navigator.clipboard.writeText($("link").value); say("نُسخ رابط الدعوة. أرسله للطرف الآخر."); }
  catch { $("link").select(); }
};
$("share").onclick = () => navigator.share({ title: "دعوة لمكالمة صوتية", url: $("link").value }).catch(() => {});
function diagText() {
  const rows = (id) => [...$(id).querySelectorAll("div")].map((d) => `- ${d.querySelector("dt").textContent}: ${d.querySelector("dd").textContent}`).join("\n");
  const stages = [...document.querySelectorAll("#stages li")].map((li) => `- ${li.querySelector("b").textContent}: ${li.querySelector("small").textContent}`).join("\n");
  const pairs = (lastDiag?.pairLines || []).map((l) => "- " + l).join("\n");
  return [
    `الحالة: ${$("status").textContent}`, $("hint").textContent,
    "مراحل الاتصال:", stages, "هذا الجهاز:", rows("localStats"), "الطرف الآخر:", rows("remoteStats"),
    pairs && "أزواج المسارات:", pairs,
    "مرشحات أُرسلت عبر التنسيق:", sigLog.sent.map((l) => "- " + l).join("\n") || "- لا شيء",
    "مرشحات وصلت عبر التنسيق:", sigLog.received.map((l) => "- " + l).join("\n") || "- لا شيء",
    sigLog.errors.length && "أخطاء:", sigLog.errors.map((l) => "- " + l).join("\n"),
  ].filter(Boolean).join("\n");
}

// تقرير تشخيص تلقائي عند نهاية كل مكالمة (بدون عناوين IP) لتحليل التجارب دون نسخ يدوي
function sendReport(kind) {
  try {
    const body = JSON.stringify({ role: isGuest ? "guest" : "host", kind, ua: navigator.userAgent, attempt, text: diagText() });
    if (body.length > 16000) return;
    fetch("/report", { method: "POST", body, keepalive: true, headers: { "Content-Type": "application/json" } }).catch(() => {});
  } catch {}
}

$("copyDiag").onclick = async () => {
  const text = diagText();
  try { await navigator.clipboard.writeText(text); $("copyDiag").textContent = "نُسخ التشخيص ✓"; }
  catch { $("copyDiag").textContent = "تعذّر النسخ، صوّر الشاشة"; }
};
$("end").onclick = () => finish("ended", "أنهيت المكالمة.", { notify: true });
$("play").onclick = () => $("audio").play().then(() => show("play", false)).catch(() => {});
$("toggleMic").onclick = () => {
  const muted = $("toggleMic").getAttribute("aria-pressed") !== "true";
  stream?.getAudioTracks().forEach((t) => { t.enabled = !muted; });
  $("toggleMic").setAttribute("aria-pressed", String(muted));
  $("toggleMic").textContent = muted ? "إلغاء الكتم" : "كتم الميكروفون";
  $("micStatus").textContent = muted ? "🔇 الميكروفون مكتوم" : "🎙️ الميكروفون يعمل";
};

$("startCall").onclick = async () => {
  const btn = $("startCall");
  btn.disabled = true;
  const { error } = await openMic();
  if (done) return;
  if (error) {
    if (isGuest) {
      send("mic-denied");
      return finish("mic", error);
    }
    say(error, "fail");
    hint("توقفت التجربة عند: الميكروفون.");
    btn.disabled = false;
    return;
  }
  hint("");
  keepAwake();
  if (isGuest) {
    show("startCall", false);
    show("callControls", true); show("micStatus", true);
    send("accept");
    stage("signal", "ok", "تم القبول وأُبلغ صاحب الدعوة");
    say("تم القبول، جاري بدء الاتصال…");
  } else {
    show("startCall", false);
    connectSignaling("host");
  }
};

// مغادرة الصفحة: أوقف الميكروفون وأغلق الاتصال وأبلغ الطرف الآخر
window.addEventListener("pagehide", () => {
  if (!done) finish("ended", "غادرت الصفحة.", { notify: true });
});
window.addEventListener("pageshow", (e) => { if (e.persisted) location.reload(); });
window.addEventListener("hashchange", () => location.reload());

// ---------- البداية ----------
if (isGuest && !ROOM_RE.test(room)) {
  stage("signal", "fail", "الرابط غير صالح");
  finish("signal", "رابط الدعوة غير صالح. تأكد أنك نسخته كاملًا.");
} else if (isGuest) {
  say("جاري التحقق من الدعوة…");
  connectSignaling("guest");
} else {
  say("أنشئ رابط دعوة وأرسله للجوال الثاني.");
  const btn = $("startCall");
  btn.textContent = "إنشاء دعوة";
  show("startCall", true);
}
