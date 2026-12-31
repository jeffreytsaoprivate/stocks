// ===========================================================================
// stats.js — small statistics library used by seasonality.html
// (inlined into the HTML at build time; also loadable in Node for testing)
// ===========================================================================

// ---------- seeded RNG (mulberry32) so results are reproducible ----------
function mulberry32(a){
  return function(){
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function hashStr(s){
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// ---------- basic descriptives ----------
const sum = a => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]; return s; };
const mean = a => a.length ? sum(a) / a.length : NaN;
function variance(a){
  const n = a.length; if (n < 2) return NaN;
  const m = mean(a); let s = 0;
  for (let i = 0; i < n; i++) s += (a[i] - m) * (a[i] - m);
  return s / (n - 1);
}
const sd = a => Math.sqrt(variance(a));
function quantile(sortedAsc, q){
  const n = sortedAsc.length; if (!n) return NaN;
  const pos = (n - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
  return sortedAsc[lo] + (sortedAsc[hi] - sortedAsc[lo]) * (pos - lo);
}
const median = a => quantile([...a].sort((x, y) => x - y), 0.5);

// ---------- special functions ----------
function lgamma(x){
  const g = 7, c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgamma(1 - x);
  x -= 1; let a = c[0]; const t = x + g + 0.5;
  for (let i = 1; i < g + 2; i++) a += c[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}
function betacf(a, b, x){
  const MAXIT = 300, EPS = 3e-16, FPMIN = 1e-300;
  let qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN; d = 1 / d; let h = d;
  for (let m = 1; m <= MAXIT; m++) {
    const m2 = 2 * m;
    let aa = m * (b - m) * x / ((qam + m2) * (a + m2));
    d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d; h *= d * c;
    aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
    d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d; const del = d * c; h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}
// Regularized incomplete beta I_x(a,b)
function ibeta(x, a, b){
  if (x <= 0) return 0; if (x >= 1) return 1;
  const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  if (x < (a + 1) / (a + b + 2)) return bt * betacf(a, b, x) / a;
  return 1 - bt * betacf(b, a, 1 - x) / b;
}
// Regularized lower incomplete gamma P(a,x)
function gammaP(a, x){
  if (x <= 0) return 0;
  if (x < a + 1) {
    let ap = a, s = 1 / a, del = s;
    for (let n = 0; n < 500; n++) { ap += 1; del *= x / ap; s += del; if (Math.abs(del) < Math.abs(s) * 1e-15) break; }
    return s * Math.exp(-x + a * Math.log(x) - lgamma(a));
  }
  let b = x + 1 - a, c = 1 / 1e-300, d = 1 / b, h = d;
  for (let i = 1; i < 500; i++) {
    const an = -i * (i - a); b += 2;
    d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300;
    c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300;
    d = 1 / d; const del = d * c; h *= del;
    if (Math.abs(del - 1) < 1e-15) break;
  }
  return 1 - Math.exp(-x + a * Math.log(x) - lgamma(a)) * h;
}

// ---------- distributions ----------
function normCdf(z){
  // W. J. Cody-style via erfc with high accuracy (Numerical Recipes erfc Chebyshev)
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.5 * x);
  const r = t * Math.exp(-x * x - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 +
    t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
  return z >= 0 ? 1 - r / 2 : r / 2;
}
function normInv(p){
  // Acklam's algorithm
  const a = [-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02, 1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00];
  const b = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02, 6.680131188771972e+01, -1.328068155288572e+01];
  const c = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00, -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00];
  const d = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00, 3.754408661907416e+00];
  const pl = 0.02425;
  if (p < pl) { const q = Math.sqrt(-2 * Math.log(p)); return (((((c[0]*q+c[1])*q+c[2])*q+c[3])*q+c[4])*q+c[5]) / ((((d[0]*q+d[1])*q+d[2])*q+d[3])*q+1); }
  if (p > 1 - pl) { const q = Math.sqrt(-2 * Math.log(1 - p)); return -(((((c[0]*q+c[1])*q+c[2])*q+c[3])*q+c[4])*q+c[5]) / ((((d[0]*q+d[1])*q+d[2])*q+d[3])*q+1); }
  const q = p - 0.5, r = q * q;
  return (((((a[0]*r+a[1])*r+a[2])*r+a[3])*r+a[4])*r+a[5])*q / (((((b[0]*r+b[1])*r+b[2])*r+b[3])*r+b[4])*r+1);
}
function tCdf(t, df){
  if (!isFinite(t)) return t > 0 ? 1 : 0;
  const x = df / (df + t * t);
  const tail = 0.5 * ibeta(x, df / 2, 0.5);
  return t > 0 ? 1 - tail : tail;
}
function tInv(p, df){ // bisection — only used for CIs
  let lo = -1e3, hi = 1e3;
  for (let i = 0; i < 200; i++) { const mid = (lo + hi) / 2; if (tCdf(mid, df) < p) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}
const chi2Sf = (x, k) => Math.max(0, 1 - gammaP(k / 2, x / 2));

// alt: 'greater' (H1: stat > 0), 'less', or 'two'
function pFromT(t, df, alt){
  const cdf = tCdf(t, df);
  if (alt === 'greater') return 1 - cdf;
  if (alt === 'less') return cdf;
  return Math.min(1, 2 * Math.min(cdf, 1 - cdf));
}

// ---------- parametric tests ----------
function oneSampleT(x, alt, mu0 = 0){
  const n = x.length, m = mean(x), s = sd(x);
  const t = (m - mu0) / (s / Math.sqrt(n));
  return { n, mean: m, sd: s, t, df: n - 1, p: pFromT(t, n - 1, alt) };
}
function welchT(a, b, alt){
  const na = a.length, nb = b.length, ma = mean(a), mb = mean(b), va = variance(a), vb = variance(b);
  const se2 = va / na + vb / nb;
  const t = (ma - mb) / Math.sqrt(se2);
  const df = se2 * se2 / ((va / na) ** 2 / (na - 1) + (vb / nb) ** 2 / (nb - 1));
  return { diff: ma - mb, t, df, p: pFromT(t, df, alt) };
}
function meanCI(x, level = 0.95){
  const n = x.length, m = mean(x), s = sd(x);
  if (n < 2) return [NaN, NaN];
  const tq = tInv(1 - (1 - level) / 2, n - 1), h = tq * s / Math.sqrt(n);
  return [m - h, m + h];
}

// ---------- ranks ----------
function ranks(x){ // average ranks for ties, 1-based
  const idx = x.map((v, i) => i).sort((i, j) => x[i] - x[j]);
  const r = new Array(x.length);
  for (let i = 0; i < idx.length;) {
    let j = i; while (j + 1 < idx.length && x[idx[j + 1]] === x[idx[i]]) j++;
    const avg = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) r[idx[k]] = avg;
    i = j + 1;
  }
  return r;
}

// Wilcoxon signed-rank, exact distribution (handles ties via doubled ranks)
function wilcoxonSignedRank(d, alt){
  const nz = d.filter(v => v !== 0);
  const n = nz.length;
  if (n === 0) return { n: 0, W: 0, p: 1 };
  const r = ranks(nz.map(Math.abs));
  const r2 = r.map(v => Math.round(v * 2));
  const total2 = r2.reduce((a, b) => a + b, 0);
  let W2 = 0; nz.forEach((v, i) => { if (v > 0) W2 += r2[i]; });
  const counts = new Float64Array(total2 + 1); counts[0] = 1;
  for (const rr of r2) for (let s = total2; s >= rr; s--) counts[s] += counts[s - rr];
  const tot = Math.pow(2, n);
  let ge = 0, le = 0;
  for (let s = 0; s <= total2; s++) { if (s >= W2) ge += counts[s]; if (s <= W2) le += counts[s]; }
  ge /= tot; le /= tot;
  const p = alt === 'greater' ? ge : alt === 'less' ? le : Math.min(1, 2 * Math.min(ge, le));
  return { n, W: W2 / 2, p };
}

// Kruskal–Wallis H with tie correction (chi-square approximation)
function kruskalH(values, groups){
  const N = values.length, r = ranks(values);
  const byG = new Map();
  groups.forEach((g, i) => { if (!byG.has(g)) byG.set(g, { n: 0, R: 0 }); const o = byG.get(g); o.n++; o.R += r[i]; });
  let H = 0; byG.forEach(o => { H += o.R * o.R / o.n; });
  H = 12 / (N * (N + 1)) * H - 3 * (N + 1);
  const sorted = [...values].sort((a, b) => a - b);
  let tie = 0;
  for (let i = 0; i < N;) { let j = i; while (j + 1 < N && sorted[j + 1] === sorted[i]) j++; const t = j - i + 1; tie += t * t * t - t; i = j + 1; }
  const C = 1 - tie / (N * N * N - N);
  if (C > 0) H /= C;
  const k = byG.size;
  return { H, df: k - 1, p: chi2Sf(H, k - 1) };
}
// Same statistic, permutation p-value (for small samples)
function kruskalPerm(values, groups, B, rng){
  const obs = kruskalH(values, groups);
  const g = [...groups]; let ge = 0;
  for (let b = 0; b < B; b++) {
    shuffleInPlace(g, rng);
    if (kruskalH(values, g).H >= obs.H - 1e-12) ge++;
  }
  return { ...obs, pPerm: (ge + 1) / (B + 1) };
}

// ---------- exact / permutation tests ----------
function shuffleInPlace(a, rng){
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; }
  return a;
}
// p-value from a null distribution. exact=true: null is the full enumeration
// (includes the observed arrangement). center: value the null is centred on
// (for two-sided tests).
function pEmpirical(nullArr, obs, alt, exact, center = 0){
  const eps = 1e-12 * Math.max(1, Math.abs(obs));
  let c = 0;
  for (let i = 0; i < nullArr.length; i++) {
    const v = nullArr[i];
    if (alt === 'greater' ? v >= obs - eps : alt === 'less' ? v <= obs + eps : Math.abs(v - center) >= Math.abs(obs - center) - eps) c++;
  }
  return exact ? c / nullArr.length : (c + 1) / (nullArr.length + 1);
}

// Paired differences: random sign flips (exact enumeration when n <= 20)
function signFlipTest(d, alt, B, rng){
  const n = d.length, obs = mean(d);
  let nullArr, exact;
  if (n <= 20) {
    // Gray-code walk: each step flips one sign, so all 2^n sums cost O(2^n) instead of O(n·2^n).
    const total = 1 << n; nullArr = new Float64Array(total); exact = true;
    let s = 0; for (let i = 0; i < n; i++) s += d[i];
    nullArr[0] = s / n;
    for (let m = 1, g = 0; m < total; m++) {
      const i = 31 - Math.clz32(m & -m), bit = 1 << i;
      g ^= bit; s += (g & bit) ? -2 * d[i] : 2 * d[i];
      nullArr[m] = s / n;
    }
  } else {
    nullArr = new Float64Array(B); exact = false;
    for (let b = 0; b < B; b++) { let s = 0; for (let i = 0; i < n; i++) s += rng() < 0.5 ? -d[i] : d[i]; nullArr[b] = s / n; }
  }
  return { obs, n, exact, nullArr, p: pEmpirical(nullArr, obs, alt, exact, 0) };
}

function nChooseK(n, k){ let r = 1; for (let i = 1; i <= k; i++) r = r * (n - k + i) / i; return Math.round(r); }

// Difference in means, group vs rest. Exact enumeration of all C(n,k) group
// assignments when feasible, otherwise random relabelling.
function groupVsRestTest(values, inGroup, alt, B, rng){
  const n = values.length, k = inGroup.filter(Boolean).length;
  const S = sum(values);
  const sIn = values.reduce((a, v, i) => a + (inGroup[i] ? v : 0), 0);
  const diffOf = s => s / k - (S - s) / (n - k);
  const obs = diffOf(sIn);
  const total = nChooseK(n, k);
  let nullArr, exact;
  if (total <= 200000) {
    exact = true; nullArr = new Float64Array(total); let w = 0;
    const idx = Array.from({ length: k }, (_, i) => i);
    while (true) {
      let s = 0; for (let i = 0; i < k; i++) s += values[idx[i]];
      nullArr[w++] = diffOf(s);
      let i = k - 1; while (i >= 0 && idx[i] === n - k + i) i--;
      if (i < 0) break;
      idx[i]++; for (let j = i + 1; j < k; j++) idx[j] = idx[j - 1] + 1;
    }
  } else {
    exact = false; nullArr = new Float64Array(B); const v = [...values];
    for (let b = 0; b < B; b++) { shuffleInPlace(v, rng); let s = 0; for (let i = 0; i < k; i++) s += v[i]; nullArr[b] = diffOf(s); }
  }
  return { obs, n, k, exact, nullArr, p: pEmpirical(nullArr, obs, alt, exact, 0) };
}

// Two-sample difference of means by random permutation of pooled values
function permDiffTest(a, b, alt, B, rng){
  const pooled = [...a, ...b], na = a.length, n = pooled.length, S = sum(pooled);
  const obs = mean(a) - mean(b);
  const nullArr = new Float64Array(B);
  for (let r = 0; r < B; r++) {
    // partial Fisher–Yates: only the first na positions are needed
    for (let i = 0; i < na; i++) { const j = i + Math.floor(rng() * (n - i)); const t = pooled[i]; pooled[i] = pooled[j]; pooled[j] = t; }
    let s = 0; for (let i = 0; i < na; i++) s += pooled[i];
    nullArr[r] = s / na - (S - s) / (n - na);
  }
  return { obs, nullArr, p: pEmpirical(nullArr, obs, alt, false, 0) };
}

// Percentile bootstrap CI of the mean
function bootstrapMeanCI(x, B, rng, level = 0.95){
  const n = x.length, out = new Float64Array(B);
  for (let b = 0; b < B; b++) { let s = 0; for (let i = 0; i < n; i++) s += x[Math.floor(rng() * n)]; out[b] = s / n; }
  const sorted = Array.from(out).sort((a, c) => a - c);
  return [quantile(sorted, (1 - level) / 2), quantile(sorted, 1 - (1 - level) / 2)];
}

// ---------- discrete tests ----------
function lfact(n){ return lgamma(n + 1); }
function binomSfGE(x, n, p){ // P(X >= x)
  if (x <= 0) return 1; let s = 0;
  for (let k = x; k <= n; k++) s += Math.exp(lfact(n) - lfact(k) - lfact(n - k) + k * Math.log(p) + (n - k) * Math.log(1 - p));
  return Math.min(1, s);
}
function binomCdfLE(x, n, p){ return x < 0 ? 0 : Math.min(1, 1 - binomSfGE(x + 1, n, p)); }
function binomTest(x, n, p0, alt){
  if (alt === 'greater') return binomSfGE(x, n, p0);
  if (alt === 'less') return binomCdfLE(x, n, p0);
  // two-sided: sum of probabilities <= P(X = x)
  const pmf = k => Math.exp(lfact(n) - lfact(k) - lfact(n - k) + k * Math.log(p0) + (n - k) * Math.log(1 - p0));
  const px = pmf(x); let s = 0;
  for (let k = 0; k <= n; k++) { const v = pmf(k); if (v <= px * (1 + 1e-7)) s += v; }
  return Math.min(1, s);
}
// Fisher exact on [[a,b],[c,d]]; 'greater' = positive association (a large)
function fisherExact(a, b, c, d, alt){
  const r1 = a + b, r2 = c + d, c1 = a + c, n = r1 + r2;
  const lo = Math.max(0, c1 - r2), hi = Math.min(r1, c1);
  const lp = x => lfact(r1) + lfact(r2) + lfact(c1) + lfact(n - c1) - lfact(n) - lfact(x) - lfact(r1 - x) - lfact(c1 - x) - lfact(r2 - c1 + x);
  let ge = 0, le = 0, two = 0; const pa = Math.exp(lp(a));
  for (let x = lo; x <= hi; x++) { const v = Math.exp(lp(x)); if (x >= a) ge += v; if (x <= a) le += v; if (v <= pa * (1 + 1e-7)) two += v; }
  return Math.min(1, alt === 'greater' ? ge : alt === 'less' ? le : two);
}

// ---------- multiple testing ----------
function benjaminiHochberg(ps){
  const m = ps.length, order = ps.map((p, i) => i).filter(i => isFinite(ps[i])).sort((i, j) => ps[i] - ps[j]);
  const q = new Array(m).fill(NaN); let prev = 1; const mm = order.length;
  for (let r = mm - 1; r >= 0; r--) { const i = order[r]; prev = Math.min(prev, ps[i] * mm / (r + 1)); q[i] = prev; }
  return q;
}

if (typeof module !== 'undefined') module.exports = {
  mulberry32, hashStr, mean, variance, sd, quantile, median, lgamma, ibeta, gammaP, normCdf, normInv, tCdf, tInv,
  chi2Sf, pFromT, oneSampleT, welchT, meanCI, ranks, wilcoxonSignedRank, kruskalH, kruskalPerm, shuffleInPlace,
  pEmpirical, signFlipTest, nChooseK, groupVsRestTest, permDiffTest, bootstrapMeanCI, binomTest, fisherExact, benjaminiHochberg,
};
