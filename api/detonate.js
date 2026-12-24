// SPDX-License-Identifier: Apache-2.0
// GET  /api/detonate                 targets with evidence, scenario definitions and observed propagation lags
// POST /api/detonate                 { target, durationHours: 24|168|720, scenario: best|baseline|worst, contract?, states?: [], backupHours? }
// states and backupHours apply to power grid targets: where you operate, and how long your backup power lasts.
import { detonate, targets, referenceLags, SCENARIOS } from "./_lib/detonate.js";
import { input, send } from "./_lib/io.js";

export const config = { maxDuration: 60 };

export default async function handler(req, res) {
  if (req.method !== "POST") {
    const t = targets();
    return send(res, {
      ok: true,
      simulation: true,
      targets: t.map((x) => ({ id: x.id, name: x.name, kind: x.kind, organisations: x.domains?.length || null, evidence: x.evidence !== false, ...(x.states ? { states: x.states } : {}) })),
      scenarios: SCENARIOS,
      durations: [24, 168, 720],
      lags: referenceLags().summary,
    });
  }
  let body;
  try {
    body = await input(req);
  } catch {
    return send(res, { ok: false, error: "Invalid request" }, 400);
  }
  const { target, durationHours = 168, scenario = "baseline", contract = "", states = [], backupHours = 0 } = body;
  if (typeof target !== "string" || target.length > 80 || (contract && typeof contract !== "string"))
    return send(res, { ok: false, error: "target must be a string of at most 80 characters" }, 400);
  if (![24, 168, 720].includes(Number(durationHours)) || !SCENARIOS[scenario])
    return send(res, { ok: false, error: "durationHours must be 24, 168 or 720; scenario best, baseline or worst" }, 400);
  if (!Array.isArray(states) || states.length > 8 || states.some((s) => typeof s !== "string") || !(Number(backupHours) >= 0 && Number(backupHours) <= 720))
    return send(res, { ok: false, error: "states must be a list of at most 8 state codes; backupHours a number from 0 to 720" }, 400);
  try {
    const result = await detonate({ target, durationHours: Number(durationHours), scenario, contract: String(contract || "").slice(0, 2000), states, backupHours: Number(backupHours) });
    return send(res, { ok: true, result });
  } catch (e) {
    return send(res, { ok: false, error: String(e.message || e).slice(0, 200) }, 400);
  }
}
