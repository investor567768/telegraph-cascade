<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/banner-dark.svg">
  <img src="docs/banner-light.svg" alt="Telegraph Cascade" width="1280">
</picture>

# Telegraph Cascade

Follow an Australian cyber incident through every organisation, industry, region and market it reaches. Each step on the map carries its evidence, the question that found it and the Telegraph miner that answered.

[Open the map](https://telegraph-cascade.vercel.app/) · [Plan and builder requests](docs/PLAN.md) · [Developer quickstart](docs/QUICKSTART.md) · [Sources](DATA-SOURCES.md) · [Security](SECURITY.md)

![Node](https://img.shields.io/badge/Node-24-142038) ![MCP](https://img.shields.io/badge/MCP-JSON--RPC-087d76) ![Licence](https://img.shields.io/badge/licence-Apache--2.0-087d76)

<img src="docs/screens/live-dark.png" alt="Woolworths cascade on the map: suppliers, displaced demand, investor reaction and the brief" width="100%">

| Phone | Detonate | Evidence |
|---|---|---|
| <img src="docs/screens/phone-sheet.png" alt="Phone layout with the map above a bottom sheet" width="260"> | <img src="docs/screens/detonate-dark.png" alt="Simulated 30-day Telstra disruption" width="420"> | <img src="docs/screens/inspector-light.png" alt="Inghams inspector with money, chain and quotes" width="420"> |

## What it does

Cascade starts from one incident and keeps asking questions. Every answer that names a new organisation, figure or relationship becomes the next question.

1. **Discover.** The monitor reads Australian cyber headlines through Telegraph. A company becomes a candidate incident only when its own ASX announcement confirms a cyber incident.
2. **Establish.** The organisation's dated notices and its ASX announcements, read in full by an extraction miner, give confirmed facts, figures and the affected areas.
3. **Expand.** Documented supplier and customer links, displaced demand, investor reaction and shared infrastructure are requested from specialist miners.
4. **Follow.** Every organisation shown to be affected becomes a new starting point. Companies named in coverage are checked against their own disclosures before they appear on the map.
5. **Verify.** Quotes are re-read from the original document by a second miner. Prices are cross-checked against an independent price miner.
6. **Keep history.** Each run is a new version. Earlier versions stay readable, and the change set between versions is signed and sent to webhooks.

The Woolworths cascade, from saved live runs: Woolworths' $180M sales impact (its ASX notice), Inghams' $10M to $20M earnings estimate and its withdrawn guidance (Inghams' ASX notice, quote matched), Endeavour Group's affected systems (its ASX notice), Coles' $360M estimated gain (Coles via ABC), possible beneficiaries named by an analyst, investor reaction relative to the S&P/ASX 200, the wholesale customers and poultry sector that Inghams itself names, and the providers these organisations share in public DNS.

## Evidence on the map

| Status | Meaning | On the map |
|---|---|---|
| Confirmed | The organisation itself, or the origin, published the effect | Solid node, ring |
| Named in disclosure | A company's own notice names this group as affected; size not stated | Rounded square |
| Estimate | A named source (company or analyst) estimated it | Dashed outline |
| Documented link | A public document records the relationship; no source states an effect | Hollow node, dotted line |
| Observed | Market data or public DNS when read | Square or diamond |
| Simulation | Detonate only, always labelled | Violet, banner on the map |

Colour shows the order of consequence (origin, 1st, 2nd, 3rd, 4th+). Halo size shows a quantified amount: red for losses, green for estimated gains. Moving dashes show the direction consequences travel. A loss at one organisation is never counted as a gain at another, a shared provider is exposure rather than evidence of a common attack, and probabilities are shown only where a scored model exists (Forecast scores). Everything else says "not estimated".

## Modes

| Route | What you can do |
|---|---|
| Live `/live` | Explore the cascade, select any node for its chain, money, quotes, verification and the calls behind it. Best, baseline and worst case change which unconfirmed consequences count; confirmed facts stay fixed. Run the investigation now and watch the map grow as answers stream in. |
| Detonate `/detonate` | Simulate a 24-hour, 7-day or 30-day disruption of a shared provider (AWS Sydney, Akamai, Microsoft...) or an organisation (Telstra, Australia Post...). Dependants come from evidence; timing comes from how real cascades unfolded (for example Endeavour disclosed 6 days after Woolworths, Inghams 11). Paste contract terms to compute what is owed at each length. Power grid targets cover the five AEMO regions: enter the states where you operate and your hours of backup power to see when your sites would be exposed. Port of Melbourne shows that no evidence exists yet instead of drawing guesses. |
| Replay `/replay` | Drag or play the timeline. Nodes, statuses, money, investor reaction and shaded regions change to what was published by that day only. |
| Follow the money `/money` | Losses, displaced demand and investor reaction across the cascade, each with its basis and source. |
| My footprint `/footprint` | Name your suppliers, customers, domain, regions and industries. Cascade finds every route a cascade could take to reach you, including through shared providers you never chose together, and draws it on the map. For the states where you operate it also lists the grid events AEMO reported on a chosen day, with AEMO's words and notice links; WA and the NT are outside that market and show as not covered. |
| Forecast scores `/calibration` | Brier scores for resolved forecasts. Unresolved forecasts stay open. |
| Developers `/developers` | REST, streaming, MCP and webhook examples, the miners in use and the capabilities still missing. |

Layouts: phones and portrait tablets get a bottom sheet with snap points over a full-height map; landscape phones get a side sheet; tablets and laptops get collapsible panels; large screens get wider panels. The map switches between geography and rings by order of consequence with an animated morph. Motion follows `prefers-reduced-motion`.

## Telegraph integration

Every intelligence request goes through `api/_lib/telegraph.js` as a **Telegraph direct miner request**:

| Server setting | Transport | Path |
|---|---|---|
| `TELEGRAPH_PRIVATE_KEY` (funded escrow wallet) | `telegraph-escrow` | `POST {TELEGRAPH_URL}/engine/v1/ask/{miner}`; the 402 escrow challenge is signed (EIP-191) and the ask is sent again with `X-PAYMENT` |
| `TELEGRAPH_API_KEY` (Anjoman key) | `telegraph-key` | `POST {TELEGRAPH_API_URL}/engine/ask/{miner}`, paid by the account |
| neither | `direct-endpoint` | the miner's registered endpoint, labelled "not via Telegraph" on every finding |

A miner that is still pending validation cannot be routed by the node yet; Cascade then asks its registered endpoint and records the fallback reason. `CASCADE_MAX_ASK_USD` (default 0.05) and `CASCADE_DAILY_LIMIT_USD` (default 2) cap spending. The signing was checked against viem and against the live node, which accepted the signed escrow header and refused only for the empty balance of an unfunded test wallet.

**The saved snapshots in `public/data/cascades` were produced without Telegraph credentials, so their calls show `direct-endpoint`.** Set one of the keys above in the host and the scheduled cycle and "Investigate now" route through Telegraph, with receipts and costs in each call record.

### Miners in use

| Capability | Miner | Builder | Used for |
|---|---|---|---|
| Documented links, shared DNS providers, outage simulation, replay records | #7039 `osuwon-footing` | ace-coderr | Supply chain expansion, infrastructure layer, Detonate, Footprint |
| Where spending moved | #7083 `spillway` | Spillway | Displaced demand and beneficiaries |
| ASX continuous disclosure | #7054 `asx-announcements` | AdversarialEval | Confirming effects, discovery |
| Document text | #5230 `zk-docgraph` | zkasuran | Reading notices in full, quote verification |
| ASX price | #7052 `truvian-asx-price` | Truvian | Price cross-check |
| Headlines | #7065 `truvian-news-headlines` | Truvian | Discovery, media leads |
| Article search | #6762 `countersign-intel` | Countersign | Leads to check |
| Contract and regulator consequences | #7040 `sensei-disruption-cost` | defisensei-maxxing | Detonate contract results |
| Grid supply events | `aemo-grid-events`, not registered yet, asked at its public endpoint | Chrysolite (investor567768) | Footprint power grid route |

Capabilities still missing are listed in [docs/PLAN.md](docs/PLAN.md) and in the product.

## API

```bash
base=https://telegraph-cascade.vercel.app
curl -s "$base/api/cascade"                                        # incidents, versions, discovered, miners, gaps
curl -s "$base/api/cascade?id=au-woolworths-dc&as_of=2026-12-15"     # what was published by that date
curl -s "$base/api/cascade?id=au-woolworths-dc&trace=org:inghams"    # chain of evidence to one node
curl -N "$base/api/cascade?id=au-woolworths-dc&live=1"               # run now, server-sent events
curl -s "$base/api/detonate" -H 'content-type: application/json' -d '{"target":"Telstra","durationHours":720,"scenario":"worst"}'
curl -s "$base/api/detonate" -H 'content-type: application/json' -d '{"target":"grid:sa1","durationHours":168,"states":["SA"],"backupHours":48}'
curl -s "$base/api/footprint" -H 'content-type: application/json' -d '{"domain":"example.com.au","suppliers":["Inghams"],"states":["QLD"]}'
curl -s "$base/api/footprint" -H 'content-type: application/json' -d '{"states":["SA","WA"],"gridDate":"2026-11-12"}'   # a real loss of supply
curl -s "$base/api/mcp" -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

| Endpoint | Purpose |
|---|---|
| `GET /api/cascade` | Index, `?id=` cascade, `&as_of=` replay, `&trace=` chain, `&history=1` versions, `&version=` an earlier version, `&live=1` streamed run |
| `GET/POST /api/detonate` | Targets, scenarios and observed lags; run a labelled simulation |
| `POST /api/footprint` | Routes from cascades to your organisation |
| `POST /api/mcp` | 16 tools, including `cascade_get_cascade`, `cascade_trace`, `cascade_run_investigation`, `cascade_detonate`, `cascade_footprint`, `cascade_history` |
| `GET /api/signals?run=1` | Scheduled cycle (cron secret): discovery, re-investigation, versions, signed webhooks |
| `GET /api/incidents`, `/api/signals`, `/api/live-feed`, `/api/market`, `/api/investigate`, `/api/webhooks` | Case files, notice monitor, live telemetry, quotes, notice checks, signed sample |

Webhooks: set `CASCADE_WEBHOOK_URL` (https) and `CASCADE_WEBHOOK_SECRET`. Each cycle posts `cascade.changed` with new organisations, status changes and new findings per incident, signed as `X-Cascade-Signature-256: sha256=<HMAC-SHA256 of the raw body>`.

## Run and test

```bash
npm ci
npm run dev                  # http://127.0.0.1:4972 with production headers
node tools/bake_cascades.mjs # re-run every investigation and save the snapshots
bash verify.sh               # unit, contract, evidence ledger and browser gates (CASCADE_OFFLINE=1 skips live calls)
```

`api/_lib/telegraph.js` transports and signing · `capabilities.js` miner registry and normalisers · `cascade.js` the autonomous investigation · `detonate.js`, `footprint.js`, `discover.js`, `cycle.js` · `public/core.js` shared projections (as-of, paths, diffs) used by browser and API alike · `public/stage.js` and `layout.js` the map.

## Limits

- Depth follows documented evidence. Today the dependency miner holds 40 public links, so most cascades stop at two or three orders. Frontier nodes say so and the open questions are listed.
- Investor reaction uses public daily closes until a Telegraph miner serves ASX price history. Calls say "public data, not via Telegraph".
- Headquarters come from Wikidata and place a node on the map; they are not evidence of where an effect happened. Region shading comes only from the organisation's own notices.
- Regulator duties need contract terms or facts the obligations miner can match; without them nothing is shown.
- The schedule runs daily on the current Vercel plan.

## Licence

[Apache License 2.0](LICENSE). See [NOTICE](NOTICE) for third-party terms. Contributions are accepted under the same licence (section 5).
