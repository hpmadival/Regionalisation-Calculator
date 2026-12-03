/* Regionalisation Calculator — page code. All the calculations are in reg.js. */
(function () {
  'use strict';
  const ok = RG.ok;
  const C = ['#257de0', '#f47230', '#00b894', '#6a4ce2', '#ee7fac', '#008a17', '#f2a600', '#ec4647', '#9aa0a6'];
  const GREY = '#9aa0a6';

  const STEPS = [
    { id: 'load', title: 'Load your data' },
    { id: 'choose', title: 'Choose what to predict' },
    { id: 'look', title: 'Look at the data' },
    { id: 'methods', title: 'Choose methods' },
    { id: 'cv', title: 'Test and compare' },
    { id: 'model', title: 'Look at the equation' },
    { id: 'predict', title: 'Predict ungauged catchments' },
    { id: 'download', title: 'Download results' }
  ];
  const DEFOPT = { maxP: 3, crit: 'aicc', vif: 5, sig: true, smear: true, k: 5, rfTrees: 300, rfLeaf: 3, gpFuncs: ['add', 'sub', 'mul', 'div', 'sqrt', 'log', 'sq'], gpDepth: 5, gpPars: 0.004, gpPop: 300, gpGens: 40, gpRuns: 2, seed: 42 };

  const S = {
    step: 'load', visited: new Set(['load']),
    files: [], D: null, source: '', target: null, attrs: [], weight: '', subset: '',
    methods: new Set(['mean', 'slr', 'mlr', 'pow', 'exp', 'sim', 'space', 'rf']),
    opt: { ...DEFOPT, gpFuncs: DEFOPT.gpFuncs.slice() },
    cv: { k: 10, seed: 42, metric: 'nse' },
    res: null, sel: null, figs: {}, ung: null
  };

  /* ---------- helpers ---------- */
  const $ = (s, r = document) => r.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function fmt(v, d) {
    if (!ok(v)) return '–';
    if (d !== undefined) return v.toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d });
    const a = Math.abs(v); if (a === 0) return '0';
    if (a >= 1000) return v.toLocaleString('en-IN', { maximumFractionDigits: 0 });
    if (a >= 1) return v.toLocaleString('en-IN', { maximumFractionDigits: 3 });
    return Number(v.toPrecision(3)).toString();
  }
  const sig4 = v => ok(v) ? (Math.abs(v) >= 1e5 || (Math.abs(v) < 1e-3 && v !== 0) ? v.toExponential(3) : String(+v.toPrecision(4))) : '–';
  const round = (v, s = 6) => ok(v) ? Number(v.toPrecision(s)) : '';
  const f3 = v => fmt(v, 3);
  const pfmt = p => !ok(p) ? '–' : p < 0.001 ? '< 0.001' : p.toFixed(3);
  function toast(msg, ms = 3400) { const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.add('hidden'), ms); }
  function table(head, rows, opt = {}) {
    const cls = i => (opt.textCols || []).includes(i) ? ' class="text"' : '';
    return `<div class="table-wrap${opt.cls ? ' ' + opt.cls : ''}"${opt.maxHeight ? ` style="max-height:${opt.maxHeight}px"` : ''}><table><thead><tr>${head.map((h, i) => `<th${cls(i)}>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr${r.cls ? ` class="${r.cls}"` : ''}>${r.map((c, i) => `<td${cls(i)}>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }
  const card = (k, v, s, flag) => `<div class="card${flag ? ' flag' : ''}"><div class="k">${k}</div><div class="v">${v}</div>${s ? `<div class="s">${s}</div>` : ''}</div>`;
  const about = (title, html, open = false) => `<details class="about"${open ? ' open' : ''}><summary>${title}</summary>${html}</details>`;
  const tick = () => new Promise(r => setTimeout(r, 10));
  function saveBlob(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name.replace(/[\\/:*?"<>|]/g, '-'); document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); }
  const csvText = aoa => aoa.map(r => r.map(c => /[",\n]/.test(String(c)) ? `"${String(c).replace(/"/g, '""')}"` : c).join(',')).join('\n');
  const nice = n => String(n ?? '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim();

  /* ---------- plots ---------- */
  const AX = { showline: true, linecolor: '#9a9a9a', gridcolor: '#efefef', zeroline: false, ticks: 'outside', tickcolor: '#bbb', automargin: true };
  function deepMerge(a, b) { for (const k of Object.keys(b)) { if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object') a[k] = deepMerge({ ...a[k] }, b[k]); else a[k] = b[k]; } return a; }
  function plot(div, name, data, layout, cfg = {}) {
    if (!div || !window.Plotly) return;
    const L = deepMerge({ font: { family: 'system-ui, -apple-system, Segoe UI, Roboto, Arial, sans-serif', size: 13, color: '#191919' }, paper_bgcolor: '#fff', plot_bgcolor: '#fff', margin: { l: 70, r: 24, t: 48, b: 56 }, hovermode: 'closest', hoverlabel: { bgcolor: '#fff', bordercolor: '#ccc', font: { color: '#191919' } }, legend: { orientation: 'h', x: 0, y: 1.02, yanchor: 'bottom', bgcolor: 'rgba(0,0,0,0)' }, xaxis: { ...AX }, yaxis: { ...AX } }, layout || {});
    const n = data.filter(d => d.showlegend !== false).length;
    if (L.showlegend !== false && n > 1) { const narrow = (div.clientWidth || 1000) < 600; L.margin = { ...L.margin, t: narrow ? 70 + 22 * n : 92 }; L.title = { ...(L.title || {}), y: 0.985, yanchor: 'top', yref: 'container' }; }
    for (const k of Object.keys(L)) if (/^[xy]axis\d*$/.test(k) && L[k].type === 'log' && L[k].dtick === undefined) L[k].dtick = 1;
    S.figs[name] = true;
    Plotly.react(div, data, L, { responsive: true, displaylogo: false, modeBarButtonsToRemove: ['lasso2d', 'select2d', 'autoScale2d'], toImageButtonOptions: { format: 'png', scale: 3, filename: 'Regionalisation Calculator - ' + name }, ...cfg });
  }

  /* ---------- navigation ---------- */
  const needs = id => id === 'load' ? true : ['choose', 'look', 'methods', 'cv'].includes(id) ? !!S.D : !!S.res;
  function renderNav() {
    $('#steps').innerHTML = STEPS.map((st, i) => `<button class="${['step-btn', S.step === st.id ? 'active' : '', S.visited.has(st.id) && S.step !== st.id ? 'done' : ''].join(' ')}" data-step="${st.id}" ${needs(st.id) ? '' : 'disabled'}><span class="num">${i + 1}</span>${st.title}</button>`).join('');
    $('#steps').querySelectorAll('button').forEach(b => b.onclick = () => go(b.dataset.step));
    const chip = $('#dataset-chip');
    if (S.D) { chip.classList.remove('hidden'); chip.innerHTML = `<b>${esc(S.source)}</b>${S.D.ids.length} catchments, ${S.D.cols.size} numeric columns${S.target ? `<br>Predicting: ${esc(S.target)}<br>${S.attrs.length} candidate controls` : ''}`; }
    else chip.classList.add('hidden');
  }
  function go(id) {
    if (!needs(id)) id = S.D ? 'choose' : 'load';
    S.step = id; S.visited.add(id); renderNav();
    const main = $('#main'); main.innerHTML = ''; document.querySelector('main').scrollTop = 0;
    try { RENDER[id](main); } catch (e) { console.error(e); main.innerHTML += `<div class="note warn">Something went wrong on this step: ${esc(e.message)}</div>`; }
  }
  const nextButton = id => { const i = STEPS.findIndex(s => s.id === id); return i < STEPS.length - 1 ? `<div class="btn-row"><button class="btn secondary" data-next="${STEPS[i + 1].id}">Next: ${STEPS[i + 1].title} →</button></div>` : ''; };
  const wireNext = root => root.querySelectorAll('[data-next]').forEach(b => b.onclick = () => go(b.dataset.next));

  /* ================= STEP 1: LOAD ================= */
  function splitLine(l, d) { if (l.indexOf('"') < 0) return l.split(d); const o = []; let c = '', q = false; for (let i = 0; i < l.length; i++) { const ch = l[i]; if (ch === '"') { if (q && l[i + 1] === '"') { c += '"'; i++; } else q = !q; } else if (ch === d && !q) { o.push(c); c = ''; } else c += ch; } o.push(c); return o; }
  function parseCSV(text) {
    const lines = String(text).replace(/^﻿/, '').split(/\r?\n|\r/).filter(l => l.trim() !== ''); if (!lines.length) throw Error('The file is empty.');
    const best = l => Math.max(...[',', '\t', ';'].map(c => splitLine(l, c).length)), widest = Math.max(...lines.slice(0, 40).map(best));
    let s = 0; while (s < Math.min(25, lines.length - 1) && best(lines[s]) < Math.max(2, widest * 0.6)) s++;
    const L = lines.slice(s), d = [',', '\t', ';'].map(c => [c, splitLine(L[0], c).length]).sort((a, b) => b[1] - a[1])[0][0], cl = v => String(v).trim().replace(/^"|"$/g, '');
    return { head: splitLine(L[0], d).map(cl), rows: L.slice(1).map(l => splitLine(l, d).map(cl)) };
  }
  function fromRows(rows) {
    rows = rows.filter(r => r && r.some(c => c !== null && String(c).trim() !== ''));
    const w = r => r.filter(c => c !== null && String(c).trim() !== '').length, widest = Math.max(...rows.slice(0, 40).map(w));
    let s = 0; while (s < Math.min(25, rows.length - 1) && w(rows[s]) < Math.max(2, widest * 0.6)) s++;
    return { head: rows[s].map(v => String(v ?? '').trim()), rows: rows.slice(s + 1).map(r => r.map(v => v ?? '')) };
  }
  async function readTable(file) {
    if (/\.(xlsx|xls|xlsm|ods)$/i.test(file.name)) {
      if (!window.XLSX) throw Error('The Excel reader did not load. Check your internet connection, or save the sheet as CSV.');
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      // use the sheet that looks most like a catchment table (most rows with two or more numbers), not just the first one
      let best = null, bestScore = -1;
      for (const sn of wb.SheetNames) {
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: true, defval: null });
        const score = rows.filter(r => r && r.filter(c => ok(num(c))).length >= 2).length;
        if (score > bestScore) { bestScore = score; best = { rows, sn }; }
      }
      if (!best || bestScore < 3) throw Error('no sheet in this workbook has a table of numbers.');
      return { ...fromRows(best.rows), name: wb.SheetNames.length > 1 ? `${file.name.replace(/\.\w+$/, '')} (sheet ${best.sn})` : file.name };
    }
    return { ...parseCSV(await file.text()), name: file.name };
  }
  const normId = s => { s = String(s ?? '').trim(); return /^\d+(\.0+)?$/.test(s) ? String(parseInt(s, 10)) : s; };
  const isId = h => /^(gauge.?id|gauge|id|station.?id|station|site.?id|site|catchment.?id|basin.?id|catchment|gauge.?no|name)$/i.test(h.trim());
  const num = v => { if (typeof v === 'number') return v; const s = String(v ?? '').trim().replace(/,/g, ''); return /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s) ? +s : NaN; };
  const LAT = n => /(^|\s|_)(lat|latitude|gauge lat)(\s|$|\(|_)/i.test(n), LON = n => /(^|\s|_)(lon|lng|long|longitude|gauge lon)(\s|$|\(|_)/i.test(n);
  const FLOWLIKE = n => /(bfi|base ?flow|\bq ?\d|q mean|mean flow|runoff|recession|discharge|streamflow|\bflow|elasticity|half flow|high q|low q|zero q|signature|q5|q95)/i.test(n);
  function joinTables(tables) {
    const ids = [], pos = new Map(), cols = new Map();
    for (const t of tables) { t.ii = t.head.findIndex(isId); if (t.ii < 0) t.ii = 0; for (const r of t.rows) { const id = normId(r[t.ii]); if (id && !pos.has(id)) { pos.set(id, ids.length); ids.push(id); } } }
    for (const t of tables) t.head.forEach((h, j) => {
      if (j === t.ii) return; const vals = t.rows.map(r => num(r[j])); if (vals.filter(ok).length < Math.max(3, 0.3 * t.rows.length)) return;
      let key = nice(h) || 'Column ' + (j + 1); if (cols.has(key)) key += ' (' + t.name.replace(/\.\w+$/, '') + ')';
      const arr = new Float64Array(ids.length).fill(NaN);
      t.rows.forEach(r => { const id = normId(r[t.ii]); if (!id) return; const v = num(r[j]); if (ok(v) && v > -999) arr[pos.get(id)] = v; });
      cols.set(key, arr);
    });
    if (!cols.size) throw Error('No numeric columns were found.');
    const names = [...cols.keys()], la = names.find(LAT), lo = names.find(LON);
    return { ids, cols, lat: la ? cols.get(la) : null, lon: lo ? cols.get(lo) : null, latName: la, lonName: lo };
  }
  function setData(D, label) {
    S.D = D; S.source = label; S.res = null; S.sel = null; S.ung = null;
    const names = [...D.cols.keys()];
    if (!names.includes(S.target)) S.target = names.find(n => /^bfi$/i.test(n)) || names.find(FLOWLIKE) || names[names.length - 1];
    S.attrs = S.attrs.filter(a => names.includes(a) && a !== S.target);
    if (!S.attrs.length) S.attrs = defaultAttrs();
    if (!D.lat) S.methods.delete('space');
  }
  function corrTable() {
    const rows = baseRows(), y = S.D.cols.get(S.target), out = new Map();
    for (const [n, a] of S.D.cols) { if (n === S.target) continue; const ix = rows.filter(i => ok(a[i])); out.set(n, { r: ix.length >= 4 ? RG.pearson(ix.map(i => a[i]), ix.map(i => y[i])) : NaN, rho: ix.length >= 4 ? RG.spearman(ix.map(i => a[i]), ix.map(i => y[i])) : NaN, miss: rows.length - ix.length }); }
    return out;
  }
  function defaultAttrs() { const c = corrTable(); return [...c.keys()].filter(n => !LAT(n) && !LON(n) && !FLOWLIKE(n) && ok(c.get(n).r)).sort((a, b) => Math.abs(c.get(b).r) - Math.abs(c.get(a).r)).slice(0, 8); }
  /* a small picture of the expected table, with each column's role labelled */
  const SAMPLE = {
    head: ['Gauge ID', 'Latitude', 'Longitude', 'Area (km2)', 'Mean rainfall (mm per day)', 'Forest fraction', 'Soil depth (m)', 'BFI'],
    role: ['ID', 'Location', 'Location', 'Attribute', 'Attribute', 'Attribute', 'Attribute', 'Value to predict'],
    rows: [['14001', 13.0043, 75.0484, 245.3, 9.81, 0.72, 1.85, 0.409], ['14002', 12.4127, 74.9310, 88.6, 11.42, 0.81, 2.10, 0.452], ['14003', 15.2210, 74.6012, 1520.0, 7.35, 0.48, 1.22, ''], ['14004', 11.8455, 75.7731, 610.7, 8.96, 0.66, 1.64, 0.371]]
  };
  function sampleLayout() {
    const tag = r => r === 'ID' ? 'tag' : r === 'Value to predict' ? 'tag best' : r === 'Location' ? 'tag up' : 'tag';
    return `<p class="caption" style="margin-top:0">One row for each gauged catchment. Column names can be anything; you choose the value to predict and the attributes in step 2.</p>
      ${table(SAMPLE.head.map((h, i) => `${esc(h)}<br><span class="${tag(SAMPLE.role[i])}" style="font-weight:500;margin-top:4px">${SAMPLE.role[i]}</span>`), SAMPLE.rows.map(r => r.map(v => v === '' ? '<span class="caption">blank</span>' : esc(v))), { textCols: [0] })}
      <ul class="caption" style="font-size:13px;margin-top:0">
        <li><b>ID</b> (first column, or one named Gauge ID, Station, Catchment or ID): any code or name, used to join files.</li>
        <li><b>Location</b> (optional): decimal degrees. Needed for the spatial proximity method and the map of errors.</li>
        <li><b>Attributes</b>: numbers you can get for any catchment, gauged or not, from maps (area, slope, rainfall, aridity, land cover, soil, geology).</li>
        <li><b>Value to predict</b>: a number known only at gauges, such as BFI, Q95, a recession constant or a model parameter. You can keep several in one file and pick one in step 2.</li>
        <li>Leave a cell blank (or write −999) when a value is missing. That catchment is left out only when a value it needs is missing.</li>
        <li>For ungauged catchments (step 7), use the same attribute columns without the value to predict.</li></ul>
      <div class="btn-row"><button class="btn secondary" data-tpl="blank">Download this layout as a template (CSV)</button><button class="btn secondary" data-tpl="example">Download the example file (CSV)</button></div>`;
  }
  function wireTemplates(root) {
    root.querySelectorAll('[data-tpl]').forEach(b => b.onclick = e => {
      e.preventDefault();
      if (b.dataset.tpl === 'blank') saveBlob(new Blob(['\uFEFF' + csvText([SAMPLE.head, ...SAMPLE.rows])], { type: 'text/csv' }), 'Regionalisation template.csv');
      else { const x = RG.example(); saveBlob(new Blob(['\uFEFF' + csvText([x.head, ...x.rows])], { type: 'text/csv' }), 'Example catchments.csv'); }
    });
  }
  function renderLoad(root) {
    root.innerHTML = `<h1>Load your data</h1>
      <p class="lead">Regionalisation transfers what you know at gauged catchments to ungauged ones. Load a table with one row per gauged catchment: an ID, the value you want to predict (for example BFI, Q95, a recession constant or a model parameter), and catchment attributes such as area, slope, rainfall, aridity, forest cover and soil.</p>
      ${about('What kind of file works?', `<ul>
        <li>CSV or Excel, one row per catchment, with an ID column (Gauge ID, Station, Catchment, ID…). Title lines above the table are skipped.</li>
        <li>You can load several files, for example signatures in one file and attributes in another. They are joined on the ID.</li>
        <li>Add <b>Latitude</b> and <b>Longitude</b> columns to use the spatial proximity method, map the errors and test whether errors cluster in space.</li>
        <li>Values of −999 or less are read as missing. CAMELS-IND files work directly.</li></ul>`)}
      ${S.D ? about('How your table should look', sampleLayout()) : `<h2>How your table should look</h2>${sampleLayout()}`}
      <div class="drop" id="drop"><b>Drop your files here, or click to choose</b><p>CSV, TXT, XLSX or XLS. Files are read inside your browser and never uploaded.</p><input type="file" id="file" accept=".csv,.txt,.tsv,.xlsx,.xls,.xlsm,.ods" multiple hidden></div>
      <div class="btn-row"><button class="btn secondary" id="example">Try it with example data</button><span class="caption" style="margin:0">60 made-up catchments along the Western Ghats, built with known relations so you can check that the calculator finds them. Do not quote its numbers as real results.</span></div>
      ${S.D ? `<h2>Table loaded</h2><div class="note good"><b>${esc(S.source)}</b>: ${S.D.ids.length} catchments and ${S.D.cols.size} numeric columns.${S.D.lat ? ` Locations found (${esc(S.D.latName)}, ${esc(S.D.lonName)}).` : ' No latitude and longitude columns found.'}</div>
        <h3>First rows</h3>${table(['ID', ...[...S.D.cols.keys()].slice(0, 9).map(esc), ...(S.D.cols.size > 9 ? ['…'] : [])], S.D.ids.slice(0, 6).map((id, i) => [esc(id), ...[...S.D.cols.values()].slice(0, 9).map(a => fmt(a[i])), ...(S.D.cols.size > 9 ? [''] : [])]), { textCols: [0] })}
        ${nextButton('load')}` : ''}`;
    const drop = $('#drop', root), input = $('#file', root);
    drop.onclick = () => input.click();
    drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); }; drop.ondragleave = () => drop.classList.remove('over');
    const load = async files => { try { const t = []; for (const f of files) t.push(await readTable(f)); setData(joinTables(t), files.map(f => f.name.replace(/\.\w+$/, '')).join(' + ')); toast(`Loaded ${S.D.ids.length} catchments.`); go('load'); } catch (e) { toast('Could not read the file: ' + e.message, 7000); } };
    drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files.length) load([...e.dataTransfer.files]); };
    input.onchange = () => input.files.length && load([...input.files]);
    wireTemplates(root);
    $('#example', root).onclick = () => { const e = RG.example(); S.target = 'BFI'; S.attrs = []; setData(joinTables([{ head: e.head, rows: e.rows, name: 'example' }]), 'Example catchments (made up)'); go('choose'); };
    wireNext(root);
  }

  /* ================= STEP 2: CHOOSE ================= */
  function subsetIds() { const s = S.subset.split(/[\s,;]+/).map(normId).filter(Boolean); return s.length ? new Set(s) : null; }
  function baseRows() { const f = subsetIds(), y = S.D.cols.get(S.target); return S.D.ids.map((_, i) => i).filter(i => (!f || f.has(S.D.ids[i])) && ok(y[i])); }
  function usableRows() { const X = S.attrs.map(a => S.D.cols.get(a)), w = S.weight ? S.D.cols.get(S.weight) : null; return baseRows().filter(i => X.every(x => ok(x[i])) && (!w || w[i] > 0)); }
  function renderChoose(root) {
    const names = [...S.D.cols.keys()], c = corrTable();
    const list = [...c.keys()].sort((a, b) => (Math.abs(c.get(b).r) || 0) - (Math.abs(c.get(a).r) || 0));
    const n = usableRows().length, per = n / Math.max(1, Math.min(S.opt.maxP, S.attrs.length));
    root.innerHTML = `<h1>Choose what to predict</h1>
      <p class="lead">Pick the value you want at ungauged catchments, then tick the catchment attributes (controls) that might explain it. Choose controls you could measure at any catchment from maps, and that have a physical reason to matter.</p>
      <div class="controls">
        <label class="field"><span>Value to predict</span><select id="target">${names.map(n => `<option ${n === S.target ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
        <label class="field"><span>Use only these catchment IDs (optional)</span><input type="text" id="subset" value="${esc(S.subset)}" placeholder="all catchments" style="min-width:260px"><small>Separate IDs with commas or spaces</small></label>
        <button class="btn secondary" id="a-top">Tick the 8 strongest</button><button class="btn secondary" id="a-none">Untick all</button>
      </div>
      ${about('How to choose controls', `<ul>
        <li><b>r</b> is the Pearson correlation with the value to predict (straight-line relation); <b>ρ</b> is the Spearman rank correlation (any steadily rising or falling relation). A big gap between them hints at a curved relation, where a power or exponential equation may fit better.</li>
        <li>Do not use other <b>flow statistics</b> as controls (tagged below). They are only known where there is a gauge, so an equation that uses them cannot be applied to an ungauged catchment, and it will look falsely good.</li>
        <li>A common rule is at least <b>10 catchments for each control</b> in an equation (Harrell, 2015). With few catchments, keep few controls.</li>
        <li>Prefer controls that are easy to explain. If two controls carry the same information (for example elevation and slope), keep the one with the clearer physical meaning.</li></ul>`)}
      <div class="cards">${card('Catchments with every ticked value', n, `${baseRows().length - n ? `${baseRows().length - n} left out for missing values` : 'none left out'}`, n < 15)}${card('Controls ticked', S.attrs.length, `about ${Math.floor(per)} catchments per control in the largest equation`, per < 10)}</div>
      ${table(['Use', 'Attribute', 'r', 'ρ (Spearman)', 'Missing', 'Note'], list.map(a => { const q = c.get(a); return [`<input type="checkbox" data-a="${esc(a)}" ${S.attrs.includes(a) ? 'checked' : ''}>`, esc(a), ok(q.r) ? q.r.toFixed(2) : '–', ok(q.rho) ? q.rho.toFixed(2) : '–', q.miss || '', FLOWLIKE(a) ? '<span class="tag down">flow statistic?</span>' : (LAT(a) || LON(a)) ? '<span class="tag">location</span>' : '']; }), { textCols: [1, 5], cls: 'attr-table', maxHeight: 520 })}
      ${nextButton('choose')}`;
    $('#target', root).onchange = e => { S.target = e.target.value; S.attrs = S.attrs.filter(a => a !== S.target); if (!S.attrs.length) S.attrs = defaultAttrs(); S.res = null; go('choose'); };
    $('#subset', root).onchange = e => { S.subset = e.target.value; S.res = null; go('choose'); };
    $('#a-top', root).onclick = () => { S.attrs = defaultAttrs(); S.res = null; go('choose'); };
    $('#a-none', root).onclick = () => { S.attrs = []; S.res = null; go('choose'); };
    root.querySelectorAll('[data-a]').forEach(cb => cb.onchange = () => { const a = cb.dataset.a; if (cb.checked) { if (!S.attrs.includes(a)) S.attrs.push(a); } else S.attrs = S.attrs.filter(x => x !== a); S.res = null; const y = document.querySelector('main').scrollTop; go('choose'); document.querySelector('main').scrollTop = y; });
    wireNext(root);
  }

  /* ================= STEP 3: LOOK ================= */
  function renderLook(root) {
    const rows = usableRows(), D = S.D, vars = [S.target, ...S.attrs], warns = [];
    if (!S.attrs.length) { root.innerHTML = '<h1>Look at the data</h1><div class="note warn">Tick at least one control in step 2.</div>'; return; }
    const flowy = S.attrs.filter(FLOWLIKE); if (flowy.length) warns.push(`<b>${flowy.map(esc).join(', ')}</b> look${flowy.length > 1 ? '' : 's'} like a flow statistic. These are only known at gauges, so they cannot predict ungauged catchments.`);
    if (rows.length < 20) warns.push(`Only ${rows.length} catchments have every value. Results will be uncertain; keep equations short.`);
    const pairs = []; for (let a = 0; a < S.attrs.length; a++) for (let b = a + 1; b < S.attrs.length; b++) { const r = RG.pearson(rows.map(i => D.cols.get(S.attrs[a])[i]), rows.map(i => D.cols.get(S.attrs[b])[i])); if (Math.abs(r) > 0.8) pairs.push(`${esc(S.attrs[a])} and ${esc(S.attrs[b])} (r = ${r.toFixed(2)})`); }
    if (pairs.length) warns.push('These controls carry nearly the same information: ' + pairs.join('; ') + '. Regression equations will not use such a pair together (VIF rule), but you may want to keep only the one that is easier to explain.');
    const y = rows.map(i => D.cols.get(S.target)[i]), sk = RG.skew(y);
    root.innerHTML = `<h1>Look at the data</h1>
      <p class="lead">Look before you fit. Scatter plots show whether a relation is straight or curved, whether one catchment dominates it, and whether controls repeat each other.</p>
      ${warns.length ? warns.map(w => `<div class="note warn">${w}</div>`).join('') : '<div class="note good">No problems found with the chosen controls.</div>'}
      ${about('What to look for', `<ul><li><b>Curved clouds</b> suggest a power or exponential equation, or a random forest.</li><li><b>One far-away point</b> can drive a whole equation. Check that catchment's data.</li><li><b>Skewness</b> above about 1 means a long tail of large values. Equations in logs (power, exponential) usually suit such variables better.</li><li>In the correlation grid, dark cells between two controls (|r| above 0.8) mean they repeat each other.</li></ul>`)}
      <h2>Summary of each variable</h2>
      ${table(['Variable', 'Catchments', 'Minimum', 'Median', 'Mean', 'Maximum', 'Skewness', 'Note'], vars.map((v, k) => { const a = rows.map(i => D.cols.get(v)[i]), s = RG.skew(a), mn = Math.min(...a); return [esc(v), a.length, sig4(mn), sig4(RG.median(a)), sig4(RG.mean(a)), sig4(Math.max(...a)), fmt(s, 2), (k === 0 ? '<b>Value to predict.</b> ' : '') + (Math.abs(s) > 1 ? (mn > 0 ? 'Skewed: a log equation may suit it.' : 'Skewed, with zero or negative values.') : '')]; }), { textCols: [0, 7] })}
      <div class="controls"><label class="field check"><input type="checkbox" id="logsc" ${S.logLook ? 'checked' : ''}><span>Log scales (where all values are positive)</span></label></div>
      <div class="plot" id="p-grid"></div>
      <p class="caption">The value to predict against each control. r is the Pearson correlation.</p>
      <div class="grid2"><div><div class="plot" id="p-corr"></div><p class="caption">Correlation between every pair of variables. The first row is the value to predict.</p></div>
      <div>${D.lat ? '<div class="plot" id="p-map"></div><p class="caption">Where the catchments are, coloured by the value to predict.</p>' : '<div class="note">Add latitude and longitude columns to see a map here.</div>'}</div></div>
      ${nextButton('look')}`;
    const drawGrid = () => {
      const A = S.attrs.slice(0, 16), nc = A.length <= 4 ? A.length : A.length <= 9 ? 3 : 4, nr = Math.ceil(A.length / nc), data = [], lay = { grid: { rows: nr, columns: nc, pattern: 'independent', xgap: 0.12, ygap: 0.28 }, showlegend: false, height: 260 * nr + 60, margin: { l: 60, r: 20, t: 30, b: 40 }, annotations: [] };
      const lg = S.logLook && y.every(v => v > 0);
      A.forEach((a, k) => {
        const x = rows.map(i => D.cols.get(a)[i]), xl = lg && x.every(v => v > 0), s = k ? String(k + 1) : '';
        data.push({ x, y, text: rows.map(i => D.ids[i]), type: 'scatter', mode: 'markers', marker: { color: C[0], size: 6, opacity: 0.75 }, xaxis: 'x' + s, yaxis: 'y' + s, hovertemplate: '%{text}<br>%{x}, %{y}<extra></extra>' });
        lay['xaxis' + s] = { ...AX, title: { text: a.length > 30 ? a.slice(0, 29) + '…' : a, font: { size: 12 } }, type: xl ? 'log' : 'linear', dtick: xl ? 1 : undefined };
        lay['yaxis' + s] = { ...AX, type: lg ? 'log' : 'linear', dtick: lg ? 1 : undefined, title: { text: k % nc === 0 ? S.target : '', font: { size: 12 } } };
        lay.annotations.push({ text: `r = ${RG.pearson(x, y).toFixed(2)}`, xref: `x${s} domain`, yref: `y${s} domain`, x: 0.02, y: 1.08, showarrow: false, font: { size: 12 }, xanchor: 'left' });
      });
      $('#p-grid', root).style.height = lay.height + 'px';
      plot($('#p-grid', root), 'Value against each control', data, lay);
    };
    drawGrid();
    $('#logsc', root).onchange = e => { S.logLook = e.target.checked; drawGrid(); };
    const cv = vars.slice(0, 16), z = cv.map(a => cv.map(b => a === b ? 1 : RG.pearson(rows.map(i => D.cols.get(a)[i]), rows.map(i => D.cols.get(b)[i]))));
    const lab = s => s.length > 26 ? s.slice(0, 25) + '…' : s;
    $('#p-corr', root).style.height = Math.max(380, 30 * cv.length + 200) + 'px';
    plot($('#p-corr', root), 'Correlation grid', [{ type: 'heatmap', x: cv.map(lab), y: cv.map(lab), z, zmin: -1, zmax: 1, colorscale: [[0, '#d4580f'], [0.5, '#ffffff'], [1, '#1757ac']], text: z.map(r => r.map(v => v.toFixed(2))), texttemplate: cv.length <= 10 ? '%{text}' : '', hovertemplate: '%{y} and %{x}: %{text}<extra></extra>', xgap: 1, ygap: 1, colorbar: { thickness: 12, title: { text: 'r' } } }],
      { title: { text: 'Correlation grid' }, yaxis: { autorange: 'reversed', showline: false, ticks: '' }, xaxis: { tickangle: -40, showline: false, ticks: '' }, margin: { l: 180, b: 160 } });
    if (D.lat) plot($('#p-map', root), 'Catchment map', [{ x: rows.map(i => D.lon[i]), y: rows.map(i => D.lat[i]), text: rows.map(i => `${D.ids[i]}: ${fmt(D.cols.get(S.target)[i])}`), mode: 'markers', type: 'scatter', marker: { size: 10, color: y, colorscale: 'Viridis', colorbar: { title: { text: S.target.length > 14 ? '' : S.target }, thickness: 12 }, line: { color: '#fff', width: 1 } }, hovertemplate: '%{text}<extra></extra>' }],
      { title: { text: `${S.target} at each catchment` }, xaxis: { title: { text: 'Longitude (°E)' } }, yaxis: { title: { text: 'Latitude (°N)' }, scaleanchor: 'x', scaleratio: 1 } });
    wireNext(root);
  }

  /* ================= STEP 4: METHODS ================= */
  function info() { const rows = usableRows(), y = S.D.cols.get(S.target); return { posY: rows.length > 0 && rows.every(i => y[i] > 0), hasLoc: !!S.D.lat && rows.some(i => ok(S.D.lat[i]) && ok(S.D.lon[i])) }; }
  const runnable = () => { const inf = info(); return RG.METHODS.filter(m => S.methods.has(m.id) && RG.applicable(m, inf).ok).map(m => m.id); };
  function renderMethods(root) {
    const inf = info(), o = S.opt, names = [...S.D.cols.keys()];
    const cardFor = m => { const a = RG.applicable(m, inf), on = a.ok && S.methods.has(m.id); return `<label class="mcard ${a.ok ? (on ? 'on' : '') : 'off'}"><input type="checkbox" data-m="${m.id}" ${on ? 'checked' : ''} ${a.ok ? '' : 'disabled'}><div><b>${m.name}</b><p>${m.about}</p>${m.cite ? `<p class="caption" style="margin-top:4px">${esc(m.cite)}</p>` : ''}${a.ok ? '' : `<div class="why">Not available: ${a.why}.</div>`}</div></label>`; };
    const fam = f => RG.METHODS.filter(m => m.family === f).map(cardFor).join('');
    root.innerHTML = `<h1>Choose methods</h1>
      <p class="lead">Tick the methods to compare. The next step tests each one in the same fair way and ranks them, so you do not have to guess which is best.</p>
      ${about('Three families of method', `<ul>
        <li><b>Regression equations</b> give a formula you can write in a report and use anywhere. They are the standard in regional hydrology (for example USGS StreamStats).</li>
        <li><b>Donor methods</b> copy values from the most similar gauged catchments, by attributes (physical similarity) or by distance (spatial proximity). They need no formula and often work well where gauges are dense (Oudin et al., 2008; Parajka et al., 2013).</li>
        <li><b>Machine learning</b> (random forest, genetic programming) can catch curved and threshold relations, but needs more catchments, and random forest cannot extrapolate beyond the values it has seen.</li>
        <li>The <b>regional mean</b> is a baseline. A method that cannot beat it has learnt nothing useful.</li></ul>`)}
      <h2>Baseline and regression equations</h2><div class="mgroup">${fam('Baseline')}${fam('Regression')}</div>
      <h2>Donor methods</h2><div class="mgroup">${fam('Donor')}</div>
      <h2>Machine learning</h2><div class="mgroup">${fam('Machine learning')}</div>
      <h2>Settings</h2>
      <div class="controls">
        <label class="field"><span>Most controls in one equation</span><input type="number" id="o-maxP" min="1" max="8" value="${o.maxP}"></label>
        <label class="field"><span>Choose controls by</span><select id="o-crit"><option value="aicc" ${o.crit === 'aicc' ? 'selected' : ''}>AICc (recommended for small samples)</option><option value="aic" ${o.crit === 'aic' ? 'selected' : ''}>AIC</option><option value="bic" ${o.crit === 'bic' ? 'selected' : ''}>BIC (prefers shorter equations)</option><option value="adj" ${o.crit === 'adj' ? 'selected' : ''}>Adjusted R²</option></select></label>
        <label class="field"><span>Highest VIF allowed</span><input type="number" id="o-vif" min="1" step="0.5" value="${o.vif}"></label>
        <label class="field check"><input type="checkbox" id="o-sig" ${o.sig ? 'checked' : ''}><span>Keep only controls with p &lt; 0.05</span></label>
        <label class="field check"><input type="checkbox" id="o-smear" ${o.smear ? 'checked' : ''}><span>Correct log equations for back-transformation bias</span></label>
        <label class="field"><span>Weight catchments by (regression)</span><select id="o-w"><option value="">Equal weights</option>${names.filter(n => n !== S.target).map(n => `<option ${n === S.weight ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select><small>For example record length in years</small></label>
      </div>
      <div class="controls">
        <label class="field"><span>Donor catchments (k)</span><input type="number" id="o-k" min="1" max="20" value="${o.k}"></label>
        <label class="field"><span>Random forest trees</span><input type="number" id="o-trees" min="50" max="2000" step="50" value="${o.rfTrees}"></label>
        <label class="field"><span>Smallest leaf (catchments)</span><input type="number" id="o-leaf" min="1" max="20" value="${o.rfLeaf}"></label>
        <label class="field"><span>GP population</span><input type="number" id="o-pop" min="50" max="3000" step="50" value="${o.gpPop}"></label>
        <label class="field"><span>GP generations</span><input type="number" id="o-gens" min="5" max="300" value="${o.gpGens}"></label>
        <label class="field"><span>GP runs</span><input type="number" id="o-runs" min="1" max="10" value="${o.gpRuns}"></label>
        <label class="field"><span>Random seed</span><input type="number" id="o-seed" min="1" value="${o.seed}"></label>
        <button class="btn secondary" id="o-reset">Reset settings</button>
      </div>
      ${about('What the settings mean', `<ul>
        <li><b>AICc</b> (Akaike information criterion, corrected for small samples) balances fit against the number of controls; the lowest wins (Hurvich and Tsai, 1989). <b>BIC</b> punishes extra controls more.</li>
        <li><b>VIF</b> (variance inflation factor) measures how much a control repeats the others. Above about 5, coefficients become unstable and their signs can flip.</li>
        <li><b>p &lt; 0.05</b> keeps only controls whose effect is unlikely to be chance. Note that p values after a search are somewhat optimistic; the cross-validation in the next step is the honest check.</li>
        <li><b>Back-transformation bias:</b> an equation fitted in logs predicts the median, not the mean. The smearing factor of Duan (1983) corrects this; it is usually between 1.00 and 1.10.</li>
        <li><b>Weights:</b> catchments with longer records have more reliable values. Weighted least squares gives them more say (Tasker, 1980).</li>
        <li><b>k donors:</b> 3 to 5 is usual (Oudin et al., 2008).</li></ul>`)}
      ${nextButton('methods')}`;
    const clear = () => { S.res = null; };
    root.querySelectorAll('[data-m]').forEach(c => c.onchange = () => { if (c.checked) S.methods.add(c.dataset.m); else S.methods.delete(c.dataset.m); clear(); const y = document.querySelector('main').scrollTop; go('methods'); document.querySelector('main').scrollTop = y; });
    const bind = (id, key, conv) => { const e = $('#' + id, root); e.onchange = () => { o[key] = e.type === 'checkbox' ? e.checked : conv(e.value); clear(); }; };
    const int = (lo, hi) => v => Math.min(hi, Math.max(lo, Math.round(+v) || lo));
    bind('o-maxP', 'maxP', int(1, 8)); bind('o-crit', 'crit', v => v); bind('o-vif', 'vif', v => Math.max(1, +v || 5)); bind('o-sig', 'sig'); bind('o-smear', 'smear');
    bind('o-k', 'k', int(1, 20)); bind('o-trees', 'rfTrees', int(50, 2000)); bind('o-leaf', 'rfLeaf', int(1, 20)); bind('o-pop', 'gpPop', int(50, 3000)); bind('o-gens', 'gpGens', int(5, 300)); bind('o-runs', 'gpRuns', int(1, 10)); bind('o-seed', 'seed', int(1, 1e9));
    $('#o-w', root).onchange = e => { S.weight = e.target.value; clear(); };
    $('#o-reset', root).onclick = () => { S.opt = { ...DEFOPT, gpFuncs: DEFOPT.gpFuncs.slice() }; S.weight = ''; clear(); go('methods'); };
    wireNext(root);
  }

  /* ================= STEP 5: CROSS-VALIDATE ================= */
  const ctx = () => ({ D: S.D, target: S.target, attrs: S.attrs, opt: S.opt, weights: S.weight ? S.D.cols.get(S.weight) : null });
  async function runCV(progress) {
    const rows = usableRows(), ids = runnable(), cx = ctx(), K = S.cv.k === 0 ? rows.length : Math.min(S.cv.k, rows.length), folds = RG.folds(rows.length, K, S.cv.seed);
    if (rows.length < 10) throw Error('At least 10 catchments with every value are needed.');
    if (!ids.length) throw Error('Tick at least one method in step 4.');
    const Y = S.D.cols.get(S.target), res = {}; let done = 0; const total = ids.length * (folds.length + 1);
    for (const id of ids) {
      const pred = new Map(), chosen = [];
      for (let f = 0; f < folds.length; f++) {
        progress(done / total, `${RG.methodName(id)}: fold ${f + 1} of ${folds.length}`); await tick();
        const test = new Set(folds[f].map(p => rows[p])), train = rows.filter(i => !test.has(i));
        let m = null; try { m = RG.fit(cx, id, train); } catch (e) { console.error(e); }
        if (m) chosen.push(m.vars.slice());
        for (const i of test) pred.set(i, m ? m.predict(RG.row(S.D, i)) : NaN);
        done++;
      }
      progress(done / total, `${RG.methodName(id)}: final fit on all catchments`); await tick();
      let model = null; try { model = RG.fit(cx, id, rows); } catch (e) { console.error(e); } done++;
      const o = rows.map(i => Y[i]), p = rows.map(i => pred.get(i)), fitted = model ? rows.map(i => model.predict(RG.row(S.D, i))) : rows.map(() => NaN);
      const err = rows.map((i, k) => p[k] - o[k]).filter(ok).sort((a, b) => a - b);
      res[id] = { id, model, pred: p, cv: RG.metrics(o, p), fit: RG.metrics(o, fitted), fitted, chosen, errQ: [RG.q(err, 0.05), RG.q(err, 0.95)], cover: 100 * p.filter(ok).length / p.length };
    }
    S.res = { rows, folds: folds.length, ids, res, obs: rows.map(i => Y[i]), target: S.target, attrs: S.attrs.slice(), when: new Date() };
    S.sel = rank()[0];
    if (S.D.lat) { progress(1, 'Testing whether errors cluster in space…'); await tick(); for (const id of ids) { const r = res[id]; r.moran = RG.moran(rows.map(i => S.D.lat[i]), rows.map(i => S.D.lon[i]), r.pred.map((v, k) => S.res.obs[k] - v), S.cv.seed, 499); } }
  }
  function rank(metric = S.cv.metric) {
    const R = S.res, M = RG.METRICS[metric], v = id => R.res[id].cv[metric];
    return R.ids.filter(id => R.res[id].cover >= 90).sort((a, b) => { const A = v(a), B = v(b); if (!ok(A)) return 1; if (!ok(B)) return -1; return M.better === 'high' ? B - A : M.better === 'low' ? A - B : Math.abs(A) - Math.abs(B); }).concat(R.ids.filter(id => R.res[id].cover < 90));
  }
  function renderCV(root) {
    const R = S.res;
    root.innerHTML = `<h1>Test and compare</h1>
      <p class="lead">Each method is tested by cross-validation. The catchments are split into groups; each group in turn is treated as ungauged, the method is built from the other catchments only (including choosing its controls), and it predicts the hidden group. This tells you how well a method will do at a catchment it has never seen.</p>
      <div class="controls">
        <label class="field"><span>Groups (folds)</span><select id="c-k"><option value="5" ${S.cv.k === 5 ? 'selected' : ''}>5</option><option value="10" ${S.cv.k === 10 ? 'selected' : ''}>10 (recommended)</option><option value="0" ${S.cv.k === 0 ? 'selected' : ''}>Leave one out (one catchment at a time)</option></select></label>
        <label class="field"><span>Rank methods by</span><select id="c-m">${Object.entries(RG.METRICS).map(([k, m]) => `<option value="${k}" ${k === S.cv.metric ? 'selected' : ''}>${m.long}</option>`).join('')}</select></label>
        <label class="field"><span>Random seed</span><input type="number" id="c-seed" min="1" value="${S.cv.seed}"></label>
        <button class="btn" id="c-run">${R ? 'Run again' : 'Run the test'}</button>
      </div>
      <div class="progress hidden" id="prog"><div></div></div><p class="caption" id="prog-msg">${usableRows().length} catchments, ${runnable().length} methods.${S.methods.has('gp') ? ' Genetic programming is slow: it is run again in every fold.' : ''}</p>
      ${about('Why this kind of test, and what the scores mean', `<ul>
        <li>Choosing the controls is part of the method, so it is repeated inside every fold. Testing only the final equation would hide the luck of the control search and make the scores look better than they are (Varma and Simon, 2006; Hastie et al., 2009).</li>
        <li>This uses every catchment both for building and for testing, which matters when there are few catchments. A single train/test split gives scores that change a lot with the split.</li>
        <li><b>NSE</b>: 1 is perfect, 0 is no better than the regional mean, below 0 is worse. <b>KGE</b> also checks the mean and the spread. <b>RMSE</b> and <b>MAE</b> are typical errors in the units of the value. <b>PBIAS</b>: positive means over-prediction on average. <b>RMSE of log ratio</b> treats a 20% error the same for small and large values.</li>
        <li><b>Fit on all</b> is the NSE when the final equation predicts the catchments it was built from. A big drop from this to the cross-validated NSE means the method is over-fitting.</li>
        <li><b>Moran's I</b> tests whether neighbouring catchments have errors of the same sign (Moran, 1950). A small p value means the errors cluster in space: a region is over- or under-predicted, and a missing control or a spatial method may help.</li></ul>`)}
      <div id="c-out"></div>
      ${R ? nextButton('cv') : ''}`;
    $('#c-k', root).onchange = e => { S.cv.k = +e.target.value; };
    $('#c-seed', root).onchange = e => { S.cv.seed = Math.max(1, +e.target.value || 42); };
    $('#c-m', root).onchange = e => { S.cv.metric = e.target.value; if (S.res) { S.sel = rank()[0]; drawCV($('#c-out', root)); } };
    $('#c-run', root).onclick = async () => {
      const btn = $('#c-run', root), prog = $('#prog', root), bar = prog.firstElementChild, msg = $('#prog-msg', root); btn.disabled = true; prog.classList.remove('hidden');
      try { await runCV((f, m) => { bar.style.width = `${100 * f}%`; msg.textContent = m; }); go('cv'); }
      catch (e) { console.error(e); msg.textContent = e.message; btn.disabled = false; }
    };
    if (R) drawCV($('#c-out', root));
    wireNext(root);
  }
  function drawCV(out) {
    const R = S.res, order = rank(), best = order[0], sel = S.sel, r = R.res[sel], D = S.D;
    const stability = (() => { const cnt = new Map(); r.chosen.forEach(v => v.forEach(a => cnt.set(a, (cnt.get(a) || 0) + 1))); return [...cnt].sort((a, b) => b[1] - a[1]); })();
    out.innerHTML = `<div class="cards">${card('Best method', RG.methodName(best), `cross-validated ${RG.METRICS[S.cv.metric].name} ${f3(R.res[best].cv[S.cv.metric])}`)}${card('Catchments', R.rows.length, `${R.folds === R.rows.length ? 'leave one out' : R.folds + ' groups'}`)}${card('Baseline (regional mean)', R.res.mean ? f3(R.res.mean.cv.nse) : '–', 'cross-validated NSE')}</div>
      <h2>Ranking</h2>
      ${table(['Rank', 'Method', 'NSE', 'KGE', 'RMSE', 'PBIAS (%)', 'RMSE of log ratio', 'Fit on all (NSE)', ...(D.lat ? ["Moran's I (p)"] : [])], order.map((id, k) => { const q = R.res[id], c = q.cv; const row = [k + 1, `<a href="#" data-sel="${id}" style="${id === sel ? 'font-weight:700;color:var(--ink);text-decoration:none' : ''}">${RG.methodName(id)}</a>${k === 0 ? ' <span class="tag best">Best</span>' : ''}${q.cover < 100 ? `<br><span class="caption">predicted ${fmt(q.cover, 0)}% of catchments</span>` : ''}`, f3(c.nse), f3(c.kge), sig4(c.rmse), fmt(c.pbias, 1), f3(c.rmsle), f3(q.fit.nse), ...(D.lat ? [q.moran ? `${f3(q.moran.I)} (${pfmt(q.moran.p)})` : '–'] : [])]; return row; }), { textCols: [1] })}
      <p class="caption">Click a method name to see its charts below. All scores except “fit on all” come from cross-validation. MAE and R² are in the Excel download. ${R.res.mean ? 'Methods below the regional mean are not worth using.' : ''}</p>
      <h2>${esc(RG.methodName(sel))}</h2>
      <div class="grid2"><div><div class="plot" id="p-ovp"></div><p class="caption">Each point is a catchment predicted while it was hidden. Points on the dashed line are perfect.</p></div>
      <div><div class="plot" id="p-res"></div><p class="caption">Errors against predicted value. A pattern (a curve or a funnel) means the equation's form does not suit the data.</p></div></div>
      ${D.lat ? `<div class="grid2"><div><div class="plot" id="p-emap"></div><p class="caption">Blue: observed higher than predicted (under-prediction). Orange: over-prediction. Bigger circles are bigger errors.</p></div><div>${stabHTML(stability, r)}</div></div>` : stabHTML(stability, r)}`;
    out.querySelectorAll('[data-sel]').forEach(b => b.onclick = e => { e.preventDefault(); S.sel = b.dataset.sel; drawCV(out); });
    const o = R.obs, p = r.pred, all = o.concat(p.filter(ok)), lo = Math.min(...all), hi = Math.max(...all), pad = (hi - lo) * 0.05, ids = R.rows.map(i => D.ids[i]);
    plot($('#p-ovp', out), 'Observed against predicted - ' + RG.methodName(sel), [
      { x: [lo - pad, hi + pad], y: [lo - pad, hi + pad], mode: 'lines', line: { color: GREY, dash: 'dash' }, hoverinfo: 'skip', showlegend: false },
      { x: o, y: p, text: ids, mode: 'markers', type: 'scatter', marker: { color: C[0], size: 8, opacity: 0.8 }, hovertemplate: '%{text}<br>observed %{x}<br>predicted %{y}<extra></extra>', showlegend: false }
    ], { title: { text: `Cross-validated NSE = ${f3(r.cv.nse)}` }, xaxis: { title: { text: `Observed ${S.target}` }, range: [lo - pad, hi + pad] }, yaxis: { title: { text: `Predicted ${S.target}` }, range: [lo - pad, hi + pad], scaleanchor: 'x' } });
    const e = o.map((v, k) => v - p[k]);
    plot($('#p-res', out), 'Errors - ' + RG.methodName(sel), [
      { x: p, y: e, text: ids, mode: 'markers', type: 'scatter', marker: { color: C[1], size: 8, opacity: 0.8 }, hovertemplate: '%{text}<br>predicted %{x}<br>error %{y}<extra></extra>' }
    ], { title: { text: 'Errors (observed − predicted)' }, xaxis: { title: { text: `Predicted ${S.target}` } }, yaxis: { title: { text: 'Observed − predicted' }, zeroline: true, zerolinecolor: GREY }, showlegend: false });
    if (D.lat) {
      const mx = Math.max(...e.filter(ok).map(Math.abs)) || 1;
      plot($('#p-emap', out), 'Map of errors - ' + RG.methodName(sel), [{ x: R.rows.map(i => D.lon[i]), y: R.rows.map(i => D.lat[i]), text: R.rows.map((i, k) => `${D.ids[i]}: error ${sig4(e[k])}`), mode: 'markers', type: 'scatter', marker: { size: e.map(v => ok(v) ? 6 + 18 * Math.sqrt(Math.abs(v) / mx) : 4), color: e.map(v => v >= 0 ? C[0] : C[1]), opacity: 0.75, line: { color: '#fff', width: 1 } }, hovertemplate: '%{text}<extra></extra>' }],
        { title: { text: r.moran ? `Moran's I = ${f3(r.moran.I)}, p = ${pfmt(r.moran.p)}` : 'Map of errors' }, xaxis: { title: { text: 'Longitude (°E)' } }, yaxis: { title: { text: 'Latitude (°N)' }, scaleanchor: 'x' }, showlegend: false });
    }
  }
  function stabHTML(stab, r) {
    if (!['slr', 'mlr', 'pow', 'exp'].includes(r.id) || !stab.length) return '';
    return `<h3>How often each control was chosen</h3><p class="caption" style="margin-top:0">Across the ${r.chosen.length} folds. Controls chosen in nearly every fold are robust; ones chosen only sometimes depend on which catchments happen to be in the sample.</p>
      ${table(['Control', 'Folds', 'Share'], stab.map(([a, c]) => [esc(a), c, `${Math.round(100 * c / r.chosen.length)}%`]), { textCols: [0] })}`;
  }

  /* ================= STEP 6: MODEL ================= */
  function eqText(r, html = true) {
    const m = r.model, T = S.target, b = m.f ? m.f.b : null, f4 = v => sig4(v), name = v => html ? `<b>${esc(v)}</b>` : v;
    switch (m.type) {
      case 'slr': case 'mlr': return `${name(T)} = ${f4(b[0])}${m.vars.map((v, k) => `${b[k + 1] < 0 ? ' − ' : ' + '}${f4(Math.abs(b[k + 1]))} · ${name(v)}`).join('')}`;
      case 'pow': return `${name(T)} = ${f4(Math.exp(b[0]) * m.smear)}${m.vars.map((v, k) => ` · ${name(v)}${html ? `<sup>${f4(b[k + 1])}</sup>` : `^${f4(b[k + 1])}`}`).join('')}`;
      case 'exp': return `${name(T)} = ${f4(Math.exp(b[0]) * m.smear)} · exp(${m.vars.map((v, k) => `${k ? (b[k + 1] < 0 ? ' − ' : ' + ') : (b[k + 1] < 0 ? '−' : '')}${f4(Math.abs(b[k + 1]))} · ${name(v)}`).join('')})`;
      case 'gp': { const t = RG.gpText(m.eq, S.res.attrs, T, f4); return t.eq + (t.legend ? (html ? `<div class="legend">where ${esc(t.legend)}</div>` : ` where ${t.legend}`) : ''); }
      case 'mean': return `${name(T)} = ${f4(m.value)} at every catchment`;
      case 'sim': return `${name(T)} = weighted mean of the ${S.opt.k} gauged catchments most similar in ${m.vars.length} attributes`;
      case 'space': return `${name(T)} = inverse-distance weighted mean of the ${S.opt.k} nearest gauged catchments`;
      case 'rf': return `${name(T)} = average of ${S.opt.rfTrees} regression trees using ${m.vars.length} controls`;
    }
    return '';
  }
  function pyText(r) {
    const m = r.model, b = m.f ? m.f.b : null, v = m.vars, x = v.map((_, k) => 'x' + (k + 1)), leg = '# ' + v.map((a, k) => `${x[k]} = ${a}`).join(', ') + '\n', p = c => c.toPrecision(8);
    if (m.type === 'slr' || m.type === 'mlr') return leg + 'y = ' + p(b[0]) + x.map((n, k) => ` + (${p(b[k + 1])}) * ${n}`).join('');
    if (m.type === 'pow') return leg + 'y = ' + p(Math.exp(b[0]) * m.smear) + x.map((n, k) => ` * ${n}**(${p(b[k + 1])})`).join('');
    if (m.type === 'exp') return leg + 'y = ' + p(Math.exp(b[0]) * m.smear) + ' * np.exp(' + x.map((n, k) => `(${p(b[k + 1])}) * ${n}`).join(' + ') + ')';
    if (m.type === 'gp') return RG.gpText(m.eq, S.res.attrs, S.target, null, true);
    return '# This method has no closed formula.';
  }
  function renderModel(root) {
    const R = S.res, r = R.res[S.sel], m = r.model;
    if (!m) { root.innerHTML = `<h1>Look at the equation</h1><div class="note warn">${esc(RG.methodName(S.sel))} could not be fitted on all catchments with these rules. Try turning off the p &lt; 0.05 rule or allowing more controls.</div>`; return; }
    const isReg = !!m.f, vifs = isReg && m.vars.length > 1 ? RG.vifs(m.vars.map(a => R.rows.map(i => m.tx.x(S.D.cols.get(a)[i])))) : m.vars.map(() => 1);
    root.innerHTML = `<h1>Look at the equation</h1>
      <p class="lead">Method: <b>${esc(RG.methodName(S.sel))}</b>, built again from all ${R.rows.length} catchments. Its cross-validated scores from step 5 tell you how well it should do at an ungauged catchment.</p>
      <div class="controls"><label class="field"><span>Method</span><select id="m-sel">${rank().map(id => `<option value="${id}" ${id === S.sel ? 'selected' : ''}>${RG.methodName(id)} (NSE ${f3(R.res[id].cv.nse)})</option>`).join('')}</select></label></div>
      <div class="eq" id="eq">${eqText(r)}</div>
      <div class="btn-row"><button class="btn secondary" id="cp-eq">Copy the equation</button>${['slr', 'mlr', 'pow', 'exp', 'gp'].includes(m.type) ? '<button class="btn secondary" id="cp-py">Copy as Python</button>' : ''}</div>
      <div class="cards">${card('Cross-validated NSE', f3(r.cv.nse), `RMSE ${sig4(r.cv.rmse)}`)}${card('Fit on all catchments', f3(r.fit.nse), 'NSE')}${isReg ? card('Adjusted R²', f3(m.f.adj), `${m.type === 'pow' || m.type === 'exp' ? 'in log units' : ''}`) + card('Standard error', sig4(Math.sqrt(m.f.s2)), m.tx.log ? 'in natural log units' : 'of the equation') + card('AICc', fmt(m.f.aicc, 1), `${m.f.n} catchments, ${m.vars.length} controls`) + (m.tx.log ? card('Smearing factor', fmt(m.smear, 3), S.opt.smear ? 'applied (Duan, 1983)' : 'not applied') : '') : ''}</div>
      <div id="m-detail"></div>
      ${nextButton('model')}`;
    $('#m-sel', root).onchange = e => { S.sel = e.target.value; go('model'); };
    const copy = async t => { try { await navigator.clipboard.writeText(t); toast('Copied.'); } catch (e) { toast('Select the text and copy it by hand.'); } };
    $('#cp-eq', root).onclick = () => copy(eqText(r, false));
    const py = $('#cp-py', root); if (py) py.onclick = () => copy('import numpy as np\n' + pyText(r));
    const det = $('#m-detail', root);
    if (isReg) {
      const tq = RG.tInv(0.05, m.f.df), lab = k => k === 0 ? (m.tx.log ? 'ln C (constant)' : 'Intercept') : (m.type === 'pow' ? `Exponent of ${esc(m.vars[k - 1])}` : `Coefficient of ${esc(m.vars[k - 1])}`);
      det.innerHTML = `<h2>Coefficients</h2>
        ${table(['Term', 'Estimate', 'Standard error', '95% confidence interval', 't', 'p', 'VIF', 'Correlation sign'], m.f.b.map((b, k) => [lab(k), sig4(b), sig4(m.f.se[k]), `${sig4(b - tq * m.f.se[k])} to ${sig4(b + tq * m.f.se[k])}`, fmt(m.f.t[k], 2), `<span${m.f.p[k] >= 0.05 ? ' style="color:#b42318;font-weight:600"' : ''}>${pfmt(m.f.p[k])}</span>`, k ? fmt(vifs[k - 1], 2) : '', k ? signCheck(m.vars[k - 1], b, R) : '']), { textCols: [0, 7] })}
        <p class="caption">${m.type === 'pow' ? 'Fitted as ln y = ln C + Σ b·ln x.' : m.type === 'exp' ? 'Fitted as ln y = ln C + Σ b·x.' : 'Fitted by ordinary least squares.'}${S.weight ? ` Weighted by ${esc(S.weight)}.` : ''} Check that every sign makes physical sense. “Different” in the last column means the sign in the equation is opposite to the sign of the simple correlation, which can happen when controls overlap.</p>
        <div class="grid2"><div><div class="plot" id="p-lev"></div><p class="caption">Leverage shows how unusual each catchment's controls are. Points above the dashed line (3 × average) have a strong pull on the equation; check their data.</p></div><div><div class="plot" id="p-qq"></div><p class="caption">If the errors are normal, as the p values and intervals assume, the points lie near the line.</p></div></div>`;
      const lev = m.f.lev, lim = 3 * (m.vars.length + 1) / lev.length;
      plot($('#p-lev', det), 'Leverage', [{ x: R.rows.map(i => S.D.ids[i]), y: lev, type: 'bar', marker: { color: lev.map(v => v > lim ? C[7] : C[0]) } }], { title: { text: 'Leverage of each catchment' }, xaxis: { title: { text: 'Catchment' }, type: 'category', showticklabels: lev.length <= 40 }, yaxis: { title: { text: 'Leverage' } }, shapes: [{ type: 'line', xref: 'paper', x0: 0, x1: 1, y0: lim, y1: lim, line: { dash: 'dash', color: GREY } }], showlegend: false });
      const res = m.f.res.slice().sort((a, b) => a - b), sd = RG.sd(res), n = res.length, zq = res.map((_, k) => normInv((k + 0.5) / n));
      plot($('#p-qq', det), 'Normal probability plot', [{ x: zq, y: res.map(v => v / sd), mode: 'markers', marker: { color: C[0] }, showlegend: false }, { x: [-3, 3], y: [-3, 3], mode: 'lines', line: { dash: 'dash', color: GREY }, showlegend: false }], { title: { text: 'Normal probability plot of residuals' }, xaxis: { title: { text: 'Expected (standard normal)' } }, yaxis: { title: { text: 'Standardised residual' } } });
    } else if (m.type === 'rf') {
      const imp = RG.rfImportance(m, S.opt.seed);
      det.innerHTML = `<h2>Which controls matter</h2><div class="plot" id="p-imp"></div><p class="caption">Permutation importance (Breiman, 2001): how much the out-of-bag error grows, as a percentage of the variance of ${esc(S.target)}, when one control is shuffled. Higher means the forest relies on it more. Correlated controls share their importance.</p>`;
      $('#p-imp', det).style.height = Math.max(300, 34 * imp.length + 120) + 'px';
      plot($('#p-imp', det), 'Random forest importance', [{ type: 'bar', orientation: 'h', y: imp.map(q => q.name), x: imp.map(q => q.value), marker: { color: C[0] } }], { title: { text: 'Permutation importance' }, yaxis: { autorange: 'reversed' }, xaxis: { title: { text: 'Increase in error (% of variance)' } }, margin: { l: 220 } });
    } else if (m.type === 'gp') {
      const opts = m.opts;
      det.innerHTML = `<h2>Equations found, from short to long</h2>
        <p class="caption">The suggested equation is the shortest one whose training error is within 5% of the lowest; this is the rule the cross-validation tested. Longer equations fit the training catchments better but often predict new ones worse.</p>
        ${table(['Length', 'Training RMSE', 'Equation', ''], opts.map((q, k) => { const t = RG.gpText(q, S.res.attrs, S.target, sig4); return [q.sz, sig4(q.rmse), `<span style="font-family:'Times New Roman',serif;font-style:italic">${esc(t.eq)}</span><br><span class="caption">${esc(t.legend)}</span>${k === m.sel0 ? ' <span class="tag">suggested</span>' : ''}`, `<button class="btn secondary" data-gp="${k}" ${k === m.sel ? 'disabled' : ''}>${k === m.sel ? 'In use' : 'Use this'}</button>`]; }), { textCols: [2] })}`;
      if (m.sel0 === undefined) m.sel0 = m.sel;
      det.querySelectorAll('[data-gp]').forEach(b => b.onclick = () => { const k = +b.dataset.gp, nm = m.pick(k); nm.pick = m.pick; nm.sel0 = m.sel0; r.model = nm; r.fitted = R.rows.map(i => nm.predict(RG.row(S.D, i))); r.fit = RG.metrics(R.obs, r.fitted); toast('Equation changed. Its cross-validated score is for the suggested rule, not for this exact equation.', 6000); go('model'); });
    } else if (m.type === 'sim' || m.type === 'space') {
      det.innerHTML = `<div class="note">A donor method has no formula: for a new catchment it finds the ${S.opt.k} ${m.type === 'sim' ? 'gauged catchments with the most similar attributes (each attribute scaled to mean 0 and standard deviation 1 first)' : 'nearest gauged catchments'} and takes their weighted mean. Step 7 lists the donors used for each prediction.</div>`;
    } else det.innerHTML = '<div class="note">The regional mean is a baseline for comparison.</div>';
    wireNext(root);
  }
  function signCheck(a, b, R) { const r = RG.pearson(R.rows.map(i => S.D.cols.get(a)[i]), R.obs); return !ok(r) ? '' : Math.sign(r) === Math.sign(b) ? 'Same as correlation' : '<span class="tag down">Different</span>'; }
  function normInv(p) { // Acklam's approximation
    const a = [-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02, 1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00], b = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02, 6.680131188771972e+01, -1.328068155288572e+01], c = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00, -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00], d = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00, 3.754408661907416e+00];
    if (p < 0.02425) { const q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    if (p > 1 - 0.02425) return -normInv(1 - p);
    const q = p - 0.5, r = q * q; return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  }

  /* ================= STEP 7: PREDICT ================= */
  /* one prediction with its 90% range and extrapolation warnings */
  function predictOne(r, row) {
    const m = r.model, R = S.res, v = m.predict(row), out = { value: v, lo: NaN, hi: NaN, how: '', warn: [] };
    if (m.f) { const [a, b, h] = m.interval(row, 0.9); out.lo = a; out.hi = b; out.how = 'prediction interval of the regression'; if (h > m.maxLeverage) out.warn.push('outside the cloud of training catchments (leverage above the largest in the data)'); }
    else if (ok(v)) { out.lo = v + r.errQ[0]; out.hi = v + r.errQ[1]; if (info().posY) out.lo = Math.max(0, out.lo); out.how = 'range of cross-validation errors'; }
    const vars = m.type === 'space' ? [] : (m.type === 'sim' || m.type === 'rf' || m.type === 'gp') ? R.attrs : m.vars;
    const outside = vars.filter(a => { const vals = R.rows.map(i => S.D.cols.get(a)[i]); return row.v[a] < Math.min(...vals) || row.v[a] > Math.max(...vals); });
    if (outside.length) out.warn.push('outside the range of the gauged catchments for ' + outside.join(', '));
    if (!m.f && vars.length > 1) { const mh = maha(vars); if (mh) { const d = mh.dist(row.v); if (d > mh.max) out.warn.push('an unusual combination of attributes (Mahalanobis distance above any gauged catchment)'); } }
    if (m.donors) out.donors = m.donors(row).map(o => `${S.D.ids[o.i]} (${m.type === 'space' ? fmt(o.d, 1) + ' km' : 'distance ' + fmt(o.d, 2)})`);
    return out;
  }
  function maha(vars) { const k = vars.join('|'); if (!maha.c || maha.c.k !== k || maha.c.R !== S.res) maha.c = { k, R: S.res, m: RG.mahalanobis(S.D, vars, S.res.rows) }; return maha.c.m; }
  const needVars = r => r.model.type === 'mean' ? [] : r.model.type === 'space' ? ['Latitude', 'Longitude'] : (['sim', 'rf', 'gp'].includes(r.model.type) ? S.res.attrs : r.model.vars);
  function renderPredict(root) {
    const R = S.res, r = R.res[S.sel], m = r.model;
    if (!m) { root.innerHTML = '<h1>Predict ungauged catchments</h1><div class="note warn">Choose a method that could be fitted (step 6).</div>'; return; }
    const vars = needVars(r);
    root.innerHTML = `<h1>Predict ungauged catchments</h1>
      <p class="lead">Use the ${esc(RG.methodName(S.sel).toLowerCase())} to estimate ${esc(S.target)} where there is no gauge. Type the attributes of one catchment, or load a file of many.</p>
      <div class="controls"><label class="field"><span>Method</span><select id="p-sel">${rank().map(id => R.res[id].model ? `<option value="${id}" ${id === S.sel ? 'selected' : ''}>${RG.methodName(id)} (NSE ${f3(R.res[id].cv.nse)})</option>` : '').join('')}</select></label></div>
      ${about('How far to trust a prediction', `<ul>
        <li>For regression equations, the 90% range is the classical prediction interval (Helsel and Hirsch, 2002). It is wider far from the centre of the data. For log equations it is worked in logs, so it is not symmetric.</li>
        <li>For other methods, the range is taken from the 5% and 95% cross-validation errors of step 5.</li>
        <li>An equation is only valid within the range of the catchments used to build it. Values outside that range, or unusual combinations of values, are flagged. Treat those predictions with great care, or not at all.</li></ul>`)}
      <h2>One catchment</h2>
      <div class="controls" id="p-in">${vars.map(a => { const vals = R.rows.map(i => a === 'Latitude' ? S.D.lat[i] : a === 'Longitude' ? S.D.lon[i] : S.D.cols.get(a)[i]).filter(ok).sort((x, y) => x - y); return `<label class="field"><span>${esc(a)}</span><input type="number" step="any" data-v="${esc(a)}" value="${+RG.q(vals, 0.5).toPrecision(5)}"><small>gauged range ${fmt(vals[0])} to ${fmt(vals[vals.length - 1])}</small></label>`; }).join('') || '<span class="caption">The regional mean needs no attributes.</span>'}</div>
      <div id="p-one"></div>
      <h2>Many catchments from a file</h2>
      <div class="drop" id="drop"><b>Drop a file of ungauged catchments, or click to choose</b><p>One row per catchment, with a name or ID and these columns: ${vars.map(esc).join(', ') || 'none needed'}.</p><input type="file" id="file" accept=".csv,.txt,.xlsx,.xls" hidden></div>
      <div class="btn-row"><button class="btn secondary" id="p-ex">Use the example ungauged catchments</button></div>
      <div id="p-many"></div>
      ${nextButton('predict')}`;
    $('#p-sel', root).onchange = e => { S.sel = e.target.value; S.ung = null; go('predict'); };
    const one = () => {
      const row = { v: {}, lat: NaN, lon: NaN, i: -1 };
      root.querySelectorAll('[data-v]').forEach(inp => { const a = inp.dataset.v, x = +inp.value; if (a === 'Latitude') row.lat = x; else if (a === 'Longitude') row.lon = x; else row.v[a] = x; });
      const p = predictOne(r, row);
      $('#p-one', root).innerHTML = `<div class="pred-big">${esc(S.target)} ≈ ${sig4(p.value)}</div><p class="caption" style="margin:0">90% range: ${sig4(p.lo)} to ${sig4(p.hi)} (${p.how})${p.donors ? `. Donors: ${esc(p.donors.join(', '))}` : ''}</p>${p.warn.length ? `<div class="note warn">This catchment is ${esc(p.warn.join('; and '))}. The prediction is an extrapolation.</div>` : ''}`;
    };
    root.querySelectorAll('[data-v]').forEach(i => i.oninput = one); one();
    const many = t => {
      const H = t.head.map(h => nice(h).toLowerCase()), miss = vars.filter(a => !H.includes(a.toLowerCase()) && !(a === 'Latitude' && H.some(LAT)) && !(a === 'Longitude' && H.some(LON)));
      if (miss.length) throw Error('Missing columns: ' + miss.join(', '));
      const ii = Math.max(0, t.head.findIndex(isId)), col = a => a === 'Latitude' ? H.findIndex(LAT) : a === 'Longitude' ? H.findIndex(LON) : H.indexOf(a.toLowerCase());
      S.ung = { method: S.sel, vars, rows: t.rows.filter(rw => rw.some(c => String(c).trim() !== '')).map(rw => { const row = { v: {}, lat: NaN, lon: NaN, i: -1 }; for (const a of vars) { const x = num(rw[col(a)]); if (a === 'Latitude') row.lat = x; else if (a === 'Longitude') row.lon = x; else row.v[a] = x; } return { name: String(rw[ii]), row, p: predictOne(r, row) }; }) };
      drawMany();
    };
    const drawMany = () => {
      if (!S.ung || S.ung.method !== S.sel) return;
      $('#p-many', root).innerHTML = table(['Catchment', ...S.ung.vars.map(esc), `Predicted ${esc(S.target)}`, 'Lower 90%', 'Upper 90%', 'Warning'], S.ung.rows.map(u => [esc(u.name), ...S.ung.vars.map(a => fmt(a === 'Latitude' ? u.row.lat : a === 'Longitude' ? u.row.lon : u.row.v[a])), `<b>${sig4(u.p.value)}</b>`, sig4(u.p.lo), sig4(u.p.hi), u.p.warn.length ? `<span style="color:#b42318">${esc(u.p.warn.join('; '))}</span>` : '']), { textCols: [0, S.ung.vars.length + 4] }) +
        `<div class="btn-row"><button class="btn secondary" id="p-dl">Download these predictions (CSV)</button></div>`;
      $('#p-dl', root).onclick = () => saveBlob(new Blob(['﻿' + csvText(ungRows())], { type: 'text/csv' }), `${S.target} - predictions for ungauged catchments.csv`);
    };
    const drop = $('#drop', root), input = $('#file', root);
    drop.onclick = () => input.click(); drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); }; drop.ondragleave = () => drop.classList.remove('over');
    const handle = async f => { try { many(await readTable(f)); } catch (e) { toast(e.message, 7000); } };
    drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files[0]) handle(e.dataTransfer.files[0]); };
    input.onchange = () => input.files[0] && handle(input.files[0]);
    $('#p-ex', root).onclick = () => { const e = RG.example(), R0 = RG.rng(5), head = ['Catchment', ...e.head.slice(1, 12)], rows = []; for (let k = 0; k < 6; k++) { const r0 = e.rows[Math.floor(R0() * 60)]; rows.push(['Ungauged ' + (k + 1), ...r0.slice(1, 12).map((v, j) => j < 2 ? +(v + 0.1 * (R0() - 0.5)).toFixed(4) : +(v * (0.9 + 0.2 * R0())).toPrecision(4))]); } try { many({ head, rows }); } catch (err) { toast(err.message + '. The example file only fits the example data.', 7000); } };
    drawMany();
    wireNext(root);
  }
  function ungRows() { return [['Catchment', ...S.ung.vars, `Predicted ${S.target}`, 'Lower 90%', 'Upper 90%', 'Method', 'Warning'], ...S.ung.rows.map(u => [u.name, ...S.ung.vars.map(a => round(a === 'Latitude' ? u.row.lat : a === 'Longitude' ? u.row.lon : u.row.v[a])), round(u.p.value), round(u.p.lo), round(u.p.hi), RG.methodName(S.ung.method), u.p.warn.join('; ')])]; }

  /* ================= STEP 8: DOWNLOAD ================= */
  const REFS = [
    'Breiman, L. (2001). Random forests. Machine Learning, 45, 5–32.',
    'Burn, D. H. (1990). Evaluation of regional flood frequency analysis with a region of influence approach. Water Resources Research, 26(10), 2257–2265.',
    'Duan, N. (1983). Smearing estimate: a nonparametric retransformation method. Journal of the American Statistical Association, 78(383), 605–610.',
    'Harrell, F. E. (2015). Regression Modeling Strategies (2nd ed.). Springer.',
    'Hastie, T., Tibshirani, R. and Friedman, J. (2009). The Elements of Statistical Learning (2nd ed.). Springer.',
    'Helsel, D. R. and Hirsch, R. M. (2002). Statistical Methods in Water Resources. USGS Techniques of Water-Resources Investigations, Book 4, Chapter A3.',
    'Hurvich, C. M. and Tsai, C.-L. (1989). Regression and time series model selection in small samples. Biometrika, 76(2), 297–307.',
    'Keijzer, M. (2003). Improving symbolic regression with interval arithmetic and linear scaling. In Genetic Programming, EuroGP 2003, LNCS 2610, 70–82.',
    'Koza, J. R. (1992). Genetic Programming: On the Programming of Computers by Means of Natural Selection. MIT Press.',
    'Merz, R. and Blöschl, G. (2004). Regionalisation of catchment model parameters. Journal of Hydrology, 287, 95–123.',
    'Moran, P. A. P. (1950). Notes on continuous stochastic phenomena. Biometrika, 37, 17–23.',
    'Oudin, L., Andréassian, V., Perrin, C., Michel, C. and Le Moine, N. (2008). Spatial proximity, physical similarity, regression and ungaged catchments: a comparison of regionalization approaches based on 913 French catchments. Water Resources Research, 44, W03413.',
    'Parajka, J., Viglione, A., Rogger, M., Salinas, J. L., Sivapalan, M. and Blöschl, G. (2013). Comparative assessment of predictions in ungauged basins – Part 1: Runoff-hydrograph studies. Hydrology and Earth System Sciences, 17, 1783–1795.',
    'Tasker, G. D. (1980). Hydrologic regression with weighted least squares. Water Resources Research, 16(6), 1107–1113.',
    'Thomas, D. M. and Benson, M. A. (1970). Generalization of streamflow characteristics from drainage-basin characteristics. USGS Water-Supply Paper 1975.',
    'Varma, S. and Simon, R. (2006). Bias in error estimation when using cross-validation for model selection. BMC Bioinformatics, 7, 91.',
    'Madival, H. P. (2026). Regionalisation Calculator. https://github.com/hpmadival/Regionalisation-Calculator'
  ];
  function methodsParagraph() {
    const R = S.res, o = S.opt, r = R.res[S.sel], m = r.model, order = rank(), K = R.folds === R.rows.length ? 'leave-one-out cross-validation' : `${R.folds}-fold cross-validation (random seed ${S.cv.seed})`;
    const used = R.ids.map(id => RG.methodName(id).toLowerCase());
    const par = [];
    par.push(`Regional estimates of ${R.target} were developed from ${R.rows.length} gauged catchments using ${R.attrs.length} candidate catchment attributes (${R.attrs.join(', ')}). The following methods were compared: ${used.join(', ')}.`);
    if (R.ids.some(id => ['slr', 'mlr', 'pow', 'exp'].includes(id))) par.push(`For the regression equations, all combinations of up to ${o.maxP} controls were evaluated and the combination with the lowest ${o.crit === 'aicc' ? 'corrected Akaike information criterion (AICc; Hurvich and Tsai, 1989)' : o.crit === 'aic' ? 'Akaike information criterion' : o.crit === 'bic' ? 'Bayesian information criterion' : 'adjusted R² (highest)'} was selected, rejecting combinations with a variance inflation factor above ${o.vif}${o.sig ? ' or with any coefficient not significant at the 5% level' : ''}. Power and exponential equations were fitted by least squares on the natural logarithm of ${R.target}${o.smear ? ' and back-transformed with the smearing estimate of Duan (1983)' : ''}${S.weight ? `; catchments were weighted by ${S.weight} (Tasker, 1980)` : ''}.`);
    const donor = []; if (R.ids.includes('sim')) donor.push(`physical similarity, in which the ${o.k} gauged catchments closest in standardised attribute space were used as donors with inverse-distance weights (Burn, 1990; Oudin et al., 2008)`); if (R.ids.includes('space')) donor.push(`spatial proximity, using the ${o.k} nearest gauged catchments with inverse squared distance weights (Merz and Blöschl, 2004)`);
    if (donor.length) par.push(`Donor methods were ${donor.join(', and ')}.`);
    if (R.ids.includes('rf')) par.push(`A random forest (Breiman, 2001) of ${o.rfTrees} regression trees was grown with a third of the controls tried at each split and a minimum leaf size of ${o.rfLeaf} catchments; control importance was measured by out-of-bag permutation.`);
    if (R.ids.includes('gp')) par.push(`Genetic programming symbolic regression (Koza, 1992) with linear scaling (Keijzer, 2003) was run ${o.gpRuns} times with a population of ${o.gpPop} for ${o.gpGens} generations; the shortest equation with a training error within 5% of the lowest was retained.`);
    par.push(`Every method was evaluated by ${K}, in which the complete procedure, including the selection of controls, was repeated within each fold so that the hidden catchments were never used for model building (Varma and Simon, 2006). Performance was measured with the Nash–Sutcliffe efficiency (NSE), the Kling–Gupta efficiency (KGE), the root mean square error and the percent bias${S.D.lat ? `, and spatial autocorrelation of the cross-validation errors was tested with Moran's I (Moran, 1950)` : ''}.`);
    par.push(`The ${RG.methodName(S.sel).toLowerCase()} performed ${S.sel === order[0] ? 'best' : 'as selected'}, with a cross-validated NSE of ${f3(r.cv.nse)}, KGE of ${f3(r.cv.kge)}, RMSE of ${sig4(r.cv.rmse)} and PBIAS of ${fmt(r.cv.pbias, 1)}%${R.res.mean ? `, compared with an NSE of ${f3(R.res.mean.cv.nse)} for the regional mean` : ''}. ${m && m.f ? `The final equation, fitted to all catchments, is ${eqText(r, false)} (adjusted R² = ${f3(m.f.adj)}, n = ${m.f.n}).` : m && m.type === 'gp' ? `The final equation is ${eqText(r, false)}.` : ''}`);
    par.push(`Analyses were carried out with the Regionalisation Calculator (Madival, 2026).`);
    return par;
  }
  function renderDownload(root) {
    const R = S.res;
    root.innerHTML = `<h1>Download results</h1>
      <p class="lead">Take every result with you: the comparison, the equation, the cross-validated predictions for every gauged catchment, and a methods paragraph with references for your report.</p>
      <div class="btn-row"><button class="btn" id="d-xl">Download Excel workbook</button><span class="caption" style="margin:0">Sheets for settings, comparison, cross-validated predictions, coefficients, importance or equations, predictions for ungauged catchments, the methods paragraph and references.</span></div>
      <div class="btn-row"><button class="btn secondary" id="d-cv">Download cross-validated predictions (CSV)</button></div>
      <div class="note">Every chart has a camera button in its top-right corner that saves it as a high-resolution PNG.</div>
      <h2>Methods paragraph for your report</h2><div class="para">${methodsParagraph().map(t => `<p>${esc(t)}</p>`).join('')}</div>
      <div class="btn-row"><button class="btn secondary" id="d-copy">Copy the paragraph</button></div>
      <h2>References</h2><ul class="caption" style="font-size:13px;color:#555">${REFS.map(r => `<li>${esc(r)}</li>`).join('')}</ul>`;
    $('#d-xl', root).onclick = () => { try { excel(); } catch (e) { console.error(e); toast('Could not make the workbook: ' + e.message, 6000); } };
    $('#d-cv', root).onclick = () => saveBlob(new Blob(['﻿' + csvText(cvRows())], { type: 'text/csv' }), `${S.target} - cross-validated predictions.csv`);
    $('#d-copy', root).onclick = async () => { try { await navigator.clipboard.writeText(methodsParagraph().join('\n\n') + '\n\nReferences\n' + REFS.join('\n')); toast('Copied.'); } catch (e) { toast('Select the text and copy it by hand.'); } };
    void R;
  }
  function cvRows() { const R = S.res; return [['Gauge ID', `Observed ${R.target}`, ...R.ids.map(id => `Cross-validated ${RG.methodName(id)}`), ...R.ids.map(id => `Fitted on all, ${RG.methodName(id)}`)], ...R.rows.map((i, k) => [S.D.ids[i], round(R.obs[k]), ...R.ids.map(id => round(R.res[id].pred[k])), ...R.ids.map(id => round(R.res[id].fitted[k]))])]; }
  function excel() {
    const R = S.res, o = S.opt, wb = XLSX.utils.book_new(), add = (n, aoa, w) => { const ws = XLSX.utils.aoa_to_sheet(aoa); ws['!cols'] = (w || (aoa[0] || []).map(() => 18)).map(x => ({ wch: x })); XLSX.utils.book_append_sheet(wb, ws, n.slice(0, 31)); };
    add('About', [['Regionalisation Calculator results'], [], ['Data', S.source], ['Made on', new Date().toLocaleString('en-IN')], ['Value predicted', R.target], ['Catchments used', R.rows.length], ['Candidate controls', R.attrs.join('; ')],
      ['Cross-validation', R.folds === R.rows.length ? 'leave one out' : `${R.folds} folds, seed ${S.cv.seed}`], ['Methods ranked by', RG.METRICS[S.cv.metric].long], [],
      ['Settings'], ['Most controls in one equation', o.maxP], ['Selection criterion', o.crit.toUpperCase()], ['Highest VIF', o.vif], ['Only p < 0.05 controls', o.sig ? 'yes' : 'no'], ['Smearing correction for log equations', o.smear ? 'yes' : 'no'], ['Weights', S.weight || 'equal'],
      ['Donor catchments (k)', o.k], ['Random forest trees', o.rfTrees], ['Smallest leaf', o.rfLeaf], ['GP population, generations, runs', `${o.gpPop}, ${o.gpGens}, ${o.gpRuns}`], ['Random seed', o.seed], [],
      ['Made with the Regionalisation Calculator (hpmadival.github.io).']], [40, 80]);
    add('Comparison', [['Rank', 'Method', 'Cross-validated NSE', 'KGE', 'R²', 'RMSE', 'MAE', 'PBIAS (%)', 'RMSE of log ratio', 'Fit on all NSE', "Moran's I", "Moran's I p value", 'Controls in final model', 'Equation'],
      ...rank().map((id, k) => { const q = R.res[id]; return [k + 1, RG.methodName(id), round(q.cv.nse, 4), round(q.cv.kge, 4), round(q.cv.r2, 4), round(q.cv.rmse, 5), round(q.cv.mae, 5), round(q.cv.pbias, 4), round(q.cv.rmsle, 4), round(q.fit.nse, 4), q.moran ? round(q.moran.I, 4) : '', q.moran ? round(q.moran.p, 3) : '', q.model ? q.model.vars.join('; ') : '', q.model ? eqText(q, false) : '']; })], [6, 34, 12, 10, 10, 12, 12, 10, 12, 12, 10, 12, 50, 90]);
    add('CV predictions', cvRows(), [14, 18, ...R.ids.map(() => 22), ...R.ids.map(() => 22)]);
    for (const id of R.ids.filter(id => R.res[id].model && R.res[id].model.f)) {
      const m = R.res[id].model, tq = RG.tInv(0.05, m.f.df);
      add('Coefficients ' + id, [['Method', RG.methodName(id)], ['Equation', eqText(R.res[id], false)], [], ['Term', 'Estimate', 'Standard error', 'Lower 95%', 'Upper 95%', 't', 'p'], ...m.f.b.map((b, k) => [k ? m.vars[k - 1] : (m.tx.log ? 'ln C' : 'Intercept'), round(b), round(m.f.se[k]), round(b - tq * m.f.se[k]), round(b + tq * m.f.se[k]), round(m.f.t[k], 4), round(m.f.p[k], 4)]), [], ['R²', round(m.f.r2, 4)], ['Adjusted R²', round(m.f.adj, 4)], ['Residual standard error', round(Math.sqrt(m.f.s2))], ['AICc', round(m.f.aicc)], ['Smearing factor', round(m.smear, 5)], ['Catchments', m.f.n]], [30, 60, 16, 16, 16, 10, 10]);
    }
    if (R.res.rf && R.res.rf.model) add('RF importance', [['Control', 'Permutation importance (% of variance)'], ...RG.rfImportance(R.res.rf.model, o.seed).map(q => [q.name, round(q.value, 4)])], [40, 30]);
    if (R.res.gp && R.res.gp.model) add('GP equations', [['Length', 'Training RMSE', 'Equation', 'Variables'], ...R.res.gp.model.opts.map(q => { const t = RG.gpText(q, R.attrs, R.target, sig4); return [q.sz, round(q.rmse), t.eq, t.legend]; })], [8, 14, 80, 60]);
    if (S.ung) add('Ungauged predictions', ungRows());
    add('Methods paragraph', [...methodsParagraph().map(t => [t]), [], ['References'], ...REFS.map(r => [r])], [160]);
    XLSX.writeFile(wb, `${R.target} - Regionalisation Calculator results.xlsx`.replace(/[\\/:*?"<>|]/g, '-'));
  }

  const RENDER = { load: renderLoad, choose: renderChoose, look: renderLook, methods: renderMethods, cv: renderCV, model: renderModel, predict: renderPredict, download: renderDownload };
  function start() { go('load'); }
  if (document.readyState === 'loading') window.addEventListener('DOMContentLoaded', start); else start();
})();
