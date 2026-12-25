// SPDX-License-Identifier: Apache-2.0
// Specialist intelligence used by Cascade. Each capability is a Telegraph miner built by another builder (or by us),
// asked through api/_lib/telegraph.js. Normalisers turn each miner's documented output into Cascade facts:
// nodes, links and evidence. Nothing here invents a relationship, an amount or a date: every fact carries the
// miner's quote, URL and publication date, and anything a miner reports as unknown stays unknown.

export const MINERS = {
  dependencies: {
    id: "7039",
    slug: "osuwon-footing",
    name: "Osuwon Footing",
    builder: "ace-coderr",
    docs: "https://github.com/ace-coderr/osuwon",
    intent: "DNS_RECORD_LOOKUP_GENERAL",
    endpoint: "/footing",
    method: "GET",
    direct: "https://osuwon-footing.ace-won.workers.dev/footing",
    role: "Documented supplier and customer links, shared infrastructure in public DNS, labelled outage simulation and replay records",
    ttl: 3600,
  },
  spending: {
    id: "7083",
    slug: "spillway",
    name: "Spillway Research Synthesis",
    builder: "Spillway",
    docs: null,
    intent: "RESEARCH_SYNTHESIS_GENERAL",
    endpoint: "/research",
    method: "GET",
    direct: "https://telegraph-hub.belgiumcentral.cloudapp.azure.com/spillway/research",
    role: "Where customer spending moved after an incident, from checked records",
    ttl: 3600,
  },
  disclosures: {
    id: "7054",
    slug: "asx-announcements",
    name: "ASX Company Announcements",
    builder: "AdversarialEval (Ritapossible)",
    docs: "https://github.com/Ritapossible/AdversarialEval",
    intent: "REGULATORY_FILING_MONITOR_GENERAL",
    endpoint: "/announcements",
    method: "POST",
    direct: "https://adversarialeval.vercel.app/p/asx-announcements/announcements",
    role: "ASX continuous disclosure for an issuer and period",
    ttl: 1800,
  },
  extraction: {
    id: "5230",
    slug: "zk-docgraph",
    name: "ZK DocGraph",
    builder: "zkasuran",
    docs: "https://github.com/zkasuran/telegraph-catalog-miners",
    intent: "CONTENT_EXTRACTION_GENERAL",
    endpoint: "/extract",
    method: "POST",
    direct: "https://telegraph-s2-docgraph.margyn.workers.dev/extract",
    role: "Text of a public document (PDF text layer or HTML) with retrieval time",
    ttl: 86400,
  },
  price: {
    id: "7052",
    slug: "truvian-asx-price",
    name: "Truvian ASX Share Price",
    builder: "Truvian (mrnetwork0001)",
    docs: "https://github.com/mrnetwork0001/Truvian",
    intent: "STOCK_PRICE_ASX_EQUITY",
    endpoint: "/price",
    method: "GET",
    direct: "https://truth.truvian.xyz/intel/asx/price",
    role: "Median ASX price from four market data services",
    ttl: 600,
  },
  headlines: {
    id: "7065",
    slug: "truvian-news-headlines",
    name: "Truvian News Headlines",
    builder: "Truvian (mrnetwork0001)",
    docs: "https://github.com/mrnetwork0001/Truvian",
    intent: "NEWS_HEADLINES_GENERAL",
    endpoint: "/list",
    method: "GET",
    direct: "https://truth.truvian.xyz/intel/headlines/list",
    role: "Current headlines for an Australian topic with publisher and time",
    ttl: 900,
  },
  news: {
    id: "6762",
    slug: "countersign-intel",
    name: "Countersign Incident News Search",
    builder: "Countersign (ANThonyRix)",
    docs: "https://github.com/ANThonyRix/countersign-miners",
    intent: "NEWS_HEADLINES_GENERAL",
    endpoint: "/search",
    method: "GET",
    direct: "https://countersign.ink/api/miners/countersign-intel/search",
    role: "Dated article search with an as_of cutoff for replay",
    ttl: 900,
  },
  obligations: {
    id: "7040",
    slug: "sensei-disruption-cost",
    name: "Sensei Disruption Cost Calculator",
    builder: "defisensei-maxxing",
    docs: "https://github.com/defisensei-maxxing/telegraph-contract-triggers",
    intent: "CONTRACT_OBLIGATION_AUDIT_GENERAL",
    endpoint: "/disruption-cost",
    method: "POST",
    direct: "https://34-153-169-35.sslip.io/disruption-cost",
    role: "Regulator reports and contract consequences by disruption length",
    ttl: 86400,
  },
  // Not registered on Telegraph yet, so it has no miner id and is asked at its public endpoint, labelled as such.
  // When it is registered, set id, slug and intent here and remove `registered`; nothing else changes.
  grid: {
    id: null,
    registered: false,
    slug: "aemo-grid-events",
    name: "Australian Grid Supply Events",
    builder: "Chrysolite (investor567768)",
    docs: "https://github.com/investor567768/telegraph-provider/blob/main/docs/cascade-grid.md",
    intent: null,
    endpoint: "/aemo-events",
    method: "GET",
    direct: "https://telegraph-provider.vercel.app/api/aemo-events",
    role: "Loss of supply that AEMO reported in a grid region and day, with its notices",
    ttl: 300,
  },
};

// Capabilities we need and could not find on the network yet. Shown in the product and in the builder request.
export const GAPS = [
  {
    capability: "ASX price history around a disclosure (event study)",
    intent: "STOCK_PRICE_ASX_EQUITY with an as_of date, or a new MARKET_EVENT_STUDY intent",
    why: "Investor reaction needs closes before and after the first notice, adjusted for the market.",
    interim: "Cascade computes it from public daily closes and labels it as not routed through Telegraph.",
  },
  {
    capability: "Port, freight and cold-chain dependencies for Australian terminals",
    intent: "LIVE_PORT_CONGESTION_GENERAL or SHIPMENT_DELAY_RISK_GENERAL with Australian coverage",
    why: "Port of Melbourne detonation has no evidence-backed dependants today.",
    interim: "Detonate says the dependants are unknown instead of drawing them.",
  },
  {
    capability: "Product co-purchase and category substitution (basket) data",
    intent: "RESEARCH_QUERY_GENERAL speciality or a new RETAIL_BASKET_SHIFT intent",
    why: "The strawberry question: which products and shops lose or gain when a category is short.",
    interim: "Shown as an open question on the cascade.",
  },
  {
    capability: "Supplier and customer links beyond the 40 held by Osuwon",
    intent: "B2B_IDENTITY_ENRICHMENT_GENERAL with disclosed counterparties (annual reports, AusTender)",
    why: "Depth stops where no documented link exists. More links means a longer, verified chain.",
    interim: "Frontier nodes say no further links are documented.",
  },
];

const norm = (s) =>
  String(s || "")
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, " ")
    .trim();
export const keyOf = (name) =>
  "org:" +
  norm(name)
    .toLowerCase()
    .replace(/\b(limited|ltd|group limited|pty)\b\.?/g, "")
    .replace(/[^a-z0-9& ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const day = (s) => (typeof s === "string" && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null);
const host = (u) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
};
const evidence = (o) => ({
  quote: o.quote ? norm(o.quote).slice(0, 600) : null,
  url: /^https:\/\//.test(o.url || "") ? o.url : null,
  publisher: o.publisher || host(o.url),
  publishedAt: day(o.publishedAt),
  sourceType: o.sourceType || null,
  checkedAt: day(o.checkedAt),
});

// Osuwon organisation query: each path step is a documented supplier-to-customer link with its own quote and date.
export function readDependencies(data, origin) {
  const r = data?.result || {};
  const nodes = [],
    links = [],
    frontier = [];
  const seen = new Set();
  for (const [group, list] of [
    ["relies_on_it", r.relies_on_it],
    ["sells_to_it", r.sells_to_it],
  ]) {
    for (const item of list || []) {
      for (const step of item.path || []) {
        for (const name of [step.supplier, step.customer]) {
          const id = keyOf(name);
          if (!seen.has(id)) {
            seen.add(id);
            nodes.push({ id, name: norm(name), kind: "organisation", lei: name === item.organisation ? item.lei : undefined });
          }
        }
        links.push({
          from: keyOf(step.supplier),
          to: keyOf(step.customer),
          kind: "relationship",
          relation: `supplies ${norm(step.supplies)}`,
          service: norm(step.service) || null,
          status: "documented",
          linkStatus: step.status || null,
          evidence: [
            evidence({
              quote: step.quote,
              url: step.source_url,
              publishedAt: step.document_date,
              sourceType: step.source_type,
              checkedAt: step.checked,
            }),
          ],
          effect: item.effect || "unknown",
          openQuestion: item.question || null,
          direction: group === "relies_on_it" ? "downstream" : "upstream",
        });
      }
      frontier.push({ name: norm(item.organisation), order: item.order, direction: group, lei: item.lei || null });
    }
  }
  return {
    nodes,
    links,
    frontier,
    known: !/is not in the dataset/i.test(r.reason || ""),
    reason: norm(r.reason),
    limits: data?.limits || [],
    origin,
  };
}

// Osuwon rewind: what linked organisations later reported, quoted with the report's own date and link.
export function readAftermath(data) {
  const w = data?.result?.rewind;
  if (!w?.available) return { consequences: [], shops: [], meta: null };
  const consequences = [];
  for (const [group, list] of [
    ["relies_on_it", w.relies_on_it],
    ["sells_to_it", w.sells_to_it],
  ])
    for (const item of list || []) {
      const later = item.reported_later;
      consequences.push({
        organisation: norm(item.organisation),
        direction: group,
        supplies: norm(item.supplies),
        reported: later && typeof later === "object" ? norm(later.reported) : null,
        measure: later?.measure || null,
        evidence:
          later && typeof later === "object"
            ? (later.quotes || []).map((q) =>
                evidence({ quote: q, url: later.url, publisher: later.by, publishedAt: later.date, sourceType: "company statement" }),
              )
            : [],
        link: evidence({ quote: item.quote, url: item.source_url, publishedAt: item.document_date, sourceType: "document" }),
      });
    }
  const shops = (w.confirmed_shops || []).map((s) => ({
    shop: s.shop,
    group: s.group,
    seenBefore: s.evidence
      ? { url: s.evidence.url, captured: s.evidence.captured, host: s.evidence.host, crawl: s.evidence.crawl }
      : null,
    confirmed: s.confirmed_later
      ? evidence({ url: s.confirmed_later.url, publisher: s.confirmed_later.by, publishedAt: s.confirmed_later.date, sourceType: "notice" })
      : null,
  }));
  return {
    consequences,
    shops,
    meta: {
      label: w.label || null,
      scored: !!w.scored,
      notScored: w.not_scored || null,
      asOf: w.as_of || null,
      cutoffBasis: w.cutoff_basis || null,
      seen: w.seen || null,
      reason: norm(data?.result?.reason),
    },
  };
}

// Osuwon footing: providers visible in public DNS for up to six domains. Shared providers are exposure, not cause.
export function readInfrastructure(data) {
  const r = data?.result || {};
  const usage = [];
  for (const o of r.organisations || []) {
    const by = new Map();
    for (const rec of o.records || []) {
      if (!rec.provider) continue;
      const k = rec.provider;
      const v = by.get(k) || { provider: k, services: new Set(), strength: rec.strength, regions: new Set(), records: [] };
      if (rec.service) v.services.add(rec.service);
      if (rec.region) v.regions.add(rec.region);
      if (rec.strength === "in use now") v.strength = "in use now";
      if (v.records.length < 3) v.records.push(`${rec.record_type} ${rec.hostname} → ${rec.record}`);
      by.set(k, v);
    }
    for (const v of by.values())
      usage.push({
        domain: o.domain,
        readAt: o.read_at || null,
        provider: v.provider,
        services: [...v.services],
        regions: [...v.regions],
        strength: v.strength,
        records: v.records,
      });
  }
  return { usage, shared: r.shared || [], reason: norm(r.reason), limits: data?.limits || [] };
}

// Osuwon outage: a labelled simulation of a provider outage for a given length.
export function readOutage(data) {
  const o = data?.result?.outage;
  if (!o) return null;
  return {
    provider: o.provider,
    duration: o.duration,
    recognised: o.recognised,
    summary: norm(o.summary),
    assumptions: o.assumptions || [],
    wouldChange: o.what_would_change_it || [],
    openQuestions: o.open_questions || [],
    organisations: (o.organisations || []).map((x) => ({
      domain: x.domain,
      affected: x.affected,
      services: (x.services || []).map((s) => ({
        service: s.service,
        hostname: s.hostname,
        relies: s.relies,
        exposure: s.exposure,
        effect: norm(s.effect),
      })),
    })),
  };
}

// Spillway: confirmed, estimated and unknown spending shifts. A loss at one company is never counted as a gain at another.
export function readSpending(data) {
  if (!data || typeof data !== "object") return null;
  const rows = (list, basis) =>
    (list || []).map((x) => ({
      id: x.id,
      company: norm(x.company),
      phase: x.phase,
      basis,
      linked: !!x.linked_to_incident,
      measure: x.measure || null,
      estimatedBy: x.estimated_by || null,
      topic: x.topic || null,
      evidence: evidence({ quote: x.quote, url: x.url, publisher: x.publisher, publishedAt: x.published, sourceType: x.source_type }),
      amount: amountOf(x.quote),
    }));
  return {
    status: data.status,
    incident: data.incident || null,
    asOf: data.as_of || null,
    confirmed: rows(data.confirmed, "confirmed"),
    estimated: rows(data.estimated, "estimated"),
    statements: rows(data.statements, "statement"),
    unknown: data.unknown || [],
    competitors: (data.competitors || []).map((c) => ({
      name: norm(c.name),
      ticker: c.ticker || null,
      gain: c.gain_from_incident,
      figure: c.figure,
      evidence: c.evidence || [],
    })),
    brief: norm(data.brief).slice(0, 300),
  };
}

// Reads "$180 million", "$10 million and $20 million" or "A$360m" from a quote. Returns AUD millions or null.
export function amountOf(text) {
  const t = String(text || "");
  const range = t.match(/\$\s?(\d[\d,.]*)\s*(million|billion|m|bn)?\s*(?:and|to|-|–)\s*\$\s?(\d[\d,.]*)\s*(million|billion|m|bn)/i);
  const scale = (u) => (/^b/i.test(u || "") ? 1000 : 1);
  if (range) {
    const lo = Number(range[1].replace(/,/g, "")) * scale(range[2] || range[4]);
    const hi = Number(range[3].replace(/,/g, "")) * scale(range[4]);
    return Number.isFinite(lo) && Number.isFinite(hi) ? { low: lo, high: hi, currency: "AUD", unit: "million" } : null;
  }
  const one = t.match(/\$\s?(\d[\d,.]*)\s*(million|billion|m\b|bn\b)/i);
  if (!one) return null;
  const v = Number(one[1].replace(/,/g, "")) * scale(one[2]);
  return Number.isFinite(v) ? { low: v, high: v, currency: "AUD", unit: "million" } : null;
}

// ASX announcements: dated headlines and links for an issuer in a period.
export function readDisclosures(data) {
  if (!data || data.filing_count == null) return { listed: false, filings: [], code: null };
  const filings = (data.filings || []).map((f, i) => {
    const m = String(f).match(/^(\d{4}-\d{2}-\d{2})\s+(.*?)(\s*\(price-sensitive\))?$/);
    return {
      date: m?.[1] || null,
      headline: norm(m?.[2] || f),
      priceSensitive: !!m?.[3],
      url: data.urls?.[i] || null,
    };
  });
  return { listed: true, code: data.asx_code || null, company: data.company || null, filings, verified: !!data.verified };
}

// Sentences in a document that mention the origin, a cyber incident or a financial effect. Figures first.
const LIGATURES = { "ﬁ": "fi", "ﬂ": "fl", "ﬀ": "ff", "ﬃ": "ffi", "ﬄ": "ffl" };
const BOILERPLATE = /ASX Market Announcements Off|Please see attached|Authorised by|For further information|This announcement has been authorised|For personal use only|Investor (and|&) Media Enquiries/i;
export function relevantSentences(text, words, max = 5) {
  const clean = norm(String(text || "").replace(/[ﬁﬂﬀﬃﬄ]/g, (c) => LIGATURES[c])).replace(/^.*?NSW 2000 /, "");
  const parts = clean
    .split(/(?<=[.!?])\s+(?=[A-Z"'(])/)
    .map((s) => s.trim())
    .filter((s) => s.length > 40 && s.length < 520 && !BOILERPLATE.test(s));
  const re = new RegExp(words.filter(Boolean).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "i");
  const hits = parts.filter((s) => re.test(s));
  const scored = hits.map((s, i) => [s, (amountOf(s) ? 0 : 1) * 1000 + i]);
  return scored.sort((a, b) => a[1] - b[1]).slice(0, max).map((x) => x[0]);
}

// AEMO's grid emergency notices, one entry per region asked. supplyLost is true, false or null; null means AEMO's
// notices do not settle it or could not all be read, and is never shown as "no loss". Figures are region-wide.
// A region whose answer is malformed (a null region, event or notice) is left out, so the caller reports it as unknown.
export function readGridEvents(data) {
  const list = Array.isArray(data?.regions) ? data.regions : data?.region ? [data] : [];
  return list.flatMap((r) => {
    try {
      return [readGridRegion(r)];
    } catch {
      return [];
    }
  });
}
function readGridRegion(r) {
  return {
    region: r.region,
    window: { start: r.window?.start || null, end: r.window?.end || null },
    supplyLost: typeof r.supply_lost === "boolean" ? r.supply_lost : null,
    noticesChecked: r.notices_checked ?? null,
    noticesUnread: r.notices_unread ?? null,
    reason: norm(r.reason),
    events: (r.events || []).map((e) => ({
      title: norm(e.title),
      at: e.event_time_utc || null,
      supplyLost: typeof e.supply_lost === "boolean" ? e.supply_lost : null,
      loadMw: e.supply_lost === true && Number.isFinite(e.load_mw) ? e.load_mw : null,
      loadPctOfRegion: e.region_share?.load_lost_pct_of_region ?? null,
      outageHours: Number.isFinite(e.outage_hours) ? e.outage_hours : null,
      cause: e.cause ? norm(e.cause) : null,
      // AEMO's sentence sits on the first notice; follow-ups are kept as links with their own dates.
      evidence: (e.notices || []).map((n, i) => ({
        ...evidence({ quote: i === 0 ? e.aemo_says : null, url: n.url, publisher: "AEMO", publishedAt: n.published_utc, sourceType: "market notice" }),
        noticeId: n.notice_id ?? null,
      })),
    })),
    siteNote: norm(r.site_note),
    scope: norm(r.scope),
  };
}

export function readPrice(data) {
  if (!data || !Number.isFinite(data.price_aud)) return null;
  return {
    code: data.asx_code || data.ticker,
    company: data.company || null,
    priceAud: data.price_aud,
    previousCloseAud: data.previous_close_aud ?? null,
    dayChangePct: data.day_change_pct ?? null,
    marketStatus: data.market_status || null,
    asOf: data.as_of || null,
    answer: norm(data.answer).slice(0, 400),
  };
}

export function readHeadlines(data) {
  return (data?.items || data?.articles || [])
    .map((i) => ({
      title: norm(i.title),
      url: i.url,
      publisher: i.publisher || i.source || null,
      publishedAt: i.published_at || null,
      snippet: norm(i.snippet).slice(0, 240) || null,
    }))
    .filter((i) => i.title && /^https:\/\//.test(i.url || ""))
    .slice(0, 12);
}

export function readObligations(data) {
  const rep = data?.reporting;
  return {
    summary: norm(data?.summary),
    reporting: norm(rep?.answer),
    deadlines: (rep?.deadlines || []).map((d) => ({
      rule: d.rule,
      reportTo: d.report_to,
      report: d.report,
      applies: d.applies,
      needs: d.needs || [],
    })),
    missing: data?.missing || [],
    simulated: !!data?.simulated,
  };
}
