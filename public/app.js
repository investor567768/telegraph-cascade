// SPDX-License-Identifier: Apache-2.0
// Telegraph Cascade. One persistent map, panels that float over it, and every route a different lens on the
// same cascade: Live, Detonate, Replay, Follow the money, My footprint, Forecast scores and Developers.
import { $, el, div, span, btn, icon, link, modal, toast, request, getStorage, save, date, details, json, source } from "./ui.js";
import { createStage } from "./stage.js";
import { createSheet } from "./sheet.js";
import { STATUS, KINDS, projectAsOf, stats as cascadeStats, diff, audM, range } from "./core.js";
import { badge, chip, stat, section, nodeInspector, moneyLedger, callCard, questionRow, evidenceItem, verificationLine } from "./panels.js";

const seed = window.CASCADE_SEED || { incidents: [], calibration: { metrics: {}, ledger: [] }, mcpEvidence: { mcp_investigations: [] } };
const ROUTES = {
  live: { title: "Live", icon: "radio", mode: true },
  detonate: { title: "Detonate", icon: "bolt", mode: true },
  replay: { title: "Replay", icon: "replay", mode: true },
  money: { title: "Follow the money", short: "Money", icon: "money" },
  footprint: { title: "My footprint", short: "Footprint", icon: "footprint" },
  calibration: { title: "Forecast scores", short: "Scores", icon: "pulse" },
  developers: { title: "Developers", short: "API", icon: "book" },
};
const state = {
  route: "live",
  index: null,
  incidentId: null,
  cascade: null,
  selected: null,
  scenario: "baseline",
  asOf: null,
  playing: null,
  detonate: { target: null, hours: 168, scenario: "baseline", result: null, day: null, targets: null, contract: "", backup: "" },
  footprint: { input: normaliseProfile(getStorage("cascade-footprint-v3", {})), result: null, route: null },
  live: { running: false, events: [], source: null },
  query: "",
};
// Stored profiles come from this browser only; anything malformed is reset rather than trusted.
function normaliseProfile(p) {
  const list = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string").map((x) => x.slice(0, 80)).slice(0, 20) : []);
  const text = (v, n) => (typeof v === "string" ? v.slice(0, n) : "");
  return { orgName: text(p?.orgName, 80), domain: text(p?.domain, 120), suppliers: list(p?.suppliers), customers: list(p?.customers), states: list(p?.states).filter((s) => /^(NSW|VIC|QLD|WA|SA|TAS|ACT|NT)$/.test(s)), industries: list(p?.industries), gridDate: /^\d{4}-\d{2}-\d{2}$/.test(p?.gridDate || "") ? p.gridDate : "" };
}
const app = $("#app");
const left = $("#left");
const right = $("#right");
const timeline = $("#timeline");
// The part of the screen the map can use: everything not covered by the header, panels, sheet or timeline.
function insets() {
  const W = innerWidth,
    H = innerHeight;
  const shown = (e) => e && !e.hidden && getComputedStyle(e).display !== "none" && getComputedStyle(e).opacity !== "0";
  const box = (sel) => document.querySelector(sel)?.getBoundingClientRect();
  const out = { top: (box(".topbar")?.bottom || 0) + 10, left: 10, right: 10, bottom: 10 };
  if (window.matchMedia("(max-width: 899px)").matches) {
    const sh = box("#sheet");
    if (sh && sh.left > W * 0.3) out.right = W - sh.left + 10;
    else if (sh) out.bottom = H - sh.top + 10;
    const ui = box("#map-ui");
    if (ui) out.top = Math.max(out.top, ui.bottom + 6);
  } else {
    const l = box(".panel.left"),
      r = box(".panel.right");
    if (shown($(".panel.left")) && l && l.right > 0) out.left = l.right + 12;
    if (shown($(".panel.right")) && r && r.left < W) out.right = W - r.left + 12;
  }
  const t = box("#timeline");
  if (shown($("#timeline")) && t && t.height) out.bottom = Math.max(out.bottom, H - t.top + 8);
  return out;
}
const stage = createStage($("#stage-host"), {
  onSelect: (id) => select(id),
  onBackground: () => state.selected && select(null),
  insets,
});
const sheet = createSheet($("#sheet"), $("#sheet-head"), { onSnap: () => stage.fit(null, { ms: 400 }) });
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------- routing with view transitions ----------
function routeFromPath() {
  const p = location.pathname.replace(/^\/+|\/+$/g, "") || "live";
  return ROUTES[p] ? p : "live";
}
function href(route, id = state.incidentId) {
  return `/${route}${id ? `?id=${encodeURIComponent(id)}` : ""}`;
}
function routeLink(route, ...kids) {
  const a = link(href(route), ...kids);
  a.dataset.route = route;
  return a;
}
function go(route, { id = state.incidentId, replace = false } = {}) {
  const url = href(route, id);
  const run = () => {
    history[replace ? "replaceState" : "pushState"](null, "", url);
    return boot({ keepCascade: id === state.incidentId });
  };
  if (document.startViewTransition && !reduced()) document.startViewTransition(run);
  else run();
}
document.addEventListener("click", (e) => {
  const a = e.target.closest("a[data-route]");
  if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
  e.preventDefault();
  go(a.dataset.route, { id: a.dataset.id || state.incidentId });
});
addEventListener("popstate", () => boot({ keepCascade: true }));

// ---------- top bar ----------
function topbar() {
  const modes = $("#modes"),
    views = $("#views");
  modes.replaceChildren(
    ...Object.entries(ROUTES)
      .filter(([, r]) => r.mode)
      .map(([k, r]) => {
        const a = link(href(k), icon(r.icon, 15), span("", r.title));
        a.dataset.route = k;
        if (state.route === k) a.setAttribute("aria-current", "page");
        return a;
      }),
  );
  views.replaceChildren(
    ...Object.entries(ROUTES)
      .filter(([, r]) => !r.mode)
      .map(([k, r]) => {
        const a = link(href(k), icon(r.icon, 15), span("", r.short));
        a.dataset.route = k;
        a.title = r.title;
        if (state.route === k) a.setAttribute("aria-current", "page");
        return a;
      }),
  );
  const s = $("#search-btn");
  const kbd = el("kbd", "", navigator.platform?.includes("Mac") ? "⌘K" : "Ctrl K");
  kbd.setAttribute("aria-hidden", "true");
  s.replaceChildren(icon("search", 15), span("label", "Search"), kbd);
  s.onclick = palette;
  const menu = $("#menu-btn");
  menu.replaceChildren(icon("menu", 18));
  menu.onclick = () => {
    const open = document.body.classList.toggle("menu-open");
    menu.setAttribute("aria-expanded", String(open));
  };
  const theme = $("#theme-toggle");
  const sync = () => {
    const dark = document.documentElement.dataset.theme === "dark";
    theme.setAttribute("aria-pressed", String(dark));
    theme.replaceChildren(icon(dark ? "sun" : "moon", 17));
  };
  theme.onclick = () => {
    const t = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = t;
    try {
      localStorage.setItem("cascade-theme", t);
    } catch {}
    sync();
  };
  sync();
}
function netStatus(feed) {
  const n = $("#net");
  const mode = state.index?.transport;
  const viaTelegraph = mode?.startsWith("telegraph");
  n.replaceChildren(
    span(`dot ${viaTelegraph ? "ok" : "warn"}`),
    span("", feed?.telegraph?.epoch ? `Epoch ${feed.telegraph.epoch}` : "Telegraph"),
    span("muted net-mode", viaTelegraph ? "direct miner requests" : "miner endpoints"),
  );
  n.title = viaTelegraph
    ? "Intelligence requests go through Telegraph's direct miner request mechanism."
    : "No Telegraph key is configured on this server, so miners are asked at their registered endpoints. Each finding is labelled.";
}

// ---------- map controls, legend ----------
function mapUi() {
  const ui = $("#map-ui");
  const layout = btn("tool", "Switch layout", () => {
    stage.setLayout(stage.layout === "geo" ? "rings" : "geo");
    mapUi();
  }, icon(stage.layout === "geo" ? "rings" : "map", 16), span("", stage.layout === "geo" ? "Rings" : "Map"));
  layout.title = stage.layout === "geo" ? "Arrange by order of consequence" : "Arrange by location";
  const layerBtn = (name, label, ico) => {
    const b = btn("tool", label, () => {
      stage.setLayer(name, !stage.layers[name]);
      mapUi();
      if (name === "infrastructure") paint({ fit: false });
    }, icon(ico, 15), span("", label));
    b.setAttribute("aria-pressed", String(!!stage.layers[name]));
    return b;
  };
  ui.replaceChildren(
    div("tool-group", btn("tool icon-only", "Zoom in", () => stage.zoom(1.5), icon("plus", 16)), btn("tool icon-only", "Zoom out", () => stage.zoom(1 / 1.5), icon("minus", 16)), btn("tool icon-only", "Show the whole cascade", () => stage.fitAll(), icon("reset", 16))),
    div("tool-group", layout, layerBtn("infrastructure", "Providers", "cloud")),
    legend(),
  );
}
function legend() {
  const g = state.route === "detonate" ? state.detonate.result : state.cascade;
  const s = g?.stats || {};
  const item = (cls, text) => span(`lg ${cls}`, el("i"), text);
  const box = details(
    "Key",
    div("lg-grid", item("o-0", "Origin"), item("o-1", "1st order"), item("o-2", "2nd order"), item("o-3", "3rd order"), item("o-4", "4th+")),
    div("lg-grid", item("st-confirmed", "Confirmed"), item("st-stated", "Named in disclosure"), item("st-estimated", "Estimate"), item("st-documented", "Documented link, effect unknown"), item("st-observed", "Observed (market, DNS)"), item("st-simulated", "Simulation")),
    div("lg-grid", item("shape-circle", "Organisation"), item("shape-sector", "Group or sector"), item("shape-market", "Shareholders"), item("shape-provider", "Provider"), item("unplaced", "Location not recorded")),
    el("small", "muted", "Halo size shows a quantified amount: red for losses, green for estimated gains. Moving dashes show the direction consequences travel. Lines are relationships, not freight routes."),
  );
  box.className = "legend";
  const summary = box.querySelector("summary");
  summary.replaceChildren(...[icon("info", 14), span("", "Key"), s.nodes ? span("muted", `${s.nodes} nodes · depth ${s.depth ?? 0}`) : null].filter(Boolean));
  return box;
}

// ---------- data ----------
async function loadIndex() {
  if (state.index) return state.index;
  try {
    state.index = await request("/api/cascade", null, 12000);
  } catch {
    const i = await request("/data/cascades/index.json", null, 8000).catch(() => ({ cascades: [] }));
    state.index = {
      transport: "snapshot",
      incidents: seed.incidents.map((x) => ({ ...x, ...(i.cascades.find((c) => c.id === x.id) || {}) })),
      discovered: [],
      capabilities: [],
      gaps: [],
    };
  }
  return state.index;
}
const cache = new Map();
async function loadCascade(id) {
  if (cache.has(id)) return cache.get(id);
  let g;
  try {
    g = await request(`/api/cascade?id=${encodeURIComponent(id)}`, null, 15000);
  } catch {
    g = await request(`/data/cascades/${encodeURIComponent(id)}.json`, null, 15000);
  }
  cache.set(id, g);
  return g;
}
const incidentMeta = (id) => seed.incidents.find((i) => i.id === id) || state.index?.incidents.find((i) => i.id === id) || null;

// ---------- painting ----------
function current() {
  if (state.route === "detonate") return state.detonate.result;
  let g = state.cascade;
  if (!g) return null;
  if (state.asOf) g = projectAsOf(g, state.asOf);
  if (state.route === "footprint" && state.footprint.route?.incidentId === g.incidentId) g = withYou(g, state.footprint.route);
  return g;
}
function withYou(g, r) {
  if (!r.via) return g;
  const you = { id: "you", name: state.footprint.result?.self?.name || "Your organisation", kind: "organisation", status: "unknown", depth: (g.nodes.find((n) => n.id === r.via)?.depth ?? 0) + 1, tags: ["you"], place: null };
  return { ...g, nodes: [...g.nodes, you], links: [...g.links, { id: "l_you", from: r.via, to: "you", kind: r.route === "shared provider" ? "infrastructure" : "dependency", status: r.route === "shared provider" ? "observed" : "documented", relation: r.statement }] };
}
// Shading only where the organisation's own dated notices name an affected area (projected to the replay date).
function regionsFor(g) {
  if (!g || state.route === "detonate") return [];
  return [...new Set((g.findings || []).filter((f) => f.kind === "geography").flatMap((f) => f.regions || []))];
}
function paint({ fit = true, reveal = true } = {}) {
  const g = current();
  app.dataset.route = state.route;
  app.classList.toggle("doc-mode", ["calibration", "developers"].includes(state.route));
  stage.setLayer("money", state.route === "money");
  if (g) {
    stage.render(g, { simulation: state.route === "detonate", fitView: fit, reveal });
    stage.setRegions(regionsFor(g));
    stage.setRegions(state.route === "detonate" ? g.regions || [] : [], "simulated");
    applyDim(g);
    if (state.selected && g.nodes.some((n) => n.id === state.selected)) stage.select(state.selected, { focus: false });
  }
  mapUi();
}
function scenarioKeep(g) {
  if (state.route !== "live" || state.scenario === "worst") return null;
  const keep = new Set(g.nodes.filter((n) => n.depth === 0 || n.kind === "provider" || n.kind === "market" || ["confirmed", "stated", "origin", "observed"].includes(n.status) || (state.scenario === "baseline" && n.status === "estimated")).map((n) => n.id));
  return keep;
}
function applyDim(g) {
  if (state.route === "money") return stage.dim(new Set(g.nodes.filter((n) => n.depth === 0 || n.kind === "market" || (n.money || []).length || (n.tags || []).includes("possible beneficiary")).map((n) => n.id)));
  if (state.route === "detonate" && state.detonate.day != null) return stage.dim(new Set(g.nodes.filter((n) => n.depth === 0 || (n.exposedFromDay ?? 0) <= state.detonate.day).map((n) => n.id)));
  stage.dim(scenarioKeep(g));
}

function select(id, { focus = true } = {}) {
  state.selected = id;
  const u = new URL(location.href);
  if (id) u.searchParams.set("node", id);
  else u.searchParams.delete("node");
  history.replaceState(null, "", u);
  stage.select(id, { focus });
  renderRight();
  if (id) sheet.open("half");
}

// ---------- left panel ----------
function renderLeft() {
  const r = state.route;
  if (r === "detonate") return detonateControls();
  if (r === "footprint") return footprintForm();
  if (r === "calibration" || r === "developers") return left.replaceChildren(docNav());
  return incidentList();
}
function incidentList() {
  const input = el("input");
  input.type = "search";
  input.placeholder = "Filter incidents";
  input.value = state.query;
  input.setAttribute("aria-label", "Filter incidents");
  input.oninput = () => {
    state.query = input.value;
    list.replaceChildren(...rows());
  };
  const rows = () =>
    (state.index?.incidents || [])
      .filter((i) => `${i.organisation} ${i.title} ${i.status}`.toLowerCase().includes(state.query.toLowerCase()))
      .map((i) => {
        const meta = incidentMeta(i.id) || i;
        const s = i.stats || {};
        const ico = i.discovered ? "spark" : meta.icon || "cloud";
        const a = link(href(state.route === "replay" || state.route === "money" ? state.route : "live", i.id), span(`org-ico ${ico}`, icon(ico, 18)), span("case-copy", el("strong", "", i.organisation), span("muted", meta.title || i.title), span("case-meta", i.discovered ? chip("Discovered", "tg") : span(`status ${meta.status}`, el("i"), meta.status), el("time", "mono", date(meta.updatedAt || i.updatedAt)))), s.nodes ? span("case-stats mono", span("", `${s.organisations ?? s.nodes}`), el("small", "", "orgs"), span("", `${s.depth}`), el("small", "", "deep")) : null);
        a.className = "case";
        a.dataset.route = state.route === "replay" || state.route === "money" ? state.route : "live";
        a.dataset.id = i.id;
        if (i.id === state.incidentId) a.setAttribute("aria-current", "true");
        return a;
      });
  const list = div("case-list", ...rows());
  const disc = (state.index?.discovered || []).filter((c) => c.status !== "investigated");
  left.replaceChildren(
    ...[
    div("panel-head", el("h2", "", "Incidents"), span("count mono", String(state.index?.incidents.length || 0))),
    el("label", "search", icon("search", 15), input),
    list,
    disc.length
      ? section(
          "Discovered by the monitor",
          ...disc.slice(0, 6).map((c) =>
            div("case discovered", span("org-ico", icon("spark", 16)), span("case-copy", el("strong", "", c.organisation), span("muted", c.title), span("case-meta", chip("ASX notice"), el("time", "mono", date(c.start)))), c.notice?.url ? link(c.notice.url, icon("external", 13)) : null),
          ),
        )
      : div("discover-note", icon("spark", 15), el("small", "", "The monitor reads Australian cyber headlines through Telegraph and adds an incident when the company's own ASX notice confirms it.")),
    ].filter(Boolean),
  );
}
function docNav() {
  return div(
    "doc-nav",
    el("h2", "", ROUTES[state.route].title),
    el("p", "muted", state.route === "calibration" ? "How well past forecasts matched what happened." : "Everything on the map is available to agents and enterprise systems."),
    ...["calibration", "developers"].map((k) => {
      const a = link(href(k), icon(ROUTES[k].icon, 16), ROUTES[k].title);
      a.dataset.route = k;
      if (state.route === k) a.setAttribute("aria-current", "page");
      return a;
    }),
  );
}

// ---------- right panel ----------
function renderRight() {
  const g = current();
  const r = state.route;
  let body;
  if (r === "calibration") body = calibrationDoc();
  else if (r === "developers") body = developersDoc();
  else if (!g) body = div("loading", span("spinner"), el("p", "muted", "Loading the cascade…"));
  else if (state.selected && g.nodes.some((n) => n.id === state.selected))
    body = nodeInspector(g, state.selected, { onPick: (id) => select(id), onClose: () => select(null) });
  else if (r === "detonate") body = detonateBrief(g);
  else if (r === "money") body = moneyBrief(g);
  else if (r === "footprint") body = footprintBrief(g);
  else if (r === "replay") body = replayBrief(g);
  else body = liveBrief(g);
  right.replaceChildren(body || el("p", "notice", "Nothing to show."));
  right.scrollTop = 0;
  sheetTabs();
}
function sheetTabs() {
  const tabs = $("#sheet-tabs");
  const leftLabel = { detonate: "Disruption", footprint: "Your profile", calibration: "Reports", developers: "Reports" }[state.route] || "Incidents";
  const rightLabel = state.selected ? "Details" : { money: "Money", footprint: "Routes", detonate: "Result" }[state.route] || "Brief";
  const tab = (name, label) => {
    const b = btn("sheet-tab", label, () => {
      $("#sheet").dataset.tab = name;
      sheetTabs();
      sheet.open(sheet.snap === "peek" ? "half" : sheet.snap);
    }, label);
    b.setAttribute("role", "tab");
    b.setAttribute("aria-selected", String($("#sheet").dataset.tab === name));
    return b;
  };
  tabs.replaceChildren(tab("left", leftLabel), tab("right", rightLabel));
}

function liveBrief(g) {
  const meta = incidentMeta(g.incidentId) || {};
  const s = g.stats || cascadeStats(g);
  const seen = sinceLastVisit(g);
  const losses = g.nodes.flatMap((n) => (n.money || []).filter((m) => m.sign < 0 && m.low != null && n.depth === 0));
  const downstream = g.nodes.flatMap((n) => (n.money || []).filter((m) => m.sign < 0 && m.low != null && n.depth > 0));
  const gains = g.nodes.flatMap((n) => (n.money || []).filter((m) => m.sign > 0 && m.low != null));
  return div(
    "brief",
    div("brief-head", span("eyebrow", `${meta.sector || g.seed?.sector || "Incident"} · reported ${date(g.seed?.start || meta.reportedAt, true)}`), el("h1", "", g.seed?.name || meta.organisation), div("row wrap", meta.status ? span(`status ${meta.status}`, el("i"), meta.status) : null, meta.severity ? chip(`${meta.severity} priority`, meta.severity) : null, chip(`v ${g.version}`, "mono"))),
    meta.summary ? el("p", "summary", meta.summary) : null,
    div(
      "stats",
      stat("Organisations", String(s.organisations), `${s.industries || 0} industries`),
      stat("Deepest order", String(s.depth), "steps from the origin"),
      stat("Quantified", String(s.quantified || 0), "amounts with sources"),
      stat("Verified quotes", String(s.verifiedQuotes ?? 0), "re-read by a second miner"),
    ),
    statusBar(g),
    seen,
    scenarioPanel(g),
    losses.length || gains.length || downstream.length
      ? section(
          "Follow the money",
          div("stats three", stat("Origin loss", losses.length ? audM(Math.max(...losses.map((m) => m.high))) : "–", losses[0]?.measure), stat("Downstream", downstream.length ? `${downstream.length} figure${downstream.length > 1 ? "s" : ""}` : "–", downstream[0] ? range(downstream[0]) : null), stat("Displaced demand", gains.length ? audM(Math.max(...gains.map((m) => m.high))) : "–", gains[0]?.estimatedBy ? `estimate by ${gains[0].estimatedBy}` : null)),
          routeLink("money", icon("money", 14), "Open the money view"),
        )
      : null,
    liveControls(g),
    section("Strongest evidence", ...topFindings(g).map(findingCard)),
    openQuestions(g),
    gapsSection(),
  );
}
function statusBar(g) {
  const counts = Object.keys(STATUS)
    .map((k) => [k, g.nodes.filter((n) => n.status === k && n.depth !== 0).length])
    .filter(([, v]) => v);
  const total = counts.reduce((a, [, v]) => a + v, 0) || 1;
  return div(
    "status-bar",
    div("bar", ...counts.map(([k, v]) => {
      const i = el("i", `st-${k}`);
      i.style.flex = String(v / total);
      i.title = `${STATUS[k].label}: ${v}`;
      return i;
    })),
    div("bar-legend", ...counts.map(([k, v]) => span(`lg st-${k}`, el("i"), `${v} ${STATUS[k].label.toLowerCase()}`))),
  );
}
function topFindings(g) {
  const rank = { effect: 0, demand: 1, disclosure: 2, dependency: 3, market: 4, geography: 5, infrastructure: 6 };
  return g.findings
    .filter((f) => !["lead", "method"].includes(f.kind))
    .sort((a, b) => (STATUS[a.status]?.rank ?? 9) - (STATUS[b.status]?.rank ?? 9) || (rank[a.kind] ?? 9) - (rank[b.kind] ?? 9))
    .slice(0, 6);
}
function findingCard(f) {
  const node = current()?.nodes.find((n) => n.id === f.subject);
  return btn(
    "finding action",
    `Open ${node?.name || "finding"}`,
    () => node && select(node.id),
    div("row", badge(f.status), f.publishedAt ? el("time", "mono", date(f.publishedAt, true)) : null),
    el("p", "", f.statement.length > 220 ? f.statement.slice(0, 218) + "…" : f.statement),
    f.verification ? verificationLine(f.verification) : null,
  );
}
function openQuestions(g) {
  const open = g.questions.filter((q) => q.status === "open");
  if (!open.length) return null;
  return section(`Open questions · ${open.length}`, ...open.slice(0, 6).map((q) => div("unknown", icon("question", 14), span("", q.text))), open.length > 6 ? el("small", "muted", `${open.length - 6} more in the API`) : null);
}
function gapsSection() {
  const gaps = state.index?.gaps || [];
  if (!gaps.length) return null;
  return details("Intelligence Cascade still needs", ...gaps.map((x) => div("gap", el("strong", "", x.capability), el("small", "", x.why), el("small", "muted", `Intent: ${x.intent}`))));
}
function sinceLastVisit(g) {
  const key = `cascade-seen:${g.incidentId}`;
  const prev = getStorage(key, null);
  const snap = { version: g.version, at: new Date().toISOString(), nodes: g.nodes.map((n) => [n.id, n.status, n.name]), findings: g.findings.map((f) => f.key) };
  addEventListener("pagehide", () => save(key, snap), { once: true });
  if (!prev || prev.version === g.version) {
    if (!prev) save(key, snap);
    return prev ? el("p", "since muted", `No change since your last visit (${date(prev.at, true)}).`) : null;
  }
  const d = diff({ version: prev.version, nodes: prev.nodes.map(([id, status, name]) => ({ id, status, name })), links: [], findings: prev.findings.map((k) => ({ key: k })) }, g);
  return section(
    `Since your last visit · ${date(prev.at, true)}`,
    d.addedNodes.length ? el("p", "", `${d.addedNodes.length} new: ${d.addedNodes.slice(0, 5).map((id) => g.nodes.find((n) => n.id === id)?.name).join(", ")}`) : null,
    ...d.statusChanges.slice(0, 5).map((c) => el("p", "", `${c.name}: ${STATUS[c.from]?.label || c.from} → ${STATUS[c.to]?.label || c.to}`)),
    d.newFindings.length ? el("small", "muted", `${d.newFindings.length} new findings`) : null,
  );
}

// Live outlook: confirmed facts never change; scenarios change which unconfirmed consequences are counted.
function scenarioPanel(g) {
  const rate = g.findings.find((f) => f.kind === "demand" && /per week|every week/i.test((f.evidence || [])[0]?.quote || "") && f.subject === g.origin);
  const weekly = rate ? (g.nodes.find((n) => n.id === g.origin)?.money || []).find((m) => m.findingId === rate.id) : null;
  const H = { best: { weeks: 1, label: "Best case" }, baseline: { weeks: 4, label: "Baseline" }, worst: { weeks: 13, label: "Worst case" } };
  const keep = scenarioKeep(g);
  const counted = keep ? g.nodes.filter((n) => keep.has(n.id) && n.depth > 0 && n.kind !== "market" && n.kind !== "provider").length : g.nodes.filter((n) => n.depth > 0 && n.kind !== "market" && n.kind !== "provider").length;
  const seg = div(
    "segment",
    ...Object.entries(H).map(([k, v]) => {
      const b = btn("seg", v.label, () => {
        state.scenario = k;
        applyDim(current());
        renderRight();
      }, v.label);
      b.setAttribute("aria-pressed", String(state.scenario === k));
      return b;
    }),
  );
  seg.style.setProperty("--i", String(["best", "baseline", "worst"].indexOf(state.scenario)));
  const h = H[state.scenario];
  return section(
    "Scenario outlook",
    seg,
    div(
      "stats two",
      stat("Consequences counted", String(counted), { best: "confirmed and stated only", baseline: "plus named-source estimates", worst: "plus documented links with unknown effect" }[state.scenario]),
      weekly ? stat(`Further lost sales, ${h.weeks} wk`, audM(weekly.low * h.weeks), `${audM(weekly.low)} a week × ${h.weeks}`) : stat("Event probability", "Not estimated", "no calibrated model for this incident"),
    ),
    el(
      "small",
      "muted",
      weekly
        ? `Assumption, not a forecast: online services stay down ${h.weeks} more week${h.weeks > 1 ? "s" : ""}. The weekly rate is ${weekly.estimatedBy || "an analyst"}'s estimate (${weekly.evidence?.publisher || "source"}). Recalculate when restoration is announced. Probability not estimated.`
        : "Scenarios change which unconfirmed consequences are counted. Confirmed facts stay fixed. Probability not estimated.",
    ),
  );
}

// ---------- live investigation over server-sent events ----------
function liveControls(g) {
  const meta = incidentMeta(g.incidentId);
  const calls = g.calls || [];
  const via = calls.filter((c) => c.routedThroughTelegraph).length;
  const running = state.live.running;
  const b = btn("btn primary", running ? "Investigating" : "Investigate now", runLive, icon(running ? "refresh" : "radio", 16), running ? "Investigating…" : "Investigate now through Telegraph", icon("arrow", 15));
  b.disabled = running || !meta;
  return section(
    "Autonomous investigation",
    el("p", "muted", `${g.stats?.questions ?? g.questions.length} questions, ${calls.length} calls (${via} through Telegraph). Last run ${date(g.generatedAt, true)} ${new Date(g.generatedAt).toLocaleTimeString("en-AU", { hour: "2-digit", minute: "2-digit" })}.`),
    b,
    state.live.events.length ? streamFeed() : null,
    details(`All questions · ${g.questions.length}`, ...g.questions.slice(0, 60).map((q) => questionRow(q, new Map(calls.map((c) => [c.id, c]))))),
  );
}
function streamFeed() {
  return div(
    "stream",
    ...state.live.events
      .slice(-40)
      .reverse()
      .map((e) => div(`ev ev-${e.type}`, span("mono", new Date(e.at).toLocaleTimeString("en-AU", { hour: "2-digit", minute: "2-digit", second: "2-digit" })), span("", e.text))),
  );
}
function runLive() {
  if (state.live.running || !state.incidentId) return;
  const id = state.incidentId;
  state.live = { running: true, events: [], source: null };
  const working = { ...state.cascade, nodes: [...state.cascade.nodes.filter((n) => n.depth === 0)], links: [], findings: [], questions: [], calls: [] };
  let timer = null;
  const repaint = () => {
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      if (state.incidentId !== id) return;
      working.stats = cascadeStats(working);
      state.cascade = working;
      paint({ fit: false });
      if (!state.selected) renderRight();
    }, 260);
  };
  const log = (type, text) => {
    state.live.events.push({ type, at: new Date().toISOString(), text });
    const feed = right.querySelector(".stream");
    if (feed) feed.replaceWith(streamFeed());
  };
  renderRight();
  const es = new EventSource(`/api/cascade?id=${encodeURIComponent(id)}&live=1`);
  state.live.source = es;
  es.addEventListener("hello", (m) => log("hello", `Connected. Transport: ${JSON.parse(m.data).transport}`));
  es.addEventListener("question", (m) => {
    const { question } = JSON.parse(m.data);
    working.questions.push(question);
    log("question", question.text);
    stage.pulseNode(question.about);
  });
  es.addEventListener("call", (m) => {
    const { call } = JSON.parse(m.data);
    working.calls.push(call);
    log("call", `${call.miner?.slug || call.provider} · ${call.routedThroughTelegraph ? "Telegraph" : call.transport} · ${call.latencyMs} ms${call.ok ? "" : " · " + call.error}`);
  });
  es.addEventListener("node", (m) => {
    const { node } = JSON.parse(m.data);
    if (!working.nodes.some((n) => n.id === node.id)) working.nodes.push({ ...node, depth: node.depth ?? 1 });
    repaint();
  });
  es.addEventListener("node-update", (m) => {
    const { node } = JSON.parse(m.data);
    const i = working.nodes.findIndex((n) => n.id === node.id);
    if (i >= 0) working.nodes[i] = { ...working.nodes[i], ...node, depth: working.nodes[i].depth };
    repaint();
  });
  es.addEventListener("link", (m) => {
    const { link: l } = JSON.parse(m.data);
    working.links.push(l);
    const target = working.nodes.find((n) => n.id === l.to);
    const from = working.nodes.find((n) => n.id === l.from);
    if (target && from && (target.depth == null || target.depth > (from.depth ?? 0) + 1 || target.depth === 1)) target.depth = Math.min(target.depth ?? 99, (from.depth ?? 0) + 1);
    repaint();
  });
  es.addEventListener("finding", (m) => {
    const { finding } = JSON.parse(m.data);
    working.findings.push(finding);
    if (finding.kind !== "lead") log("finding", finding.statement.slice(0, 140));
  });
  es.addEventListener("result", (m) => {
    const { graph, change } = JSON.parse(m.data);
    es.close();
    cache.set(id, graph);
    state.live.running = false;
    if (state.incidentId === id) {
      state.cascade = graph;
      paint({ fit: true, reveal: false });
      renderRight();
      const added = change?.addedNodes?.length || 0;
      toast(change?.first ? `Investigation complete: ${graph.stats.nodes} nodes` : `Investigation complete. ${added} new, ${change?.statusChanges?.length || 0} changed, ${change?.newFindings?.length || 0} new findings.`);
    }
  });
  es.onerror = () => {
    es.close();
    if (state.live.running) {
      state.live.running = false;
      log("error", "The stream closed. The last saved cascade is shown.");
      state.cascade = cache.get(id) || state.cascade;
      paint({ fit: false });
      renderRight();
    }
  };
}

// ---------- replay ----------
function replayBrief(g) {
  const meta = incidentMeta(g.incidentId) || {};
  const steps = (meta.replaySteps || []).filter((s) => !state.asOf || s.at <= state.asOf);
  const ledger = (seed.calibration?.ledger || []).filter((r) => r.incidentId === g.incidentId && (!state.asOf || r.issuedAt <= state.asOf));
  const lastIssue = ledger.at(-1)?.issuedAt;
  const s = g.stats || cascadeStats(g);
  return div(
    "brief",
    div("brief-head", span("eyebrow", "Replay"), el("h1", "", g.seed?.name || meta.organisation), el("p", "muted", state.asOf ? `What was published by ${date(state.asOf, true)}. Nothing later is used.` : "Drag the timeline to see what was known on each day.")),
    div("stats", stat("Organisations", String(s.organisations)), stat("Deepest order", String(s.depth)), stat("Findings", String(s.findings)), stat("Quantified", String(s.quantified))),
    section("Published notices", ...steps.slice().reverse().map((x) => div("finding", div("row", el("strong", "", x.delta), el("time", "mono", date(x.at, true))), el("p", "", x.known), x.predicted ? el("p", "muted", `Outlook then: ${x.predicted}`) : null, source(x.source)))),
    ledger.length
      ? section(
          `Regional forecast at ${date(lastIssue, true)}`,
          div("table", ...ledger.filter((r) => r.issuedAt === lastIssue).map((r) => div("trow", span("", r.region), span("mono", `${Math.round(r.probability * 100)}%`), span("muted", r.outcome == null ? "Pending" : r.outcome ? "Gap reported" : "No gap")))),
          el("small", "muted", "Share of earlier state bulletins reporting gaps, through that day. Scored on the next full bulletin."),
        )
      : null,
  );
}
function timelineDates(g) {
  const start = g?.seed?.start;
  if (!start) return null;
  const end = new Date().toISOString().slice(0, 10);
  const ticks = [...new Set((g.findings || []).map((f) => f.publishedAt).filter((d) => d && d >= start && d <= end))].sort();
  return { start, end, ticks };
}
function renderTimeline() {
  const g = state.cascade;
  const show = ["live", "replay", "money", "footprint"].includes(state.route) && g;
  timeline.hidden = !show;
  if (state.route === "detonate" && state.detonate.result?.nodes.some((n) => n.exposedFromDay)) return detonateTimeline();
  if (!show) return timeline.replaceChildren();
  const t = timelineDates(g);
  if (!t) return timeline.replaceChildren();
  const span0 = Date.parse(t.start),
    total = Math.max(1, Date.parse(t.end) - span0);
  const days = Math.round(total / 86400e3);
  const value = state.asOf ? Math.round((Date.parse(state.asOf) - span0) / 86400e3) : days;
  const range = el("input");
  range.type = "range";
  range.min = "0";
  range.max = String(days);
  range.value = String(value);
  range.setAttribute("aria-label", "Cascade as of date");
  const at = (v) => new Date(span0 + v * 86400e3).toISOString().slice(0, 10);
  range.setAttribute("aria-valuetext", date(at(value), true));
  const label = el("output", "mono", state.asOf ? date(state.asOf, true) : "Now");
  const setDay = (v, { fit = false } = {}) => {
    state.asOf = v >= days ? null : at(v);
    label.textContent = state.asOf ? date(state.asOf, true) : "Now";
    range.value = String(v);
    range.setAttribute("aria-valuetext", label.textContent);
    if (state.route === "live" && state.asOf) {
      history.replaceState(null, "", href("replay"));
      state.route = "replay";
      topbar();
    }
    paint({ fit, reveal: false });
    renderRight();
  };
  range.oninput = () => {
    stopPlay();
    setDay(+range.value);
  };
  const play = btn("tool icon-only play", state.playing ? "Pause replay" : "Play replay", () => {
    if (state.playing) return stopPlay();
    let v = +range.value >= days ? 0 : +range.value;
    play.replaceChildren(icon("pause", 14));
    state.playing = setInterval(() => {
      v += 1;
      setDay(v);
      if (v >= days) stopPlay();
    }, reduced() ? 400 : 700);
  }, icon(state.playing ? "pause" : "play", 14));
  const ticks = div(
    "ticks",
    ...t.ticks.map((d) => {
      const i = el("i");
      i.style.left = `${((Date.parse(d) - span0) / total) * 100}%`;
      i.title = date(d, true);
      return i;
    }),
  );
  timeline.replaceChildren(
    ...[
      play,
      div("track", ticks, range, div("track-labels mono", span("", date(t.start, true)), span("", "Today"))),
      label,
      state.asOf ? btn("tool", "Return to live", () => { stopPlay(); state.asOf = null; go("live"); }, icon("radio", 14), span("", "Live")) : null,
    ].filter(Boolean),
  );
}
function stopPlay() {
  clearInterval(state.playing);
  state.playing = null;
  const p = timeline.querySelector(".play");
  if (p) p.replaceChildren(icon("play", 14));
}

// ---------- detonate ----------
async function detonateControls() {
  if (!state.detonate.targets) {
    left.replaceChildren(div("loading", span("spinner")));
    try {
      state.detonate.targets = await request("/api/detonate", null, 12000);
    } catch {
      return left.replaceChildren(el("p", "notice", "Detonate is unavailable. Retry shortly."));
    }
  }
  const t = state.detonate.targets;
  const d = state.detonate;
  if (!d.target) d.target = t.targets[0]?.id;
  const groups = { provider: "Shared providers (seen in public DNS)", organisation: "Organisations (documented dependants)", infrastructure: "Physical infrastructure" };
  const select = el("select");
  select.setAttribute("aria-label", "Disruption target");
  for (const [kind, label] of Object.entries(groups)) {
    const og = el("optgroup");
    og.label = label;
    for (const x of t.targets.filter((x) => x.kind === kind)) {
      const o = el("option", "", `${x.name}${x.organisations ? ` · ${x.organisations} organisations` : ""}${x.evidence ? "" : " · no evidence yet"}`);
      o.value = x.id;
      og.append(o);
    }
    select.append(og);
  }
  select.value = d.target;
  select.onchange = () => {
    d.target = select.value;
    showPower();
    runDetonate();
  };
  const seg = (items, key, label) => {
    const s = div("segment", ...items.map(([v, text], i) => {
      const b = btn("seg", text, () => {
        d[key] = v;
        s.style.setProperty("--i", String(i));
        for (const x of s.children) x.setAttribute("aria-pressed", String(x === b));
        runDetonate();
      }, text);
      b.setAttribute("aria-pressed", String(d[key] === v));
      return b;
    }));
    s.setAttribute("aria-label", label);
    s.style.setProperty("--i", String(items.findIndex(([v]) => v === d[key])));
    return s;
  };
  // Power grid targets ask where you operate (the same states as My footprint) and how long backup power lasts.
  const f = state.footprint.input;
  const power = div("grid-inputs");
  const showPower = () => {
    const codes = t.targets.find((x) => x.id === d.target)?.states;
    power.hidden = !codes;
    if (!codes) return power.replaceChildren();
    const chips = div("chips", ...codes.map((s) => {
      const b = btn("chip toggle", s, () => {
        f.states = f.states.includes(s) ? f.states.filter((x) => x !== s) : [...f.states, s];
        b.setAttribute("aria-pressed", String(f.states.includes(s)));
        save("cascade-footprint-v3", f);
        runDetonate();
      }, s);
      b.setAttribute("aria-pressed", String(f.states.includes(s)));
      return b;
    }));
    const hours = el("input");
    hours.type = "number";
    hours.min = "0";
    hours.max = "720";
    hours.step = "1";
    hours.placeholder = "0";
    hours.value = d.backup;
    hours.setAttribute("aria-label", "Hours of backup power");
    hours.onchange = () => {
      const next = hours.value === "" ? "" : String(Math.min(720, Math.max(0, Math.round(+hours.value) || 0)));
      hours.value = next;
      if (next === d.backup) return;
      d.backup = next;
      runDetonate();
    };
    power.replaceChildren(el("div", "field", span("", "Where you operate"), chips), el("label", "field", span("", "Backup power at your sites (hours)"), hours));
  };
  showPower();
  const contract = el("textarea");
  contract.rows = 3;
  contract.maxLength = 2000;
  contract.placeholder = "Optional: paste your service terms (fee, service credits, caps, termination) to see what is owed at each length.";
  contract.value = d.contract;
  contract.setAttribute("aria-label", "Contract terms");
  contract.onchange = () => (d.contract = contract.value);
  left.replaceChildren(
    div("panel-head", el("h2", "", "Detonate"), badge("simulated", "Simulation")),
    el("p", "muted", "Simulate a hypothetical disruption. Dependants come from evidence; timing comes from how real cascades unfolded. Simulations never change incident records."),
    el("label", "field", span("", "What fails"), select),
    power,
    el("div", "field", span("", "For how long"), seg([[24, "24 hours"], [168, "7 days"], [720, "30 days"]], "hours", "Duration")),
    el("div", "field", span("", "Scenario"), seg([["best", "Best"], ["baseline", "Baseline"], ["worst", "Worst"]], "scenario", "Scenario")),
    el("label", "field", span("", "Your contract (optional)"), contract),
    btn("btn primary", "Run simulation", runDetonate, icon("bolt", 16), "Run simulation", icon("arrow", 15)),
  );
  if (!d.result) runDetonate();
}
let detSeq = 0;
async function runDetonate() {
  const d = state.detonate;
  const n = ++detSeq;
  right.setAttribute("aria-busy", "true");
  try {
    const { result } = await request("/api/detonate", { target: d.target, durationHours: d.hours, scenario: d.scenario, contract: d.contract || "", ...(d.targets?.targets.find((x) => x.id === d.target)?.states ? { states: state.footprint.input.states, backupHours: +d.backup || 0 } : {}) }, 60000);
    if (n !== detSeq) return;
    d.result = { ...result, incidentId: "sim:" + result.target.id, seed: { name: result.target.name } };
    d.day = result.nodes.some((x) => x.exposedFromDay) ? result.horizonDays : null;
    state.selected = null;
    paint();
    renderRight();
    renderTimeline();
  } catch {
    if (n === detSeq) toast("Simulation failed. Try again.");
  } finally {
    right.removeAttribute("aria-busy");
  }
}
function detonateTimeline() {
  const d = state.detonate;
  const max = Math.max(d.result.horizonDays, ...d.result.nodes.map((n) => n.exposedFromDay || 0));
  const r = el("input");
  r.type = "range";
  r.min = "0";
  r.max = String(Math.min(30, max));
  r.value = String(d.day ?? d.result.horizonDays);
  r.setAttribute("aria-label", "Day of the simulated disruption");
  const out = el("output", "mono", `Day ${r.value}`);
  r.oninput = () => {
    d.day = +r.value;
    out.textContent = `Day ${r.value}`;
    applyDim(d.result);
  };
  timeline.hidden = false;
  timeline.replaceChildren(span("tl-label", icon("bolt", 14), "Simulated day"), div("track", r), out);
}
function detonateBrief(g) {
  const d = state.detonate;
  const s = g.stats || {};
  const exposed = g.nodes.filter((n) => n.depth > 0 && n.status === "simulated");
  const later = g.nodes.filter((n) => n.depth > 0 && n.status !== "simulated");
  return div(
    "brief sim",
    div("brief-head", span("eyebrow", `Simulation · ${{ 24: "24 hours", 168: "7 days", 720: "30 days" }[d.hours]} · ${g.scenarioLabel}`), el("h1", "", g.target.name), el("p", "muted", "Hypothetical. Not a forecast and not a real incident.")),
    div("stats three", stat("Exposed", String(s.exposed ?? exposed.length), `within ${g.horizonDays} day${g.horizonDays > 1 ? "s" : ""}`), stat("Later or unclear", String(s.pending ?? later.length)), stat("Deepest order", String(s.depth ?? 0))),
    exposed.length ? section("Exposed in this scenario", ...exposed.slice(0, 14).map((n) => btn("finding action", `Open ${n.name}`, () => select(n.id), div("row", el("strong", "", n.name), n.exposedFromDay ? chip(`from day ${n.exposedFromDay}`, "mono") : null), el("small", "muted", n.relation || (n.services || []).map((x) => x.service).join(", ") || "")))) : null,
    later.length ? section("Not exposed at this horizon", ...later.slice(0, 10).map((n) => div("unknown", icon("clock", 14), span("", `${n.name}${n.userStated ? ` · ${n.relation}` : n.exposedFromDay ? ` · expected around day ${n.exposedFromDay}` : n.assumed ? " · reliance assumed only in the worst case" : " · no reliance seen"}`)))) : null,
    g.observed ? section("A real loss of supply, for scale", el("p", "", g.observed.statement), el("q", "", g.observed.evidence[0].quote), div("row", ...g.observed.evidence.map((v) => link(v.url, icon("external", 13), `AEMO notice ${v.noticeId}`)))) : null,
    section("Assumptions", ...g.assumptions.map((a) => el("p", "assume", a))),
    g.wouldChange?.length ? details("What would change this", ...g.wouldChange.map((x) => el("p", "", x))) : null,
    g.openQuestions?.length ? section("Unknowns", ...g.openQuestions.map((x) => div("unknown", icon("question", 14), span("", x)))) : null,
    g.contract ? section("Your contract", el("p", "", g.contract.summary), ...(g.contract.totals || []).map((t) => div("trow", span("", t.length), span("mono", (t.owed || []).map((o) => `${o.currency || ""} ${o.amount ?? ""}`).join(", ") || "–"), span("muted", (t.can_terminate || []).length ? "termination right" : ""))), g.contract.reporting ? el("small", "muted", g.contract.reporting) : null) : null,
    details(`Calls · ${g.calls.length}`, ...g.calls.map(callCard)),
  );
}

// ---------- money ----------
function moneyBrief(g) {
  return div(
    "brief",
    div("brief-head", span("eyebrow", "Follow the money"), el("h1", "", g.seed?.name), el("p", "muted", "Losses, displaced demand and investor reaction across the cascade, each with its source and basis.")),
    moneyLedger(g, (id) => select(id)),
  );
}

// ---------- footprint ----------
function footprintForm() {
  const f = state.footprint.input;
  const field = (key, label, placeholder, list = false) => {
    const i = el("input");
    i.type = "text";
    i.placeholder = placeholder;
    i.value = list ? (f[key] || []).join(", ") : f[key] || "";
    i.maxLength = list ? 400 : 120;
    i.setAttribute("aria-label", label);
    i.onchange = () => {
      f[key] = list ? i.value.split(",").map((x) => x.trim()).filter(Boolean).slice(0, 20) : i.value.trim();
      save("cascade-footprint-v3", f);
    };
    return el("label", "field", span("", label), i);
  };
  const states = div("chips", ...["NSW", "VIC", "QLD", "WA", "SA", "TAS", "ACT", "NT"].map((s) => {
    const b = btn("chip toggle", s, () => {
      f.states = f.states.includes(s) ? f.states.filter((x) => x !== s) : [...f.states, s];
      b.setAttribute("aria-pressed", String(f.states.includes(s)));
      save("cascade-footprint-v3", f);
    }, s);
    b.setAttribute("aria-pressed", String(f.states.includes(s)));
    return b;
  }));
  const day = el("input");
  day.type = "date";
  day.value = f.gridDate || "";
  day.max = new Date(Date.now() + 10 * 3600e3).toISOString().slice(0, 10);
  day.setAttribute("aria-label", "Power grid day");
  day.onchange = () => {
    f.gridDate = day.value;
    save("cascade-footprint-v3", f);
  };
  left.replaceChildren(
    div("panel-head", el("h2", "", "My footprint")),
    el("p", "muted", "Describe your operations. Cascade finds every route by which a cascade could reach you, including through organisations you have never dealt with."),
    field("orgName", "Organisation", "Your organisation (stays on this device)"),
    field("domain", "Website domain", "example.com.au"),
    field("suppliers", "Suppliers and providers", "Comma separated, e.g. Telstra, Inghams", true),
    field("customers", "Major customers", "Comma separated, e.g. Coles", true),
    el("div", "field", span("", "Where you operate"), states),
    el("label", "field", span("", "Power grid day (empty for the last 24 hours)"), day),
    field("industries", "Industries", "e.g. Food, Beverage & Tobacco", true),
    btn("btn primary", "Find my exposure", runFootprint, icon("target", 16), "Find my exposure", icon("arrow", 15)),
    el("small", "muted", "Only the domain, names, states and grid day are sent to the exposure service. The organisation name stays in this browser."),
  );
}
async function runFootprint() {
  const f = state.footprint.input;
  right.replaceChildren(div("loading", span("spinner"), el("p", "muted", "Tracing routes through every cascade…")));
  sheet.open("half");
  $("#sheet").dataset.tab = "right";
  try {
    const { orgName, ...rest } = f;
    const r = await request("/api/footprint", { ...rest, orgName: "Your organisation" }, 45000);
    r.self.name = orgName || "Your organisation";
    state.footprint.result = r;
    state.footprint.route = r.routes.find((x) => x.via) || null;
    if (state.footprint.route && state.footprint.route.incidentId !== state.incidentId) await openIncident(state.footprint.route.incidentId);
    paint();
    renderRight();
    if (state.footprint.route) stage.select("you");
  } catch {
    right.replaceChildren(el("p", "notice", "The exposure check failed. Try again."));
  }
}
function footprintBrief(g) {
  const r = state.footprint.result;
  if (!r) return div("brief", div("brief-head", span("eyebrow", "My footprint"), el("h1", "", "How could this reach you?")), el("p", "muted", "Fill in your profile and select Find my exposure. Routes appear here and on the map."), liveBrief(g));
  const pick = async (x) => {
    state.footprint.route = x;
    if (x.incidentId !== state.incidentId) await openIncident(x.incidentId);
    paint();
    renderRight();
    if (x.via) stage.select("you");
  };
  return div(
    "brief",
    div("brief-head", span("eyebrow", "My footprint"), el("h1", "", r.self.name), el("p", "muted", r.note)),
    div("stats three", stat("Direct routes", String(r.direct), "named suppliers or customers"), stat("Indirect routes", String(r.indirect), "shared providers, power grid, regions, industries"), stat("Your providers", String(r.self.providers?.length || 0), (r.self.providers || []).slice(0, 3).join(", ") || "add a domain")),
    section(
      "Routes",
      ...(r.routes.length
        ? r.routes.slice(0, 30).map((x) => {
            if (x.route === "grid") return gridRoute(x);
            const b = btn("route action", `Show route via ${x.viaName || x.route}`, () => pick(x), div("row", chip(x.route), badge(x.status), span("muted mono", x.origin)), el("p", "", x.statement));
            if (state.footprint.route === x) b.setAttribute("aria-current", "true");
            return b;
          })
        : [el("p", "muted", "No route found. Add suppliers, customers or a domain.")]),
    ),
    gridSection(r.grid),
  );
}
// A grid event belongs to a region, not to an incident on the map, so its card opens AEMO's notices instead of a cascade.
function gridRoute(x) {
  const utc = (s) => `${date(s, true)}, ${s.slice(11, 16)} UTC`;
  return div(
    "route",
    div("row", chip("power grid"), x.supplyLost === true ? badge("confirmed", "Loss of supply reported by AEMO") : badge(x.supplyLost === false ? "unaffected" : "unknown", x.supplyLost === false ? "No loss of supply reported" : "Not settled"), span("muted mono", x.region)),
    el("p", "", x.statement),
    ...x.events.slice(0, 5).map((e) =>
      div(
        "grid-event",
        el("small", "mono muted", e.at ? utc(e.at) : "Time not stated"),
        e.evidence[0]?.quote ? el("q", "", e.evidence[0].quote) : null,
        el("small", "muted", e.supplyLost !== true ? "" : e.outageHours != null ? `Supply back after ${e.outageHours} h, by AEMO's notice.` : "AEMO has not stated when supply came back."),
        div("row", ...e.evidence.filter((v) => v.url).map((v) => link(v.url, icon("external", 13), `AEMO notice ${v.noticeId || ""}${v.publishedAt ? `, ${date(v.publishedAt, true)}` : ""}`))),
      ),
    ),
  );
}
function gridSection(grid) {
  if (!grid) return null;
  const quiet = grid.regions.filter((x) => !x.events.length);
  return section(
    "Power grid",
    grid.window ? el("p", "muted", grid.window.date ? `AEMO notices for ${date(grid.window.date, true)} (AEST).` : "AEMO notices for the last 24 hours.") : null,
    ...quiet.map((x) => div("row", badge(x.supplyLost === false ? "unaffected" : "unknown", x.supplyLost === false ? "No loss of supply reported" : "Unknown"), el("small", "", x.supplyLost === false ? x.name : `${x.name}. ${x.reason}`))),
    ...grid.notCovered.map((s) => div("row", badge("unknown", "Not covered"), el("small", "", `${s === "WA" ? "Western Australia" : "Northern Territory"} is outside the National Electricity Market.`))),
    grid.note ? el("small", "muted", grid.note) : null,
    grid.attribution ? el("small", "muted", grid.attribution) : null,
  );
}

// ---------- calibration & developers ----------
function calibrationDoc() {
  const { metrics = {}, ledger = [] } = seed.calibration || {};
  return div(
    "doc",
    div("brief-head", span("eyebrow", "Evaluation"), el("h1", "", "Forecast scores"), el("p", "muted", "Each forecast keeps its issue date, inputs and outcome. Unresolved forecasts stay open and are not scored.")),
    div("stats", stat("Mean Brier score", metrics.brierScore != null ? metrics.brierScore.toFixed(4) : "–", "lower is better; 0.25 = coin flip"), stat("Skill vs 50%", metrics.brierSkillScore != null ? metrics.brierSkillScore.toFixed(3) : "–"), stat("Resolved", String(metrics.resolvedCount ?? 0)), stat("Unresolved", String(metrics.unresolvedCount ?? 0))),
    section("What is forecast", el("p", "", "Whether each state reports grocery gaps in the next Woolworths state bulletin. The estimate is the share of earlier bulletins reporting gaps there, through the issue day. A later bulletin settles it."), el("small", "muted", "This is a retrospective frequency model for one incident, not a miner's track record. Detonate lags are reference observations and are not scored.")),
    section(
      "Ledger",
      div(
        "table ledger-table",
        div("trow th", span("", "Issued"), span("", "Region"), span("", "Estimate"), span("", "Outcome"), span("", "Error²")),
        ...ledger.map((r) => div("trow", el("time", "mono", date(r.issuedAt)), span("", r.region), span("mono", `${Math.round(r.probability * 100)}%`), span(r.outcome == null ? "muted" : "", r.outcome == null ? "Open" : r.outcome ? "Gap" : "No gap"), span("mono", r.outcome == null ? "–" : ((r.probability - r.outcome) ** 2).toFixed(3)))),
      ),
    ),
  );
}
function developersDoc() {
  const base = location.origin;
  const examples = [
    ["List incidents and versions", `curl -s ${base}/api/cascade`],
    ["A cascade as of a date", `curl -s "${base}/api/cascade?id=au-woolworths-dc&as_of=2026-12-15"`],
    ["Trace the chain to a node", `curl -s "${base}/api/cascade?id=au-woolworths-dc&trace=org:inghams"`],
    ["Run the investigation, streamed", `curl -N "${base}/api/cascade?id=au-woolworths-dc&live=1"`],
    ["Detonate", `curl -s ${base}/api/detonate -H 'content-type: application/json' -d '{"target":"Telstra","durationHours":168,"scenario":"worst"}'`],
    ["My footprint", `curl -s ${base}/api/footprint -H 'content-type: application/json' -d '{"domain":"example.com.au","suppliers":["Inghams"],"states":["QLD"]}'`],
    ["MCP tools", `curl -s ${base}/api/mcp -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'`],
  ];
  const out = div("console-out");
  const caps = state.index?.capabilities || [];
  return div(
    "doc",
    div("brief-head", span("eyebrow", "Humans and agents get the same intelligence"), el("h1", "", "Developers"), el("p", "muted", "REST, server-sent events, MCP and signed webhooks. Everything the map shows comes from these endpoints.")),
    section("Try it", ...examples.map(([t, c]) => div("example", el("strong", "", t), el("pre", "", c)))),
    section(
      "Run an MCP call here",
      btn("btn outline", "cascade_get_cascade", async () => {
        out.replaceChildren(span("spinner"));
        try {
          const r = await request("/api/mcp", { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "cascade_get_cascade", arguments: { incidentId: state.incidentId || "au-woolworths-dc" } } }, 20000);
          out.replaceChildren(json(JSON.parse(r.result.content[0].text).stats));
        } catch {
          out.replaceChildren(el("p", "notice", "No response."));
        }
      }, icon("command", 15), "Call cascade_get_cascade"),
      out,
      el("small", "muted", 'MCP client config: {"mcpServers":{"telegraph-cascade":{"url":"' + base + '/api/mcp"}}}'),
    ),
    section("Webhooks", el("p", "", "Each scheduled cycle sends a cascade.changed event listing what changed per incident (new organisations, status changes, new findings) to CASCADE_WEBHOOK_URL."), el("pre", "", "X-Cascade-Signature-256: sha256=HMAC_SHA256(CASCADE_WEBHOOK_SECRET, raw body)")),
    caps.length ? section("Telegraph miners in this product", ...caps.map((m) => div("cap", div("row", el("strong", "", m.name), chip(m.id ? `#${m.id}` : "not registered yet", "mono")), el("small", "", m.role), el("small", "muted", `${m.intent ? `${m.intent} · ` : ""}built by ${m.builder}`), m.docs ? link(m.docs, icon("external", 13), "Source") : null))) : null,
    gapsSection(),
  );
}

// ---------- command palette ----------
function palette() {
  const d = $("#palette");
  const input = el("input");
  input.type = "search";
  input.placeholder = "Search organisations, incidents and actions";
  input.setAttribute("aria-label", "Search");
  const list = div("pal-list");
  const g = current();
  const items = () => {
    const q = input.value.toLowerCase().trim();
    const acts = [
      ...Object.entries(ROUTES).map(([k, r]) => ({ label: `Go to ${r.title}`, hint: "View", run: () => go(k) })),
      { label: stage.layout === "geo" ? "Arrange by order (rings)" : "Arrange by location (map)", hint: "Layout", run: () => (stage.setLayout(stage.layout === "geo" ? "rings" : "geo"), mapUi()) },
      { label: "Investigate now through Telegraph", hint: "Action", run: () => (state.route === "live" ? runLive() : go("live")) },
    ];
    const nodes = (g?.nodes || []).map((n) => ({ label: n.name, hint: `${KINDS[n.kind] || n.kind} · ${n.depth === 0 ? "origin" : n.depth != null ? "order " + n.depth : "provider"} · ${n.status}`, run: () => select(n.id) }));
    const incs = (state.index?.incidents || []).map((i) => ({ label: i.organisation, hint: `Incident · ${i.title}`, run: () => go("live", { id: i.id }) }));
    return [...nodes, ...incs, ...acts].filter((x) => !q || `${x.label} ${x.hint}`.toLowerCase().includes(q)).slice(0, 12);
  };
  let active = 0;
  const draw = () => {
    const xs = items();
    active = Math.min(active, Math.max(0, xs.length - 1));
    list.replaceChildren(
      ...xs.map((x, i) => {
        const b = btn("pal-item", x.label, () => {
          d.close();
          x.run();
        }, span("", x.label), el("small", "muted", x.hint));
        if (i === active) b.setAttribute("aria-selected", "true");
        return b;
      }),
    );
  };
  input.oninput = () => {
    active = 0;
    draw();
  };
  input.onkeydown = (e) => {
    const xs = items();
    if (e.key === "ArrowDown") active = Math.min(xs.length - 1, active + 1);
    else if (e.key === "ArrowUp") active = Math.max(0, active - 1);
    else if (e.key === "Enter" && xs[active]) {
      d.close();
      return xs[active].run();
    } else return;
    e.preventDefault();
    draw();
  };
  $("#palette-body").replaceChildren(el("label", "pal-input", icon("search", 16), input, el("kbd", "", "Esc")), list);
  draw();
  d.showModal();
  input.focus();
}
document.addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    palette();
  } else if (e.key === "/" && !e.target.closest("input,textarea,select") && !$("#palette").open) {
    e.preventDefault();
    palette();
  } else if (e.key === "Escape" && state.selected && !$("#palette").open && !$("#modal").open) select(null);
});
for (const d of [$("#palette"), $("#modal")]) d.addEventListener("click", (e) => e.target === d && d.close());

// ---------- boot ----------
async function openIncident(id) {
  state.incidentId = id;
  state.cascade = null;
  renderRight();
  try {
    state.cascade = await loadCascade(id);
  } catch {
    right.replaceChildren(el("p", "notice", "This cascade could not be loaded. Check the connection and reload."));
  }
}
async function boot({ keepCascade = false } = {}) {
  stopPlay();
  state.route = routeFromPath();
  const params = new URLSearchParams(location.search);
  await loadIndex();
  const ids = state.index.incidents.map((i) => i.id);
  const id = ids.includes(params.get("id")) ? params.get("id") : state.incidentId || ids[0];
  if (params.has("id") && !ids.includes(params.get("id"))) toast("Incident not found. Showing the first one.");
  if (state.route !== "replay") state.asOf = null;
  topbar();
  if (!keepCascade || id !== state.incidentId || !state.cascade) await openIncident(id);
  state.selected = params.get("node") || null;
  if (state.route === "replay" && !state.asOf && state.cascade) {
    const t = timelineDates(state.cascade);
    state.asOf = t?.ticks.find((d) => d > t.start) || t?.start || null;
  }
  $("#sheet").dataset.tab = ["detonate", "footprint"].includes(state.route) ? "left" : "right";
  renderLeft();
  renderTimeline();
  paint({ fit: true });
  renderRight();
  document.title = `${ROUTES[state.route].title} · ${state.route === "detonate" ? "Simulation" : incidentMeta(id)?.organisation || "Cascade"} | Telegraph Cascade`;
}

topbar();
mapUi();
boot().catch((e) => {
  console.error(e);
  right.replaceChildren(el("h1", "", "Cascade unavailable"), el("p", "notice", "The desk could not start."), btn("btn outline", "Reload", () => location.reload()));
});
request("/api/live-feed", null, 12000)
  .then(netStatus)
  .catch(() => netStatus(null));
