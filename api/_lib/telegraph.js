// SPDX-License-Identifier: Apache-2.0
// Telegraph direct miner requests. Every intelligence call in Cascade goes through ask().
//
// Transports, chosen from the server environment (never from a request):
//   telegraph-key     TELEGRAPH_API_KEY set. POST {TELEGRAPH_API_URL}/engine/ask/{miner}, paid by the Anjoman account.
//   telegraph-escrow  TELEGRAPH_PRIVATE_KEY set. POST {TELEGRAPH_URL}/engine/v1/ask/{miner}; the 402 escrow challenge is
//                     signed with EIP-191 personal_sign and the ask is sent again with X-PAYMENT. Charged in the epoch ledger.
//   direct-endpoint   Development fallback when no Telegraph credentials exist, or when a miner is still pending
//                     validation and the node cannot route it. The provenance says so on every finding.
// The provenance record returned with each answer reflects what actually executed.
import { createHash, randomBytes } from "node:crypto";
import { secp256k1 } from "@noble/curves/secp256k1.js";
import { keccak_256 } from "@noble/hashes/sha3.js";
import { bounded } from "./io.js";

const enc = new TextEncoder();
const hex = (bytes) => Buffer.from(bytes).toString("hex");
const fromHex = (s) => Uint8Array.from(Buffer.from(String(s).replace(/^0x/, ""), "hex"));

export function config(env = process.env) {
  const key = String(env.TELEGRAPH_PRIVATE_KEY || "").trim();
  const apiKey = String(env.TELEGRAPH_API_KEY || "").trim();
  return {
    node: String(env.TELEGRAPH_URL || "https://devnode.telegraphprotocol.com").replace(/\/+$/, ""),
    api: String(env.TELEGRAPH_API_URL || "https://backend.telegraphprotocol.com").replace(/\/+$/, ""),
    privateKey: /^0x[0-9a-fA-F]{64}$/.test(key) ? key : null,
    apiKey: /^(anjoman|tgk)_[A-Za-z0-9_-]{20,}$/.test(apiKey) ? apiKey : null,
    allowDirect: env.CASCADE_ALLOW_DIRECT !== "0",
    maxAskUsd: Number(env.CASCADE_MAX_ASK_USD || 0.05),
    dailyLimitUsd: Number(env.CASCADE_DAILY_LIMIT_USD || 2),
  };
}

export function transport(env = process.env) {
  const c = config(env);
  if (c.apiKey) return "telegraph-key";
  if (c.privateKey) return "telegraph-escrow";
  return c.allowDirect ? "direct-endpoint" : "none";
}

// EIP-191 personal_sign, identical to viem's signMessage (checked in tools/telegraph.test.mjs).
export function personalSign(message, privateKey) {
  const body = enc.encode(message);
  const prefix = enc.encode(`\x19Ethereum Signed Message:\n${body.length}`);
  const all = new Uint8Array(prefix.length + body.length);
  all.set(prefix);
  all.set(body, prefix.length);
  const sig = secp256k1.sign(keccak_256(all), fromHex(privateKey), { prehash: false, format: "recovered" });
  return "0x" + hex(sig.slice(1)) + (27 + sig[0]).toString(16).padStart(2, "0");
}

export function addressOf(privateKey) {
  const pub = secp256k1.getPublicKey(fromHex(privateKey), false);
  const lower = hex(keccak_256(pub.slice(1)).slice(-20));
  const digest = hex(keccak_256(enc.encode(lower)));
  return "0x" + [...lower].map((c, i) => (parseInt(digest[i], 16) >= 8 ? c.toUpperCase() : c)).join("");
}

// The escrow X-PAYMENT header. It proves the ask was authorised; it cannot move funds.
export function escrowHeader(challenge, privateKey, now = Math.floor(Date.now() / 1000)) {
  const address = addressOf(privateKey);
  const authorization = {
    from: address,
    to: challenge.payTo,
    value: String(challenge.amount),
    validAfter: String(now - 10),
    validBefore: String(now + 60),
    nonce: "0x" + randomBytes(32).toString("hex"),
  };
  const message = String(challenge.extra?.message || "")
    .replaceAll("{from}", address.toLowerCase())
    .replaceAll("{nonce}", authorization.nonce)
    .replaceAll("{validAfter}", authorization.validAfter)
    .replaceAll("{validBefore}", authorization.validBefore);
  if (!message) throw Error("Escrow challenge has no message to sign");
  const envelope = {
    x402Version: 2,
    scheme: "escrow",
    network: challenge.network,
    payload: { signature: personalSign(message, privateKey), authorization },
  };
  return Buffer.from(JSON.stringify(envelope)).toString("base64");
}

function decode64(value) {
  try {
    return JSON.parse(Buffer.from(String(value), "base64").toString("utf8"));
  } catch {
    return null;
  }
}

// Prefer the PAYMENT-REQUIRED header (amounts in micro-USDC); fall back to the JSON body ("$0.01").
export function escrowChallenge(headers, body) {
  const fromHeader = decode64(headers.get?.("payment-required") || headers["payment-required"] || "");
  const list = fromHeader?.accepts || body?.accepts || [];
  const c = list.find((a) => a?.scheme === "escrow");
  if (!c) return null;
  const amount = c.amount ?? Math.round(Number(String(c.price || "").replace(/[^0-9.]/g, "")) * 1e6);
  return { ...c, amount: String(amount), priceUsd: Number(amount) / 1e6 };
}

// Spending is capped per ask and per UTC day for each server instance; scheduled runs also pass a run budget.
const spend = { day: "", usd: 0 };
function reserve(usd, limit) {
  const day = new Date().toISOString().slice(0, 10);
  if (spend.day !== day) Object.assign(spend, { day, usd: 0 });
  if (spend.usd + usd > limit) return false;
  spend.usd += usd;
  return true;
}
export const spentToday = () => ({ day: spend.day, usd: Number(spend.usd.toFixed(4)) });

// Registration state is read from the node and cached, so provenance shows whether the miner was routable.
const registrations = new Map();
export async function registration(minerId, node = config().node) {
  if (!minerId) return { activation: "not registered", routable: false };
  const hit = registrations.get(minerId);
  if (hit && Date.now() - hit.at < 600_000) return hit.value;
  let value = { activation: "unknown", routable: null };
  try {
    const r = await fetch(`${node}/api/miners/${minerId}`, { signal: AbortSignal.timeout(5000) });
    const m = (await r.json())?.miner;
    if (m && Number(m.registration_id) === Number(minerId))
      value = {
        activation: m.activation_status,
        slug: m.slug,
        routable: (m.validation || []).some((v) => v.routable),
        yaml: m.yaml_url,
      };
  } catch {}
  registrations.set(minerId, { at: Date.now(), value });
  return value;
}

let epochCache = { at: 0, value: null };
export async function epoch(node = config().node) {
  if (Date.now() - epochCache.at < 120_000) return epochCache.value;
  try {
    const r = await fetch(`${node}/api/epoch`, { signal: AbortSignal.timeout(4500) });
    const e = (await r.json()).current_epoch;
    epochCache = { at: Date.now(), value: Number.isInteger(e) ? e : null };
  } catch {
    epochCache = { at: Date.now(), value: null };
  }
  return epochCache.value;
}

async function readBody(res, limit = 2_000_000) {
  const text = await bounded(res.body, limit);
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

const cache = new Map();
const cacheKey = (v) => createHash("sha256").update(JSON.stringify(v)).digest("hex");

// The engine result envelope shared by the node (escrow) and the Anjoman account (key mode).
function engineAnswer(body) {
  const b = body?.result && typeof body.result === "object" && "result" in body.result ? body.result : body;
  return {
    data: b?.result,
    minerId: b?.miner_id ?? null,
    minerName: b?.miner_name ?? null,
    intent: b?.intent ?? null,
    costUsd: typeof b?.cost_usd === "number" ? b.cost_usd : null,
    payments: Array.isArray(b?.payments) ? b.payments.slice(0, 8) : null,
    signalHash: b?.signal_hash ?? null,
    fulfillment: b?.fulfillment ?? null,
    fieldStatus: b?.field_status ?? null,
    resultShape: b?.result_shape ?? null,
    warnings: b?.warnings ?? null,
    receipt: body?.receipt ?? null,
  };
}

function directUrl(miner, payload) {
  const url = new URL(miner.direct);
  if ((miner.method || "GET") === "GET")
    for (const [k, v] of Object.entries(payload || {})) if (v != null && v !== "") url.searchParams.set(k, v);
  return url;
}

async function viaDirect(miner, payload, timeout) {
  const url = directUrl(miner, payload);
  const res = await fetch(url, {
    method: miner.method || "GET",
    redirect: "error",
    signal: AbortSignal.timeout(timeout),
    headers: { accept: "application/json", "user-agent": "TelegraphCascade/3 (+https://telegraph-cascade.vercel.app)" },
    ...(miner.method === "POST"
      ? { headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(payload) }
      : {}),
  });
  const body = await readBody(res);
  return { status: res.status, ok: res.ok && body && typeof body === "object", answer: { data: body }, url };
}

async function viaEscrow(c, miner, request, timeout) {
  const path = `/engine/v1/ask/${encodeURIComponent(miner.id)}`;
  const send = (headers = {}) =>
    fetch(c.node + path, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(timeout),
      headers: { "content-type": "application/json", accept: "application/json", ...headers },
      body: JSON.stringify(request),
    });
  let res = await send();
  let paid = null;
  if (res.status === 402) {
    const challenge = escrowChallenge(res.headers, await readBody(res, 64_000));
    if (!challenge) return { status: 402, ok: false, error: "No escrow payment offered by the node", path };
    if (challenge.priceUsd > c.maxAskUsd)
      return { status: 402, ok: false, error: `Miner price $${challenge.priceUsd} exceeds CASCADE_MAX_ASK_USD`, path };
    if (!reserve(challenge.priceUsd, c.dailyLimitUsd))
      return { status: 429, ok: false, error: "Daily Telegraph spending limit reached", path };
    paid = challenge.priceUsd;
    res = await send({ "X-PAYMENT": escrowHeader(challenge, c.privateKey) });
    if (!res.ok) reserve(-paid, Infinity);
  }
  const body = await readBody(res);
  const receipt = decode64(res.headers.get("x-payment-response") || res.headers.get("payment-response") || "");
  const answer = engineAnswer(body);
  answer.receipt = receipt || answer.receipt;
  return {
    status: res.status,
    ok: res.ok,
    answer,
    path,
    authorisedUsd: paid,
    error: res.ok ? null : String(body?.reason || body?.error || body?.message || `HTTP ${res.status}`).slice(0, 300),
  };
}

async function viaKey(c, miner, request, timeout) {
  const path = `/engine/ask/${encodeURIComponent(miner.slug)}`;
  if (!reserve(c.maxAskUsd, c.dailyLimitUsd)) return { status: 429, ok: false, error: "Daily limit reached", path };
  const res = await fetch(c.api + path, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(timeout),
    headers: { authorization: `Bearer ${c.apiKey}`, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(request),
  });
  const body = await readBody(res);
  reserve(-c.maxAskUsd, Infinity);
  const answer = engineAnswer(body);
  if (answer.costUsd) reserve(answer.costUsd, Infinity);
  return {
    status: res.status,
    ok: res.ok,
    answer,
    path,
    error: res.ok ? null : String(body?.message || body?.error || `HTTP ${res.status}`).slice(0, 300),
  };
}

const redact = (payload) =>
  Object.fromEntries(
    Object.entries(payload || {}).map(([k, v]) => [k, typeof v === "string" && v.length > 400 ? v.slice(0, 400) + "…" : v]),
  );

/**
 * Ask one named miner. `miner` comes from the capability registry (id, slug, endpoint, method, direct URL).
 * `keep(data)` decides whether an answer is worth caching: a miner can answer 200 with a body that cannot be used.
 * Returns { ok, data, provenance }. Never throws for network or miner failures; the failure is part of provenance.
 */
export async function ask(miner, payload, { question = "", timeout = 45_000, env = process.env, useCache = true, keep = null } = {}) {
  const c = config(env);
  // A capability without a miner id has nothing for the node to route, so it is asked at its own endpoint or not at all.
  const mode = miner.id ? transport(env) : c.allowDirect ? "direct-endpoint" : "none";
  const request = { method: miner.method || "GET", endpoint: miner.endpoint, payload };
  const key = cacheKey([miner.id, request]);
  if (useCache && cache.has(key) && Date.now() - cache.get(key).at < (miner.ttl || 900) * 1000)
    return { ...cache.get(key).value, cached: true };
  const started = Date.now();
  const [reg, ep] = await Promise.all([registration(miner.id, c.node), epoch(c.node)]);
  let result,
    used = mode;
  try {
    if (mode === "none") result = { ok: false, status: 0, error: miner.id ? "Telegraph credentials are not configured" : "Not registered on Telegraph, and direct requests are off" };
    else if (mode === "telegraph-key") result = await viaKey(c, miner, request, timeout);
    else if (mode === "telegraph-escrow") result = await viaEscrow(c, miner, request, timeout);
    // A miner that the node cannot route yet (pending validation) is asked at its registered endpoint, labelled as such.
    if (result && !result.ok && mode.startsWith("telegraph") && reg.routable === false && c.allowDirect) {
      used = "direct-endpoint";
      result = { ...(await viaDirect(miner, payload, timeout)), fallbackFrom: mode, fallbackReason: result.error };
    }
    if (mode === "direct-endpoint") result = await viaDirect(miner, payload, timeout);
  } catch (e) {
    result = { ok: false, status: 0, error: String(e?.name === "TimeoutError" ? "Timed out" : e?.message || e).slice(0, 200) };
  }
  const a = result.answer || {};
  const provenance = {
    id: "call_" + key.slice(0, 10) + "_" + started.toString(36),
    question: String(question).slice(0, 500),
    miner: { id: miner.id, slug: miner.slug, name: miner.name, builder: miner.builder || null, docs: miner.docs || null },
    intent: miner.intent,
    endpoint: miner.endpoint,
    request: redact(payload),
    transport: used,
    routedThroughTelegraph: used.startsWith("telegraph"),
    ...(result.fallbackFrom ? { fallbackFrom: result.fallbackFrom, fallbackReason: result.fallbackReason } : {}),
    node: used.startsWith("telegraph") ? (used === "telegraph-key" ? c.api : c.node) + (result.path || "") : null,
    url: used === "direct-endpoint" && result.url ? result.url.origin + result.url.pathname : null,
    registration: { activation: reg.activation, routable: reg.routable },
    telegraphEpoch: ep,
    startedAt: new Date(started).toISOString(),
    latencyMs: Date.now() - started,
    httpStatus: result.status,
    ok: !!result.ok,
    error: result.ok ? null : result.error || `HTTP ${result.status}`,
    costUsd: a.costUsd ?? (used.startsWith("telegraph") ? result.authorisedUsd ?? null : 0),
    receipt: a.receipt || null,
    signalHash: a.signalHash || null,
    answeredBy: a.minerId ? { id: a.minerId, name: a.minerName } : null,
    fulfillment: a.fulfillment || null,
    warnings: a.warnings || null,
  };
  const value = { ok: !!result.ok && a.data != null, data: a.data ?? null, provenance };
  if (value.ok && (!keep || keep(value.data))) cache.set(key, { at: Date.now(), value });
  if (cache.size > 400) cache.delete(cache.keys().next().value);
  return value;
}
