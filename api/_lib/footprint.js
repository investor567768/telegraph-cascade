// SPDX-License-Identifier: Apache-2.0
// My Footprint: how consequences could reach an organisation that has no relationship with the original incident.
// Four routes, each with its evidence: a named supplier or customer appears in a cascade; the organisation's domain
// shares a provider with organisations in a cascade (public DNS, through Telegraph); it operates in a region or
// industry that a cascade's evidence names; or AEMO reported a grid event in a region where it operates. A route is exposure to investigate, never a finding of compromise.
import { ask } from "./telegraph.js";
import { MINERS, readInfrastructure, readGridEvents, keyOf } from "./capabilities.js";
import { listed } from "./entities.js";
import { loadCascades } from "./detonate.js";
import { pathTo } from "../../public/core.js";

const plain = (s) =>
  String(s || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const DOMAIN = /^(?=.{4,120}$)([a-z0-9-]+\.)+[a-z]{2,}$/i;

// The National Electricity Market by state. The ACT is supplied within the New South Wales region. Western Australia
// and the Northern Territory run separate grids that AEMO's market notices do not cover.
export const GRID_REGIONS = { NSW: "NSW1", ACT: "NSW1", VIC: "VIC1", QLD: "QLD1", SA: "SA1", TAS: "TAS1" };
const GRID_NAMES = { NSW1: "New South Wales and the ACT", VIC1: "Victoria", QLD1: "Queensland", SA1: "South Australia", TAS1: "Tasmania" };
const HOUR = 3_600_000;

// One market day (midnight to midnight AEST, the grid's own clock) when a date is given, otherwise the last 24 hours.
export function gridWindow(date, now = Date.now()) {
  const chosen = /^\d{4}-\d{2}-\d{2}$/.test(date || "") ? Date.parse(`${date}T00:00:00+10:00`) : NaN;
  const valid = Number.isFinite(chosen) && chosen < now;
  const start = valid ? chosen : Math.floor(now / HOUR) * HOUR - 24 * HOUR;
  return { start: new Date(start).toISOString().replace(".000Z", "Z"), hours: 24, date: valid ? date : null };
}

async function gridExposure({ states, gridDate, env }) {
  const wanted = [...new Set(states.map((s) => String(s).toUpperCase()))];
  const regions = [...new Set(wanted.map((s) => GRID_REGIONS[s]).filter(Boolean))];
  const notCovered = wanted.filter((s) => s === "WA" || s === "NT");
  if (!regions.length) return { grid: notCovered.length ? { window: null, regions: [], notCovered } : null, routes: [], call: null };
  const window = gridWindow(gridDate);
  const r = await ask(
    MINERS.grid,
    { node_or_zone: regions.join(","), interval_start: window.start, window_hours: window.hours },
    { question: `Did AEMO report loss of supply in ${regions.join(", ")} in the 24 hours from ${window.start}?`, env, timeout: 38_000 },
  );
  const read = new Map((r.ok ? readGridEvents(r.data) : []).map((x) => [x.region, x]));
  const out = regions.map((region) => {
    const x = read.get(region);
    return {
      region,
      name: GRID_NAMES[region],
      states: wanted.filter((s) => GRID_REGIONS[s] === region),
      supplyLost: x ? x.supplyLost : null,
      events: x?.events || [],
      noticesChecked: x?.noticesChecked ?? null,
      reason:
        x && x.supplyLost !== null
          ? x.reason
          : x?.noticesUnread
            ? `${x.noticesUnread} of AEMO's notices for this window could not be read just now, so this is unknown, not a sign that supply held.`
            : x?.events.length
              ? "AEMO reported a grid event but its notices do not say whether supply was lost."
              : "AEMO's notices could not be read just now, so this is unknown, not a sign that supply held.",
    };
  });
  const routes = out
    .filter((x) => x.events.length)
    .map((x) => {
      const lost = x.events.filter((e) => e.supplyLost === true);
      const size = lost.map((e) => (e.loadMw ? `${e.loadMw} MW${e.loadPctOfRegion ? ` (${e.loadPctOfRegion}% of the region's demand)` : ""}` : "an unstated amount")).join(" and ");
      return {
        route: "grid",
        status: "stated",
        depth: 1,
        region: x.region,
        viaName: `${x.name} power grid`,
        supplyLost: x.supplyLost,
        events: x.events,
        statement: lost.length
          ? `AEMO reported loss of supply in ${x.name} (${x.region}): ${size}. This is a region-wide figure. It matters to you only if one of your sites there was affected.`
          : `AEMO reported ${x.events.length} grid event${x.events.length > 1 ? "s" : ""} in ${x.name} (${x.region})${x.supplyLost === false ? " and no loss of supply" : "; whether supply was lost is not settled by its notices"}.`,
        callId: r.provenance.id,
      };
    });
  return {
    grid: {
      window: { start: window.start, hours: window.hours, date: window.date },
      regions: out,
      notCovered,
      note: "Region-wide AEMO notices. AEMO does not say which sites lost power, so read an event as \"if this site was affected\", never as \"this site lost power\". Local faults in one suburb are not included.",
      attribution: "Source: Australian Energy Market Operator (AEMO), market notices.",
    },
    routes,
    call: r.provenance,
  };
}

// An organisation can sit in a cascade's evidence with no supply link joining it to the origin: it has no depth then, and
// the only path, if there is one, runs through a provider that both sides use.
function position(g, hit, chain) {
  if (hit.depth === 0) return `is the origin of the ${g.seed.name} cascade`;
  if (hit.depth != null) return `is ${hit.depth} step${hit.depth === 1 ? "" : "s"} from the origin of the ${g.seed.name} cascade`;
  const shared = g.nodes.filter((n) => n.kind === "provider" && chain.some((l) => l.from === n.id || l.to === n.id)).map((n) => n.name);
  return `appears in the ${g.seed.name} cascade with no supply link to the origin${shared.length ? `; the only path between them is a shared provider (${shared.join(", ")})` : ""}`;
}

export async function footprint({ orgName = "", domain = "", suppliers = [], customers = [], states = [], industries = [], gridDate = "", env = process.env } = {}) {
  const cascades = loadCascades();
  const names = [...suppliers, ...customers].filter((x) => typeof x === "string").map((x) => x.trim().slice(0, 80)).filter(Boolean).slice(0, 20);
  const routes = [];
  const calls = [];
  const self = { id: "you", name: String(orgName || "Your organisation").slice(0, 80), domain: DOMAIN.test(domain) ? domain.toLowerCase() : null };

  // Asked alongside the other routes, because reading a day of notices can take most of the time allowed.
  const power = gridExposure({ states, gridDate, env });

  for (const g of cascades) {
    // 1. Named counterparties that appear in the cascade.
    for (const name of names) {
      const asx = listed(name);
      const hit = g.nodes.find((n) => n.kind !== "provider" && (plain(n.name) === plain(name) || (asx && n.ticker === asx.code) || n.id === keyOf(name)));
      if (!hit) continue;
      const chain = pathTo(g, hit.id);
      routes.push({
        incidentId: g.incidentId,
        origin: g.seed.name,
        via: hit.id,
        viaName: hit.name,
        route: suppliers.includes(name) ? "supplier" : "customer",
        status: hit.status,
        depth: hit.depth == null ? null : hit.depth + 1,
        chain: (chain || []).map((l) => ({ from: l.from, to: l.to, relation: l.relation, status: l.status })),
        statement: `${hit.name}, which you named as a ${suppliers.includes(name) ? "supplier" : "customer"}, ${position(g, hit, chain || [])} (${hit.status}).`,
      });
    }
  }
  // 2. Shared providers in public DNS: your domain next to the cascades' organisations.
  if (self.domain) {
    const peers = [];
    for (const g of cascades)
      for (const n of g.nodes)
        if (n.kind === "organisation" && n.domain && n.depth != null && n.depth <= 1 && !peers.some((p) => p.domain === n.domain))
          peers.push({ domain: n.domain, node: n, incidentId: g.incidentId, origin: g.seed.name });
    const picked = peers.slice(0, 10);
    const batches = [picked.slice(0, 5), picked.slice(5, 10)].filter((b) => b.length);
    const results = await Promise.all(
      batches.map((b) =>
        ask(MINERS.dependencies, { domains: [self.domain, ...b.map((x) => x.domain)].join(",") }, { question: `Which providers does ${self.domain} share with ${b.map((x) => x.domain).join(", ")}?`, env }),
      ),
    );
    for (const r of results) {
      calls.push(r.provenance);
      if (!r.ok) continue;
      const inf = readInfrastructure(r.data);
      const mine = new Set(inf.usage.filter((u) => u.domain === self.domain && u.strength === "in use now").map((u) => u.provider));
      self.providers = [...new Set([...(self.providers || []), ...mine])];
      for (const u of inf.usage.filter((x) => x.domain !== self.domain && x.strength === "in use now" && mine.has(x.provider))) {
        const peer = picked.find((p) => p.domain === u.domain);
        if (!peer) continue;
        routes.push({
          incidentId: peer.incidentId,
          origin: peer.origin,
          via: peer.node.id,
          viaName: peer.node.name,
          route: "shared provider",
          provider: u.provider,
          status: "observed",
          depth: (peer.node.depth ?? 0) + 2,
          statement: `You and ${peer.node.name} (${peer.node.depth === 0 ? "origin" : "step " + peer.node.depth}) both use ${u.provider} for ${u.services.join(", ")}. A shared provider is exposure, not evidence of a common attack.`,
          callId: r.provenance.id,
        });
      }
    }
  }
  // 3. Regions and industries named by a cascade's evidence.
  const wantedStates = new Set(states.map((s) => String(s).toUpperCase()));
  const wantedInd = new Set(industries.map((s) => plain(s)));
  for (const g of cascades) {
    const regions = new Set(g.findings.filter((f) => f.kind === "geography").flatMap((f) => f.regions || []));
    const overlap = [...wantedStates].filter((s) => regions.has(s) || (s === "QLD" && regions.has("SEQ")));
    if (overlap.length)
      routes.push({ incidentId: g.incidentId, origin: g.seed.name, route: "region", status: "confirmed", depth: 1, regions: overlap, statement: `${g.seed.name} named ${overlap.join(", ")} among affected areas in its own notices.` });
    const inds = [...new Set(g.nodes.filter((n) => n.industry && n.depth != null).map((n) => n.industry))].filter((i) => wantedInd.has(plain(i)));
    if (inds.length)
      routes.push({ incidentId: g.incidentId, origin: g.seed.name, route: "industry", status: "documented", depth: 2, industries: inds, statement: `Organisations in ${inds.join(", ")} appear in the ${g.seed.name} cascade.` });
  }
  // 4. Grid events AEMO reported in the regions where you operate.
  const { grid, routes: gridRoutes, call } = await power;
  routes.push(...gridRoutes);
  if (call) calls.push(call);
  const rank = { supplier: 0, customer: 0, "shared provider": 1, grid: 2, region: 2, industry: 3 };
  routes.sort((a, b) => rank[a.route] - rank[b.route] || (a.depth ?? 99) - (b.depth ?? 99));
  return {
    self,
    routes,
    grid,
    direct: routes.filter((r) => ["supplier", "customer"].includes(r.route)).length,
    indirect: routes.filter((r) => !["supplier", "customer"].includes(r.route)).length,
    calls,
    note: "Routes show possible exposure with the evidence for each step. They do not show that you are affected.",
  };
}
