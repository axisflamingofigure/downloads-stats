"use strict";
/* ===== утилиты ===== */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const LS = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) { } }
};
const NF = new Intl.NumberFormat("ru-RU");
const fmt = n => n == null || isNaN(n) ? "—" : NF.format(Math.round(n));
const fmt1 = n => n == null || isNaN(n) ? "—" : new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 1 }).format(n);
const short = n => n >= 1e6 ? fmt1(n / 1e6) + "M" : n >= 1e4 ? fmt1(n / 1e3) + "k" : fmt(n);
const lc = s => String(s).toLowerCase();
const DEFAULT_LIST = "Мои репозитории";
const GAP = 3 * 3600, KEEP = 120 * 86400, DAY = 86400;

const ICONS = {
  home: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h5v-6h4v6h5V10"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13"/><path d="M3 6h.01M3 12h.01M3 18h.01"/>',
  trend: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  chart: '<path d="M5 21V11M12 21V4M19 21v-8"/>',
  tag: '<path d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.2"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
  sliders: '<path d="M4 6h8M18 6h2M4 12h2M12 12h8M4 18h10M20 18h0"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
  code: '<path d="M8 8l-5 4 5 4M16 8l5 4-5 4"/>',
  moon: '<path d="M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10z"/>',
  palette: '<path d="M12 3a9 9 0 1 0 0 18c1.2 0 1.6-.9 1.2-1.8-.5-1.1.2-2.2 1.4-2.2H17a4 4 0 0 0 4-4c0-5-4-10-9-10z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10.5" cy="7.5" r="1"/><circle cx="15" cy="7.5" r="1"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r=".8"/>',
  compact: '<path d="M4 8h16M4 12h16M4 16h16"/>',
  expand: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  pencil: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  zap: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
  ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3"/>',
  folder: '<path d="M3 6a2 2 0 0 1 2-2h4l2 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'
};
const icon = (n, c = "") => `<svg class="i ${c}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ""}</svg>`;

/* ===== состояние ===== */
const S = {
  data: null, cfg: null, cfgSrc: null, enc: false, envHist: null, password: null,
  list: LS.get("rs.list"), scope: null, tab: "overview",
  token: LS.get("rs.token") || "", site: LS.get("rs.site") || "",
  ref: 0, nowS: Date.now() / 1000, cache: {}, low: {}
};

function detectSite() {
  if (S.site) return S.site;
  const m = location.hostname.match(/^([^.]+)\.github\.io$/i);
  if (m) { const p = location.pathname.split("/").filter(Boolean)[0]; return p ? `${m[1]}/${p}` : `${m[1]}/${m[1]}.github.io`; }
  return "";
}

/* ===== шифрование (совместимо с collect.py) ===== */
const b64d = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const b64e = u8 => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
async function deriveKey(pw, salt, it) {
  const km = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: it, hash: "SHA-256" }, km, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
async function inflate(u8) {
  const ds = new DecompressionStream("deflate"), w = ds.writable.getWriter();
  w.write(u8); w.close();
  return new Response(ds.readable).arrayBuffer();
}
async function decryptText(blob, pw) {
  const e = JSON.parse(blob);
  const key = await deriveKey(pw, b64d(e.s), e.i);
  let buf = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64d(e.n) }, key, b64d(e.c));
  if (e.z) buf = await inflate(new Uint8Array(buf));
  return new TextDecoder().decode(buf);
}
async function encryptText(text, pw) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12)), it = 200000;
  const key = await deriveKey(pw, salt, it);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(text)));
  return JSON.stringify({ v: 1, i: it, s: b64e(salt), n: b64e(iv), z: 0, c: b64e(ct) });
}

/* ===== конфиг списков ===== */
function normRepo(tok) {
  let t = tok.trim().replace(/\/+$/, "").replace(/^(https?:\/\/)?(www\.)?github\.com\//i, "");
  const p = t.split("/");
  if (p.length < 2) return null;
  const name = p[1].endsWith(".git") ? p[1].slice(0, -4) : p[1];
  const r = `${p[0]}/${name}`;
  return /^[\w.-]+\/[\w.-]+$/.test(r) ? r : null;
}
function parseConfig(text) {
  const lists = {}; let cur = null;
  const get = n => lists[n] || (lists[n] = { users: [], repos: [], skip: [] });
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.split("#")[0].trim();
    if (!line) continue;
    let m = line.match(/^\[(.+)\]$/);
    if (m) { cur = get(m[1].trim()); continue; }
    if (!cur) cur = get(DEFAULT_LIST);
    m = line.match(/^(users?|skip)\s*:\s*(.*)$/i);
    if (m) {
      const kind = m[1].toLowerCase();
      for (const tok of m[2].split(/[\s,;]+/).filter(Boolean)) {
        if (kind === "skip") { const r = normRepo(tok); if (r && !cur.skip.some(x => lc(x) === lc(r))) cur.skip.push(r); }
        else { const u = tok.replace(/^(https?:\/\/)?(www\.)?github\.com\//i, "").replace(/\/+$/, ""); if (/^[\w.-]+$/.test(u) && !cur.users.some(x => lc(x) === lc(u))) cur.users.push(u); }
      }
      continue;
    }
    for (const tok of line.split(/[\s,;]+/).filter(Boolean)) { const r = normRepo(tok); if (r && !cur.repos.some(x => lc(x) === lc(r))) cur.repos.push(r); }
  }
  return lists;
}
function serializeConfig(cfg) {
  const out = ["# Файл ведёт сайт (вкладка «Репозитории»). Можно править и вручную.", ""];
  for (const [n, c] of Object.entries(cfg)) {
    out.push(`[${n}]`);
    c.users.forEach(u => out.push(`user: ${u}`));
    c.repos.forEach(r => out.push(r));
    c.skip.forEach(r => out.push(`skip: ${r}`));
    out.push("");
  }
  return out.join("\n");
}
const hasActive = t => t.split(/\r?\n/).some(l => l.split("#")[0].trim());

/* ===== загрузка ===== */
async function fetchText(path) {
  const urls = [], site = detectSite();
  // история лежит в отдельной ветке data (файл в корне ветки); до переноса — в main/data/
  if (site && /^data\/history\./.test(path)) urls.push(`https://raw.githubusercontent.com/${site}/data/${path.slice(5)}?t=${Date.now()}`);
  if (site) urls.push(`https://raw.githubusercontent.com/${site}/main/${path}?t=${Date.now()}`);
  urls.push(`${path}?t=${Date.now()}`);
  for (const u of urls) {
    try { const r = await fetch(u, { cache: "no-store" }); if (r.ok) { const t = await r.text(); if (!/^\s*</.test(t)) return t; } } catch (e) { }
  }
  return null;
}
function normData(d) {
  if (!d || typeof d !== "object") d = {};
  if (d.v !== 2) {
    const repos = {};
    for (const [k, v] of Object.entries(d.repos || {})) if (Array.isArray(v)) repos[k] = { s: v };
    d = { v: 2, updated: d.updated || 0, lists: {}, repos, archive: {} };
  }
  d.repos = d.repos || {}; d.lists = d.lists || {}; d.archive = d.archive || {};
  for (const r of Object.values(d.repos)) { r.s = (r.s || []).slice().sort((a, b) => a[0] - b[0]); }
  return d;
}
function setData(d) {
  S.data = normData(d); S.cache = {}; S.low = {};
  let ref = 0;
  for (const [k, r] of Object.entries(S.data.repos)) { S.low[lc(k)] = k; if (r.s.length) ref = Math.max(ref, r.s[r.s.length - 1][0]); }
  S.ref = ref || S.data.updated || S.nowS;
}
async function loadData() {
  const e = await fetchText("data/history.enc");
  if (e) { S.enc = true; S.envHist = e; return "enc"; }
  const t = await fetchText("data/history.json");
  if (t) { S.enc = false; setData(JSON.parse(t)); return "ok"; }
  return "none";
}
async function unlock(pw) {
  const txt = await decryptText(S.envHist, pw);   // бросит ошибку при неверном пароле
  S.password = pw;
  setData(JSON.parse(txt));
}
async function loadConfig() {
  let txt = await fetchText("repos.txt"), src = "txt";
  if (S.password && (txt == null || !hasActive(txt))) {
    const e = await fetchText("repos.enc");
    if (e) { try { txt = await decryptText(e, S.password); src = "enc"; } catch (x) { } }
  }
  S.cfgSrc = src;
  S.cfg = txt != null && hasActive(txt) ? parseConfig(txt) : (txt != null && src === "enc" ? parseConfig(txt) : null);
}

/* ===== запись в репозиторий сайта ===== */
async function gh(path, opt = {}) {
  const h = { Accept: "application/vnd.github+json", ...(S.token ? { Authorization: "Bearer " + S.token } : {}), ...(opt.headers || {}) };
  return fetch("https://api.github.com" + path, { ...opt, headers: h });
}
async function saveFile(path, text, msg) {
  const repo = detectSite();
  if (!repo || !S.token) throw new Error("no-token");
  let branch = null;
  if (/^data\/history\./.test(path)) { const b = await gh(`/repos/${repo}/branches/data`); if (b.ok) { branch = "data"; path = path.slice(5); } }
  for (let i = 0; i < 3; i++) {
    let sha; const g = await gh(`/repos/${repo}/contents/${path}${branch ? "?ref=" + branch : ""}`);
    if (g.ok) sha = (await g.json()).sha; else if (g.status !== 404) throw new Error(`GitHub ${g.status}`);
    const body = { message: msg, content: b64e(new TextEncoder().encode(text)) };
    if (sha) body.sha = sha;
    if (branch) body.branch = branch;
    const p = await gh(`/repos/${repo}/contents/${path}`, { method: "PUT", body: JSON.stringify(body) });
    if (p.ok) return true;
    if (p.status === 409 || p.status === 422) continue;
    throw new Error(`GitHub ${p.status}`);
  }
  throw new Error("conflict");
}
/* сохранить конфиг: на сайт при наличии токена, иначе вернуть текст для ручной вставки */
async function saveConfig() {
  const text = serializeConfig(S.cfg);
  S.cfgText = text;
  if (!S.token || !detectSite()) return { manual: true, text, file: S.enc ? "repos.enc" : "repos.txt" };
  if (S.enc) await saveFile("repos.enc", await encryptText(text, S.password), "config: update lists");
  else await saveFile("repos.txt", text, "config: update lists");
  return { manual: false };
}

/* ===== списки ===== */
function ensureCfg() {
  if (S.cfg) return S.cfg;
  S.cfg = {};
  for (const [n, rs] of Object.entries(S.data.lists || {})) S.cfg[n] = { users: [], repos: rs.slice(), skip: [] };
  if (!Object.keys(S.cfg).length) S.cfg[DEFAULT_LIST] = { users: [], repos: [], skip: [] };
  return S.cfg;
}
function listsMap() {
  const out = {}, d = S.data;
  if (S.cfg) {
    for (const [n, c] of Object.entries(S.cfg)) {
      const skip = new Set(c.skip.map(lc)), users = c.users.map(lc), set = [], seen = new Set();
      const add = r => { if (!seen.has(lc(r))) { seen.add(lc(r)); set.push(S.low[lc(r)] || r); } };
      c.repos.forEach(r => { if (!skip.has(lc(r))) add(r); });
      (d.lists[n] || []).forEach(r => { if (users.includes(lc(r.split("/")[0])) && !skip.has(lc(r))) add(r); });
      out[n] = set;
    }
  } else Object.assign(out, d.lists);
  if (!Object.keys(out).length) out[DEFAULT_LIST] = Object.keys(d.repos);
  return out;
}
function listNames() { return Object.keys(listsMap()); }
function curList() { const n = listNames(); if (S.list !== "*" && !n.includes(S.list)) S.list = n[0]; return S.list; }
function listRepos(name) {
  const m = listsMap(); name = name || curList();
  const all = name === "*" ? [...new Set(Object.values(m).flat())] : (m[name] || []);
  return all;
}
/* репозитории выбранного списка, по которым уже есть данные */
function activeRepos() { return listRepos().filter(r => S.data.repos[r]); }
function pendingRepos() { return listRepos().filter(r => !S.data.repos[r]); }
const rec = n => S.data.repos[n] || (S.data.archive || {})[n];   // архивные тоже открываются в карточке
/* режим «только просмотр» (?ro=1) и закреплённые репозитории (в этом браузере) */
S.ro = /[?&]ro=1(&|$)/.test(location.search);
const pinsGet = () => { try { return JSON.parse(LS.get("rs.pins") || "[]"); } catch (e) { return []; } };
const isPin = r => pinsGet().some(x => lc(x) === lc(r));
function pinToggle(r) { const a = pinsGet(), i = a.findIndex(x => lc(x) === lc(r)); if (i >= 0) a.splice(i, 1); else a.push(r); LS.set("rs.pins", JSON.stringify(a)); }
/* проблемы репозиториев, найденные ботом: удалён, закрыт, заблокирован, пустые релизы */
function repoProblem(r) {
  const e = S.data && S.data.errors && (S.data.errors[r] || S.data.errors[Object.keys(S.data.errors).find(k => lc(k) === lc(r)) || ""]);
  if (!e) return null;
  const since = new Date(e.t * 1000).toLocaleDateString("ru-RU", { day: "numeric", month: "short" }) + ", " + new Date(e.t * 1000).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
  let text, hard = true;
  if (e.c === 404) text = "не найден: удалён, переименован или стал приватным";
  else if (e.c === 451) text = "заблокирован по юридическим причинам";
  else if (e.c === 403) text = "доступ закрыт или репозиторий заблокирован";
  else if (e.c === "empty") { if (e.n < 3) return null; text = "в релизах нет файлов (удалены или ещё не загружены)"; }
  else { if (e.n < 3) return null; text = "GitHub не отвечает или вернул ошибку" + (typeof e.c === "number" ? " " + e.c : ""); hard = false; }
  return { text, since, hard, c: e.c };
}
const totalOf = n => { const s = rec(n).s; return s.length ? s[s.length - 1][1] : 0; };

/* ===== расчёты ===== */
function midnight(j) { const d = new Date(S.nowS * 1000); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - j); return d.getTime() / 1000; }
function dayDate(j) { return new Date((midnight(j) + 12 * 3600) * 1000); }
function valueAt(s, t) {
  const last = s[s.length - 1];
  if (t >= last[0]) return [last[1], false];
  let lo = 0, hi = s.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (s[m][0] <= t) lo = m; else hi = m; }
  const a = s[lo], b = s[hi];
  if (t <= a[0]) return [a[1], false];
  const gap = b[0] - a[0];
  return [a[1] + (b[1] - a[1]) * (t - a[0]) / gap, gap > GAP && (S.ref - t) < KEEP];
}
/* скачивания репозитория за календарный день j (0 — сегодня): {v, ap} или null */
function dd(name, j) {
  const key = name + "|" + j;
  if (key in S.cache) return S.cache[key];
  let res = null;
  const s = rec(name) ? rec(name).s : [];
  if (s.length) {
    const st = midnight(j), en = j === 0 ? Math.max(S.ref, st) : midnight(j - 1);
    if (en > s[0][0] && en > st) {
      let a, part = false;
      if (st < s[0][0]) { a = [s[0][1], false]; part = true; } else a = valueAt(s, st);
      const b = valueAt(s, en);
      res = { v: Math.max(0, b[0] - a[0]), ap: part || a[1] || b[1] };
    }
  }
  return (S.cache[key] = res);
}
function matrix(names, n) {
  const rows = [];
  for (let j = 0; j < n; j++) {
    const per = {}; let tot = null, ap = false;
    for (const r of names) { const d = dd(r, j); per[r] = d; if (d) { tot = (tot || 0) + d.v; ap = ap || d.ap; } }
    rows.push({ j, date: dayDate(j), per, tot, ap });
  }
  return rows;
}
const dayTotal = (names, j) => { let t = null; for (const r of names) { const d = dd(r, j); if (d) t = (t || 0) + d.v; } return t; };
function avgDays(names, from, cnt) { let sum = 0, k = 0; for (let j = from; j < from + cnt; j++) { const t = dayTotal(names, j); if (t != null) { sum += t; k++; } } return k ? sum / k : null; }
function repoAvg7(name) { let sum = 0, k = 0; for (let j = 1; j <= 7; j++) { const d = dd(name, j); if (d) { sum += d.v; k++; } } return k ? sum / k : null; }
function sumTotals(names) { return names.reduce((a, r) => a + totalOf(r), 0); }
/* всего на конец календарного дня j */
function totalAtEnd(names, j) {
  const en = j === 0 ? S.ref : midnight(j - 1); let t = 0, any = false;
  for (const r of names) { const s = rec(r).s; if (s.length && en >= s[0][0]) { t += valueAt(s, en)[0]; any = true; } }
  return any ? t : null;
}
const daysAvailable = names => { let mn = Infinity; names.forEach(r => { const s = rec(r).s; if (s.length) mn = Math.min(mn, s[0][0]); }); return mn === Infinity ? 0 : Math.ceil((S.nowS - mn) / DAY) + 1; };
function growthSince(name) { const s = rec(name).s; return s.length ? s[s.length - 1][1] - s[0][1] : 0; }
/* свежие релизы: опубликованы менее суток назад. -> [{repo,tag,name,t,dl}] */
/* скачивания релиза = сумма по всем его файлам, включая заменённые и удалённые (rec.cc копит их) */
const relTotal = (R, tag) => Object.values(((R.cc || {})[tag]) || ((R.cur || {})[tag]) || {}).reduce((a, b) => a + b, 0);
function freshReleases(names, hours = 24) {
  const out = [];
  for (const r of names) {
    const R = rec(r); if (!R.rl) continue;
    for (const [tag, x] of Object.entries(R.rl)) {
      if (x.t && S.nowS - x.t < hours * 3600 && S.nowS - x.t >= 0) {
        const dl = relTotal(R, tag);
        out.push({ repo: r, tag, name: x.n, t: x.t, dl });
      }
    }
  }
  return out.sort((a, b) => b.t - a.t);
}
/* сумма файлов релиза по снимкам: [[ts,sum]] */
function tagSeries(R, tag) {
  const f = (R.f || {})[tag]; if (!f || !R.pt) return [];
  const out = [];
  for (let i = 0; i < R.pt.length; i++) {
    let sum = 0, any = false;
    for (const e of Object.values(f)) { const v = e.c[i - e.o]; if (v != null && i >= e.o) { sum += v; any = true; } }
    if (any) out.push([R.pt[i], sum]);
  }
  return out;
}

/* ===== даты ===== */
const fDay = d => d.toLocaleDateString("ru-RU", { day: "numeric", month: "short" });
const fDayFull = d => d.toLocaleDateString("ru-RU", { weekday: "short", day: "numeric", month: "long" });
const fWd = d => d.toLocaleDateString("ru-RU", { weekday: "short" });
const fTs = ts => new Date(ts * 1000).toLocaleDateString("ru-RU", { day: "numeric", month: "short", year: "numeric" });
const fTime = ts => new Date(ts * 1000).toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
function ago(ts) { const m = Math.max(0, Math.round((S.nowS - ts) / 60)); return m < 1 ? "только что" : m < 60 ? `${m} мин назад` : m < 1440 ? `${Math.round(m / 60)} ч назад` : `${Math.round(m / 1440)} дн назад`; }
function pct(a, b) { return b > 0 && a != null ? (a - b) / b * 100 : null; }
function pctHtml(p) {
  if (p == null) return `<span class="neu">—</span>`;
  if (Math.abs(p) < 5) return `<span class="neu">${p >= 0 ? "+" : ""}${Math.round(p)}%</span>`;
  return `<span class="${p > 0 ? "up" : "down"}">${p > 0 ? "▲ +" : "▼ "}${Math.round(p)}%</span>`;
}

/* ===== живое обновление: текущие числа GitHub прямо в браузере ===== */
S.liveAt = 0; S.liveBusy = false;
async function liveTotal(repo) {
  let total = 0;
  for (let pg = 1; pg <= 3; pg++) {
    const r = await gh(`/repos/${repo}/releases?per_page=100&page=${pg}`);
    if (r.status === 403 || r.status === 429) throw new Error("limit");
    if (!r.ok) throw new Error("http " + r.status);
    const list = await r.json();
    list.forEach(x => (x.assets || []).forEach(a => { total += a.download_count; }));
    if (list.length < 100) break;
  }
  return total;
}
async function liveRefresh(force) {
  if (!S.data || S.liveBusy) return false;
  const names = Object.keys(S.data.repos).filter(r => S.data.repos[r].s.length);
  if (!names.length || (!S.token && names.length > 8 && !force)) return false;
  S.liveBusy = true; let okc = 0, limited = false;
  const now = Math.floor(Date.now() / 1000);
  for (let i = 0; i < names.length && !limited; i += 4) {
    await Promise.all(names.slice(i, i + 4).map(async r => {
      try {
        let t = await liveTotal(r); const rc = S.data.repos[r], sn = rc.s, last = sn[sn.length - 1];
        S.liveBase = S.liveBase || {};
        if (!S.liveBase[r] && (rc.cur || rc.rt != null)) S.liveBase[r] = { cum: rc.tot != null ? rc.tot : last[1], raw: rc.rt != null ? rc.rt : Object.values(rc.cur).reduce((a, m) => a + Object.values(m).reduce((x, y) => x + y, 0), 0) };
        const lb = S.liveBase[r]; if (lb) t = lb.cum + Math.max(0, t - lb.raw);   // накопительный счёт, как у бота
        if (now - last[0] > 30) sn.push([now, t]); else last[1] = t;
        okc++;
      } catch (e) { if (e.message === "limit") limited = true; }
    }));
  }
  S.liveBusy = false;
  if (okc) { S.liveAt = now; S.nowS = now; S.ref = Math.max(S.ref, now); S.cache = {}; }
  S.liveLimited = limited;
  return okc > 0;
}
