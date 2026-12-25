// SPDX-License-Identifier: Apache-2.0
// Panel content: incident brief, node inspector, money ledger, verification trail. Pure DOM builders.
import { el, div, span, btn, icon, link, date, details, json } from "./ui.js";
import { STATUS, KINDS, pathTo, audM, range } from "./core.js";

export const badge = (status, text) => span(`badge st-${status}`, text || STATUS[status]?.label || status);
export const chip = (text, cls = "") => span(`chip ${cls}`, text);
const order = (d, kind) => (d === 0 ? "Origin" : d == null ? (kind === "organisation" ? "No supply link to the origin" : "Infrastructure") : `${["", "1st", "2nd", "3rd"][d] || d + "th"}-order consequence`);
const host = (u) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};
const safeUrl = (u) => (/^https:\/\//.test(u || "") ? u : null);

export function stat(label, value, sub, cls = "") {
  return div(`stat ${cls}`, el("small", "", label), span("value", value), sub ? el("small", "sub", sub) : null);
}

export function evidenceItem(e, { verification } = {}) {
  if (!e) return null;
  const url = safeUrl(e.url);
  return div(
    "evidence",
    e.quote ? el("blockquote", "", `“${e.quote}”`) : null,
    div(
      "row ev-meta",
      url ? link(url, icon("external", 13), e.publisher || host(url)) : span("muted", e.publisher || "Source"),
      e.publishedAt ? el("time", "mono", date(e.publishedAt, true)) : null,
      e.sourceType ? span("muted", e.sourceType) : null,
    ),
    verification ? verificationLine(verification) : null,
  );
}

export function verificationLine(v) {
  if (!v) return null;
  const ok = v.matched === true;
  return div(`verify ${ok ? "ok" : v.matched === false ? "miss" : ""}`, icon(ok ? "shield" : "info", 14), span("", v.result || v.method), v.by ? span("mono muted", v.by) : null);
}

/** One Telegraph call: who answered, how it travelled, how long it took. */
export function callCard(c) {
  if (!c) return null;
  const via = c.routedThroughTelegraph
    ? chip("Telegraph direct miner request", "tg")
    : c.transport === "public-data"
      ? chip("Public data, not via Telegraph", "warn")
      : chip("Miner endpoint, not via Telegraph", "warn");
  return div(
    "call",
    div("row", el("strong", "", c.miner?.slug || c.provider || "Data source"), via),
    c.question ? el("p", "q", c.question) : null,
    div(
      "call-meta mono",
      c.miner?.id ? span("", `#${c.miner.id}`) : null,
      c.intent ? span("", c.intent) : null,
      c.registration?.activation ? span("", `registration ${c.registration.activation}${c.registration.routable === false ? " · not routable yet" : ""}`) : null,
      c.telegraphEpoch ? span("", `epoch ${c.telegraphEpoch}`) : null,
      c.latencyMs != null ? span("", `${c.latencyMs} ms`) : null,
      c.costUsd ? span("", `$${c.costUsd}`) : null,
      c.ok === false ? span("bad", c.error || "failed") : null,
    ),
    c.miner?.builder ? el("small", "", `Built by ${c.miner.builder}`) : null,
    c.fallbackReason ? el("small", "warn", `Telegraph refused: ${c.fallbackReason}`) : null,
    c.receipt ? details("Receipt", json(c.receipt)) : null,
  );
}

export function chain(graph, id, onPick) {
  const p = pathTo(graph, id);
  if (!p?.length) return null;
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  let at = graph.nodes.find((n) => n.depth === 0)?.id;
  const steps = [];
  for (const l of p) {
    const next = l.from === at ? l.to : l.from;
    steps.push({ from: byId.get(at), to: byId.get(next), link: l });
    at = next;
  }
  return div(
    "chain",
    ...steps.map((s, i) =>
      btn(
        `chain-step o-${Math.min(4, i + 1)}`,
        `Open ${s.to?.name}`,
        () => onPick(s.to.id),
        span("step mono", String(i + 1).padStart(2, "0")),
        span("", el("strong", "", s.to?.name), el("small", "", s.link.relation || KINDS[s.link.kind]), badge(s.link.status)),
        icon("right", 14),
      ),
    ),
  );
}

export function nodeInspector(graph, id, { onPick, onClose }) {
  const n = graph.nodes.find((x) => x.id === id);
  if (!n) return el("p", "notice", "This node is not in the selected view.");
  const findings = graph.findings.filter((f) => f.subject === id || f.object === id).filter((f) => f.kind !== "lead" || f.subject === id);
  const qs = graph.questions.filter((q) => q.about === id || (n.questionIds || []).includes(q.id));
  const callsBy = new Map(graph.calls.map((c) => [c.id, c]));
  const money = (n.money || []).filter((m) => m.low != null || m.measure);
  const head = div(
    "insp-head",
    div("row", span("eyebrow", `${KINDS[n.kind] || n.kind} · ${order(n.depth, n.kind)}`), btn("icon-btn", "Close", onClose, icon("x", 16))),
    el("h1", "", n.name),
    div("row wrap", badge(n.status), n.ticker ? chip(`ASX: ${n.ticker}`) : null, n.industry ? chip(n.industry) : null),
    el("p", "muted", STATUS[n.status]?.label ? explain(n) : ""),
  );
  const where = n.place
    ? el("small", "muted", `${[n.place.city, n.place.country].filter(Boolean).join(", ") || "Location not recorded"} · ${n.place.basis || "Headquarters"}`)
    : el("small", "muted", "Location not recorded. Shown beside the organisation that links it.");
  return div(
    "inspector",
    head,
    where,
    money.length
      ? section(
          "Money",
          ...money.map((m) =>
            div(
              `money-row ${m.sign > 0 ? "gain" : "loss"}`,
              span("amount", m.low != null ? (m.sign > 0 ? "+" : "−") + range(m).replace("$", "A$") : "Not quantified"),
              span("", el("strong", "", m.measure || "Financial effect"), el("small", "", `${m.basis}${m.estimatedBy ? " · estimate by " + m.estimatedBy : ""}`)),
              m.evidence?.url ? link(m.evidence.url, icon("external", 13)) : null,
            ),
          ),
          el("small", "muted", "A loss at one organisation is never counted as a gain at another."),
        )
      : null,
    n.market ? marketCard(n) : null,
    graph.nodes.find((x) => x.depth === 0)?.id !== id ? section("How it connects to the origin", chain(graph, id, onPick)) : null,
    findings.length
      ? section(
          `Evidence · ${findings.length}`,
          ...findings.slice(0, 12).map((f) =>
            div(
              "finding",
              div("row", badge(f.status), f.publishedAt ? el("time", "mono", date(f.publishedAt, true)) : null),
              el("p", "", f.statement),
              ...(f.evidence || []).slice(0, 2).map((e) => evidenceItem(e)),
              verificationLine(f.verification),
              f.callId && callsBy.get(f.callId) ? details("Answered by", callCard(callsBy.get(f.callId))) : null,
            ),
          ),
        )
      : null,
    qs.length ? section(`Questions investigated · ${qs.length}`, ...qs.map((q) => questionRow(q, callsBy))) : null,
    n.open?.length ? section("Unknowns", ...n.open.map((o) => div("unknown", icon("question", 14), span("", o)))) : null,
  );
}

function explain(n) {
  const s = n.status;
  if (s === "origin") return "The organisation that reported the incident.";
  if (s === "documented") return "A public document records this relationship. No source states an effect yet.";
  if (s === "stated") return "Named as affected in a company's own disclosure. The size of the effect is not stated.";
  if (s === "observed") return n.kind === "market" ? "Market data. A price move shows correlation, not cause." : "Seen in public DNS when read. Shared infrastructure is exposure, not evidence of compromise.";
  if (s === "estimated") return "A named source estimated this effect. It is not a reported result.";
  if (s === "confirmed") return "The organisation itself, or the origin, published this effect.";
  if (s === "simulated") return "Part of a labelled simulation.";
  return STATUS[s]?.label || "";
}

export function questionRow(q, callsBy) {
  const calls = (q.callIds || []).map((c) => callsBy.get(c)).filter(Boolean);
  return details(
    `${q.status === "open" ? "Open · " : ""}${q.text}`,
    el("p", "muted", q.reason || ""),
    div("row wrap", chip(q.status, `q-${q.status}`), q.capability && q.capability !== "unassigned" ? chip(q.capability) : null),
    q.answer ? el("p", "", q.answer) : null,
    ...calls.map(callCard),
  );
}

export function marketCard(n) {
  const m = n.market;
  const series = m.series || [];
  const w = 260,
    h = 54;
  const vals = series.map((x) => x[1]);
  const lo = Math.min(...vals),
    hi = Math.max(...vals);
  const pts = series.map((x, i) => `${((i / Math.max(1, series.length - 1)) * w).toFixed(1)},${(h - ((x[1] - lo) / (hi - lo || 1)) * (h - 6) - 3).toFixed(1)}`).join(" ");
  const ns = "http://www.w3.org/2000/svg";
  const spark = document.createElementNS(ns, "svg");
  spark.setAttribute("viewBox", `0 0 ${w} ${h}`);
  spark.setAttribute("class", "spark");
  spark.setAttribute("aria-hidden", "true");
  const line = document.createElementNS(ns, "polyline");
  line.setAttribute("points", pts);
  spark.append(line);
  return section(
    "Investor reaction",
    div("stats three", stat(`${n.ticker} shares`, `${m.stockPct > 0 ? "+" : ""}${m.stockPct}%`), stat("S&P/ASX 200", `${m.marketPct > 0 ? "+" : ""}${m.marketPct}%`), stat("Difference", `${m.abnormalPct > 0 ? "+" : ""}${m.abnormalPct} pts`, null, m.abnormalPct < 0 ? "neg" : "pos")),
    spark,
    el("small", "muted", `${date(m.base.date, true)} close to ${date(m.latest.date, true)} close, ${m.sessions} sessions. ${m.method}`),
    n.price ? el("small", "muted", `Cross-check: ${n.price.answer}`) : null,
  );
}

export function section(title, ...kids) {
  const items = kids.flat().filter(Boolean);
  if (!items.length) return null;
  return el("section", "sec", el("h2", "sec-title", title), ...items);
}

export function moneyLedger(graph, onPick) {
  const rows = [];
  for (const n of graph.nodes)
    for (const m of n.money || []) if (m.low != null) rows.push({ n, m });
  const losses = rows.filter((r) => r.m.sign < 0);
  const gains = rows.filter((r) => r.m.sign > 0);
  const markets = graph.nodes.filter((n) => n.kind === "market" && n.market);
  const item = ({ n, m }) =>
    btn(
      `ledger-row ${m.sign > 0 ? "gain" : "loss"}`,
      `Open ${n.name}`,
      () => onPick(n.id),
      span("amount mono", (m.sign > 0 ? "+" : "−") + range(m)),
      span("", el("strong", "", n.name), el("small", "", `${m.measure || "effect"} · ${m.basis}${m.estimatedBy ? " by " + m.estimatedBy : ""}`)),
      badge(m.basis === "confirmed" ? "confirmed" : "estimated", m.basis),
    );
  return div(
    "ledger",
    section("Losses and costs", ...(losses.length ? losses.map(item) : [el("p", "muted", "No quantified loss in the evidence yet.")])),
    section(
      "Where demand may move",
      ...(gains.length ? gains.map(item) : [el("p", "muted", "No quantified gain in the evidence.")]),
      ...graph.nodes
        .filter((n) => (n.tags || []).includes("possible beneficiary") && !(n.money || []).some((m) => m.low != null))
        .map((n) => btn("ledger-row muted-row", `Open ${n.name}`, () => onPick(n.id), span("amount mono", "?"), span("", el("strong", "", n.name), el("small", "", "Named as a possible beneficiary, no figure")), badge("estimated"))),
    ),
    markets.length
      ? section(
          "Investor reaction (relative to the S&P/ASX 200)",
          ...markets
            .sort((a, b) => a.market.abnormalPct - b.market.abnormalPct)
            .map((n) =>
              btn(
                `ledger-row ${n.market.abnormalPct < 0 ? "loss" : "gain"}`,
                `Open ${n.name}`,
                () => onPick(n.id),
                span("amount mono", `${n.market.abnormalPct > 0 ? "+" : ""}${n.market.abnormalPct} pts`),
                span("", el("strong", "", n.name), el("small", "", `${n.market.stockPct > 0 ? "+" : ""}${n.market.stockPct}% vs index ${n.market.marketPct > 0 ? "+" : ""}${n.market.marketPct}% since ${date(n.market.base.date)}`)),
                badge("observed", "market data"),
              ),
            ),
          el("small", "muted", "Price moves show correlation with the incident period, not cause. Gains and losses are different measures and are not netted."),
        )
      : null,
  );
}

export const fmtMoney = audM;
