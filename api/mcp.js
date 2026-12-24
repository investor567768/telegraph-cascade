// SPDX-License-Identifier: Apache-2.0
// Model Context Protocol (JSON-RPC 2.0 over HTTP POST). Every tool returns the same intelligence as the map.
import { evaluateFootprint, replay, SHARED_INFRASTRUCTURE } from "./_lib/cascade-data.js";
import { feed } from "./_lib/signals.js";
import { collectLiveFeed } from "./live-feed.js";
import { current } from "./_lib/current.js";
import { input } from "./_lib/io.js";
import { runCascadeInvestigation, MINER_ROUTES } from "./investigate.js";
import { index, getCascade } from "./cascade.js";
import { history, save, candidates } from "./_lib/store.js";
import { investigate, seedFor, incidentById } from "./_lib/cascade.js";
import { detonate, targets, SCENARIOS } from "./_lib/detonate.js";
import { footprint } from "./_lib/footprint.js";
import { MINERS, GAPS } from "./_lib/capabilities.js";
import { pathTo } from "../public/core.js";

const str = { type: "string" };
const arr = { type: "array", items: { type: "string" } };
const id = { incidentId: { type: "string", description: "Incident id from cascade_list_incidents" } };

function summary(g) {
  return {
    incidentId: g.incidentId,
    origin: g.seed,
    version: g.version,
    generatedAt: g.generatedAt,
    asOf: g.asOf || null,
    stats: g.stats,
    nodes: g.nodes.map((n) => ({
      id: n.id,
      name: n.name,
      kind: n.kind,
      status: n.status,
      depth: n.depth,
      industry: n.industry || null,
      ticker: n.ticker || null,
      place: n.place ? { city: n.place.city, country: n.place.country, region: n.place.region } : null,
      money: (n.money || []).map((m) => ({ low: m.low, high: m.high, sign: m.sign, measure: m.measure, basis: m.basis, estimatedBy: m.estimatedBy, source: m.evidence?.url })),
      open: n.open,
    })),
    links: g.links.map((l) => ({ from: l.from, to: l.to, kind: l.kind, status: l.status, relation: l.relation, firstSeen: l.firstSeen })),
    findings: g.findings
      .filter((f) => f.kind !== "lead")
      .slice(0, 80)
      .map((f) => ({ id: f.id, kind: f.kind, status: f.status, statement: f.statement, publishedAt: f.publishedAt, sources: (f.evidence || []).map((e) => e?.url).filter(Boolean), verification: f.verification })),
    openQuestions: g.questions.filter((q) => q.status === "open").map((q) => q.text),
  };
}

const TOOLS = [
  ["cascade_list_incidents", "List tracked Australian cyber incidents with their latest cascade version and size, plus newly discovered candidates.", {}],
  ["cascade_get_cascade", "Get one incident's consequence cascade: organisations, sectors, regulators, markets and providers with status, depth, evidence, money and open questions. as_of returns only what was published by that date.", { ...id, as_of: { type: "string", description: "YYYY-MM-DD" }, detail: { type: "string", enum: ["summary", "full"] } }, ["incidentId"]],
  ["cascade_trace", "The chain of evidenced links from an incident's origin to one node, for example a supplier you depend on.", { ...id, nodeId: str }, ["incidentId", "nodeId"]],
  ["cascade_history", "Versions of a cascade and what changed between them. Earlier versions are kept.", id, ["incidentId"]],
  ["cascade_run_investigation", "Run the autonomous investigation now through Telegraph miners and return the new version and what changed. Takes up to a minute.", id, ["incidentId"]],
  ["cascade_detonate", "Simulate a hypothetical disruption of a provider, organisation or infrastructure for 24, 168 or 720 hours under a best, baseline or worst scenario. Labelled simulation; dependants come from evidence.", { target: { type: "string", description: "Target id or name from cascade_detonate_targets" }, durationHours: { type: "number", enum: [24, 168, 720] }, scenario: { type: "string", enum: Object.keys(SCENARIOS) }, contract: { type: "string", description: "Optional contract terms to compute what is owed at each length" }, states: { ...arr, description: "For a power grid target: states where you operate, e.g. SA" }, backupHours: { type: "number", description: "For a power grid target: hours your backup power lasts, 0 to 720" } }, ["target"]],
  ["cascade_detonate_targets", "Targets that Detonate can simulate with evidence, and the scenario assumptions.", {}],
  ["cascade_footprint", "How cascades could reach your organisation: named suppliers or customers in a cascade, providers your domain shares with cascade organisations, regions or industries named in evidence, and grid events AEMO reported in the states where you operate.", { orgName: str, domain: str, suppliers: arr, customers: arr, states: arr, industries: arr, gridDate: { type: "string", description: "Market day to check for grid events, YYYY-MM-DD. Default: the last 24 hours" } }],
  ["cascade_capabilities", "The Telegraph miners Cascade uses, who built them, and the capabilities still missing.", {}],
  ["cascade_discovered", "Incidents discovered by the monitor from headlines and confirmed by the company's own ASX notice.", {}],
  ["cascade_signals", "Monitor history: dated notice checks, previous readings and forecast scores.", {}],
  ["cascade_live_pulse", "Live CISA KEV advisories, core ASX quotes and Telegraph epoch and miner status.", {}],
  ["cascade_get_incident", "The incident case file (notices, services, replay steps). replay_step returns only the notices up to that step.", { ...id, replay_step: { type: "integer", minimum: 0 }, scenario: { type: "string", enum: ["best", "baseline", "worst"] } }, ["incidentId"]],
  ["cascade_calibration_ledger", "Forecasts with outcomes and Brier scores. Unresolved forecasts are excluded from the score.", {}],
  ["cascade_investigate", "Check one published notice with two extraction miners and compare against a separate read of the publisher.", { ...id, intent: { type: "string", enum: Object.keys(MINER_ROUTES) }, follow: { type: "boolean" }, sourceKey: str, question: str }, ["incidentId"]],
  ["cascade_check_footprint", "Catalogue match of states, SOCI sectors and named dependencies against the case files.", { orgName: str, states: arr, sociSectors: arr, dependencies: arr }],
].map(([name, description, properties, required]) => ({ name, description, inputSchema: { type: "object", properties, ...(required ? { required } : {}) } }));

const reply = (res, body) => {
  res.statusCode = 200;
  res.end(JSON.stringify(body));
};
const error = (res, id, code, message) => reply(res, { jsonrpc: "2.0", id, error: { code, message } });

async function call(name, a) {
  const g = async () => {
    const c = await getCascade(a.incidentId, { asOf: /^\d{4}-\d{2}-\d{2}$/.test(a.as_of || "") ? a.as_of : null });
    if (!c) throw Object.assign(Error("Unknown incidentId or no cascade yet"), { code: -32602 });
    return c;
  };
  switch (name) {
    case "cascade_list_incidents": {
      const i = await index();
      return { incidents: i.incidents, discovered: i.discovered, transport: i.transport };
    }
    case "cascade_get_cascade": {
      const c = await g();
      return a.detail === "full" ? c : summary(c);
    }
    case "cascade_trace": {
      const c = await g();
      return { node: c.nodes.find((n) => n.id === a.nodeId) || null, chain: pathTo(c, a.nodeId) };
    }
    case "cascade_history":
      return { history: await history(a.incidentId) };
    case "cascade_run_investigation": {
      const inc = incidentById(a.incidentId);
      if (!inc) throw Object.assign(Error("Unknown incidentId"), { code: -32602 });
      const graph = await investigate(seedFor(inc), { limits: { budgetMs: 50_000, maxCalls: 90 } });
      const saved = await save(graph);
      return { ...summary(graph), change: saved.change };
    }
    case "cascade_detonate":
      return detonate({ target: a.target, durationHours: a.durationHours || 168, scenario: a.scenario || "baseline", contract: a.contract || "", states: a.states || [], backupHours: a.backupHours || 0 });
    case "cascade_detonate_targets":
      return { targets: targets().map((t) => ({ id: t.id, name: t.name, kind: t.kind, evidence: t.evidence !== false })), scenarios: SCENARIOS };
    case "cascade_footprint":
      return footprint(a);
    case "cascade_capabilities":
      return { miners: Object.values(MINERS).map(({ direct, ...m }) => m), gaps: GAPS };
    case "cascade_discovered":
      return { candidates: await candidates() };
    case "cascade_signals":
      return feed();
    case "cascade_live_pulse":
      return collectLiveFeed();
    case "cascade_get_incident": {
      const inc = (await current()).incidents.find((i) => i.id === a.incidentId);
      if (!inc) throw Object.assign(Error("Unknown incidentId"), { code: -32602 });
      if (a.replay_step != null) return { incident: replay(inc, a.replay_step) };
      const sc = ["best", "worst"].includes(a.scenario) ? a.scenario : "baseline";
      return { selectedScenario: sc, activeScenarioProjection: inc.scenarios[sc], incident: inc, dependencies: SHARED_INFRASTRUCTURE.filter((d) => d.incidentId === inc.id) };
    }
    case "cascade_calibration_ledger":
      return (await feed()).calibration;
    case "cascade_investigate":
      return (await runCascadeInvestigation(a)).payload;
    case "cascade_check_footprint":
      return evaluateFootprint(a, (await current()).incidents);
    default:
      throw Object.assign(Error(`Unknown tool: ${name}`), { code: -32601 });
  }
}

export const config = { maxDuration: 90 };
export default async function handler(req, res) {
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("cache-control", "no-store");
  if (req.method === "GET")
    return reply(res, { ok: true, protocol: "Model Context Protocol (JSON-RPC 2.0 over HTTP POST)", serverInfo: { name: "telegraph-cascade-mcp", version: "3.0.0" }, tools: TOOLS });
  let rpc;
  try {
    rpc = await input(req);
  } catch {
    res.statusCode = 400;
    return res.end(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }));
  }
  const rid = rpc.id ?? null;
  const params = rpc.params || {};
  if (rpc.method === "initialize")
    return reply(res, { jsonrpc: "2.0", id: rid, result: { protocolVersion: params.protocolVersion || "2024-11-05", capabilities: { tools: {} }, serverInfo: { name: "telegraph-cascade-mcp", version: "3.0.0" } } });
  if (rpc.method === "notifications/initialized") return reply(res, { jsonrpc: "2.0", id: rid, result: {} });
  if (rpc.method === "tools/list") return reply(res, { jsonrpc: "2.0", id: rid, result: { tools: TOOLS } });
  if (rpc.method !== "tools/call") return error(res, rid, -32601, `Method not supported: ${rpc.method}`);
  const name = params.name;
  const a = params.arguments || {};
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) return error(res, rid, -32601, `Unknown tool: ${name}`);
  if (typeof a !== "object" || Array.isArray(a)) return error(res, rid, -32602, "Invalid tool arguments");
  for (const [k, schema] of Object.entries(tool.inputSchema.properties)) {
    if (!(k in a)) continue;
    const v = a[k];
    const okType =
      schema.type === "string" ? typeof v === "string" && v.length <= 2000 : schema.type === "array" ? Array.isArray(v) && v.length <= 20 && v.every((x) => typeof x === "string") : schema.type === "number" ? typeof v === "number" : schema.type === "integer" ? Number.isInteger(v) : schema.type === "boolean" ? typeof v === "boolean" : true;
    if (!okType || (schema.enum && !schema.enum.includes(v))) return error(res, rid, -32602, `Invalid argument: ${k}`);
  }
  for (const k of tool.inputSchema.required || []) if (!(k in a)) return error(res, rid, -32602, `Missing argument: ${k}`);
  try {
    const payload = await call(name, a);
    return reply(res, { jsonrpc: "2.0", id: rid, result: { content: [{ type: "text", text: JSON.stringify(payload, null, 1) }] } });
  } catch (e) {
    return error(res, rid, e.code || -32000, String(e.message || "Tool failed").slice(0, 300));
  }
}
