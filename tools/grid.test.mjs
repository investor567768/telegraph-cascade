// SPDX-License-Identifier: Apache-2.0
// Footprint power grid route. Offline: the grid endpoint's answer is stubbed in its real shape. The South Australian
// event is AEMO market notices 146290 and 146292 (12 November 2026).
import test from "node:test";
import assert from "node:assert/strict";
import { footprint, gridWindow } from "../api/_lib/footprint.js";
import { readGridEvents, MINERS } from "../api/_lib/capabilities.js";
import { ask } from "../api/_lib/telegraph.js";

const N = (id) => `https://nemweb.com.au/Reports/CURRENT/Market_Notice/NEMITWEB1_MKTNOTICE_20261112.R${id}`;
const QUOTE = "AEMO has been advised disconnection of 28MW bulk electrical load.";
const region = (id, extra = {}) => ({ region: id, window: { start: "2026-11-11T14:00:00Z", end: "2026-11-12T14:00:00Z" }, supply_lost: false, events: [], notices_checked: 104, notices_unread: 0, reason: `No grid emergency notice for ${id}.`, site_note: "Region-wide.", ...extra });
const SA = region("SA1", {
  supply_lost: true,
  events: [{
    title: "Non-credible contingency event - SA region - 12/11/2026",
    event_time_utc: "2026-11-12T04:22:00Z", supply_lost: true, load_mw: 28, outage_hours: null,
    region_share: { region_demand_mw: 571, load_lost_pct_of_region: 4.68 }, aemo_says: QUOTE,
    notices: [{ notice_id: 146290, url: N(146290), published_utc: "2026-11-12T04:40:00Z" }, { notice_id: 146292, url: N(146292), published_utc: "2026-11-12T05:10:00Z" }],
  }],
});
async function withGrid(answer, fn) {
  const original = globalThis.fetch;
  const seen = [];
  globalThis.fetch = async (u) => {
    const url = new URL(String(u));
    if (url.pathname !== "/api/aemo-events") throw Error("offline");
    seen.push(url);
    if (answer === 502) return new Response(JSON.stringify({ error: "AEMO could not be reached" }), { status: 502 });
    return new Response(JSON.stringify({ regions: url.searchParams.get("node_or_zone").split(",").map(answer) }));
  };
  try {
    return await fn(seen);
  } finally {
    globalThis.fetch = original;
  }
}

test("States map to grid regions, asked once, and the event keeps AEMO's words, links and dates", () =>
  withGrid((id) => (id === "SA1" ? SA : region(id)), async (seen) => {
    const r = await footprint({ states: ["SA", "NSW", "ACT", "WA", "NT"], gridDate: "2026-11-12", env: {} });
    assert.equal(seen.length, 1);
    assert.equal(seen[0].searchParams.get("node_or_zone"), "SA1,NSW1");
    assert.equal(seen[0].searchParams.get("interval_start"), "2026-11-11T14:00:00Z");
    const grid = r.routes.filter((x) => x.route === "grid");
    assert.equal(grid.length, 1);
    assert.match(grid[0].statement, /loss of supply in South Australia \(SA1\): 28 MW \(4\.68% of the region's demand\)/);
    assert.match(grid[0].statement, /only if one of your sites there was affected/);
    const [first, second] = grid[0].events[0].evidence;
    assert.deepEqual([first.quote, first.url, first.publishedAt, first.publisher], [QUOTE, N(146290), "2026-11-12", "AEMO"]);
    assert.deepEqual([second.quote, second.url, second.noticeId], [null, N(146292), 146292]);
    assert.equal(grid[0].events[0].outageHours, null);
    assert.deepEqual(r.grid.notCovered, ["WA", "NT"]);
    assert.deepEqual(r.grid.regions.find((x) => x.region === "NSW1").states, ["NSW", "ACT"]);
    assert.equal(r.grid.regions.find((x) => x.region === "NSW1").supplyLost, false);
    assert.equal(r.indirect, r.routes.length);
  }));

test("Notices that cannot be read are unknown, never no loss", () =>
  withGrid(502, async () => {
    const r = await footprint({ states: ["TAS"], gridDate: "2026-12-01", env: {} });
    assert.equal(r.grid.regions[0].supplyLost, null);
    assert.match(r.grid.regions[0].reason, /unknown/);
    assert.equal(r.routes.some((x) => x.route === "grid"), false);
    assert.equal(r.calls.at(-1).ok, false);
  }));

test("A malformed answer leaves that region unknown, keeps the other routes, and is asked again next time", async () => {
  const good = SA.events[0];
  const broken = [null, "x", region("VIC1", { events: [null] }), region("VIC1", { events: {} }), region("VIC1", { events: [{ ...good, notices: [null] }] }), region("VIC1", { events: [{ ...good, notices: 7 }] })];
  let day = 1;
  for (const bad of broken) {
    const gridDate = `2026-10-${String(++day).padStart(2, "0")}`;
    await withGrid((id) => (id === "SA1" ? SA : bad), async (seen) => {
      for (let i = 1; i <= 2; i++) {
        const r = await footprint({ states: ["SA", "VIC"], suppliers: ["Inghams"], gridDate, env: {} });
        const vic = r.grid.regions.find((x) => x.region === "VIC1");
        assert.deepEqual([vic.supplyLost, vic.events], [null, []]);
        assert.match(vic.reason, /incomplete, so this is unknown/);
        assert.equal(r.grid.regions.find((x) => x.region === "SA1").supplyLost, true);
        assert.ok(r.routes.some((x) => x.route === "supplier"), "the supplier route is still there");
        assert.equal(seen.length, i, "a malformed answer is not cached");
      }
    });
  }
  await withGrid(region, async (seen) => {
    for (let i = 0; i < 2; i++) await footprint({ states: ["VIC"], gridDate: "2026-10-20", env: {} });
    assert.equal(seen.length, 1, "a complete answer is cached");
  });
});

test("Only WA and NT: not covered, and nothing is asked", () =>
  withGrid(region, async (seen) => {
    const r = await footprint({ states: ["WA", "NT"], env: {} });
    assert.equal(seen.length, 0);
    assert.deepEqual(r.grid.notCovered, ["WA", "NT"]);
    assert.equal((await footprint({ env: {} })).grid, null);
  }));

test("An event without lost supply is listed as that", () =>
  withGrid((id) => region(id, { events: [{ title: "Line trip", event_time_utc: "2026-12-12T00:48:00Z", supply_lost: false, load_mw: 0, aemo_says: "AEMO did not instruct load shedding.", notices: [{ notice_id: 1, url: N(1) }] }] }), async () => {
    const [x] = (await footprint({ states: ["TAS"], gridDate: "2026-12-12", env: {} })).routes.filter((y) => y.route === "grid");
    assert.match(x.statement, /1 grid event in Tasmania \(TAS1\) and no loss of supply/);
    assert.equal(x.events[0].loadMw, null);
    assert.equal(x.events[0].evidence[0].publishedAt, null);
  }));

test("The grid day runs midnight to midnight AEST; anything else means the last 24 hours", () => {
  const now = Date.parse("2026-12-24T16:20:00Z");
  assert.deepEqual(gridWindow("2026-11-12", now), { start: "2026-11-11T14:00:00Z", hours: 24, date: "2026-11-12" });
  for (const bad of ["", "2027-01-01", "12/11/2026", "2026-13-40", null]) assert.deepEqual(gridWindow(bad, now), { start: "2026-12-23T16:00:00Z", hours: 24, date: null });
});

test("A capability without a miner id is never sent to the Telegraph node, and the call says so", () =>
  withGrid(region, async () => {
    const r = await ask(MINERS.grid, { node_or_zone: "VIC1" }, { env: { TELEGRAPH_API_KEY: "anjoman_" + "x".repeat(24) }, useCache: false });
    assert.equal(r.provenance.transport, "direct-endpoint");
    assert.equal(r.provenance.registration.activation, "not registered");
    const off = await ask(MINERS.grid, { node_or_zone: "VIC1" }, { env: { CASCADE_ALLOW_DIRECT: "0" }, useCache: false });
    assert.equal(off.ok, false);
    assert.equal(readGridEvents(r.data)[0].region, "VIC1");
  }));
