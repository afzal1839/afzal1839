// Canvas drawing for the dispersion simulator.

export function readTheme(el) {
  const cs = getComputedStyle(el);
  const v = (name) => cs.getPropertyValue(name).trim();
  return {
    bg: v("--fig-bg") || "#fff", ink: v("--fig-ink") || "#111", muted: v("--fig-muted") || "#999", edge: v("--fig-edge") || "#ccc",
    groups: [v("--c1"), v("--c3"), v("--c4"), v("--c2"), v("--c6"), v("--c5")],
    bad: v("--c6") || "#be123c",
    font: cs.fontFamily,
  };
}

const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

export function drawDispersion(ctx, sim, theme, w, h, opts = {}) {
  const { nodes, edges, adj } = sim.graph;
  const top = opts.status === false ? 0 : 18;
  const pad = Math.max(16, Math.min(w, h) * 0.06);
  const X = (p) => pad + p.x * (w - 2 * pad);
  const Y = (p) => pad + top + p.y * (h - 2 * pad - top);
  const r = Math.max(6.5, Math.min(13, Math.min(w, h) / (Math.sqrt(nodes.length) * 4.2)));
  const color = (g) => theme.groups[g % theme.groups.length];

  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, w, h);

  // edges
  edges.forEach((e, i) => {
    const a = nodes[e.a], b = nodes[e.b];
    const g = sim.treeEdges.get(i);
    ctx.beginPath(); ctx.moveTo(X(a), Y(a)); ctx.lineTo(X(b), Y(b));
    ctx.strokeStyle = g === undefined ? theme.edge : color(g);
    ctx.globalAlpha = g === undefined ? 1 : 0.55;
    ctx.lineWidth = g === undefined ? 1.4 : 2.6;
    ctx.stroke();
    ctx.globalAlpha = 1;
  });

  ctx.textAlign = "center"; ctx.textBaseline = "middle";

  // edge weights
  if (sim.graph.weighted && opts.weights !== false) {
    ctx.font = `${Math.round(r * 0.95)}px ${theme.font}`;
    edges.forEach((e) => {
      const mx = (X(nodes[e.a]) + X(nodes[e.b])) / 2, my = (Y(nodes[e.a]) + Y(nodes[e.b])) / 2;
      ctx.fillStyle = theme.bg; ctx.fillRect(mx - r * 0.6, my - r * 0.6, r * 1.2, r * 1.2);
      ctx.fillStyle = theme.muted; ctx.fillText(String(e.w), mx, my + 1);
    });
  }

  // port numbers
  if (opts.ports) {
    ctx.font = `${Math.round(r * 0.75)}px ${theme.font}`;
    ctx.fillStyle = theme.muted;
    adj.forEach((list, v) => list.forEach((p) => {
      const a = nodes[v], b = nodes[p.to];
      const dx = X(b) - X(a), dy = Y(b) - Y(a), len = Math.hypot(dx, dy) || 1;
      ctx.fillText(String(p.port), X(a) + (dx / len) * r * 1.9, Y(a) + (dy / len) * r * 1.9);
    }));
  }

  // nodes
  ctx.font = `bold ${Math.round(r * 0.95)}px ${theme.font}`;
  nodes.forEach((p, v) => {
    const occ = sim.occupant[v];
    ctx.beginPath(); ctx.arc(X(p), Y(p), r, 0, Math.PI * 2);
    ctx.fillStyle = occ ? color(occ.g) : theme.bg; ctx.fill();
    ctx.lineWidth = 1.5; ctx.strokeStyle = occ ? color(occ.g) : theme.muted; ctx.stroke();
    if (occ && opts.ids !== false) { ctx.fillStyle = theme.bg; ctx.fillText(String(occ.id), X(p), Y(p) + 1); }
  });

  // source rings
  sim.sources.forEach((src, g) => {
    const p = nodes[src];
    ctx.beginPath(); ctx.arc(X(p), Y(p), r + 4.5, 0, Math.PI * 2);
    ctx.strokeStyle = color(g); ctx.lineWidth = 1.5; ctx.setLineDash([3, 3]); ctx.stroke(); ctx.setLineDash([]);
  });

  // moving agents: a group bubble showing how many agents travel together
  const R = r * 0.95;
  sim.movers.forEach((m) => {
    if (m.done || !m.agents.length || !m.started) return;
    let x, y;
    if (m.move) {
      const t = ease(m.move.t / m.move.dur);
      const a = nodes[m.move.from], b = nodes[m.move.to];
      x = X(a) + (X(b) - X(a)) * t; y = Y(a) + (Y(b) - Y(a)) * t;
    } else { x = X(nodes[m.node]); y = Y(nodes[m.node]); }
    const off = m.kind === "walker" ? 0 : R * 0.9;
    ctx.beginPath(); ctx.arc(x + off, y - off, m.kind === "walker" ? R * 0.75 : R, 0, Math.PI * 2);
    ctx.fillStyle = m.kind === "walker" ? color(m.g) : theme.ink; ctx.fill();
    if (m.kind === "walker") { ctx.strokeStyle = theme.ink; ctx.lineWidth = 1.2; ctx.stroke(); }
    else {
      ctx.fillStyle = theme.bg;
      ctx.font = `bold ${Math.round(R * 0.95)}px ${theme.font}`;
      ctx.fillText(String(m.agents.length), x + off, y - off + 1);
    }
  });

  // status line
  if (opts.status !== false) {
    ctx.textAlign = "left"; ctx.textBaseline = "top";
    ctx.font = `${Math.round(Math.max(11, Math.min(14, r * 1.05)))}px ${theme.font}`;
    ctx.fillStyle = theme.ink;
    const head = sim.finishedAt !== null ? "dispersed" : `settled ${sim.settled} / ${sim.k}`;
    const cost = sim.graph.weighted ? ` · distance ${sim.distance}` : ` · moves ${sim.moves}`;
    ctx.fillText(head + cost, 10, 8);
  }
}

// Shared canvas plumbing: DPR-aware sizing and a redraw callback.
export function fitCanvas(canvas, ctx, onResize) {
  const resize = () => {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(rect.width * dpr));
    canvas.height = Math.max(1, Math.round(rect.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    onResize(rect.width, rect.height);
  };
  new ResizeObserver(resize).observe(canvas);
  resize();
}
