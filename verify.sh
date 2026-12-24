#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Release gates. CASCADE_OFFLINE=1 skips the checks that call live miners and the Telegraph node.
set -euo pipefail
cd "$(dirname "$0")"

echo "[1/6] Snapshot and syntax"
node tools/bake_seed.mjs
for f in api/*.js api/_lib/*.js public/*.js tools/*.mjs; do node --check "$f"; done
for f in public/data/cascades/*.json api/_lib/*.json; do node -e "JSON.parse(require('fs').readFileSync('$f','utf8'))"; done

echo "[2/6] Dependencies and public files"
npm audit --audit-level=low
if grep -rnIE "PRIVATE_KEY=0x|anjoman_[A-Za-z0-9]{20}|whsec_live|/home/[^ /]+/" README.md SECURITY.md docs/*.md vercel.json package.json public/ api/ --exclude-dir=data; then
  echo "FAIL: secret or private path in public files"; exit 1
fi
if grep -rn "—" README.md SECURITY.md DATA-SOURCES.md docs/*.md public/index.html public/*.js public/styles.css api/*.js api/_lib/*.js; then
  echo "FAIL: em-dash in copy"; exit 1
fi

echo "[3/6] Telegraph protocol, cascade engine and monitor"
node --test tools/telegraph.test.mjs tools/cascade.test.mjs tools/signals.test.mjs tools/grid.test.mjs tools/grid-detonate.test.mjs

echo "[4/6] REST, replay, Detonate, Footprint, MCP and webhooks"
if [[ "${CASCADE_OFFLINE:-0}" == "1" ]]; then node tools/test_api.mjs; else CASCADE_LIVE=1 node tools/test_api.mjs; fi

echo "[5/6] Every saved finding has a question, a status and a source or a stated method"
node -e '
const fs = require("fs");
for (const f of fs.readdirSync("public/data/cascades").filter((x) => x.startsWith("au-"))) {
  const g = JSON.parse(fs.readFileSync("public/data/cascades/" + f, "utf8"));
  const q = new Set(g.questions.map((x) => x.id));
  for (const x of g.findings) {
    if (!x.status || (x.kind !== "method" && !q.has(x.questionId))) throw Error(f + ": " + x.id + " has no question");
    if (!(x.evidence || []).some((e) => e && (e.url || e.quote)) && !x.verification) throw Error(f + ": " + x.id + " has no evidence");
  }
  for (const l of g.links) if (!(l.evidence || []).length && !(l.findingIds || []).length) throw Error(f + ": link without evidence " + l.relation);
}
console.log("Evidence ledger complete");'

echo "[6/6] Headless Chrome across phone, tablet, laptop and desktop"
node tools/e2e_verify.mjs

echo "ALL VERIFY GATES GREEN"
