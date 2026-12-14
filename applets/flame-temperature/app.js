/* Adiabatic flame temperature applet. Depends on thermo.js and flame.js (window.Flame). */
(() => {
'use strict';
const F = window.Flame, $ = id => document.getElementById(id);
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const minus = s => s.replace(/^-(?=\d)/, '−');
const fx = (x, d) => { const s = x.toFixed(d); return minus(/^-0(\.0+)?$/.test(s) ? s.slice(1) : s); };
const sg = (x, d) => (x > 0 && Number(x.toFixed(d)) !== 0 ? '+' : '') + fx(x, d);
const esc = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const PHI0 = 0.2, PHI1 = 2.5;

/* ---------- display formulas ---------- */
const DISP = {CH3OH: 'CH3OH', C2H5OH: 'C2H5OH', C3H7OH: 'C3H7OH', CH3OCH3: 'CH3OCH3', NH3: 'NH3', H2: 'H2', CO: 'CO'};
const subs = s => s.replace(/(\d+)/g, '<sub>$1</sub>');
const SUBN = {0: '₀', 1: '₁', 2: '₂', 3: '₃', 4: '₄', 5: '₅', 6: '₆', 7: '₇', 8: '₈', 9: '₉'};
const subU = s => s.replace(/\d/g, d => SUBN[d]);
const countFormula = f => 'C' + (f.C > 1 ? f.C : '') + 'H' + (f.H > 1 ? f.H : '');
const fuelFormula = f => DISP[f.id] || (f.C ? countFormula(f) : '');
const coef = x => { if (Math.abs(x - Math.round(x)) < 5e-4) return String(Math.round(x)); return String(parseFloat(x.toPrecision(4))); };
const term = (n, id, st) => `${Math.abs(n - 1) < 5e-4 ? '' : coef(n) + ' '}${subs(id)}${st ? `<span class="st">(${st})</span>` : ''}`;

/* ---------- scenarios ---------- */
const sc = (name, why, context, notes, set) => ({name, why, context, notes, set});
const scenarios = [
  sc('Methane in air, exactly complete combustion',
     'Natural gas burning with just enough air. Dissociation cools the flame by about 100 K compared with complete combustion.',
     'Turn dissociation off to see the textbook value near 2330 K, then back on.',
     ['Methane, dry air, φ = 1', 'Constant pressure, 25 °C, 1 atm', 'Dissociation on'],
     {fuel: 'CH4', oxidizer: 'dry', phi: 1, diss: true, process: 'cp', T0: 298.15, P0: 101.325}),
  sc('Liquid octane, 100 % theoretical air, complete combustion',
     'A classic textbook case: liquid n-octane with the exact amount of air and no dissociation.',
     'Turn dissociation on to see how much lower the real flame is, and switch the fuel to vapor to see the latent-heat effect.',
     ['n-Octane liquid, dry air, φ = 1', 'Constant pressure, 25 °C, 1 atm', 'Dissociation off'],
     {fuel: 'C8H18', liquid: true, oxidizer: 'dry', phi: 1, diss: false, process: 'cp', T0: 298.15, P0: 101.325}),
  sc('Hydrogen in pure oxygen',
     'A very hot flame with the nitrogen removed. Dissociation matters a great deal here.',
     'Without dissociation the model predicts a flame hotter than 5000 K; with it, near 3080 K.',
     ['Hydrogen, pure oxygen, φ = 1', 'Constant pressure, 25 °C, 1 atm', 'Dissociation on'],
     {fuel: 'H2', oxidizer: 'o2', phi: 1, diss: true, process: 'cp', T0: 298.15, P0: 101.325}),
  sc('Acetylene torch',
     'Acetylene burned in pure oxygen, as in a cutting torch, gives one of the hottest common flames.',
     'Try a rich mixture and watch CO and H₂ appear in the products.',
     ['Acetylene, pure oxygen, φ = 1', 'Constant pressure, 25 °C, 1 atm', 'Dissociation on'],
     {fuel: 'C2H2', oxidizer: 'o2', phi: 1, diss: true, process: 'cp', T0: 298.15, P0: 101.325}),
  sc('Lean gas-turbine combustor',
     'Gas turbines burn very lean to keep the flame temperature below what the turbine blades can survive. The compressor delivers hot, high-pressure air.',
     'Raise φ toward 1 and the flame temperature climbs well past the blade limit.',
     ['Methane, dry air, φ = 0.40', 'Constant pressure, 700 K, 15 bar', 'Dissociation on'],
     {fuel: 'CH4', oxidizer: 'dry', phi: 0.4, diss: true, process: 'cp', T0: 700, P0: 1500}),
  sc('Closed vessel, engine-like combustion',
     'Burning in a closed rigid vessel gives a higher temperature and a large pressure rise because no gas can leave or do work.',
     'Compare the final pressure with the starting pressure, then switch to constant pressure.',
     ['Iso-octane vapor, dry air, φ = 1', 'Constant volume, 600 K, 10 bar start', 'Dissociation on'],
     {fuel: 'iC8H18', liquid: false, oxidizer: 'dry', phi: 1, diss: true, process: 'cv', T0: 600, P0: 1000}),
  sc('Rich methane, partial oxidation',
     'With too little air the carbon cannot all become CO₂. The products contain CO and H₂, the basis of synthesis gas.',
     'The flame is cooler than at φ = 1 because less fuel burns completely.',
     ['Methane, dry air, φ = 1.5', 'Constant pressure, 25 °C, 1 atm', 'Dissociation on'],
     {fuel: 'CH4', oxidizer: 'dry', phi: 1.5, diss: true, process: 'cp', T0: 298.15, P0: 101.325}),
  sc('Propane in humid air',
     'Water vapor in the air takes up heat without helping combustion, so the flame is slightly cooler.',
     'Move the relative humidity between 0 and 100 % to see the effect.',
     ['Propane, moist air at 100 % RH, φ = 1', 'Constant pressure, 25 °C, 1 atm', 'Dissociation on'],
     {fuel: 'C3H8', oxidizer: 'moist', rh: 1, phi: 1, diss: true, process: 'cp', T0: 298.15, P0: 101.325})
];

let state = {fuel: 'CH4', liquid: false, oxidizer: 'dry', rh: 0.6, diss: true, process: 'cp', phi: 1, T0: 298.15, P0: 101.325, preset: true, scenario: 0};
let note = '', cur = null, curveKey = '', curveData = null;

/* ---------- controls ---------- */
const ctl = {};
function mkControl(parent, key, label, unit, min, max) {
  const box = document.createElement('div'); box.className = 'control'; box.id = `${key}-box`;
  box.innerHTML = `<div class="input-head"><label id="${key}-label" for="${key}-number">${label}</label><span class="number-wrap"><input id="${key}-number" type="number" inputmode="decimal" min="${min}" max="${max}" step="any" aria-describedby="${key}-bounds"><small id="${key}-unit">${unit}</small></span></div><input class="range" id="${key}-range" type="range" min="${min}" max="${max}" step="any" aria-label="${label}"><div class="limits" id="${key}-bounds"><span></span><span></span></div>`;
  parent.append(box);
  const number = $(`${key}-number`), range = $(`${key}-range`);
  ctl[key] = {number, range, box};
  range.addEventListener('input', () => setVal(key, Number(range.value)));
  number.addEventListener('change', () => {
    if (!Number.isFinite(number.valueAsNumber)) { sync(); $('status').textContent = 'Please enter a numeric value.'; return; }
    const raw = number.valueAsNumber, v = clamp(raw, Number(range.min), Number(range.max));
    note = raw !== v ? 'Value adjusted to the supported range.' : '';
    setVal(key, v);
  });
  number.addEventListener('keydown', e => { if (e.key === 'Enter') { number.dispatchEvent(new Event('change')); number.blur(); } });
}
mkControl($('mix'), 'phi', 'Equivalence ratio, φ', '', PHI0, PHI1);
$('mix').insertAdjacentHTML('beforeend', '<p class="hint" id="phi-line"></p>');
mkControl($('mix'), 'T0', 'Starting temperature', 'K', 250, 800);
mkControl($('mix'), 'P0', 'Starting pressure', 'kPa', 50, 3000);
mkControl($('rh-box'), 'rh', 'Relative humidity of the air', '%', 0, 100);

function setVal(key, v) { state[key] = key === 'rh' ? v / 100 : v; state.preset = false; update(); }
function setCtl(key, val, lo, hi, d, unit, shown) {
  const {range, number} = ctl[key];
  range.min = number.min = String(lo); range.max = number.max = String(hi);
  if (document.activeElement !== number) number.value = String(Number(val.toFixed(d + 2)));
  range.value = String(val);
  const b = $(`${key}-bounds`).children;
  b[0].textContent = `${fx(lo, d)} ${unit}`; b[1].textContent = `${fx(hi, d)} ${unit}`;
}

/* ---------- fuel list ---------- */
(() => {
  const groups = [...new Set(F.FUELS.map(f => f.group))];
  $('fuel').innerHTML = groups.map(g => `<optgroup label="${g}">${F.FUELS.filter(f => f.group === g).map(f => `<option value="${f.id}">${f.name} (${subU(fuelFormula(f))})</option>`).join('')}</optgroup>`).join('');
})();
$('fuel').addEventListener('change', () => { state.fuel = $('fuel').value; state.liquid = F.fuelById(state.fuel).liquid; state.preset = false; update(); });
$('fuelstate').addEventListener('change', () => { state.liquid = $('fuelstate').value === 'liquid'; state.preset = false; update(); });
document.querySelectorAll('[data-ox]').forEach(b => b.addEventListener('click', () => { state.oxidizer = b.dataset.ox; state.preset = false; update(); }));
document.querySelectorAll('[data-diss]').forEach(b => b.addEventListener('click', () => { state.diss = b.dataset.diss === 'on'; state.preset = false; update(); }));
document.querySelectorAll('[data-proc]').forEach(b => b.addEventListener('click', () => { state.process = b.dataset.proc; state.preset = false; update(); }));

const cfgOf = phi => ({fuel: state.fuel, liquid: state.liquid, oxidizer: state.oxidizer, rh: state.rh, diss: state.diss, process: state.process, phi, T0: state.T0, P0: state.P0});

function sync() {
  const f = F.fuelById(state.fuel);
  state.T0 = clamp(state.T0, 250, 800); state.P0 = clamp(state.P0, 50, 3000); state.rh = clamp(state.rh, 0, 1);
  if (!f.liquid) state.liquid = false;
  const pmax = F.phiMax(cfgOf(1)), top = Math.min(PHI1, pmax * 0.995);
  state.phi = clamp(state.phi, PHI0, top);
  $('fuel').value = state.fuel;
  $('fuelstate').value = state.liquid ? 'liquid' : 'gas';
  $('fuelstate').disabled = !f.liquid;
  $('fuel-note').textContent = f.liquid ? `Liquid at 25 °C and 1 atm. Latent heat ${fx(f.hvap, 1)} kJ/mol is taken from the fuel when it enters as liquid.` : 'Gas at 25 °C and 1 atm.';
  document.querySelectorAll('[data-ox]').forEach(b => b.setAttribute('aria-checked', b.dataset.ox === state.oxidizer));
  document.querySelectorAll('[data-diss]').forEach(b => b.setAttribute('aria-checked', (b.dataset.diss === 'on') === state.diss));
  document.querySelectorAll('[data-proc]').forEach(b => b.setAttribute('aria-checked', b.dataset.proc === state.process));
  ctl.rh.box.hidden = state.oxidizer !== 'moist';
  setCtl('phi', state.phi, PHI0, top, 2, '');
  setCtl('T0', state.T0, 250, 800, 0, 'K'); setCtl('P0', state.P0, 50, 3000, 0, 'kPa'); setCtl('rh', state.rh * 100, 0, 100, 0, '%');
  const ea = (1 / state.phi - 1) * 100;
  $('phi-line').textContent = ea >= 0 ? `Excess air ${fx(ea, 1)} % · ${fx(100 / state.phi, 1)} % of theoretical air` : `Air deficiency ${fx(-ea, 1)} % · ${fx(100 / state.phi, 1)} % of theoretical air`;
  $('preset').checked = state.preset;
  $('preset-status').textContent = state.preset ? 'Scenario preset' : 'Custom settings · based on the selected scenario';
}

/* ---------- scenarios ---------- */
$('scenario').innerHTML = scenarios.map((s, i) => `<option value="${i}">${s.name}</option>`).join('');
function applyScenario() {
  const s = scenarios[state.scenario];
  const base = {liquid: false, rh: 0.6};
  state = {...state, ...base, ...s.set, preset: true};
  if (state.liquid === undefined) state.liquid = F.fuelById(state.fuel).liquid;
  if (!('liquid' in s.set)) state.liquid = F.fuelById(state.fuel).liquid;
  $('scenario').value = state.scenario;
  $('application-name').textContent = s.name; $('why').textContent = s.why; $('context').textContent = s.context;
  $('scenario-details').innerHTML = `<p>Illustrative setup:</p><ul>${s.notes.map(n => `<li>${n}</li>`).join('')}</ul><p>Teaching values, not burner data.</p>`;
  update();
}
$('scenario').addEventListener('change', () => { state.scenario = Number($('scenario').value); applyScenario(); });
$('preset').addEventListener('change', () => { if ($('preset').checked) applyScenario(); else { state.preset = false; sync(); } });
$('reset').addEventListener('click', () => { state.scenario = 0; applyScenario(); });

/* ---------- update ---------- */
const REASON = {hot: 'above 6000 K, beyond the data', rich: 'too rich: not enough oxygen to carry all the carbon as CO (soot would form)', solver: 'no solution found'};
function update() {
  sync();
  const cfg = cfgOf(state.phi), sol = F.solve(cfg), sel = sol.sel;
  cur = {cfg, sol};
  const f = sol.rx.f, ea = (1 / state.phi - 1) * 100;
  // metrics
  $('m-T').textContent = sel.ok ? `${fx(sel.T, 0)} K` : '—';
  $('m-Ts').textContent = sel.ok ? `${fx(sel.T - 273.15, 0)} °C · ${state.diss ? 'with dissociation' : 'complete combustion'}` : REASON[sel.reason] || '';
  $('m-phi').textContent = fx(state.phi, 2);
  $('m-phis').textContent = ea >= 0 ? `${fx(ea, 0)} % excess air` : `${fx(-ea, 0)} % air deficiency`;
  const both = sol.noDiss.ok && sol.diss.ok;
  $('m-dis').textContent = both ? `${sg(sol.diss.T - sol.noDiss.T, 0)} K` : '—';
  $('m-diss').textContent = both ? (state.diss ? 'vs complete combustion' : 'if dissociation were on (not applied)') : (sol.noDiss.ok ? 'dissociated result unavailable' : 'complete combustion would exceed 6000 K');
  $('plot-tag').textContent = `${state.process === 'cp' ? 'CONSTANT PRESSURE' : 'CONSTANT VOLUME'} · ${state.diss ? 'DISSOCIATION ON' : 'DISSOCIATION OFF'}`;
  if (!sel.ok && !note) note = `Flame temperature: ${REASON[sel.reason] || 'unavailable'}.`;
  reaction(sol); products(sol); summary(sol); plot();
  $('status').textContent = note || 'Thermodynamic data: NASA polynomials, valid to 6000 K.';
  note = '';
}

/* ---------- reaction ---------- */
const ORDER = ['CO2', 'CO', 'H2O', 'H2', 'O2', 'N2', 'OH', 'H', 'O', 'NO'];
function reactantSide(rx) {
  const f = rx.f, parts = [term(1, fuelFormula(f) === '' ? 'H2' : fuelFormula(f), rx.liquid ? 'l' : 'g'), term(rx.o2, 'O2'), rx.n2 > 5e-4 ? term(rx.n2, 'N2') : '', rx.h2o > 5e-4 ? term(rx.h2o, 'H2O', 'g') : ''];
  return parts.filter(Boolean).join('<span class="plus">+</span>');
}
function productSide(comp) {
  const parts = ORDER.filter(id => (comp[id] || 0) >= 5e-4).map(id => term(comp[id], id));
  return parts.join('<span class="plus">+</span>') || '—';
}
function reaction(sol) {
  const rx = sol.rx, sel = sol.sel, f = rx.f;
  const proc = state.process === 'cp' ? 'constant pressure' : 'constant volume';
  let html;
  if (sel.ok) {
    const minor = ORDER.filter(id => (sel.comp[id] || 0) > 1e-9 && sel.comp[id] < 5e-4).length;
    html = `${reactantSide(rx)}<span class="arrow">→</span>${productSide(sel.comp)}<small>φ = ${fx(state.phi, 2)} · T<sub>ad</sub> = ${fx(sel.T, 0)} K · ${proc} · dissociation ${state.diss ? 'on' : 'off'}${minor ? ` · ${minor} minor species below 0.0005 mol left out` : ''}. Coefficients are moles per mole of fuel.</small>`;
  } else html = `${reactantSide(rx)}<span class="arrow">→</span>?<small>${REASON[sel.reason] || 'No solution.'}</small>`;
  $('rxn-actual').innerHTML = html;
  // exactly complete combustion at phi = 1 for the same oxidizer
  const r1 = F.reactants({...cur.cfg, phi: 1});
  const comp = {CO2: r1.b[0], H2O: r1.b[1] / 2, N2: r1.b[3] / 2};
  $('rxn-stoich').innerHTML = `${reactantSide(r1)}<span class="arrow">→</span>${productSide(comp)}<small>Moles of oxygen needed per mole of fuel: ${coef(r1.nu)}.</small>`;
  $('rxn-tag').textContent = `φ = ${fx(state.phi, 2)}`;
  $('rxn-note').textContent = state.phi > 1.0005 ? 'Rich: there is not enough oxygen for complete combustion, so the products contain CO and H₂.' : state.phi < 0.9995 ? 'Lean: the products contain leftover oxygen.' : 'Exactly complete combustion: the products contain no leftover oxygen in the ideal case.';
}

function products(sol) {
  const sel = sol.sel;
  if (!sel.ok) { $('prod-rows').innerHTML = '<tr><td colspan="4">No solution for these settings.</td></tr>'; $('prod-tag').textContent = '—'; return; }
  const N = sel.N, dry = N - (sel.comp.H2O || 0);
  $('prod-rows').innerHTML = ORDER.filter(id => (sel.comp[id] || 0) > 1e-7).map(id => {
    const n = sel.comp[id];
    return `<tr><td>${subs(id)}</td><td>${n >= 0.001 ? fx(n, 4) : n.toExponential(2)}</td><td>${fx(100 * n / N, 3)}</td><td>${id === 'H2O' ? '—' : fx(100 * n / dry, 3)}</td></tr>`;
  }).join('');
  $('prod-tag').textContent = `${fx(N, 3)} mol of products per mol fuel`;
}

function summary(sol) {
  const rx = sol.rx, f = rx.f, sel = sol.sel, M = F.molarMass(f), lhv = F.lhv(f, false);
  const mOx = rx.o2 * 31.998 + rx.n2 * 28.014 + rx.h2o * 18.015, ea = (1 / state.phi - 1) * 100;
  const d = {'e-fuel': `${f.name}, ${fx(M, 2)} g/mol, ${rx.liquid ? 'liquid' : 'vapor'} at inlet`,
    'e-lhv': `${fx(lhv.molar / 1000, 1)} kJ/mol · ${fx(lhv.mass / 1e6, 2)} MJ/kg`,
    'e-af': `${fx(mOx / M, 2)} (stoichiometric ${fx(mOx / M * state.phi, 2)})`,
    'e-ea': ea >= 0 ? `${fx(ea, 1)} % excess` : `${fx(-ea, 1)} % deficiency`,
    'e-n': sel.ok ? `${fx(1 + rx.o2 + rx.n2 + rx.h2o, 2)} → ${fx(sel.N, 2)}` : '—',
    'e-p': sel.ok ? `${fx(sel.P2, 1)} kPa${state.process === 'cv' ? ` (${fx(sel.P2 / state.P0, 1)} × start)` : ' (unchanged)'}` : '—',
    'e-hr': `${fx((state.process === 'cv' ? rx.UR : rx.HR) / 1000, 1)} kJ/mol ${state.process === 'cv' ? '(internal energy)' : '(enthalpy)'}`,
    'e-hum': rx.h2o > 0 ? `${fx(rx.h2o * 18.015 / (rx.o2 * 31.998 + rx.n2 * 28.014) * 1000, 1)} g/kg dry air · ${fx(rx.y * 100, 2)} mol %` : '—',
    'e-tnd': sol.noDiss.ok ? `${fx(sol.noDiss.T, 0)} K` : REASON[sol.noDiss.reason] || '—',
    'e-td': sol.diss.ok ? `${fx(sol.diss.T, 0)} K` : REASON[sol.diss.reason] || '—'};
  for (const [id, v] of Object.entries(d)) $(id).textContent = v;
}

/* ---------- plot ---------- */
const X0 = 98, X1 = 868, Y0 = 82, Y1 = 372;
const sx = p => X0 + (p - PHI0) / (PHI1 - PHI0) * (X1 - X0);
const T = (x, y, s, cls = 'lbl', anc = 'middle') => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" class="${cls}" text-anchor="${anc}">${esc(s)}</text>`;
const pathOf = pts => 'M' + pts.map(q => q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join('L');
function getCurve() {
  const key = [state.fuel, state.liquid, state.oxidizer, state.oxidizer === 'moist' ? state.rh : 0, state.process, state.T0, state.P0].join('|');
  if (key === curveKey) return curveData;
  const phis = [], nd = [], di = [];
  for (let p = PHI0; p <= PHI1 + 1e-9; p += 0.05) {
    const s = F.solve({...cfgOf(p), phi: p});
    phis.push(p); nd.push(s.noDiss.ok ? s.noDiss.T : null); di.push(s.diss.ok ? s.diss.T : null);
  }
  curveKey = key; curveData = {phis, nd, di};
  return curveData;
}
function segs(phis, ys, sy) {
  const out = []; let c = [];
  ys.forEach((v, i) => { if (v === null) { if (c.length > 1) out.push(c); c = []; } else c.push([sx(phis[i]), sy(v)]); });
  if (c.length > 1) out.push(c);
  return out;
}
function plot() {
  const data = getCurve(), sel = cur.sol.sel;
  const selY = state.diss ? data.di : data.nd, othY = state.diss ? data.nd : data.di;
  const all = selY.concat(othY).filter(v => v !== null);
  if (!all.length) { $('plot').innerHTML = T(450, 220, 'No solution for these settings', 'lbl-b'); return; }
  let lo = Math.min(...all), hi = Math.max(...all);
  const step = [100, 200, 250, 500, 1000].find(s => (hi - lo) / s <= 7) || 1000;
  lo = Math.max(0, Math.floor((lo - 40) / step) * step); hi = Math.ceil((hi + 40) / step) * step;
  const sy = v => Y1 - (v - lo) / (hi - lo) * (Y1 - Y0);
  let g = `<rect class="lean" x="${X0}" y="${Y0}" width="${sx(1) - X0}" height="${Y1 - Y0}"/><rect class="rich" x="${sx(1)}" y="${Y0}" width="${X1 - sx(1)}" height="${Y1 - Y0}"/>`;
  for (let v = lo; v <= hi + 1e-6; v += step) g += `<line class="grid" x1="${X0}" x2="${X1}" y1="${sy(v)}" y2="${sy(v)}"/>` + T(X0 - 8, sy(v) + 4, fx(v, 0), 'tick', 'end');
  for (const p of [0.5, 1, 1.5, 2, 2.5]) g += `<line class="grid" x1="${sx(p)}" x2="${sx(p)}" y1="${Y0}" y2="${Y1}"/>` + T(sx(p), Y1 + 18, fx(p, 1), 'tick');
  g += `<line x1="${sx(1)}" x2="${sx(1)}" y1="${Y0}" y2="${Y1}" stroke="#19363d" stroke-width="1.3" stroke-dasharray="4 4"/>`;
  g += T((X0 + sx(1)) / 2, Y0 + 18, 'lean · excess air', 'lbl-b') + T((sx(1) + X1) / 2, Y0 + 18, 'rich · CO and H₂ in the products', 'lbl-b');
  g += `<rect x="${X0}" y="${Y0}" width="${X1 - X0}" height="${Y1 - Y0}" fill="none" stroke="#70817e"/>`;
  for (const s of segs(data.phis, othY, sy)) g += `<path class="curve-alt" d="${pathOf(s)}"/>`;
  for (const s of segs(data.phis, selY, sy)) g += `<path class="curve" d="${pathOf(s)}"/>`;
  // soot limit
  const pm = F.phiMax(cfgOf(1));
  if (pm < PHI1) g += `<line x1="${sx(pm)}" x2="${sx(pm)}" y1="${Y0}" y2="${Y1}" stroke="#7d2d1c" stroke-width="1.5" stroke-dasharray="2 4"/>` + T(sx(pm) - 6, Y1 - 10, 'soot limit', 'lbl', 'end');
  // top axis: theoretical air and excess air
  g += T(X0 - 14, 36, 'Theoretical air, %', 'lbl', 'end') + T(X0 - 14, 54, 'Excess air, %', 'lbl', 'end');
  for (const ta of [400, 300, 200, 150, 125, 100, 80, 60, 50, 40]) {
    const p = 100 / ta; if (p < PHI0 - 1e-9 || p > PHI1 + 1e-9) continue;
    g += `<line x1="${sx(p)}" x2="${sx(p)}" y1="${Y0 - 10}" y2="${Y0}" stroke="#70817e"/>` + T(sx(p), 36, String(ta), 'lbl') + T(sx(p), 54, fx(ta - 100, 0), ta < 100 ? 'lbl-b' : 'lbl');
  }
  g += T((X0 + X1) / 2, Y1 + 42, 'Equivalence ratio, φ', 'axis-label');
  g += `<text class="axis-label" transform="translate(18 ${(Y0 + Y1) / 2}) rotate(-90)" text-anchor="middle">Adiabatic flame temperature, K</text>`;
  // legend
  const lx = X1 - 250, ly = Y1 - 56;
  g += `<rect x="${lx - 8}" y="${ly - 14}" width="250" height="56" fill="#fffefa" opacity=".9" stroke="#d2dad6"/><line x1="${lx}" x2="${lx + 30}" y1="${ly}" y2="${ly}" class="curve"/>${T(lx + 38, ly + 4, state.diss ? 'with dissociation (selected)' : 'complete combustion (selected)', 'lbl', 'start')}<line x1="${lx}" x2="${lx + 30}" y1="${ly + 24}" y2="${ly + 24}" class="curve-alt"/>${T(lx + 38, ly + 28, state.diss ? 'complete combustion' : 'with dissociation', 'lbl', 'start')}`;
  // current point
  if (sel.ok) {
    const x = sx(state.phi), y = sy(sel.T);
    g += `<line x1="${x}" x2="${x}" y1="${Y0}" y2="${Y1}" stroke="#bb8c33" stroke-width="1.4"/><circle class="marker" cx="${x}" cy="${y}" r="7"/>`;
    const right = x < X1 - 140;
    g += T(right ? x + 14 : x - 14, y - 12, `${fx(sel.T, 0)} K`, 'lbl-b', right ? 'start' : 'end');
  }
  g += '<g id="pcur"></g>';
  $('plot').innerHTML = g;
  plotMeta = {lo, hi, sy, data, selY};
}
let plotMeta = null;

/* ---------- plot interaction: set φ, read values ---------- */
const svg = $('plot');
function toPhi(e) {
  const m = svg.getScreenCTM && svg.getScreenCTM();
  if (!m || !svg.createSVGPoint) return null;
  const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
  const q = pt.matrixTransform(m.inverse());
  if (q.x < X0 - 6 || q.x > X1 + 6 || q.y < Y0 - 6 || q.y > Y1 + 6) return null;
  return PHI0 + (clamp(q.x, X0, X1) - X0) / (X1 - X0) * (PHI1 - PHI0);
}
let dragging = null;
svg.addEventListener('pointerdown', e => {
  const p = toPhi(e); if (p === null) return;
  if (e.pointerType === 'touch') { dragging = {id: e.pointerId, tap: true, x: e.clientX, y: e.clientY}; return; }
  dragging = {id: e.pointerId}; try { svg.setPointerCapture(e.pointerId); } catch (_) {}
  state.phi = p; state.preset = false; update(); e.preventDefault();
});
svg.addEventListener('pointermove', e => {
  const p = toPhi(e);
  if (dragging && dragging.id === e.pointerId && !dragging.tap && p !== null) { state.phi = p; state.preset = false; update(); }
  if (p !== null && plotMeta) readout(p);
});
const endDrag = e => {
  if (dragging && dragging.tap && e.type === 'pointerup' && Math.hypot(e.clientX - dragging.x, e.clientY - dragging.y) < 8) { const p = toPhi(e); if (p !== null) { state.phi = p; state.preset = false; update(); } }
  dragging = null;
};
svg.addEventListener('pointerup', endDrag); svg.addEventListener('pointercancel', endDrag);
svg.addEventListener('pointerleave', () => { if ($('pcur')) $('pcur').innerHTML = ''; $('cursor').textContent = 'Move the pointer over the plot to read values.'; });
function readout(p) {
  const {data, selY, sy} = plotMeta, i = clamp(Math.round((p - PHI0) / 0.05), 0, data.phis.length - 1), ph = data.phis[i], v = selY[i];
  const ea = (1 / ph - 1) * 100;
  $('pcur').innerHTML = `<line x1="${sx(ph)}" x2="${sx(ph)}" y1="${Y0}" y2="${Y1}" stroke="#46635b" stroke-width="1" stroke-dasharray="2 3"/>` + (v === null ? '' : `<circle cx="${sx(ph)}" cy="${sy(v)}" r="4" fill="#46635b"/>`);
  $('cursor').textContent = `φ = ${fx(ph, 2)} · ${ea >= 0 ? `${fx(ea, 0)} % excess air` : `${fx(-ea, 0)} % air deficiency`} · flame temperature ${v === null ? 'not available' : `${fx(v, 0)} K`}`;
}

applyScenario();
window.currentFlame = () => cur;
})();
