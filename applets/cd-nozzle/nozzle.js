/* Quasi-1D converging-diverging nozzle: calorically perfect gas, isentropic flow plus a normal shock,
   with oblique-shock / Prandtl-Meyer descriptions of the jet outside the exit. Plain script, no modules. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api; else root.Nozzle = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const R = 287;            // J/(kg K), air
  const ATHROAT = 0.001;    // m², fixed throat area
  const AIN = 3.5;          // inlet-to-throat area ratio
  const XT = 0.35;          // throat position along the nozzle, x/L

  const arM = (M, k) => Math.pow(2 / (k + 1) * (1 + (k - 1) / 2 * M * M), (k + 1) / (2 * (k - 1))) / M;
  const prM = (M, k) => Math.pow(1 + (k - 1) / 2 * M * M, -k / (k - 1));
  const trM = (M, k) => 1 / (1 + (k - 1) / 2 * M * M);
  function machFromArea(A, k, sup) {
    if (A <= 1) return 1;
    let lo = sup ? 1 : 1e-6, hi = sup ? 80 : 1;
    for (let i = 0; i < 90; i++) { const m = (lo + hi) / 2, a = arM(m, k); if (sup ? a < A : a > A) lo = m; else hi = m; }
    return (lo + hi) / 2;
  }
  const M2n = (M1, k) => Math.sqrt((1 + (k - 1) / 2 * M1 * M1) / (k * M1 * M1 - (k - 1) / 2));
  const pShock = (M1, k) => 1 + 2 * k / (k + 1) * (M1 * M1 - 1);
  const sigma = (M1, k) => Math.pow((k + 1) * M1 * M1 / ((k - 1) * M1 * M1 + 2), k / (k - 1)) * Math.pow((k + 1) / (2 * k * M1 * M1 - (k - 1)), 1 / (k - 1));
  const nu = (M, k) => { const g = Math.sqrt((k + 1) / (k - 1)); return g * Math.atan(Math.sqrt((M * M - 1) / g / g)) - Math.atan(Math.sqrt(M * M - 1)); };
  const thetaOf = (b, M, k) => Math.atan(2 / Math.tan(b) * (M * M * Math.sin(b) ** 2 - 1) / (M * M * (k + Math.cos(2 * b)) + 2));
  function thetaMax(M, k) {
    let best = 0, bb = Math.asin(1 / M);
    for (let b = Math.asin(1 / M) + 1e-4; b < Math.PI / 2; b += 5e-4) { const t = thetaOf(b, M, k); if (t > best) { best = t; bb = b; } }
    return { theta: best, beta: bb };
  }

  /* Planar contour: area ratio A(x)/A* with zero slope at inlet, throat and exit. */
  const area = (x, AR) => x < XT ? 1 + (AIN - 1) * (1 + Math.cos(Math.PI * x / XT)) / 2
                                 : 1 + (AR - 1) * (1 - Math.cos(Math.PI * (x - XT) / (1 - XT))) / 2;
  const xOfArea = (A, AR) => XT + (1 - XT) / Math.PI * Math.acos(Math.max(-1, Math.min(1, 1 - 2 * (A - 1) / (AR - 1))));

  function thresholds(k, AR) {
    const Msub = machFromArea(AR, k, false), Msup = machFromArea(AR, k, true);
    const rSub = prM(Msub, k), rSup = prM(Msup, k);
    return { Msub, Msup, rSub, rSup, rSh: rSup * pShock(Msup, k) };
  }

  function solve(cfg) {
    const { p0, T0, pb, k, AR } = cfg, r = pb / p0, th = thresholds(k, AR), { rSub, rSup, rSh, Msup } = th;
    const mdotMax = ATHROAT * p0 * 1000 * Math.sqrt(k / (R * T0)) * Math.pow(2 / (k + 1), (k + 1) / (2 * (k - 1)));
    const tol = 0.0025;
    let regime;
    if (r >= 1 - 1e-9) regime = 'noflow';
    else if (r > rSub * (1 + tol)) regime = 'subsonic';
    else if (r > rSub * (1 - tol)) regime = 'critical';
    else if (r > rSh * (1 + tol)) regime = 'shock-inside';
    else if (r > rSh * (1 - tol)) regime = 'shock-exit';
    else if (r > rSup * (1 + tol)) regime = 'over';
    else if (r > rSup * (1 - tol)) regime = 'design';
    else regime = 'under';

    const choked = !['noflow', 'subsonic', 'critical'].includes(regime);
    let Aeff = 1, shock = null, mdot = mdotMax;
    if (regime === 'noflow') { mdot = 0; Aeff = 0; }
    else if (!choked) { const Me = Math.sqrt(2 / (k - 1) * (Math.pow(1 / r, (k - 1) / k) - 1)); Aeff = Math.min(1, AR / arM(Me, k)); mdot = mdotMax * Aeff; }
    else if (regime === 'shock-inside' || regime === 'shock-exit') {
      const pack = As => { const M1 = machFromArea(As, k, true), M2 = M2n(M1, k), A2 = As / arM(M2, k), Me2 = machFromArea(AR / A2, k, false);
        return { As, M1, M2, A2, sig: sigma(M1, k), post: sigma(M1, k) * prM(Me2, k), Me2 }; };
      if (regime === 'shock-exit') shock = pack(AR);
      else { let lo = 1 + 1e-9, hi = AR; for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (pack(m).post > r) lo = m; else hi = m; } shock = pack((lo + hi) / 2); }
      shock.x = regime === 'shock-exit' ? 1 : xOfArea(shock.As, AR);
    }

    // profile with explicit jump at the shock
    const pts = [], NS = 240;
    const at = (x, after) => {
      const A = area(x, AR); let M, p0e = p0;
      if (regime === 'noflow') M = 0;
      else if (!choked) M = machFromArea(A / Aeff, k, false);
      else if (shock && after) { M = machFromArea(A / shock.A2, k, false); p0e = p0 * shock.sig; }
      else M = x < XT ? machFromArea(A, k, false) : machFromArea(A, k, true);
      const T = T0 * trM(M, k);
      return { x, A, M, p: p0e * prM(M, k), T, V: M * Math.sqrt(k * R * T) };
    };
    for (let i = 0; i <= NS; i++) {
      const x = i / NS;
      if (shock && shock.x < 1) { if (x < shock.x) pts.push(at(x, false)); else { if (!pts.some(q => q.jump)) { const a = at(shock.x, false), b = at(shock.x, true); pts.push({ ...a, jump: true }, { ...b, jump: true }); } if (x > shock.x) pts.push(at(x, true)); } }
      else pts.push(at(x, false));
    }
    let exit;
    if (regime === 'noflow') exit = { M: 0, p: p0, T: T0, V: 0 };
    else if (shock && shock.x >= 1) { const T = T0 * trM(shock.Me2, k); exit = { M: shock.Me2, p: p0 * shock.post, T, V: shock.Me2 * Math.sqrt(k * R * T) }; }
    else { const e = pts[pts.length - 1]; exit = { M: e.M, p: e.p, T: e.T, V: e.V }; }
    const Ae = AR * ATHROAT, thrust = mdot * exit.V + (exit.p - pb) * 1000 * Ae;
    const jet = jetOf(regime, { k, p0, pb, Msup, rSup, th });
    return { cfg, regime, r, th, mdot, mdotMax, choked, shock, pts, exit, thrust, jet, at,
      pk: { sub: rSub * p0, sh: rSh * p0, sup: rSup * p0 } };
  }

  function jetOf(regime, c) {
    const { k, p0, pb, Msup, rSup } = c;
    if (regime === 'over') {
      const pe = rSup * p0, pi = pb / pe;
      const s2 = ((pi - 1) * (k + 1) / (2 * k) + 1) / (Msup * Msup);
      const beta = Math.asin(Math.min(1, Math.sqrt(s2))), theta = thetaOf(beta, Msup, k);
      const M1n = Msup * Math.sin(beta), M2 = M2n(M1n, k) / Math.sin(Math.max(beta - theta, 1e-3));
      let regular = M2 > 1.0001, beta2 = null;
      if (regular) {
        const tm = thetaMax(M2, k);
        if (theta >= tm.theta) regular = false;
        else { let lo = Math.asin(1 / M2) + 1e-6, hi = tm.beta; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (thetaOf(m, M2, k) < theta) lo = m; else hi = m; } beta2 = (lo + hi) / 2; }
      }
      return { type: 'over', Me: Msup, pe, pi, beta, theta, M2, regular, beta2 };
    }
    if (regime === 'under') {
      const pe = rSup * p0, Mb = Math.sqrt(2 / (k - 1) * (Math.pow(p0 / pb, (k - 1) / k) - 1));
      const theta = nu(Mb, k) - nu(Msup, k);
      return { type: 'under', Me: Msup, pe, pi: pb / pe, Mb, theta, muE: Math.asin(1 / Msup), muB: Math.asin(1 / Mb) };
    }
    if (regime === 'design') return { type: 'parallel', Me: Msup };
    if (regime === 'shock-exit') return { type: 'normal-exit' };
    return { type: regime === 'noflow' ? 'none' : 'subsonic' };
  }

  return { R, ATHROAT, AIN, XT, arM, prM, trM, machFromArea, area, xOfArea, thresholds, solve, nu };
});
