/* Compressible nozzle applet. Depends on nozzle.js (window.Nozzle). */
(() => {
'use strict';
const N = window.Nozzle, $ = id => document.getElementById(id);
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const minus = s => s.replace(/^-(?=\d)/, '−');
const fx = (x, d) => { const s = x.toFixed(d); return minus(/^-0(\.0+)?$/.test(s) ? s.slice(1) : s); };
const esc = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const deg = r => r * 180 / Math.PI;

/* ---------- scenarios ---------- */
const BASE = {p0: 300, T0: 300, k: 1.4, AR: 2};
const sc = (name, why, context, notes, pbOf) => ({name, why, context, notes, build: () => {
  const th = N.thresholds(BASE.k, BASE.AR), p0 = BASE.p0;
  return {...BASE, pb: pbOf(th, p0)};
}});
const scenarios = [
  sc('Overexpanded · waves outside the exit',
     'The back pressure is above the pressure the nozzle was shaped for, so the supersonic jet leaves at too low a pressure and is squeezed by shock waves from the lip.',
     'Raise the back pressure and the shocks steepen until they move inside the nozzle; lower it and they weaken.',
     ['p₀ = 300 kPa, T₀ = 300 K, k = 1.4', 'Area ratio 2.0', 'Back pressure 100 kPa'], () => 100),
  sc('Perfectly expanded · no waves',
     'The back pressure equals the pressure of the supersonic flow leaving the nozzle, so the jet leaves smoothly with no shocks or fans.',
     'Only one back pressure does this for a given nozzle, which is why real nozzles are rarely perfect off their design point.',
     ['Same gas and shape', 'Back pressure equals the design exit pressure'], (th, p0) => th.rSup * p0),
  sc('Underexpanded · expansion fan',
     'The back pressure is below the exit pressure, so the jet is still at a higher pressure than its surroundings and expands outward through a fan of waves at the lip.',
     'This is what a rocket nozzle does at high altitude. The jet bulges outward past the exit.',
     ['Same gas and shape', 'Back pressure 40 % of the design exit pressure'], (th, p0) => 0.4 * th.rSup * p0),
  sc('Shock at the exit plane',
     'The back pressure is just right to put a normal shock exactly at the exit. The whole nozzle is supersonic, and the flow jumps to subsonic as it leaves.',
     'Raise the back pressure a little and the shock moves inside; lower it and it turns into oblique shocks outside.',
     ['Same gas and shape', 'Back pressure at the shock-at-exit value'], (th, p0) => th.rSh * p0),
  sc('Shock inside the nozzle',
     'The throat is choked, the flow goes supersonic, then a normal shock in the diverging part drops it to subsonic. The rest of the nozzle acts as a diffuser and the exit pressure equals the back pressure.',
     'The mass flow is at its maximum even though the exit flow is subsonic. A higher back pressure pushes the shock toward the throat.',
     ['Same gas and shape', 'Back pressure between the shock-at-exit and just-choked values'], (th, p0) => (th.rSh + 0.5 * (th.rSub - th.rSh)) * p0),
  sc('Just choked · throat sonic',
     'The throat reaches the speed of sound for the first time. The flow is subsonic everywhere else, and the mass flow has just reached its maximum.',
     'Lowering the back pressure further cannot increase the mass flow, but it changes the flow after the throat.',
     ['Same gas and shape', 'Back pressure at the just-choked value'], (th, p0) => th.rSub * p0),
  sc('Subsonic · not choked',
     'The back pressure is high, so the flow stays subsonic everywhere. The nozzle works like a venturi and the mass flow depends on the back pressure.',
     'Lowering the back pressure speeds up the flow and raises the mass flow until the throat chokes.',
     ['Same gas and shape', 'Back pressure halfway between just-choked and p₀'], (th, p0) => (th.rSub + 0.5 * (1 - th.rSub)) * p0)
];

let state = {...BASE, pb: 100, preset: true, scenario: 0, layers: {mach: true, waves: true}};
let note = '', sol = null;

/* ---------- controls ---------- */
const ctl = {};
function mkControl(parent, key, label, unit, min, max) {
  const box = document.createElement('div'); box.className = 'control';
  box.innerHTML = `<div class="input-head"><label id="${key}-label" for="${key}-number">${label}</label><span class="number-wrap"><input id="${key}-number" type="number" inputmode="decimal" min="${min}" max="${max}" step="any" aria-describedby="${key}-bounds"><small id="${key}-unit">${unit}</small></span></div><input class="range" id="${key}-range" type="range" min="${min}" max="${max}" step="any" aria-label="${label}"><div class="limits" id="${key}-bounds"><span></span><span></span></div>`;
  parent.append(box);
  const number = $(`${key}-number`), range = $(`${key}-range`);
  ctl[key] = {number, range};
  range.addEventListener('input', () => setVal(key, Number(range.value)));
  number.addEventListener('change', () => {
    if (!Number.isFinite(number.valueAsNumber)) { sync(); $('status').textContent = 'Please enter a numeric value.'; return; }
    const raw = number.valueAsNumber, v = clamp(raw, Number(range.min), Number(range.max));
    note = raw !== v ? 'Value adjusted to the supported range.' : '';
    setVal(key, v);
  });
  number.addEventListener('keydown', e => { if (e.key === 'Enter') { number.dispatchEvent(new Event('change')); number.blur(); } });
}
mkControl($('gas'), 'p0', 'Stagnation pressure, p₀', 'kPa', 150, 2000);
mkControl($('gas'), 'T0', 'Stagnation temperature, T₀', 'K', 250, 1500);
mkControl($('gas'), 'k', 'Specific-heat ratio, k', '', 1.05, 1.67);
mkControl($('back'), 'pb', 'Back pressure, p_b', 'kPa', 1, 2000);
$('back').insertAdjacentHTML('beforeend', '<p class="hint" id="pb-line"></p>');
mkControl($('geom'), 'AR', 'Exit-to-throat area ratio', '', 1.2, 6);
$('pb-label').innerHTML = 'Back pressure, p<sub>b</sub>';
$('geom').insertAdjacentHTML('beforeend', '<p class="hint">The throat area is fixed; changing the ratio changes the exit size.</p>');

function setVal(key, v) { state[key] = v; state.preset = false; update(); }
function setCtl(key, val, lo, hi, d, unit) {
  const {range, number} = ctl[key];
  range.min = number.min = String(lo); range.max = number.max = String(hi);
  if (document.activeElement !== number) number.value = String(Number(val.toFixed(d + 2)));
  range.value = String(val);
  const b = $(`${key}-bounds`).children;
  b[0].textContent = `${fx(lo, d)} ${unit}`; b[1].textContent = `${fx(hi, d)} ${unit}`;
}
function sync() {
  state.p0 = clamp(state.p0, 150, 2000); state.T0 = clamp(state.T0, 250, 1500);
  state.k = clamp(state.k, 1.05, 1.67); state.AR = clamp(state.AR, 1.2, 6);
  state.pb = clamp(state.pb, 1, state.p0);
  setCtl('p0', state.p0, 150, 2000, 0, 'kPa'); setCtl('T0', state.T0, 250, 1500, 0, 'K'); setCtl('k', state.k, 1.05, 1.67, 2, '');
  setCtl('pb', state.pb, 1, state.p0, 1, 'kPa'); setCtl('AR', state.AR, 1.2, 6, 2, '');
  $('pb-line').innerHTML = `p<sub>b</sub> / p₀ = ${fx(state.pb / state.p0, 3)}`;
  $('preset').checked = state.preset;
  $('preset-status').textContent = state.preset ? 'Scenario preset' : 'Custom settings · based on the selected scenario';
  $('layer-mach').checked = state.layers.mach; $('layer-waves').checked = state.layers.waves;
}

/* ---------- scenarios wiring ---------- */
$('scenario').innerHTML = scenarios.map((s, i) => `<option value="${i}">${s.name}</option>`).join('');
function applyScenario() {
  const s = scenarios[state.scenario], b = s.build();
  Object.assign(state, b, {preset: true});
  $('scenario').value = state.scenario;
  $('application-name').textContent = s.name; $('why').textContent = s.why; $('context').textContent = s.context;
  $('scenario-details').innerHTML = `<p>Illustrative setup:</p><ul>${s.notes.map(n => `<li>${n}</li>`).join('')}</ul><p>Teaching values, not test data.</p>`;
  update();
}
$('scenario').addEventListener('change', () => { state.scenario = Number($('scenario').value); applyScenario(); });
$('preset').addEventListener('change', () => { if ($('preset').checked) applyScenario(); else { state.preset = false; sync(); } });
$('reset').addEventListener('click', () => { state.scenario = 0; applyScenario(); });
$('layer-mach').addEventListener('change', e => { state.layers.mach = e.target.checked; draw(); });
$('layer-waves').addEventListener('change', e => { state.layers.waves = e.target.checked; draw(); });

/* ---------- update ---------- */
const NAMES = {
  noflow: ['No flow', 'back pressure equals p₀'], subsonic: ['Subsonic', 'throat not choked'], critical: ['Just choked', 'throat exactly sonic'],
  'shock-inside': ['Shock inside', 'choked, normal shock in the nozzle'], 'shock-exit': ['Shock at exit', 'choked, normal shock at the exit plane'],
  over: ['Overexpanded', 'oblique shocks outside the exit'], design: ['Perfectly expanded', 'no waves'], under: ['Underexpanded', 'expansion fan outside the exit']
};
function update() {
  sync();
  sol = N.solve({p0: state.p0, T0: state.T0, pb: state.pb, k: state.k, AR: state.AR});
  const [nm, sm] = NAMES[sol.regime];
  $('mdot').textContent = fx(sol.mdot, 3); $('mdot-s').textContent = sol.regime === 'noflow' ? 'kg/s · no flow' : sol.choked || sol.regime === 'critical' ? 'kg/s · choked, at the maximum' : 'kg/s · below the maximum';
  $('mexit').textContent = fx(sol.exit.M, 2); $('pattern').textContent = nm; $('pattern-s').textContent = sm;
  $('regime-tag').textContent = nm.toUpperCase();
  summary(); regimes(); draw();
  $('status').textContent = note || 'Quasi-1D flow of a perfect gas (air, R = 287 J/kg·K).';
  note = '';
}
function summary() {
  const s = sol, c = s.cfg, mt = s.at(N.XT, false).M;
  const d = {'s-stag': `${fx(c.p0, 0)} kPa, ${fx(c.T0, 0)} K`, 's-ratio': fx(s.r, 3), 's-mdot': `${fx(s.mdot, 3)} / ${fx(s.mdotMax, 3)} kg/s`,
    's-mt': s.regime === 'noflow' ? '—' : fx(s.choked || s.regime === 'critical' ? 1 : mt, 2), 's-me': fx(s.exit.M, 2),
    's-pe': `${fx(s.exit.p, 1)} kPa`, 's-te': `${fx(s.exit.T, 0)} K`, 's-ve': `${fx(s.exit.V, 0)} m/s`, 's-f': `${fx(s.thrust, 1)} N`,
    's-sh': s.shock ? `x/L = ${fx(s.shock.x, 2)}, Mach ${fx(s.shock.M1, 2)} → ${fx(s.shock.M2, 2)}` : s.jet.type === 'over' ? 'oblique, outside the exit' : '—'};
  for (const [id, v] of Object.entries(d)) $(id).textContent = v;
}
function regimes() {
  const pk = sol.pk, p0 = sol.cfg.p0, th = sol.th, f = v => fx(v, 1);
  const rows = [
    ['Subsonic everywhere, not choked', `${f(pk.sub)} – ${f(p0)}`, `${fx(th.rSub, 3)} – 1`],
    ['Choked, shock inside the diverging part', `${f(pk.sh)} – ${f(pk.sub)}`, `${fx(th.rSh, 3)} – ${fx(th.rSub, 3)}`],
    ['Choked, shock at the exit plane', `${f(pk.sh)}`, fx(th.rSh, 3)],
    ['Overexpanded, oblique shocks outside', `${f(pk.sup)} – ${f(pk.sh)}`, `${fx(th.rSup, 3)} – ${fx(th.rSh, 3)}`],
    ['Perfectly expanded, no waves', `${f(pk.sup)}`, fx(th.rSup, 3)],
    ['Underexpanded, expansion fan outside', `below ${f(pk.sup)}`, `below ${fx(th.rSup, 3)}`]
  ];
  const cur = {noflow: 0, subsonic: 0, critical: 0, 'shock-inside': 1, 'shock-exit': 2, over: 3, design: 4, under: 5}[sol.regime];
  $('regimes').innerHTML = rows.map((r, i) => `<tr${i === cur ? ' class="current" aria-current="true"' : ''}><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td></tr>`).join('');
}

/* ---------- drawing ---------- */
const X0 = 60, LN = 520, X1 = X0 + LN, JX = 870, CY = 190, HS = 26;
const sx = x => X0 + x * LN;
const STOPS = [[0, [207, 227, 238]], [0.6, [143, 191, 208]], [1, [241, 213, 138]], [1.6, [233, 169, 106]], [2.6, [201, 96, 58]], [4, [125, 45, 28]]];
function machColor(M) {
  let a = STOPS[0], b = STOPS[STOPS.length - 1];
  if (M <= a[0]) return `rgb(${a[1]})`;
  for (let i = 1; i < STOPS.length; i++) if (M <= STOPS[i][0]) { a = STOPS[i - 1]; b = STOPS[i]; break; }
  if (M >= b[0] && b === STOPS[STOPS.length - 1] && M > b[0]) return `rgb(${b[1]})`;
  const t = (M - a[0]) / (b[0] - a[0]);
  return `rgb(${a[1].map((v, i) => Math.round(v + t * (b[1][i] - v)))})`;
}
const T = (x, y, s, cls = 'lbl', anc = 'middle', extra = '') => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" class="${cls}" text-anchor="${anc}" ${extra}>${esc(s)}</text>`;
const L = pts => 'M' + pts.map(q => q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join('L');

function draw() { if (sol) { drawNozzle(); drawProfile(); } }

function drawNozzle() {
  const s = sol, c = s.cfg, mach = state.layers.mach, he = HS * c.AR;
  let g = '<defs><linearGradient id="mscale" x1="0" x2="1" y1="0" y2="0">' + [0, 0.5, 1, 1.5, 2, 3, 4].map((m, i, a) => `<stop offset="${m / 4}" stop-color="${machColor(m)}"/>`).join('') + '</linearGradient></defs>';
  // flow slices inside the nozzle
  const S = 180;
  for (let i = 0; i < S; i++) {
    const xm = (i + 0.5) / S, h = HS * N.area(xm, c.AR), after = !!(s.shock && s.shock.x < 1 && xm > s.shock.x);
    const col = mach ? machColor(s.at(xm, after).M) : '#e8efe9';
    g += `<rect x="${(sx(i / S)).toFixed(2)}" y="${(CY - h).toFixed(2)}" width="${(LN / S + 0.7).toFixed(2)}" height="${(2 * h).toFixed(2)}" fill="${col}"/>`;
  }
  const wall = [], wall2 = [];
  for (let i = 0; i <= 160; i++) { const x = i / 160, h = HS * N.area(x, c.AR); wall.push([sx(x), CY - h]); wall2.push([sx(x), CY + h]); }
  g += `<path class="wall" d="${L(wall)}"/><path class="wall" d="${L(wall2)}"/>`;
  g += `<line x1="${sx(N.XT)}" x2="${sx(N.XT)}" y1="${CY - HS - 12}" y2="${CY + HS + 12}" stroke="#56746c" stroke-dasharray="3 4"/>` + T(sx(N.XT), CY - HS - 18, 'throat');
  g += T(X0, CY - HS * N.AIN - 8, 'inlet') + T(X1, CY - he - 10, 'exit');
  g += `<path d="M${X0 - 42} ${CY}H${X0 - 8}" stroke="#56746c" stroke-width="2.5" fill="none" marker-end="url(#fl)"/><marker id="fl" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L10 5L0 10Z" fill="#56746c"/></marker>`;
  g += `<line x1="${X0}" x2="${JX}" y1="${CY}" y2="${CY}" stroke="#56746c" stroke-width="1" stroke-dasharray="1 5" opacity=".6"/>`;
  if (s.shock && s.shock.x < 1) {
    const xs = sx(s.shock.x), h = HS * N.area(s.shock.x, c.AR);
    g += `<line class="shock-mark" x1="${xs}" x2="${xs}" y1="${CY - h}" y2="${CY + h}"/>` + T(xs, CY + h + 16, 'normal shock');
  }
  g += jetSvg(he);
  // Mach scale
  g += `<rect x="${X0}" y="342" width="200" height="9" fill="url(#mscale)" stroke="#8aa09a" stroke-width=".6"/>` + [0, 1, 2, 3, 4].map(m => T(X0 + m * 50, 363, String(m), 'lbl')).join('') + T(X0 + 230, 351, 'Mach number', 'lbl', 'start');
  $('noz').innerHTML = g;
  $('noz-caption').innerHTML = caption();
}

function jetSvg(he) {
  const s = sol, j = s.jet, show = state.layers.waves, JL = JX - X1, mach = state.layers.mach;
  const col = (M, a = 0.55) => mach ? machColor(M).replace('rgb', 'rgba').replace(')', `,${a})`) : 'rgba(220,230,224,.6)';
  const up = ([u, v]) => [X1 + u, CY - v], dn = ([u, v]) => [X1 + u, CY + v];
  const both = (pts, cls, extra = '') => `<path class="${cls}" d="${L(pts.map(up))}" ${extra}/><path class="${cls}" d="${L(pts.map(dn))}" ${extra}/>`;
  const clipTo = (a, b) => { if (b[0] <= JL) return [a, b]; const t = (JL - a[0]) / (b[0] - a[0]); return [a, [JL, a[1] + t * (b[1] - a[1])]]; };
  const band = bd => { const pts = bd.map(up).concat(bd.slice().reverse().map(dn)); return `<path d="${L(pts)}Z" fill="${col(j.Me || s.exit.M)}" stroke="none"/>`; };
  let g = '';
  if (j.type === 'none') return T(X1 + 120, CY - 6, 'no flow', 'lbl');
  if (j.type === 'subsonic' || j.type === 'normal-exit') {
    const bd = [[0, he], [JL, he * 0.97]];
    g += band([[0, he], [JL, he]]).replace(/fill="[^"]*"/, `fill="${col(s.exit.M, 0.35)}"`);
    g += both([[0, he], [JL, he]], 'wave-thin', 'stroke-dasharray="4 4"');
    if (j.type === 'normal-exit') g += `<line class="shock-mark" x1="${X1}" x2="${X1}" y1="${CY - he}" y2="${CY + he}"/>` + T(X1 + 8, CY - he - 8, 'normal shock at the exit', 'lbl', 'start');
    else g += T(X1 + JL / 2, CY - he - 10, 'subsonic jet, leaves at the back pressure', 'lbl');
    return g;
  }
  if (j.type === 'parallel') {
    g += band([[0, he], [JL, he]]) + both([[0, he], [JL, he]], 'wave-thin', 'stroke-dasharray="4 4"') + T(X1 + JL / 2, CY - he - 10, 'parallel jet, no waves', 'lbl');
    return g;
  }
  if (!show) return g;
  if (j.type === 'over') {
    const tb = Math.tan(j.beta), tt = Math.tan(j.theta), u1 = he / tb;
    if (j.regular) {
      const a2 = j.beta2 - j.theta, ta = Math.tan(a2), ub = (he + u1 * ta) / (tt + ta), vb = he - ub * tt;
      const bnd = [[0, he], [Math.min(ub, JL), he - Math.min(ub, JL) * tt]];
      if (ub < JL) bnd.push([Math.min(JL, ub + 0.5 * ub), vb + 0.06 * ub]);
      g += band(bnd);
      const [s0, s1] = clipTo([0, he], [u1, 0]);
      g += both([s0, s1], 'wave');
      if (u1 < JL) { const [r0, r1] = clipTo([u1, 0], [ub, vb]); g += both([r0, r1], 'wave'); }
      if (ub < JL) {
        const mu = Math.asin(1 / j.M2);
        [1.0, 0.8, 0.62].forEach(f => { const a = mu * f, e = clipTo([ub, vb], [ub + vb / Math.tan(a), 0]); g += both(e, 'wave-sketch'); });
      }
      g += both(bnd, 'wave-thin');
      g += T(X1 + Math.min(u1, JL) * 0.55, CY - he * 0.45 - 6, 'oblique shocks', 'lbl') + T(X1 + JL / 2, CY - he - 12, 'overexpanded jet: shocks cross on the axis and reflect', 'lbl');
    } else {
      const um = 0.8 * u1, vt = he - um * tb, ar = 25 * Math.PI / 180;
      const ub = (he - vt + um * Math.tan(ar)) / (tt + Math.tan(ar)) , vb = he - ub * tt;
      const bnd = [[0, he], [Math.min(ub, JL), he - Math.min(ub, JL) * tt]];
      g += band(bnd);
      const [s0, s1] = clipTo([0, he], [um, vt]);
      g += both([s0, s1], 'wave');
      if (um < JL) {
        g += both([[um, vt], [um, 0]], 'wave', 'stroke-width="4"');
        g += both(clipTo([um, vt], [ub, vb]), 'wave-sketch');
        g += both([[um, vt], [Math.min(um + 60, JL), vt]], 'wave-sketch', 'stroke-dasharray="2 4"');
        g += T(X1 + um + 6, CY + 5, 'Mach disk', 'lbl', 'start');
      }
      g += both(bnd, 'wave-thin');
      g += T(X1 + JL / 2, CY - he - 14, 'strongly overexpanded: Mach disk (sketch)', 'lbl');
    }
    return g;
  }
  if (j.type === 'under') {
    const th = clamp(j.theta, 0.02, 1.0), tt = Math.tan(th);
    const a0 = j.muE, a1 = Math.max(j.muB - th, 0.06), axisU = a => he / Math.tan(a);
    const uEnd = Math.min(JL, 2 * axisU((a0 + a1) / 2)), bnd = [];
    for (let i = 0; i <= 30; i++) { const u = uEnd * i / 30; bnd.push([u, he + tt * u * (1 - u / uEnd)]); }
    g += band(bnd);
    for (let i = 0; i <= 4; i++) {
      const a = a0 + (a1 - a0) * i / 4, ua = axisU(a);
      g += both(clipTo([0, he], [ua, 0]), i === 0 || i === 4 ? 'wave' : 'wave-thin');
      if (ua < JL) g += both(clipTo([ua, 0], [ua + axisU(a), he]), 'wave-sketch');
    }
    g += both(bnd, 'wave-thin');
    g += T(X1 + JL / 2, CY - he - 12 - tt * uEnd * 0.25, 'underexpanded jet: expansion fan, jet bulges outward', 'lbl');
    return g;
  }
  return g;
}

function caption() {
  const s = sol, j = s.jet, p = v => `${fx(v, 1)} kPa`;
  switch (s.regime) {
    case 'noflow': return 'No flow: the back pressure equals the stagnation pressure.';
    case 'subsonic': case 'critical': return `${s.regime === 'critical' ? 'The throat has just reached Mach 1. ' : 'The throat is below Mach 1, so the flow is not choked. '}The exit pressure equals the back pressure (${p(s.exit.p)}), so the jet leaves with no waves.`;
    case 'shock-inside': return `A normal shock sits in the diverging part (x/L = ${fx(s.shock.x, 2)}). The flow goes from Mach ${fx(s.shock.M1, 2)} to ${fx(s.shock.M2, 2)} across it, then slows further and leaves at the back pressure (${p(s.exit.p)}).`;
    case 'shock-exit': return `The normal shock sits at the exit plane. The flow is supersonic through the whole nozzle (Mach ${fx(s.shock.M1, 2)} at the exit) and leaves subsonic at the back pressure.`;
    case 'design': return `Perfectly expanded: exit pressure ${p(s.exit.p)} equals the back pressure, so the jet is parallel and wave-free.`;
    case 'over': return `Overexpanded: the jet leaves at ${p(j.pe)} but the surroundings are at ${p(s.cfg.pb)}. Oblique shocks form at the lip (shock angle ${fx(deg(j.beta), 1)}°, flow turned inward ${fx(deg(j.theta), 1)}°). ${j.regular ? 'They cross on the axis and reflect.' : 'The pressure jump is too large for a regular reflection, so a Mach disk (a normal shock) forms on the axis.'} Only the first wave cell is computed.`;
    case 'under': return `Underexpanded: the jet leaves at ${p(j.pe)} into ${p(s.cfg.pb)}, so it expands through a fan of waves at the lip. The fan spans ${fx(deg(j.muE), 1)}° to ${fx(deg(j.muB), 1)}° from the flow direction and turns the jet boundary outward by ${fx(deg(j.theta), 1)}°. The waves beyond the first fan are a sketch.`;
  }
  return '';
}

/* ---------- profile plots ---------- */
const PY = [30, 205, 380], PH = 125;
const niceMax = v => { const e = Math.pow(10, Math.floor(Math.log10(v))), m = v / e; return ([1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find(x => m <= x + 1e-9) || 10) * e; };
function drawProfile() {
  const s = sol, c = s.cfg, pts = s.pts;
  const maxV = Math.max(...pts.map(q => q.V), 1), maxM = Math.max(...pts.map(q => q.M), 1.2);
  const defs = [
    {key: 'p', name: 'Pressure', unit: 'kPa', max: niceMax(c.p0), cls: 'curve-p', get: q => q.p, fmt: v => fx(v, 0)},
    {key: 'V', name: 'Velocity', unit: 'm/s', max: niceMax(maxV * 1.05), cls: 'curve-v', get: q => q.V, fmt: v => fx(v, 0)},
    {key: 'M', name: 'Mach number', unit: '', max: Math.max(2, Math.ceil(maxM * 1.1 * 2) / 2), cls: 'curve-m', get: q => q.M, fmt: v => fx(v, 1)}
  ];
  let g = '';
  defs.forEach((d, i) => {
    const y0 = PY[i], sy = v => y0 + PH - v / d.max * PH;
    for (let k = 0; k <= 4; k++) {
      const v = d.max * k / 4;
      g += `<line class="grid" x1="${X0}" x2="${X1}" y1="${sy(v)}" y2="${sy(v)}"/>` + T(X0 - 8, sy(v) + 4, d.fmt(v), 'tick', 'end');
    }
    g += `<rect x="${X0}" y="${y0}" width="${LN}" height="${PH}" fill="none" stroke="#70817e"/>`;
    g += `<line x1="${sx(N.XT)}" x2="${sx(N.XT)}" y1="${y0}" y2="${y0 + PH}" stroke="#56746c" stroke-dasharray="3 4"/>`;
    if (s.shock && s.shock.x < 1) g += `<line x1="${sx(s.shock.x)}" x2="${sx(s.shock.x)}" y1="${y0}" y2="${y0 + PH}" stroke="#19363d" stroke-width="1.2" opacity=".5"/>`;
    g += `<path class="${d.cls}" d="${L(pts.map(q => [sx(q.x), sy(d.get(q))]))}"/>`;
    if (s.shock && s.shock.x >= 1) { const e = pts[pts.length - 1], v2 = d.key === 'p' ? s.exit.p : d.key === 'V' ? s.exit.V : s.exit.M; g += `<path class="${d.cls}" d="M${sx(1)} ${sy(d.get(e))}V${sy(v2)}"/>`; }
    g += T(X0, y0 - 8, d.unit ? `${d.name} (${d.unit})` : d.name, 'lbl', 'start', 'font-weight="700"');
    // right column notes
    const e = pts[pts.length - 1], ev = s.exit, tx = X1 + 16;
    if (d.key === 'p') {
      g += `<line class="ref" x1="${X0}" x2="${X1 + 8}" y1="${sy(c.pb)}" y2="${sy(c.pb)}"/>`;
      g += T(tx, y0 + 14, `p₀ = ${fx(c.p0, 0)} kPa`, 'lbl', 'start') + T(tx, y0 + 32, `exit p = ${fx(ev.p, 1)} kPa`, 'lbl', 'start') + T(tx, y0 + 50, `dashed: back pressure`, 'lbl', 'start') + T(tx, y0 + 66, `pb = ${fx(c.pb, 1)} kPa`, 'lbl', 'start');
      g += `<circle cx="${X1}" cy="${sy(ev.p)}" r="3.5" fill="#176c67"/>`;
    } else if (d.key === 'V') {
      g += T(tx, y0 + 14, `exit V = ${fx(ev.V, 0)} m/s`, 'lbl', 'start') + T(tx, y0 + 32, `T₀ = ${fx(c.T0, 0)} K`, 'lbl', 'start');
    } else {
      g += `<line class="ref" x1="${X0}" x2="${X1}" y1="${sy(1)}" y2="${sy(1)}"/>` + T(X0 + 6, sy(1) - 5, 'Mach 1', 'lbl', 'start');
      g += T(tx, y0 + 14, `exit Mach = ${fx(ev.M, 2)}`, 'lbl', 'start');
    }
  });
  const yb = PY[2] + PH;
  for (let k = 0; k <= 10; k++) { const x = k / 10; g += `<line x1="${sx(x)}" x2="${sx(x)}" y1="${yb}" y2="${yb + 5}" stroke="#70817e"/>` + T(sx(x), yb + 18, fx(x, 1), 'tick'); }
  g += T(sx(0), yb + 36, 'inlet', 'lbl') + T(sx(N.XT), yb + 36, 'throat', 'lbl') + T(sx(1), yb + 36, 'exit', 'lbl');
  g += T((X0 + X1) / 2, yb + 52, 'Position along the nozzle, x/L', 'axis-label');
  g += '<g id="cur"></g>';
  $('prof').innerHTML = g;
}

/* ---------- reading values along the nozzle ---------- */
const prof = $('prof');
function toX(e) {
  const m = prof.getScreenCTM && prof.getScreenCTM();
  if (!m || !prof.createSVGPoint) return null;
  const pt = prof.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
  return pt.matrixTransform(m.inverse());
}
prof.addEventListener('pointermove', e => {
  const q = toX(e); if (!q || !sol) return;
  const x = (q.x - X0) / LN;
  if (x < 0 || x > 1) return;
  let best = sol.pts[0];
  for (const p of sol.pts) if (Math.abs(p.x - x) < Math.abs(best.x - x) || (Math.abs(p.x - x) === Math.abs(best.x - x) && x > p.x)) best = p;
  $('cur').innerHTML = `<line x1="${sx(best.x)}" x2="${sx(best.x)}" y1="${PY[0]}" y2="${PY[2] + PH}" stroke="#bb8c33" stroke-width="1.5"/>`;
  $('cursor').textContent = `x/L = ${fx(best.x, 2)} · area ratio ${fx(best.A, 2)} · Mach ${fx(best.M, 2)} · p = ${fx(best.p, 1)} kPa · T = ${fx(best.T, 0)} K · V = ${fx(best.V, 0)} m/s`;
});
prof.addEventListener('pointerleave', () => { $('cur').innerHTML = ''; $('cursor').textContent = 'Move the pointer over the plots to read values.'; });

applyScenario();
window.currentNozzle = () => sol;
})();
