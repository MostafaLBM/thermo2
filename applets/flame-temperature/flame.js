/* Adiabatic flame temperature: complete combustion (with water-gas-shift CO/H2 when rich) or
   chemical equilibrium of 10 species, at constant pressure or constant volume.
   Plain script, no modules. Needs thermo.js (NASA 7-coefficient polynomials). */
(function (root, factory) {
  const api = factory(typeof module === 'object' && module.exports ? require('./thermo.js') : root.FlameThermo);
  if (typeof module === 'object' && module.exports) module.exports = api; else root.Flame = api;
})(typeof self !== 'undefined' ? self : this, function (TH) {
  'use strict';
  const R = 8.314462618, PREF = 101325, TMAX = 6000;
  const AW = [12.011, 1.008, 15.999, 14.007];            // C H O N
  const SPECIES = [
    { id: 'CO2', comp: [1, 0, 2, 0] }, { id: 'CO', comp: [1, 0, 1, 0] }, { id: 'H2O', comp: [0, 2, 1, 0] },
    { id: 'H2', comp: [0, 2, 0, 0] }, { id: 'O2', comp: [0, 0, 2, 0] }, { id: 'N2', comp: [0, 0, 0, 2] },
    { id: 'OH', comp: [0, 1, 1, 0] }, { id: 'H', comp: [0, 1, 0, 0] }, { id: 'O', comp: [0, 0, 1, 0] }, { id: 'NO', comp: [0, 0, 1, 1] }
  ];
  const IDX = Object.fromEntries(SPECIES.map((s, i) => [s.id, i]));

  /* fuels: composition, thermo source, whether liquid at 25 °C / 1 atm and heat of vaporization at 298 K (kJ/mol) */
  const F = (id, name, C, H, O, N, group, th, liquid, hvap) => ({ id, name, C, H, O, N, group, th, liquid: !!liquid, hvap: hvap || 0 });
  const FUELS = [
    F('CH4', 'Methane', 1, 4, 0, 0, 'Alkanes, C1 to C12', 'f_CH4'),
    F('C2H6', 'Ethane', 2, 6, 0, 0, 'Alkanes, C1 to C12', 'f_C2H6'),
    F('C3H8', 'Propane', 3, 8, 0, 0, 'Alkanes, C1 to C12', 'f_C3H8'),
    F('C4H10', 'n-Butane', 4, 10, 0, 0, 'Alkanes, C1 to C12', 'f_nC4H10'),
    F('C5H12', 'n-Pentane', 5, 12, 0, 0, 'Alkanes, C1 to C12', 'f_nC5H12', true, 26.6),
    F('C6H14', 'n-Hexane', 6, 14, 0, 0, 'Alkanes, C1 to C12', ['f_nC5H12', 'f_nC7H16', 0.5], true, 31.55),
    F('C7H16', 'n-Heptane', 7, 16, 0, 0, 'Alkanes, C1 to C12', 'f_nC7H16', true, 36.57),
    F('C8H18', 'n-Octane', 8, 18, 0, 0, 'Alkanes, C1 to C12', 'f_nC8H18', true, 41.51),
    F('C9H20', 'n-Nonane', 9, 20, 0, 0, 'Alkanes, C1 to C12', ['f_nC8H18', 'f_nC12H26', 0.25], true, 46.5),
    F('C10H22', 'n-Decane', 10, 22, 0, 0, 'Alkanes, C1 to C12', ['f_nC8H18', 'f_nC12H26', 0.5], true, 51.4),
    F('C11H24', 'n-Undecane', 11, 24, 0, 0, 'Alkanes, C1 to C12', ['f_nC8H18', 'f_nC12H26', 0.75], true, 56.4),
    F('C12H26', 'n-Dodecane', 12, 26, 0, 0, 'Alkanes, C1 to C12', 'f_nC12H26', true, 61.5),
    F('CH3OH', 'Methanol', 1, 4, 1, 0, 'Alcohols and ethers', 'f_CH3OH', true, 37.7),
    F('C2H5OH', 'Ethanol', 2, 6, 1, 0, 'Alcohols and ethers', 'f_C2H5OH', true, 42.46),
    F('C3H7OH', '1-Propanol', 3, 8, 1, 0, 'Alcohols and ethers', 'f_nC3H7OH', true, 47.5),
    F('CH3OCH3', 'Dimethyl ether', 2, 6, 1, 0, 'Alcohols and ethers', 'f_CH3OCH3'),
    F('H2', 'Hydrogen', 0, 2, 0, 0, 'Gases and other fuels', 'f_H2'),
    F('CO', 'Carbon monoxide', 1, 0, 1, 0, 'Gases and other fuels', 'f_CO'),
    F('NH3', 'Ammonia', 0, 3, 0, 1, 'Gases and other fuels', 'f_NH3'),
    F('C2H2', 'Acetylene', 2, 2, 0, 0, 'Gases and other fuels', 'f_C2H2'),
    F('C2H4', 'Ethylene', 2, 4, 0, 0, 'Gases and other fuels', 'f_C2H4'),
    F('C3H6', 'Propylene', 3, 6, 0, 0, 'Gases and other fuels', 'f_C3H6'),
    F('iC8H18', 'Iso-octane', 8, 18, 0, 0, 'Gasoline components', 'f_iC8H18', true, 35.1),
    F('C6H6', 'Benzene', 6, 6, 0, 0, 'Gasoline components', 'f_C6H6', true, 34.08),
    F('C7H8', 'Toluene', 7, 8, 0, 0, 'Gasoline components', 'f_C7H8', true, 38.05)
  ];
  const fuelById = id => FUELS.find(f => f.id === id);
  const molarMass = f => f.C * AW[0] + f.H * AW[1] + f.O * AW[2] + f.N * AW[3];

  /* ---------- thermodynamics (J/mol, J/mol/K) ---------- */
  const poly = (d, T) => d.c[T < d.T[1] ? 0 : 1];
  const hOf = (d, T) => { const a = poly(d, T); return R * T * (a[0] + a[1] * T / 2 + a[2] * T * T / 3 + a[3] * T ** 3 / 4 + a[4] * T ** 4 / 5 + a[5] / T); };
  const sOf = (d, T) => { const a = poly(d, T); return R * (a[0] * Math.log(T) + a[1] * T + a[2] * T * T / 2 + a[3] * T ** 3 / 3 + a[4] * T ** 4 / 4 + a[6]); };
  const speciesH = (id, T) => hOf(TH[id], T);
  const speciesG = (id, T) => hOf(TH[id], T) - T * sOf(TH[id], T);
  function fuelH(f, T) {
    if (Array.isArray(f.th)) { const a = hOf(TH[f.th[0]], T), b = hOf(TH[f.th[1]], T); return a + f.th[2] * (b - a); }
    return hOf(TH[f.th], T);
  }

  /* saturation pressure of water, Pa (Hyland-Wexler), T in K */
  function pws(T) {
    const t = T - 273.15;
    return 1000 * Math.exp(t < 0
      ? -5.6745359e3 / T + 6.3925247 - 9.677843e-3 * T + 6.2215701e-7 * T * T + 2.0747825e-9 * T ** 3 - 9.484024e-13 * T ** 4 + 4.1635019 * Math.log(T)
      : -5.8002206e3 / T + 1.3914993 - 4.8640239e-2 * T + 4.1764768e-5 * T * T - 1.4452093e-8 * T ** 3 + 6.5459673 * Math.log(T)) / 1000;
  }

  /* ---------- reactants, per mole of fuel ---------- */
  function reactants(cfg) {
    const f = fuelById(cfg.fuel), phi = cfg.phi, T0 = cfg.T0, P0 = cfg.P0 * 1000;
    const nu = f.C + f.H / 4 - f.O / 2, o2 = nu / phi;
    const n2 = cfg.oxidizer === 'o2' ? 0 : 3.76 * o2;
    let y = 0, h2o = 0;
    if (cfg.oxidizer === 'moist') { y = Math.min(0.95, cfg.rh * pws(T0) / P0); h2o = 4.76 * y / (1 - y) * o2; }
    const b = [f.C, f.H + 2 * h2o, f.O + 2 * o2 + h2o, f.N + 2 * n2];
    const liquid = !!(cfg.liquid && f.liquid);
    const hf = fuelH(f, T0) - (liquid ? f.hvap * 1000 : 0);
    const HR = hf + o2 * speciesH('O2', T0) + n2 * speciesH('N2', T0) + h2o * speciesH('H2O', T0);
    const Ngas = (liquid ? 0 : 1) + o2 + n2 + h2o;
    const UR = HR - Ngas * R * T0;
    const V = Ngas * R * T0 / P0;
    const needO = 2 * b[0] + b[1] / 2;
    return { f, nu, o2, n2, h2o, y, b, liquid, HR, UR, Ngas, V, needO, infeasible: b[2] < b[0] - 1e-12 };
  }

  /* ---------- complete combustion; water-gas-shift CO and H2 when rich ---------- */
  function noDissComp(T, rx) {
    const [C, H, O, N] = rx.b, comp = { CO2: 0, CO: 0, H2O: 0, H2: 0, O2: 0, N2: N / 2 };
    if (O >= rx.needO - 1e-12) { comp.CO2 = C; comp.H2O = H / 2; comp.O2 = Math.max(0, (O - rx.needO) / 2); return comp; }
    if (O < C - 1e-12) return null;
    if (C === 0) { comp.H2O = O; comp.H2 = H / 2 - O; return comp; }
    if (H === 0) { comp.CO2 = O - C; comp.CO = 2 * C - O; return comp; }
    const K = Math.exp(-(speciesG('CO2', T) + speciesG('H2', T) - speciesG('CO', T) - speciesG('H2O', T)) / (R * T));
    let lo = Math.max(0, O - C - H / 2), hi = Math.min(C, O - C);
    const parts = a => { const b = C - a, c = O - C - a, d = H / 2 - c; return [b, c, d]; };
    for (let i = 0; i < 90; i++) {
      const a = (lo + hi) / 2, [b, c, d] = parts(a);
      if (a * d - K * b * c < 0) lo = a; else hi = a;
    }
    const a = (lo + hi) / 2, [b, c, d] = parts(a);
    comp.CO2 = a; comp.CO = b; comp.H2O = c; comp.H2 = d;
    return comp;
  }

  /* ---------- chemical equilibrium (element potentials, Newton) ---------- */
  function gauss(A, rhs) {
    const n = rhs.length, M = A.map((r, i) => r.concat([rhs[i]]));
    for (let c = 0; c < n; c++) {
      let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      if (Math.abs(M[p][c]) < 1e-300) return null;
      [M[c], M[p]] = [M[p], M[c]];
      for (let r = c + 1; r < n; r++) { const m = M[r][c] / M[c][c]; if (m) for (let k = c; k <= n; k++) M[r][k] -= m * M[c][k]; }
    }
    const x = new Array(n).fill(0);
    for (let r = n - 1; r >= 0; r--) { let s = M[r][n]; for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k]; x[r] = s / M[r][r]; }
    return x.every(Number.isFinite) ? x : null;
  }

  function equilibrium(T, rx, mode, P, warm) {
    const b = rx.b, E = [0, 1, 2, 3].filter(k => b[k] > 1e-14);
    const S = SPECIES.map((s, i) => i).filter(i => SPECIES[i].comp.every((v, k) => v === 0 || b[k] > 1e-14));
    const ne = E.length, cp = mode === 'cp', nu = ne + (cp ? 1 : 0);
    const shift = cp ? Math.log(P / PREF) : Math.log(R * T / (rx.V * PREF));
    const c = S.map(i => speciesG(SPECIES[i].id, T) / (R * T) + shift);
    const a = S.map(i => E.map(k => SPECIES[i].comp[k]));
    const bE = E.map(k => b[k]);
    const lnN = (x, j) => (cp ? x[ne] : 0) + a[j].reduce((s, v, m) => s + v * x[m], 0) - c[j];

    let x = warm && warm.length === nu ? warm.slice() : null;
    if (!x) {
      const nd = noDissComp(T, rx) || { CO2: 1, CO: 0, H2O: 1, H2: 0, O2: 0, N2: 1 };
      const ids = ['CO2', 'CO', 'H2O', 'H2', 'O2', 'N2'].filter(id => S.includes(IDX[id]));
      const N0 = ids.reduce((s, id) => s + nd[id], 0) || 1, y0 = Math.log(N0);
      const rows = ids.map(id => { const j = S.indexOf(IDX[id]); return { a: a[j], r: Math.log(Math.max(nd[id], 1e-5 * N0)) + c[j] - (cp ? y0 : 0) }; });
      const AtA = E.map((_, p) => E.map((_, q) => rows.reduce((s, w) => s + w.a[p] * w.a[q], 0) + (p === q ? 1e-9 : 0)));
      const Atr = E.map((_, p) => rows.reduce((s, w) => s + w.a[p] * w.r, 0));
      const lam = gauss(AtA, Atr) || new Array(ne).fill(0);
      x = cp ? lam.concat([y0]) : lam;
    }
    const evalF = xv => {
      const n = S.map((_, j) => Math.exp(Math.min(lnN(xv, j), 700)));
      const F = bE.map((_, k) => (n.reduce((s, v, j) => s + a[j][k] * v, 0) - bE[k]) / bE[k]);
      if (cp) { const Ntot = Math.exp(xv[ne]); F.push((n.reduce((s, v) => s + v, 0) - Ntot) / Ntot); }
      return { n, F, norm: Math.sqrt(F.reduce((s, v) => s + v * v, 0)) };
    };
    let st = evalF(x), converged = false, it = 0;
    for (; it < 300; it++) {
      if (st.F.every(v => Math.abs(v) < 1e-11)) { converged = true; break; }
      const J = [];
      for (let k = 0; k < ne; k++) {
        const row = [];
        for (let m = 0; m < ne; m++) row.push(st.n.reduce((s, v, j) => s + a[j][k] * a[j][m] * v, 0) / bE[k]);
        if (cp) row.push(st.n.reduce((s, v, j) => s + a[j][k] * v, 0) / bE[k]);
        J.push(row);
      }
      if (cp) {
        const Ntot = Math.exp(x[ne]), row = [];
        for (let m = 0; m < ne; m++) row.push(st.n.reduce((s, v, j) => s + a[j][m] * v, 0) / Ntot);
        row.push((st.n.reduce((s, v) => s + v, 0) - Ntot) / Ntot);
        J.push(row);
      }
      const dx = gauss(J, st.F.map(v => -v));
      if (!dx) break;
      const mx = Math.max(...dx.map(Math.abs)); const scale = mx > 2 ? 2 / mx : 1;
      let t = scale, xn, sn;
      for (let k = 0; k < 20; k++) {
        xn = x.map((v, i) => v + t * dx[i]); sn = evalF(xn);
        if (sn.norm < st.norm * (1 - 1e-4 * t) || t < 1e-4) break;
        t /= 2;
      }
      x = xn; st = sn;
    }
    if (!converged && st.F.every(v => Math.abs(v) < 1e-8)) converged = true;
    const n = new Array(SPECIES.length).fill(0); S.forEach((i, j) => { n[i] = st.n[j]; });
    return { n, x, converged, N: st.n.reduce((s, v) => s + v, 0) };
  }

  /* ---------- adiabatic temperature ---------- */
  function illinois(f, lo, hi, flo, fhi) {
    let side = 0;
    for (let i = 0; i < 100; i++) {
      const m = (lo * fhi - hi * flo) / (fhi - flo), fm = f(m);
      if (!Number.isFinite(fm)) return null;
      if (Math.abs(fm) < 1e-9 * Math.max(1, Math.abs(flo), Math.abs(fhi)) || Math.abs(hi - lo) < 1e-6) return m;
      if (fm * fhi > 0) { hi = m; fhi = fm; if (side === -1) flo /= 2; side = -1; }
      else { lo = m; flo = fm; if (side === 1) fhi /= 2; side = 1; }
      if (Math.abs(hi - lo) < 1e-7) return (lo + hi) / 2;
    }
    return (lo + hi) / 2;
  }

  function adiabatic(cfg, diss, rx, Tcap) {
    rx = rx || reactants(cfg);
    if (rx.infeasible) return { ok: false, reason: 'rich' };
    const cv = cfg.process === 'cv', P = cfg.P0 * 1000;
    let warm = null, fail = false;
    const comp = T => {
      if (!diss) { const c = noDissComp(T, rx); return c ? { c, N: Object.values(c).reduce((s, v) => s + v, 0) } : null; }
      const mode = cv ? 'cv' : 'cp';
      let e = equilibrium(T, rx, mode, P, warm);
      if (!e.converged) e = equilibrium(T, rx, mode, P, null);
      if (!e.converged) {                       // continuation from a cooler, well-conditioned state
        let w = null, ok = false;
        for (let Tk = Math.min(1500, T); ; Tk = Math.min(T, Tk + 250)) {
          const ek = equilibrium(Tk, rx, mode, P, w);
          if (!ek.converged) { ok = false; break; }
          w = ek.x; e = ek; ok = true;
          if (Tk >= T) break;
        }
        if (!ok) { fail = true; warm = null; return null; }
      }
      warm = e.x; return mapN(e);
    };
    const mapN = e => ({ c: Object.fromEntries(SPECIES.map((s, i) => [s.id, e.n[i]])), N: e.N });
    const energy = (T, r) => { let H = 0; for (const s of SPECIES) { const n = r.c[s.id] || 0; if (n) H += n * speciesH(s.id, T); } return cv ? H - r.N * R * T : H; };
    const target = cv ? rx.UR : rx.HR;
    const f = T => { const r = comp(T); return r ? energy(T, r) - target : NaN; };
    let lo = cfg.T0, hi = Math.min(TMAX, Tcap || TMAX);
    if (diss) {
      // equilibrium is indistinguishable from complete combustion below ~1300 K, and the solver is ill-conditioned near room temperature
      if (hi < 1300) diss = false; else lo = Math.max(lo, 1200);
    }
    const flo = f(lo), fhi = f(hi);
    if (!Number.isFinite(fhi) || !Number.isFinite(flo)) return { ok: false, reason: fail ? 'solver' : 'rich' };
    if (fhi < 0) return { ok: false, reason: 'hot' };
    if (flo > 0) return { ok: true, T: lo, rx, ...pack(lo, rx, comp(lo), cfg, cv) };
    const T = illinois(f, lo, hi, flo, fhi);
    if (T === null) return { ok: false, reason: 'solver' };
    return { ok: true, T, rx, ...pack(T, rx, comp(T), cfg, cv) };
  }
  function pack(T, rx, r, cfg, cv) {
    const P2 = cv ? r.N * R * T / rx.V / 1000 : cfg.P0;
    return { comp: r.c, N: r.N, P2 };
  }

  /* both models at one operating point */
  function solve(cfg) {
    const rx = reactants(cfg);
    const nd = adiabatic(cfg, false, rx);
    const eqm = adiabatic(cfg, true, rx, nd.ok ? nd.T + 3 : TMAX);
    return { cfg, rx, noDiss: nd, diss: eqm, sel: cfg.diss ? eqm : nd };
  }

  /* largest equivalence ratio with enough oxygen to carry all carbon as CO (no soot model) */
  function phiMax(cfg) {
    const f = fuelById(cfg.fuel), nu = f.C + f.H / 4 - f.O / 2;
    const xw = cfg.oxidizer === 'moist' ? 4.76 * Math.min(0.95, cfg.rh * pws(cfg.T0) / (cfg.P0 * 1000)) / (1 - Math.min(0.95, cfg.rh * pws(cfg.T0) / (cfg.P0 * 1000))) : 0;
    const need = f.C - f.O;
    if (need <= 0) return Infinity;
    return nu * (2 + xw) / need;
  }

  function lhv(f, liquid) {   // lower heating value, J/mol fuel and J/kg, complete combustion to H2O vapor at 298.15 K
    const T = 298.15, nu = f.C + f.H / 4 - f.O / 2;
    const hr = fuelH(f, T) - (liquid && f.liquid ? f.hvap * 1000 : 0) + nu * speciesH('O2', T);
    const hp = f.C * speciesH('CO2', T) + f.H / 2 * speciesH('H2O', T) + f.N / 2 * speciesH('N2', T);
    return { molar: hr - hp, mass: (hr - hp) / molarMass(f) * 1000 };
  }

  return { R, FUELS, SPECIES, fuelById, molarMass, reactants, noDissComp, equilibrium, adiabatic, solve, phiMax, lhv, speciesH, speciesG, fuelH, pws, TMAX };
});
