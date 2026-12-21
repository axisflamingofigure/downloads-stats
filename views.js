"use strict";
/* ===== инфраструктура ===== */
const TABS = [
  { id: "overview", name: "Обзор", icon: "home" }, { id: "repos", name: "Репозитории", icon: "list" },
  { id: "trends", name: "Тренды", icon: "trend" }, { id: "analytics", name: "Аналитика", icon: "chart" }, { id: "calendar", name: "Календарь", icon: "cal" }, { id: "goals", name: "Цели", icon: "target" },
  { id: "search", name: "Поиск", icon: "search" },
  { id: "settings", name: "Настройки", icon: "sliders" }
];
const V = {
  ov: { range: 30 }, rp: { q: "", k: "today", dir: -1 },
  an: { metric: "dl", range: 28, from: "", to: "", cmp: true, cum: false, split: false },
  rl: { repo: null, tag: null }, cal: { y: null, m: null, sel: null }, se: { q: "", res: null, live: null, err: "", busy: false }
};
const A = {};
const panel = (title, body, head = "") => `<section class="panel"><div class="ph"><h2>${title}</h2><span class="sp"></span>${head}</div>${body}</section>`;
const seg = (act, items, cur) => `<div class="seg">${items.map(([v, l]) => `<button data-act="${act}" data-v="${v}" class="${String(v) === String(cur) ? "on" : ""}">${l}</button>`).join("")}</div>`;
const rname = r => r.split("/")[1] || r;
const STATS_URL = "https://tooomm.github.io/github-release-stats/";   // внешний сайт статистики релизов
const statsUrl = r => { const [o, n] = r.split("/"); return `${STATS_URL}?username=${encodeURIComponent(o)}&repository=${encodeURIComponent(n || "")}`; };
const repoLink = r => `<a href="${esc(statsUrl(r))}" target="_blank" rel="noopener" style="color:var(--text);font-weight:600" title="Открыть статистику на tooomm.github.io">${esc(r)}</a>`;
const cardLink = r => `<a href="#" class="mut" data-act="rcard" data-r="${esc(r)}" title="Карточка репозитория на этом сайте">${icon("chart")}</a>`;
const pinBtn = r => `<button class="pin ${isPin(r) ? "on" : ""}" data-act="pin" data-r="${esc(r)}" title="${isPin(r) ? "Открепить" : "Закрепить"}" aria-label="Закрепить">${isPin(r) ? "★" : "☆"}</button>`;
const ghLink = r => `<a href="https://github.com/${esc(r)}" target="_blank" rel="noopener" class="mut" title="Открыть на GitHub">${icon("ext")}</a>`;
const palette = i => `var(--c${Math.min(i + 1, 7)})`;
function toast(msg, ms = 3500) {
  const t = document.createElement("div"); t.className = "toast"; t.textContent = msg; document.body.appendChild(t);
  setTimeout(() => t.remove(), ms);
}
function modal(html) {
  closeModal();
  const m = document.createElement("div"); m.className = "modal"; m.id = "modal"; m.innerHTML = `<div>${html}</div>`;
  m.addEventListener("mousedown", e => { if (e.target === m) closeModal(); });
  document.body.appendChild(m); const i = m.querySelector("input,textarea"); if (i) i.focus();
}
const closeModal = () => { const m = $("#modal"); if (m) m.remove(); };
function askText(title, val = "", hint = "") {
  return new Promise(res => {
    modal(`<h3 style="margin-top:0">${esc(title)}</h3><div class="field"><input type="text" id="askv" value="${esc(val)}" maxlength="60"><span class="mut small">${esc(hint)}</span></div><div class="row" style="justify-content:flex-end"><button class="btn" data-act="close">Отмена</button><button class="btn primary" id="askok">Готово</button></div>`);
    const inp = $("#askv"), done = v => { closeModal(); res(v); };
    $("#askok").onclick = () => done(inp.value.trim()); inp.onkeydown = e => { if (e.key === "Enter") done(inp.value.trim()); };
    $("#modal").querySelector('[data-act=close]').onclick = () => done(null); inp.select();
  });
}
function askConfirm(text, ok = "Удалить") {
  return new Promise(res => {
    modal(`<p style="margin-top:0">${esc(text)}</p><div class="row" style="justify-content:flex-end"><button class="btn" id="cno">Отмена</button><button class="btn danger" id="cyes">${esc(ok)}</button></div>`);
    $("#cyes").onclick = () => { closeModal(); res(true); }; $("#cno").onclick = () => { closeModal(); res(false); };
  });
}
function download(name, text, type = "text/plain") {
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: type + ";charset=utf-8" }));
  a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
function noData() {
  if (S.ro) return `<div class="empty">Данных пока нет.</div>`;
  const site = detectSite();
  return `<div class="panel" style="max-width:640px;margin:30px auto"><div class="tile t-blue" style="margin-bottom:12px">${icon("download")}</div><h2 style="margin:0 0 6px">Данных пока нет</h2>
  <p class="mut" style="margin-top:0">Сайт берёт данные из вашего репозитория на GitHub: файл <b>data/history.json</b> (или <b>history.enc</b>) создаёт робот. Если сайт размещён не на GitHub Pages (например, на Netlify), укажите, откуда брать данные.</p>
  <div class="field"><label>Репозиторий с данными (владелец/название)</label><input type="text" id="siterepo" placeholder="ваш_логин/downloads-stats" value="${esc(S.site || site)}"><span class="mut small">Репозиторий должен быть публичным, ветка main.</span></div>
  <div class="row"><button class="btn primary" data-act="setsite">Подключить и загрузить</button></div>
  <p class="mut small" style="margin-bottom:0">Если репозиторий указан верно, а данных нет: во вкладке Actions репозитория запустите Collect → Run workflow и обновите страницу через минуту.</p></div>`;
}
A.setsite = () => {
  const v = $("#siterepo").value.trim().replace(/^https?:\/\/github\.com\//i, "").replace(/\/+$/, "");
  if (!/^[\w.-]+\/[\w.-]+$/.test(v)) return toast("Формат: владелец/название");
  LS.set("rs.site", v); location.reload();
};

/* ===== сохранение списка ===== */
async function persist(okMsg) {
  try {
    const r = await saveConfig();
    if (r.manual) {
      modal(`<h3 style="margin-top:0">Сохраните список вручную</h3><p class="mut small">Токен не указан, поэтому сайт не может записать файл сам. Откройте в репозитории файл <b>${esc(r.file)}</b> (карандаш), замените его содержимое на этот текст и нажмите Commit.${S.enc ? " Файл зашифрован: проще включить токен в «Настройках»." : ""}</p>
      ${S.enc ? "" : `<textarea readonly style="min-height:200px">${esc(r.text)}</textarea>`}
      <div class="row" style="margin-top:12px;justify-content:flex-end">${S.enc ? "" : `<button class="btn" data-act="copy" data-t="${esc(r.text)}">${icon("copy")} Копировать</button>`}<button class="btn" data-act="dlcfg">${icon("download")} Скачать ${esc(r.file)}</button><button class="btn primary" data-act="close">Закрыть</button></div>`);
      A._lastCfgText = r.text; render(); return false;
    }
    toast(okMsg || "Сохранено. Данные новых репозиториев появятся в течение пары минут.");
    render(); return true;
  } catch (e) {
    toast("Не удалось сохранить: " + e.message + (e.message === "GitHub 401" || e.message === "GitHub 403" || e.message === "GitHub 404" ? ". Проверьте токен и права в «Настройках»." : ""), 6000);
    return false;
  }
}

/* ===== ОБЗОР ===== */
function bestIdx(vals) {
  const nn = vals.slice(0, -1).filter(v => v != null); if (nn.length < 7) return -1;
  const mx = Math.max(...nn), sorted = nn.slice().sort((a, b) => a - b), med = sorted[sorted.length >> 1];
  if (mx < 10 || mx < med * 1.5) return -1;
  return vals.slice(0, -1).indexOf(mx);
}
function vOverview() {
  const names = activeRepos();
  if (!names.length) return noData();
  const today = dayTotal(names, 0), yest = dayTotal(names, 1), avg7 = avgDays(names, 1, 7), tot = sumTotals(names);
  const apx = matrix(names, 2).some(r => r.ap) ? "~" : "";
  const fresh = freshReleases(names);
  const leader = names.map(r => [r, (dd(r, 0) || { v: 0 }).v]).sort((a, b) => b[1] - a[1])[0];
  const days = daysAvailable(names);
  const n = Math.min(V.ov.range, Math.max(days, 2));
  const bento = bentoHtml(names, today, yest, avg7, tot, apx, leader);
  const freshHtml = fresh.length ? panel(`${icon("zap")} Свежие релизы`, `<div class="scroll"><table><thead><tr><th>Релиз</th><th>Опубликован</th><th>Скачали</th></tr></thead><tbody>${fresh.map(f => `<tr><td>${repoLink(f.repo)} <span class="mut">${esc(f.tag)}</span></td><td>${ago(f.t)}</td><td><b>${fmt(f.dl)}</b></td></tr>`).join("")}</tbody></table></div><p class="mut small" style="margin:8px 0 0">Это точное число скачиваний с момента публикации релиза.</p>`) : "";
  const lastL = lastDownloads(names), shownL = V.ov.feedAll ? lastL : lastL.slice(0, 8);
  const feedHtml = panel(`${icon("clock")} Последние скачивания`, lastTable(shownL) + (lastL.length > 8 ? `<div class="row" style="margin-top:10px"><button class="btn sm" data-act="feedmore">${V.ov.feedAll ? "Свернуть" : "Показать все (" + lastL.length + ")"}</button></div>` : "") + FEED_NOTE, `<button class="btn sm" data-act="feedrefresh">${icon("refresh")} Обновить</button>`);
  const chart = panel("Скачивания по дням", `<div id="ovchart" class="chart"></div><div class="legend"><span><i style="background:var(--blue)"></i>будни</span><span><i style="background:var(--c7)"></i>выходные</span><span><i style="background:var(--green)"></i>лучший день</span><span>~ данные неполные</span><span class="mut zhint">выделите участок мышью, чтобы увеличить</span></div>`, seg("ovrange", [[14, "14"], [30, "30"], [60, "60"]], V.ov.range));
  const rows = matrix(names, Math.min(Math.max(days, 2), V.ov.range));
  const showCols = names.length <= 12 ? names : [];
  const mxc = {}; showCols.forEach(n => mxc[n] = Math.max(1, ...rows.map(r => r.per[n] ? r.per[n].v : 0))); const mxt = Math.max(1, ...rows.map(r => r.tot || 0));
  const heat = (val, mx) => val > 0 ? `background:color-mix(in srgb,var(--blue) ${Math.round(6 + 44 * val / mx)}%,transparent)` : "";
  const tRows = V.ov.tAll ? rows : rows.slice(0, 14);
  const table = panel("Таблица по дням", `<div class="scroll ${V.ov.tAll ? "tlong" : ""}"><table class="heatt"><thead><tr><th>День</th>${showCols.map(r => `<th title="${esc(r)}">${esc(rname(r))}</th>`).join("")}<th>Всего</th></tr></thead><tbody>${tRows.map(r => `<tr><td>${esc(fDayFull(r.date))}${r.j === 0 ? ' <span class="badge">сегодня</span>' : ""}</td>${showCols.map(n => `<td style="${r.per[n] ? heat(r.per[n].v, mxc[n]) : ""}">${r.per[n] ? (r.per[n].ap ? "~" : "") + fmt(r.per[n].v) : '<span class="mut">—</span>'}</td>`).join("")}<td style="${heat(r.tot || 0, mxt)}"><b>${r.tot == null ? "—" : (r.ap ? "~" : "") + fmt(r.tot)}</b></td></tr>`).join("")}</tbody></table></div>${rows.length > 14 ? `<div class="row" style="margin-top:10px"><button class="btn sm" data-act="tmore">${V.ov.tAll ? "Свернуть до 14 дней" : "Показать ещё " + (rows.length - 14) + " дн."}</button><span class="mut small">Чем ярче ячейка, тем больше скачиваний (отдельно по каждому столбцу)</span></div>` : ""}`,
    `<button class="btn sm" data-act="xlsx" title="Excel со ссылками на все релизы и на статистику">${icon("download")} Excel со ссылками</button> <button class="btn sm" data-act="csv">${icon("download")} CSV</button>`);
  const wd = panel("В какие дни недели скачивают чаще", `<div id="wdchart" class="chart"></div>`);
  const pair = (a, b) => a && b ? `<div class="cols2">${a}${b}</div>` : (a || b);
  return oldBotBanner() + problemBanner(listRepos()) + bento + goalsMini() + hourlyPanel() + fileHoursPanel(names) + `<div class="cols2">${pinnedPanel(names)}${feedHtml}${freshHtml}</div>` + pair(chart, wd) + table;
}


/* что именно качают в репозитории: рост файлов с последнего суточного замера, а если он свежий, доли за всё время */
function fileHint(r) {
  const R = rec(r), cur = R.cur || {}, f = R.f || {}, last = (R.pt || []).length - 1, hrs = last >= 0 ? (S.ref - R.pt[last]) / 3600 : 0, g = {}, tot = {};
  Object.entries(cur).forEach(([tag, files]) => Object.entries(files).forEach(([n, c]) => {
    tot[n] = (tot[n] || 0) + c;
    const e = (f[tag] || {})[n], i = e ? last - e.o : -1;
    if (e && i >= 0 && e.c[i] != null) g[n] = (g[n] || 0) + Math.max(0, c - e.c[i]);
  }));
  const gr = Object.entries(g).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 2);
  if (hrs >= 3 && gr.length) return gr.map(([n, v]) => `${esc(n)} +${fmt(v)}`).join(" · ") + ` · за ${Math.round(hrs)} ч`;
  const sum = Object.values(tot).reduce((a, b) => a + b, 0) || 1, tr = Object.entries(tot).sort((a, b) => b[1] - a[1]).slice(0, 2);
  return tr.map(([n, v]) => `${esc(n)} ${Math.round(v / sum * 100)}%`).join(" · ");
}

/* блок «Что важно сейчас» на обзоре: лидеры дня, отклонения от нормы, популярные файлы */
function insightsHtml(names) {
  const lead = names.map(r => ({ r, v: (dd(r, 0) || { v: 0 }).v })).filter(x => x.v > 0).sort((a, b) => b.v - a.v).slice(0, 4);
  const mxl = Math.max(1, ...lead.map(x => x.v)), flags = [];
  if (daysAvailable(names) >= 9) names.forEach(r => {
    const y = dd(r, 1); if (!y) return; let sm = 0, k = 0;
    for (let j = 2; j <= 29; j++) { const d = dd(r, j); if (d) { sm += d.v; k++; } }
    if (k < 7) return; const avg = sm / k;
    if (avg > 0 && y.v / avg >= 1.5 && y.v - avg >= 10) flags.push(`<span class="badge new">▲ ${esc(rname(r))}: вчера ${fmt(y.v)}, обычно ${fmt1(avg)}</span>`);
    else if (avg >= 10 && y.v / avg <= .5) flags.push(`<span class="badge hot">▼ ${esc(rname(r))}: вчера ${fmt(y.v)}, обычно ${fmt1(avg)}</span>`);
  });
  const files = {};
  names.forEach(r => Object.values(rec(r).cur || {}).forEach(t => Object.entries(t).forEach(([n, c]) => { files[n] = (files[n] || 0) + c; })));
  const fl = Object.entries(files).sort((a, b) => b[1] - a[1]).slice(0, 5), ft = Object.values(files).reduce((a, b) => a + b, 0) || 1, mxf = fl.length ? fl[0][1] : 1;
  const left = panel("Что качают сегодня", (flags.length ? `<div class="row" style="margin-bottom:8px">${flags.slice(0, 4).join("")}</div>` : "") +
    (lead.length ? lead.map((x, i) => `<div class="res"><span class="badge">${i + 1}</span><div class="sp">${repoLink(x.r)}<p>${fileHint(x.r)}</p></div><div style="width:70px;flex:none"><div class="bv" style="min-width:0"><i style="width:${Math.max(4, x.v / mxl * 100)}%"></i></div></div><b style="min-width:50px;text-align:right">+${fmt(x.v)}</b></div>`).join("") : '<div class="empty">Сегодня пока без скачиваний</div>'));
  const right = panel("Какие файлы скачивают чаще", fl.length ? fl.map(([n, c]) => `<div class="res"><div class="sp" title="${esc(n)}">${esc(n)}</div><div style="width:70px;flex:none"><div class="bv" style="min-width:0"><i style="width:${Math.max(4, c / mxf * 100)}%"></i></div></div><b style="min-width:62px;text-align:right">${Math.round(c / ft * 100)}%</b></div>`).join("") + '<p class="mut small" style="margin:6px 0 0">Доля от всех скачиваний файлов за всё время.</p>' : '<div class="empty">Появится после первого сбора по файлам</div>');
  return `<div class="two">${left}${right}</div>`;
}

function aOverview() {
  hourlyDraw();
  const nm = activeRepos(); flashNew(dayTotal(nm, 0) || 0); setTimeout(maybeConfetti, 700);
  const names = activeRepos(); if (!names.length) return;
  const days = daysAvailable(names), n = Math.min(V.ov.range, Math.max(days, 2));
  const el = $("#ovchart"), series = [];
  for (let j = n - 1; j >= 0; j--) series.push({ j, v: dayTotal(names, j), d: dayDate(j), ap: names.some(r => dd(r, j) && dd(r, j).ap) });
  const vals = series.map(s => s.v), bi = bestIdx(vals), dim = new Set();
  series.forEach((s, i) => { const w = s.d.getDay(); if (w === 0 || w === 6) dim.add(i); });
  Charts.mount(el, () => barChart(el, {
    labels: series.map(s => fDay(s.d)), values: vals, approx: series.map(s => s.ap), hl: bi >= 0 ? new Set([bi]) : null, dim,
    tip: i => `<b>${esc(fDayFull(series[i].d))}</b>${vals[i] == null ? "нет данных" : (series[i].ap ? "~" : "") + fmt(vals[i]) + " скачиваний"}`
  }));
  const el2 = $("#wdchart"), sum = [0, 0, 0, 0, 0, 0, 0], cnt = [0, 0, 0, 0, 0, 0, 0];
  for (let j = 1; j < Math.min(days, 57); j++) { const t = dayTotal(names, j); if (t != null) { const w = (dayDate(j).getDay() + 6) % 7; sum[w] += t; cnt[w]++; } }
  const avg = sum.map((s, i) => cnt[i] ? s / cnt[i] : null), nn = avg.filter(v => v != null);
  const mean = nn.length ? nn.reduce((a, b) => a + b, 0) / nn.length : 0, total = cnt.reduce((a, b) => a + b, 0);
  const mx = nn.length ? Math.max(...nn) : 0;
  const hl = total >= 14 && mx >= mean * 1.15 && mx >= 5 ? new Set([avg.indexOf(mx)]) : null;
  const wl = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
  Charts.mount(el2, () => barChart(el2, { labels: wl, values: avg.map(v => v == null ? null : Math.round(v * 10) / 10), hl, h: 200, tip: i => `<b>${wl[i]}</b>${avg[i] == null ? "нет данных" : fmt1(avg[i]) + " в среднем"}${cnt[i] ? `<br><span class="mut">дней в выборке: ${cnt[i]}</span>` : ""}` }));
}
A.ovrange = el => { V.ov.range = +el.dataset.v; render(); };
A.csv = () => {
  const names = activeRepos(), days = daysAvailable(names), rows = matrix(names, Math.max(days, 1));
  const head = ["Дата", ...names, "Всего"].join(";");
  const body = rows.filter(r => r.tot != null).map(r => [iso(r.date), ...names.map(n => r.per[n] ? Math.round(r.per[n].v) : ""), Math.round(r.tot)].join(";"));
  download(`downloads-${iso(new Date())}.csv`, "﻿" + [head, ...body].join("\r\n"), "text/csv");
};

/* ===== РЕПОЗИТОРИИ ===== */
function repoRows() {
  const q = lc(V.rp.q.trim()), act = activeRepos().filter(r => !q || lc(r).includes(q));
  const rows = act.map(r => {
    const t = dd(r, 0), y = dd(r, 1), a = repoAvg7(r), spk = []; for (let j = 13; j >= 0; j--) { const d = dd(r, j); spk.push(d ? d.v : null); }
    return { r, total: totalOf(r), today: t ? t.v : null, yest: y ? y.v : null, avg: a, grow: growthSince(r), since: rec(r).s[0][0], spk };
  });
  const k = V.rp.k;
  rows.sort((a, b) => k === "r" ? V.rp.dir * a.r.localeCompare(b.r) : V.rp.dir * ((a[k] == null ? -1 : a[k]) - (b[k] == null ? -1 : b[k])));
  return rows.map((o, i) => [o, i]).sort((a, b) => (isPin(b[0].r) - isPin(a[0].r)) || a[1] - b[1]).map(x => x[0]);
}
function repoTableHtml() {
  const rows = repoRows(), pend = pendingRepos().filter(r => !V.rp.q || lc(r).includes(lc(V.rp.q))), all = curList() === "*";
  const th = (k, t) => `<th class="s" data-act="sort" data-k="${k}">${t}${V.rp.k === k ? (V.rp.dir > 0 ? " ▲" : " ▼") : ""}</th>`;
  const x = r => all || S.ro ? "" : `<button class="x" data-act="rmrepo" data-r="${esc(r)}" title="Убрать из списка">${icon("x")}</button>`;
  if (!rows.length && !pend.length) return `<div class="empty">${V.rp.q ? "Среди добавленных ничего не найдено" : "В этом списке пока пусто. Добавьте репозитории выше."}</div>`;
  const cardsM = `<div class="rcards ${V.rp.view === "table" ? "" : "tiles"}">${rows.map(o => `<div class="rc"><div class="rc-h">${pinBtn(o.r)}<span class="rc-n">${repoLink(o.r)}</span> ${cardLink(o.r)} ${ghLink(o.r)}${probBadge(o.r)}<span class="sp"></span>${x(o.r)}</div><div class="rc-b"><div class="rc-t"><b>${fmt(o.total)}</b><small>всего</small></div><div><b>${fmt(o.today)}</b><small>сегодня</small></div><div><b>${fmt(o.yest)}</b><small>вчера</small></div><div><b>${fmt1(o.avg)}</b><small>в день</small></div></div><div class="rc-s">${spark(o.spk)}</div></div>`).join("")}</div>`;
  return cardsM + `<div class="scroll rtab ${V.rp.view === "table" ? "" : "hidetab"}"><table><thead><tr>${th("r", "Репозиторий").replace('<th class="s"', '<th class="s" style="text-align:left"')}${th("total", "Всего")}${th("today", "Сегодня")}${th("yest", "Вчера")}${th("avg", "Ср. в день")}${th("grow", "С добавления")}<th>14 дней</th><th></th></tr></thead><tbody>
  ${rows.map(o => `<tr><td class="name">${pinBtn(o.r)}${repoLink(o.r)} ${cardLink(o.r)} ${ghLink(o.r)}${probBadge(o.r)}</td><td><b>${fmt(o.total)}</b></td><td>${fmt(o.today)}</td><td>${fmt(o.yest)}</td><td>${fmt1(o.avg)}</td><td title="с ${fTs(o.since)}">${o.grow > 0 ? "+" + fmt(o.grow) : "0"}</td><td>${spark(o.spk)}</td><td>${x(o.r)}</td></tr>`).join("")}
  ${pend.map(r => `<tr><td class="name">${esc(r)} ${repoProblem(r) ? probBadge(r) : '<span class="badge hot">ждёт первого сбора</span>'}</td><td colspan="6" class="mut" style="text-align:left">${repoProblem(r) ? esc(repoProblem(r).text[0].toUpperCase() + repoProblem(r).text.slice(1)) + ". Проверьте написание или удалите из списка." : "Данные появятся после ближайшего запуска робота (до 10 минут)."}</td><td>${x(r)}</td></tr>`).join("")}</tbody></table></div>`;
}
function probBadge(r) { const p = repoProblem(r); return p ? ` <span class="badge" style="background:color-mix(in srgb,var(--red,#e5484d) 20%,transparent);color:var(--red,#e5484d);border-color:transparent" title="${esc(p.text)} (с ${esc(p.since)})">ошибка</span>` : ""; }
function vRepos() {
  const names = listNames(), cur = curList();
  const chips = `<div class="lists">${names.map(n => `<span class="chip ${n === cur ? "on" : ""}" data-act="pick" data-v="${esc(n)}">${esc(n)} <span class="mut">${listRepos(n).length}</span></span>`).join("")}<span class="chip ${cur === "*" ? "on" : ""}" data-act="pick" data-v="*">Все списки</span></div>`;
  const mgmt = `<div class="row" style="margin-top:12px"><button class="btn sm" data-act="newlist">${icon("plus")} Новый список</button><button class="btn sm" data-act="renlist" ${cur === "*" ? "disabled" : ""}>${icon("pencil")} Переименовать</button><button class="btn sm danger" data-act="dellist" ${cur === "*" || names.length < 2 ? "disabled" : ""}>${icon("trash")} Удалить список</button></div>`;
  const add = `<div class="field"><label for="addtxt">Добавить репозитории в «${esc(cur === "*" ? names[0] : cur)}»</label><textarea id="addtxt" placeholder="по одному в строке:&#10;владелец/репозиторий&#10;https://github.com/владелец/репозиторий&#10;user: логин  (все репозитории пользователя)"></textarea></div><div class="row"><button class="btn primary" data-act="addrepos">${icon("plus")} Добавить</button>${S.token ? "" : `<span class="mut small">Без токена сайт покажет текст для ручной вставки. Токен вводится один раз в «Настройках».</span>`}</div>`;
  return (S.ro ? panel("Списки", chips) : panel("Списки", chips + mgmt) + panel("Добавить", add)) +
    panel("Репозитории", `<div class="toolbar"><div class="seg vsw"><button class="${V.rp.view === "table" ? "" : "on"}" data-act="rview" data-v="tiles">Плитки</button><button class="${V.rp.view === "table" ? "on" : ""}" data-act="rview" data-v="table">Таблица</button></div><button class="btn sm" data-act="xlsx" title="Excel со ссылками на все релизы и на статистику">${icon("download")} Excel</button><input type="search" data-in="rq" placeholder="Поиск среди добавленных" value="${esc(V.rp.q)}" style="flex:1;min-width:180px"></div><div id="rtable">${repoTableHtml()}</div><p class="mut small" style="margin:10px 0 0">Название открывает статистику на tooomm.github.io, иконка с диаграммой — карточку на этом сайте, звёздочка закрепляет. Крестик убирает репозиторий из списка, накопленная история сохраняется в архиве.</p>`) + archivePanel();
}
function archiveRows() {
  const arc = S.data.archive || {};
  return Object.keys(arc).filter(r => !S.data.repos[r] && arc[r].s && arc[r].s.length).map(r => {
    const s = arc[r].s; return { r, total: s[s.length - 1][1], first: s[0][0], last: s[s.length - 1][0], grow: s[s.length - 1][1] - s[0][1] };
  }).sort((a, b) => b.last - a.last);
}
function archivePanel() {
  const rows = archiveRows(); if (!rows.length) return "";
  const back = r => S.ro ? "" : `<button class="btn sm" data-act="restore" data-r="${esc(r)}" title="Вернуть в список «${esc(curList() === "*" ? listNames()[0] : curList())}»">${icon("plus")} Вернуть</button>`;
  return panel(`${icon("folder")} Архив <span class="mut" style="font-weight:500">${rows.length}</span>`, `<div class="scroll"><table><thead><tr><th style="text-align:left">Репозиторий</th><th>Всего</th><th>Прирост за время учёта</th><th style="text-align:left">История</th><th></th></tr></thead><tbody>${rows.map(o => `<tr><td class="name"><a href="#" data-act="rcard" data-r="${esc(o.r)}" style="color:var(--text);font-weight:600" title="Открыть статистику">${esc(o.r)}</a> ${cardLink(o.r)} ${ghLink(o.r)}</td><td><b>${fmt(o.total)}</b></td><td>${o.grow > 0 ? "+" + fmt(o.grow) : "0"}</td><td class="mut small" style="text-align:left">${esc(fTs(o.first))} — ${esc(fTs(o.last))}</td><td>${back(o.r)}</td></tr>`).join("")}</tbody></table></div><p class="mut small" style="margin:10px 0 0">Сюда попадают репозитории, убранные из списков или удалённые с GitHub. Их история хранится без срока, а нажатие на название открывает статистику. «Вернуть» снова добавляет репозиторий в список, и учёт продолжится с того же места. Удалить навсегда можно в «Настройках».</p>`);
}
A.restore = async el => {
  const r = el.dataset.r, names = listNames(), cfg = ensureCfg(), target = curList() === "*" ? names[0] : curList();
  const c = cfg[target] || (cfg[target] = { users: [], repos: [], skip: [] });
  c.skip = c.skip.filter(x => lc(x) !== lc(r));
  if (!c.repos.some(x => lc(x) === lc(r))) c.repos.push(r);
  await persist(`«${r}» возвращён в «${target}». История продолжится после ближайшего замера.`);
};
A.sort = el => { const k = el.dataset.k; if (V.rp.k === k) V.rp.dir *= -1; else { V.rp.k = k; V.rp.dir = k === "r" ? 1 : -1; } $("#rtable").innerHTML = repoTableHtml(); };
A.pick = el => { S.list = el.dataset.v; LS.set("rs.list", S.list); render(); };
A.scope = el => { S.scope = el.dataset.r; closeModal(); if (el.dataset.go) { if (S.tab === "analytics") render(); else location.hash = "#/analytics"; } else if (S.tab === "analytics") render(); };
A.rmrepo = async el => {
  const r = el.dataset.r, name = curList(), c = ensureCfg()[name]; if (!c) return;
  const i = c.repos.findIndex(x => lc(x) === lc(r));
  if (i >= 0) c.repos.splice(i, 1); else if (!c.skip.some(x => lc(x) === lc(r))) c.skip.push(r);
  await persist("Убрано из списка. История сохранена в архиве.");
};
A.addrepos = async () => {
  const txt = $("#addtxt").value.trim(); if (!txt) return toast("Впишите хотя бы один репозиторий");
  const parsed = parseConfig(txt), p = Object.values(parsed).reduce((a, c) => ({ users: a.users.concat(c.users), repos: a.repos.concat(c.repos) }), { users: [], repos: [] });
  if (!p.users.length && !p.repos.length) return toast("Не удалось распознать. Формат: владелец/репозиторий");
  const names = listNames(), cfg = ensureCfg(), target = curList() === "*" ? names[0] : curList();
  const c = cfg[target] || (cfg[target] = { users: [], repos: [], skip: [] });
  let added = 0;
  p.repos.forEach(r => { c.skip = c.skip.filter(x => lc(x) !== lc(r)); if (!c.repos.some(x => lc(x) === lc(r))) { c.repos.push(r); added++; } });
  p.users.forEach(u => { if (!c.users.some(x => lc(x) === lc(u))) { c.users.push(u); added++; } });
  if (!added) return toast("Все они уже в списке");
  if (await persist(`Добавлено: ${added}. Первые данные появятся в течение часа.`)) { }
};
A.newlist = async () => {
  const n = await askText("Название нового списка", "", "Например: Конкуренты, Утилиты, Клиентам"); if (!n) return;
  const cfg = ensureCfg(); if (cfg[n]) return toast("Такой список уже есть");
  cfg[n] = { users: [], repos: [], skip: [] }; S.list = n; LS.set("rs.list", n); await persist("Список создан");
};
A.renlist = async () => {
  const old = curList(), n = await askText("Новое название списка", old); if (!n || n === old) return;
  const cfg = ensureCfg(); if (cfg[n]) return toast("Такой список уже есть");
  const next = {}; Object.keys(cfg).forEach(k => next[k === old ? n : k] = cfg[k]); S.cfg = next;
  if (S.data.lists[old]) { S.data.lists[n] = S.data.lists[old]; delete S.data.lists[old]; }
  S.list = n; LS.set("rs.list", n); await persist("Список переименован");
};
A.dellist = async () => {
  const old = curList(); if (!(await askConfirm(`Удалить список «${old}»? Сами репозитории и их история останутся в архиве.`))) return;
  const cfg = ensureCfg(); delete cfg[old]; S.list = Object.keys(cfg)[0]; LS.set("rs.list", S.list); await persist("Список удалён");
};
A.copy = el => { navigator.clipboard && navigator.clipboard.writeText(el.dataset.t).then(() => toast("Скопировано")); };
A.dlcfg = async () => { const t = A._lastCfgText || S.cfgText || ""; download(S.enc ? "repos.enc" : "repos.txt", S.enc ? await encryptText(t, S.password) : t); };
A.close = () => closeModal();

function dayIndexOf(t) { for (let j = 0; j < 1500; j++) if (midnight(j) <= t) return j; return 1500; }


/* ===== лента скачиваний: по замерам счётчика ===== */
/* ===== единый стиль: кольцо, бенто, анимация ===== */
function ringSvg(pct, size = 150, done = false, w = 13) {
  const r = (size - w) / 2 - 2, C = 2 * Math.PI * r, p = Math.max(0, Math.min(1, pct));
  return `<svg class="ring" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}"><defs><linearGradient id="rg${size}" x1="0" x2="1" y1="0" y2="1"><stop offset="0" style="stop-color:${done ? "var(--green)" : "var(--ring1,#ffd27a)"}"/><stop offset="1" style="stop-color:${done ? "var(--green)" : "var(--blue)"}"/></linearGradient></defs><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--card2)" stroke-width="${w}"/><circle class="rarc" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="url(#rg${size})" stroke-width="${w}" stroke-linecap="round" pathLength="1" stroke-dasharray="1" ${p <= 0 ? 'opacity="0"' : ""} stroke-dashoffset="${(1 - p).toFixed(4)}" style="--off:${(1 - p).toFixed(4)}" transform="rotate(-90 ${size / 2} ${size / 2})"/></svg>`;
}
function areaSvg(vals) {
  const n = vals.length, mx = Math.max(1, ...vals.map(x => x || 0)), W = 300, H = 80;
  const pts = vals.map((x, i) => [(i / (n - 1) * W).toFixed(1), (H - 4 - (x || 0) / mx * (H - 12)).toFixed(1)]);
  const d = "M" + pts.map(p => p.join(" ")).join("L");
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" class="area"><defs><linearGradient id="hga" x1="0" x2="0" y1="0" y2="1"><stop offset="0" style="stop-color:var(--blue);stop-opacity:.45"/><stop offset="1" style="stop-color:var(--blue);stop-opacity:0"/></linearGradient></defs><path class="afill" d="${d}L${W} ${H}L0 ${H}Z" fill="url(#hga)"/><path class="ln" pathLength="1" d="${d}" fill="none" style="stroke:var(--blue)" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>`;
}
function barsSvg(vals, target) {
  const n = vals.length, mx = Math.max(1, target || 0, ...vals.map(x => x || 0)) * 1.08, W = 300, H = 90, bw = W / n;
  const tl = target ? `<line x1="0" x2="${W}" y1="${(H - target / mx * H).toFixed(1)}" y2="${(H - target / mx * H).toFixed(1)}" style="stroke:var(--green)" stroke-dasharray="3 4" vector-effect="non-scaling-stroke" opacity=".8"/>` : "";
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" class="bars"><defs><linearGradient id="hgb" x1="0" x2="0" y1="0" y2="1"><stop offset="0" style="stop-color:var(--blue)"/><stop offset="1" style="stop-color:var(--blue);stop-opacity:.12"/></linearGradient><linearGradient id="hgg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" style="stop-color:var(--green)"/><stop offset="1" style="stop-color:var(--green);stop-opacity:.15"/></linearGradient></defs>${vals.map((x, i) => { const h = Math.max(x ? 2 : 0, (x || 0) / mx * H); return `<rect class="bv" x="${(i * bw + bw * .14).toFixed(1)}" y="${(H - h).toFixed(1)}" width="${(bw * .72).toFixed(1)}" height="${h.toFixed(1)}" rx="3" fill="url(#${target && x >= target ? "hgg" : "hgb"})" ${i === n - 1 ? 'style="stroke:var(--blue)" stroke-width="1" vector-effect="non-scaling-stroke"' : ""}/>`; }).join("")}${tl}</svg>`;
}
function bentoHtml(names, today, yest, avg7, tot, apx, leader) {
  const vals = []; for (let j = 13; j >= 0; j--) vals.push(dayTotal(names, j));
  const dg = goalsGet().find(x => x.type === "day"), go = dg ? goalDay(dg) : null;
  const last = lastDownloads(names)[0], upd = S.liveAt || S.ref;
  let ringTile;
  if (go) ringTile = `<a class="bx b-ring ${go.done ? "done" : ""}" href="#/goals" id="ringtile"><h4>ЦЕЛЬ ДНЯ${dg.repo !== "*" ? " · " + esc(rname(dg.repo)) : ""}</h4><div class="rng">${ringSvg(go.pct / 100, 150, go.done)}<div><b data-count="${Math.floor(go.pct)}" data-suf="%">${Math.floor(go.pct)}%</b><span>${fmt(go.today)} из ${fmt(dg.target)}</span></div></div><div class="sub">${go.done ? `<b style="color:var(--green)">Цель дня выполнена</b>` : go.proj != null ? "прогноз к вечеру ≈ " + fmt(go.proj) : "осталось " + fmt(go.rem)}</div></a>`;
  else ringTile = `<a class="bx b-ring" href="#/goals"><h4>ЦЕЛЬ ДНЯ</h4><div class="rng">${ringSvg(0)}<div><b>—</b><span>не задана</span></div></div><div class="sub">${S.ro ? "" : "Нажмите, чтобы задать"}</div></a>`;
  const el = S.nowS - midnight(0), at = t => names.reduce((a, r) => { const s = rec(r).s; return a + (s.length ? valueAt(s, t)[0] : 0); }, 0);
  const dd1 = today - (at(midnight(1) + el) - at(midnight(1)));
  const ago2 = Math.max(0, Math.round((Date.now() / 1000 - upd) / 60));
  return `<div class="bento">
   <div class="bx b-hero"><h4><i class="live"></i>СКАЧИВАНИЙ СЕГОДНЯ${S.list === "*" ? "" : " · " + esc(curList())} <span class="mut">· обновлено ${ago2 < 1 ? "только что" : ago2 < 60 ? ago2 + " мин назад" : esc(ago(upd))}</span></h4>
    <div class="big" id="bigtoday"><span>${apx}</span><b data-count="${today || 0}">${fmt(today || 0)}</b></div>
    <div class="sub"><span class="${dd1 >= 0 ? "up" : "dn"}">${dd1 >= 0 ? "▲ +" : "▼ "}${fmt(dd1)}</span> к вчерашнему дню на это же время · вчера ${fmt(yest)}</div>
    <div class="hch">${areaSvg(vals)}</div></div>
   ${ringTile}
   <div class="bx"><h4>ВСЕГО</h4><div class="mid" data-count="${tot}">${fmt(tot)}</div><div class="sub">${names.length} ${names.length % 10 === 1 && names.length % 100 !== 11 ? "репозиторий" : names.length % 10 >= 2 && names.length % 10 <= 4 && (names.length % 100 < 12 || names.length % 100 > 14) ? "репозитория" : "репозиториев"}</div></div>
   <div class="bx">${leader && leader[1] > 0 ? `<h4>ЛИДЕР ДНЯ</h4><div class="mid nm"><a href="#" data-act="rcard" data-r="${esc(leader[0])}">${esc(rname(leader[0]))}</a></div><div class="sub">+${fmt(leader[1])} сегодня</div>` : `<h4>ЛИДЕР ДНЯ</h4><div class="mid nm mut">—</div><div class="sub">сегодня пока без скачиваний</div>`}</div>
   <div class="bx"><h4>В ДЕНЬ ЗА 7 ДНЕЙ</h4><div class="mid">${fmt1(avg7)}</div><div class="sub">средний прирост</div></div>
   <div class="bx"><h4>ПОСЛЕДНЕЕ СКАЧИВАНИЕ</h4><div class="mid nm">${last && last.t ? esc(ago(last.t)) : "—"}</div><div class="sub">${last && last.t ? esc(rname(last.r)) + " · " + esc(whenStr(last.t)) : ""}</div></div>
   <a class="bx b-chart" href="#/analytics"><h4>14 ДНЕЙ <span class="mut">· последний столбец сегодня${dg ? ", пунктир цель дня" : ""}</span></h4><div class="ch">${barsSvg(vals, dg && dg.repo === "*" ? dg.target : 0)}</div></a>
  </div>`;
}
/* анимация: только при открытии вкладки или загрузке */
function playAnim() {
  if (!document.body.classList.contains("anim")) return;
  if (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  document.querySelectorAll("[data-count]").forEach(el => {
    const to = +el.dataset.count, suf = el.dataset.suf || "", t0 = performance.now(), dur = 900;
    if (!(to > 0)) return;
    const step = t => { const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3); el.textContent = fmt(Math.round(to * e)) + suf; if (k < 1) requestAnimationFrame(step); };
    el.textContent = "0" + suf; requestAnimationFrame(step);
  });
}
function updStrip() {
  const el = $("#gstrip"); if (!el) return;
  const g = S.data && goalsGet().find(x => x.type === "day"); if (!g) { el.style.display = "none"; return; }
  const o = goalDay(g); el.style.display = ""; el.classList.toggle("done", o.done);
  el.style.setProperty("--gp", Math.min(100, o.pct).toFixed(1) + "%");
  el.title = `Цель дня: ${fmt(o.today)} из ${fmt(g.target)} (${Math.floor(o.pct)}%)`;
}
function logoDrop() { const l = $(".logo"); if (!l) return; l.classList.remove("drop"); void l.offsetWidth; l.classList.add("drop"); }
window.addEventListener("scroll", () => { const t = $(".top"); if (t) t.classList.toggle("scrolled", window.scrollY > 8); }, { passive: true });
function flashNew(today) {
  const key = S.list + "|" + dayDate(0).toDateString(), prev = S.flash && S.flash.k === key ? S.flash.v : null;
  S.flash = { k: key, v: today };
  if (prev == null || !(today > prev)) return;
  const b = $("#bigtoday"); if (!b) return;
  b.classList.remove("flash"); void b.offsetWidth; b.classList.add("flash"); logoDrop();
  b.insertAdjacentHTML("beforeend", `<em class="plus">+${fmt(today - prev)}</em>`);
}
function confetti(host) {
  if (!host || (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches)) return;
  const cols = ["#f5a623", "#ffd27a", "#43b26d", "#a78bfa", "#ececf0"];
  for (let i = 0; i < 60; i++) {
    const e = document.createElement("i"); e.className = "cf";
    e.style.cssText = `left:${10 + Math.random() * 80}%;background:${cols[i % 5]};--dx:${(Math.random() - .5) * 160}px;--rot:${Math.random() * 720}deg;animation-delay:${Math.random() * .25}s;animation-duration:${1.4 + Math.random() * .9}s`;
    host.appendChild(e); setTimeout(() => e.remove(), 2800);
  }
}
function maybeConfetti() {
  const g = goalsGet().find(x => x.type === "day"); if (!g) return;
  const o = goalDay(g); if (!o.done) return;
  const key = g.id + "|" + dayDate(0).toDateString(); if (LS.get("rs.conf") === key) return;
  LS.set("rs.conf", key); confetti($("#ringtile"));
}
function pinnedPanel(names) {
  const pn = names.filter(isPin); if (!pn.length) return "";
  const last = {}; lastDownloads(pn).forEach(x => last[x.r] = x.t);
  return panel("★ Закреплённые", `<div class="pins">${pn.map(r => { const t = dd(r, 0); return `<a href="#" class="pcard" data-act="rcard" data-r="${esc(r)}"><b>${esc(rname(r))}</b><span class="mut small">${esc(r.split("/")[0])}</span><div class="pv">${t ? (t.ap ? "~" : "") + fmt(t.v) : "—"}<small>сегодня</small></div><div class="mut small">всего ${fmt(totalOf(r))} · ${last[r] ? "скачали " + esc(whenStr(last[r])) : "скачиваний пока нет"}</div></a>`; }).join("")}</div>`);
}
function oldBotBanner() {
  if (!S.data || S.data.fix) return "";
  return `<div class="panel" style="border-color:var(--orange,#f5a623);margin-bottom:12px"><b style="color:var(--orange,#f5a623)">${icon("x")} Робот в репозитории устаревший</b><p style="margin:6px 0 0">Он ещё считает по-старому: при замене файла счётчик GitHub обнуляется, и скачивания пропадают. Загрузите в репозиторий новый файл <b>collect.py</b> из последнего обновления и запустите Actions → Collect → Run workflow. Эта надпись исчезнет, когда робот отработает по-новому.</p></div>`;
}
function problemBanner(names) {
  const bad = names.map(r => [r, repoProblem(r)]).filter(x => x[1]);
  if (!bad.length) return "";
  return `<div class="panel" style="border-color:var(--red,#e5484d);margin-bottom:12px"><b style="color:var(--red,#e5484d)">${icon("x")} Проблемы с репозиториями: ${bad.length}</b>${bad.map(([r, p]) => `<div style="margin-top:6px"><a href="#" data-act="rcard" data-r="${esc(r)}"><b>${esc(r)}</b></a> ${ghLink(r)} — ${esc(p.text)} <span class="mut small">· с ${esc(p.since)}</span></div>`).join("")}<p class="mut small" style="margin:8px 0 0">Робот продолжает проверять эти репозитории, накопленная история сохранена. Если проблема исчезнет (например, вы загрузили файл), надпись пропадёт сама. Если репозиторий больше не нужен, уберите его в «Репозиториях» или удалите навсегда в «Настройках».</p></div>`;
}
function feedEvents(names, t0, t1) {
  const ev = [];
  names.forEach(r => { const s = rec(r).s; for (let i = s.length - 1; i >= 1 && s[i][0] >= t0; i--) { if (s[i][0] >= t1) continue; const d = s[i][1] - s[i - 1][1]; if (d > 0) ev.push({ r, t: s[i][0], from: s[i - 1][0], d }); } });
  return ev.sort((a, b) => b.t - a.t);
}
function lastDownloads(names) {
  return names.map(r => { const s = rec(r).s; let t = 0; for (let i = s.length - 1; i >= 1; i--) if (s[i][1] > s[i - 1][1]) { t = s[i][0]; break; } return { r, t }; }).sort((a, b) => b.t - a.t);
}
function whenStr(ts) {
  const d = new Date(ts * 1000), tm = d.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
  const k = dayIndexOf(ts);
  return (k === 0 ? "сегодня" : k === 1 ? "вчера" : d.toLocaleDateString("ru-RU", { day: "numeric", month: "short" })) + ", " + tm;
}
function lastTable(rows) {
  return `<div class="scroll"><table><tbody>${rows.map(e => `<tr><td class="name" style="text-align:left">${repoLink(e.r)}</td><td style="text-align:right">${e.t ? `<b>${whenStr(e.t)}</b></td><td class="mut small" style="text-align:right">${ago(e.t)}` : `<span class="mut">нет данных</span></td><td>`}</td></tr>`).join("")}</tbody></table></div>`;
}
function feedTable(ev, withDay) {
  if (!ev.length) return '<div class="empty">Скачиваний в этот период не было</div>';
  const tm = ts => new Date(ts * 1000).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
  const span = e => { const m = Math.round((e.t - e.from) / 60); return m < 90 ? `за ${m} мин` : m < 2880 ? `за ${Math.round(m / 60)} ч` : `за ${Math.round(m / 1440)} дн`; };
  return `<div class="scroll"><table><tbody>${ev.map(e => `<tr><td style="width:${withDay ? 118 : 60}px"><b>${withDay ? esc(new Date(e.t * 1000).toLocaleDateString("ru-RU", { day: "numeric", month: "short" })) + ", " : ""}${tm(e.t)}</b></td><td class="name" style="text-align:left">${repoLink(e.r)}</td></tr>`).join("")}</tbody></table></div>`;
}
const FEED_NOTE = '<p class="mut small" style="margin:10px 0 0">Время — момент последнего замера, когда счётчик вырос (замеры примерно каждые 10 минут). GitHub не сообщает точное время скачивания.</p>';
A.feedmore = () => { V.ov.feedAll = !V.ov.feedAll; render(); };
A.feedrefresh = async () => { const ok = await liveRefresh(true); if (ok) { render(); toast("Обновлено с GitHub"); } else toast("Не удалось обновить, попробуйте позже"); };

/* ===== ТРЕНДЫ ===== */
function rank(title, ic, rows, fmtv, hint) {
  const mx = Math.max(1, ...rows.map(r => r.v));
  return panel(`${icon(ic)} ${title}`, rows.length ? rows.map((r, i) => `<div class="res"><span class="badge">${i + 1}</span><div class="sp">${repoLink(r.r)}${r.sub ? `<p>${r.sub}</p>` : ""}</div><div style="width:70px;flex:none"><div class="bv" style="min-width:0"><i style="width:${Math.max(3, r.v / mx * 100)}%"></i></div></div><b style="min-width:70px;text-align:right">${fmtv(r)}</b></div>`).join("") : `<div class="empty">${hint}</div>`);
}
function vTrends() {
  const names = activeRepos(); if (!names.length) return noData();
  const days = daysAvailable(names);
  const val = (r, j) => { const d = dd(r, j); return d ? d.v : 0; };
  const top = (fn, cnt = 5) => names.map(r => ({ r, v: fn(r) })).filter(x => x.v > 0).sort((a, b) => b.v - a.v).slice(0, cnt);
  const t0 = top(r => val(r, 0)), t1 = top(r => val(r, 1)), t7 = top(r => { let s = 0; for (let j = 0; j < 7; j++) s += val(r, j); return s; });
  const plus = r => "+" + fmt(r.v);
  // рост: средние за 7 дней против предыдущих 7
  const growth = [];
  if (days >= 15) names.forEach(r => {
    const a = repoAvg7(r); let s = 0, k = 0; for (let j = 8; j <= 14; j++) { const d = dd(r, j); if (d) { s += d.v; k++; } }
    const b = k >= 5 ? s / k : null;
    if (a != null && b != null && a * 7 >= 20 && b * 7 >= 10 && a > b) growth.push({ r, v: (a - b) / b * 100, sub: `${fmt1(b)} → ${fmt1(a)} в день` });
  });
  growth.sort((a, b) => b.v - a.v);
  const spikes = [], drops = [];
  if (days >= 9) names.forEach(r => {
    const y = dd(r, 1); if (!y) return; let s = 0, k = 0;
    for (let j = 2; j <= 29; j++) { const d = dd(r, j); if (d) { s += d.v; k++; } }
    if (k < 7) return; const avg = s / k;
    if (avg > 0 && y.v / avg >= 1.5 && y.v - avg >= 10) spikes.push({ r, v: y.v / avg, sub: `вчера ${fmt(y.v)}, обычно ${fmt1(avg)}` });
    else if (avg >= 10 && y.v / avg <= .5) drops.push({ r, v: avg / Math.max(y.v, 1), sub: `вчера ${fmt(y.v)}, обычно ${fmt1(avg)}`, y: y.v, avg });
  });
  spikes.sort((a, b) => b.v - a.v); drops.sort((a, b) => b.v - a.v);
  return `<div class="two">${rank("Лидеры сегодня", "star", t0, plus, "Сегодня пока никто не скачивал")}${rank("Лидеры вчера", "star", t1, plus, "Нет данных за вчера")}</div>
  ${rank("Лидеры за 7 дней", "trend", t7, plus, "Недостаточно данных")}
  <div class="two">${rank("Быстрее всего растут", "zap", growth.slice(0, 6), r => "▲ +" + Math.round(r.v) + "%", "Нужно не меньше 15 дней данных и заметные объёмы (от 20 скачиваний за неделю). Мелкие числа не считаем, чтобы не пугал шум.")}
  ${rank("Всплески", "zap", spikes.slice(0, 6), r => "×" + fmt1(r.v), "Вчера ничего не выбивалось из обычного: нужно ≥1,5× от среднего за 28 дней и не меньше +10")}</div>
  ${rank("Просели", "trend", drops.slice(0, 6), r => "▼ −" + Math.round((1 - r.y / r.avg) * 100) + "%", "Просадок нет: смотрим репозитории со средним от 10 в день, упавшие вдвое и сильнее")}`;
}

/* ===== АНАЛИТИКА ===== */
function anRange() {
  const a = V.an;
  if (a.range === "custom" && a.from && a.to) {
    const d0 = new Date(a.from + "T00:00:00"), d1 = new Date(a.to + "T00:00:00"), t = new Date(); t.setHours(0, 0, 0, 0);
    const jOld = Math.round((t - d0) / DAY / 1000), jNew = Math.round((t - d1) / DAY / 1000);
    if (jOld >= jNew && jOld >= 0) return { jOld, jNew: Math.max(jNew, 0) };
  }
  const n = a.range === "custom" ? 28 : +a.range; return { jOld: n - 1, jNew: 0 };
}
function anCalc() {
  const a = V.an, names = S.scope && rec(S.scope) ? [S.scope] : activeRepos();
  let { jOld, jNew } = anRange();
  const avail = Math.max(daysAvailable(names), 2);
  const n0 = jOld - jNew + 1;
  if (jOld >= avail) jOld = Math.max(avail - 1, jNew + 1);
  const n = jOld - jNew + 1, js = []; for (let j = jOld; j >= jNew; j--) js.push(j);
  const mavg = (nm, j) => { let s = 0, k = 0; for (let x = j; x < j + 7; x++) { const t = dayTotal(nm, x); if (t != null) { s += t; k++; } } return k ? s / k : null; };
  const per = (nm, j) => a.metric === "avg" ? mavg(nm, j) : a.metric === "total" ? totalAtEnd(nm, j) : dayTotal(nm, j);
  let vals = js.map(j => per(names, j)), prev = js.map(j => per(names, j + n));
  if (a.cum && (a.metric === "dl" || a.metric === "best")) {
    let s = 0, p = 0; vals = vals.map(v => v == null ? (s || null) : (s += v)); prev = prev.map(v => v == null ? (p || null) : (p += v));
  }
  const dl = js.map(j => dayTotal(names, j)), dlp = js.map(j => dayTotal(names, j + n));
  const sum = x => x.reduce((q, v) => q + (v || 0), 0), cnt = x => x.filter(v => v != null).length;
  return { names, js, n, n0, vals, prev, dl, dlp, sum: sum(dl), sumP: sum(dlp), cnt: cnt(dl), cntP: cnt(dlp), per, mavg, avail, clipped: n < n0 };
}
function vAnalytics() {
  const a = V.an, all = activeRepos(); if (!all.length) return noData();
  const c = anCalc(), prevOk = c.cntP >= Math.min(c.n, 3);
  const avg = c.cnt ? c.sum / c.cnt : null, avgP = c.cntP ? c.sumP / c.cntP : null;
  const total = sumTotals(c.names), best = Math.max(0, ...c.dl.map(v => v || 0)), bj = c.dl.indexOf(best);
  const mcard = (id, t, v, sub) => `<div class="metric ${a.metric === id ? "on" : ""}" data-act="metric" data-v="${id}"><small>${t}</small><b>${v}</b><span>${sub}</span></div>`;
  const ch = (x, y) => prevOk && y ? pctHtml(pct(x, y)) + ' <span class="mut">к прошлому периоду</span>' : '<span class="mut">&nbsp;</span>';
  const scopeSel = `<select data-chg="scope"><option value="">Все репозитории списка</option>${all.map(r => `<option value="${esc(r)}" ${S.scope === r ? "selected" : ""}>${esc(r)}</option>`).join("")}</select>`;
  const rng = seg("anrange", [[7, "7 дней"], [28, "28 дней"], [90, "90 дней"], [365, "год"], ["custom", "даты"]], a.range);
  const custom = a.range === "custom" ? `<span class="row"><input type="date" id="anfrom" value="${esc(a.from)}"> — <input type="date" id="anto" value="${esc(a.to)}"><button class="btn sm" data-act="applyrange">Применить</button></span>` : "";
  const canSplit = !S.scope && (a.metric === "dl" || a.metric === "avg" || a.metric === "best") && all.length > 1;
  const head = `<div class="toolbar">${scopeSel}${rng}${custom}</div>`;
  const metrics = `<div class="metrics">${mcard("dl", "Скачивания", fmt(c.sum), ch(c.sum, c.sumP))}${mcard("avg", "Среднее в день", fmt1(avg), ch(avg, avgP))}${mcard("total", "Всего за всё время", fmt(total), `+${fmt(c.sum)} за период`)}${mcard("best", "Лучший день", fmt(best), best && bj >= 0 ? esc(fDay(dayDate(c.js[bj]))) : "—")}</div>`;
  const opts = `<div class="toolbar" style="margin-top:14px"><label><input type="checkbox" data-opt="cmp" ${a.cmp ? "checked" : ""}> Сравнить с предыдущим периодом</label><label><input type="checkbox" data-opt="cum" ${a.cum ? "checked" : ""}> Нарастающим итогом</label><label ${canSplit ? "" : 'style="opacity:.45"'}><input type="checkbox" data-opt="split" ${a.split && canSplit ? "checked" : ""} ${canSplit ? "" : "disabled"}> По репозиториям</label></div>`;
  const note = c.clipped ? `<p class="mut small">Данные есть только за ${c.n} дн., показываем их.</p>` : "";
  const topT = c.names.length > 1 ? panel("Репозитории за период", topTable(c)) : "";
  return `<section class="panel">${head}${metrics}${opts}<div id="anchart" class="chart"></div><div class="legend" id="anleg"></div>${note}</section>${topT}`;
}
function topTable(c) {
  const rows = c.names.map(r => { let s = 0; c.js.forEach(j => { const d = dd(r, j); if (d) s += d.v; }); return { r, s }; }).sort((a, b) => b.s - a.s).slice(0, 12), mx = Math.max(1, rows[0] ? rows[0].s : 1), tot = rows.reduce((q, x) => q + x.s, 0) || 1;
  return `<div class="scroll"><table><tbody>${rows.map(x => `<tr><td class="name">${repoLink(x.r)}</td><td style="width:35%"><div class="bv"><i style="width:${x.s / mx * 100}%"></i></div></td><td><b>${fmt(x.s)}</b></td><td class="mut">${Math.round(x.s / tot * 100)}%</td></tr>`).join("")}</tbody></table></div>`;
}
function aAnalytics() {
  const a = V.an; if (!activeRepos().length) return;
  const c = anCalc(), el = $("#anchart"), leg = $("#anleg"), labels = c.js.map(j => fDay(dayDate(j)));
  const canSplit = !S.scope && (a.metric !== "total") && activeRepos().length > 1, split = a.split && canSplit && a.metric !== "total";
  // маркеры релизов
  const markers = [];
  c.names.forEach(r => { const R = rec(r); Object.entries(R.rl || {}).forEach(([tag, x]) => { if (!x.t) return; const j = dayIndexOf(x.t); const i = c.js.indexOf(Math.max(j, 0)); if (i >= 0 && x.t < S.nowS + 60) markers.push({ i, text: `${c.names.length > 1 ? rname(r) + " " : ""}${tag}` }); }); });
  const mk = markers.slice(-15);
  if (a.metric === "best" && !split) {
    const vals = c.dl, bi = vals.indexOf(Math.max(...vals.map(v => v || 0)));
    Charts.mount(el, () => barChart(el, { labels, values: vals, hl: new Set([bi]), tip: i => `<b>${esc(fDayFull(dayDate(c.js[i])))}</b>${vals[i] == null ? "нет данных" : fmt(vals[i])}${i === bi ? '<br><span class="up">лучший день</span>' : ""}` }));
    leg.innerHTML = '<span><i style="background:var(--green)"></i>лучший день периода</span>'; return;
  }
  let series;
  if (split) {
    const sums = c.names.map(r => { let s = 0; c.js.forEach(j => { const d = dd(r, j); if (d) s += d.v; }); return { r, s }; }).sort((x, y) => y.s - x.s);
    const topn = sums.slice(0, 6).map(x => x.r), rest = c.names.filter(r => !topn.includes(r));
    const mk1 = nm => c.js.map(j => { const v = c.per(nm, j); return v; });
    series = topn.map((r, i) => ({ name: r, color: palette(i), values: accum(mk1([r])) }));
    if (rest.length) series.push({ name: `Остальные (${rest.length})`, color: "var(--c7)", values: accum(mk1(rest)) });
  } else {
    series = [{ name: "Текущий период", color: "var(--blue)", values: c.vals, area: true }];
    if (a.cmp && a.metric !== "total") series.push({ name: "Предыдущий период", color: "var(--mut)", values: c.prev, dash: true });
  }
  function accum(vals) { if (!(a.cum && a.metric !== "avg")) return vals; let s = 0; return vals.map(v => v == null ? (s || null) : (s += v)); }
  Charts.mount(el, () => lineChart(el, {
    labels, series, markers: split ? [] : mk,
    tip: i => {
      const mkt = mk.filter(m => m.i === i).map(m => `<div class="mut">▸ релиз ${esc(m.text)}</div>`).join("");
      return `<b>${esc(fDayFull(dayDate(c.js[i])))}</b>` + series.map((se, k) => se.values[i] == null ? "" : `<div><i style="background:${se.color}"></i>${esc(se.dash ? "Было: " + fDay(dayDate(c.js[i] + c.n)) : se.name)}: <b style="display:inline">${fmt(se.values[i])}</b></div>`).join("") + (split ? "" : mkt);
    }
  }));
  leg.innerHTML = series.map(se => `<span><i style="background:${se.color};${se.dash ? "opacity:.6" : ""}"></i>${esc(se.name)}</span>`).join("") + (mk.length && !split ? '<span><i style="background:var(--orange);clip-path:polygon(50% 0,100% 100%,0 100%)"></i>релиз</span>' : "");
}
A.metric = el => { V.an.metric = el.dataset.v; render(); };
A.anrange = el => { const v = el.dataset.v; V.an.range = v === "custom" ? "custom" : +v; if (v === "custom" && !V.an.from) { const t = new Date(); V.an.to = iso(t); t.setDate(t.getDate() - 27); V.an.from = iso(t); } render(); };
A.applyrange = () => { V.an.from = $("#anfrom").value; V.an.to = $("#anto").value; render(); };


/* ===== КАЛЕНДАРЬ ===== */
function vCalendar() {
  const all = activeRepos(); if (!all.length) return noData();
  const names = S.scope && rec(S.scope) ? [S.scope] : all, c = V.cal, now = new Date(S.nowS * 1000);
  if (c.y == null) { c.y = now.getFullYear(); c.m = now.getMonth(); }
  const first = new Date(c.y, c.m, 1), dim = new Date(c.y, c.m + 1, 0).getDate(), lead = (first.getDay() + 6) % 7;
  const cells = [], vals = [];
  for (let d = 1; d <= dim; d++) {
    const ts = new Date(c.y, c.m, d, 12).getTime() / 1000, future = ts > S.nowS + 12 * 3600 && new Date(c.y, c.m, d) > new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const j = future ? null : dayIndexOf(ts), v = j == null ? null : dayTotal(names, j);
    const ap = j != null && names.some(r => dd(r, j) && dd(r, j).ap);
    cells.push({ d, j, v, ap, today: j === 0 }); if (v != null) vals.push(v);
  }
  const mx = Math.max(1, ...vals), sum = vals.reduce((a, b) => a + b, 0), best = vals.length ? Math.max(...vals) : null;
  const bestDay = best != null ? cells.find(x => x.v === best).d : null;
  const title = first.toLocaleDateString("ru-RU", { month: "long", year: "numeric" });
  const sel = c.sel != null ? c.sel : (cells.some(x => x.today) ? 0 : null);
  const grid = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"].map(w => `<div class="cw">${w}</div>`).join("") + '<div class="cd off"></div>'.repeat(lead) +
    cells.map(x => `<div class="cd ${x.today ? "today" : ""} ${sel != null && x.j === sel ? "sel" : ""} ${x.v == null ? "off" : ""}" ${x.j != null ? `data-act="calday" data-j="${x.j}"` : ""} style="${x.v != null ? `background:color-mix(in srgb,var(--blue) ${Math.round(x.v / mx * 55)}%,var(--card2))` : ""}"><span class="n">${x.d}</span><b>${x.v == null ? (x.j == null ? "" : "—") : (x.ap ? "~" : "") + fmt(x.v)}</b></div>`).join("");
  let detail = "";
  if (sel != null) {
    const rows = names.map(r => ({ r, d: dd(r, sel) })).filter(x => x.d).sort((a, b) => b.d.v - a.d.v);
    const evd = feedEvents(names, midnight(sel), sel === 0 ? Infinity : midnight(sel - 1)), evHtml = evd.length ? `<h3 style="margin:16px 0 4px;font-size:14px">По времени</h3>` + feedTable(evd, false) : "";
    detail = panel(esc(fDayFull(dayDate(sel))), (rows.length ? `<div class="scroll"><table><tbody>${rows.map(x => `<tr><td class="name">${repoLink(x.r)}</td><td><b>${x.d.ap ? "~" : ""}${fmt(x.d.v)}</b></td></tr>`).join("")}</tbody></table></div>` : '<div class="empty">За этот день нет данных</div>') + evHtml);
  }
  const scopeSel = `<select data-chg="scope"><option value="">Все репозитории списка</option>${all.map(r => `<option value="${esc(r)}" ${S.scope === r ? "selected" : ""}>${esc(r)}</option>`).join("")}</select>`;
  return panel(`${icon("cal")} ${esc(title)}`, `<div class="toolbar">${scopeSel}<span class="sp"></span><button class="btn sm" data-act="calnav" data-v="-1">←</button><button class="btn sm" data-act="calnav" data-v="0">Сегодня</button><button class="btn sm" data-act="calnav" data-v="1">→</button></div>
    <div class="metrics" style="grid-template-columns:repeat(3,1fr);margin-bottom:14px"><div class="metric" style="cursor:default"><small>За месяц</small><b>${fmt(sum)}</b></div><div class="metric" style="cursor:default"><small>В среднем в день</small><b>${vals.length ? fmt1(sum / vals.length) : "—"}</b></div><div class="metric" style="cursor:default"><small>Лучший день</small><b>${best != null ? fmt(best) : "—"}</b><span>${bestDay ? bestDay + " " + first.toLocaleDateString("ru-RU", { month: "short" }) : ""}</span></div></div>
    <div class="cal">${grid}</div><p class="mut small" style="margin:10px 0 0">Цвет клетки тем насыщеннее, чем больше скачали. «~» значит, что часть замеров за день пропущена. Нажмите на день, чтобы увидеть разбивку по репозиториям.</p>`) + detail;
}
A.calnav = el => { const v = +el.dataset.v, c = V.cal; if (v === 0) { c.y = c.m = null; c.sel = null; } else { const d = new Date(c.y, c.m + v, 1); c.y = d.getFullYear(); c.m = d.getMonth(); c.sel = null; } render(); };
A.calday = el => { V.cal.sel = +el.dataset.j; render(); };

/* ===== РЕЛИЗЫ ===== */
function first7(R, tag, t) {
  const ts = tagSeries(R, tag);
  if (!ts.length || ts[0][0] > t + 30 * 3600) return null;
  const end = t + 7 * DAY, last = ts[ts.length - 1];
  const at = x => { if (x >= last[0]) return last[1]; let i = 0; while (i < ts.length - 1 && ts[i + 1][0] <= x) i++; const a = ts[i], b = ts[i + 1]; return !b || x <= a[0] ? a[1] : a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]); };
  return { v: at(Math.min(end, last[0])), done: last[0] >= end };
}
function relList(R) {
  const rl = R.rl || {}, tags = new Set([...Object.keys(rl), ...Object.keys(R.cur || {}), ...Object.keys(R.cc || {})]);
  return [...tags].map(tag => {
    const files = (R.cur || {})[tag] || {}, all = (R.cc || {})[tag] || files;
    const gone = Object.entries(all).filter(([n]) => !(n in files)).reduce((a, [, c]) => a + c, 0);
    return { tag, name: (rl[tag] || {}).n || tag, t: (rl[tag] || {}).t || 0, files, dl: relTotal(R, tag), gone, dead: !!R.rl && !rl[tag] };
  }).sort((a, b) => b.t - a.t);
}
function vReleases() {
  const names = activeRepos(); if (!names.length) return noData();
  if (!V.rl.repo || !names.includes(V.rl.repo)) V.rl.repo = S.scope && names.includes(S.scope) ? S.scope : names.slice().sort((a, b) => Math.max(0, ...relList(rec(b)).map(x => x.t)) - Math.max(0, ...relList(rec(a)).map(x => x.t)))[0];
  const R = rec(V.rl.repo), rels = relList(R);
  const fresh = freshReleases(names);
  const sel = `<select data-chg="relrepo">${names.map(r => `<option ${r === V.rl.repo ? "selected" : ""}>${esc(r)}</option>`).join("")}</select>`;
  const freshP = panel(`${icon("zap")} Свежие релизы за сутки`, fresh.length ? `<div class="scroll"><table><thead><tr><th>Релиз</th><th>Вышел</th><th>Скачали</th><th>В час</th></tr></thead><tbody>${fresh.map(f => `<tr><td>${repoLink(f.repo)} <span class="mut">${esc(f.tag)}</span></td><td>${ago(f.t)}</td><td><b>${fmt(f.dl)}</b></td><td>${fmt1(f.dl / Math.max((S.nowS - f.t) / 3600, .5))}</td></tr>`).join("")}</tbody></table></div>` : '<div class="empty">За последние 24 часа релизов не было</div>');
  if (!rels.length) return freshP + panel("Релизы", `<div class="toolbar">${sel}</div><div class="empty">Данные по релизам появятся после ближайшего запуска робота.</div>`);
  if (!V.rl.tag || !rels.some(x => x.tag === V.rl.tag)) V.rl.tag = (rels.find(x => Object.keys(x.files).length) || rels[0]).tag;
  const total = rels.reduce((a, x) => a + Object.values(x.files).reduce((p, q) => p + q, 0), 0) || 1;
  const rows = rels.map(x => {
    const sum = Object.values(x.files).reduce((a, b) => a + b, 0), f7 = x.t ? first7(R, x.tag, x.t) : null;
    const isNew = x.t && S.nowS - x.t < 86400, fl = Object.entries(x.files).sort((a, b) => b[1] - a[1]);
    const base = (R.f || {})[x.tag] || {};
    const body = fl.length ? `<div class="scroll"><table><thead><tr><th>Файл</th><th>Скачано</th><th>Доля</th><th>С начала сбора</th></tr></thead><tbody>${fl.map(([n, v]) => { const e = base[n], first = e ? e.c.find(c => c != null) : null; return `<tr><td class="name">${esc(n)}</td><td><b>${fmt(v)}</b></td><td style="width:26%"><div class="bv"><i style="width:${sum ? v / sum * 100 : 0}%"></i></div></td><td>${first != null ? "+" + fmt(v - first) : '<span class="mut">—</span>'}</td></tr>`; }).join("")}</tbody></table></div>` : '<div class="empty">В релизе нет файлов</div>';
    return `<details class="rel"><summary><b>${esc(x.name)}</b>${x.name !== x.tag ? `<span class="mut">${esc(x.tag)}</span>` : ""}${isNew ? '<span class="badge new">новый</span>' : ""}<span class="sp"></span><span class="mut small hide-m">${x.t ? fTs(x.t) : ""}</span><span class="small">7 дней: <b>${f7 ? (f7.done ? "" : "идёт · ") + fmt(f7.v) : "—"}</b></span><span>Всего <b>${fmt(sum)}</b></span><span class="bv" style="width:70px"><i style="width:${sum / total * 100}%"></i></span></summary>${body}</details>`;
  }).join("");
  const tagSel = `<select data-chg="reltag">${rels.filter(x => (R.f || {})[x.tag]).map(x => `<option value="${esc(x.tag)}" ${x.tag === V.rl.tag ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select>`;
  const curve = panel("Кривая запуска", `<div id="rlcurve" class="chart"></div><p class="mut small" style="margin:6px 0 0">Сколько скачали суммарно с момента выхода релиза. Точки снимаются раз в сутки, поэтому у релизов, вышедших до запуска робота, начала кривой нет.</p>`, tagSel);
  return freshP + panel("Релизы репозитория", `<div class="toolbar">${sel}<span class="mut small">релизов: ${rels.length} · скачиваний файлов: ${fmt(total)}</span></div>${rows}`) + curve;
}
function aReleases() {
  const names = activeRepos(), el = $("#rlcurve"); if (!el || !names.length) return;
  const R = rec(V.rl.repo), x = (R.rl || {})[V.rl.tag], ts = tagSeries(R, V.rl.tag);
  if (ts.length < 2) { el.innerHTML = '<div class="empty">Кривая появится, когда накопится минимум два суточных снимка по этому релизу.</div>'; return; }
  const t0 = x && x.t ? x.t : ts[0][0], labels = ts.map(p => { const d = (p[0] - t0) / DAY; return d < 0 ? fDay(new Date(p[0] * 1000)) : d < 1 ? "<1 дн" : Math.round(d) + " дн"; });
  Charts.mount(el, () => lineChart(el, { labels, series: [{ name: "Всего скачали", color: "var(--c2)", values: ts.map(p => p[1]), area: true }], tip: i => `<b>${esc(fTime(ts[i][0]))}</b>${x && x.t ? `<span class="mut">${labels[i]} после выхода</span><br>` : ""}${fmt(ts[i][1])} скачиваний` }));
}

/* ===== ПОИСК ===== */
async function ghGet(path) {
  const r = await fetch("https://api.github.com" + path, { headers: { Accept: "application/vnd.github+json", ...(S.token ? { Authorization: "Bearer " + S.token } : {}) } });
  if (r.status === 403 || r.status === 429) throw new Error("Лимит запросов GitHub исчерпан. Подождите или добавьте токен в «Настройках».");
  if (r.status === 404) throw new Error("Не найдено");
  if (!r.ok) throw new Error("GitHub ответил " + r.status);
  return r.json();
}
async function liveRepo(full) {
  const info = await ghGet(`/repos/${full}`);
  let rels = [];
  for (let p = 1; p <= 3; p++) { const page = await ghGet(`/repos/${full}/releases?per_page=100&page=${p}`); rels = rels.concat(page); if (page.length < 100) break; }
  return { info, rels };
}
function vSearch() {
  const s = V.se, names = listNames(), cur = curList() === "*" ? names[0] : curList();
  const form = `<form id="sform" class="row"><input type="search" id="sq" placeholder="владелец/репозиторий или слова для поиска" value="${esc(s.q)}" style="flex:1;min-width:200px"><button class="btn primary" type="submit" ${s.busy ? "disabled" : ""}>${icon("search")} Найти</button></form><p class="mut small" style="margin:8px 0 0">Точное имя <b>owner/repo</b> откроет статистику сразу. Обычные слова ищут по GitHub и сортируют по звёздам.</p>`;
  let out = "";
  if (s.err) out += `<div class="panel" style="border-color:var(--red)"><span class="down">${esc(s.err)}</span></div>`;
  if (s.busy) out += '<div class="panel empty">Загружаю…</div>';
  else if (s.live) out += liveHtml(s.live, names, cur);
  else if (s.res) out += panel("Результаты", s.res.length ? s.res.map(r => `<div class="res"><div class="sp"><b>${esc(r.full_name)}</b><p>${esc(r.description || "Без описания")}</p></div><span class="mut small">${icon("star")} ${fmt(r.stargazers_count)}</span><button class="btn sm" data-act="slive" data-r="${esc(r.full_name)}">${icon("chart")} Статистика</button></div>`).join("") : '<div class="empty">Ничего не найдено</div>');
  return panel("Поиск репозитория", form) + out;
}
function liveHtml(L, names, cur) {
  const { info, rels } = L, full = info.full_name, tr = Object.keys(S.data.repos).some(k => lc(k) === lc(full));
  const sumOf = r => (r.assets || []).reduce((a, x) => a + x.download_count, 0), total = rels.reduce((a, r) => a + sumOf(r), 0);
  const head = `<div class="ph"><div><h2 style="margin:0">${esc(full)} ${ghLink(full)}</h2><span class="mut small">${esc(info.description || "")}</span></div><span class="sp"></span><span class="badge">${icon("star")} ${fmt(info.stargazers_count)}</span></div>
  <div class="row" style="margin-bottom:10px"><b style="font-size:22px">${fmt(total)}</b><span class="mut">скачиваний файлов из ${rels.length} релизов</span><span class="sp"></span>${tr ? `<span class="badge new">уже отслеживается</span>` : `<select id="addsel">${names.map(n => `<option ${n === cur ? "selected" : ""}>${esc(n)}</option>`).join("")}</select><button class="btn primary sm" data-act="sadd" data-r="${esc(full)}">${icon("plus")} Добавить в список</button>`}</div>`;
  const body = rels.length ? rels.map(r => { const sm = sumOf(r); return `<details class="rel"><summary><b>${esc(r.name || r.tag_name)}</b><span class="mut">${esc(r.tag_name)}</span>${r.prerelease ? '<span class="badge">пре-релиз</span>' : ""}<span class="sp"></span><span class="mut small hide-m">${fTs(Date.parse(r.published_at || r.created_at) / 1000)}</span><span>Всего <b>${fmt(sm)}</b></span></summary>${(r.assets || []).length ? `<div class="scroll"><table><tbody>${r.assets.sort((a, b) => b.download_count - a.download_count).map(a => `<tr><td class="name">${esc(a.name)}</td><td><b>${fmt(a.download_count)}</b></td><td class="mut">${(a.size / 1048576).toFixed(1)} МБ</td></tr>`).join("")}</tbody></table></div>` : '<div class="empty">Нет файлов</div>'}</details>`; }).join("") : '<div class="empty">У репозитория нет релизов</div>';
  return `<section class="panel">${head}${body}<p class="mut small" style="margin:10px 0 0">Это текущие накопительные числа GitHub. Посуточная динамика появится после добавления в список.</p></section>`;
}
async function doSearch(q) {
  const s = V.se; s.q = q; s.err = ""; s.res = null; s.live = null;
  if (!q) return render();
  s.busy = true; render();
  try {
    const full = /^(https?:\/\/)?(www\.)?github\.com\//i.test(q) || /^[\w.-]+\/[\w.-]+$/.test(q.trim()) ? normRepo(q) : null;
    if (full) s.live = await liveRepo(full);
    else s.res = (await ghGet(`/search/repositories?q=${encodeURIComponent(q)}&sort=stars&per_page=15`)).items;
  } catch (e) { s.err = e.message; }
  s.busy = false; render();
}
A.slive = async el => { V.se.busy = true; V.se.err = ""; render(); try { V.se.live = await liveRepo(el.dataset.r); } catch (e) { V.se.err = e.message; } V.se.busy = false; render(); };
A.sadd = async el => {
  const name = $("#addsel").value, cfg = ensureCfg(), c = cfg[name] || (cfg[name] = { users: [], repos: [], skip: [] }), r = el.dataset.r;
  c.skip = c.skip.filter(x => lc(x) !== lc(r)); if (!c.repos.some(x => lc(x) === lc(r))) c.repos.push(r);
  await persist(`Добавлено в «${name}». Первые данные появятся в течение часа.`);
};

/* ===== НАСТРОЙКИ ===== */
function vSettings() {
  const site = detectSite(), d = S.data || { repos: {}, archive: {} }, nrep = Object.keys(d.repos).length, nsn = Object.values(d.repos).reduce((a, r) => a + r.s.length, 0);
  const first = Math.min(...Object.values(d.repos).map(r => r.s.length ? r.s[0][0] : Infinity));
  const access = panel(`${icon("key")} Доступ и сохранение`, `<p class="mut small" style="margin-top:0">Чтобы сайт сам сохранял списки, ему нужен токен GitHub с правом записи <b>только в репозиторий этого сайта</b>. Токен хранится только в этом браузере.</p>
   <div class="field"><label>Репозиторий сайта (владелец/название)</label><input type="text" id="siterepo" placeholder="${esc(site || "ваш_логин/downloads-stats")}" value="${esc(S.site)}"><span class="mut small">${site ? `Сейчас: ${esc(site)}` : "Определяется сам на github.io; здесь нужно указать вручную"}</span></div>
   <div class="field"><label>Токен ${S.token ? '<span class="badge new">сохранён</span>' : ""}</label><input type="password" id="tok" placeholder="${S.token ? "••••••••••• (вставьте новый, чтобы заменить)" : "github_pat_..."}" autocomplete="off"></div>
   <div class="row"><button class="btn primary" data-act="savetok">Сохранить</button>${S.token ? '<button class="btn danger" data-act="forgettok">Удалить токен</button>' : ""}<a class="btn" target="_blank" rel="noopener" href="https://github.com/settings/personal-access-tokens/new">${icon("ext")} Создать токен</a></div>
   <p class="mut small" style="margin-bottom:0">В форме создания: Repository access → Only select repositories → ваш репозиторий сайта; Permissions → Contents → Read and write.</p>`);
  const pass = panel(`${icon("lock")} Пароль`, S.enc ? `<p style="margin-top:0">Защита включена: история и список лежат в зашифрованном виде, без пароля их не прочитать.</p><p class="mut small">Пароль общий для всех. Чтобы сменить: новый впишите в секрет <b>STATS_PASSWORD</b>, старый на время сохраните в секрете <b>STATS_PASSWORD_OLD</b>, запустите Collect и потом удалите старый секрет.</p><div class="row"><button class="btn" data-act="forgetpw">Выйти и забыть пароль в этом браузере</button></div>` : `<p style="margin-top:0">Сейчас статистика открыта всем, кто знает адрес сайта.</p><p class="mut small" style="margin-bottom:0">Чтобы закрыть паролем: Settings → Secrets and variables → Actions → New repository secret → имя <b>STATS_PASSWORD</b>, значение — надёжная фраза (12+ символов). Затем Actions → Collect → Run workflow.</p>`);
  const hist = panel(`${icon("folder")} История`, `<p style="margin-top:0">Репозиториев: <b>${nrep}</b> · снимков: <b>${fmt(nsn)}</b> · история с <b>${isFinite(first) ? fTs(first) : "—"}</b> · в архиве: <b>${Object.keys(d.archive || {}).length}</b></p><div class="row"><button class="btn" data-act="backup">${icon("download")} Скачать резервную копию</button></div><p class="mut small" style="margin-bottom:0">Копия содержит все данные в открытом виде, храните её в надёжном месте. Репозитории, убранные из списков, лежат в архиве и возвращаются вместе с историей при повторном добавлении.</p><h3 style="margin:16px 0 6px;font-size:14px">Удалить репозиторий и его историю навсегда</h3><div class="row"><input type="text" id="purgeinp" list="purgelist" placeholder="владелец/репозиторий" style="flex:1;min-width:180px"><datalist id="purgelist">${Object.keys(d.repos).concat(Object.keys(d.archive || {})).map(k => `<option value="${esc(k)}">`).join("")}</datalist><button class="btn danger" data-act="purge">Удалить навсегда</button></div><p class="mut small" style="margin-bottom:0">Удаляются все снимки и из списков, и из архива. Вернуть нельзя. Нужен токен из «Доступ и сохранение».</p>`);
  const look = panel(`${icon("palette")} Оформление`, `<div class="skgrid">${skinList()}</div><p class="mut small" style="margin:10px 0 0">Тема запоминается в этом браузере. Ещё её можно сменить кнопкой с палитрой в шапке.</p>`);
  const cfg = panel("Файл списков", `<pre style="margin:0;white-space:pre-wrap;font-size:13px;color:var(--mut)">${esc(S.cfg ? serializeConfig(S.cfg) : "Файл не прочитан")}</pre>`);
  const vu = location.origin + location.pathname + "?ro=1";
  const view = panel(`${icon("search")} Ссылка только для просмотра`, `<p class="mut small" style="margin-top:0">По этой ссылке сайт открывается без настроек, добавления и удаления: можно показать статистику другому человеку. Токен хранится только в вашем браузере, поэтому по ссылке ничего изменить нельзя.</p><div class="row"><input type="text" readonly value="${esc(vu)}" style="flex:1;min-width:200px" onclick="this.select()"><button class="btn" data-act="copy" data-t="${esc(vu)}">${icon("copy")} Копировать</button></div><p class="mut small" style="margin-bottom:0">Если история защищена паролем, человеку понадобится пароль. Если пароля нет, данные в репозитории и так читаются всеми, у кого есть доступ к репозиторию, а ссылка лишь скрывает управление.</p>`);
  return access + view + pass + hist + look + cfg;
}
A.savetok = () => {
  const t = $("#tok").value.trim(), s = $("#siterepo").value.trim().replace(/^https?:\/\/github\.com\//i, "").replace(/\/+$/, "");
  if (t) { S.token = t; LS.set("rs.token", t); } S.site = s; LS.set("rs.site", s || null); toast("Сохранено в этом браузере"); render();
};
A.forgettok = () => { S.token = ""; LS.set("rs.token", null); render(); };
A.forgetpw = () => { LS.set("rs.pw", null); location.reload(); };
A.theme = el => setTheme(el.dataset.v);
A.backup = () => download(`backup-${iso(new Date())}.json`, JSON.stringify(S.data), "application/json");
function setTheme(t) { document.documentElement.dataset.theme = t; LS.set("rs.theme", t); renderTop(); render(); }
/* оформление: янтарь (тёмная/светлая), хакерская, футуристическая, современная */
const SKINS = [["amber-dark", "Янтарь, тёмная", "#f5a623", "#0d0d0f"], ["amber-light", "Янтарь, светлая", "#c9780a", "#f6f4ef"], ["hacker", "Хакерская", "#2bff88", "#020604"], ["future", "Футуристическая", "#22e4ff", "#14123a"], ["modern", "Современная светлая", "#5b5bf6", "#ffffff"]];
const curSkin = () => { const k = LS.get("rs.skin"); return k && k !== "amber" ? k : "amber-" + (document.documentElement.dataset.theme === "light" ? "light" : "dark"); };
function setSkin(id) {
  const de = document.documentElement;
  if (id.startsWith("amber")) { LS.set("rs.skin", "amber"); delete de.dataset.skin; de.dataset.theme = id.endsWith("light") ? "light" : "dark"; LS.set("rs.theme", de.dataset.theme); }
  else { LS.set("rs.skin", id); de.dataset.skin = id; de.dataset.theme = id === "modern" ? "light" : "dark"; }
  closeSkinMenu(); renderTop(); render();
}
function skinList() { const cur = curSkin(); return SKINS.map(s => `<button class="skopt ${s[0] === cur ? "on" : ""}" data-act="skin" data-v="${s[0]}"><i style="background:linear-gradient(135deg,${s[3]} 50%,${s[2]} 50%)"></i>${s[1]}${s[0] === cur ? " ✓" : ""}</button>`).join(""); }
function closeSkinMenu() { const m = $("#skinmenu"); if (m) m.remove(); }
function openSkinMenu() {
  if ($("#skinmenu")) return closeSkinMenu();
  const b = $("#themebtn").getBoundingClientRect(), m = document.createElement("div");
  m.id = "skinmenu"; m.className = "skinmenu"; m.innerHTML = `<div class="mut small" style="padding:4px 8px 6px">Оформление</div>` + skinList();
  document.body.appendChild(m);
  const w = m.offsetWidth, h = m.offsetHeight;
  m.style.left = Math.max(8, Math.min(innerWidth - w - 8, b.right - w)) + "px";
  m.style.top = (b.bottom + 8 + h > innerHeight ? b.top - h - 8 : b.bottom + 8) + "px";
  setTimeout(() => document.addEventListener("click", function f(e) { if (!m.contains(e.target)) { closeSkinMenu(); document.removeEventListener("click", f); } }), 0);
}
A.skin = el => setSkin(el.dataset.v);

/* ===== каркас, события, запуск ===== */
const VIEWS = { overview: [vOverview, aOverview], repos: [vRepos, null], trends: [vTrends, null], analytics: [vAnalytics, aAnalytics], calendar: [vCalendar, null], goals: [vGoals, () => { const g = goalsGet().find(x => x.type === "day"); if (g && goalDay(g).done) { const key = g.id + "|" + dayDate(0).toDateString(); if (LS.get("rs.conf") !== key) { LS.set("rs.conf", key); confetti($("#goaldone")); } } }], search: [vSearch, null], settings: [vSettings, null] };
/* статус робота: зелёный — замер свежий, жёлтый — запаздывает, красный — давно не было */
function updDot() {
  const el = $("#botdot"); if (!el) return;
  if (!S.data) { el.style.display = "none"; return; }
  const t = S.data.updated || S.ref, m = Math.max(0, Math.round((Date.now() / 1000 - t) / 60));
  const lvl = m < 25 ? "ok" : m < 90 ? "warn" : "bad";
  el.style.display = ""; el.className = "botdot " + lvl;
  el.title = `Робот: последний замер ${m < 1 ? "только что" : m < 60 ? m + " мин назад" : m < 1440 ? Math.round(m / 60) + " ч назад" : Math.round(m / 1440) + " дн назад"}` + (lvl === "ok" ? "" : lvl === "warn" ? " (запаздывает)" : " (давно не запускался, проверьте Actions)");
}
setInterval(updDot, 60000);
function renderTop() {
  $("#nav").innerHTML = TABS.filter(t => !(S.ro && t.id === "settings")).map(t => `<a href="#/${t.id}" title="${t.name}" class="${t.id === S.tab ? "on" : ""}">${icon(t.icon)}<span>${t.name}</span></a>`).join("");
  document.body.classList.toggle("ro", S.ro); $("#robadge").style.display = S.ro ? "" : "none"; updDot();
  const sel = $("#listsel");
  if (S.data) { const ns = listNames(), cur = curList(); sel.style.display = ""; sel.innerHTML = ns.map(n => `<option value="${esc(n)}" ${n === cur ? "selected" : ""}>${esc(n)}</option>`).join("") + (ns.length > 1 ? `<option value="*" ${cur === "*" ? "selected" : ""}>Все списки</option>` : ""); } else sel.style.display = "none";
  const site = detectSite(); const code = $("#codelink"); code.href = site ? `https://github.com/${site}` : "https://github.com"; code.title = "Репозиторий сайта";
  $("#themebtn").innerHTML = icon("palette"); $("#themebtn").title = "Оформление: " + (SKINS.find(s => s[0] === curSkin()) || SKINS[0])[1];
}
function render() {
  Charts.reset();
  const app = $("#app"), sy = window.scrollY;
  renderTop();
  if (!S.data && S.tab !== "settings") { app.innerHTML = noData(); return; }
  const v = VIEWS[S.tab] || VIEWS.overview;
  app.innerHTML = v[0]() + (S.data ? `<div class="foot">${S.liveAt ? `Числа взяты с GitHub ${esc(ago(S.liveAt))}` : `Последний замер робота ${esc(ago(S.ref))} · ${esc(fTime(S.ref))}`}${S.liveLimited ? " · лимит GitHub исчерпан, добавьте токен в «Настройках»" : ""}</div>` : "");
  if (v[1]) v[1]();
  playAnim(); updStrip();
  window.scrollTo(0, sy);
}
function startAnim() { document.body.classList.add("anim"); clearTimeout(S.animT); S.animT = setTimeout(() => document.body.classList.remove("anim"), 1600); }
function route() {
  const t = (location.hash.match(/^#\/(\w+)/) || [])[1];
  const prev = S.tab; S.tab = VIEWS[t] && !(S.ro && t === "settings") ? t : "overview";
  if (S.tab !== prev) { window.scrollTo(0, 0); startAnim(); }
  render();
}
document.addEventListener("click", e => {
  const el = e.target.closest("[data-act]"); if (!el) return;
  const fn = A[el.dataset.act]; if (fn) { if (el.tagName === "BUTTON" || el.tagName === "SPAN") e.preventDefault(); fn(el, e); }
});
document.addEventListener("change", e => {
  const el = e.target;
  if (el.id === "listsel") { S.list = el.value; LS.set("rs.list", S.list); render(); }
  else if (el.dataset.chg === "scope") { S.scope = el.value || null; render(); }
  else if (el.dataset.chg === "relrepo") { V.rl.repo = el.value; V.rl.tag = null; render(); }
  else if (el.dataset.chg === "reltag") { V.rl.tag = el.value; render(); }
  else if (el.dataset.opt) { V.an[el.dataset.opt] = el.checked; render(); }
});
document.addEventListener("input", e => { if (e.target.dataset.in === "rq") { V.rp.q = e.target.value; $("#rtable").innerHTML = repoTableHtml(); } });
document.addEventListener("submit", e => { if (e.target.id === "sform") { e.preventDefault(); doSearch($("#sq").value.trim()); } });
window.addEventListener("hashchange", route);
$("#refreshbtn").addEventListener("click", async () => { const b = $("#refreshbtn"); b.disabled = true; const ok = await liveRefresh(true); b.disabled = false; if (ok) { render(); toast("Обновлено с GitHub"); } else toast(S.liveLimited ? "Лимит запросов GitHub: добавьте токен в «Настройках»" : "Не удалось обновить, попробуйте позже"); });
function applyDens() { const c = LS.get("rs.dens") === "compact"; document.body.classList.toggle("compact", c); const b = $("#densbtn"); if (b) { b.title = c ? "Обычная плотность" : "Компактный режим"; b.innerHTML = icon(c ? "expand" : "compact"); } }
$("#densbtn").addEventListener("click", () => { LS.set("rs.dens", LS.get("rs.dens") === "compact" ? "normal" : "compact"); applyDens(); render(); });
applyDens();
$("#themebtn").addEventListener("click", e => { e.stopPropagation(); openSkinMenu(); });

async function afterUnlock() {
  await loadConfig();
  document.body.classList.remove("locked");
  if (S.list == null) S.list = listNames()[0];
  route();
  liveRefresh().then(ok => { if (ok) render(); });
}
async function boot() {
  try { await boot2(); } catch (e) { $("#app").innerHTML = `<div class="panel"><h2 style="margin-top:0">Не удалось запустить сайт</h2><p class="mut">${esc(e && e.message || e)}</p>${noData()}</div>`; document.body.classList.remove("locked"); }
}
async function boot2() {
  startAnim();
  S.nowS = Date.now() / 1000;
  const st = await loadData();
  if (st === "none") { route(); return; }
  if (st === "enc") {
    document.body.classList.add("locked");
    const saved = LS.get("rs.pw");
    if (saved) { try { await unlock(saved); return afterUnlock(); } catch (e) { LS.set("rs.pw", null); } }
    $("#lockpw").focus();
    $("#lockf").addEventListener("submit", async ev => {
      ev.preventDefault(); const pw = $("#lockpw").value, err = $("#lockerr"); err.textContent = ""; if (!pw) return;
      $("#lockbtn").disabled = true;
      try { await unlock(pw); if ($("#lockrem").checked) LS.set("rs.pw", pw); $("#lockpw").value = ""; await afterUnlock(); }
      catch (x) { err.textContent = "Неверный пароль"; }
      $("#lockbtn").disabled = false;
    });
    return;
  }
  await afterUnlock();
}
/* мягкое обновление данных раз в 10 минут */
setInterval(async () => {
  if (!S.data || $("#modal") || /INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || "")) return;
  try { S.nowS = Date.now() / 1000; if (S.enc) { const e = await fetchText("data/history.enc"); if (e) setData(JSON.parse(await decryptText(e, S.password))); } else { const t = await fetchText("data/history.json"); if (t) setData(JSON.parse(t)); } if (S.token) await liveRefresh(); render(); } catch (e) { }
}, 600000);

A.purge = async () => {
  const raw = ($("#purgeinp").value || "").trim(), r = normRepo(raw); if (!r) return toast("Впишите владелец/репозиторий");
  if (!S.token || !detectSite()) return toast("Нужен токен: добавьте его выше в «Доступ и сохранение»");
  const d = S.data, find = o => Object.keys(o || {}).find(k => lc(k) === lc(r));
  const k1 = find(d.repos), k2 = find(d.archive);
  if (!k1 && !k2 && !Object.values(ensureCfg()).some(c => c.repos.some(x => lc(x) === lc(r)))) return toast("Такого репозитория нет в истории");
  if (!confirm(`Удалить ${r} и всю его историю навсегда?`)) return;
  try {
    const cfg = ensureCfg();
    for (const c of Object.values(cfg)) {
      c.repos = c.repos.filter(x => lc(x) !== lc(r));
      if (c.users.some(u => lc(u) === lc(r.split("/")[0])) && !c.skip.some(x => lc(x) === lc(r))) c.skip.push(r);
    }
    if (k1) delete d.repos[k1]; if (k2) delete d.archive[k2];
    for (const n of Object.keys(d.lists || {})) d.lists[n] = d.lists[n].filter(x => lc(x) !== lc(r));
    await saveConfig();
    const txt = JSON.stringify(d);
    if (S.enc) await saveFile("data/history.enc", await encryptText(txt, S.password), "data: remove " + r);
    else await saveFile("data/history.json", txt, "data: remove " + r);
    setData(d); toast("Удалено навсегда: " + r); render();
  } catch (e) { toast("Не удалось: " + e.message); }
};


/* ===== карточка репозитория ===== */
V.rc = { r: null, all: false };
function fileLast(R, tag, name) {
  const e = ((R.f || {})[tag] || {})[name]; if (!e || !R.pt) return null;
  let nxt = null;
  for (let i = e.c.length - 1; i >= 1; i--) {
    if (e.c[i] == null) continue;
    if (nxt == null) nxt = i;
    let k = i - 1; while (k >= 0 && e.c[k] == null) k--;
    if (k >= 0 && e.c[i] > e.c[k]) return R.pt[e.o + i] || null;
  }
  return null;
}
function repoCardHtml(r) {
  const R = rec(r); if (!R) return `<h3 style="margin-top:0">${esc(r)}</h3><p class="mut">Данных пока нет.</p><div class="row" style="justify-content:flex-end"><button class="btn primary" data-act="close">Закрыть</button></div>`;
  const p = repoProblem(r), t = dd(r, 0), y = dd(r, 1), avg = repoAvg7(r), ld = lastDownloads([r])[0];
  const rels = relList(R), shown = V.rc.all ? rels : rels.slice(0, 4);
  const au = R.au || {};
  const rows = shown.map(x => {
    const names = Object.keys(x.files).sort((a, b) => x.files[b] - x.files[a]);
    return `<tr class="rel"><td colspan="4"><b>${esc(x.name)}</b>${x.name !== x.tag ? ` <span class="mut">${esc(x.tag)}</span>` : ""} <span class="mut small">${x.t ? "· " + esc(fTs(x.t)) : ""}${x.dead ? " · релиз удалён" : ""}</span> <span class="mut small">· всего скачали <b style="color:var(--text)">${fmt(x.dl)}</b></span></td></tr>` + (x.gone ? `<tr><td class="name mut" style="text-align:left;padding-left:14px">заменённые и удалённые файлы</td><td><b>${fmt(x.gone)}</b></td><td class="mut small" colspan="2" style="text-align:left">учтены в сумме релиза</td></tr>` : "") + (names.length ? names.map(n => {
      const a = (au[x.tag] || {})[n] || [], up = Math.max(a[0] || 0, a[1] || 0), lastT = fileLast(R, x.tag, n);
      return `<tr><td class="name" style="text-align:left;padding-left:14px"><a href="https://github.com/${esc(r)}/releases/download/${encodeURIComponent(x.tag)}/${encodeURIComponent(n)}" target="_blank" rel="noopener">${esc(n)}</a></td><td><b>${fmt(x.files[n])}</b></td><td class="mut small" style="text-align:left">${up ? "обновлён " + esc(fTime(up)) : "время обновления неизвестно"}</td><td class="mut small" style="text-align:left">${lastT ? "скачивали ≈ " + esc(fTime(lastT)) : "—"}</td></tr>`;
    }).join("") : `<tr><td colspan="4" class="mut small" style="padding-left:14px">В релизе нет файлов</td></tr>`);
  }).join("");
  const arch = !S.data.repos[r];
  return `<div class="row" style="align-items:center;margin-bottom:4px"><h3 style="margin:0;font-size:18px">${pinBtn(r)}${esc(r)}</h3>${ghLink(r)}${arch ? ' <span class="badge">в архиве · учёт остановлен ' + esc(fTs(R.s[R.s.length - 1][0])) + '</span>' : ""}<span class="sp"></span><button class="btn sm" data-act="close">${icon("x")}</button></div>
  ${p ? `<div class="badge" style="margin:6px 0;color:var(--red);border-color:var(--red)">${icon("x")} ${esc(p.text)} · с ${esc(p.since)}</div>` : ""}
  ${arch ? `<div class="metrics" style="margin:10px 0"><div class="metric"><span>Всего</span><b>${fmt(R.s[R.s.length - 1][1])}</b></div><div class="metric"><span>За время учёта</span><b>+${fmt(Math.max(0, R.s[R.s.length - 1][1] - R.s[0][1]))}</b></div><div class="metric"><span>Учёт начат</span><b style="font-size:16px">${esc(fTs(R.s[0][0]))}</b></div><div class="metric"><span>Остановлен</span><b style="font-size:16px">${esc(fTs(R.s[R.s.length - 1][0]))}</b></div></div>` : `<div class="metrics" style="margin:10px 0"><div class="metric"><span>Всего</span><b>${fmt(totalOf(r))}</b></div><div class="metric"><span>Сегодня</span><b>${t ? fmt(t.v) : "—"}</b></div><div class="metric"><span>Вчера</span><b>${y ? fmt(y.v) : "—"}</b></div><div class="metric"><span>В день за 7 дней</span><b>${fmt1(avg)}</b></div></div>`}
  <p class="small" style="margin:6px 0"><b>Последнее скачивание:</b> ${ld && ld.t ? esc(whenStr(ld.t)) + ` <span class="mut">(${esc(ago(ld.t))})</span>` : "<span class='mut'>пока не зафиксировано</span>"}</p>
  <div id="rcchart" class="chart" style="min-height:150px"></div>
  <div class="scroll" style="margin-top:8px"><table><thead><tr><th style="text-align:left">Файл</th><th>Скачали</th><th style="text-align:left">Файл обновлён</th><th style="text-align:left">Последнее скачивание</th></tr></thead><tbody>${rows || `<tr><td colspan="4" class="mut">В релизах пока нет файлов</td></tr>`}</tbody></table></div>
  ${rels.length > 4 ? `<div class="row" style="margin-top:8px"><button class="btn sm" data-act="rcall">${V.rc.all ? "Свернуть" : "Показать все релизы (" + rels.length + ")"}</button></div>` : ""}
  <p class="mut small" style="margin:10px 0 0">Время обновления файла берётся у GitHub и точное. Время скачивания приблизительное, до суток: GitHub не сообщает, когда именно качали файл. «Скачали» не обнуляется, если файл заменили.</p>
  ${arch ? "" : `<div class="row" style="margin-top:10px;justify-content:flex-end"><button class="btn" data-act="scope" data-r="${esc(r)}" data-go="1">${icon("chart")} Открыть в аналитике</button></div>`}`;
}
function repoCardOpen(r) {
  V.rc.r = r; modal(repoCardHtml(r));
  const m = $("#modal"); if (m && m.firstChild) m.firstChild.style.cssText = "max-width:820px;width:100%;max-height:90vh;overflow:auto";
  const el = $("#rcchart"); if (!el) return;
  const vals = [], labels = [], ds = [];
  const R = rec(r), o = R && !S.data.repos[r] && R.s.length ? dayIndexOf(R.s[R.s.length - 1][0]) : 0;   // архив: 30 дней до остановки учёта
  for (let j = o + 29; j >= o; j--) { const d = dd(r, j); vals.push(d ? d.v : null); ds.push(dayDate(j)); labels.push(fDay(dayDate(j))); }
  Charts.mount(el, () => barChart(el, { labels, values: vals, h: 150, tip: i => `<b>${esc(fDayFull(ds[i]))}</b>${vals[i] == null ? "нет данных" : fmt(vals[i]) + " скачиваний"}` }));
}
A.rcard = (el, e) => { if (e) e.preventDefault(); repoCardOpen(el.dataset.r); };
A.rcall = () => { V.rc.all = !V.rc.all; repoCardOpen(V.rc.r); };
A.pin = (el, e) => { if (e) e.preventDefault(); pinToggle(el.dataset.r); const open = $("#modal") && V.rc.r === el.dataset.r; render(); if (open) repoCardOpen(V.rc.r); };


/* ===== Excel со ссылками (без библиотек: файл .xlsx собирается прямо в браузере) ===== */
const crcT = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = crcT[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function zipStore(files) {
  const enc = new TextEncoder(), parts = [], cen = []; let off = 0;
  const u16 = n => [n & 255, n >> 8 & 255], u32 = n => [n & 255, n >> 8 & 255, n >> 16 & 255, n >>> 24 & 255];
  for (const [name, text] of files) {
    const nm = enc.encode(name), data = enc.encode(text), crc = crc32(data);
    const lh = new Uint8Array([0x50, 0x4b, 3, 4, 20, 0, 0, 8, 0, 0, 0, 0, 0x21, 0, ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(nm.length), 0, 0]);
    parts.push(lh, nm, data);
    cen.push(new Uint8Array([0x50, 0x4b, 1, 2, 20, 0, 20, 0, 0, 8, 0, 0, 0, 0, 0x21, 0, ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(nm.length), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...u32(off)]), nm);
    off += lh.length + nm.length + data.length;
  }
  const cs = cen.reduce((a, b) => a + b.length, 0);
  return new Blob([...parts, ...cen, new Uint8Array([0x50, 0x4b, 5, 6, 0, 0, 0, 0, ...u16(files.length), ...u16(files.length), ...u32(cs), ...u32(off), 0, 0])], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
const xe = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const xcol = i => { let s = ""; for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };
/* ячейка: строка, число, {u:ссылка}, {b:true,v:текст} — жирный */
function sheetXml(rows, widths, filter) {
  const body = rows.map((row, ri) => `<row r="${ri + 1}">` + row.map((c, ci) => {
    if (c == null || c === "") return "";
    const ref = xcol(ci) + (ri + 1);
    if (typeof c === "number") return `<c r="${ref}"><v>${c}</v></c>`;
    if (c.u) return `<c r="${ref}" s="2" t="str"><f>HYPERLINK("${xe(c.u)}")</f><v>${xe(c.u)}</v></c>`;
    if (c.b) return `<c r="${ref}" s="${c.h ? 3 : 1}" t="inlineStr"><is><t>${xe(c.v)}</t></is></c>`;
    return `<c r="${ref}" t="inlineStr"><is><t>${xe(c)}</t></is></c>`;
  }).join("") + "</row>").join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0">${filter ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' : ""}</sheetView></sheetViews><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${body}</sheetData>${filter ? `<autoFilter ref="A1:${xcol(widths.length - 1)}${rows.length}"/>` : ""}</worksheet>`;
}
function buildXlsx(sheets) {
  const files = [
    ["[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((s, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`],
    ["_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${xe(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((s, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="4"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="12"/><name val="Calibri"/></font><font><u/><sz val="11"/><color rgb="FF0563C1"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFCE8C3"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="3" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
    ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s.rows, s.widths, s.filter)])
  ];
  return zipStore(files);
}
function xlsxData() {
  const seen = new Set(), names = [];
  Object.values(S.data.lists || {}).forEach(l => l.forEach(r => { if (S.data.repos[r] && !seen.has(r)) { seen.add(r); names.push(r); } }));
  Object.keys(S.data.repos).forEach(r => { if (!seen.has(r)) { seen.add(r); names.push(r); } });
  const byRepo = [], flat = [[{ b: 1, h: 1, v: "Репозиторий" }, { b: 1, h: 1, v: "Релиз" }, { b: 1, h: 1, v: "Ссылка на релиз" }, { b: 1, h: 1, v: "Статистика (tooomm.github.io)" }, { b: 1, h: 1, v: "Дата релиза" }, { b: 1, h: 1, v: "Скачиваний" }]];
  const dstr = t => t ? new Date(t * 1000).toLocaleDateString("ru-RU") : "";
  for (const r of names) {
    const R = rec(r), rels = relList(R), su = statsUrl(r);
    byRepo.push([{ b: 1, v: rname(r) }, { b: 1, v: r }, { b: 1, v: "" }]);
    if (!rels.length) byRepo.push(["нет релизов"]);
    for (const x of rels.filter(y => !y.dead)) {
      const ru = `https://github.com/${r}/releases/tag/${encodeURIComponent(x.tag)}`, dl = x.dl;
      byRepo.push([{ u: ru }, { u: su }, x.name !== x.tag ? x.name : "", dstr(x.t), dl]);
      flat.push([r, x.tag, { u: ru }, { u: su }, dstr(x.t), dl]);
    }
    byRepo.push([]);
  }
  return [
    { name: "Ссылки по репозиториям", rows: byRepo, widths: [62, 78, 28, 12, 12] },
    { name: "Все релизы", rows: flat, widths: [30, 16, 62, 78, 13, 12], filter: true }
  ];
}
A.xlsx = () => {
  if (!S.data) return toast("Нет данных");
  try {
    const blob = buildXlsx(xlsxData()), a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = `Ссылки на релизы ${new Date().toISOString().slice(0, 10)}.xlsx`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast("Excel сохранён");
  } catch (e) { toast("Не удалось собрать Excel: " + e.message); }
};


/* ===== цели и прогноз ===== */
const goalsGet = () => { try { return JSON.parse(LS.get("rs.goals") || "[]"); } catch (e) { return []; } };
const goalsSet = a => LS.set("rs.goals", JSON.stringify(a));
const goalNames = g => g.repo === "*" ? Object.keys(S.data.repos) : Object.keys(S.data.repos).filter(r => lc(r) === lc(g.repo));
function niceNext(n) { for (let p = 1; ; p *= 10) for (const m of [1, 2, 5]) if (m * p > n) return m * p; }
const fLong = d => d.toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" });
function goalDay(g) {
  const names = goalNames(g), today = dayTotal(names, 0) || 0, avg = avgDays(names, 1, 7) || 0, pct = today / g.target * 100;
  const o = { names, today, avg, pct, done: today >= g.target, rem: Math.max(0, g.target - today), day: true };
  // прогноз к концу дня: какую долю суток набирали в это же время за прошлые 7 дней
  const el = S.nowS - midnight(0), at = (r, t) => { const s = rec(r).s; return s.length ? valueAt(s, t)[0] : 0; };
  let part = 0, whole = 0;
  for (let j = 1; j <= 7; j++) { for (const r of names) { part += at(r, midnight(j) + el) - at(r, midnight(j)); whole += at(r, midnight(j - 1)) - at(r, midnight(j)); } }
  const share = whole > 0 ? part / whole : 0;
  o.proj = share >= .15 ? Math.max(today, Math.round(today / share)) : null;
  o.hist = []; for (let j = 14; j >= 1; j--) o.hist.push(dayTotal(names, j));
  o.streak = 0; for (let j = 1; j <= 60; j++) { const t = dayTotal(names, j); if (t != null && t >= g.target) o.streak++; else break; }
  o.st = o.done ? "done" : (o.proj != null && o.proj >= g.target ? "ok" : o.proj != null ? "warn" : "gray");
  o.note = o.done ? "Цель дня выполнена" : o.proj == null ? "Прогноз появится ближе к вечеру" : o.proj >= g.target ? "К концу дня выходите на цель, если день пойдёт как обычно" : "При обычном темпе к концу дня будет около " + fmt(o.proj) + ", не хватает " + fmt(g.target - o.proj);
  return o;
}
function dayBars(g, o) {
  const W = 300, H = 46, n = o.hist.length, bw = W / n, mx = Math.max(g.target, ...o.hist.map(x => x || 0)) * 1.05 || 1;
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" style="width:100%;height:56px;display:block">${o.hist.map((x, i) => { const h = x == null ? 0 : Math.max(1, x / mx * (H - 2)); return `<rect x="${(i * bw + 1.5).toFixed(1)}" y="${(H - h).toFixed(1)}" width="${(bw - 3).toFixed(1)}" height="${h.toFixed(1)}" rx="1.5" fill="${x != null && x >= g.target ? "var(--green)" : "var(--blue)"}" opacity="${x != null && x >= g.target ? 1 : .5}"/>`; }).join("")}<line x1="0" x2="${W}" y1="${(H - g.target / mx * (H - 2)).toFixed(1)}" y2="${(H - g.target / mx * (H - 2)).toFixed(1)}" stroke="var(--green)" stroke-dasharray="3 3" vector-effect="non-scaling-stroke"/></svg><div class="mut small" style="display:flex;justify-content:space-between"><span>14 дней назад</span><span>вчера</span></div>`;
}
function goalCalc(g) {
  const names = goalNames(g), cur = sumTotals(names), rate = Math.max(0, avgDays(names, 1, 7) || 0), rem = g.target - cur;
  const o = { names, cur, rate, rem, pct: Math.min(100, cur / g.target * 100), done: rem <= 0, st: "ok", note: "" };
  if (o.done) { o.st = "done"; o.note = "Цель достигнута"; return o; }
  const dl = g.date ? Math.ceil((new Date(g.date + "T23:59:59").getTime() / 1000 - S.nowS) / DAY) : null;
  if (rate > 0) { o.days = rem / rate; o.eta = new Date((S.nowS + o.days * DAY) * 1000); }
  if (dl != null) {
    if (dl < 0) { o.st = "bad"; o.note = "Срок прошёл, не хватает " + fmt(rem); }
    else { o.need = rem / Math.max(dl, 1); if (rate >= o.need) { o.st = "ok"; o.note = "Успеваете: нужно " + fmt1(o.need) + " в день, сейчас " + fmt1(rate); } else { o.st = "warn"; o.note = "Не успеваете: нужно " + fmt1(o.need) + " в день, сейчас " + fmt1(rate); } }
  } else if (!rate) { o.st = "gray"; o.note = "Прироста за последние 7 дней нет, прогноз недоступен"; }
  return o;
}
function goalChart(g, o) {
  const W = 600, H = 120, P = 6, pts = [];
  for (let j = 29; j >= 0; j--) { const t = totalAtEnd(o.names, j); if (t != null) pts.push([-j, t]); }
  if (pts.length < 2) return "";
  const fx = o.rate > 0 ? Math.min(o.days || 0, 90) : 0, last = pts[pts.length - 1][1];
  const endY = o.rate > 0 ? last + o.rate * fx : last, ymax = Math.max(g.target, endY, last) * 1.05, ymin = Math.min(pts[0][1], last) * .98, xmax = Math.max(fx, 6);
  const X = d => P + (d + 29) / (29 + xmax) * (W - 2 * P), Y = v => H - P - (v - ymin) / (ymax - ymin || 1) * (H - 2 * P);
  const line = pts.map((p, i) => (i ? "L" : "M") + X(p[0]).toFixed(1) + " " + Y(p[1]).toFixed(1)).join("");
  const proj = o.rate > 0 ? `<path d="M${X(0).toFixed(1)} ${Y(last).toFixed(1)}L${X(fx).toFixed(1)} ${Y(endY).toFixed(1)}" stroke="var(--blue)" stroke-width="2" stroke-dasharray="5 4" fill="none" opacity=".8"/>` : "";
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" style="width:100%;height:110px;display:block"><line x1="${P}" x2="${W - P}" y1="${Y(g.target).toFixed(1)}" y2="${Y(g.target).toFixed(1)}" stroke="var(--green)" stroke-dasharray="3 4"/><path d="${line}" stroke="var(--blue)" stroke-width="2.2" fill="none"/>${proj}</svg><div class="mut small" style="display:flex;justify-content:space-between"><span>30 дней назад</span><span>сегодня</span><span>прогноз → цель ${fmt(g.target)}</span></div>`;
}
function goalCard(g) {
  if (g.type === "day") return goalDayCard(g);
  const o = goalCalc(g), scope = g.repo === "*" ? "Все репозитории" : g.repo;
  const badge = { done: ["Достигнута", "var(--green)"], ok: ["В графике", "var(--green)"], warn: ["Отстаёте", "var(--orange)"], bad: ["Срок прошёл", "var(--red)"], gray: ["Нет прироста", "var(--mut)"] }[o.st];
  return `<section class="panel goal"><div class="ph"><h2>${esc(g.name || "Цель: " + fmt(g.target))}</h2><span class="badge" style="color:${badge[1]};border-color:${badge[1]}">${badge[0]}</span><span class="sp"></span><span class="mut small">${esc(scope)}${g.date ? " · до " + esc(fLong(new Date(g.date + "T12:00:00"))) : ""}</span>${S.ro ? "" : `<button class="btn sm" data-act="goalrm" data-id="${g.id}" title="Удалить цель">${icon("x")}</button>`}</div>
  <div class="gtop"><div class="rng">${ringSvg(o.pct / 100, 116, o.done, 11)}<div><b style="font-size:22px;${o.done ? "color:var(--green)" : ""}">${Math.floor(o.pct)}%</b></div></div><div class="gnum"><b data-count="${o.cur}">${fmt(o.cur)}</b><span>из ${fmt(g.target)}</span></div></div>
  <div class="gmeta"><div><b>${o.done ? "0" : fmt(o.rem)}</b><span>осталось</span></div><div><b>${fmt1(o.rate)}</b><span>в день, средний за 7 дней</span></div><div><b>${o.done ? "—" : o.eta ? esc(o.days > 730 ? "более 2 лет" : fLong(o.eta)) : "—"}</b><span>прогноз достижения${o.eta && !o.done && o.days <= 730 ? ` (через ${Math.ceil(o.days)} дн.)` : ""}</span></div></div>
  <p class="small" style="margin:8px 0">${esc(o.note)}</p>${o.done ? "" : goalChart(g, o)}</section>`;
}
function goalDayCard(g) {
  const o = goalDay(g), scope = g.repo === "*" ? "Все репозитории" : g.repo;
  const badge = { done: ["Выполнена", "var(--green)"], ok: ["В графике", "var(--green)"], warn: ["Отстаёте", "var(--orange)"], gray: ["Идёт день", "var(--mut)"] }[o.st];
  return `<section class="panel goal" ${o.done ? 'id="goaldone"' : ""}><div class="ph"><h2>${esc(g.name || "Цель на день: " + fmt(g.target))}</h2><span class="badge" style="color:${badge[1]};border-color:${badge[1]}">${badge[0]}</span><span class="badge">на день</span><span class="sp"></span><span class="mut small">${esc(scope)}</span>${S.ro ? "" : `<button class="btn sm" data-act="goalrm" data-id="${g.id}" title="Удалить цель">${icon("x")}</button>`}</div>
  <div class="gtop"><div class="rng">${ringSvg(o.pct / 100, 116, o.done, 11)}<div><b style="font-size:22px;${o.done ? "color:var(--green)" : ""}">${Math.floor(o.pct)}%</b></div></div><div class="gnum"><b data-count="${o.today}">${fmt(o.today)}</b><span>из ${fmt(g.target)} сегодня</span></div></div>
  <div class="gmeta"><div><b>${fmt(o.rem)}</b><span>осталось до цели</span></div><div><b>${fmt1(o.avg)}</b><span>в день, средний за 7 дней</span></div><div><b>${o.proj != null ? fmt(o.proj) : "—"}</b><span>прогноз к концу дня</span></div><div><b>${o.streak}</b><span>${o.streak === 1 ? "день" : "дн."} подряд с выполненной целью</span></div></div>
  <p class="small" style="margin:8px 0">${esc(o.note)}</p>${dayBars(g, o)}</section>`;
}
/* шкала цели дня прямо под главной цифрой */
function heroGoal() {
  const g = goalsGet().find(x => x.type === "day"); if (!g || !S.data) return "";
  const o = goalDay(g);
  return `<a class="hgoal" href="#/goals" title="${esc(o.note)}"><span>Цель дня <b>${fmt(g.target)}</b>${g.repo !== "*" ? ` · ${esc(rname(g.repo))}` : ""}</span><div class="gbar ${o.done ? "full" : ""}"><i style="width:${Math.min(100, o.pct).toFixed(1)}%"></i></div><b class="hp">${Math.floor(o.pct)}%</b></a>`;
}
function goalsMini() {
  const hg = goalsGet().find(x => x.type === "day"), gs = goalsGet().filter(x => x !== hg && x.id !== (hg || {}).id).slice(0, 2); if (!gs.length || !S.data) return "";
  return panel(`${icon("target")} Цели`, gs.map(g => { if (g.type === "day") { const o = goalDay(g); return `<div class="gmini"><div class="row" style="justify-content:space-between"><b>${esc(g.name || "Цель на день: " + fmt(g.target))}</b><span class="mut small">${fmt(o.today)} из ${fmt(g.target)} сегодня · ${Math.floor(o.pct)}%</span></div><div class="gbar"><i style="width:${Math.min(100, o.pct).toFixed(1)}%"></i></div></div>`; } const o = goalCalc(g); return `<div class="gmini"><div class="row" style="justify-content:space-between"><b>${esc(g.name || "Цель: " + fmt(g.target))}</b><span class="mut small">${fmt(o.cur)} из ${fmt(g.target)} · ${Math.floor(o.pct)}%${o.eta && !o.done && o.days <= 730 ? " · прогноз " + esc(o.eta.toLocaleDateString("ru-RU", { day: "numeric", month: "short", year: "numeric" })) : ""}</span></div><div class="gbar"><i style="width:${o.pct.toFixed(1)}%"></i></div></div>`; }).join(""), `<a class="btn sm" href="#/goals">Все цели</a>`);
}
function vGoals() {
  const gs = goalsGet(), all = Object.keys(S.data.repos), cur = sumTotals(all);
  const sug = [niceNext(cur), niceNext(niceNext(cur))], avgAll = avgDays(all, 1, 7) || 0, sugD = [niceNext(Math.round(avgAll)), niceNext(niceNext(Math.round(avgAll)))];
  const form = S.ro ? "" : panel(`${icon("plus")} Новая цель`, `<div class="gform"><label>Тип цели<select id="gtype"><option value="day">На день (сколько скачиваний в день)</option><option value="total">На всё время (набрать общее число)</option></select></label><label>Для чего<select id="gscope"><option value="*">Все репозитории (${all.length})</option>${all.map(r => `<option value="${esc(r)}">${esc(r)}</option>`).join("")}</select></label><label>Сколько скачиваний<input id="gtarget" type="number" min="1" step="1" placeholder="например ${fmt(sugD[0])} в день"></label><label>Название, если нужно<input id="gname" type="text" placeholder="Например: 10 тысяч за год"></label><label>Срок (только для цели на всё время)<input id="gdate" type="date"></label></div><div class="row" style="margin-top:10px;align-items:center"><button class="btn primary" data-act="goaladd">${icon("plus")} Добавить цель</button><span class="mut small">Быстро, на день:</span>${sugD.map(t => `<button class="btn sm" data-act="goalsug" data-t="${t}" data-ty="day">${fmt(t)}</button>`).join("")}<span class="mut small">на всё время:</span>${sug.map(t => `<button class="btn sm" data-act="goalsug" data-t="${t}" data-ty="total">${fmt(t)}</button>`).join("")}</div><p class="mut small" style="margin:10px 0 0">Цель на день сравнивается с числом скачиваний за сегодня, цель на всё время с общей суммой. Прогноз строится по среднему приросту за последние 7 дней. Цели хранятся в этом браузере.</p>`);
  return (gs.length ? gs.map(goalCard).join("") : `<section class="panel"><p style="margin:0">Целей пока нет. Задайте число скачиваний, и сайт покажет прогресс и когда вы его достигнете.</p></section>`) + form;
}
A.goaladd = () => {
  const t = Math.round(+$("#gtarget").value); if (!(t > 0)) return toast("Впишите число скачиваний");
  const a = goalsGet(); a.push({ id: Date.now(), type: $("#gtype").value, repo: $("#gscope").value, target: t, name: $("#gname").value.trim(), date: $("#gdate").value || "" }); goalsSet(a); render(); toast("Цель добавлена");
};
A.goalsug = el => { const a = goalsGet(); a.push({ id: Date.now(), type: el.dataset.ty || "total", repo: "*", target: +el.dataset.t, name: "", date: "" }); goalsSet(a); render(); };
A.goalrm = el => { if (!confirm("Удалить цель?")) return; goalsSet(goalsGet().filter(g => String(g.id) !== el.dataset.id)); render(); };

A.rview = el => { V.rp.view = el.dataset.v; LS.set("rs.rview", V.rp.view); render(); };
V.rp.view = LS.get("rs.rview") || "tiles";

A.tmore = () => { V.ov.tAll = !V.ov.tAll; render(); };

/* ===== почасовой график: сегодня и вчера ===== */
function hourly(names, j) {
  const m0 = midnight(j), at = t => names.reduce((a, r) => { const s = rec(r).s; return a + (s.length ? valueAt(s, t)[0] : 0); }, 0), base = at(m0), out = [];
  for (let h = 0; h <= 24; h++) { const t = m0 + h * 3600; out.push(j === 0 && t > S.nowS + 60 ? null : Math.max(0, at(Math.min(t, j === 0 ? S.nowS : t)) - base)); }
  if (j === 0) { const hn = Math.floor((S.nowS - m0) / 3600); if (hn < 24 && out[hn + 1] == null) out[hn + 1] = null; }
  return out;
}
function hourlyPanel() { return panel(`${icon("clock")} Сегодня и вчера по часам`, `<div id="hrchart" class="chart"></div><div class="legend"><span><i style="background:var(--blue)"></i>сегодня</span><span><i style="background:var(--mut)"></i>вчера</span><span class="mut">накоплено к этому часу · наведите, чтобы увидеть «за час»</span></div>`); }
function hourlyDraw() {
  const el = $("#hrchart"); if (!el) return;
  const names = activeRepos(), td = hourly(names, 0), yd = hourly(names, 1), labels = td.map((_, h) => String(h).padStart(2, "0") + ":00");
  const tip = i => { const dt = i && td[i] != null && td[i - 1] != null ? td[i] - td[i - 1] : null, dy = i && yd[i] != null && yd[i - 1] != null ? yd[i] - yd[i - 1] : null;
    return `<b>к ${labels[i]}</b><div><i style="background:var(--blue)"></i>сегодня: <b style="display:inline">${td[i] == null ? "—" : fmt(td[i])}</b>${dt != null ? ` <span class="mut">(за час +${fmt(dt)})</span>` : ""}</div><div><i style="background:var(--mut)"></i>вчера: <b style="display:inline">${yd[i] == null ? "—" : fmt(yd[i])}</b>${dy != null ? ` <span class="mut">(за час +${fmt(dy)})</span>` : ""}</div>${td[i] != null && yd[i] != null ? `<div class="${td[i] >= yd[i] ? "up" : "dn"}" style="margin-top:4px">${td[i] >= yd[i] ? "▲ +" : "▼ "}${fmt(td[i] - yd[i])} к вчера</div>` : ""}`; };
  Charts.mount(el, () => lineChart(el, { labels, h: 230, series: [{ name: "вчера", color: "var(--mut)", values: yd, dash: true }, { name: "сегодня", color: "var(--blue)", values: td, area: true }], tip }));
}


/* ===== скачивания по файлам по часам (под спойлером) ===== */
V.fh = V.fh || { open: false, j: 0 };
function fhRows(names, j) {
  const t0 = midnight(j), t1 = j === 0 ? Infinity : midnight(j - 1), rows = {};
  let any = false;
  for (const r of names) {
    const fh = (rec(r) || {}).fh; if (!fh) continue; any = true;
    for (const k in fh) {
      const ts = +k; if (ts < t0 || ts >= t1) continue;
      const h = new Date(ts * 1000).getHours();
      for (const tag in fh[k]) for (const n in fh[k][tag]) {
        const row = rows[r] || (rows[r] = { r, files: {}, h: new Array(24).fill(0), tot: 0 });
        row.h[h] += fh[k][tag][n]; row.tot += fh[k][tag][n]; row.files[n] = (row.files[n] || 0) + fh[k][tag][n];
      }
    }
  }
  return { any, list: Object.values(rows).sort((a, b) => b.tot - a.tot) };
}
function fileHoursPanel(names) {
  const o = V.fh, d = fhRows(names, o.j), mx = Math.max(1, ...d.list.flatMap(x => x.h)), hs = [...Array(24).keys()];
  const days = [0, 1, 2, 3, 4, 5, 6].map(j => `<option value="${j}" ${j === o.j ? "selected" : ""}>${j === 0 ? "Сегодня" : j === 1 ? "Вчера" : esc(fDayFull(dayDate(j)))}</option>`).join("");
  const colTot = hs.map(h => d.list.reduce((a, x) => a + x.h[h], 0)), all = colTot.reduce((a, b) => a + b, 0);
  const cell = v => v ? `<td style="background:color-mix(in srgb,var(--blue) ${Math.round(12 + 60 * v / mx)}%,transparent)"><b>${fmt(v)}</b></td>` : `<td class="mut">·</td>`;
  let body;
  if (!d.any) body = `<p class="mut small" style="margin:6px 0 0">Данные появятся после обновления робота (файл <b>collect.py</b>): с этого момента он записывает, сколько скачали каждый репозиторий в каждый час. Старую историю по часам восстановить нельзя.</p>`;
  else if (!d.list.length) body = `<p class="mut small" style="margin:6px 0 0">За этот день скачиваний по файлам не записано.</p>`;
  else body = `<div class="scroll fhw"><table class="fht"><thead><tr><th class="fhn">Репозиторий</th>${hs.map(h => `<th>${String(h).padStart(2, "0")}</th>`).join("")}<th>Всего</th></tr></thead><tbody>${d.list.map(x => `<tr><td class="fhn" title="${esc(x.r + "\n" + Object.entries(x.files).sort((a, b) => b[1] - a[1]).map(([n, c]) => n + ": " + c).join("\n"))}"><b>${esc(x.r)}</b><span class="mut small">${(() => { const f = Object.entries(x.files).sort((a, b) => b[1] - a[1]); return esc(f.slice(0, 2).map(([n, c]) => n + " " + c).join(", ") + (f.length > 2 ? " и ещё " + (f.length - 2) : "")); })()}</span></td>${x.h.map(cell).join("")}<td><b>${fmt(x.tot)}</b></td></tr>`).join("")}</tbody><tfoot><tr><td class="fhn"><b>Все репозитории</b></td>${colTot.map(v => `<td>${v ? fmt(v) : ""}</td>`).join("")}<td><b>${fmt(all)}</b></td></tr></tfoot></table></div><p class="mut small" style="margin:8px 0 0">Час — по времени замера робота (раз в 10 минут), поэтому скачивания на стыке часов иногда попадают в следующий час. Под названием — самые скачиваемые файлы за день, наведите на название, чтобы увидеть все файлы.</p>`;
  return `<details class="panel fhp" ${o.open ? "open" : ""} id="fhp"><summary class="ph"><h2>${icon("clock")} Репозитории по часам</h2><span class="mut small">сколько скачали каждый репозиторий в каждый час</span><span class="sp"></span>${o.open ? `<select data-ch="fhday" onclick="event.stopPropagation()">${days}</select>` : `<span class="mut small">развернуть ▾</span>`}</summary>${o.open ? body : ""}</details>`;
}
document.addEventListener("toggle", e => { if (e.target && e.target.id === "fhp") { const was = V.fh.open; V.fh.open = e.target.open; if (was !== V.fh.open) render(); } }, true);
document.addEventListener("change", e => { if (e.target && e.target.dataset && e.target.dataset.ch === "fhday") { V.fh.j = +e.target.value; render(); } });
