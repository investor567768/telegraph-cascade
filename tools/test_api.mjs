#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// REST and MCP contract tests against the saved cascades. No network unless CASCADE_LIVE=1.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { Readable } from "node:stream";

import cascadeHandler from "../api/cascade.js";
import incidentsHandler from "../api/incidents.js";
import detonateHandler from "../api/detonate.js";
import footprintHandler from "../api/footprint.js";
import mcpHandler from "../api/mcp.js";
import webhooksHandler from "../api/webhooks.js";
import { computeBrierMetrics } from "../api/_lib/cascade-data.js";
import { deliverChanges } from "../api/_lib/cycle.js";

async function call(handler, { method = "GET", url = "/", body = null } = {}) {
  const chunks = body ? [Buffer.from(typeof body === "string" ? body : JSON.stringify(body))] : [];
  const req = Object.assign(Readable.from(chunks), { method, url, headers: {} });
  let raw = "";
  const headers = {};
  const res = { statusCode: 200, setHeader: (k, v) => (headers[k.toLowerCase()] = v), write: (c) => (raw += c), end: (c = "") => (raw += c) };
  await handler(req, res);
  return { status: res.statusCode, headers, json: raw && raw[0] === "{" ? JSON.parse(raw) : raw };
}
const mcp = async (name, args, id = 1) => {
  const r = await call(mcpHandler, { method: "POST", body: { jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } } });
  return r.json.error ? r.json : JSON.parse(r.json.result.content[0].text);
};

// Cascade index and graph
const index = await call(cascadeHandler, { url: "/api/cascade" });
assert.equal(index.status, 200);
assert.equal(index.json.incidents.filter((i) => !i.discovered).length, 7);
assert.ok(index.json.incidents.filter((i) => i.discovered).every((i) => i.version && /ASX/.test(i.summary)), "discovered incidents rest on an ASX notice");
assert.ok(index.json.incidents.every((i) => i.version && i.stats.nodes > 0));
assert.ok(index.json.capabilities.length >= 6 && index.json.capabilities.every((m) => (m.id || m.registered === false) && m.slug && m.builder && !m.direct));
assert.ok(index.json.gaps.length >= 3);

const wow = await call(cascadeHandler, { url: "/api/cascade?id=au-woolworths-dc" });
assert.equal(wow.status, 200);
const g = wow.json;
assert.equal(g.schema, "cascade/1");
assert.ok(g.nodes.length >= 20 && g.links.length >= 20 && g.findings.length >= 40);
assert.ok(g.nodes.some((n) => n.name === "Inghams" && n.status === "confirmed" && n.money.some((m) => m.low === 10 && m.high === 20)));
assert.ok(g.calls.every((c) => c.transport && typeof c.routedThroughTelegraph === "boolean"));
for (const l of g.links) assert.ok(l.evidence?.length || l.findingIds?.length, `unsupported link ${l.relation}`);
for (const f of g.findings.filter((x) => x.kind !== "method")) assert.ok(f.status && f.questionId !== undefined, f.statement);

// Replay: nothing published after the cut-off
const early = await call(cascadeHandler, { url: "/api/cascade?id=au-woolworths-dc&as_of=2026-12-09" });
assert.equal(early.status, 200);
assert.ok(early.json.findings.every((f) => f.publishedAt <= "2026-12-09"));
assert.ok(early.json.nodes.length < g.nodes.length);
assert.equal(early.json.nodes.find((n) => n.name === "Inghams")?.status ?? "documented", "documented");
assert.ok(early.json.nodes.every((n) => (n.money || []).every((m) => (m.publishedAt || "") <= "2026-12-09")));

// Bazaarvoice: the four Australian shops the case cites, each only from the date of its notice
const bazaarvoice = async (asOf = "") => (await call(cascadeHandler, { url: `/api/cascade?id=au-bazaarvoice-retail${asOf && `&as_of=${asOf}`}` })).json;
const shops = (c) => c.nodes.filter((n) => n.kind === "organisation" && n.depth === 1).map((n) => n.name).sort();
assert.deepEqual(shops(await bazaarvoice()), ["babybunting.com.au", "bondisands.com", "officeworks.com.au", "sparkydirect.com.au"]);
for (const [day, expected] of [
  ["2026-12-09", []],
  ["2026-12-15", ["sparkydirect.com.au"]],
  ["2026-12-20", ["babybunting.com.au", "officeworks.com.au", "sparkydirect.com.au"]],
]) {
  const then = await bazaarvoice(day);
  assert.deepEqual(shops(then), expected, day);
  assert.ok(then.findings.every((f) => f.publishedAt <= day), day);
}

// Trace and validation
const inghams = g.nodes.find((n) => n.name === "Inghams").id;
const trace = await call(cascadeHandler, { url: `/api/cascade?id=au-woolworths-dc&trace=${encodeURIComponent(inghams)}` });
assert.equal(trace.json.chain.length, 1);
assert.equal((await call(cascadeHandler, { url: "/api/cascade?id=../../etc" })).status, 400);
assert.equal((await call(cascadeHandler, { url: "/api/cascade?id=au-woolworths-dc&as_of=yesterday" })).status, 400);
assert.equal((await call(cascadeHandler, { url: "/api/cascade?id=au-unknown-incident" })).status, 404);
const hist = await call(cascadeHandler, { url: "/api/cascade?id=au-woolworths-dc&history=1" });
assert.equal(hist.json.history[0].version, g.version);

// Case files and zero-lookahead replay steps (existing contract)
const replay1 = await call(incidentsHandler, { url: "/api/incidents?id=au-woolworths-dc&replay_step=1" });
assert.equal(replay1.json.incident.replaySteps.length, 2);
assert.equal(replay1.json.incident.whatChanged, undefined);

// Detonate: targets, validation, labelled simulation
const det = await call(detonateHandler, { url: "/api/detonate" });
assert.equal(det.json.simulation, true);
assert.ok(det.json.targets.some((t) => t.kind === "provider") && det.json.targets.some((t) => t.kind === "organisation"));
assert.ok(det.json.targets.some((t) => t.id === "infra:port-of-melbourne" && t.evidence === false));
assert.equal((await call(detonateHandler, { method: "POST", body: { target: "Telstra", durationHours: 5 } })).status, 400);
assert.equal((await call(detonateHandler, { method: "POST", body: { target: 7 } })).status, 400);
const port = await call(detonateHandler, { method: "POST", body: { target: "infra:port-of-melbourne", durationHours: 168, scenario: "worst" } });
assert.equal(port.json.result.simulation, true);
assert.equal(port.json.result.nodes.length, 1, "no dependants are drawn without evidence");
assert.ok(port.json.result.openQuestions.some((q) => /Builder request/.test(q)));
const power = await call(detonateHandler, { method: "POST", body: { target: "grid:vic1", durationHours: 168, states: ["VIC"], backupHours: 24 } });
assert.equal(power.json.result.nodes[1].exposedFromDay, 1);
for (const bad of [{ backupHours: -1 }, { backupHours: "x" }, { states: "VIC" }, { states: [1] }]) assert.equal((await call(detonateHandler, { method: "POST", body: { target: "grid:vic1", ...bad } })).status, 400);

// Footprint catalogue and input bounds
const fp = await call(footprintHandler, { url: "/api/footprint" });
assert.ok(fp.json.catalog.states.includes("QLD"));
const fpBad = await call(footprintHandler, { method: "POST", body: "[1,2" });
assert.equal(fpBad.status, 400);
// Offline, the grid endpoint is not called; the route must still answer, with the grid marked unknown.
const realFetch = globalThis.fetch;
if (process.env.CASCADE_LIVE !== "1") globalThis.fetch = async () => { throw Error("offline"); };
const fpNames = await call(footprintHandler, { method: "POST", body: { suppliers: ["Inghams"], states: ["VIC"], industries: ["Food, Beverage & Tobacco"] } });
assert.ok(fpNames.json.routes.some((r) => r.route === "supplier" && r.viaName === "Inghams" && r.chain.length === 1));
assert.ok(fpNames.json.routes.some((r) => r.route === "region" && r.regions.includes("VIC")));
assert.equal(fpNames.json.grid.regions[0].region, "VIC1");
if (process.env.CASCADE_LIVE !== "1") assert.equal(fpNames.json.grid.regions[0].supplyLost, null);
globalThis.fetch = realFetch;

// MCP: the same intelligence as the map
const init = await call(mcpHandler, { method: "POST", body: { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26" } } });
assert.equal(init.json.result.protocolVersion, "2025-03-26");
const list = await call(mcpHandler, { method: "POST", body: { jsonrpc: "2.0", id: 2, method: "tools/list" } });
const names = list.json.result.tools.map((t) => t.name);
for (const n of ["cascade_get_cascade", "cascade_trace", "cascade_detonate", "cascade_footprint", "cascade_run_investigation", "cascade_capabilities", "cascade_history"]) assert.ok(names.includes(n), n);
const viaMcp = await mcp("cascade_get_cascade", { incidentId: "au-woolworths-dc" });
assert.equal(viaMcp.version, g.version);
assert.equal(viaMcp.nodes.length, g.nodes.length);
const mcpEarly = await mcp("cascade_get_cascade", { incidentId: "au-woolworths-dc", as_of: "2026-12-09" });
assert.equal(mcpEarly.nodes.length, early.json.nodes.length);
const mcpTrace = await mcp("cascade_trace", { incidentId: "au-woolworths-dc", nodeId: inghams });
assert.equal(mcpTrace.chain.length, 1);
assert.equal((await mcp("cascade_detonate", { target: "x", durationHours: 5 })).error.code, -32602);
assert.equal((await mcp("cascade_get_cascade", {})).error.code, -32602);
assert.equal((await mcp("no_such_tool", {})).error.code, -32601);
const caps = await mcp("cascade_capabilities", {});
assert.ok(caps.miners.some((m) => m.slug === "osuwon-footing"));

// Webhooks: signed change sets and the preview sample
let sent;
const status = await deliverChanges([{ incidentId: "x", addedNodes: 2 }], { CASCADE_WEBHOOK_URL: "https://receiver.example/hook", CASCADE_WEBHOOK_SECRET: "test-secret" }, async (url, opts) => {
  sent = { url, ...opts };
  return new Response(null, { status: 204 });
});
assert.equal(status, "delivered");
assert.equal(sent.redirect, "error");
assert.equal(sent.headers["x-cascade-signature-256"], "sha256=" + crypto.createHmac("sha256", "test-secret").update(sent.body).digest("hex"));
assert.equal(await deliverChanges([], { CASCADE_WEBHOOK_URL: "https://r.example", CASCADE_WEBHOOK_SECRET: "k" }), "inactive");
assert.equal(await deliverChanges([{}], { CASCADE_WEBHOOK_URL: "http://r.example", CASCADE_WEBHOOK_SECRET: "k" }), "invalid destination");
const wh = await call(webhooksHandler, { method: "POST", body: { incidentId: "au-woolworths-dc" } });
assert.equal(
  wh.json.sampleSignedDelivery.headers["X-Cascade-Signature-256"],
  "sha256=" + crypto.createHmac("sha256", "whsec_cascade_demo_verifier_v1").update(JSON.stringify(wh.json.sampleSignedDelivery.payload)).digest("hex"),
);

// Brier excludes unresolved forecasts
const b = computeBrierMetrics([{ probability: 0.9, outcome: 1 }, { probability: 0.2, outcome: 0 }, { probability: 0.65, outcome: null }]);
assert.deepEqual([b.resolvedCount, b.unresolvedCount, b.brierScore], [2, 1, 0.025]);

if (process.env.CASCADE_LIVE === "1") {
  const telstra = await call(detonateHandler, { method: "POST", body: { target: "Telstra", durationHours: 24, scenario: "baseline" } });
  const telstra30 = await call(detonateHandler, { method: "POST", body: { target: "Telstra", durationHours: 720, scenario: "worst" } });
  assert.ok(telstra30.json.result.stats.exposed > telstra.json.result.stats.exposed, "longer and worse disruptions reach further");
  assert.ok(telstra.json.result.calls.every((c) => c.miner?.slug === "osuwon-footing"));
  console.log("Live detonate:", telstra.json.result.stats, telstra30.json.result.stats);
}
console.log("API, replay, detonate, footprint, MCP and webhook contract tests: ALL PASSED");
