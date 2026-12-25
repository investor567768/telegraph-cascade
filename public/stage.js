// SPDX-License-Identifier: Apache-2.0
// The cascade map. One persistent SVG stage: basemap, evidence-backed region shading, consequence links with
// directional flow, nodes encoded by order, status and scale, and pan, zoom and pinch on every device.
import { coast, states } from "./data/coast.js";
import { svg, el, icon } from "./ui.js";
import { geoLayout, ringLayout, arc, hash, CENTER, RING } from "./layout.js";
import { pathTo } from "./core.js";

const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const STATE_LABELS = { WA: [193, 322], NT: [411, 217], SA: [391, 398], QLD: [562, 251], NSW: [517, 446], VIC: [522, 509], TAS: [549, 644] };
const ease = (t) => 1 - Math.pow(1 - t, 3);
const lerp = (a, b, t) => a + (b - a) * t;

export function createStage(host, { onSelect = () => {}, onHover = () => {}, onBackground = () => {}, insets = () => ({ top: 0, right: 0, bottom: 0, left: 0 }) } = {}) {
  const root = el("div", "stage");
  const canvas = svg("svg", { class: "stage-svg", viewBox: "0 0 860 740", role: "application", "aria-label": "Cascade map. Use Tab to move between organisations." });
  const defs = svg("defs", {});
  const marker = svg("marker", { id: "arrow", viewBox: "0 0 10 10", refX: "8", refY: "5", markerWidth: "5", markerHeight: "5", orient: "auto-start-reverse" }, svg("path", { d: "M0,0 L10,5 L0,10 z", class: "arrowhead" }));
  defs.append(marker);
  const world = svg("g", { class: "world" });
  const base = svg(
    "g",
    { class: "basemap", "aria-hidden": "true" },
    svg("image", { href: "/data/relief.webp", width: 810, height: 720, preserveAspectRatio: "none" }),
    svg("path", { d: coast, class: "land" }),
  );
  const regionLayer = svg("g", { class: "regions", "aria-hidden": "true" });
  for (const [code, d] of Object.entries(states)) regionLayer.append(svg("path", { d, class: "state", "data-code": code }));
  base.append(regionLayer, svg("path", { d: coast, class: "coast" }));
  for (const [code, [x, y]] of Object.entries(STATE_LABELS)) base.append(svg("text", { x, y, class: "state-name", "text-anchor": "middle" }, code));
  const ring = svg("g", { class: "ripples", "aria-hidden": "true" });
  const links = svg("g", { class: "links" });
  const leaders = svg("g", { class: "leaders", "aria-hidden": "true" });
  const nodes = svg("g", { class: "nodes" });
  const overseas = svg("ellipse", { cx: CENTER[0], cy: CENTER[1], rx: RING.rx, ry: RING.ry, class: "overseas-ring", "aria-hidden": "true" });
  world.append(base, overseas, ring, leaders, links, nodes);
  canvas.append(defs, world);
  const banner = el("div", "sim-banner", icon("bolt", 14), el("span", "", "Simulation"));
  banner.hidden = true;
  root.append(canvas, banner);
  host.append(root);

  let graph = null,
    layout = "geo",
    pos = new Map(),
    nodeEls = new Map(),
    linkEls = new Map(),
    selected = null,
    view = { x: 0, y: 0, k: 1 },
    layers = { infrastructure: false, labels: true, money: false, flow: true };

  // ---------- view transform ----------
  // Glyphs, labels and line widths are sized in screen pixels: divide out both the zoom and the viewBox scale.
  let unit = 1;
  function measure() {
    const r = canvas.getBoundingClientRect();
    unit = Math.min(r.width / 860, r.height / 740) || 1;
  }
  function apply() {
    world.setAttribute("transform", `translate(${view.x.toFixed(2)} ${view.y.toFixed(2)}) scale(${view.k.toFixed(4)})`);
    root.style.setProperty("--zk", (1 / (view.k * unit)).toFixed(4));
    root.dataset.zoom = view.k > 2.2 ? "close" : view.k > 1.3 ? "mid" : "far";
    declutter();
  }
  let tween = null;
  function animateView(to, ms = 650) {
    cancelAnimationFrame(tween);
    if (reduced() || ms === 0) {
      view = { ...to };
      return apply();
    }
    const from = { ...view },
      t0 = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - t0) / ms),
        e = ease(t);
      view = { x: lerp(from.x, to.x, e), y: lerp(from.y, to.y, e), k: lerp(from.k, to.k, e) };
      apply();
      if (t < 1) tween = requestAnimationFrame(step);
    };
    tween = requestAnimationFrame(step);
  }
  function viewBoxSize() {
    const r = canvas.getBoundingClientRect();
    const vb = canvas.viewBox.baseVal;
    const s = Math.min(r.width / vb.width, r.height / vb.height) || 1;
    return { r, vb, s, ox: (r.width - vb.width * s) / 2, oy: (r.height - vb.height * s) / 2 };
  }
  function toWorld(clientX, clientY) {
    const { r, s, ox, oy } = viewBoxSize();
    const sx = (clientX - r.left - ox) / s,
      sy = (clientY - r.top - oy) / s;
    return [(sx - view.x) / view.k, (sy - view.y) / view.k, sx, sy];
  }
  function zoomAt(clientX, clientY, factor, animate = false) {
    const [wx, wy, sx, sy] = toWorld(clientX, clientY);
    const k = Math.max(0.35, Math.min(6, view.k * factor));
    const to = { k, x: sx - wx * k, y: sy - wy * k };
    animate ? animateView(to, 280) : ((view = to), apply());
  }
  /** Fit the given node ids (or everything) into the part of the screen that panels leave uncovered. */
  function fit(ids, { pad = 36, ms = 650, maxK = 3, all = false } = {}) {
    const pick = ids?.length ? ids : [...pos.keys()].filter((id) => all || !pos.get(id).overseas || layout !== "geo");
    const pts = pick.map((id) => pos.get(id)?.xy).filter(Boolean);
    if (!pts.length) pts.push([60, 60], [760, 680]);
    const xs = pts.map((p) => p[0]),
      ys = pts.map((p) => p[1]);
    let [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const minSpan = 220;
    if (x1 - x0 < minSpan) [x0, x1] = [(x0 + x1) / 2 - minSpan / 2, (x0 + x1) / 2 + minSpan / 2];
    if (y1 - y0 < minSpan * 0.8) [y0, y1] = [(y0 + y1) / 2 - minSpan * 0.4, (y0 + y1) / 2 + minSpan * 0.4];
    const { s, r, ox, oy } = viewBoxSize();
    const inset = insets();
    // Visible rectangle in viewBox units.
    const vx0 = (inset.left - ox) / s,
      vy0 = (inset.top - oy) / s;
    const vw = Math.max(120, (r.width - inset.left - inset.right) / s),
      vh = Math.max(120, (r.height - inset.top - inset.bottom) / s);
    const k = Math.max(0.35, Math.min(maxK, (vw - pad * 2) / (x1 - x0 + 30), (vh - pad * 2) / (y1 - y0 + 40)));
    const cx = (x0 + x1) / 2,
      cy = (y0 + y1) / 2 - 8;
    animateView({ k, x: vx0 + vw / 2 - cx * k, y: vy0 + vh / 2 - cy * k }, ms);
  }

  // ---------- gestures: wheel, drag, pinch, double tap, keyboard ----------
  const pointers = new Map();
  let drag = null,
    moved = false;
  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.0022)));
    },
    { passive: false },
  );
  // Pointer capture starts only once a drag begins, so a tap or click still reaches the node under it.
  canvas.addEventListener("pointerdown", (e) => {
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    moved = false;
    cancelAnimationFrame(tween);
    if (pointers.size === 1) drag = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      drag = { pinch: Math.hypot(a[0] - b[0], a[1] - b[1]), k: view.k, mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], vx: view.x, vy: view.y };
    }
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!pointers.has(e.pointerId) || !drag) return;
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    const { s } = viewBoxSize();
    if (pointers.size === 2 && drag.pinch) {
      for (const id of pointers.keys()) if (!canvas.hasPointerCapture(id)) canvas.setPointerCapture(id);
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      const k = Math.max(0.35, Math.min(6, (drag.k * d) / drag.pinch));
      const [wx, wy, sx, sy] = (() => {
        view = { ...view, x: drag.vx, y: drag.vy, k: drag.k };
        return toWorld(drag.mid[0], drag.mid[1]);
      })();
      const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      view = { k, x: sx - wx * k + (mid[0] - drag.mid[0]) / s, y: sy - wy * k + (mid[1] - drag.mid[1]) / s };
      moved = true;
      return apply();
    }
    const dx = (e.clientX - drag.x) / s,
      dy = (e.clientY - drag.y) / s;
    if (!moved && Math.abs(dx) + Math.abs(dy) > 3) {
      moved = true;
      canvas.setPointerCapture(e.pointerId);
    }
    if (!moved) return;
    root.classList.add("dragging");
    view = { ...view, x: drag.vx + dx, y: drag.vy + dy };
    apply();
  });
  const end = (e) => {
    pointers.delete(e.pointerId);
    if (pointers.size === 0) {
      drag = null;
      root.classList.remove("dragging");
    } else if (pointers.size === 1) {
      const [p] = [...pointers.values()];
      drag = { x: p[0], y: p[1], vx: view.x, vy: view.y };
    }
  };
  canvas.addEventListener("pointerup", end);
  canvas.addEventListener("pointercancel", end);
  canvas.addEventListener("dblclick", (e) => zoomAt(e.clientX, e.clientY, 1.8, true));
  canvas.addEventListener("click", (e) => {
    if (moved) return;
    if (!e.target.closest(".node,.link")) onBackground();
  });
  root.addEventListener("keydown", (e) => {
    if (e.target.closest("input,textarea,select")) return;
    const r = canvas.getBoundingClientRect();
    const c = [r.left + r.width / 2, r.top + r.height / 2];
    if (e.key === "+" || e.key === "=") zoomAt(...c, 1.4, true);
    else if (e.key === "-") zoomAt(...c, 1 / 1.4, true);
    else if (e.key === "0") fit();
    else return;
    e.preventDefault();
  });

  // ---------- rendering ----------
  const order = (n) => (n.depth == null ? "x" : Math.min(4, n.depth));
  function radius(n) {
    if (n.depth === 0) return 11;
    if (n.kind === "market") return 6;
    if (n.kind === "provider") return 5.5;
    const cap = n.marketCap ? Math.log10(n.marketCap) : 0;
    return Math.max(6.5, Math.min(11, 6.5 + (cap - 8) * 1.6));
  }
  function moneyHalo(n) {
    const m = (n.money || []).filter((x) => x.low != null);
    if (!m.length) return 0;
    const v = Math.max(...m.map((x) => Math.abs(x.high ?? x.low)));
    return Math.min(46, 9 + Math.sqrt(v) * 1.5);
  }
  function label(n) {
    const t = svg("text", { class: "label", x: 0, y: 0, "text-anchor": "middle" });
    const name = n.name.length > 30 ? n.name.slice(0, 28) + "…" : n.name;
    t.textContent = pos.get(n.id)?.overseas && n.place?.country ? `${name} · ${n.place.country}` : name;
    return t;
  }
  function drawNode(n) {
    const g = svg("g", {
      class: `node k-${n.kind} s-${n.status} o-${order(n)}${n.depth === 0 ? " origin" : ""}`,
      tabindex: "0",
      role: "button",
      "data-id": n.id,
      "aria-label": `${n.name}. ${n.kind}. ${n.depth === 0 ? "Origin" : n.depth != null ? `Order ${n.depth}` : n.kind === "organisation" ? "No supply link to the origin" : "Infrastructure"}. ${n.status}.`,
    });
    const glyph = svg("g", { class: "glyph" });
    const r = radius(n);
    const halo = moneyHalo(n);
    if (halo) {
      const sign = (n.money || []).some((m) => m.sign > 0) ? "gain" : "loss";
      glyph.append(svg("circle", { r: halo, class: `money-halo ${sign}` }));
    }
    if (n.depth === 0) glyph.append(svg("circle", { r: 26, class: "pulse" }), svg("circle", { r: 26, class: "pulse late" }));
    glyph.append(svg("circle", { r: r + 7, class: "hit" }));
    if (n.kind === "market") glyph.append(svg("rect", { x: -r, y: -r, width: r * 2, height: r * 2, rx: 2, class: "dot" }));
    else if (n.kind === "provider") glyph.append(svg("path", { d: `M0,${-r - 1} L${r + 1},0 L0,${r + 1} L${-r - 1},0 Z`, class: "dot" }));
    else if (n.kind === "sector") glyph.append(svg("rect", { x: -r, y: -r, width: r * 2, height: r * 2, rx: r * 0.9, class: "dot" }));
    else glyph.append(svg("circle", { r, class: "dot" }));
    if (n.depth === 0) glyph.append(svg("circle", { r: 3.4, class: "core" }));
    if (n.status === "confirmed" || n.status === "stated") glyph.append(svg("circle", { r: r + 3.2, class: "ring" }));
    const text = label(n);
    text.setAttribute("y", -(r + 9));
    glyph.append(text);
    g.append(glyph);
    g.addEventListener("click", (e) => {
      e.stopPropagation();
      if (!moved) onSelect(n.id);
    });
    g.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        onSelect(n.id);
      }
    });
    g.addEventListener("pointerenter", () => hover(n.id, true));
    g.addEventListener("pointerleave", () => hover(n.id, false));
    g.addEventListener("focus", () => hover(n.id, true));
    g.addEventListener("blur", () => hover(n.id, false));
    return g;
  }
  function linkPath(l) {
    const a = pos.get(l.from)?.xy,
      b = pos.get(l.to)?.xy;
    if (!a || !b) return null;
    return arc(a, b, hash(l.id), l.kind === "infrastructure" ? 0.08 : 0.2);
  }
  function drawLink(l, depthOf) {
    const d = linkPath(l);
    if (!d) return null;
    const ord = Math.min(4, Math.max(1, depthOf(l)));
    const g = svg("g", { class: `link k-${l.kind} s-${l.status} o-${l.kind === "infrastructure" ? "x" : ord}`, "data-id": l.id });
    const width = l.money?.low ? Math.min(9, 1.6 + Math.sqrt(l.money.low) * 0.35) : null;
    g.append(
      svg("path", { d, class: "hit" }),
      svg("path", { d, class: "line", pathLength: 1, ...(width ? { "stroke-width": width } : {}) }),
      svg("path", { d, class: "flow", pathLength: 1 }),
    );
    g.addEventListener("click", (e) => {
      e.stopPropagation();
      onSelect(l.to, { link: l.id });
    });
    return g;
  }
  function hover(id, on) {
    root.classList.toggle("hovering", on);
    for (const e of nodes.querySelectorAll(".hot")) e.classList.remove("hot");
    for (const e of links.querySelectorAll(".hot")) e.classList.remove("hot");
    if (on && graph) {
      const chain = pathTo(graph, id) || [];
      nodeEls.get(id)?.classList.add("hot");
      for (const l of chain) {
        linkEls.get(l.id)?.classList.add("hot");
        nodeEls.get(l.from)?.classList.add("hot");
        nodeEls.get(l.to)?.classList.add("hot");
      }
    }
    onHover(on ? id : null);
    declutter();
  }

  /** Draw a cascade. Nodes appear in order of consequence, each order after the last. */
  function render(g, { reveal = true, fitView = true, simulation = false } = {}) {
    const firstDraw = !graph || graph.incidentId !== g.incidentId || graph.origin !== g.origin;
    graph = g;
    banner.hidden = !simulation;
    root.classList.toggle("simulation", simulation);
    pos = (layout === "geo" ? geoLayout : ringLayout)(g, { showProviders: layers.infrastructure });
    const depthOf = (l) => Math.max(g.nodes.find((n) => n.id === l.from)?.depth ?? 0, g.nodes.find((n) => n.id === l.to)?.depth ?? 0);
    const keepNodes = new Set();
    const prevNodes = nodeEls;
    nodeEls = new Map();
    const incoming = [];
    for (const n of g.nodes) {
      if (!pos.has(n.id)) continue;
      keepNodes.add(n.id);
      let e = prevNodes.get(n.id);
      if (!e || e.dataset.status !== n.status || e.dataset.kind !== n.kind || firstDraw) {
        const fresh = drawNode(n);
        fresh.dataset.status = n.status;
        fresh.dataset.kind = n.kind;
        if (e) e.replaceWith(fresh);
        else incoming.push([n, fresh]);
        if (e && !firstDraw) fresh.classList.add("changed");
        e = fresh;
      }
      const [x, y] = pos.get(n.id).xy;
      e.setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
      e.classList.toggle("unplaced", !pos.get(n.id).placed);
      e.classList.toggle("overseas", !!pos.get(n.id).overseas);
      nodeEls.set(n.id, e);
    }
    for (const [id, e] of prevNodes) if (!keepNodes.has(id)) leave(e);
    drawLeaders();
    const prevLinks = linkEls;
    linkEls = new Map();
    for (const l of g.links) {
      if (!pos.has(l.from) || !pos.has(l.to)) continue;
      let e = prevLinks.get(l.id);
      if (!e || e.dataset.status !== l.status || firstDraw) {
        const fresh = drawLink(l, depthOf);
        if (!fresh) continue;
        fresh.dataset.status = l.status;
        if (e) e.replaceWith(fresh);
        else links.append(fresh);
        e = fresh;
        if (!firstDraw) e.classList.add("entering");
      } else for (const p of e.querySelectorAll("path")) p.setAttribute("d", linkPath(l));
      linkEls.set(l.id, e);
    }
    for (const [id, e] of prevLinks) if (!linkEls.has(id)) leave(e);
    // Reveal in order of consequence.
    const byDepth = (n) => (n.depth == null ? 6 : n.depth);
    incoming.sort((a, b) => byDepth(a[0]) - byDepth(b[0]));
    const stepMs = reduced() || !reveal ? 0 : firstDraw ? 340 : 0;
    for (const [i, [n, e]] of incoming.entries()) {
      const delay = stepMs * byDepth(n) + (stepMs ? (i % 9) * 26 : 0);
      e.style.setProperty("--delay", `${delay}ms`);
      e.classList.add("entering");
      nodes.append(e);
    }
    if (firstDraw && stepMs) for (const e of linkEls.values()) e.classList.add("entering");
    if (firstDraw && stepMs) {
      for (const [id, e] of linkEls) {
        const l = g.links.find((x) => x.id === id);
        const d = Math.max(g.nodes.find((n) => n.id === l.from)?.depth ?? 0, g.nodes.find((n) => n.id === l.to)?.depth ?? 0);
        e.style.setProperty("--delay", `${Math.max(0, stepMs * d - 160)}ms`);
      }
      ripple(g, stepMs);
    }
    nodes.append(...[...nodeEls.values()].filter((e) => e.classList.contains("origin")));
    if (selected) select(selected, { silent: true });
    if (fitView) fit(null, { ms: firstDraw ? 900 : 500 });
  }
  function drawLeaders() {
    leaders.replaceChildren(
      ...[...pos]
        .filter(([, v]) => v.home)
        .flatMap(([, v]) => [
          svg("line", { x1: v.home[0], y1: v.home[1], x2: v.xy[0], y2: v.xy[1], class: "leader" }),
          svg("circle", { cx: v.home[0], cy: v.home[1], r: 1.8, class: "leader-dot" }),
        ]),
    );
  }
  // Labels that would collide on screen are hidden, lowest priority first. Hover or select shows any label.
  let declutterTimer = 0;
  function declutter() {
    clearTimeout(declutterTimer);
    declutterTimer = setTimeout(() => {
      if (!graph) return;
      const { s, ox, oy } = viewBoxSize();
      const byId = new Map(graph.nodes.map((n) => [n.id, n]));
      const prio = (n, e) =>
        (e.classList.contains("selected") ? 1000 : 0) +
        (e.classList.contains("hot") ? 900 : 0) +
        (n.depth === 0 ? 800 : 0) +
        (e.classList.contains("on-path") ? 400 : 0) +
        ((n.money || []).some((m) => m.low != null) ? 120 : 0) +
        (["confirmed", "stated"].includes(n.status) ? 90 : n.status === "estimated" ? 50 : 0) +
        (n.kind === "organisation" ? 30 : n.kind === "sector" ? 25 : 0) -
        (n.depth ?? 5) * 8;
      const items = [...nodeEls].map(([id, e]) => ({ id, e, n: byId.get(id) })).filter((x) => x.n);
      items.sort((a, b) => prio(b.n, b.e) - prio(a.n, a.e));
      const boxes = [];
      for (const { id, e, n } of items) {
        const xy = pos.get(id)?.xy;
        const label = e.querySelector(".label");
        if (!xy || !label) continue;
        const sx = ox + s * (view.x + view.k * xy[0]),
          sy = oy + s * (view.y + view.k * xy[1]);
        const r = radius(n) + 9;
        const w = label.textContent.length * (n.depth === 0 ? 8.6 : 7) + 8,
          h = n.depth === 0 ? 20 : 16;
        const box = [sx - w / 2, sy - r - h, sx + w / 2, sy - r];
        const dot = [sx - radius(n), sy - radius(n), sx + radius(n), sy + radius(n)];
        const clash = e.classList.contains("dim") || boxes.some((b) => b[0] < box[2] && b[2] > box[0] && b[1] < box[3] && b[3] > box[1]);
        e.classList.toggle("label-off", clash);
        if (!clash) boxes.push(box);
        boxes.push(dot);
      }
    }, 60);
  }
  function leave(e) {
    if (reduced()) return e.remove();
    e.classList.add("leaving");
    setTimeout(() => e.remove(), 420);
  }
  function ripple(g, stepMs) {
    ring.replaceChildren();
    const o = pos.get(g.nodes.find((n) => n.depth === 0)?.id);
    if (!o) return;
    const max = Math.max(1, ...g.nodes.map((n) => n.depth ?? 0));
    for (let d = 1; d <= max; d++) {
      const c = svg("circle", { cx: o.xy[0], cy: o.xy[1], r: 12, class: `ripple o-${Math.min(4, d)}` });
      c.style.setProperty("--delay", `${stepMs * (d - 1)}ms`);
      ring.append(c);
    }
    setTimeout(() => ring.replaceChildren(), stepMs * max + 1800);
  }
  /** Morph between geographic and ring layouts. */
  function setLayout(next) {
    if (next === layout || !graph) return;
    const from = new Map([...pos].map(([k, v]) => [k, [...v.xy]]));
    layout = next;
    root.dataset.layout = next;
    const target = (next === "geo" ? geoLayout : ringLayout)(graph, { showProviders: layers.infrastructure });
    const t0 = performance.now(),
      ms = reduced() ? 0 : 850;
    const frame = (now) => {
      const t = ms ? Math.min(1, (now - t0) / ms) : 1,
        e = ease(t);
      for (const [id, v] of target) {
        const a = from.get(id) || v.xy;
        pos.set(id, { ...v, xy: [lerp(a[0], v.xy[0], e), lerp(a[1], v.xy[1], e)] });
        const n = nodeEls.get(id);
        if (n) n.setAttribute("transform", `translate(${pos.get(id).xy[0].toFixed(1)} ${pos.get(id).xy[1].toFixed(1)})`);
      }
      for (const [id, g] of linkEls) {
        const l = graph.links.find((x) => x.id === id);
        const d = l && linkPath(l);
        if (d) for (const p of g.querySelectorAll("path")) p.setAttribute("d", d);
      }
      if (t < 1) requestAnimationFrame(frame);
      else render(graph, { reveal: false, fitView: false });
    };
    requestAnimationFrame(frame);
    base.classList.toggle("faded", next === "rings");
    overseas.classList.toggle("faded", next === "rings");
    fit([...target.keys()], { ms: 850 });
  }
  function select(id, { silent = false, focus = true } = {}) {
    selected = id;
    for (const e of nodes.querySelectorAll(".selected,.on-path")) e.classList.remove("selected", "on-path");
    for (const e of links.querySelectorAll(".on-path")) e.classList.remove("on-path");
    root.classList.toggle("has-selection", !!id);
    if (!id || !graph) return;
    nodeEls.get(id)?.classList.add("selected");
    const chain = pathTo(graph, id) || [];
    const ids = new Set([id]);
    for (const l of chain) {
      linkEls.get(l.id)?.classList.add("on-path");
      ids.add(l.from);
      ids.add(l.to);
    }
    for (const n of ids) nodeEls.get(n)?.classList.add("on-path");
    if (focus && !silent) fit([...ids], { maxK: 2.4, pad: 90 });
    declutter();
  }
  function setRegions(codes = [], cls = "affected") {
    for (const p of regionLayer.children) {
      p.classList.toggle(cls, codes.includes(p.dataset.code) || (p.dataset.code === "QLD" && codes.includes("SEQ")));
    }
  }
  function setLayer(name, on) {
    layers[name] = on;
    root.classList.toggle(`layer-${name}`, on);
    if (name === "infrastructure" && graph) render(graph, { reveal: false, fitView: false });
  }
  function pulseNode(id) {
    const e = nodeEls.get(id);
    if (!e || reduced()) return;
    e.classList.remove("asking");
    void e.getBoundingClientRect();
    e.classList.add("asking");
  }
  /** Dim everything outside `keep` (a Set of node ids). Pass null to clear. */
  function dim(keep) {
    root.classList.toggle("dimming", !!keep);
    for (const [id, e] of nodeEls) e.classList.toggle("dim", !!keep && !keep.has(id));
    if (!graph) return;
    for (const [id, e] of linkEls) {
      const l = graph.links.find((x) => x.id === id);
      e.classList.toggle("dim", !!keep && !(l && keep.has(l.from) && keep.has(l.to)));
    }
  }
  function focusNode(id) {
    nodeEls.get(id)?.focus({ preventScroll: true });
  }
  new ResizeObserver(() => {
    measure();
    if (graph) fit(null, { ms: 0 });
    else apply();
  }).observe(canvas);
  measure();
  apply();
  return {
    root,
    render,
    select,
    fit,
    fitAll: () => fit(null, { all: true }),
    setLayout,
    setLayer,
    setRegions,
    pulseNode,
    focusNode,
    dim,
    zoom: (f) => {
      const r = canvas.getBoundingClientRect();
      zoomAt(r.left + r.width / 2, r.top + r.height / 2, f, true);
    },
    get layout() {
      return layout;
    },
    get layers() {
      return { ...layers };
    },
    get graph() {
      return graph;
    },
  };
}
