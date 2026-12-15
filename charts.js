"use strict";
const Charts = {
  obs: [],
  reset() { this.obs.forEach(o => o.disconnect()); this.obs = []; },
  mount(el, draw) {
    el._draw = draw; draw(); let w = el.clientWidth;
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => { if (Math.abs(el.clientWidth - w) > 2) { w = el.clientWidth; draw(); } });
    ro.observe(el); this.obs.push(ro);
  }
};
function niceScale(max) {
  if (!(max > 0)) return { max: 4, step: 1 };
  const raw = max / 4, p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p;
  const st = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
  return { max: Math.ceil(max / st - 1e-9) * st, step: st };
}
function chartFrame(el, hOpt) {
  const W = Math.max(280, Math.min(1200, el.clientWidth || 600));
  return { W, H: hOpt || (W < 520 ? 210 : 290), l: 44, r: 14, t: 14, b: 28 };
}
function yAxis(f, sc) {
  let s = "";
  for (let v = 0; v <= sc.max + 1e-9; v += sc.step) {
    const y = f.t + (f.H - f.t - f.b) * (1 - v / sc.max);
    s += `<line class="grid-l" x1="${f.l}" x2="${f.W - f.r}" y1="${y}" y2="${y}"/><text x="${f.l - 7}" y="${y + 4}" text-anchor="end">${short(v)}</text>`;
  }
  return s;
}
function xLabels(f, n, xAt, labels, slot) {
  const pw = f.W - f.l - f.r, per = Math.max(1, Math.floor(pw / slot)), step = Math.ceil(n / per);
  let s = "";
  for (let i = n - 1; i >= 0; i -= step) {
    const x = xAt(i); let a = "middle";
    if (x - 24 < 0) a = "start"; else if (x + 24 > f.W) a = "end";
    s += `<text x="${x}" y="${f.H - 8}" text-anchor="${a}">${esc(labels[i])}</text>`;
  }
  return s;
}
function wireHover(el, f, n, xAt, tipFn, onMove) {
  const svg = el.querySelector("svg"), tip = el.querySelector(".tip"), g = el.querySelector(".hov");
  const move = ev => {
    const r = svg.getBoundingClientRect(), sc = f.W / r.width;
    const cx = ((ev.touches ? ev.touches[0].clientX : ev.clientX) - r.left) * sc;
    let best = 0, bd = 1e9;
    for (let i = 0; i < n; i++) { const d = Math.abs(xAt(i) - cx); if (d < bd) { bd = d; best = i; } }
    tip.innerHTML = tipFn(best); tip.style.display = "block";
    const px = xAt(best) / sc, tw = tip.offsetWidth;
    tip.style.left = Math.max(0, Math.min(el.clientWidth - tw, px + 14 + tw > el.clientWidth ? px - tw - 14 : px + 14)) + "px";
    tip.style.top = "8px";
    if (g) { g.style.display = "block"; onMove(best, g); }
  };
  const leave = () => { tip.style.display = "none"; if (g) g.style.display = "none"; };
  svg.addEventListener("mousemove", move); svg.addEventListener("mouseleave", leave);
  svg.addEventListener("touchstart", move, { passive: true }); svg.addEventListener("touchmove", move, { passive: true });
}

/* ===== увеличение выделением ===== */
function zoomIdx(el, n) { const z = el._z; return z && z[1] - z[0] >= 1 && z[1] < n ? z : null; }
function shiftSet(s, a, b) { if (!s) return s; const o = new Set(); s.forEach(i => { if (i >= a && i <= b) o.add(i - a); }); return o; }
function zoomBar(o, a, b) { return Object.assign({}, o, { labels: o.labels.slice(a, b + 1), values: o.values.slice(a, b + 1), approx: o.approx && o.approx.slice(a, b + 1), hl: shiftSet(o.hl, a, b), dim: shiftSet(o.dim, a, b), tip: o.tip && (i => o.tip(i + a)), _off: a }); }
function zoomLine(o, a, b) { return Object.assign({}, o, { labels: o.labels.slice(a, b + 1), series: o.series.map(s => Object.assign({}, s, { values: s.values.slice(a, b + 1) })), markers: (o.markers || []).filter(m => m.i >= a && m.i <= b).map(m => Object.assign({}, m, { i: m.i - a })), tip: o.tip && (i => o.tip(i + a)), _off: a }); }
function wireZoom(el, f, n, xAt, off) {
  const svg = el.querySelector("svg"); if (!svg || n < 3) return;
  if (el._z) el.insertAdjacentHTML("beforeend", `<button class="zreset" type="button">⤺ Весь период</button>`);
  const rb = el.querySelector(".zreset"); if (rb) rb.addEventListener("click", () => { el._z = null; el._draw(); });
  const sel = document.createElementNS("http://www.w3.org/2000/svg", "rect"); sel.setAttribute("class", "zsel"); sel.setAttribute("y", f.t); sel.setAttribute("height", f.H - f.t - f.b); sel.style.display = "none"; svg.appendChild(sel);
  const idx = cx => { let best = 0, bd = 1e9; for (let i = 0; i < n; i++) { const d = Math.abs(xAt(i) - cx); if (d < bd) { bd = d; best = i; } } return best; };
  const toX = ev => { const r = svg.getBoundingClientRect(); return (ev.clientX - r.left) * f.W / r.width; };
  let x0 = null;
  svg.addEventListener("mousedown", ev => { if (ev.button) return; x0 = toX(ev); ev.preventDefault(); });
  svg.addEventListener("mousemove", ev => { if (x0 == null) return; const x1 = toX(ev); sel.style.display = Math.abs(x1 - x0) > 4 ? "" : "none"; sel.setAttribute("x", Math.min(x0, x1)); sel.setAttribute("width", Math.abs(x1 - x0)); });
  const end = ev => { if (x0 == null) return; const x1 = toX(ev); sel.style.display = "none"; const a = idx(Math.min(x0, x1)), b = idx(Math.max(x0, x1)); const moved = Math.abs(x1 - x0) > 12; x0 = null; if (moved && b - a >= 1) { el._z = [off + a, off + b]; el._draw(); } };
  svg.addEventListener("mouseup", end); svg.addEventListener("mouseleave", ev => { if (x0 != null) end(ev); });
}

/* столбцы: o = {labels, values, approx[], hl:Set, color, tip(i), h} */
function barChart(el, o) {
  { const z = zoomIdx(el, o.values.length); if (z) o = zoomBar(o, z[0], z[1]); }
  const f = chartFrame(el, o.h), n = o.values.length;
  if (!n) { el.innerHTML = '<div class="empty">Нет данных</div>'; return; }
  const pw = f.W - f.l - f.r, ph = f.H - f.t - f.b, bw = pw / n;
  const mx = Math.max(0, ...o.values.map(v => v || 0)), sc = niceScale(mx);
  const xAt = i => f.l + bw * (i + .5), color = o.color || "var(--blue)";
  const gid = "g" + Math.random().toString(36).slice(2, 7), grad = (id, col) => `<linearGradient id="${gid}${id}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" style="stop-color:${col}"/><stop offset="1" style="stop-color:${col};stop-opacity:.22"/></linearGradient>`;
  let s = `<defs>${grad("m", color)}${grad("h", "var(--green)")}${grad("d", "var(--c7)")}</defs>` + yAxis(f, sc);
  o.values.forEach((v, i) => {
    if (v == null) return;
    const h = ph * v / sc.max, x = f.l + bw * i + bw * .14, w = bw * .72, y = f.t + ph - h;
    const col = `url(#${gid}${o.hl && o.hl.has(i) ? "h" : (o.dim && o.dim.has(i) ? "d" : "m")})`;
    s += `<rect class="bv" style="--i:${i}" x="${x}" y="${y}" width="${w}" height="${Math.max(h, v > 0 ? 1.5 : 0)}" rx="${Math.min(4, w / 3)}" fill="${col}" opacity="${o.approx && o.approx[i] ? .55 : 1}"/>`;
    if (bw >= 34 && o.showVals !== false) s += `<text x="${x + w / 2}" y="${y - 5}" text-anchor="middle" style="fill:var(--text);font-weight:600">${short(v)}${o.approx && o.approx[i] ? "~" : ""}</text>`;
  });
  s += xLabels(f, n, xAt, o.labels, 58);
  const hov = `<g class="hov" style="display:none"><rect class="hb" y="${f.t}" height="${ph}" fill="var(--text)" opacity=".07"/></g>`;
  el.innerHTML = `<svg viewBox="0 0 ${f.W} ${f.H}" role="img">${s}${hov}</svg><div class="tip"></div>`;
  wireHover(el, f, n, xAt, o.tip || (i => `<b>${esc(o.labels[i])}</b>${fmt(o.values[i])}`), (i, g) => { const r = g.querySelector(".hb"); r.setAttribute("x", f.l + bw * i); r.setAttribute("width", bw); });
  wireZoom(el, f, n, xAt, o._off || 0);
}

/* линии: o = {labels, series:[{name,color,values,dash,area}], markers:[{i,text}], tip?} */
function lineChart(el, o) {
  { const z = zoomIdx(el, o.labels.length); if (z) o = zoomLine(o, z[0], z[1]); }
  const f = chartFrame(el, o.h), n = o.labels.length;
  if (!n) { el.innerHTML = '<div class="empty">Нет данных</div>'; return; }
  const pw = f.W - f.l - f.r, ph = f.H - f.t - f.b;
  let mx = 0; o.series.forEach(se => se.values.forEach(v => { if (v != null && v > mx) mx = v; }));
  const sc = niceScale(mx), xAt = i => n > 1 ? f.l + pw * i / (n - 1) : f.l + pw / 2, yAt = v => f.t + ph * (1 - v / sc.max);
  let s = `<defs>${o.series.map((se, k) => `<linearGradient id="ga${k}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" style="stop-color:${se.color};stop-opacity:.38"/><stop offset="1" style="stop-color:${se.color};stop-opacity:0"/></linearGradient>`).join("")}</defs>` + yAxis(f, sc);
  (o.markers || []).forEach(m => { s += `<line x1="${xAt(m.i)}" x2="${xAt(m.i)}" y1="${f.t}" y2="${f.t + ph}" stroke="var(--mut)" stroke-dasharray="2 4" opacity=".6"/><path d="M${xAt(m.i)} ${f.t + ph} l-4 7 h8z" fill="var(--orange)"/>`; });
  o.series.forEach((se, k) => {
    let d = "", seg = [];
    const flush = () => {
      if (!seg.length) return;
      d += "M" + seg.map(p => p.join(" ")).join("L");
      if (se.area && seg.length > 1) s += `<path d="M${seg[0][0]} ${f.t + ph}L${seg.map(p => p.join(" ")).join("L")}L${seg[seg.length - 1][0]} ${f.t + ph}Z" fill="url(#ga${k})"/>`;
      seg = [];
    };
    se.values.forEach((v, i) => { if (v == null) flush(); else seg.push([xAt(i).toFixed(1), yAt(v).toFixed(1)]); });
    flush();
    s += `<path ${se.dash ? "" : 'class="ln" pathLength="1"'} d="${d}" fill="none" stroke="${se.color}" stroke-width="${se.dash ? 1.6 : 2.2}" stroke-linejoin="round" stroke-linecap="round" ${se.dash ? 'stroke-dasharray="5 5" opacity=".8"' : ""}/>`;
    if (n <= 31 && !se.dash) se.values.forEach((v, i) => { if (v != null) s += `<circle cx="${xAt(i)}" cy="${yAt(v)}" r="2.6" fill="${se.color}"/>`; });
  });
  s += xLabels(f, n, xAt, o.labels, 62);
  const hov = `<g class="hov" style="display:none"><line class="hl" y1="${f.t}" y2="${f.t + ph}" stroke="var(--mut)"/>${o.series.map((se, k) => `<circle class="hc" r="4.5" fill="${se.color}" stroke="var(--card)" stroke-width="2"/>`).join("")}</g>`;
  el.innerHTML = `<svg viewBox="0 0 ${f.W} ${f.H}" role="img">${s}${hov}</svg><div class="tip"></div>`;
  const mk = {}; (o.markers || []).forEach(m => (mk[m.i] = mk[m.i] || []).push(m.text));
  const tipFn = o.tip || (i => `<b>${esc(o.labels[i])}</b>` + o.series.map(se => se.values[i] == null ? "" : `<div><i style="background:${se.color}"></i>${esc(se.name)}: <b style="display:inline">${fmt(se.values[i])}</b></div>`).join("") + (mk[i] || []).map(t => `<div class="mut">▸ ${esc(t)}</div>`).join(""));
  wireHover(el, f, n, xAt, tipFn, (i, g) => {
    const l = g.querySelector(".hl"); l.setAttribute("x1", xAt(i)); l.setAttribute("x2", xAt(i));
    g.querySelectorAll(".hc").forEach((c, k) => { const v = o.series[k].values[i]; if (v == null) c.style.display = "none"; else { c.style.display = ""; c.setAttribute("cx", xAt(i)); c.setAttribute("cy", yAt(v)); } });
  });
  wireZoom(el, f, n, xAt, o._off || 0);
}
function spark(values, color = "var(--blue)") {
  const v = values.map(x => x == null ? null : x), nn = v.filter(x => x != null);
  if (nn.length < 2) return '<span class="mut">—</span>';
  const mx = Math.max(...nn, 1), W = 86, H = 24; let d = "";
  v.forEach((x, i) => { if (x != null) d += (d ? "L" : "M") + (i * W / (v.length - 1)).toFixed(1) + " " + (H - 2 - (H - 4) * x / mx).toFixed(1); });
  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="vertical-align:middle"><path d="${d}" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}
