/* Regionalisation Calculator — calculation engine.
   Pure functions only (no page code), so each method can be checked on its own. */
(function (root) {
  'use strict';
  const RG = {};
  const ok = v => typeof v === 'number' && Number.isFinite(v);
  RG.ok = ok;

  /* ================= basic statistics ================= */
  RG.mean = a => { let s = 0, n = 0; for (const v of a) if (ok(v)) { s += v; n++; } return n ? s / n : NaN; };
  RG.sd = a => { const m = RG.mean(a); let s = 0, n = 0; for (const v of a) if (ok(v)) { s += (v - m) ** 2; n++; } return n > 1 ? Math.sqrt(s / (n - 1)) : NaN; };
  RG.sorted = a => a.filter(ok).sort((x, y) => x - y);
  RG.q = (s, p) => { const n = s.length; if (!n) return NaN; if (n === 1) return s[0]; const h = (n - 1) * p, lo = Math.floor(h), hi = Math.ceil(h); return s[lo] + (h - lo) * (s[hi] - s[lo]); };
  RG.median = a => RG.q(RG.sorted(a), 0.5);
  RG.skew = a => { const f = a.filter(ok), n = f.length; if (n < 3) return NaN; const m = RG.mean(f), s = RG.sd(f); if (!(s > 0)) return 0; let t = 0; for (const v of f) t += ((v - m) / s) ** 3; return n / ((n - 1) * (n - 2)) * t; };
  RG.pearson = (a, b) => {
    let n = 0, sa = 0, sb = 0; for (let i = 0; i < a.length; i++) if (ok(a[i]) && ok(b[i])) { n++; sa += a[i]; sb += b[i]; }
    if (n < 3) return NaN; const ma = sa / n, mb = sb / n; let c = 0, va = 0, vb = 0;
    for (let i = 0; i < a.length; i++) if (ok(a[i]) && ok(b[i])) { c += (a[i] - ma) * (b[i] - mb); va += (a[i] - ma) ** 2; vb += (b[i] - mb) ** 2; }
    return va > 0 && vb > 0 ? c / Math.sqrt(va * vb) : NaN;
  };
  RG.spearman = (a, b) => { const ix = a.map((_, i) => i).filter(i => ok(a[i]) && ok(b[i])); const rk = v => { const o = ix.map(i => v[i]), s = o.map((x, k) => [x, k]).sort((p, q) => p[0] - q[0]), r = new Array(o.length); for (let k = 0; k < s.length;) { let e = k; while (e + 1 < s.length && s[e + 1][0] === s[k][0]) e++; for (let j = k; j <= e; j++) r[s[j][1]] = (k + e) / 2 + 1; k = e + 1; } return r; }; return RG.pearson(rk(a), rk(b)); };
  RG.rng = seed => { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
  RG.shuffle = (a, R) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  /* incomplete beta, Student t (Numerical Recipes) */
  function lgam(x) { const g = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5]; let y = x, t = x + 5.5; t -= (x + 0.5) * Math.log(t); let s = 1.000000000190015; for (const c of g) s += c / ++y; return -t + Math.log(2.5066282746310005 * s / x); }
  function betacf(a, b, x) { const qab = a + b, qap = a + 1, qam = a - 1; let c = 1, d = 1 - qab * x / qap; if (Math.abs(d) < 1e-30) d = 1e-30; d = 1 / d; let h = d; for (let m = 1; m <= 300; m++) { const m2 = 2 * m; let aa = m * (b - m) * x / ((qam + m2) * (a + m2)); d = 1 + aa * d; if (Math.abs(d) < 1e-30) d = 1e-30; c = 1 + aa / c; if (Math.abs(c) < 1e-30) c = 1e-30; d = 1 / d; h *= d * c; aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2)); d = 1 + aa * d; if (Math.abs(d) < 1e-30) d = 1e-30; c = 1 + aa / c; if (Math.abs(c) < 1e-30) c = 1e-30; d = 1 / d; const del = d * c; h *= del; if (Math.abs(del - 1) < 3e-14) break; } return h; }
  function betai(a, b, x) { if (x <= 0) return 0; if (x >= 1) return 1; const bt = Math.exp(lgam(a + b) - lgam(a) - lgam(b) + a * Math.log(x) + b * Math.log(1 - x)); return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b; }
  RG.pT = (t, df) => df > 0 && ok(t) ? betai(df / 2, 0.5, df / (df + t * t)) : NaN; // two-sided p value
  RG.tInv = (p2, df) => { // t value with two-sided probability p2 (e.g. 0.10 for a 90% interval)
    if (!(df > 0)) return NaN; let lo = 0, hi = 1000;
    for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (RG.pT(m, df) > p2) lo = m; else hi = m; }
    return (lo + hi) / 2;
  };

  /* small matrix helpers */
  function inv(A) {
    const n = A.length, M = A.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => i === j ? 1 : 0)]);
    for (let c = 0; c < n; c++) {
      let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      if (Math.abs(M[p][c]) < 1e-12) return null; [M[c], M[p]] = [M[p], M[c]];
      const d = M[c][c]; for (let k = 0; k < 2 * n; k++) M[c][k] /= d;
      for (let r = 0; r < n; r++) { if (r === c) continue; const f = M[r][c]; if (f) for (let k = 0; k < 2 * n; k++) M[r][k] -= f * M[c][k]; }
    }
    return M.map(r => r.slice(n));
  }
  RG.inv = inv;

  /* ================= scores ================= */
  RG.metrics = (o, p) => {
    const ix = o.map((_, i) => i).filter(i => ok(o[i]) && ok(p[i])), n = ix.length; if (n < 2) return { n };
    const O = ix.map(i => o[i]), P = ix.map(i => p[i]), mo = RG.mean(O), mp = RG.mean(P);
    let sse = 0, sae = 0, sso = 0, ssp = 0, c = 0, so = 0, sp = 0, sle = 0, nl = 0;
    for (let i = 0; i < n; i++) { const e = P[i] - O[i]; sse += e * e; sae += Math.abs(e); sso += (O[i] - mo) ** 2; ssp += (P[i] - mp) ** 2; c += (O[i] - mo) * (P[i] - mp); so += O[i]; sp += P[i]; if (O[i] > 0 && P[i] > 0) { sle += (Math.log(P[i] / O[i])) ** 2; nl++; } }
    const r = sso > 0 && ssp > 0 ? c / Math.sqrt(sso * ssp) : NaN, al = sso > 0 ? Math.sqrt(ssp / sso) : NaN, be = mo !== 0 ? mp / mo : NaN;
    return { n, nse: sso > 0 ? 1 - sse / sso : NaN, r2: ok(r) ? r * r : NaN, r, rmse: Math.sqrt(sse / n), mae: sae / n, pbias: so !== 0 ? 100 * (sp - so) / so : NaN,
      kge: ok(r) && ok(al) && ok(be) ? 1 - Math.sqrt((r - 1) ** 2 + (al - 1) ** 2 + (be - 1) ** 2) : NaN, rmsle: nl === n ? Math.sqrt(sle / n) : NaN };
  };
  RG.METRICS = {
    nse: { name: 'NSE', long: 'Nash–Sutcliffe efficiency', better: 'high' },
    kge: { name: 'KGE', long: 'Kling–Gupta efficiency', better: 'high' },
    r2: { name: 'R²', long: 'Squared correlation', better: 'high' },
    rmse: { name: 'RMSE', long: 'Root mean square error', better: 'low' },
    mae: { name: 'MAE', long: 'Mean absolute error', better: 'low' },
    pbias: { name: 'PBIAS (%)', long: 'Percent bias', better: 'zero' },
    rmsle: { name: 'RMSE of log ratio', long: 'Root mean square of ln(predicted ÷ observed)', better: 'low' }
  };

  /* ================= least squares ================= */
  /* weighted least squares on centred and scaled controls (numerically stable);
     cols: array of arrays (one per control), y: array, w: weights or null.
     Returns coefficients in original units with standard errors, p values, AICc and the matrix needed for intervals. */
  RG.ols = (cols, y, w) => {
    const n = y.length, p = cols.length, k = p + 1; if (n < k + 1) return null;
    const W = w ? (() => { const m = RG.mean(w); return w.map(v => v / m); })() : null, wt = i => W ? W[i] : 1;
    const m = cols.map(c => RG.mean(c)), s = cols.map(c => RG.sd(c) || 1);
    const A = Array.from({ length: k }, () => new Array(k).fill(0)), bb = new Array(k).fill(0), z = new Array(k);
    for (let i = 0; i < n; i++) { z[0] = 1; for (let j = 0; j < p; j++) z[j + 1] = (cols[j][i] - m[j]) / s[j]; const wi = wt(i); for (let a = 0; a < k; a++) { bb[a] += wi * z[a] * y[i]; for (let c = 0; c <= a; c++) A[a][c] += wi * z[a] * z[c]; } }
    for (let a = 0; a < k; a++) for (let c = a + 1; c < k; c++) A[a][c] = A[c][a];
    const Ai = inv(A); if (!Ai) return null;
    const g = Ai.map(r => r.reduce((t, v, j) => t + v * bb[j], 0));
    // T maps scaled coefficients to original units: b = T g
    const T = Array.from({ length: k }, () => new Array(k).fill(0)); T[0][0] = 1;
    for (let j = 1; j < k; j++) { T[0][j] = -m[j - 1] / s[j - 1]; T[j][j] = 1 / s[j - 1]; }
    const b = T.map(r => r.reduce((t, v, j) => t + v * g[j], 0));
    let sse = 0, sst = 0, wsum = 0, ybar = 0;
    for (let i = 0; i < n; i++) { ybar += wt(i) * y[i]; wsum += wt(i); } ybar /= wsum;
    const fit = new Array(n), res = new Array(n);
    for (let i = 0; i < n; i++) { let v = b[0]; for (let j = 0; j < p; j++) v += b[j + 1] * cols[j][i]; fit[i] = v; res[i] = y[i] - v; sse += wt(i) * res[i] ** 2; sst += wt(i) * (y[i] - ybar) ** 2; }
    const df = n - k, s2 = df > 0 ? sse / df : NaN;
    const TA = T.map(r => Ai[0].map((_, c) => r.reduce((t, v, j) => t + v * Ai[j][c], 0)));
    const XtXi = TA.map(r => T.map(r2 => r.reduce((t, v, j) => t + v * r2[j], 0))); // (X'WX)^-1 in original units
    const se = XtXi.map((r, i) => Math.sqrt(Math.max(0, r[i] * s2))), t = b.map((v, i) => v / se[i]), pv = t.map(x => RG.pT(Math.abs(x), df));
    const r2 = sst ? 1 - sse / sst : 0;
    const ll = n * Math.log(Math.max(sse, 1e-300) / n), kk = k + 1; // +1 for the error variance
    // leverage of each catchment: h = w x'(X'WX)^-1 x
    const lev = new Array(n); for (let i = 0; i < n; i++) { const x = [1, ...cols.map(c => c[i])]; lev[i] = wt(i) * quad(XtXi, x); }
    return { b, se, t, p: pv, r2, adj: df > 0 ? 1 - (1 - r2) * (n - 1) / df : NaN, s2, df, n, k, XtXi, fit, res, lev,
      aic: ll + 2 * kk, aicc: ll + 2 * kk + (n - kk - 1 > 0 ? 2 * kk * (kk + 1) / (n - kk - 1) : Infinity), bic: ll + kk * Math.log(n) };
  };
  const quad = (M, x) => { let s = 0; for (let i = 0; i < x.length; i++) for (let j = 0; j < x.length; j++) s += x[i] * M[i][j] * x[j]; return s; };
  RG.vifs = cols => cols.length < 2 ? cols.map(() => 1) : cols.map((c, j) => { const f = RG.ols(cols.filter((_, i) => i !== j), c, null); return f ? 1 / Math.max(1e-12, 1 - f.r2) : Infinity; });

  /* ================= data ================= */
  /* D = { ids, cols: Map(name -> Float64Array), lat, lon (arrays or null) }
     A "row" is { v: {name: value}, lat, lon } so ungauged catchments look the same as gauged ones. */
  RG.row = (D, i) => { const v = {}; for (const [k, a] of D.cols) v[k] = a[i]; return { v, lat: D.lat ? D.lat[i] : NaN, lon: D.lon ? D.lon[i] : NaN, i }; };
  RG.haversine = (a1, o1, a2, o2) => { const R = 6371, r = Math.PI / 180, dl = (a2 - a1) * r, dn = (o2 - o1) * r; const h = Math.sin(dl / 2) ** 2 + Math.cos(a1 * r) * Math.cos(a2 * r) * Math.sin(dn / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };

  /* ================= the methods ================= */
  /* Each method: fit(ctx, idx) -> model { predict(row), vars, ... }.
     ctx = { D, target, attrs, opt, weights } ; idx = training catchments */
  const TX = { lin: { y: v => v, x: v => v, inv: v => v, log: false }, pow: { y: Math.log, x: Math.log, inv: Math.exp, log: true }, exp: { y: Math.log, x: v => v, inv: Math.exp, log: true } };
  function fitReg(ctx, type, vars, idx) {
    const tx = TX[type], Y = ctx.D.cols.get(ctx.target);
    const cols = vars.map(a => idx.map(i => tx.x(ctx.D.cols.get(a)[i]))), y = idx.map(i => tx.y(Y[i]));
    const w = ctx.weights ? idx.map(i => ctx.weights[i]) : null;
    const f = RG.ols(cols, y, w); if (!f) return null;
    // Duan (1983) smearing factor corrects the low bias when a log equation is turned back into real units
    let smear = 1;
    if (tx.log && ctx.opt.smear) { let s = 0, ws = 0; f.res.forEach((e, i) => { const wi = w ? w[i] : 1; s += wi * Math.exp(e); ws += wi; }); smear = s / ws; }
    const lin = r => { let z = f.b[0]; vars.forEach((a, k) => { z += f.b[k + 1] * tx.x(r.v[a]); }); return z; };
    return {
      type, vars, f, smear, tx,
      predict: r => { const z = lin(r); return ok(z) ? tx.inv(z) * smear : NaN; },
      /* classical prediction interval (Helsel and Hirsch, 2002), in log units for log equations */
      interval: (r, level = 0.9) => {
        const x = [1, ...vars.map(a => tx.x(r.v[a]))]; if (x.some(v => !ok(v))) return [NaN, NaN, NaN];
        const h = quad(f.XtXi, x), tq = RG.tInv(1 - level, f.df), z = lin(r), half = tq * Math.sqrt(f.s2 * (1 + h));
        return [tx.inv(z - half), tx.inv(z + half), h];
      },
      leverage: r => { const x = [1, ...vars.map(a => tx.x(r.v[a]))]; return quad(f.XtXi, x); },
      maxLeverage: Math.max(...f.lev)
    };
  }
  function combos(n, k, cb) { const a = []; const rec = s => { if (a.length === k) { cb(a.slice()); return; } for (let i = s; i < n; i++) { a.push(i); rec(i + 1); a.pop(); } }; rec(0); }
  const nCk = (n, k) => { let r = 1; for (let i = 1; i <= k; i++) r = r * (n - k + i) / i; return r; };
  /* chooses the controls: every combination up to maxP (or forward stepwise if there are too many),
     scored by AICc, AIC, BIC or adjusted R², with a VIF limit and an optional significance rule */
  function selectReg(ctx, type, idx) {
    const o = ctx.opt, Dc = ctx.D.cols;
    let cands = ctx.attrs.slice();
    if (type === 'pow') cands = cands.filter(a => idx.every(i => Dc.get(a)[i] > 0));
    const maxP = type === 'slr' ? 1 : Math.min(o.maxP, cands.length, Math.max(1, Math.floor((idx.length - 2) / 3)));
    const score = m => o.crit === 'adj' ? -m.f.adj : m.f[o.crit];
    const good = m => {
      if (!m || !ok(m.f.aic)) return false;
      if (o.sig && m.f.p.slice(1).some(p => !(p < 0.05))) return false;
      if (m.vars.length > 1) { const tx = TX[type === 'slr' || type === 'mlr' ? 'lin' : type]; if (RG.vifs(m.vars.map(a => idx.map(i => tx.x(Dc.get(a)[i])))).some(v => v > o.vif)) return false; }
      return true;
    };
    const t2 = type === 'slr' || type === 'mlr' ? 'lin' : type;
    let best = null;
    const total = Array.from({ length: maxP }, (_, k) => nCk(cands.length, k + 1)).reduce((a, b) => a + b, 0);
    if (total <= 20000) {
      for (let k = 1; k <= maxP; k++) combos(cands.length, k, ix => { const vars = ix.map(i => cands[i]), m = fitReg(ctx, t2, vars, idx); if (good(m) && (!best || score(m) < score(best))) best = m; });
    } else {
      let cur = [];
      for (let k = 1; k <= maxP; k++) {
        let sb = null; for (const c of cands) { if (cur.includes(c)) continue; const m = fitReg(ctx, t2, [...cur, c], idx); if (good(m) && (!sb || score(m) < score(sb))) sb = m; }
        if (!sb || (best && score(sb) >= score(best))) break; best = sb; cur = sb.vars;
      }
    }
    if (best) best.type = type;
    return best;
  }

  /* --- random forest (Breiman, 2001) --- */
  function buildTree(X, y, idx, o, R, depth) {
    let s = 0; for (const i of idx) s += y[i]; const mean = s / idx.length;
    if (idx.length < 2 * o.minLeaf || depth >= o.maxDepth) return { v: mean };
    let ss = 0; for (const i of idx) ss += (y[i] - mean) ** 2; if (ss < 1e-12) return { v: mean };
    const p = X.length, feats = RG.shuffle([...Array(p).keys()], R).slice(0, o.mtry);
    let best = null;
    for (const j of feats) {
      const ord = idx.slice().sort((a, b) => X[j][a] - X[j][b]); let sl = 0, sl2 = 0, tot = 0, tot2 = 0;
      for (const i of ord) { tot += y[i]; tot2 += y[i] ** 2; }
      for (let k = 0; k < ord.length - 1; k++) {
        const v = y[ord[k]]; sl += v; sl2 += v * v; const nl = k + 1, nr = ord.length - nl;
        if (nl < o.minLeaf || nr < o.minLeaf || X[j][ord[k]] === X[j][ord[k + 1]]) continue;
        const sse = (sl2 - sl * sl / nl) + ((tot2 - sl2) - (tot - sl) ** 2 / nr);
        if (!best || sse < best.sse) best = { sse, j, thr: (X[j][ord[k]] + X[j][ord[k + 1]]) / 2 };
      }
    }
    if (!best) return { v: mean };
    const L = idx.filter(i => X[best.j][i] <= best.thr), Rr = idx.filter(i => X[best.j][i] > best.thr);
    return { j: best.j, thr: best.thr, l: buildTree(X, y, L, o, R, depth + 1), r: buildTree(X, y, Rr, o, R, depth + 1) };
  }
  const treePred = (t, x) => { while (t.v === undefined) t = x[t.j] <= t.thr ? t.l : t.r; return t.v; };
  function fitRF(ctx, idx) {
    const o = ctx.opt, vars = ctx.attrs, Y = ctx.D.cols.get(ctx.target), R = RG.rng(o.seed + 101);
    const n = idx.length, X = vars.map(a => idx.map(i => ctx.D.cols.get(a)[i])), y = idx.map(i => Y[i]);
    const ro = { mtry: Math.max(1, Math.floor(vars.length / 3)), minLeaf: o.rfLeaf, maxDepth: 30 };
    const trees = [], oob = []; const oobSum = new Array(n).fill(0), oobN = new Array(n).fill(0);
    for (let b = 0; b < o.rfTrees; b++) {
      const boot = Array.from({ length: n }, () => Math.floor(R() * n)), inb = new Set(boot), out = [...Array(n).keys()].filter(i => !inb.has(i));
      const t = buildTree(X, y, boot, ro, R, 0); trees.push(t); oob.push(out);
      for (const i of out) { oobSum[i] += treePred(t, X.map(c => c[i])); oobN[i]++; }
    }
    const predict = r => { const x = vars.map(a => r.v[a]); if (x.some(v => !ok(v))) return NaN; let s = 0; for (const t of trees) s += treePred(t, x); return s / trees.length; };
    return { type: 'rf', vars, trees, predict, X, y, oob, oobPred: oobSum.map((s, i) => oobN[i] ? s / oobN[i] : NaN), ro };
  }
  /* permutation importance on out-of-bag catchments: how much the error grows when one control is shuffled */
  RG.rfImportance = (m, seed) => {
    const R = RG.rng(seed), p = m.vars.length, inc = new Array(p).fill(0), cnt = new Array(p).fill(0);
    m.trees.forEach((t, b) => {
      const out = m.oob[b]; if (out.length < 2) return;
      const err = rows => { let s = 0; out.forEach((i, k) => { s += (treePred(t, rows[k]) - m.y[i]) ** 2; }); return s / out.length; };
      const base = out.map(i => m.X.map(c => c[i])), e0 = err(base);
      for (let j = 0; j < p; j++) { const perm = RG.shuffle(out.map(i => m.X[j][i]), R); const rows = base.map((r, k) => { const c = r.slice(); c[j] = perm[k]; return c; }); inc[j] += err(rows) - e0; cnt[j]++; }
    });
    const v = RG.sd(m.y) ** 2 || 1;
    return m.vars.map((a, j) => ({ name: a, value: cnt[j] ? 100 * inc[j] / cnt[j] / v : 0 })).sort((a, b) => b.value - a.value);
  };

  /* --- physical similarity: k most similar catchments in standardised attribute space (Burn, 1990; Oudin et al., 2008) --- */
  function fitSim(ctx, idx) {
    const vars = ctx.attrs, Y = ctx.D.cols.get(ctx.target), k = Math.min(ctx.opt.k, idx.length);
    const m = vars.map(a => RG.mean(idx.map(i => ctx.D.cols.get(a)[i]))), s = vars.map(a => RG.sd(idx.map(i => ctx.D.cols.get(a)[i])) || 1);
    const Z = idx.map(i => vars.map((a, j) => (ctx.D.cols.get(a)[i] - m[j]) / s[j]));
    const donors = r => { const z = vars.map((a, j) => (r.v[a] - m[j]) / s[j]); if (z.some(v => !ok(v))) return []; return idx.map((i, q) => ({ i, d: Math.sqrt(Z[q].reduce((t, v, j) => t + (v - z[j]) ** 2, 0) / vars.length) })).filter(o => o.i !== r.i).sort((a, b) => a.d - b.d).slice(0, k); };
    return { type: 'sim', vars, donors, predict: r => { const d = donors(r); if (!d.length) return NaN; let sw = 0, sv = 0; for (const o of d) { const w = 1 / (o.d + 0.05); sw += w; sv += w * Y[o.i]; } return sv / sw; } };
  }
  /* --- spatial proximity: nearest gauged catchments by distance, inverse distance weights (Merz and Blöschl, 2004; Oudin et al., 2008) --- */
  function fitSpace(ctx, idx) {
    const D = ctx.D, Y = D.cols.get(ctx.target), k = Math.min(ctx.opt.k, idx.length);
    const donors = r => ok(r.lat) && ok(r.lon) ? idx.filter(i => i !== r.i && ok(D.lat[i]) && ok(D.lon[i])).map(i => ({ i, d: RG.haversine(r.lat, r.lon, D.lat[i], D.lon[i]) })).sort((a, b) => a.d - b.d).slice(0, k) : [];
    return { type: 'space', vars: ['Latitude', 'Longitude'], donors, predict: r => { const d = donors(r); if (!d.length) return NaN; let sw = 0, sv = 0; for (const o of d) { const w = 1 / Math.max(1, o.d) ** 2; sw += w; sv += w * Y[o.i]; } return sv / sw; } };
  }
  /* --- regional mean: the baseline every method should beat --- */
  function fitMean(ctx, idx) { const Y = ctx.D.cols.get(ctx.target), m = RG.mean(idx.map(i => Y[i])); return { type: 'mean', vars: [], predict: () => m, value: m }; }

  /* --- genetic programming: symbolic regression with linear scaling (Koza, 1992; Keijzer, 2003) --- */
  const AR = { add: 2, sub: 2, mul: 2, div: 2, sqrt: 1, log: 1, exp: 1, sq: 1 };
  RG.GP_FUNCS = [['add', '+'], ['sub', '−'], ['mul', '×'], ['div', '÷'], ['sqrt', '√'], ['log', 'ln'], ['exp', 'exp'], ['sq', 'x²']];
  function gpEval(nd, X, n) {
    if (nd.v !== undefined) return X[nd.v]; if (nd.c !== undefined) return new Float64Array(n).fill(nd.c);
    const a = gpEval(nd.k[0], X, n), b = nd.k[1] ? gpEval(nd.k[1], X, n) : null, o = new Float64Array(n);
    switch (nd.f) {
      case 'add': for (let i = 0; i < n; i++) o[i] = a[i] + b[i]; break;
      case 'sub': for (let i = 0; i < n; i++) o[i] = a[i] - b[i]; break;
      case 'mul': for (let i = 0; i < n; i++) o[i] = a[i] * b[i]; break;
      case 'div': for (let i = 0; i < n; i++) o[i] = Math.abs(b[i]) < 1e-9 ? 1 : a[i] / b[i]; break; // protected division
      case 'sqrt': for (let i = 0; i < n; i++) o[i] = Math.sqrt(Math.abs(a[i])); break;
      case 'log': for (let i = 0; i < n; i++) o[i] = Math.abs(a[i]) < 1e-9 ? 0 : Math.log(Math.abs(a[i])); break;
      case 'exp': for (let i = 0; i < n; i++) o[i] = Math.exp(Math.min(30, Math.max(-30, a[i]))); break;
      case 'sq': for (let i = 0; i < n; i++) o[i] = a[i] * a[i]; break;
    }
    return o;
  }
  const size = nd => nd.k ? 1 + nd.k.reduce((s, c) => s + size(c), 0) : 1;
  const depthOf = nd => nd.k ? 1 + Math.max(...nd.k.map(depthOf)) : 0;
  const clone = nd => nd.k ? { f: nd.f, k: nd.k.map(clone) } : { ...nd };
  const allNodes = (nd, a = []) => { a.push(nd); if (nd.k) nd.k.forEach(c => allNodes(c, a)); return a; };
  const key = nd => nd.v !== undefined ? 'x' + nd.v : nd.c !== undefined ? String(nd.c) : nd.f + '(' + nd.k.map(key).join(',') + ')';
  function simp(nd) {
    if (!nd.k) return clone(nd); const k = nd.k.map(simp), o = { f: nd.f, k };
    if (k.every(c => c.c !== undefined)) return { c: +gpEval(o, [], 1)[0].toPrecision(6) };
    const c0 = k[0].c, c1 = k[1] ? k[1].c : undefined;
    if (nd.f === 'add') { if (c0 === 0) return k[1]; if (c1 === 0) return k[0]; }
    if (nd.f === 'sub') { if (c1 === 0) return k[0]; if (key(k[0]) === key(k[1])) return { c: 0 }; }
    if (nd.f === 'mul') { if (c0 === 0 || c1 === 0) return { c: 0 }; if (c0 === 1) return k[1]; if (c1 === 1) return k[0]; }
    if (nd.f === 'div') { if (c1 === 1) return k[0]; if (key(k[0]) === key(k[1])) return { c: 1 }; if (c0 === 0) return { c: 0 }; }
    return o;
  }
  function show(nd, names, py, fmtc) {
    if (nd.v !== undefined) return [names[nd.v], 9];
    if (nd.c !== undefined) { const s = py ? String(+nd.c.toPrecision(6)) : fmtc(nd.c); return [nd.c < 0 ? '(' + s + ')' : s, 9]; }
    const A = show(nd.k[0], names, py, fmtc), B = nd.k[1] ? show(nd.k[1], names, py, fmtc) : null, w = (x, p) => x[1] < p ? '(' + x[0] + ')' : x[0];
    switch (nd.f) {
      case 'add': return [w(A, 1) + ' + ' + w(B, 1), 1];
      case 'sub': return [w(A, 1) + (py ? ' - ' : ' − ') + w(B, 2), 1];
      case 'mul': return [w(A, 2) + (py ? ' * ' : ' · ') + w(B, 3), 2];
      case 'div': return [w(A, 2) + ' / ' + w(B, 3), 2];
      case 'sqrt': return [py ? 'np.sqrt(np.abs(' + A[0] + '))' : '√|' + A[0] + '|', 9];
      case 'log': return [py ? 'np.log(np.abs(' + A[0] + '))' : 'ln|' + A[0] + '|', 9];
      case 'exp': return [py ? 'np.exp(' + A[0] + ')' : 'exp(' + A[0] + ')', 9];
      case 'sq': return [py ? w(A, 9) + '**2' : w(A, 9) + '²', 8];
    }
  }
  /* one GP search; returns the best equation of each length (the Pareto front of length against error) */
  function gpSearch(ctx, idx, seed) {
    const o = ctx.opt, vars = ctx.attrs, Y = ctx.D.cols.get(ctx.target), R = RG.rng(seed);
    const n = idx.length, nv = vars.length, funcs = o.gpFuncs, maxD = o.gpDepth, pc = o.gpPars;
    const Xt = vars.map(a => Float64Array.from(idx, i => ctx.D.cols.get(a)[i])), y = Float64Array.from(idx, i => Y[i]);
    const my = RG.mean(y), sy = RG.sd(y) || 1;
    const term = () => R() < 0.75 ? { v: Math.floor(R() * nv) } : { c: R() < 0.5 ? Math.ceil(R() * 5) : +((R() * 10 - 5).toFixed(2)) };
    const grow = (d, full) => { if (d === 0 || (!full && R() < 0.3)) return term(); const f = funcs[Math.floor(R() * funcs.length)]; return { f, k: AR[f] === 2 ? [grow(d - 1, full), grow(d - 1, full)] : [grow(d - 1, full)] }; };
    const ev = nd => {
      const f = gpEval(nd, Xt, n); let mf = 0; for (let i = 0; i < n; i++) { if (!ok(f[i])) return { fit: Infinity }; mf += f[i]; } mf /= n;
      let c = 0, v = 0; for (let i = 0; i < n; i++) { c += (f[i] - mf) * (y[i] - my); v += (f[i] - mf) ** 2; } if (v < 1e-12 * n) return { fit: Infinity };
      const b = c / v, a = my - b * mf; let se = 0; for (let i = 0; i < n; i++) se += (y[i] - a - b * f[i]) ** 2;
      const rmse = Math.sqrt(se / n), sz = size(nd); return { fit: rmse / sy + pc * sz, a, b, rmse, sz };
    };
    let pop = []; for (let i = 0; i < o.gpPop; i++) { const t = grow(2 + (i % Math.max(1, maxD - 1)), i % 2 === 0); pop.push({ t, ...ev(t) }); }
    const tour = () => { let b = null; for (let i = 0; i < 5; i++) { const c = pop[Math.floor(R() * pop.length)]; if (!b || c.fit < b.fit) b = c; } return b; };
    const pick = (t, fn) => { const all = allNodes(t), fs = all.filter(x => x.k); return (fn && fs.length && R() < 0.9) ? fs[Math.floor(R() * fs.length)] : all[Math.floor(R() * all.length)]; };
    const put = (dst, src) => { for (const k of Object.keys(dst)) delete dst[k]; Object.assign(dst, clone(src)); };
    const archive = new Map();
    for (let g = 0; g <= o.gpGens; g++) {
      pop.sort((a, b) => a.fit - b.fit);
      for (const p of pop) if (ok(p.fit) && p.sz <= 41) { const e = archive.get(p.sz); if (!e || p.rmse < e.rmse) archive.set(p.sz, { t: clone(p.t), a: p.a, b: p.b, rmse: p.rmse, sz: p.sz }); }
      if (g === o.gpGens) break;
      const next = pop.slice(0, 2).map(p => ({ ...p, t: clone(p.t) }));
      while (next.length < pop.length) {
        const r = R(); let child = clone(tour().t);
        if (r < 0.8) put(pick(child, true), pick(tour().t, true));
        else if (r < 0.95) put(pick(child, false), grow(2, false));
        else { const cs = allNodes(child).filter(x => x.c !== undefined); if (cs.length) { const c = cs[Math.floor(R() * cs.length)]; c.c = +(c.c * (1 + 0.3 * (R() - 0.5))).toPrecision(4); } }
        if (depthOf(child) > maxD) child = clone(tour().t);
        next.push({ t: child, ...ev(child) });
      }
      pop = next;
    }
    return archive;
  }
  function fitGP(ctx, idx) {
    const o = ctx.opt, vars = ctx.attrs, archive = new Map();
    for (let run = 0; run < o.gpRuns; run++) for (const [sz, e] of gpSearch(ctx, idx, o.seed + 7919 * (run + 1))) { const c = archive.get(sz); if (!c || e.rmse < c.rmse) archive.set(sz, e); }
    let front = [...archive.values()].sort((a, b) => a.sz - b.sz), best = Infinity;
    front = front.filter(e => { if (e.rmse < best - 1e-12) { best = e.rmse; return true; } return false; });
    if (!front.length) return null;
    const minR = Math.min(...front.map(e => e.rmse));
    const opts = front.map(e => {
      const t = simp(e.t), used = [...new Set(allNodes(t).filter(x => x.v !== undefined).map(x => x.v))].sort((p, q) => p - q);
      const predict = r => { const Xv = vars.map(a => new Float64Array([r.v[a]])); const v = e.a + e.b * gpEval(t, Xv, 1)[0]; return ok(v) ? v : NaN; };
      return { t, a: e.a, b: e.b, sz: e.sz, rmse: e.rmse, used: used.map(v => vars[v]), usedIdx: used, predict };
    });
    // the shortest equation whose training error is within 5% of the lowest
    const sel = opts.findIndex(q => q.rmse <= minR * 1.05);
    const pickOpt = k => { const q = opts[k]; return { type: 'gp', vars: q.used, predict: q.predict, opts, sel: k, eq: q }; };
    const m = pickOpt(sel < 0 ? opts.length - 1 : sel); m.pick = pickOpt; return m;
  }
  RG.gpText = (q, attrs, target, fmtc, py) => {
    const sym = attrs.map((_, k) => 'x' + (q.usedIdx.indexOf(k) + 1));
    const f = show(q.t, sym, !!py, fmtc)[0];
    const legend = q.usedIdx.map((v, k) => 'x' + (k + 1) + ' = ' + attrs[v]).join('; ');
    if (py) return '# ' + legend + '\ny = ' + q.a.toPrecision(6) + ' + ' + q.b.toPrecision(6) + ' * (' + f + ')';
    return { eq: `${target} = ${fmtc(q.a)} ${q.b < 0 ? '−' : '+'} ${fmtc(Math.abs(q.b))} · [${f}]`, legend };
  };

  RG.METHODS = [
    { id: 'mean', name: 'Regional mean (baseline)', family: 'Baseline', about: 'Gives every catchment the average of the gauged ones. Any useful method must beat it: its cross-validated NSE is about zero.', cite: '' },
    { id: 'slr', name: 'Simple linear equation', family: 'Regression', about: 'y = a + b·x with the single best control.', cite: '' },
    { id: 'mlr', name: 'Multiple linear equation', family: 'Regression', about: 'y = a + b₁x₁ + b₂x₂ + … The controls are picked by testing every combination, scored by AICc.', cite: 'Hurvich and Tsai (1989)' },
    { id: 'pow', name: 'Power equation', family: 'Regression', needs: 'pos', about: 'y = C·x₁^b₁·x₂^b₂ … fitted as a straight line in logs. The most common form of regional equation for flow statistics.', cite: 'Thomas and Benson (1970); Duan (1983)' },
    { id: 'exp', name: 'Exponential equation', family: 'Regression', needs: 'pos', about: 'y = C·exp(b₁x₁ + b₂x₂ …) fitted with ln y. Suits controls that are fractions or can be zero (forest fraction, clay fraction).', cite: 'Duan (1983)' },
    { id: 'sim', name: 'Physical similarity (nearest look-alikes)', family: 'Donor', about: 'Finds the k gauged catchments whose attributes are most like the ungauged one (in standardised units) and averages their values, weighting closer matches more.', cite: 'Burn (1990); Oudin et al. (2008)' },
    { id: 'space', name: 'Spatial proximity (nearest neighbours)', family: 'Donor', needs: 'loc', about: 'Averages the k nearest gauged catchments by distance, with inverse distance weights. Needs latitude and longitude.', cite: 'Merz and Blöschl (2004); Oudin et al. (2008)' },
    { id: 'rf', name: 'Random forest', family: 'Machine learning', about: 'Averages hundreds of decision trees, each grown on a resampled set of catchments. Catches curved and threshold relations without a formula, and ranks controls by importance. Cannot predict beyond the range it has seen.', cite: 'Breiman (2001)' },
    { id: 'gp', name: 'Genetic programming', family: 'Machine learning', about: 'Searches for an equation by evolving formulas, then keeps the shortest one that is nearly as good as the best. Slow under cross-validation: try it last.', cite: 'Koza (1992); Keijzer (2003)' }
  ];
  RG.methodName = id => (RG.METHODS.find(m => m.id === id) || { name: id }).name;
  RG.applicable = (m, info) => {
    if (m.needs === 'pos' && !info.posY) return { ok: false, why: 'the value to predict has zero or negative values' };
    if (m.needs === 'loc' && !info.hasLoc) return { ok: false, why: 'your table has no latitude and longitude columns' };
    return { ok: true };
  };
  RG.fit = (ctx, id, idx) => {
    switch (id) {
      case 'mean': return fitMean(ctx, idx);
      case 'slr': case 'mlr': case 'pow': case 'exp': return selectReg(ctx, id, idx);
      case 'rf': return fitRF(ctx, idx);
      case 'sim': return fitSim(ctx, idx);
      case 'space': return fitSpace(ctx, idx);
      case 'gp': return fitGP(ctx, idx);
    }
  };

  /* ================= cross-validation ================= */
  /* Every fold repeats the whole procedure, including choosing the controls,
     so the scores are honest about how the method will do at an ungauged catchment (Varma and Simon, 2006). */
  RG.folds = (n, k, seed) => {
    const order = RG.shuffle([...Array(n).keys()], RG.rng(seed)), K = Math.min(k, n), f = Array.from({ length: K }, () => []);
    order.forEach((p, q) => f[q % K].push(p)); return f;
  };
  RG.crossValidate = (ctx, id, rows, folds) => {
    const pred = new Map(), chosen = [];
    for (const fold of folds) {
      const test = new Set(fold.map(p => rows[p])), train = rows.filter(i => !test.has(i));
      let m = null; try { m = RG.fit(ctx, id, train); } catch (e) { m = null; }
      if (m) chosen.push(m.vars.slice());
      for (const i of test) pred.set(i, m ? m.predict(RG.row(ctx.D, i)) : NaN);
    }
    return { pred, chosen };
  };

  /* ================= checks ================= */
  /* Moran's I of residuals with inverse distance weights and a permutation p value (Moran, 1950) */
  RG.moran = (lat, lon, e, seed = 1, perms = 999) => {
    const ix = e.map((_, i) => i).filter(i => ok(e[i]) && ok(lat[i]) && ok(lon[i])), n = ix.length; if (n < 8) return null;
    const W = ix.map(i => ix.map(j => i === j ? 0 : 1 / Math.max(1, RG.haversine(lat[i], lon[i], lat[j], lon[j]))));
    let S0 = 0; W.forEach(r => r.forEach(v => { S0 += v; }));
    const I = z => { const m = RG.mean(z); let num = 0, den = 0; for (let a = 0; a < n; a++) { den += (z[a] - m) ** 2; for (let b = 0; b < n; b++) num += W[a][b] * (z[a] - m) * (z[b] - m); } return n / S0 * num / den; };
    const z = ix.map(i => e[i]), I0 = I(z), R = RG.rng(seed); let ge = 0;
    for (let p = 0; p < perms; p++) if (I(RG.shuffle(z, R)) >= I0) ge++;
    return { I: I0, expected: -1 / (n - 1), p: (ge + 1) / (perms + 1), n };
  };
  /* Mahalanobis distance of a catchment from the training cloud, to flag extrapolation */
  RG.mahalanobis = (D, vars, idx) => {
    const X = vars.map(a => idx.map(i => D.cols.get(a)[i])), m = X.map(c => RG.mean(c)), p = vars.length, n = idx.length;
    const C = Array.from({ length: p }, (_, a) => Array.from({ length: p }, (_, b) => { let s = 0; for (let i = 0; i < n; i++) s += (X[a][i] - m[a]) * (X[b][i] - m[b]); return s / (n - 1); }));
    const Ci = inv(C); if (!Ci) return null;
    const dist = v => { const d = vars.map((a, j) => v[a] - m[j]); if (d.some(x => !ok(x))) return NaN; return Math.sqrt(quad(Ci, d)); };
    const train = idx.map(i => { const v = {}; vars.forEach(a => { v[a] = D.cols.get(a)[i]; }); return dist(v); });
    return { dist, max: Math.max(...train.filter(ok)) };
  };

  /* ================= example data (made up) ================= */
  /* 60 catchments along the Western Ghats with known relations, so you can check the calculator recovers them:
     BFI = 0.08 + 0.30 F + 0.08 S − 0.12 H + 0.002 slope + noise (F forest, S soil depth, H hard rock)
     Q95 = 0.02 P^1.3 S^0.9 exp(−0.5 H) × noise ;  recession b = 1.05 + 0.35 aridity + 0.10 ln S + noise */
  RG.example = () => {
    const R = RG.rng(11), N = () => { let u = 0; while (!u) u = R(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * R()); };
    const head = ['Gauge ID', 'Latitude', 'Longitude', 'Area (km2)', 'Mean elevation (m)', 'Mean slope (%)', 'Mean rainfall (mm per day)', 'Aridity index', 'Forest fraction', 'Hard rock fraction', 'Soil depth (m)', 'Clay fraction', 'BFI', 'Q95 (mm per day)', 'Recession b'];
    const rows = [];
    for (let i = 0; i < 60; i++) {
      const lat = 8.4 + R() * 9, lon = 73.6 + (lat - 8) * 0.12 + R() * 1.6, area = Math.exp(3.5 + R() * 4.5), elev = 80 + R() * 1100, slope = 2 + elev / 60 + R() * 6, p = 3 + 9 * Math.exp(-((lon - 74.4 - (lat - 8) * 0.12) ** 2) / 0.6) + R() * 2, ar = Math.max(0.25, 3.2 / p + 0.1 * N()), ff = Math.min(0.95, Math.max(0.05, 0.12 + p / 16 + 0.08 * N())), hr = Math.min(1, Math.max(0.2, 0.75 + 0.15 * N())), sdp = Math.max(0.4, 0.6 + ff * 1.6 + 0.3 * N()), cl = Math.min(0.5, Math.max(0.08, 0.28 - 0.08 * ff + 0.04 * N()));
      const bfi = Math.min(0.8, Math.max(0.1, 0.08 + 0.3 * ff + 0.08 * sdp - 0.12 * hr + 0.002 * slope + 0.025 * N()));
      const q95 = Math.max(0.001, 0.02 * Math.pow(p, 1.3) * Math.pow(sdp, 0.9) * Math.exp(-0.5 * hr) * Math.exp(0.2 * N()));
      const rb = 1.05 + 0.35 * ar + 0.1 * Math.log(sdp) + 0.06 * N();
      rows.push([String(14001 + i), +lat.toFixed(4), +lon.toFixed(4), +area.toFixed(1), +elev.toFixed(0), +slope.toFixed(2), +p.toFixed(2), +ar.toFixed(3), +ff.toFixed(3), +hr.toFixed(3), +sdp.toFixed(2), +cl.toFixed(3), +bfi.toFixed(3), +q95.toFixed(4), +rb.toFixed(3)]);
    }
    return { head, rows };
  };

  root.RG = RG;
  if (typeof module !== 'undefined') module.exports = RG;
})(typeof window !== 'undefined' ? window : globalThis);
