/* Regionalisation Calculator — main logic.
   Steps: load → choose → check → fit → compare → predict and report. */
{
const { $, $$, esc, nice, fmt, mean, sd, quant, med, skew, pearson, ranks, rng, metrics, axes, svgWrap, empty, tri, COL, watch, download, toCSV, copy, flash } = H;

/* ---------- settings (remembered in this browser) ---------- */
const DEF = { models: ['slr', 'mlr', 'pow', 'exp', 'gp'], maxP: 3, search: 'all', crit: 'aic', vif: 5, sig: true, trainPct: 70, seed: 42, loo: true, pop: 400, gens: 50, runs: 3, depth: 5, pars: '0.004', funcs: ['add', 'sub', 'mul', 'div', 'sqrt', 'log', 'sq'] };
const S = { ...DEF, target: null, attrs: [], ids: '', logXY: false, logSm: false };
try { Object.assign(S, JSON.parse(localStorage.getItem('regionalisationCalculator') || '{}')) } catch (e) { }
const saveS = () => { try { localStorage.setItem('regionalisationCalculator', JSON.stringify(S)) } catch (e) { } };
const MODELS = [['slr', 'Simple linear'], ['mlr', 'Multiple linear'], ['pow', 'Power'], ['exp', 'Exponential'], ['gp', 'Genetic programming']];
const MNAME = Object.fromEntries(MODELS);
const FUNCS = [['add', '+'], ['sub', '−'], ['mul', '×'], ['div', '÷'], ['sqrt', '√'], ['log', 'ln'], ['exp', 'exp'], ['sq', 'x²']];

let T = null, RES = [], SEL = 0, LAST = null, running = false, CORR = new Map();
const hid = el => !el.offsetParent || el.clientWidth < 60;
const steps = H.stepper($('#app'), $('#stepnav'), i => { if (i === 2) drawCheck(); if (i === 4) renderResults(); if (i === 5) { renderPred(); writeReport() } });

/* ---------- maths ---------- */
function inv(A) {
  const n = A.length, M = A.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => i === j ? 1 : 0)]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-10) return null;[M[c], M[p]] = [M[p], M[c]];
    const d = M[c][c]; for (let k = 0; k < 2 * n; k++) M[c][k] /= d;
    for (let r = 0; r < n; r++) { if (r === c) continue; const f = M[r][c]; if (f) for (let k = 0; k < 2 * n; k++) M[r][k] -= f * M[c][k] }
  }
  return M.map(r => r.slice(n));
}
function lgam(x) { const g = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5]; let y = x, t = x + 5.5; t -= (x + 0.5) * Math.log(t); let s = 1.000000000190015; for (const c of g) s += c / ++y; return -t + Math.log(2.5066282746310005 * s / x) }
function betacf(a, b, x) { let qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap; if (Math.abs(d) < 1e-30) d = 1e-30; d = 1 / d; let h = d; for (let m = 1; m <= 200; m++) { const m2 = 2 * m; let aa = m * (b - m) * x / ((qam + m2) * (a + m2)); d = 1 + aa * d; if (Math.abs(d) < 1e-30) d = 1e-30; c = 1 + aa / c; if (Math.abs(c) < 1e-30) c = 1e-30; d = 1 / d; h *= d * c; aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2)); d = 1 + aa * d; if (Math.abs(d) < 1e-30) d = 1e-30; c = 1 + aa / c; if (Math.abs(c) < 1e-30) c = 1e-30; d = 1 / d; const del = d * c; h *= del; if (Math.abs(del - 1) < 3e-12) break } return h }
function betai(a, b, x) { if (x <= 0) return 0; if (x >= 1) return 1; const bt = Math.exp(lgam(a + b) - lgam(a) - lgam(b) + a * Math.log(x) + b * Math.log(1 - x)); return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b }
const pT = (t, df) => df > 0 && isFinite(t) ? betai(df / 2, 0.5, df / (df + t * t)) : NaN;
/* ordinary least squares on standardised controls (stable), coefficients returned in original units */
function ols(cols, y) {
  const n = y.length, p = cols.length, k = p + 1; if (n < k + 1) return null;
  const m = cols.map(c => mean(c)), s = cols.map((c, j) => sd(c, m[j]) || 1);
  const A = Array.from({ length: k }, () => new Array(k).fill(0)), bb = new Array(k).fill(0), z = new Array(k);
  for (let i = 0; i < n; i++) { z[0] = 1; for (let j = 0; j < p; j++) z[j + 1] = (cols[j][i] - m[j]) / s[j]; for (let a = 0; a < k; a++) { bb[a] += z[a] * y[i]; for (let c = 0; c <= a; c++) A[a][c] += z[a] * z[c] } }
  for (let a = 0; a < k; a++) for (let c = a + 1; c < k; c++) A[a][c] = A[c][a];
  const Ai = inv(A); if (!Ai) return null; const g = Ai.map(r => r.reduce((t, v, j) => t + v * bb[j], 0));
  const Tm = Array.from({ length: k }, () => new Array(k).fill(0)); Tm[0][0] = 1; for (let j = 1; j < k; j++) { Tm[0][j] = -m[j - 1] / s[j - 1]; Tm[j][j] = 1 / s[j - 1] }
  const b = Tm.map(r => r.reduce((t, v, j) => t + v * g[j], 0));
  let sse = 0, sst = 0; const my = mean(y); for (let i = 0; i < n; i++) { let v = b[0]; for (let j = 0; j < p; j++) v += b[j + 1] * cols[j][i]; sse += (y[i] - v) ** 2; sst += (y[i] - my) ** 2 }
  const df = n - k, s2 = df > 0 ? sse / df : NaN;
  const TA = Tm.map(r => Ai[0].map((_, c) => r.reduce((t, v, j) => t + v * Ai[j][c], 0)));
  const cov = TA.map(r => Tm.map(r2 => r.reduce((t, v, j) => t + v * r2[j], 0) * s2));
  const se = cov.map((r, i) => Math.sqrt(Math.max(0, r[i]))), t = b.map((v, i) => v / se[i]), pv = t.map(x => pT(x, df));
  const r2 = sst ? 1 - sse / sst : 0;
  return { b, se, t, p: pv, r2, adj: df > 0 ? 1 - (1 - r2) * (n - 1) / df : NaN, aic: n * Math.log(Math.max(sse, 1e-300) / n) + 2 * k, n };
}
const vifs = cols => cols.length < 2 ? cols.map(() => 1) : cols.map((c, j) => { const f = ols(cols.filter((_, i) => i !== j), c); return f ? 1 / Math.max(1e-12, 1 - f.r2) : Infinity });

/* ---------- loading ---------- */
const normId = s => { s = String(s ?? '').trim(); return /^\d+(\.0+)?$/.test(s) ? String(parseInt(s, 10)) : s };
const isId = h => /^(gauge.?id|gauge|id|station.?id|station|site.?id|site|catchment.?id|basin.?id|catchment)$/i.test(h.trim());
function join(tables) {
  const ids = [], pos = new Map(), cols = new Map();
  for (const t of tables) { t.ii = t.head.findIndex(isId); if (t.ii < 0) t.ii = 0; for (const r of t.rows) { const id = normId(r[t.ii]); if (id && !pos.has(id)) { pos.set(id, ids.length); ids.push(id) } } }
  for (const t of tables) t.head.forEach((h, j) => {
    if (j === t.ii) return; const vals = t.rows.map(r => parseFloat(r[j])); const good = vals.filter(isFinite).length;
    if (good < Math.max(3, 0.3 * t.rows.length)) return;
    let key = nice(h) || ('Column ' + (j + 1)); if (cols.has(key)) key += ' (' + t.name.replace(/\.\w+$/, '') + ')';
    const arr = new Float64Array(ids.length).fill(NaN);
    t.rows.forEach(r => { const id = normId(r[t.ii]); if (!id) return; const v = parseFloat(r[j]); if (isFinite(v) && v > -999) arr[pos.get(id)] = v });
    cols.set(key, arr);
  });
  if (!cols.size) throw Error('No numeric columns were found.');
  return { ids, cols };
}
async function loadFiles(files) {
  const st = $('#status'); st.className = 'status'; st.textContent = 'Reading…';
  try { const tabs = []; for (const f of files) tabs.push(await H.readTable(f)); setTable(join(tabs), files.map(f => f.name).join(', ')) }
  catch (e) { st.className = 'status err'; st.textContent = e.message }
}
H.wireDrop($('#drop'), $('#file'), loadFiles);
$('#demo').onclick = async () => {
  try { const r = await fetch('examples/example-catchments.csv'); if (!r.ok) throw 0; setTable(join([{ ...H.parseCSV(await r.text()), name: 'example' }]), 'Example (synthetic Western Ghats catchments)') }
  catch (e) { setTable(join([{ ...H.parseCSV(EXAMPLE()), name: 'example' }]), 'Example (synthetic Western Ghats catchments)') }
  S.target = 'BFI'; S.attrs = []; pickDefaults(); renderAttrs();
};
$('#clear').onclick = () => { T = null; RES = []; $('#status').textContent = 'No table loaded.'; $('#previewBox').hidden = true; $('#next1').disabled = true; steps.reset() };
$('#ids').value = S.ids; $('#ids').onchange = () => { S.ids = $('#ids').value; saveS(); RES = []; renderAttrs() };
const LOC = n => /(^|\s)(lat|latitude|lon|lng|long|longitude)(\s|$|\()/i.test(n);
const FLOWLIKE = n => /(bfi|base ?flow|q ?\d|q mean|mean flow|runoff|recession|discharge|streamflow|flow|elasticity|half flow|high q|low q|zero q|signature)/i.test(n);
function setTable(t, label) {
  T = t; RES = []; LAST = null;
  const st = $('#status'); st.className = 'status'; st.textContent = label + ': ' + t.ids.length + ' catchments, ' + t.cols.size + ' numeric columns.';
  const names = [...t.cols.keys()];
  $('#preview').innerHTML = '<table><tr><th>Gauge ID</th>' + names.slice(0, 8).map(n => `<th>${esc(n)}</th>`).join('') + (names.length > 8 ? '<th>…</th>' : '') + '</tr>' + t.ids.slice(0, 6).map((id, i) => `<tr><td>${esc(id)}</td>` + names.slice(0, 8).map(n => `<td>${fmt(t.cols.get(n)[i], 4)}</td>`).join('') + (names.length > 8 ? '<td></td>' : '') + '</tr>').join('') + '</table>';
  $('#previewBox').hidden = false; $('#next1').disabled = false;
  if (!names.includes(S.target)) S.target = names.find(n => /^bfi$/i.test(n)) || names.find(FLOWLIKE) || names[names.length - 1];
  S.attrs = S.attrs.filter(a => names.includes(a) && a !== S.target);
  if (!S.attrs.length) pickDefaults();
  $('#target').innerHTML = names.map(n => `<option${n === S.target ? ' selected' : ''}>${esc(n)}</option>`).join('');
  steps.open(1); renderAttrs(); saveS();
}
function pickDefaults() { if (!T) return; computeCorr(); S.attrs = [...CORR.keys()].filter(n => !LOC(n) && !FLOWLIKE(n) && isFinite(CORR.get(n).r)).sort((a, b) => Math.abs(CORR.get(b).r) - Math.abs(CORR.get(a).r)).slice(0, 8) }

/* ---------- step 2: choose ---------- */
function idFilter() { const s = S.ids.split(/[\s,;]+/).map(normId).filter(Boolean); return s.length ? new Set(s) : null }
function baseRows() { const f = idFilter(), y = T.cols.get(S.target); return T.ids.map((id, i) => i).filter(i => (!f || f.has(T.ids[i])) && isFinite(y[i])) }
function usableRows() { const X = S.attrs.map(a => T.cols.get(a)); return baseRows().filter(i => X.every(x => isFinite(x[i]))) }
function computeCorr() {
  CORR = new Map(); if (!T) return; const rows = baseRows(), y = T.cols.get(S.target);
  for (const [n, arr] of T.cols) { if (n === S.target) continue; const ix = rows.filter(i => isFinite(arr[i])); const miss = rows.length - ix.length; if (ix.length < 4) { CORR.set(n, { r: NaN, miss }); continue } CORR.set(n, { r: pearson(ix.map(i => arr[i]), ix.map(i => y[i])), miss }) }
}
function renderAttrs() {
  if (!T) return; computeCorr(); const q = $('#aSearch').value.toLowerCase();
  const names = [...CORR.keys()].sort((a, b) => (Math.abs(CORR.get(b).r) || 0) - (Math.abs(CORR.get(a).r) || 0)).filter(n => !q || n.toLowerCase().includes(q));
  $('#attrT tbody').innerHTML = '<tr><th></th><th class="l">Control</th><th>r</th><th>Missing</th></tr>' + names.map(n => {
    const c = CORR.get(n), w = Math.min(100, Math.abs(c.r || 0) * 100);
    const tags = (FLOWLIKE(n) ? '<span class="tag bad" title="Looks like another flow statistic: using it as a control can give a falsely good result">flow statistic?</span>' : '') + (LOC(n) ? '<span class="tag">location</span>' : '');
    return `<tr class="click"><td><input type="checkbox" value="${esc(n)}" aria-label="${esc(n)}"${S.attrs.includes(n) ? ' checked' : ''} style="width:18px;height:18px"></td><td class="l">${esc(n)}${tags}</td><td><span style="display:inline-block;width:46px;height:8px;background:var(--soft);border-radius:4px;vertical-align:middle;margin-right:6px;overflow:hidden"><i style="display:block;height:100%;width:${w}%;background:var(--data)"></i></span>${isFinite(c.r) ? c.r.toFixed(2) : '–'}</td><td class="${c.miss ? 'bad' : ''}">${c.miss || ''}</td></tr>`;
  }).join('');
  $('#nAttr').textContent = S.attrs.length + ' chosen'; updateUsable();
}
function updateUsable() {
  if (!T) return; const n = usableRows().length, k = S.attrs.length, base = baseRows().length; const el = $('#usable');
  el.className = 'msg ' + (n < 10 || !k ? 'warn' : 'ok');
  el.innerHTML = !k ? 'Choose at least one control.' : `<b>${n}</b> catchments have the target and every chosen control${base > n ? ` (${base - n} left out because of missing values)` : ''}.` + (n < 10 ? ' That is too few for a reliable equation.' : '');
  $('#next2').disabled = !k || n < 8;
}
$('#attrT').addEventListener('change', e => { const v = e.target.value; if (e.target.checked) { if (!S.attrs.includes(v)) S.attrs.push(v) } else S.attrs = S.attrs.filter(a => a !== v); RES = []; saveS(); $('#nAttr').textContent = S.attrs.length + ' chosen'; updateUsable() });
$('#attrT').addEventListener('click', e => { const tr = e.target.closest('tr.click'); if (!tr || e.target.tagName === 'INPUT') return; const cb = tr.querySelector('input'); cb.checked = !cb.checked; cb.dispatchEvent(new Event('change', { bubbles: true })) });
$('#aSearch').oninput = renderAttrs;
$('#aAll').onclick = () => { S.attrs = [...CORR.keys()]; RES = []; saveS(); renderAttrs() };
$('#aNone').onclick = () => { S.attrs = []; RES = []; saveS(); renderAttrs() };
$('#aTop').onclick = () => { pickDefaults(); RES = []; saveS(); renderAttrs() };
$('#target').onchange = e => { S.target = e.target.value; S.attrs = S.attrs.filter(a => a !== S.target); RES = []; saveS(); renderAttrs() };

/* ---------- step 3: check ---------- */
function drawCheck() {
  if (!T) return; const rows = usableRows(), vars = [S.target, ...S.attrs];
  const warns = [];
  const flowy = S.attrs.filter(FLOWLIKE); if (flowy.length) warns.push(`<b>${flowy.map(esc).join(', ')}</b> ${flowy.length > 1 ? 'look' : 'looks'} like another flow statistic. These are only known at gauged catchments, so they cannot be used to predict ungauged ones and can make the equation look falsely good.`);
  const per = rows.length / Math.max(1, Math.min(S.maxP, S.attrs.length)); if (per < 10) warns.push(`Only about ${Math.floor(per)} catchments per control. Lower “Most controls in one equation” in the expert settings, or add catchments.`);
  const pairs = []; for (let a = 0; a < S.attrs.length; a++) for (let b = a + 1; b < S.attrs.length; b++) { const A = T.cols.get(S.attrs[a]), B = T.cols.get(S.attrs[b]); const r = pearson(rows.map(i => A[i]), rows.map(i => B[i])); if (Math.abs(r) > 0.8) pairs.push(`${esc(S.attrs[a])} and ${esc(S.attrs[b])} (r = ${r.toFixed(2)})`) }
  if (pairs.length) warns.push('These controls carry nearly the same information: ' + pairs.join('; ') + '. The fitting step will not put such pairs in the same equation (VIF rule), but consider keeping only the one that is easier to explain.');
  $('#warns').innerHTML = warns.length ? warns.map(w => `<div class="msg warn">${w}</div>`).join('') : '<div class="msg ok">No problems found. You can go on to fitting.</div>';
  $('#sumT').innerHTML = '<tr><th class="l">Variable</th><th>Catchments</th><th>Missing</th><th>Minimum</th><th>Median</th><th>Maximum</th><th>Skewness</th><th class="l">Note</th></tr>' + vars.map((v, k) => {
    const a = T.cols.get(v), b = baseRows(), vals = b.map(i => a[i]).filter(isFinite), sk = skew(vals), mn = Math.min(...vals);
    const note = (k === 0 ? 'Target. ' : '') + (Math.abs(sk) > 1 ? (mn > 0 ? 'Skewed: a power equation may suit it.' : 'Skewed, with zero or negative values.') : '');
    return `<tr><td class="l">${esc(v)}</td><td>${vals.length}</td><td class="${b.length - vals.length ? 'bad' : ''}">${b.length - vals.length || ''}</td><td>${fmt(mn, 4)}</td><td>${fmt(med(vals), 4)}</td><td>${fmt(Math.max(...vals), 4)}</td><td>${fmt(sk, 2)}</td><td class="l">${note}</td></tr>`;
  }).join('');
  drawSmalls(); drawCorr();
}
function drawSmalls() {
  const box = $('#smalls'); const rows = usableRows(), y = T.cols.get(S.target);
  box.innerHTML = S.attrs.slice(0, 16).map((a, k) => `<div class="fig sm" id="sm${k}" style="min-height:200px"></div>`).join('');
  S.attrs.slice(0, 16).forEach((a, k) => {
    const el = $('#sm' + k), x = T.cols.get(a); const W = el.clientWidth || 220, Hh = 200, m = { l: 44, r: 8, t: 22, b: 36 };
    const xs = rows.map(i => x[i]), ys = rows.map(i => y[i]); const lg = S.logSm && xs.every(v => v > 0) && ys.every(v => v > 0);
    const pad = (lo, hi) => lg ? [lo / 1.2, hi * 1.2] : [lo - (hi - lo) * 0.06 - 1e-9, hi + (hi - lo) * 0.06 + 1e-9];
    const [x0, x1] = pad(Math.min(...xs), Math.max(...xs)), [y0, y1] = pad(Math.min(...ys), Math.max(...ys));
    const A = axes(W, Hh, m, { min: x0, max: x1, log: lg }, { min: y0, max: y1, log: lg }, '', '', 'cs' + k);
    let g = ''; rows.forEach(i => { g += `<circle cx="${A.sx(x[i]).toFixed(1)}" cy="${A.sy(y[i]).toFixed(1)}" r="3" fill="${COL.data}" fill-opacity=".75"/>` });
    let lab = a; if (lab.length > 28) lab = lab.slice(0, 27) + '…';
    el.innerHTML = svgWrap(W, Hh, A.clip + A.g.replace(/font-size="16"/g, 'font-size="12"') + `<g clip-path="url(#cs${k})">${g}</g><text x="${m.l}" y="15" font-size="13" font-weight="bold">${esc(lab)}  (r = ${fmt(pearson(xs, ys), 2)})</text>`).replace('font-size="14"', 'font-size="11"');
  });
}
$('#logSm').onclick = e => { S.logSm = !S.logSm; e.target.setAttribute('aria-pressed', S.logSm); drawSmalls() };
function drawCorr() {
  const el = $('#fCorr'); if (hid(el)) return; const vars = [S.target, ...S.attrs].slice(0, 14), rows = usableRows(); if (vars.length < 2) return empty(el, 'Choose at least one control.');
  const W = el.clientWidth, n = vars.length, lw = Math.min(170, W * 0.32), cell = Math.max(18, Math.min(46, (W - lw - 10) / n)), Hh = lw * 0.15 + 40 + n * cell + 10; el.style.minHeight = Hh + 'px';
  const top = 10 + 30; let g = '';
  const col = r => { const a = Math.min(1, Math.abs(r)); const c0 = [255, 255, 255], c1 = r >= 0 ? [43, 111, 158] : [138, 151, 158]; return 'rgb(' + c0.map((v, i) => Math.round(v + (c1[i] - v) * a)).join(',') + ')' };
  vars.forEach((v, i) => { let lab = v.length > 24 ? v.slice(0, 23) + '…' : v; g += `<text x="${lw - 6}" y="${top + i * cell + cell / 2 + 4}" text-anchor="end" font-size="12"${i === 0 ? ' font-weight="bold"' : ''}>${esc(lab)}</text><text x="${lw + i * cell + cell / 2}" y="${top - 8}" text-anchor="middle" font-size="11">${i + 1}</text>` });
  vars.forEach((a, i) => vars.forEach((b, j) => {
    const A = T.cols.get(a), B = T.cols.get(b), r = i === j ? 1 : pearson(rows.map(k => A[k]), rows.map(k => B[k]));
    const x = lw + j * cell, y = top + i * cell, bad = i !== j && i > 0 && j > 0 && Math.abs(r) > 0.8;
    g += `<rect x="${x + 1}" y="${y + 1}" width="${cell - 2}" height="${cell - 2}" fill="${col(r)}"${bad ? ' stroke="#c0392b" stroke-width="2.5"' : ''}/>`;
    if (cell >= 30) g += `<text x="${x + cell / 2}" y="${y + cell / 2 + 4}" text-anchor="middle" font-size="11" fill="${Math.abs(r) > 0.6 ? '#fff' : '#222'}">${r.toFixed(2)}</text>`;
  }));
  g += `<text x="${lw}" y="${top + n * cell + 22}" font-size="12">Column numbers follow the row order. First row is the target.</text>`;
  el.innerHTML = svgWrap(W, Math.round(top + n * cell + 34), g);
}

/* ---------- step 4: fit ---------- */
function chips(el, list, key) {
  el.innerHTML = list.map(([k, l]) => `<button type="button" data-k="${k}" aria-pressed="${S[key].includes(k)}">${l}</button>`).join('');
  el.onclick = e => { const b = e.target.closest('button'); if (!b) return; const k = b.dataset.k; if (S[key].includes(k)) { if (S[key].length === 1) return; S[key] = S[key].filter(x => x !== k) } else S[key].push(k); b.setAttribute('aria-pressed', S[key].includes(k)); saveS() };
}
chips($('#models'), MODELS, 'models'); chips($('#funcs'), FUNCS, 'funcs');
const INT = (lo, hi) => v => Math.min(hi, Math.max(lo, Math.round(+v)));
const NUMS = { maxP: INT(1, 8), vif: v => Math.max(1, +v), trainPct: INT(50, 100), seed: INT(1, 1e9), pop: INT(50, 5000), gens: INT(5, 500), runs: INT(1, 20), depth: INT(2, 8) };
function bindAdv() {
  for (const id of ['maxP', 'search', 'crit', 'vif', 'trainPct', 'seed', 'pop', 'gens', 'runs', 'depth', 'pars']) { const el = $('#' + id); el.value = S[id]; el.onchange = () => { const v = NUMS[id] ? NUMS[id](el.value) : el.value; if (NUMS[id] && !isFinite(v)) { el.value = S[id]; return } S[id] = v; el.value = v; saveS() } }
  for (const id of ['sig', 'loo']) { const el = $('#' + id); el.checked = !!S[id]; el.onchange = () => { S[id] = el.checked; saveS() } }
}
bindAdv();
$('#resetAdv').onclick = () => { Object.assign(S, JSON.parse(JSON.stringify(DEF))); saveS(); bindAdv(); chips($('#models'), MODELS, 'models'); chips($('#funcs'), FUNCS, 'funcs') };

const TX = { slr: { y: v => v, x: v => v }, mlr: { y: v => v, x: v => v }, pow: { y: Math.log, x: Math.log }, exp: { y: Math.log, x: v => v } };
const back = (type, z) => type === 'pow' || type === 'exp' ? Math.exp(z) : z;
function fitReg(type, vars, rows, Y, X) {
  const tx = TX[type]; const cols = vars.map(j => rows.map(i => tx.x(X[j][i]))); const y = rows.map(i => tx.y(Y[i]));
  const f = ols(cols, y); if (!f) return null;
  return { ...f, type, vars, predict: v => back(type, f.b[0] + vars.reduce((s, j, k) => s + f.b[k + 1] * tx.x(v[j]), 0)) };
}
function combos(n, k, cb) { const a = []; const rec = s => { if (a.length === k) { cb(a.slice()); return } for (let i = s; i < n; i++) { a.push(i); rec(i + 1); a.pop() } }; rec(0) }
const nCk = (n, k) => { let r = 1; for (let i = 1; i <= k; i++) r = r * (n - k + i) / i; return r };
function selectReg(type, cands, rows, Y, X) {
  const maxP = type === 'slr' ? 1 : Math.min(S.maxP, cands.length, Math.max(1, rows.length - 3));
  const score = f => S.crit === 'aic' ? f.aic : -f.adj;
  const ok = (f, vars) => { if (!f || !isFinite(f.aic)) return false; if (S.sig && f.p.slice(1).some(p => !(p < 0.05))) return false; if (vars.length > 1) { const tx = TX[type]; if (vifs(vars.map(j => rows.map(i => tx.x(X[j][i])))).some(v => v > S.vif)) return false } return true };
  let best = null; const total = [...Array(maxP)].reduce((s, _, k) => s + nCk(cands.length, k + 1), 0);
  if (S.search === 'all' && total <= 150000) { for (let k = 1; k <= maxP; k++) combos(cands.length, k, ix => { const vars = ix.map(i => cands[i]); const f = fitReg(type, vars, rows, Y, X); if (ok(f, vars) && (!best || score(f) < score(best))) best = f }) }
  else { let cur = []; for (let k = 1; k <= maxP; k++) { let sb = null; for (const c of cands) { if (cur.includes(c)) continue; const vars = [...cur, c]; const f = fitReg(type, vars, rows, Y, X); if (ok(f, vars) && (!sb || score(f) < score(sb))) sb = f } if (!sb || (best && score(sb) >= score(best))) break; best = sb; cur = sb.vars } }
  return best;
}

/* genetic programming (symbolic regression with linear scaling) */
const AR = { add: 2, sub: 2, mul: 2, div: 2, sqrt: 1, log: 1, exp: 1, sq: 1 };
function gpEval(nd, X, n) {
  if (nd.v !== undefined) return X[nd.v]; if (nd.c !== undefined) return new Float64Array(n).fill(nd.c);
  const a = gpEval(nd.k[0], X, n), b = nd.k[1] ? gpEval(nd.k[1], X, n) : null, o = new Float64Array(n);
  switch (nd.f) {
    case 'add': for (let i = 0; i < n; i++) o[i] = a[i] + b[i]; break; case 'sub': for (let i = 0; i < n; i++) o[i] = a[i] - b[i]; break;
    case 'mul': for (let i = 0; i < n; i++) o[i] = a[i] * b[i]; break; case 'div': for (let i = 0; i < n; i++) o[i] = Math.abs(b[i]) < 1e-9 ? 1 : a[i] / b[i]; break;
    case 'sqrt': for (let i = 0; i < n; i++) o[i] = Math.sqrt(Math.abs(a[i])); break; case 'log': for (let i = 0; i < n; i++) o[i] = Math.abs(a[i]) < 1e-9 ? 0 : Math.log(Math.abs(a[i])); break;
    case 'exp': for (let i = 0; i < n; i++) o[i] = Math.exp(Math.min(30, Math.max(-30, a[i]))); break; case 'sq': for (let i = 0; i < n; i++) o[i] = a[i] * a[i]; break;
  }
  return o;
}
const size = nd => nd.k ? 1 + nd.k.reduce((s, c) => s + size(c), 0) : 1;
const depth = nd => nd.k ? 1 + Math.max(...nd.k.map(depth)) : 0;
const clone = nd => nd.k ? { f: nd.f, k: nd.k.map(clone) } : { ...nd };
const allNodes = (nd, a = []) => { a.push(nd); if (nd.k) nd.k.forEach(c => allNodes(c, a)); return a };
const key = nd => nd.v !== undefined ? 'x' + nd.v : nd.c !== undefined ? String(nd.c) : nd.f + '(' + nd.k.map(key).join(',') + ')';
function simp(nd) {
  if (!nd.k) return clone(nd); const k = nd.k.map(simp), o = { f: nd.f, k };
  if (k.every(c => c.c !== undefined)) return { c: +gpEval(o, [], 1)[0].toPrecision(6) };
  const c0 = k[0].c, c1 = k[1] ? k[1].c : undefined;
  if (nd.f === 'add') { if (c0 === 0) return k[1]; if (c1 === 0) return k[0] }
  if (nd.f === 'sub') { if (c1 === 0) return k[0]; if (key(k[0]) === key(k[1])) return { c: 0 } }
  if (nd.f === 'mul') { if (c0 === 0 || c1 === 0) return { c: 0 }; if (c0 === 1) return k[1]; if (c1 === 1) return k[0] }
  if (nd.f === 'div') { if (c1 === 1) return k[0]; if (key(k[0]) === key(k[1])) return { c: 1 }; if (c0 === 0) return { c: 0 } }
  return o;
}
function show(nd, names, py) {
  if (nd.v !== undefined) return [names[nd.v], 9];
  if (nd.c !== undefined) { const s = py ? String(+nd.c.toPrecision(6)) : fmt(nd.c, 4); return [nd.c < 0 ? '(' + s + ')' : s, 9] }
  const A = show(nd.k[0], names, py), B = nd.k[1] ? show(nd.k[1], names, py) : null, w = (x, p) => x[1] < p ? '(' + x[0] + ')' : x[0];
  switch (nd.f) {
    case 'add': return [w(A, 1) + ' + ' + w(B, 1), 1]; case 'sub': return [w(A, 1) + (py ? ' - ' : ' − ') + w(B, 2), 1];
    case 'mul': return [w(A, 2) + (py ? ' * ' : ' · ') + w(B, 3), 2]; case 'div': return [w(A, 2) + ' / ' + w(B, 3), 2];
    case 'sqrt': return [py ? 'np.sqrt(np.abs(' + A[0] + '))' : '√|' + A[0] + '|', 9]; case 'log': return [py ? 'np.log(np.abs(' + A[0] + '))' : 'ln|' + A[0] + '|', 9];
    case 'exp': return [py ? 'np.exp(' + A[0] + ')' : 'exp(' + A[0] + ')', 9]; case 'sq': return [py ? w(A, 9) + '**2' : w(A, 9) + '²', 8];
  }
}
function gpRun(train, Y, X, vars, seed, archive, onGen) {
  return new Promise(resolve => {
    const R = rng(seed), n = train.length, nv = vars.length, funcs = S.funcs, maxD = S.depth, pc = +S.pars;
    const Xt = vars.map(j => Float64Array.from(train, i => X[j][i])), y = Float64Array.from(train, i => Y[i]); const my = mean(y), sy = sd(y, my) || 1;
    const term = () => R() < 0.75 ? { v: Math.floor(R() * nv) } : { c: R() < 0.5 ? Math.ceil(R() * 5) : +((R() * 10 - 5).toFixed(2)) };
    const grow = (d, full) => { if (d === 0 || (!full && R() < 0.3)) return term(); const f = funcs[Math.floor(R() * funcs.length)]; return { f, k: AR[f] === 2 ? [grow(d - 1, full), grow(d - 1, full)] : [grow(d - 1, full)] } };
    const ev = nd => {
      const f = gpEval(nd, Xt, n); let mf = 0; for (let i = 0; i < n; i++) { if (!isFinite(f[i])) return { fit: Infinity }; mf += f[i] } mf /= n;
      let c = 0, v = 0; for (let i = 0; i < n; i++) { c += (f[i] - mf) * (y[i] - my); v += (f[i] - mf) ** 2 } if (v < 1e-12 * n) return { fit: Infinity };
      const b = c / v, a = my - b * mf; let se = 0; for (let i = 0; i < n; i++) se += (y[i] - a - b * f[i]) ** 2; const rmse = Math.sqrt(se / n), sz = size(nd);
      return { fit: rmse / sy + pc * sz, a, b, rmse, sz };
    };
    let pop = []; for (let i = 0; i < S.pop; i++) { const t = grow(2 + (i % Math.max(1, maxD - 1)), i % 2 === 0); pop.push({ t, ...ev(t) }) }
    const tour = () => { let b = null; for (let i = 0; i < 5; i++) { const c = pop[Math.floor(R() * pop.length)]; if (!b || c.fit < b.fit) b = c } return b };
    const pick = (t, fn) => { const all = allNodes(t), fs = all.filter(x => x.k); return (fn && fs.length && R() < 0.9) ? fs[Math.floor(R() * fs.length)] : all[Math.floor(R() * all.length)] };
    const put = (dst, src) => { for (const k of Object.keys(dst)) delete dst[k]; Object.assign(dst, clone(src)) };
    const hist = []; let g = 0;
    const step = () => {
      pop.sort((a, b) => a.fit - b.fit); hist.push(pop[0].rmse);
      for (const p of pop) if (isFinite(p.fit) && p.sz <= 41) { const e = archive.get(p.sz); if (!e || p.rmse < e.rmse) archive.set(p.sz, { t: clone(p.t), a: p.a, b: p.b, rmse: p.rmse, sz: p.sz }) }
      onGen(g, hist);
      if (g >= S.gens) { resolve(hist); return }
      const next = pop.slice(0, 2).map(p => ({ ...p, t: clone(p.t) }));
      while (next.length < pop.length) {
        const r = R(); let child = clone(tour().t);
        if (r < 0.8) put(pick(child, true), pick(tour().t, true));
        else if (r < 0.95) put(pick(child, false), grow(2, false));
        else { const cs = allNodes(child).filter(x => x.c !== undefined); if (cs.length) { const c = cs[Math.floor(R() * cs.length)]; c.c = +(c.c * (1 + 0.3 * (R() - 0.5))).toPrecision(4) } }
        if (depth(child) > maxD) child = clone(tour().t);
        next.push({ t: child, ...ev(child) });
      }
      pop = next; g++; setTimeout(step, 0);
    };
    step();
  });
}

$('#run').onclick = async () => {
  if (!T || running) return; const msg = $('#runMsg'); msg.className = 'status';
  const Y = T.cols.get(S.target), X = {}; for (const a of S.attrs) X[a] = T.cols.get(a);
  const rows = usableRows(); if (rows.length < 8 || !S.attrs.length) { msg.className = 'status err'; msg.textContent = 'Need at least 8 catchments and one control. Go back to step 2.'; return }
  const R = rng(S.seed), sh = rows.slice(); for (let i = sh.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1));[sh[i], sh[j]] = [sh[j], sh[i]] }
  const nt = S.trainPct >= 100 ? sh.length : Math.max(6, Math.round(sh.length * S.trainPct / 100)); const train = sh.slice(0, nt), test = sh.slice(nt);
  running = true; $('#run').disabled = true; RES = []; const bar = $('#bar'); bar.style.width = '4%';
  const posY = rows.every(i => Y[i] > 0), out = [], skipped = [], tName = S.target;
  const vals = i => { const o = {}; for (const a of S.attrs) o[a] = X[a][i]; return o };
  const finish = (m, extra) => { const pTr = train.map(i => m.predict(vals(i))), pTe = test.map(i => m.predict(vals(i))); const r = { m, train, test, pTr, pTe, mTr: metrics(train.map(i => Y[i]), pTr), mTe: metrics(test.map(i => Y[i]), pTe), mLoo: {}, ...extra }; out.push(r); return r };
  await new Promise(r => setTimeout(r, 30));
  for (const type of ['slr', 'mlr', 'pow', 'exp']) {
    if (!S.models.includes(type)) continue;
    if ((type === 'pow' || type === 'exp') && !posY) { skipped.push(MNAME[type] + ' (the target has zero or negative values)'); continue }
    const cands = type === 'pow' ? S.attrs.filter(a => rows.every(i => X[a][i] > 0)) : S.attrs;
    const best = selectReg(type, cands, train, Y, X); if (!best) { skipped.push(MNAME[type] + ' (no equation passed the rules)'); continue }
    const b = best.b, v = best.vars, vp = v.map((_, k) => 'x' + (k + 1)); let eq, py;
    const term = (c, n, first) => (first ? (c < 0 ? '−' : '') : (c < 0 ? ' − ' : ' + ')) + fmt(Math.abs(c), 4) + ' · ' + n;
    if (type === 'slr' || type === 'mlr') { eq = esc(tName) + ' = ' + fmt(b[0], 4) + v.map((n, k) => term(b[k + 1], '<span class="v">' + esc(n) + '</span>')).join(''); py = 'y = ' + b[0].toPrecision(6) + vp.map((n, k) => (b[k + 1] < 0 ? ' - ' : ' + ') + Math.abs(b[k + 1]).toPrecision(6) + ' * ' + n).join('') }
    else if (type === 'pow') { eq = esc(tName) + ' = ' + fmt(Math.exp(b[0]), 4) + v.map((n, k) => ' · (' + esc(n) + ')<sup>' + fmt(b[k + 1], 3) + '</sup>').join(''); py = 'y = ' + Math.exp(b[0]).toPrecision(6) + vp.map((n, k) => ' * ' + n + '**' + b[k + 1].toPrecision(6)).join('') }
    else { eq = esc(tName) + ' = ' + fmt(Math.exp(b[0]), 4) + ' · exp(' + v.map((n, k) => term(b[k + 1], esc(n), k === 0)).join('') + ')'; py = 'y = ' + Math.exp(b[0]).toPrecision(6) + ' * np.exp(' + vp.map((n, k) => (k ? ' + ' : '') + b[k + 1].toPrecision(6) + ' * ' + n).join('') + ')' }
    const r = finish(best, { type, name: MNAME[type], eq, py: '# ' + v.map((n, k) => 'x' + (k + 1) + ' = ' + n).join(', ') + '\n' + py, legend: '', coef: best });
    if (S.loo) { const lp = rows.map(i => { const f = fitReg(type, v, rows.filter(j => j !== i), Y, X); return f ? f.predict(vals(i)) : NaN }); r.mLoo = metrics(rows.map(i => Y[i]), lp); r.loo = new Map(rows.map((i, k) => [i, lp[k]])) }
  }
  bar.style.width = '20%'; RES = out; SEL = bestIdx();
  let gp = null;
  if (S.models.includes('gp')) {
    const archive = new Map();
    for (let run = 0; run < S.runs; run++) await gpRun(train, Y, X, S.attrs, S.seed + run * 7919, archive, (g, h) => { bar.style.width = (20 + 80 * ((run + g / S.gens) / S.runs)).toFixed(1) + '%'; msg.textContent = `Genetic programming: run ${run + 1} of ${S.runs}, generation ${g} of ${S.gens}` });
    let front = [...archive.values()].sort((a, b) => a.sz - b.sz), best = Infinity; front = front.filter(e => { if (e.rmse < best - 1e-12) { best = e.rmse; return true } return false });
    if (front.length) {
      const minR = Math.min(...front.map(e => e.rmse));
      const opts = front.map(e => {
        const t = simp(e.t), used = [...new Set(allNodes(t).filter(x => x.v !== undefined).map(x => x.v))].sort((p, q) => p - q);
        const sym = S.attrs.map((_, k) => 'x' + (used.indexOf(k) + 1)); const a = e.a, b = e.b;
        const pred = v => { const Xv = S.attrs.map(n => new Float64Array([v[n]])); return a + b * gpEval(t, Xv, 1)[0] };
        const f = show(t, sym, false)[0], fp = show(t, sym, true)[0];
        const eq = esc(tName) + ' = ' + fmt(a, 4) + (b < 0 ? ' − ' : ' + ') + fmt(Math.abs(b), 4) + ' · [' + esc(f).replace(/²/g, '<sup>2</sup>') + ']';
        const legend = used.map((v, k) => 'x' + (k + 1) + ' = ' + S.attrs[v]).join(';  ');
        const pTe = test.map(i => pred(vals(i)));
        return { sz: e.sz, rmse: e.rmse, predict: pred, vars: used.map(v => S.attrs[v]), eq, legend, py: '# ' + legend + '\ny = ' + a.toPrecision(6) + ' + ' + b.toPrecision(6) + ' * (' + fp + ')', mTe: metrics(test.map(i => Y[i]), pTe) };
      });
      const sug = opts.find(o => o.rmse <= minR * 1.05) || opts[opts.length - 1];
      const r = finish({ predict: sug.predict, vars: sug.vars }, { type: 'gp', name: MNAME.gp, eq: sug.eq, py: sug.py, legend: sug.legend, size: sug.sz });
      r.opts = opts; r.optSel = opts.indexOf(sug); r.optSug = r.optSel; gp = r;
    }
  }
  bar.style.width = '100%'; running = false; $('#run').disabled = false;
  msg.textContent = `${rows.length} catchments used: ${train.length} for training, ${test.length} for testing.` + (skipped.length ? ' Skipped: ' + skipped.join('; ') + '.' : '');
  RES = out; SEL = bestIdx(); LAST = { Y, X, rows, train, test };
  if (!RES.length) { msg.className = 'status err'; msg.textContent = 'No equation could be fitted with these rules. Try turning off “Keep only significant controls” or allowing more controls.'; return }
  $('#next4').disabled = false; steps.open(5); steps.open(4); steps.go(4);
};
function score(r) { return r.test.length ? r.mTe.nse : (isFinite(r.mLoo.nse) ? r.mLoo.nse : r.mTr.nse) }
function bestIdx() { let b = 0, bv = -Infinity; RES.forEach((r, i) => { const v = score(r); if (v > bv) { bv = v; b = i } }); return b }

/* ---------- step 5: compare ---------- */
const f3 = v => fmt(v, 3);
function renderResults() {
  if (!RES.length) { $('#cmp tbody').innerHTML = '<tr><td class="l">Fit the equations in step 4 first.</td></tr>'; return }
  const bi = bestIdx();
  $('#cmp tbody').innerHTML = '<tr><th class="l">Equation type</th><th class="l">Controls used</th><th>Train NSE</th><th>Test NSE</th><th>Test RMSE</th><th>Test PBIAS (%)</th><th>Leave-one-out NSE</th></tr>' +
    RES.map((r, i) => `<tr class="click${i === SEL ? ' pick' : ''}" data-i="${i}"><td class="l">${esc(r.name)}${i === bi ? '<span class="tag pick">best test score</span>' : ''}</td><td class="l">${r.m.vars.map(esc).join(', ')}</td><td>${f3(r.mTr.nse)}</td><td><b>${f3(r.mTe.nse)}</b></td><td>${f3(r.mTe.rmse)}</td><td>${f3(r.mTe.pbias)}</td><td>${f3(r.mLoo.nse)}</td></tr>`).join('');
  $('#cmpNote').textContent = 'NSE: 1 is perfect, 0 is no better than always guessing the average. RMSE is the typical error in the target’s own units. PBIAS: positive means the equation over-predicts on average.';
  const r = RES[SEL]; $('#eq').innerHTML = r.eq; $('#eqLegend').textContent = r.legend ? 'where ' + r.legend : '';
  const tl = [['Equation type', r.name], ['Test NSE', f3(r.mTe.nse)], ['Test R²', f3(r.mTe.r2)], ['Test RMSE', f3(r.mTe.rmse)], ['Train NSE', f3(r.mTr.nse)], ['Leave-one-out NSE', f3(r.mLoo.nse)]];
  $('#tiles').innerHTML = tl.map((t, i) => `<div class="tile${i === 1 ? ' pick' : ''}"><div class="k">${t[0]}</div><div class="v"${i === 0 ? ' style="font-size:17px;white-space:normal"' : ''}>${esc(t[1])}</div></div>`).join('');
  // GP list
  const gpr = RES.find(x => x.opts); $('#gpBox').hidden = !gpr;
  if (gpr) $('#gpT').innerHTML = '<tr><th>Length</th><th>Train RMSE</th><th>Test NSE</th><th class="l">Equation</th><th></th></tr>' + gpr.opts.map((o, k) => `<tr class="${k === gpr.optSel ? 'pick' : ''}"><td>${o.sz}</td><td>${fmt(o.rmse, 3)}</td><td>${f3(o.mTe.nse)}</td><td class="l" style="font:italic 15px 'Times New Roman',serif">${o.eq}${o.legend ? '<br><span class="hint" style="font-style:normal">' + esc(o.legend) + '</span>' : ''}${k === gpr.optSug ? ' <span class="tag">suggested</span>' : ''}</td><td><button class="sm" data-opt="${k}">${k === gpr.optSel ? 'In use' : 'Use this'}</button></td></tr>`).join('');
  // coefficients
  const c = r.coef;
  if (c) {
    const tx = r.type, lab = tx === 'pow' ? ['ln C', 'exponent of '] : tx === 'exp' ? ['ln C', 'coefficient of '] : ['Intercept', ''];
    const vv = c.vars.length > 1 ? vifs(c.vars.map(j => r.train.map(i => TX[tx].x(LAST.X[j][i])))) : [1];
    $('#coef').innerHTML = '<tr><th class="l">Term</th><th>Estimate</th><th>Std error</th><th>t</th><th>p</th><th>VIF</th></tr>' + c.b.map((b, k) => `<tr><td class="l">${k ? esc(lab[1] + c.vars[k - 1]) : lab[0]}</td><td>${fmt(b, 4)}</td><td>${fmt(c.se[k], 3)}</td><td>${f3(c.t[k])}</td><td class="${c.p[k] >= 0.05 ? 'bad' : ''}">${c.p[k] < 0.001 ? '&lt; 0.001' : f3(c.p[k])}</td><td>${k ? f3(vv[k - 1]) : ''}</td></tr>`).join('');
    $('#coefNote').textContent = `Fitted on ${c.n} training catchments` + (tx === 'pow' ? ' as ln y = ln C + Σ c·ln x.' : tx === 'exp' ? ' as ln y = ln C + Σ c·x.' : '.') + ` R² = ${f3(c.r2)}, adjusted R² = ${f3(c.adj)}. Check that each sign makes physical sense.`;
  } else { $('#coef').innerHTML = `<tr><td class="l">Genetic programming equations have two fitted numbers, a and b, in y = a + b · f(x). They are already in the equation above.</td></tr>`; $('#coefNote').textContent = '' }
  drawScat(); drawRes(); drawMap();
}
$('#cmp').addEventListener('click', e => { const tr = e.target.closest('tr[data-i]'); if (!tr) return; SEL = +tr.dataset.i; renderResults(); writeReport() });
$('#gpT').addEventListener('click', e => {
  const b = e.target.closest('[data-opt]'); if (!b) return; const r = RES.find(x => x.opts), o = r.opts[+b.dataset.opt], Y = LAST.Y;
  const vals = i => { const v = {}; for (const a of S.attrs) v[a] = LAST.X[a][i]; return v };
  r.optSel = +b.dataset.opt; r.m = { predict: o.predict, vars: o.vars }; r.eq = o.eq; r.legend = o.legend; r.py = o.py; r.size = o.sz;
  r.pTr = r.train.map(i => o.predict(vals(i))); r.pTe = r.test.map(i => o.predict(vals(i))); r.mTr = metrics(r.train.map(i => Y[i]), r.pTr); r.mTe = metrics(r.test.map(i => Y[i]), r.pTe);
  SEL = RES.indexOf(r); renderResults();
});
function drawScat() {
  const el = $('#fScat'); if (hid(el)) return; if (!RES.length) return empty(el, 'Fit the equations first.'); const r = RES[SEL], Y = LAST.Y;
  const W = el.clientWidth, Hh = el.clientHeight, m = { l: 64, r: 14, t: 12, b: 50 };
  const o = [...r.train, ...r.test].map(i => Y[i]), p = [...r.pTr, ...r.pTe].filter(isFinite);
  const lg = S.logXY && o.every(v => v > 0) && p.every(v => v > 0); let lo = Math.min(...o, ...p), hi = Math.max(...o, ...p);
  if (lg) { lo /= 1.3; hi *= 1.3 } else { const pd = (hi - lo) * 0.06 || 1; lo -= pd; hi += pd }
  const A = axes(W, Hh, m, { min: lo, max: hi, log: lg }, { min: lo, max: hi, log: lg }, 'Observed ' + S.target, 'Predicted ' + S.target, 'cS');
  let g = `<line x1="${A.sx(lo)}" y1="${A.sy(lo)}" x2="${A.sx(hi)}" y2="${A.sy(hi)}" stroke="#777" stroke-dasharray="6 4" stroke-width="1.4"/>`;
  r.train.forEach((i, k) => { if (isFinite(r.pTr[k])) g += `<circle cx="${A.sx(Y[i]).toFixed(1)}" cy="${A.sy(r.pTr[k]).toFixed(1)}" r="4.5" fill="${COL.data}" fill-opacity=".8"/>` });
  r.test.forEach((i, k) => { if (isFinite(r.pTe[k])) g += `<path d="${tri(A.sx(Y[i]), A.sy(r.pTe[k]))}" fill="${COL.pick}"/>` });
  el.innerHTML = svgWrap(W, Hh, A.clip + A.g + `<g clip-path="url(#cS)">${g}</g><text x="${m.l + 10}" y="${m.t + 20}" font-size="15">Test NSE = ${f3(r.mTe.nse)} · Train NSE = ${f3(r.mTr.nse)}</text>`);
}
function drawRes() {
  const el = $('#fRes'); if (hid(el)) return; if (!RES.length) return empty(el, 'Residuals appear here.'); const r = RES[SEL], Y = LAST.Y;
  const W = el.clientWidth, Hh = el.clientHeight, m = { l: 64, r: 14, t: 12, b: 50 };
  const pts = [...r.train.map((i, k) => [r.pTr[k], Y[i] - r.pTr[k], 0]), ...r.test.map((i, k) => [r.pTe[k], Y[i] - r.pTe[k], 1])].filter(q => isFinite(q[0]) && isFinite(q[1]));
  const xs = pts.map(q => q[0]), x0 = Math.min(...xs), x1 = Math.max(...xs), ym = Math.max(...pts.map(q => Math.abs(q[1]))) * 1.15 || 1, px = (x1 - x0) * 0.06 || 1;
  const A = axes(W, Hh, m, { min: x0 - px, max: x1 + px }, { min: -ym, max: ym }, 'Predicted ' + S.target, 'Observed − predicted', 'cR');
  let g = `<line x1="${m.l}" x2="${W - m.r}" y1="${A.sy(0)}" y2="${A.sy(0)}" stroke="#777" stroke-dasharray="6 4"/>`;
  pts.forEach(q => { g += q[2] ? `<path d="${tri(A.sx(q[0]), A.sy(q[1]))}" fill="${COL.pick}"/>` : `<circle cx="${A.sx(q[0]).toFixed(1)}" cy="${A.sy(q[1]).toFixed(1)}" r="4.5" fill="${COL.data}" fill-opacity=".8"/>` });
  el.innerHTML = svgWrap(W, Hh, A.clip + A.g + `<g clip-path="url(#cR)">${g}</g>`);
}
function latlon() { const names = [...T.cols.keys()]; const la = names.find(n => /(^|\s)(lat|latitude)(\s|$|\()/i.test(n)), lo = names.find(n => /(^|\s)(lon|lng|long|longitude)(\s|$|\()/i.test(n)); return la && lo ? [T.cols.get(la), T.cols.get(lo)] : null }
function drawMap() {
  const el = $('#fMap'); if (hid(el)) return; if (!RES.length) return empty(el, 'Fit the equations first.'); const ll = latlon();
  if (!ll) return empty(el, 'Add latitude and longitude columns to your table to see a map of the errors.');
  const r = RES[SEL], Y = LAST.Y, [LA, LO] = ll;
  const pts = [...r.train.map((i, k) => [i, Y[i] - r.pTr[k]]), ...r.test.map((i, k) => [i, Y[i] - r.pTe[k]])].filter(q => isFinite(q[1]) && isFinite(LA[q[0]]) && isFinite(LO[q[0]]));
  if (!pts.length) return empty(el, 'No locations found.');
  const W = el.clientWidth, Hh = el.clientHeight, m = { l: 60, r: 14, t: 12, b: 48 };
  let x0 = Math.min(...pts.map(q => LO[q[0]])), x1 = Math.max(...pts.map(q => LO[q[0]])), y0 = Math.min(...pts.map(q => LA[q[0]])), y1 = Math.max(...pts.map(q => LA[q[0]]));
  const px = (x1 - x0) * 0.08 || 0.5, py = (y1 - y0) * 0.08 || 0.5;
  const A = axes(W, Hh, m, { min: x0 - px, max: x1 + px }, { min: y0 - py, max: y1 + py }, 'Longitude (°E)', 'Latitude (°N)', 'cM');
  const mx = Math.max(...pts.map(q => Math.abs(q[1]))) || 1; let g = '';
  pts.sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).forEach(([i, e]) => { const rad = 3 + 11 * Math.sqrt(Math.abs(e) / mx); g += `<circle cx="${A.sx(LO[i]).toFixed(1)}" cy="${A.sy(LA[i]).toFixed(1)}" r="${rad.toFixed(1)}" fill="${e > 0 ? COL.data : '#fff'}" fill-opacity="${e > 0 ? .75 : 1}" stroke="${COL.data}" stroke-width="1.6"/>` });
  el.innerHTML = svgWrap(W, Hh, A.clip + A.g + `<g clip-path="url(#cM)">${g}</g>`);
}
['#fScat', '#fRes', '#fMap'].forEach(s => watch($(s), () => { if (steps.cur === 4) { drawScat(); drawRes(); drawMap() } }));
watch($('#fCorr'), () => { if (steps.cur === 2 && T) drawCorr() });
const lb = $('#logXY'); lb.setAttribute('aria-pressed', S.logXY); lb.onclick = () => { S.logXY = !S.logXY; lb.setAttribute('aria-pressed', S.logXY); saveS(); drawScat() };
const plain = h => h.replace(/<sup>(.*?)<\/sup>/g, '^$1').replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"');
$('#copyEq').onclick = () => { if (RES.length) copy(plain(RES[SEL].eq) + (RES[SEL].legend ? '\nwhere ' + RES[SEL].legend : ''), $('#copyMsg')) };
$('#copyPy').onclick = () => { if (RES.length) copy('import numpy as np\n' + RES[SEL].py, $('#copyMsg')) };

/* ---------- step 6: predict and report ---------- */
function renderPred() {
  const box = $('#predIn'); if (!RES.length) { box.innerHTML = '<p class="hint">Fit and choose an equation first.</p>'; $('#predOut').textContent = '—'; return }
  const r = RES[SEL];
  box.innerHTML = r.m.vars.map(v => { const vals = r.train.map(i => T.cols.get(v)[i]).sort((p, q) => p - q); return `<div><label>${esc(v)}</label><input type="number" step="any" data-v="${esc(v)}" value="${+vals[Math.floor(vals.length / 2)].toPrecision(5)}"><span class="hint">training range ${fmt(vals[0], 3)} to ${fmt(vals[vals.length - 1], 3)}</span></div>` }).join('');
  calcPred();
}
function calcPred() {
  const r = RES[SEL]; if (!r) return; const v = {}; let out = false;
  for (const el of $$('#predIn input')) { const n = el.dataset.v, x = +el.value; v[n] = x; const a = r.train.map(i => T.cols.get(n)[i]); if (x < Math.min(...a) || x > Math.max(...a)) out = true }
  $('#predOut').textContent = S.target + ' ≈ ' + fmt(r.m.predict(v), 4);
  $('#predWarn').textContent = out ? 'At least one value is outside the range of the training catchments. The prediction is an extrapolation and may be unreliable.' : '';
}
$('#predIn').addEventListener('input', calcPred);
let UNG = null;
const norm = s => String(s).toLowerCase().replace(/[_\s]+/g, ' ').trim();
H.wireDrop($('#dropU'), $('#fileU'), async files => {
  const msg = $('#uMsg'); msg.className = 'status';
  try {
    if (!RES.length) throw Error('Fit and choose an equation first.');
    const t = await H.readTable(files[0]), r = RES[SEL], H2 = t.head.map(norm);
    const miss = r.m.vars.filter(v => !H2.includes(norm(v))); if (miss.length) throw Error('Missing columns: ' + miss.join(', '));
    const ii = Math.max(0, t.head.findIndex(isId));
    UNG = t.rows.map(row => { const v = {}; let out = false; for (const n of r.m.vars) { const x = parseFloat(row[H2.indexOf(norm(n))]); v[n] = x; const a = r.train.map(i => T.cols.get(n)[i]); if (x < Math.min(...a) || x > Math.max(...a)) out = true } return [row[ii], r.m.predict(v), out] });
    $('#uOut').innerHTML = '<table><tr><th>Catchment</th><th>Predicted ' + esc(S.target) + '</th><th class="l">Note</th></tr>' + UNG.map(u => `<tr><td>${esc(u[0])}</td><td>${fmt(u[1], 4)}</td><td class="l${u[2] ? ' bad' : ''}">${u[2] ? 'outside training range' : ''}</td></tr>`).join('') + '</table>';
    msg.textContent = UNG.length + ' catchments predicted.'; $('#saveU').disabled = false;
  } catch (e) { msg.className = 'status err'; msg.textContent = e.message }
});
$('#saveU').onclick = () => { if (UNG) download('predictions for ungauged catchments.csv', H.toCSV([['Catchment', 'Predicted ' + S.target, 'Outside training range'], ...UNG.map(u => [u[0], isFinite(u[1]) ? +u[1].toPrecision(6) : '', u[2] ? 'yes' : 'no'])])) };
function writeReport() {
  if (!RES.length || !LAST) { $('#report').value = 'Fit the equations first.'; return }
  const r = RES[SEL], n = LAST.rows.length, sel = S.search === 'all' ? 'testing every combination of controls' : 'forward stepwise selection';
  const types = RES.map(x => x.name.toLowerCase()).join(', ');
  const t = [
    `Regionalisation of ${S.target} was carried out for ${n} gauged catchments using ${S.attrs.length} candidate catchment attributes (${S.attrs.join(', ')}). The catchments were split at random into a training set of ${LAST.train.length} catchments (${S.trainPct}%) and a test set of ${LAST.test.length} catchments (random seed ${S.seed}). The following types of regional equation were fitted on the training catchments only: ${types}.`,
    S.models.some(m => m !== 'gp') ? `For the regression equations, the controls were chosen by ${sel} using ${S.crit === 'aic' ? 'the Akaike information criterion (AIC)' : 'the adjusted coefficient of determination'}, allowing at most ${S.maxP} controls per equation and rejecting combinations with a variance inflation factor above ${S.vif}${S.sig ? '; only controls significant at the 5% level (p < 0.05) were kept' : ''}. Power equations were fitted as straight lines on the logarithms of the target and the controls, and exponential equations on the logarithm of the target.` : '',
    S.models.includes('gp') ? `Genetic programming (symbolic regression) was run ${S.runs} times with a population of ${S.pop} equations for ${S.gens} generations, using the operators ${S.funcs.map(f => FUNCS.find(x => x[0] === f)[1]).join(' ')} and linear scaling of the output (Keijzer, 2003). From the best equations of each length, the shortest equation with a training error within 5% of the lowest was suggested.` : '',
    `Each equation was evaluated on the test catchments with the Nash–Sutcliffe efficiency (NSE), the root mean square error (RMSE) and the percent bias (PBIAS)${S.loo ? ', and with leave-one-out cross-validation on all catchments (controls fixed)' : ''}.`,
    `The selected equation is the ${r.name.toLowerCase()} equation: ${plain(r.eq)}${r.legend ? ', where ' + r.legend : ''}. On the test catchments it gives NSE = ${f3(r.mTe.nse)}, RMSE = ${f3(r.mTe.rmse)} and PBIAS = ${f3(r.mTe.pbias)}% (training NSE = ${f3(r.mTr.nse)}${isFinite(r.mLoo.nse) ? '; leave-one-out NSE = ' + f3(r.mLoo.nse) : ''}).`,
    '', 'Results for all equation types:', ...RES.map(x => `${x.name}: test NSE ${f3(x.mTe.nse)}, test RMSE ${f3(x.mTe.rmse)}, training NSE ${f3(x.mTr.nse)}${isFinite(x.mLoo.nse) ? ', leave-one-out NSE ' + f3(x.mLoo.nse) : ''}; controls: ${x.m.vars.join(', ')}.`),
    '', 'Computed with the Regionalisation Calculator (Madival, 2026), https://hpmadival.github.io/regionalisation-calculator/'
  ].filter((x, i, a) => x !== '' || a[i - 1] !== '');
  $('#report').value = t.join('\n\n').replace(/\n\n\n+/g, '\n\n');
}
$('#copyRep').onclick = () => copy($('#report').value, $('#repMsg'));
$('#saveRep').onclick = () => download('regionalisation methods and results.txt', $('#report').value, 'text/plain');
$('#saveCmp').onclick = () => { if (!RES.length) return; download('regionalisation model comparison.csv', H.toCSV([['Equation type', 'Equation', 'Controls', 'Train R squared', 'Train NSE', 'Train RMSE', 'Test R squared', 'Test NSE', 'Test RMSE', 'Test PBIAS (%)', 'Test KGE', 'Leave-one-out NSE', 'Training catchments', 'Test catchments'], ...RES.map(r => [r.name, plain(r.eq) + (r.legend ? ' where ' + r.legend : ''), r.m.vars.join('; '), ...[r.mTr.r2, r.mTr.nse, r.mTr.rmse, r.mTe.r2, r.mTe.nse, r.mTe.rmse, r.mTe.pbias, r.mTe.kge, r.mLoo.nse].map(v => isFinite(v) ? +v.toPrecision(5) : ''), r.train.length, r.test.length])])) };
$('#savePred').onclick = () => { if (!RES.length) return; const Y = LAST.Y; const rows = [...LAST.train.map(i => [i, 'Training']), ...LAST.test.map(i => [i, 'Test'])]; const vals = i => { const o = {}; for (const a of S.attrs) o[a] = LAST.X[a][i]; return o }; download('regionalisation predictions.csv', H.toCSV([['Gauge ID', 'Set', 'Observed ' + S.target, ...RES.map(r => 'Predicted by ' + r.name)], ...rows.map(([i, s]) => [T.ids[i], s, Y[i], ...RES.map(r => { const p = r.m.predict(vals(i)); return isFinite(p) ? +p.toPrecision(6) : '' })])])) };

/* built-in copy of the example, used when the page is opened from disk */
function EXAMPLE() {
  const R = rng(11), N = () => { let u = 0; while (!u) u = R(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * R()) };
  const rows = [['Gauge ID', 'Latitude', 'Longitude', 'Area (km2)', 'Mean elevation (m)', 'Mean slope (%)', 'Mean rainfall (mm per day)', 'Aridity index', 'Forest fraction', 'Hard rock fraction', 'Soil depth (m)', 'Clay fraction', 'BFI', 'Q95 (mm per day)', 'Recession b']];
  for (let i = 0; i < 60; i++) {
    const lat = 8.4 + R() * 9, lon = 73.6 + (lat - 8) * 0.12 + R() * 1.6, area = Math.exp(3.5 + R() * 4.5), elev = 80 + R() * 1100, slope = 2 + elev / 60 + R() * 6, p = 3 + 9 * Math.exp(-((lon - 74.4 - (lat - 8) * 0.12) ** 2) / 0.6) + R() * 2, ar = Math.max(0.25, 3.2 / p + 0.1 * N()), ff = Math.min(0.95, Math.max(0.05, 0.12 + p / 16 + 0.08 * N())), hr = Math.min(1, Math.max(0.2, 0.75 + 0.15 * N())), sdp = Math.max(0.4, 0.6 + ff * 1.6 + 0.3 * N()), cl = Math.min(0.5, Math.max(0.08, 0.28 - 0.08 * ff + 0.04 * N()));
    const bfi = Math.min(0.8, Math.max(0.1, 0.08 + 0.3 * ff + 0.08 * sdp - 0.12 * hr + 0.002 * slope + 0.025 * N()));
    const q95 = Math.max(0.001, 0.02 * Math.pow(p, 1.3) * Math.pow(sdp, 0.9) * Math.exp(-0.5 * hr) * Math.exp(0.2 * N()));
    const rb = 1.05 + 0.35 * ar + 0.1 * Math.log(sdp) + 0.06 * N();
    rows.push([String(14001 + i), lat.toFixed(4), lon.toFixed(4), area.toFixed(1), elev.toFixed(0), slope.toFixed(2), p.toFixed(2), ar.toFixed(3), ff.toFixed(3), hr.toFixed(3), sdp.toFixed(2), cl.toFixed(3), bfi.toFixed(3), q95.toFixed(4), rb.toFixed(3)]);
  }
  return H.toCSV(rows);
}
window.REG_EXAMPLE = EXAMPLE;
}
