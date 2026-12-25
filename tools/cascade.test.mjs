// SPDX-License-Identifier: Apache-2.0
// The autonomous investigation, run offline against a scripted miner network. Checks that every node and link
// rests on evidence, that follow-up questions come from findings, that leads never become nodes without a
// primary source, and that replay never shows what was published later.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { investigate } from "../api/_lib/cascade.js";
import { amountOf, relevantSentences, readDependencies } from "../api/_lib/capabilities.js";
import { mentions, listed } from "../api/_lib/entities.js";
import { projectAsOf, pathTo, diff, isMaterial, marketAsOf } from "../public/core.js";
import { referenceLags } from "../api/_lib/detonate.js";
import { footprint } from "../api/_lib/footprint.js";

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const step = (supplier, customer, supplies, date) => ({
  supplier,
  customer,
  supplies,
  service: supplies,
  quote: `${customer} relies on ${supplier} for ${supplies}`,
  source_url: `https://${customer.split(" ")[0].toLowerCase()}.example/annual-report.pdf`,
  source_type: "annual report",
  document_date: date,
  checked: "2026-11-30",
  status: "current",
});
const DOCS = {
  "https://asx.example/btl-update.pdf":
    "Beta Logistics Limited advises that the Acme Foods cyber security incident has disrupted ordering and distribution, impacting volumes. The estimated financial impact is between $2 million and $4 million for the half. Lower volumes are expected to affect contract growers who supply the network. Trading continues across all depots.",
  "https://asx.example/zzq-update.pdf":
    "Acme Foods advises that a cyber security incident has disrupted its online ordering. Group sales to 5 December have been impacted by approximately $12 million. Stock availability varies in Victoria and South Australia, with gaps in supply.",
  "https://asx.example/col-update.pdf": "Coles Group provides a trading update for the half. Sales grew strongly across supermarkets.",
};
function network(log) {
  return async (url, opts = {}) => {
    const u = new URL(url);
    log.push(u.host + u.pathname);
    const body = opts.body ? JSON.parse(opts.body) : null;
    if (u.host === "devnode.telegraphprotocol.com")
      return u.pathname.endsWith("/epoch") ? json({ current_epoch: 300 }) : json({ miner: { registration_id: Number(u.pathname.split("/").pop()), activation_status: "active", validation: [{ routable: true }] } });
    if (u.host === "osuwon-footing.ace-won.workers.dev") {
      const org = u.searchParams.get("organisation");
      if (u.searchParams.get("incident")) {
        const shop = (name, url) => ({ shop: name, confirmed_later: { by: "The shop's own notice", url, date: "2026-11-20" } });
        return json({ result: { reason: "Saved run", rewind: { available: true, as_of: "2026-11-10", confirmed_shops: [shop("cited.com.au", "https://acme.example/notice"), shop("uncited.co.nz", "https://uncited.example/notice")] } } });
      }
      if (org === "Acme Foods")
        return json({
          result: {
            query: "impact",
            reason: "Acme Foods links",
            relies_on_it: [{ order: 1, organisation: "Beta Logistics", path: [step("Acme Foods", "Beta Logistics", "chilled freight volumes", "2026-03-01")], effect: "unknown", question: "If Acme Foods stops, what does Beta Logistics lose?" }],
            sells_to_it: [{ order: 1, organisation: "Pack Co", path: [step("Pack Co", "Acme Foods", "packaging", "2025-11-20")], effect: "unknown", question: "Is Pack Co still paid?" }],
          },
          limits: ["A link does not show that a problem passes along it."],
        });
      if (org === "Beta Logistics")
        return json({ result: { query: "impact", reason: "Beta links", relies_on_it: [{ order: 1, organisation: "Gamma Retail", path: [step("Beta Logistics", "Gamma Retail", "store deliveries", "2026-02-02")], effect: "unknown" }], sells_to_it: [] } });
      if (u.searchParams.get("domains"))
        return json({
          result: {
            query: "footing",
            organisations: u.searchParams
              .get("domains")
              .split(",")
              .map((d) => ({ domain: d, read_at: "2026-12-20T00:00:00Z", records: [{ record_type: "NS", hostname: d, record: "a1.akam.net", provider: "Akamai", service: "Akamai Edge DNS", strength: "in use now" }] })),
            shared: [{ provider: "Akamai", strength: "in use now", in_use_now: u.searchParams.get("domains").split(",") }],
          },
        });
      return json({ result: { query: "impact", reason: `"${org}" is not in the dataset` } });
    }
    if (u.host === "adversarialeval.vercel.app") {
      const e = body.entity;
      if (e === "ZZQ") return json({ filing_count: 1, asx_code: "ZZQ", company: "ACME FOODS LIMITED", filings: ["2026-12-05 Cyber security incident update (price-sensitive)"], urls: ["https://asx.example/zzq-update.pdf"], verified: true });
      if (e === "Beta Logistics" || e === "BTL") return json({ filing_count: 1, asx_code: "BTL", company: "BETA LOGISTICS LIMITED", filings: ["2026-12-09 Update on supply disruption"], urls: ["https://asx.example/btl-update.pdf"], verified: true });
      if (e === "COL") return json({ filing_count: 1, asx_code: "COL", company: "COLES GROUP LIMITED.", filings: ["2026-12-10 Trading update and earnings guidance"], urls: ["https://asx.example/col-update.pdf"], verified: true });
      return json({ filing_count: null, verified: false });
    }
    if (u.host === "telegraph-s2-docgraph.margyn.workers.dev") return json({ content: DOCS[body.content] || "", method: "pdfjs-text-layer", as_of: "2026-12-21T00:00:00Z" });
    if (u.host === "countersign.ink")
      return json({ articles: [{ title: "Coles shoppers surge as Acme Foods cyber incident drags on", url: "https://news.example/a", source: "News Example", published_at: "2026-12-12T01:00:00Z", snippet: "Coles said demand rose." }] });
    if (u.host === "truth.truvian.xyz" && u.pathname.includes("/headlines")) return json({ items: [{ title: "Acme Foods outage continues", url: "https://news.example/b", publisher: "News Example", published_at: "2026-12-13T00:00:00Z" }] });
    if (u.host === "truth.truvian.xyz") return json({ asx_code: u.searchParams.get("ticker"), price_aud: 9.5, answer: "A$9.50", market_status: "closed" });
    if (u.host === "query1.finance.yahoo.com") {
      const index = u.pathname.includes("AXJO");
      const days = ["2026-11-28", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-08", "2026-12-15"];
      return json({ chart: { result: [{ timestamp: days.map((d) => Date.parse(d + "T00:00:00+11:00") / 1000 - 11 * 3600 + 11 * 3600 - 39600 + 39600), indicators: { quote: [{ close: days.map((_, i) => (index ? 8000 + i * 4 : 10 - i * 0.1)) }] } }] } });
    }
    if (u.host === "telegraph-hub.belgiumcentral.cloudapp.azure.com") {
      if (!/Acme Foods/.test(u.searchParams.get("question") || "")) return json({ status: "unknown", brief: "No record" });
      const row = (id, phase, quote, url, published) => ({ id, company: "Acme Foods", phase, basis: "statement", linked_to_incident: true, quote, url, published, publisher: "Acme", source_type: "company_release" });
      return json({
        status: "unknown",
        brief: "Where customer spending went after the Acme Foods cyber incident of 2026-12-01 is unknown: no source read here reports lost sales. What is published: Acme Foods: \"Stores stayed open.\"",
        statements: [row("acme-open", "after", "Stores stayed open.", "https://acme.example/statement", "2026-12-03"), row("acme-old", "before", "Record sales in spring.", "https://acme.example/spring", "2026-10-01")],
        unknown: ["Which competitors could take the demand: no source published by this date names one."],
      });
    }
    if (u.host === "www.wikidata.org") return json({ search: [] });
    return json({ error: "unexpected " + url }, 404);
  };
}
const SEED = {
  id: "test-acme",
  name: "Acme Foods",
  display: "Acme Foods",
  asx: "ZZQ",
  domain: "acme.example",
  rewind: null,
  consumer: false,
  sector: "Food",
  start: "2026-12-01",
  title: "Cyber incident",
  summary: "",
  services: [],
  timeline: [{ at: "2026-12-01", delta: "Incident reported", known: "Acme Foods reported a cyber incident.", source: { label: "Acme notice", url: "https://acme.example/notice", at: "2026-12-01" } }],
};
export async function run(limits = {}, seed = SEED) {
  const log = [];
  const original = globalThis.fetch;
  globalThis.fetch = network(log);
  try {
    const g = await investigate(seed, { limits: { placeLookups: 0, budgetMs: 20_000, ...limits }, env: {} });
    return { g, log };
  } finally {
    globalThis.fetch = original;
  }
}

test("One incident grows into a multi-order cascade, each step on evidence", async () => {
  const { g } = await run();
  const by = (name) => g.nodes.find((n) => n.name === name);
  assert.equal(by("Acme Foods").depth, 0);
  const beta = by("Beta Logistics");
  assert.equal(beta.depth, 1);
  assert.ok(["confirmed", "estimated"].includes(beta.status), beta.status);
  assert.deepEqual([beta.money[0].low, beta.money[0].high], [2, 4]);
  assert.equal(by("Gamma Retail").depth, 2, "dependencies are followed from the far end of each chain");
  assert.equal(by("Gamma Retail").status, "documented");
  const growers = g.nodes.find((n) => n.kind === "sector" && n.name === "Growers");
  assert.ok(growers && growers.depth === 2 && growers.status === "stated", "a company's own notice extends the chain");
  assert.ok(by("ZZQ shareholders") && by("ZZQ shareholders").market.stockPct < 0);
  for (const l of g.links) assert.ok(l.evidence?.length || l.findingIds?.length, `link ${l.relation} has no evidence`);
  for (const n of g.nodes.filter((x) => x.depth > 0 && x.kind !== "provider"))
    assert.ok(g.findings.some((f) => f.subject === n.id || f.object === n.id), `${n.name} has no finding`);
  assert.ok(g.findings.some((f) => f.kind === "geography" && f.regions.includes("VIC") && f.regions.includes("SA")));
  assert.equal(g.nodes.find((n) => n.id === g.origin).money[0].low, 12);
});

test("Follow-up questions come from findings, and media leads need a primary source", async () => {
  const { g } = await run();
  const generated = g.questions.filter((q) => q.generatedFrom);
  assert.ok(generated.length >= 5);
  assert.ok(g.questions.some((q) => q.capability === "document" && q.notice?.code === "BTL"));
  const lead = g.questions.find((q) => q.capability === "disclosures" && q.payload.entity === "COL");
  assert.ok(lead && /names Coles/i.test(lead.reason), "a company named in coverage is checked");
  assert.equal(g.nodes.some((n) => n.ticker === "COL"), false, "a notice that does not name the origin creates no node");
  assert.ok(g.questions.some((q) => q.status === "open" && /what does Beta Logistics lose/i.test(q.text)));
  for (const c of g.calls) assert.ok(c.transport && c.startedAt && c.latencyMs != null);
  assert.ok(g.calls.filter((c) => c.transport === "direct-endpoint").every((c) => c.routedThroughTelegraph === false));
});

test("Limits stop the investigation and leave the rest visibly deferred", async () => {
  const { g } = await run({ maxCalls: 4 });
  assert.ok(g.calls.filter((c) => c.miner).length <= 4);
  assert.ok(g.questions.some((q) => q.status === "deferred"));
});

test("A chain that uses up the call limit still leaves the shared-provider pass its calls", async () => {
  // With shops from the rewind the full run makes 16 miner calls, the last one for providers. At 14 the queue used to
  // spend every call and the providers layer disappeared; now the queue defers its own questions instead.
  const { g } = await run({ maxCalls: 14 }, { ...SEED, rewind: "acme-2026-12" });
  assert.ok(g.calls.filter((c) => c.miner).length <= 14);
  assert.ok(g.questions.some((q) => q.status === "deferred"));
  const infra = g.questions.filter((q) => q.capability === "infrastructure");
  assert.ok(infra.length && infra.every((q) => q.status === "answered"));
  assert.ok(g.nodes.some((n) => n.kind === "provider"));
});

test("Spending with no published figure keeps the miner's own sentence and its sourced statements", async () => {
  const { g } = await run({}, { ...SEED, consumer: true });
  const origin = g.nodes.find((n) => n.id === g.origin);
  assert.ok(origin.open.some((o) => /^Where customer spending went after the Acme Foods cyber incident of 2026-12-01 is unknown/.test(o)));
  assert.ok(!origin.open.some((o) => /no checked record yet/.test(o)));
  const stated = g.findings.filter((f) => f.verification?.method === "Statement quoted by the spending miner");
  assert.equal(stated.length, 1, "only the statement made after the incident");
  assert.deepEqual([stated[0].status, stated[0].evidence[0].url, stated[0].publishedAt], ["stated", "https://acme.example/statement", "2026-12-03"]);
  assert.ok(g.questions.some((x) => x.status === "open" && /Which competitors could take the demand/.test(x.text)));
  assert.equal(projectAsOf(g, "2026-12-02").findings.some((f) => f.id === stated[0].id), false);
});

test("Replay shows only what was published by the chosen day", async () => {
  const { g } = await run();
  const early = projectAsOf(g, "2026-12-04");
  assert.ok(early.findings.every((f) => f.publishedAt <= "2026-12-04"));
  const beta = early.nodes.find((n) => n.name === "Beta Logistics");
  assert.equal(beta.status, "documented", "known from an earlier document, no effect reported yet");
  assert.equal(beta.money.length, 0);
  assert.equal(early.nodes.some((n) => n.name === "Growers"), false);
  const late = projectAsOf(g, "2026-12-20");
  assert.ok(late.nodes.some((n) => n.name === "Growers"));
  const mkt = early.nodes.find((n) => n.kind === "market");
  if (mkt) assert.ok(mkt.market.series.every((x) => x[0] <= "2026-12-04"));
});

test("A case can hold the miner's shop list to the notices it cites, on the dates it cites", async () => {
  const { g } = await run({}, { ...SEED, rewind: "acme-2026-12", citedShopsOnly: true });
  assert.equal(g.nodes.find((n) => n.name === "cited.com.au").firstSeen, "2026-12-01");
  assert.equal(g.nodes.some((n) => n.name === "uncited.co.nz"), false);
  assert.equal(g.findings.find((f) => f.kind === "method").publishedAt, "2026-12-01");
  assert.equal(projectAsOf(g, "2026-11-30").nodes.some((n) => n.name === "cited.com.au"), false);
});

test("Paths, diffs and materiality", async () => {
  const { g } = await run();
  const chain = pathTo(g, g.nodes.find((n) => n.name === "Gamma Retail").id);
  assert.equal(chain.length, 2);
  const before = projectAsOf(g, "2026-12-04");
  const d = diff(before, g);
  assert.ok(d.addedNodes.length > 0 && d.statusChanges.length > 0);
  assert.ok(isMaterial(d));
  assert.equal(isMaterial(diff(g, g)), false);
});

test("Normalisers keep figures, quotes and dates exactly as published", () => {
  assert.deepEqual(amountOf("between $10 million and $20 million for the 1H27 period"), { low: 10, high: 20, currency: "AUD", unit: "million" });
  assert.deepEqual(amountOf("impacted by approximately $180 million"), { low: 180, high: 180, currency: "AUD", unit: "million" });
  assert.equal(amountOf("no material financial impact"), null);
  const s = relevantSentences("For personal use only. Woolworths is a significant customer of Inghams, and the incident disrupted ordering. Unrelated text here that is long enough to count.", ["Woolworths"]);
  assert.equal(s.length, 1);
  const d = readDependencies({ result: { reason: "x", relies_on_it: [{ order: 1, organisation: "B", path: [step("A", "B", "x", "2026-01-01")] }] } }, "org:a");
  assert.equal(d.links[0].evidence[0].publishedAt, "2026-01-01");
  assert.equal(d.links[0].status, "documented");
});

test("Company names in text are matched conservatively", () => {
  const codes = (t) => mentions(t).map((c) => c.code).sort();
  assert.deepEqual(codes("Inghams withdraws guidance after Woolworths cyber incident"), ["ING", "WOW"]);
  assert.deepEqual(codes("Coles estimates $360M boost"), ["COL"]);
  assert.deepEqual(codes("A star player on a global stage"), []);
  assert.equal(listed("Endeavour Group").code, "EDV");
  assert.equal(listed("Not A Listed Company Pty"), null);
});

test("Investor reaction is recomputed from closes available on the day", () => {
  const m = { base: { date: "2026-12-01", close: 10 }, series: [["2026-12-01", 10], ["2026-12-02", 9], ["2026-12-09", 8]], indexSeries: [["2026-12-01", 100], ["2026-12-02", 101], ["2026-12-09", 102]] };
  const a = marketAsOf(m, "2026-12-03");
  assert.equal(a.stockPct, -10);
  assert.equal(a.marketPct, 1);
  assert.equal(a.abnormalPct, -11);
  assert.equal(a.latest.date, "2026-12-02");
});

test("Detonate timing comes from observed disclosure lags in saved cascades", () => {
  const dir = "public/data/cascades";
  const cascades = fs.readdirSync(dir).filter((f) => f.startsWith("au-")).map((f) => JSON.parse(fs.readFileSync(`${dir}/${f}`, "utf8")));
  const lags = referenceLags(cascades);
  for (const r of lags.rows) {
    assert.ok(r.lagDays >= 0 && r.lagDays <= 60);
    assert.ok(r.at >= "2026-12-01");
  }
  assert.ok(Object.keys(lags.summary).length >= 1);
});

test("A named organisation without a supply link to the origin says so and has no step number", async () => {
  const r = await footprint({ suppliers: ["Inghams"], env: {} });
  assert.ok(r.routes.length);
  for (const x of r.routes) {
    assert.doesNotMatch(x.statement, /null|step\(s\)|\b1 steps\b/);
    if (x.depth === null) {
      const provider = x.chain.some((l) => /^provider:/.test(l.from) || /^provider:/.test(l.to));
      assert.match(x.statement, /appears in the .+ cascade with no supply link to the origin/);
      assert.equal(/the only path between them is a shared provider \(.+\)/.test(x.statement), provider);
    } else assert.match(x.statement, x.depth === 1 ? /is the origin of/ : new RegExp(`is ${x.depth - 1} steps? from the origin of`));
  }
  const depths = r.routes.map((x) => x.depth ?? 99);
  assert.deepEqual(depths, [...depths].sort((a, b) => a - b), "linked routes come first");
});
