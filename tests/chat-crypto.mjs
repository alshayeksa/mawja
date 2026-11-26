// مرجع تشفير المحادثات (الإصدار 1 من المواصفة في PROTOCOL.md)، بـ WebCrypto.
// التطبيقان (CryptoKit في الآيفون) يجب أن ينتجا ويفكّا الصيغة نفسها. الاختبارات تتحقق من المرجع ومن متجه ثابت،
// والتطبيق يفك المتجه نفسه عند تشغيله (ChatCrypto.selfTest) ليُكشف أي اختلاف بين المنصتين.
import { webcrypto as crypto } from "node:crypto";

const { subtle } = crypto;
const utf8 = (text) => new TextEncoder().encode(text);
export const b64 = (bytes) => Buffer.from(bytes).toString("base64url");
export const unb64 = (text) => new Uint8Array(Buffer.from(text, "base64url"));
const concat = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let i = 0; for (const p of parts) { out.set(p, i); i += p.length; } return out; };

const EC = { name: "ECDH", namedCurve: "P-256" };
const importPublic = (raw) => subtle.importKey("raw", raw, EC, true, []);
// المفتاح الخاص: 32 بايت (d). نحتاج العام معه لاستيراده بصيغة JWK.
async function importPrivate(d, publicRaw) {
  return subtle.importKey("jwk", { kty: "EC", crv: "P-256", d: b64(d), x: b64(publicRaw.slice(1, 33)), y: b64(publicRaw.slice(33, 65)) }, EC, true, ["deriveBits"]);
}
export async function generateKeyPair() {
  const pair = await subtle.generateKey(EC, true, ["deriveBits"]);
  const publicRaw = new Uint8Array(await subtle.exportKey("raw", pair.publicKey));
  const d = unb64((await subtle.exportKey("jwk", pair.privateKey)).d);
  return { private: d, public: publicRaw };
}
const ecdh = async (privateKey, publicKey) => new Uint8Array(await subtle.deriveBits({ name: "ECDH", public: publicKey }, privateKey, 256));

// المفتاح = HKDF-SHA256(ECDH(مؤقت، مستلم) || ECDH(مرسل، مستلم))، والمعرّفات ورقم الرسالة في info
async function messageKey(s1, s2, fromId, toId, messageId) {
  const material = await subtle.importKey("raw", concat(s1, s2), "HKDF", false, ["deriveBits"]);
  const bits = await subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: utf8("mawja-chat-v1"), info: utf8(`${fromId}|${toId}|${messageId}`) }, material, 256);
  return subtle.importKey("raw", bits, "AES-GCM", false, ["encrypt", "decrypt"]);
}

/// يشفّر محتوى الرسالة (كائن JSON) من المرسل إلى المستلم. ephemeral و nonce يُمرَّران في الاختبار فقط لتثبيت الناتج.
export async function seal(content, { fromId, toId, messageId, sender, recipientPublic, ephemeral, nonce }) {
  ephemeral ||= await generateKeyPair();
  nonce ||= crypto.getRandomValues(new Uint8Array(12));
  const recipient = await importPublic(recipientPublic);
  const s1 = await ecdh(await importPrivate(ephemeral.private, ephemeral.public), recipient);
  const s2 = await ecdh(await importPrivate(sender.private, sender.public), recipient);
  const key = await messageKey(s1, s2, fromId, toId, messageId);
  const sealed = new Uint8Array(await subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, utf8(JSON.stringify(content))));
  return JSON.stringify({ v: 1, e: b64(ephemeral.public), k: b64(sender.public), n: b64(nonce), c: b64(sealed) });
}

/// يفك رسالة وصلت للمستلم. يعيد المحتوى ومفتاح المرسل العام (ليطابقه التطبيق مع المفتاح المحفوظ لجهة الاتصال).
export async function open(payload, { fromId, toId, messageId, recipient }) {
  const envelope = JSON.parse(payload);
  if (envelope.v !== 1) throw new Error("unsupported version");
  const mine = await importPrivate(recipient.private, recipient.public);
  const s1 = await ecdh(mine, await importPublic(unb64(envelope.e)));
  const s2 = await ecdh(mine, await importPublic(unb64(envelope.k)));
  const key = await messageKey(s1, s2, fromId, toId, messageId);
  const plain = await subtle.decrypt({ name: "AES-GCM", iv: unb64(envelope.n) }, key, unb64(envelope.c));
  return { content: JSON.parse(new TextDecoder().decode(plain)), senderPublic: envelope.k };
}

// متجه ثابت: مفاتيح ورقم عشوائي معروفة، فالناتج لا يتغير. التطبيق يفك payload نفسه في selfTest.
export const VECTOR = {
  fromId: "AAAAAAAAAAAAAAAAAAAAAA", toId: "BBBBBBBBBBBBBBBBBBBBBB", messageId: "CCCCCCCCCCCCCCCCCCCCCC",
  content: { t: "text", b: "مرحبا Mawja", ts: 1795680000000 },
  // مفاتيح اختبار فقط، لا يستخدمها أحد
  senderPrivate: "9QOelZi9YlrKvo6ecOzPpxOlGLxqWIOImy9xkfB36WU",
  senderPublic: "BGYUMEQvMk846Lm-jKU1EACOZQaL9HcGMsiyWQep5BBmmzX2m-E0YsD2-9ZAlaTwdigIaZKLwoWyH6bWYKa5he8",
  recipientPrivate: "A5XcZxa-Ww99TZpmHu5wBkuLfjgWG6HFsrZz4Cpg-KA",
  recipientPublic: "BBUZ0rH6v07zVK25jfZ6gfn7Gfr0V70e6odq-XlqtjSNeVKKDRm_pDIN5S4LuMtTxBuy2jFpOJ5RglnoTCdSQWo",
  ephemeralPrivate: "1tvd9mKEKjzilBoTEMlQ5fHGzKggFdDD1okc0P7EV0g",
  ephemeralPublic: "BDwtwqzWepRJBbbc1vG_UwCblSmc8H9SYoohdn83zwl5jKBRQ7i9pE1LHPg_xZ_JtWVYlKU_abgOYoGQ4KG7na8",
  nonce: "AQIDBAUGBwgJCgsM",
  payload: "{\"v\":1,\"e\":\"BDwtwqzWepRJBbbc1vG_UwCblSmc8H9SYoohdn83zwl5jKBRQ7i9pE1LHPg_xZ_JtWVYlKU_abgOYoGQ4KG7na8\",\"k\":\"BGYUMEQvMk846Lm-jKU1EACOZQaL9HcGMsiyWQep5BBmmzX2m-E0YsD2-9ZAlaTwdigIaZKLwoWyH6bWYKa5he8\",\"n\":\"AQIDBAUGBwgJCgsM\",\"c\":\"dwQqEMI5brTe1-FxM1ewBojORl27kLGTmVhbKGU0YrxMZYg_KvD4eP3B9--l37-q1WlmgsJEhaQckRanTc61PEU0OiYoqw\"}",
};
