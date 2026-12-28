/* Shop Ref web app. All machining maths comes from the shared Kotlin engine (global `shopref`). */
'use strict';

// The Kotlin/JS UMD bundle registers itself under its Gradle coordinates when loaded by a plain <script>.
const E = globalThis.shopref || globalThis['com.shopref:core'];
const Q = E.quantities();
const OPT = E.options();
const MATS = E.materials();
const MAT = Object.fromEntries(MATS.map((m) => [m.id, m]));
const MILL_TYPE = Object.fromEntries(OPT.millToolTypes.map((m) => [m.id, m]));
const HSS_IDS = ['HSS', 'HSS_CO', 'PM_HSS'];
const GROUPS = E.isoGroups();
const GROUP = Object.fromEntries(GROUPS.map((g) => [g.id, g]));
const PRESETS = E.machinePresets();
const RELEASES = 'https://github.com/Goelcuek/Shop-Ref/releases/latest';
const REPO = 'https://github.com/Goelcuek/Shop-Ref';

// ------------------------------------------------------------------------------ storage & state

const store = {
  get(key, fallback) {
    try {
      const v = localStorage.getItem('shopref.' + key);
      return v == null ? fallback : JSON.parse(v);
    } catch (e) {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem('shopref.' + key, JSON.stringify(value));
    } catch (e) { /* storage unavailable: keep working in memory */ }
  },
};

const S = {
  units: store.get('units', 'METRIC'),
  theme: store.get('theme', 'auto'),
  level: store.get('level', 'STANDARD'),
  mill: Object.assign({}, PRESETS[0], store.get('mill', {})),
  lathe: Object.assign({}, PRESETS[PRESETS.length - 1], store.get('lathe', {})),
  material: MAT[store.get('material', '')] ? store.get('material', '') : 'p_low_carbon',
  tab: store.get('tab', 'mill'),
  ref: store.get('ref', 'TAP_DRILLS'),
};

const DEF = {
  mill: {
    toolType: 'SQUARE_END', toolMaterial: 'CARBIDE', coating: 'ALTIN', diameter: 12, flutes: 4, helixDeg: 35, rakeDeg: null,
    cornerRadius: 1, chamferAngle: 90, chamferTipDiameter: 0, leadAngleDeg: null, insertSize: null, fluteLength: null, stickout: null,
    shankDiameter: null, strategy: 'SIDE_MILLING', ap: null, ae: null, climb: true, condition: 'NORMAL', speedPercent: 100, feedPercent: 100, cuttingSpeed: null,
  },
  drill: { drillType: 'CARBIDE', coating: 'TIALN', diameter: 10, depth: 30, preHoleDiameter: 0, flutes: 6, condition: 'NORMAL', speedPercent: 100, cuttingSpeed: null, feedPercent: 100, spotDia: 6, spotAngle: 90, spotTip: 0 },
  tap: {
    standard: 'METRIC_COARSE', thread: 'M8×1.25', tapType: 'SPIRAL_FLUTE', chamfer: 'SEMI_BOTTOMING', tapMaterial: 'HSS_CO', coating: 'TICN',
    flutes: 3, blindHole: true, threadDepth: 15, targetPercent: null, drillDiameter: null, condition: 'NORMAL', speedPercent: 100,
    millDia: null, millFlutes: 3,
  },
  turn: {
    grade: 'COATED_CARBIDE', operation: 'MEDIUM', diameter: 50, ap: null, feed: null, noseRadius: 0.8, enteringAngle: 95, rakeDeg: 6,
    lengthOfCut: 100, condition: 'NORMAL', speedPercent: 100, cuttingSpeed: null, targetRa: 1.6, raNose: 0.8,
  },
};
const IN = {};
for (const k of Object.keys(DEF)) IN[k] = Object.assign({}, DEF[k], store.get('in.' + k, {}));
if (!MILL_TYPE[IN.mill.toolType]) IN.mill.toolType = DEF.mill.toolType;

/**
 * Picking another cutter loads its defaults. Size and tooth count change only when the cutter family's
 * default size differs (so square → ball keeps your diameter); depths, insert size and lead go back to auto.
 */
function applyMillType(id, previous) {
  const T = MILL_TYPE[id];
  const P = MILL_TYPE[previous] || T;
  if (T.defaultDiameter !== P.defaultDiameter) {
    IN.mill.diameter = imperial() ? T.defaultDiameterInch : T.defaultDiameter;
    IN.mill.flutes = T.defaultFlutes;
  }
  Object.assign(IN.mill, { insertSize: null, leadAngleDeg: null, ap: null, ae: null, stickout: null, fluteLength: null, shankDiameter: null, rakeDeg: null });
  if (T.defaultStrategy) IN.mill.strategy = T.defaultStrategy;
  if (T.indexable && id !== 'DISC' && HSS_IDS.includes(IN.mill.toolMaterial)) IN.mill.toolMaterial = 'CARBIDE';
}

let saveTimer = null;
function saveNow() {
  clearTimeout(saveTimer);
  saveTimer = null;
  for (const k of ['units', 'theme', 'level', 'mill', 'lathe', 'material', 'tab', 'ref']) store.set(k, S[k]);
  for (const k of Object.keys(IN)) store.set('in.' + k, IN[k]);
}
/** Debounced save while typing; flushed when the page is hidden or closed. */
function persist() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 250);
}
window.addEventListener('pagehide', () => { if (saveTimer) saveNow(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && saveTimer) saveNow(); });

// ------------------------------------------------------------------------------ units

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const imperial = () => S.units === 'IMPERIAL';
const uLabel = (q) => imperial() ? Q[q].imperial : Q[q].metric;
const toDisp = (v, q) => (imperial() ? v * Q[q].toImperial : v);
const fromDisp = (v, q) => (imperial() ? v / Q[q].toImperial : v);
const decimals = (q) => (imperial() ? Q[q].imperialDecimals : Q[q].metricDecimals);

function fmtN(v, d) {
  if (v == null || Number.isNaN(v)) return '—';
  if (!Number.isFinite(v)) return v > 0 ? '∞' : '−∞';
  const s = v.toFixed(d);
  return s === '-0' || /^-0\.0*$/.test(s) ? s.slice(1) : s;
}
const fmt = (v, q, d = decimals(q)) => (v == null ? '—' : fmtN(toDisp(v, q), d));
const fmtU = (v, q, d) => {
  const u = uLabel(q);
  return fmt(v, q, d) + (u ? ' ' + u : '');
};
function fmtEdit(v, q, extra = 1) {
  if (v == null || !Number.isFinite(v)) return '';
  let s = toDisp(v, q).toFixed(decimals(q) + extra);
  if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
  return s;
}
function parseNum(text, allowFraction) {
  const s = String(text).trim().replace(',', '.');
  if (!s) return null;
  if (/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s)) return parseFloat(s);
  if (!allowFraction) return NaN;
  let total = 0;
  for (const p of s.replace(/"/g, '').split(/[\s-]+/).filter(Boolean)) {
    if (p.includes('/')) {
      const [a, b] = p.split('/').map(Number);
      if (!Number.isFinite(a) || !Number.isFinite(b) || b === 0) return NaN;
      total += a / b;
    } else {
      const n = Number(p);
      if (!Number.isFinite(n)) return NaN;
      total += n;
    }
  }
  return total;
}

// ------------------------------------------------------------------------------ form widgets

/** Numeric input bound to IN[calc][key] (base units). `auto` names a result field used as placeholder. */
function num(calc, key, label, q, o = {}) {
  const v = IN[calc][key];
  const scale = o.scale || 1;
  const shown = v == null ? '' : fmtEdit(v * scale, q, o.extra ?? 1);
  const unit = q === 'NONE' ? (o.unit || '') : uLabel(q);
  return `<label class="field ${o.cls || ''}"><span class="lbl" title="${esc(label)}">${esc(label)}</span>
    <span class="inp"><input data-num="${calc}.${key}" data-q="${q}" data-scale="${scale}" ${o.min != null ? `data-min="${o.min}"` : ''}
      ${o.auto ? `data-auto="${o.auto}"` : ''} ${o.int ? 'data-int="1"' : ''} inputmode="decimal" autocomplete="off" value="${esc(shown)}">
    ${unit ? `<em>${esc(unit)}</em>` : ''}</span></label>`;
}

/** Select bound to IN[calc][key] (or S[key] when calc is 'S'). */
function sel(calc, key, label, options, o = {}) {
  const cur = calc === 'S' ? S[key] : IN[calc][key];
  const one = (op) => {
    const id = typeof op === 'object' ? op.id : op;
    const lab = typeof op === 'object' ? (o.raw ? op.label : op.label) : String(op);
    const title = typeof op === 'object' && op.description ? ` title="${esc(op.description)}"` : '';
    return `<option value="${esc(id)}"${String(id) === String(cur) ? ' selected' : ''}${title}>${esc(lab)}</option>`;
  };
  // Options carrying a `group` are listed under <optgroup> headings, in first-seen order.
  const groups = [];
  for (const op of options) {
    const name = typeof op === 'object' ? op.group : null;
    let g = groups.find((x) => x.name === name);
    if (!g) groups.push(g = { name, items: [] });
    g.items.push(op);
  }
  const opts = groups.map((g) => (g.name ? `<optgroup label="${esc(g.name)}">${g.items.map(one).join('')}</optgroup>` : g.items.map(one).join(''))).join('');
  return `<label class="field ${o.cls || ''}"><span class="lbl">${esc(label)}</span>
    <select data-sel="${calc}.${key}" ${o.rerender ? 'data-rerender="1"' : ''} ${o.numeric ? 'data-numeric="1"' : ''}>${opts}</select></label>`;
}

function toggle(calc, key, label, detail) {
  return `<label class="switch field full"><input type="checkbox" data-tog="${calc}.${key}" ${IN[calc][key] ? 'checked' : ''}>
    <span>${esc(label)}${detail ? `<small>${esc(detail)}</small>` : ''}</span></label>`;
}

function slider(calc, key, label) {
  const v = IN[calc][key];
  return `<div class="slider field full"><span class="lbl">${esc(label)}</span>
    <span class="pct ${v !== 100 ? 'off' : ''}" data-reset="${calc}.${key}" title="Tap to reset to 100%">${Math.round(v)}%</span>
    <input type="range" min="50" max="200" step="5" value="${v}" data-range="${calc}.${key}"></div>`;
}

const card = (title, body, cls = '') => `<section class="card ${cls}"><h3>${title.replace(/µ\w+/g, '<span class="keep">$&</span>')}</h3>${body}</section>`;
const fields = (...items) => `<div class="fields">${items.filter(Boolean).join('')}</div>`;
const note = (text) => `<p class="note">${text}</p>`;

function rows(list) {
  return `<div class="rows">${list.filter(Boolean).map((r) => (r === '-' ? '<div class="sep"></div>'
    : `<div class="l">${esc(r[0])}</div><div class="r ${r[2] || ''}">${esc(r[1])}</div>`)).join('')}</div>`;
}

function adviceHtml(list) {
  if (!list || !list.length) return '';
  return `<div class="advice">${list.map((a) => `<div class="adv ${a.level}">${esc(a.text)}</div>`).join('')}</div>`;
}

function isoBadge(groupId, small) {
  const g = GROUP[groupId];
  return `<span class="iso ${groupId} ${small ? 'sm' : ''}" style="background:${g.color}" title="${esc(g.description)}">${g.label}</span>`;
}

function materialButton() {
  const m = MAT[S.material];
  return `<button class="matsel wide" data-action="material">${isoBadge(m.group)}
    <span class="meta"><span class="k">Workpiece material</span>
    <span class="name">${esc(m.name)}</span><span class="ex">${esc(m.examples)} · ${esc(m.hardness)}</span></span>
    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M10 3a7 7 0 0 1 5.6 11.2l5.1 5.1-1.4 1.4-5.1-5.1A7 7 0 1 1 10 3zm0 2a5 5 0 1 0 0 10 5 5 0 0 0 0-10z"/></svg></button>`;
}

function warnClass(ratio) {
  if (ratio > 1) return 'danger';
  if (ratio > 0.85) return 'warn';
  return '';
}
const statusOf = (ratio) => ({ danger: 'critical', warn: 'warning' }[warnClass(ratio)] || '');
/** Same thresholds as the engine's tap advice: below 1.5 danger, below 2.5 caution. */
const tapStatus = (sf) => (sf < 1.5 ? 'critical' : sf < 2.5 ? 'warning' : '');

/** Rounds to [n] significant figures for estimates that should not look more precise than they are. */
function sig(v, n = 2) {
  if (v == null || !Number.isFinite(v)) return fmtN(v, 0);
  if (v === 0) return '0';
  const d = Math.floor(Math.log10(Math.abs(v))) + 1;
  if (d >= n) {
    const step = 10 ** (d - n);
    return String(Math.round(v / step) * step);
  }
  return v.toFixed(n - d);
}
const sigU = (v, q) => sig(toDisp(v, q)) + ' ' + uLabel(q);

// ------------------------------------------------------------------------------ key numbers

/** Results rows that start closed: a title, its headline value, and the detail on demand. Open rows are remembered. */
const openFolds = new Set(store.get('open', []));
function fold(key, title, headline, body, status = '') {
  return `<details class="fold" data-fold="${key}" ${openFolds.has(key) ? 'open' : ''}><summary><span>${title}</span>
    <b class="${status}">${esc(headline)}</b></summary><div class="foldbody">${body}</div></details>`;
}
/** Less-used inputs, tucked under one line at the end of a form. */
const more = (key, ...items) => `<details class="more" data-fold="${key}" ${openFolds.has(key) ? 'open' : ''}><summary>More options</summary>${fields(...items)}</details>`;
/** A small side calculator below the main inputs, closed until wanted. */
const extra = (key, title, body) => `<details class="extra" data-fold="${key}" ${openFolds.has(key) ? 'open' : ''}><summary>${title}</summary>${body}</details>`;
const tips = (list) => (list.length ? fold('tips', 'Tips', String(list.length), adviceHtml(list)) : '');
function rememberFold(key, open) {
  if (open) openFolds.add(key); else openFolds.delete(key);
  store.set('open', [...openFolds]);
}
document.addEventListener('toggle', (e) => {
  const key = e.target.dataset && e.target.dataset.fold;
  if (key && e.target.isConnected) rememberFold(key, e.target.open);
}, true);
// The toggle event arrives late; an input changed before it would redraw the row in its old state.
document.addEventListener('click', (e) => {
  const row = e.target.closest('summary') && e.target.closest('[data-fold]');
  if (row) rememberFold(row.dataset.fold, !row.open);
});

function kpiHtml(items) {
  return items.filter(Boolean).map((it) => `<div class="kpi ${it.status || ''} ${it.cls || ''}"><div class="k">${esc(it.k)}</div>
    <div class="v">${esc(it.v)}<span class="u">${esc(it.u || '')}</span></div>
    <div class="c">${it.status ? '<span class="st" aria-hidden="true">!</span>' : ''}${esc(it.c || '')}</div></div>`).join('');
}
const kpi = (k, v, q, extra = {}) => Object.assign({ k: k, v: fmt(v, q), u: uLabel(q) }, extra);
/** The two numbers that go into the machine are drawn larger. */
const main = (item) => Object.assign(item, { cls: 'main' });
const powerKpi = (power, available) => kpi('Power', power, 'POWER', {
  status: statusOf(power / available), c: `${Math.round((100 * power) / available)}% of ${fmtU(available, 'POWER')} available`,
});
const lifeKpi = (life, caption) => ({ k: 'Tool life', v: sig(life.minutes), u: 'min', c: caption, status: life.outsideModel ? 'warning' : '' });

/** Tool-life row shared by the calculators: minutes, what they buy, and how they compare. */
function lifeFold(life, extraRows) {
  return fold('life', 'Tool life (estimate)', `≈ ${sig(life.minutes)} min`, rows([
    ...extraRows,
    ['Compared with the recommended cut', `${Math.round(life.factor * 100)}%`],
  ]) + note('A rough guide: expect ±50% with coolant, runout and work-holding.'));
}

// ------------------------------------------------------------------------------ force chart

let chartData = null;

function niceStep(range, ticks) {
  const raw = range / ticks;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  return (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
}

/** Force over one revolution: one axis (force), four series, hover/keyboard readout and a table twin. */
function forceChart(samples) {
  // Drawn at the card's real pixel width so text and line weights stay at their design size.
  const host = document.getElementById('results');
  const cs = host ? getComputedStyle(host) : null;
  const inner = host && host.clientWidth ? host.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) : 760;
  const W = Math.round(Math.min(1600, Math.max(280, inner - 38)));
  const H = W < 560 ? 210 : 260;
  const PL = 54;
  const PR = 10;
  const PT = 10;
  const PB = 28;
  const series = [['fxy', '--s1', '|Fxy|'], ['fx', '--s2', 'Fx feed'], ['fy', '--s3', 'Fy normal'], ['fz', '--s4', 'Fz axial']];
  const val = (s, k) => toDisp(s[k], 'FORCE');
  let max = 0;
  let min = 0;
  for (const s of samples) for (const [k] of series) { max = Math.max(max, val(s, k)); min = Math.min(min, val(s, k)); }
  const step = niceStep(Math.max(max - min, 1e-6), 4);
  const top = Math.max(step, Math.ceil(max / step) * step);
  const bottom = Math.floor(min / step) * step;
  const x = (a) => PL + (a / 360) * (W - PL - PR);
  const y = (v) => PT + ((top - v) / (top - bottom)) * (H - PT - PB);
  const dec = step < 1 ? 1 : 0;
  let grid = '';
  for (let v = bottom; v <= top + step / 2; v += step) {
    grid += `<line x1="${PL}" x2="${W - PR}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="var(${Math.abs(v) < step / 2 ? '--axis' : '--grid'})" stroke-width="1"/>`
      + `<text x="${PL - 8}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${fmtN(v, dec)}</text>`;
  }
  for (const a of [0, 90, 180, 270, 360]) grid += `<text x="${x(a).toFixed(1)}" y="${H - 8}" text-anchor="${a === 0 ? 'start' : a === 360 ? 'end' : 'middle'}">${a}°</text>`;
  const pts = samples.concat([Object.assign({}, samples[0], { a: 360 })]);
  const lines = series.map(([k, c]) => `<polyline fill="none" stroke="var(${c})" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"
    points="${pts.map((s) => `${x(s.a).toFixed(1)},${y(val(s, k)).toFixed(1)}`).join(' ')}"/>`).join('');
  chartData = { samples, series, x, y, val, W };
  const u = uLabel('FORCE');
  const every = Math.max(1, Math.round(samples.length / 24));
  const tableRows = samples.filter((_, i) => i % every === 0).map((s) => `<tr><td class="n">${fmtN(s.a, 0)}°</td>${series.map(([k]) => `<td class="n">${fmtN(val(s, k), dec)}</td>`).join('')}</tr>`).join('');
  return `<div class="chart">
    <div class="legend">${series.map(([, c, name]) => `<span><i style="background:var(${c})"></i>${esc(name)}</span>`).join('')}<span style="margin-left:auto;color:var(--muted)">${esc(u)}</span></div>
    <svg viewBox="0 0 ${W} ${H}" tabindex="0" role="img" aria-label="Force over one revolution">${grid}${lines}
      <line class="xh" y1="${PT}" y2="${H - PB}" stroke="var(--ink-2)" stroke-width="1" visibility="hidden"/>
      <g class="dots" visibility="hidden">${series.map(([, c]) => `<circle r="4.5" fill="var(${c})" stroke="var(--surface)" stroke-width="2"/>`).join('')}</g>
      <rect class="hit" x="${PL}" y="${PT}" width="${W - PL - PR}" height="${H - PT - PB}" fill="transparent"/></svg>
    <div class="tip"></div>
    <details class="table"><summary>Show as table</summary>${table(['Angle', ...series.map(([, , name]) => `${esc(name)} (${esc(u)})`)], tableRows, { num: true })}</details></div>`;
}

/** Hover / keyboard readout: the crosshair snaps to the nearest sample and lists every series. */
function bindChart() {
  const box = document.querySelector('#results .chart');
  if (!box || !chartData) return;
  const svg = box.querySelector('svg');
  const tip = box.querySelector('.tip');
  const xh = svg.querySelector('.xh');
  const dots = svg.querySelector('.dots');
  const { samples, series, x, y, val } = chartData;
  let idx = -1;
  const show = (i) => {
    idx = (i + samples.length) % samples.length;
    const s = samples[idx];
    const px = x(s.a);
    xh.setAttribute('x1', px);
    xh.setAttribute('x2', px);
    xh.setAttribute('visibility', 'visible');
    dots.setAttribute('visibility', 'visible');
    [...dots.children].forEach((c, j) => { c.setAttribute('cx', px); c.setAttribute('cy', y(val(s, series[j][0]))); });
    tip.textContent = '';
    const head = document.createElement('div');
    head.className = 'h';
    head.textContent = `${fmtN(s.a, 0)}°`;
    tip.appendChild(head);
    for (const [k, c, name] of series) {
      const row = document.createElement('div');
      const key = document.createElement('i');
      key.style.background = `var(${c})`;
      const b = document.createElement('b');
      b.textContent = fmtU(s[k], 'FORCE');
      const span = document.createElement('span');
      span.textContent = name;
      row.append(key, b, span);
      tip.appendChild(row);
    }
    tip.style.display = 'block';
    const scale = svg.getBoundingClientRect().width / chartData.W;
    const left = px * scale;
    tip.style.left = (left > box.clientWidth / 2 ? left - tip.offsetWidth - 12 : left + 12) + 'px';
  };
  const hide = () => {
    xh.setAttribute('visibility', 'hidden');
    dots.setAttribute('visibility', 'hidden');
    tip.style.display = 'none';
  };
  svg.addEventListener('pointermove', (e) => {
    const r = svg.getBoundingClientRect();
    const a = ((e.clientX - r.left) / r.width * chartData.W - x(0)) / (x(360) - x(0)) * 360;
    if (a < -5 || a > 365) { hide(); return; }
    show(Math.round((Math.min(359.999, Math.max(0, a)) / 360) * samples.length) % samples.length);
  });
  svg.addEventListener('pointerleave', hide);
  svg.addEventListener('blur', hide);
  svg.addEventListener('focus', () => show(idx < 0 ? 0 : idx));
  svg.addEventListener('keydown', (e) => {
    const stepN = Math.max(1, Math.round(samples.length / 72));
    if (e.key === 'ArrowRight') { show(idx + stepN); e.preventDefault(); }
    if (e.key === 'ArrowLeft') { show(idx - stepN); e.preventDefault(); }
  });
}

// ------------------------------------------------------------------------------ calculators

const common = (calc, machine) => Object.assign({}, IN[calc], { material: S.material, units: S.units, machine });

const CALCS = {
  mill: {
    title: 'Milling',
    compute: () => E.milling(Object.assign(common('mill', S.mill), { chipLoadLevel: S.level })),
    inputs() {
      const i = IN.mill;
      const T = MILL_TYPE[i.toolType];
      const ix = T.indexable;
      const arbor = T.arborMounted || (ix && i.diameter >= 40);
      // Insert cutters take carbide, ceramic or PCD inserts; only a disc (T-slot / keyseat) cutter may be HSS.
      const substrates = (ix && i.toolType !== 'DISC' ? OPT.toolMaterials.filter((m) => !HSS_IDS.includes(m.id)) : OPT.toolMaterials)
        .map((m) => (ix && m.id === 'CARBIDE' ? Object.assign({}, m, { label: 'Carbide insert' }) : m));
      const tool = fields(
        sel('mill', 'toolType', 'Tool type', OPT.millToolTypes, { rerender: true, cls: 'span2' }),
        `<p class="note full typedesc">${esc(T.description)}</p>`,
        sel('mill', 'toolMaterial', ix ? 'Insert grade' : 'Tool material', substrates),
        ix ? '' : sel('mill', 'coating', 'Coating', OPT.coatings),
        num('mill', 'diameter', 'Diameter', 'LENGTH', { min: 0.1 }),
        num('mill', 'flutes', ix ? 'Inserts' : 'Flutes', 'NONE', { int: true, min: 1, extra: 0 }),
        T.insertSizeLabel ? num('mill', 'insertSize', T.insertSizeLabel, 'LENGTH', { auto: 'insertSizeAuto', min: 1 }) : '',
        T.hasLeadInput ? num('mill', 'leadAngleDeg', 'Lead angle κr', 'ANGLE', { auto: 'leadAuto', min: 8 }) : '',
        i.toolType === 'CORNER_RADIUS' ? num('mill', 'cornerRadius', 'Corner radius', 'LENGTH', { min: 0 }) : '',
        i.toolType === 'CHAMFER' ? num('mill', 'chamferAngle', 'Included angle', 'ANGLE', { min: 10 }) : '',
        i.toolType === 'CHAMFER' ? num('mill', 'chamferTipDiameter', 'Tip diameter', 'LENGTH', { min: 0 }) : '',
        arbor ? '' : num('mill', 'stickout', 'Stick-out', 'LENGTH', { auto: 'stickoutAuto', min: 0.1 }),
      );
      const cut = fields(
        sel('mill', 'strategy', 'Strategy', OPT.millStrategies, { rerender: true, cls: 'span2' }),
        num('mill', 'ap', 'Depth of cut (axial)', 'LENGTH', { auto: 'apAuto', min: 0.001 }),
        num('mill', 'ae', 'Width of cut (radial)', 'LENGTH', { auto: 'aeAuto', min: 0.001 }),
        sel('S', 'level', 'Cutting level', OPT.chipLoadLevels, { cls: 'full' }),
        num('mill', 'cuttingSpeed', 'Cutting speed', 'CUTTING_SPEED', { auto: 'vcAuto', min: 1, cls: 'span2' }),
      ) + more('more-mill',
        ix ? '' : num('mill', 'fluteLength', 'Flute length', 'LENGTH', { auto: 'fluteLengthAuto', min: 0.1 }),
        ix ? '' : num('mill', 'helixDeg', 'Helix', 'ANGLE'),
        num('mill', 'rakeDeg', 'Radial rake', 'ANGLE', { auto: 'rakeAuto' }),
        arbor ? '' : num('mill', 'shankDiameter', 'Shank Ø', 'LENGTH', { auto: 'diameter', min: 0.1 }),
        sel('mill', 'condition', 'Edge condition', OPT.toolConditions),
        toggle('mill', 'climb', 'Climb milling', i.climb ? 'Down-milling (recommended on CNC)' : 'Conventional (up-milling)'),
        slider('mill', 'speedPercent', 'Speed override'),
        slider('mill', 'feedPercent', 'Chip-load override'),
      );
      return materialButton() + card('Tool', tool) + card('Cut', cut);
    },
    kpis: (r) => [
      main(kpi('Spindle', r.rpm, 'SPINDLE_SPEED')),
      main(kpi('Feed', r.feed, 'FEED_RATE')),
      kpi('Speed', r.vc, 'CUTTING_SPEED'),
      kpi('Chip load', r.fz, 'CHIP_LOAD'),
      powerKpi(r.powerKw, r.availablePowerKw),
      lifeKpi(r.toolLife),
    ],
    results(r) {
      const i = IN.mill;
      const bend = r.deflection > 4 * r.deflectionLimit ? 'danger' : r.deflection > r.deflectionLimit ? 'warn' : '';
      return fold('cut', 'Cut details', `${fmt(r.ap, 'LENGTH')} × ${fmtU(r.ae, 'LENGTH')}`, rows([
        ['Depth of cut (axial, ap)', fmtU(r.ap, 'LENGTH')],
        ['Width of cut (radial, ae)', fmtU(r.ae, 'LENGTH')],
        ['Material removal rate', fmtU(r.mrr, 'MRR')],
        ['Max chip thickness', fmtU(r.hmax, 'CHIP_LOAD')],
        ['Chip-thinning factor', fmtN(r.chipThinningFactor, 2) + '×'],
        ['Effective diameter', fmtU(r.effectiveDiameter, 'LENGTH')],
        ['Engagement angle', fmtN(r.engagementAngleDeg, 0) + '°'],
        MILL_TYPE[i.toolType].indexable ? ['Lead angle κr', fmtN(r.leadAngleDeg, 1) + '°'] : null,
        r.apMaxInsert != null ? ['Max depth for these inserts', fmtU(r.apMaxInsert, 'LENGTH')] : null,
      ])) + fold('forces', 'Forces & torque', fmtU(r.peakFxy, 'FORCE') + ' peak', rows([
        ['Peak side force', fmtU(r.peakFxy, 'FORCE')],
        ['Mean side force', fmtU(r.meanFxy, 'FORCE')],
        ['Mean feed force Fx', fmtU(r.meanFx, 'FORCE')],
        ['Mean normal force Fy', fmtU(r.meanFy, 'FORCE')],
        ['Mean axial force Fz (pull-up)', fmtU(r.meanFz, 'FORCE')],
        ['Spindle torque (mean)', fmtU(r.torqueNm, 'TORQUE')],
        ['Spindle torque (peak)', fmtU(r.peakTorque, 'TORQUE')],
        ['Specific cutting force kc', fmtU(r.meanKc, 'STRESS')],
        ['Teeth in cut (average)', fmtN(r.teethInCut, 2)],
      ]) + '<h4>Force over one revolution</h4>' + forceChart(r.samples))
        + (!r.hasDeflection ? '' : fold('bend', 'Tool deflection', fmtU(r.deflection * 1000, 'DEFLECTION'), rows([
          ['Tool deflection', fmtU(r.deflection * 1000, 'DEFLECTION'), bend],
          ['Guideline for this strategy', fmtU(r.deflectionLimit * 1000, 'DEFLECTION')],
          ['Bending stress', fmtU(r.bendingStress, 'STRESS'), warnClass(r.bendingStress / r.allowableStress)],
          ['Allowable bending stress', fmtU(r.allowableStress, 'STRESS')],
          ['Torsional stress', fmtU(r.torsionStress, 'STRESS')],
        ]), bend))
        + lifeFold(r.toolLife, [
          ['Feed path within the tool life', sigU(r.toolLifePath, 'DISTANCE')],
          ['Metal removed', sigU(r.toolLifeVolume, 'VOLUME')],
        ])
        + (i.toolType === 'DISC' ? '' : fold('entry', 'Ramping & plunging', fmtN(r.rampAngleDeg, 1) + '° ramp', rows([
          ['Max ramp angle', fmtN(r.rampAngleDeg, 1) + '°'],
          ['Ramp / helix feed', fmtU(r.rampFeed, 'FEED_RATE')],
          r.arborMounted ? null : ['Plunge feed (centre-cutting)', fmtU(r.plungeFeed, 'FEED_RATE')],
          r.arborMounted ? null : ['Helical bore Ø', fmt(i.diameter * 1.2, 'LENGTH') + ' – ' + fmtU(i.diameter * 1.8, 'LENGTH')],
          r.cuspHeight != null ? [i.toolType === 'BALL_END' ? 'Scallop height' : 'Theoretical cusp height', fmtU(r.cuspHeight * 1000, 'DEFLECTION')] : null,
        ])))
        + tips(r.advice.filter((a) => a.level === 'INFO'));
    },
  },

  drill: {
    title: 'Drilling',
    compute: () => E.drilling(common('drill', S.mill)),
    inputs() {
      const i = IN.drill;
      const reamer = i.drillType === 'REAMER';
      const drill = fields(
        sel('drill', 'drillType', 'Tool', OPT.drillTypes, { rerender: true, cls: 'span2' }),
        num('drill', 'diameter', 'Diameter', 'LENGTH', { min: 0.1 }),
        num('drill', 'depth', 'Hole depth', 'LENGTH', { min: 0 }),
        reamer ? num('drill', 'preHoleDiameter', 'Pre-drilled Ø', 'LENGTH', { auto: 'preHoleAuto', min: 0 })
          : num('drill', 'preHoleDiameter', 'Pre-drilled / core Ø (0 = solid)', 'LENGTH', { min: 0, cls: 'span2' }),
        reamer ? num('drill', 'flutes', 'Flutes', 'NONE', { int: true, min: 2, extra: 0 }) : '',
        num('drill', 'cuttingSpeed', 'Cutting speed', 'CUTTING_SPEED', { auto: 'vcAuto', min: 1, cls: 'span2' }),
      ) + `<p class="note" id="nearestDrill"></p>` + more('more-drill',
        i.drillType === 'INDEXABLE' ? '' : sel('drill', 'coating', 'Coating', OPT.coatings),
        sel('drill', 'condition', 'Edge condition', OPT.toolConditions),
        slider('drill', 'speedPercent', 'Speed override'),
        slider('drill', 'feedPercent', 'Feed override'),
      );
      const spot = fields(
        num('drill', 'spotDia', 'Chamfer Ø', 'LENGTH', { min: 0 }),
        num('drill', 'spotAngle', 'Included angle', 'ANGLE', { min: 20 }),
        num('drill', 'spotTip', 'Tip / pilot Ø (0 = sharp)', 'LENGTH', { min: 0, cls: 'span2' }),
      ) + `<div class="rows" style="margin-top:10px"><div class="l">Plunge depth (Z)</div><div class="r em" id="spotOut"></div></div>`
        + note('Spot ≈0.1–0.2 mm larger than the drill so the drill lips, not the chisel edge, start the hole. Use spot angle ≥ drill point angle.');
      return materialButton() + card('Drill', drill) + extra('x-spot', 'Spot / countersink depth', spot);
    },
    kpis: (r) => [
      main(kpi('Spindle', r.rpm, 'SPINDLE_SPEED')),
      main(kpi('Feed', r.feed, 'FEED_RATE')),
      kpi('Speed', r.vc, 'CUTTING_SPEED'),
      kpi('Feed per rev', r.fn, 'FEED_PER_REV'),
      powerKpi(r.powerKw, r.availablePowerKw),
      lifeKpi(r.toolLife, r.holesPerTool != null ? `≈ ${sig(r.holesPerTool)} holes` : ''),
    ],
    results(r) {
      return `<div class="peck"><b>Pecking</b> ${esc(r.peckAdvice)}</div>`
        + fold('forces', 'Forces & torque', fmtU(r.thrust, 'FORCE') + ' thrust', rows([
          ['Thrust force', fmtU(r.thrust, 'FORCE')],
          ['Torque', fmtU(r.torqueNm, 'TORQUE')],
          ['Specific cutting force kc', fmtU(r.kc, 'STRESS')],
        ]))
        + fold('cut', 'Hole details', fmtN(r.timeMin * 60, 1) + ' s per hole', rows([
          ['Cycle time (one hole)', fmtN(r.timeMin * 60, 1) + ' s'],
          ['Point length', fmtU(r.pointLength, 'LENGTH')],
          ['Chip thickness per lip', fmtU(r.chipThickness, 'CHIP_LOAD')],
          ['Material removal rate', fmtU(r.mrr, 'MRR')],
        ]))
        + lifeFold(r.toolLife, r.holesPerTool == null ? [] : [
          ['Holes per drill', sig(r.holesPerTool)],
          ['Length drilled', sigU(r.toolLifeLength, 'DISTANCE')],
        ])
        + tips(r.advice.filter((a) => a.level === 'INFO'));
    },
    after(r) {
      const i = IN.drill;
      const n = r.nearest;
      const el = document.getElementById('nearestDrill');
      if (el) el.textContent = `Nearest standard drill: ${n.label} (${fmtN(n.mm, 3)} mm / ${fmtN(n.inch, 4)} in) · depth ${fmtN(i.depth / i.diameter, 1)}×D`;
      const so = document.getElementById('spotOut');
      if (so) so.textContent = fmtU(E.spotDepth(i.spotDia, i.spotAngle, i.spotTip), 'LENGTH');
    },
  },

  tap: {
    title: 'Tapping',
    compute: () => E.tapping(common('tap', S.mill)),
    inputs() {
      const i = IN.tap;
      const forming = i.tapType === 'FORM';
      const standards = OPT.threadStandards.filter((s) => s.id !== 'NPT');
      const sizes = E.threads(i.standard).map((th) => ({ id: th.designation, label: th.designation }));
      const thread = fields(
        sel('tap', 'standard', 'Standard', standards, { rerender: true, cls: 'span2' }),
        sel('tap', 'thread', 'Size', sizes, { raw: true, rerender: true }),
      );
      const tap = fields(
        sel('tap', 'tapType', 'Tap type', OPT.tapTypes, { rerender: true, cls: 'span2' }),
        sel('tap', 'tapMaterial', 'Tool material', OPT.tapSubstrates),
        toggle('tap', 'blindHole', 'Blind hole'),
        num('tap', 'threadDepth', 'Thread depth', 'LENGTH', { min: 0 }),
        num('tap', 'drillDiameter', 'Drill used (blank = recommended)', 'LENGTH', { auto: 'recommendedDrillMm', min: 0.1, extra: 2, cls: 'span2' }),
      ) + more('more-tap',
        sel('tap', 'chamfer', 'Chamfer', OPT.tapChamfers),
        num('tap', 'flutes', forming ? 'Lobes' : 'Flutes', 'NONE', { int: true, min: 1, extra: 0 }),
        sel('tap', 'coating', 'Coating', OPT.coatings),
        num('tap', 'targetPercent', 'Target thread', 'PERCENT', { auto: 'recommendedPercent', min: 1 }),
        sel('tap', 'condition', 'Edge condition', OPT.toolConditions),
        slider('tap', 'speedPercent', 'Speed override'),
      );
      const mill = fields(
        num('tap', 'millDia', 'Cutter Ø', 'LENGTH', { auto: 'millDiaAuto', min: 0.1 }),
        num('tap', 'millFlutes', 'Flutes', 'NONE', { int: true, min: 1, extra: 0 }),
      ) + `<div id="threadMillOut" style="margin-top:10px"></div>`;
      return materialButton() + card('Thread', thread) + card('Tap', tap) + extra('x-tmill', 'Thread milling instead', mill);
    },
    kpis: (r) => [
      main(kpi('Spindle', r.rpm, 'SPINDLE_SPEED')),
      main(kpi('Feed', r.feed, 'FEED_RATE')),
      kpi('Tap drill', r.drill, 'LENGTH', { c: r.recommendedDrill.label }),
      { k: 'Thread', v: fmtN(r.percentThread, 0), u: '%' },
      kpi('Torque', r.torqueNm, 'TORQUE', { status: tapStatus(r.safetyFactor), c: `breaks at ≈${fmtU(r.breakingTorqueNm, 'TORQUE')}` }),
      lifeKpi(r.toolLife, r.holesPerTap != null ? `≈ ${sig(r.holesPerTap)} holes` : ''),
    ],
    results(r) {
      const th = r.thread;
      const status = { critical: 'danger', warning: 'warn' }[tapStatus(r.safetyFactor)] || '';
      return fold('tapdrill', 'Tap drill', `${r.recommendedDrill.label}`, rows([
        ['Recommended drill', `${r.recommendedDrill.label} (${fmtU(r.recommendedDrill.mm, 'LENGTH')})`],
        [`Theoretical Ø for ${fmtN(r.targetPercent, 0)}%`, fmtU(r.idealDrill, 'LENGTH')],
        ['Thread engagement with drill used', fmtN(r.percentThread, 0) + '%'],
        [th.isPipe ? 'Chart drill' : 'Chart drill (≈75%, cut tap)', `${th.tapDrillLabel} (${fmtU(th.tapDrillMm, 'LENGTH')})`],
        ['Min. drill depth (blind)', fmtU(r.minDrillDepth, 'LENGTH')],
      ])) + fold('forces', 'Torque & safety', `${fmtN(r.safetyFactor, 1)}× margin`, rows([
        ['Tapping torque (est.)', fmtU(r.torqueNm, 'TORQUE'), status],
        ['Tap breaking torque (est.)', fmtU(r.breakingTorqueNm, 'TORQUE')],
        ['Safety factor', fmtN(r.safetyFactor, 1)],
        ['Cutting speed', fmtU(r.vc, 'CUTTING_SPEED')],
        ['Power', fmtU(r.powerKw, 'POWER')],
        ['Chip thickness per tooth', fmtU(r.chipThickness, 'CHIP_LOAD')],
      ]), status)
        + fold('thread', 'Thread dimensions', th.designation, '<div id="threadData"></div>')
        + lifeFold(r.toolLife, r.holesPerTap == null ? [] : [['Holes per tap', sig(r.holesPerTap)]])
        + tips(r.advice.filter((a) => a.level === 'INFO'));
    },
    after(r) {
      const th = r.thread;
      const td = document.getElementById('threadData');
      if (td) {
        const pitch = th.isInch ? `${fmtN(th.tpi, th.tpi % 1 === 0 ? 0 : 1)} TPI` : `P ${fmtN(th.pitch, 2)} mm`;
        td.innerHTML = rows([
          ['Major diameter', fmtU(th.major, 'LENGTH')],
          ['Pitch', pitch],
          ['Pitch diameter (basic)', fmtU(th.pitchDiameter, 'LENGTH')],
          [th.isInch ? 'Minor Ø (2B min–max)' : 'Minor Ø (6H min–max)', fmt(th.minorMin, 'LENGTH') + ' – ' + (th.minorMax != null ? fmtU(th.minorMax, 'LENGTH') : '—')],
        ]);
      }
      const i = IN.tap;
      const dia = i.millDia ?? Math.max(1, th.major * 0.7);
      const tm = E.threadMill(Object.assign(common('tap', S.mill), { toolDiameter: dia, flutes: i.millFlutes }));
      const out = document.getElementById('threadMillOut');
      if (out) {
        out.innerHTML = rows([
          ['Spindle', fmtU(tm.rpm, 'SPINDLE_SPEED'), 'em'],
          ['Feed at cutting edge', fmtU(tm.peripheralFeed, 'FEED_RATE')],
          ['Programmed (tool-centre) feed', fmtU(tm.centreFeed, 'FEED_RATE'), 'em'],
          ['Radial passes', String(tm.radialPasses)],
        ]) + note(esc(dia >= th.minorMin
          ? `Cutter must be smaller than the minor diameter (${fmtU(th.minorMin, 'LENGTH')}).`
          : 'Centre feed = edge feed × (D − d)/D for internal threads. Use a 3D helix: one pitch of Z per 360°.'));
      }
      r.millDiaAuto = Math.max(1, th.major * 0.7);
      r.recommendedDrillMm = r.recommendedDrill.mm;
    },
  },

  turn: {
    title: 'Turning',
    compute: () => E.turning(common('turn', S.lathe)),
    inputs() {
      const insert = fields(
        sel('turn', 'grade', 'Insert grade', OPT.insertGrades),
        sel('turn', 'operation', 'Operation', OPT.turnOperations, { rerender: true }),
        sel('turn', 'noseRadius', 'Nose radius rε', [0.2, 0.4, 0.8, 1.2, 1.6, 2.4].map((r) => ({ id: r, label: fmtU(r, 'LENGTH', imperial() ? 4 : 1) })), { raw: true, numeric: true }),
      );
      const cut = fields(
        num('turn', 'diameter', 'Work diameter', 'LENGTH', { min: 0.5 }),
        num('turn', 'lengthOfCut', 'Length of cut', 'LENGTH', { min: 0 }),
        num('turn', 'ap', 'Depth of cut ap', 'LENGTH', { auto: 'apAuto', min: 0.01 }),
        num('turn', 'feed', 'Feed f', 'FEED_PER_REV', { auto: 'feedAuto', min: 0.005 }),
        num('turn', 'cuttingSpeed', 'Cutting speed', 'CUTTING_SPEED', { auto: 'vcAuto', min: 1, cls: 'span2' }),
      ) + more('more-turn',
        num('turn', 'enteringAngle', 'Entering angle κr', 'ANGLE', { min: 10 }),
        num('turn', 'rakeDeg', 'Rake angle', 'ANGLE'),
        sel('turn', 'condition', 'Edge condition', OPT.toolConditions),
        slider('turn', 'speedPercent', 'Speed override'),
      );
      const ra = fields(
        num('turn', 'targetRa', 'Target Ra', 'ROUGHNESS', { min: 0.01 }),
        num('turn', 'raNose', 'Nose radius', 'LENGTH', { min: 0.01 }),
      ) + `<div class="rows" style="margin-top:10px"><div class="l">Max feed</div><div class="r em" id="raOut"></div></div>`;
      return materialButton() + card('Insert &amp; operation', insert) + card('Cut', cut) + extra('x-ra', 'Feed for a target finish', ra);
    },
    kpis: (r) => [
      main(kpi('Spindle', r.rpm, 'SPINDLE_SPEED')),
      main(kpi('Feed per rev', r.feed, 'FEED_PER_REV')),
      kpi('Speed', r.vc, 'CUTTING_SPEED'),
      kpi('Feed rate', r.feedRate, 'FEED_RATE'),
      powerKpi(r.powerKw, r.availablePowerKw),
      lifeKpi(r.toolLife, 'per edge'),
    ],
    results(r) {
      return fold('cut', 'Cut details', fmtU(r.ap, 'LENGTH') + ' deep', rows([
        ['Depth of cut (per side)', fmtU(r.ap, 'LENGTH')],
        ['Cycle time', fmtN(r.timeMin, 2) + ' min'],
        ['Material removal rate', fmtU(r.mrr, 'MRR')],
      ])) + fold('finish', 'Surface finish', 'Ra ' + fmtU(r.ra, 'ROUGHNESS'), rows([
        ['Theoretical Ra', fmtU(r.ra, 'ROUGHNESS')],
        ['Theoretical Rt (peak-to-valley)', fmtU(r.rt, 'ROUGHNESS')],
      ]) + note('Real finish is usually 1.5–3× worse than theory.'))
        + fold('forces', 'Forces & torque', fmtU(r.fc, 'FORCE') + ' cutting', rows([
          ['Cutting force Fc', fmtU(r.fc, 'FORCE')],
          ['Feed force Ff', fmtU(r.ff, 'FORCE')],
          ['Passive (radial) force Fp', fmtU(r.fp, 'FORCE')],
          ['Spindle torque', fmtU(r.torqueNm, 'TORQUE')],
          ['Specific cutting force kc', fmtU(r.kc, 'STRESS')],
        ]))
        + lifeFold(r.toolLife, r.passesPerEdge == null ? [] : [[`Passes per edge (${fmtU(IN.turn.lengthOfCut, 'LENGTH')} each)`, sig(r.passesPerEdge)]])
        + tips(r.advice.filter((a) => a.level === 'INFO'));
    },
    after() {
      const el = document.getElementById('raOut');
      if (el) el.textContent = fmtU(E.feedForRa(IN.turn.targetRa, IN.turn.raNose), 'FEED_PER_REV');
    },
  },
};

let lastResult = null;
let renderedView = '';

/** Re-rendering a view keeps the scroll position of its panes (and of the page on phones). */
function keepScroll(viewKey, renderFn) {
  const same = renderedView === viewKey;
  const panes = same ? [...document.querySelectorAll('#view .pane')].map((p) => p.scrollTop) : [];
  const pageY = same ? window.scrollY : 0;
  renderFn();
  renderedView = viewKey;
  if (!same) return;
  document.querySelectorAll('#view .pane').forEach((p, i) => { p.scrollTop = panes[i] || 0; });
  window.scrollTo(0, pageY);
}

function renderCalc() {
  const c = CALCS[S.tab];
  keepScroll('calc:' + S.tab, () => {
    try { lastResult = c.compute(); } catch (e) { console.error(e); }
    document.getElementById('view').innerHTML = `<div class="work" data-calc="${S.tab}">
      <section class="readout" id="kpis" aria-label="Results" aria-live="polite"></section>
      <div class="alerts" id="alerts"></div>
      <div class="stage"><svg id="dimlines" aria-hidden="true"></svg>${tagHtml()}</div>
      <aside class="pane inputs-pane panel">${panelHtml(c)}</aside>
      <aside class="pane details"><div class="rgrid" id="results"></div>${footer()}</aside></div>`;
    document.querySelector('.stage').prepend(Scene.canvas);
    recompute();
  });
}

// ------------------------------------------------------------------------------ 3D scene of the cut (WebGL2, no libraries)
const V = {
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  norm: (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
};
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (t) => { const x = clamp(t, 0, 1); return x * x * (3 - 2 * x); };

/** Grid surface p(i,j) as triangles; corners sharper than ~45° stay crisp because only similar faces share a normal. */
function surf(nu, nv, p, out = []) {
  const P = []; for (let j = 0; j <= nv; j += 1) for (let i = 0; i <= nu; i += 1) P.push(p(i / nu, j / nv, i, j));
  const at = (i, j) => P[j * (nu + 1) + i];
  const closed = Math.hypot(...V.sub(at(0, nv >> 1), at(nu, nv >> 1))) < 1e-4;
  const F = [];
  for (let j = 0; j < nv; j += 1) for (let i = 0; i < nu; i += 1) {
    const n = V.cross(V.sub(at(i + 1, j + 1), at(i, j)), V.sub(at(i, j + 1), at(i + 1, j)));
    const l = Math.hypot(...n); F.push(l < 1e-9 ? null : [n[0] / l, n[1] / l, n[2] / l]);
  }
  const face = (i, j) => { if (closed) i = (i + nu) % nu; return i < 0 || j < 0 || i >= nu || j >= nv ? null : F[j * nu + i]; };
  for (let j = 0; j < nv; j += 1) for (let i = 0; i < nu; i += 1) {
    const f = face(i, j); if (!f) continue;
    const c = (di, dj) => {
      let x = 0; let y = 0; let z = 0;
      for (let b = -1; b <= 0; b += 1) for (let a = -1; a <= 0; a += 1) { const g = face(i + di + a, j + dj + b); if (g && V.dot(g, f) > 0.7) { x += g[0]; y += g[1]; z += g[2]; } }
      return [...at(i + di, j + dj), ...V.norm([x, y, z])];
    };
    const A = c(0, 0); const B = c(1, 0); const C = c(1, 1); const D = c(0, 1);
    out.push(...A, ...B, ...C, ...A, ...C, ...D);
  }
  return out;
}
const quad = (a, b, c, d, out) => { const n = V.norm(V.cross(V.sub(c, a), V.sub(d, b))); for (const v of [a, b, c, a, c, d]) out.push(...v, ...n); return out; };
/** Flat polygon (ear clipping); `map` lifts 2D points to 3D, `n` is the face normal. */
function poly(pts, map, n, out) {
  const area = pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0);
  const L = area > 0 ? pts.slice() : pts.slice().reverse();
  const cr = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  let guard = 0;
  while (L.length > 2 && guard < 4000) {
    let cut = false;
    for (let i = 0; i < L.length; i += 1) {
      guard += 1;
      const a = L[(i + L.length - 1) % L.length]; const b = L[i]; const c = L[(i + 1) % L.length];
      const k = cr(a, b, c);
      if (k < -1e-12) continue;
      if (k > 1e-12 && L.some((p) => p !== a && p !== b && p !== c && cr(a, b, p) > 1e-9 && cr(b, c, p) > 1e-9 && cr(c, a, p) > 1e-9)) continue;
      if (k > 1e-12) for (const v of [a, b, c]) out.push(...map(v), ...n);
      L.splice(i, 1); cut = true; break;
    }
    if (!cut) break;
  }
  return out;
}
function box(x0, x1, y0, y1, z0, z1, out = []) {
  const p = (x, y, z) => [x ? x1 : x0, y ? y1 : y0, z ? z1 : z0];
  quad(p(0, 0, 0), p(1, 0, 0), p(1, 0, 1), p(0, 0, 1), out); quad(p(1, 1, 0), p(0, 1, 0), p(0, 1, 1), p(1, 1, 1), out);
  quad(p(1, 0, 0), p(1, 1, 0), p(1, 1, 1), p(1, 0, 1), out); quad(p(0, 1, 0), p(0, 0, 0), p(0, 0, 1), p(0, 1, 1), out);
  quad(p(0, 0, 1), p(1, 0, 1), p(1, 1, 1), p(0, 1, 1), out); quad(p(0, 1, 0), p(1, 1, 0), p(1, 0, 0), p(0, 0, 0), out);
  return out;
}
/** Prism of a 2D polygon with a small bevel. */
function prism(pts, h, bevel, map, out = []) {
  const c = pts.reduce((s, p) => [s[0] + p[0] / pts.length, s[1] + p[1] / pts.length], [0, 0]);
  const inset = pts.map((p) => { const d = Math.hypot(p[0] - c[0], p[1] - c[1]); return [c[0] + (p[0] - c[0]) * (1 - bevel / d), c[1] + (p[1] - c[1]) * (1 - bevel / d)]; });
  const m = (p, z) => map([p[0], p[1], z]);
  const nrm = (a, b, cc) => V.norm(V.cross(V.sub(b, a), V.sub(cc, a)));
  for (let i = 0; i < pts.length; i += 1) {
    const j = (i + 1) % pts.length;
    quad(m(pts[i], bevel), m(pts[j], bevel), m(pts[j], h - bevel), m(pts[i], h - bevel), out);
    quad(m(pts[i], h - bevel), m(pts[j], h - bevel), m(inset[j], h), m(inset[i], h), out);
    quad(m(inset[i], 0), m(inset[j], 0), m(pts[j], bevel), m(pts[i], bevel), out);
  }
  poly(inset, (p) => m(p, h), nrm(m(inset[0], h), m(inset[1], h), m(inset[2], h)), out);
  poly(inset, (p) => m(p, 0), nrm(m(inset[2], 0), m(inset[1], 0), m(inset[0], 0)), out);
  return out;
}
const lathe = (prof, seg = 72, out = []) => surf(seg, prof.length - 1, (u, v, i, j) => { const a = u * TAU; const [r, z] = prof[j]; return [Math.cos(a) * r, Math.sin(a) * r, z]; }, out);

/** Flute cross-section: 1 on the land, dropping into the gullet and rising steeply to the cutting edge. */
function section(p, core, land) {
  if (p < land) return 1 - 0.025 * (p / land);
  const g = (p - land) / (1 - land);
  const u = g < 0.66 ? Math.cos((g / 0.66) * Math.PI / 2) ** 1.5 : ((g - 0.66) / 0.34) ** 1.6;
  return core + (0.975 + 0.025 * g - core) * u;
}
/** A fluted tool: envelope [radius, height, how much of the flute form], n flutes, twist per unit height. */
function fluted(env, n, twist, core, land, extraR, out = []) {
  const per = clamp(Math.round(150 / n), 12, 40);
  return surf(n * per, env.length - 1, (u, v, i, j) => {
    const [rho, z, mix] = env[j]; const a = u * TAU + twist * z; const s = section((u * n) % 1, core, land);
    let r = rho * (1 + (s - 1) * mix); if (extraR) r *= extraR(u, z);
    return [Math.cos(a) * r, Math.sin(a) * r, z + (z < 0.5 ? (1 - s) * 0.35 * rho * mix * Math.max(0, 1 - z * 2) : 0)];
  }, out);
}
/** Resamples an outline so long straight stretches carry enough rows for the helix. */
function dense(env, step) {
  const o = [env[0]];
  for (let i = 1; i < env.length; i += 1) {
    const a = env[i - 1]; const b = env[i]; const k = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let q = 1; q <= k; q += 1) o.push(a.map((v, m) => v + (b[m] - v) * (q / k)));
  }
  return o;
}

const hex = (h) => [1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2);
/** Coatings and workpieces wear their real colours. metal: 1 = bare metal, 0 = matte. */
const COAT = {
  UNCOATED: ['#c9ccd0', 0.2], TIN: ['#e2b04a', 0.22], TICN: ['#7d7f92', 0.24], TIALN: ['#5b4a63', 0.26], ALTIN: ['#4a4653', 0.26], ALCRN: ['#787d84', 0.3],
  ALTISIN: ['#b06a3c', 0.24], ZRN: ['#ddc888', 0.22], TIB2: ['#b4bac0', 0.18], DLC: ['#33363b', 0.12], DIAMOND: ['#55595e', 0.45],
};
function stockLook() {
  const m = MAT[S.material]; const t = (m.family + ' ' + m.name).toLowerCase(); const has = (...w) => w.some((x) => t.includes(x));
  if (has('brass')) return ['#dcb35c', 0.26, 1]; if (has('bronze')) return ['#c08a52', 0.28, 1]; if (has('copper')) return ['#d98a62', 0.24, 1];
  if (has('graphite')) return ['#3a3c3f', 0.6, 0.35]; if (has('plastic', 'acetal', 'nylon', 'peek', 'polymer', 'thermoplastic')) return ['#e9e7dd', 0.7, 0];
  if (has('composite', 'cfrp', 'fibre', 'fiber', 'carbon-fib')) return ['#2c2f31', 0.5, 0.2];
  if (has('alumin', 'magnes')) return ['#e6e9ec', 0.24, 1]; if (has('titan')) return ['#a8a39c', 0.32, 1];
  if (has('cast iron', 'iron')) return ['#83868a', 0.5, 0.85]; if (has('nickel', 'cobalt', 'superalloy')) return ['#b9b3a4', 0.3, 1];
  if (has('stainless')) return ['#cdd0d2', 0.2, 1]; if (has('harden', 'tool steel')) return ['#969ba3', 0.24, 1];
  return ['#b3b9bf', 0.3, 1];
}
const HOLDER = ['#2b2f33', 0.3, 0.9]; const STEEL = ['#d2d6da', 0.18, 1]; const INSERT = ['#d9a441', 0.24, 1];

// Each builder works in units of the tool (or workpiece) radius, returns parts, and names the dimensions to draw.
const BUILD = {
  mill(r) {
    const i = IN.mill; const R = i.diameter / 2; const T = MILL_TYPE[i.toolType]; const arbor = r.arborMounted; const parts = []; const n = clamp(i.flutes, 1, 24);
    const L = clamp((arbor ? R * 1.25 : (i.stickout || r.stickoutAuto)) / R, 0.9, 24); const ap = clamp(r.ap / R, 0.02, L); const ae = clamp(r.ae / R, 0.02, 2);
    const coat = T.indexable ? null : COAT[i.coating]; const hss = HSS_IDS.includes(i.toolMaterial); const type = i.toolType;
    const tip = type === 'CHAMFER' ? clamp((i.chamferTipDiameter || 0) / 2 / R, 0.04, 0.9) : 0; const tan = Math.tan((clamp(i.chamferAngle || 90, 20, 170) * Math.PI) / 360);
    const cr = type === 'BALL_END' ? 1 : type === 'CORNER_RADIUS' ? clamp(i.cornerRadius / R, 0.01, 1) : 0.015;
    // radius of the cutter at height z
    const rho = (z) => (type === 'CHAMFER' ? Math.min(1, tip + z * tan) : z < cr ? 1 - cr + Math.sqrt(Math.max(0, cr * cr - (cr - z) ** 2)) : 1);
    if (!T.indexable) {
      const fl = clamp((i.fluteLength || r.fluteLengthAuto) / R, 0.3, L - 0.1); const env = [[0.001, 0, 1]];
      if (type === 'CHAMFER') env.push([tip, 0, 1], [1, (1 - tip) / tan, 1]); else for (let k = 0; k <= 10; k += 1) { const a = (k / 10) * Math.PI / 2; env.push([1 - cr + cr * Math.sin(a), cr * (1 - Math.cos(a)), 1]); }
      const zf = Math.max(env[env.length - 1][1] + 0.05, fl); env.push([1, zf, 1], [1, Math.min(zf + 0.7, L), 0], [1, L + 0.4, 0]);
      const rough = type === 'ROUGHING_END'; const hel = Math.tan((clamp(i.helixDeg || 0, 0, 60) * Math.PI) / 180);
      parts.push({ v: fluted(dense(env, rough ? 0.05 : 0.13), n, hel, n <= 3 ? 0.5 : n <= 5 ? 0.6 : 0.72, n <= 3 ? 0.2 : 0.26, rough ? (u, z) => 1 - (z < zf ? 0.035 * (0.5 + 0.5 * Math.cos(z * 34)) : 0) : null), look: [coat[0], coat[1], 1], spin: 1, tool: 1 });
      if (hss && i.coating === 'UNCOATED') parts[0].look = ['#bdb8ae', 0.24, 1];
    } else {
      const disc = type === 'DISC'; const bh = disc ? ap : Math.min(L, arbor ? 1.25 : 1.15); const is = clamp((i.insertSize || r.insertSizeAuto || R * 0.4) / R, 0.12, 0.7); const w = disc ? Math.min(0.32, 2 / n) : Math.min(is, 3.4 / n);
      const bodyR = 0.95; const env = disc ? [[0.001, 0.02, 0], [0.4, 0.02, 0], [bodyR, 0.02, 1], [bodyR, bh - 0.02, 1], [0.42, bh - 0.02, 0], [0.42, L + 0.3, 0]]
        : [[0.001, 0.05, 0], [0.45, 0.05, 0], [bodyR - 0.04, 0.05, 1], [bodyR, 0.09, 1], [bodyR, Math.min(bh * 0.8, w * 1.7), 1], [bodyR, Math.min(bh, w * 1.7 + 0.12), 0], [arbor ? bodyR * 0.86 : bodyR, bh, 0], [arbor ? bodyR * 0.86 : bodyR, L + 0.3, 0]];
      parts.push({ v: fluted(dense(env, 0.12), n, 0.1, disc ? 0.8 : 0.66, 0.5), look: ['#6d7378', 0.34, 1], spin: 1, tool: 1 });
      const ins = []; const lead = ((r.leadAngleDeg || 90) * Math.PI) / 180; const round = type === 'ROUND_INSERT'; const h = disc ? ap : w;
      for (let k = 0; k < n; k += 1) {
        const a = (k / n) * TAU + 0.02; const c = Math.cos(a); const s = Math.sin(a); let pts;
        if (round) pts = Array.from({ length: 22 }, (_, q) => [1 - w / 2 + Math.cos((q / 22) * TAU) * w / 2, w / 2 + Math.sin((q / 22) * TAU) * w / 2]);
        else if (disc) pts = [[1 - w * 0.8, 0], [1, 0], [1, h], [1 - w * 0.8, h]];
        else { const q = Math.min(lead, Math.PI / 2); const cc = Math.cos(q); const ss = Math.sin(q); const x0 = 1 - cc * w; pts = [[x0, 0], [1, ss * w], [1 - ss * w, ss * w + cc * w], [x0 - ss * w, cc * w]]; }
        const th = clamp(w * 0.3, 0.05, 0.16);
        prism(pts, th, 0.012, ([x, z, t]) => { const y = -t * 0.85 + th * 0.15; return [c * x - s * y, s * x + c * y, z]; }, ins);
      }
      parts.push({ v: ins, look: hss ? STEEL : i.toolMaterial === 'CERAMIC' ? ['#ece9e0', 0.5, 0.1] : INSERT, spin: 1, tool: 1 });
    }
    const hr = arbor ? 0.92 : Math.max(1.55, 1.25 + 0.3); const hz = L;
    parts.push({ v: lathe([[arbor ? 0.8 : 1.02, hz], [hr - 0.12, hz], [hr, hz + 0.14], [hr, hz + 1.1], [hr - 0.06, hz + 1.16], [hr - 0.06, hz + 1.3], [hr + 0.1, hz + 1.4], [hr + 0.25, hz + 16]]), look: HOLDER, spin: 1, tool: 1 });
    // Stock, in a frame where the feed runs toward +x; climb milling mirrors it so the cutter turns clockwise.
    const sx = i.climb ? -1 : 1; const rt = Math.max(0.05, rho(ap)); const slot = ae > 1.95; const yE = rt - Math.min(ae, 2 * rt * 0.9999); const X = 3.1; const Y = Math.max(2.5, yE + 1.5); const base = arbor ? -0.6 : -0.9; const yF = slot ? -1.35 : -2.1;
    const f0 = (q) => Math.asin(clamp(yE / q, -1, 1)); const wall = []; const nA = 44; const m = ([x, y, z]) => [sx * x, y, z];
    const nz = type === 'BALL_END' || type === 'CORNER_RADIUS' || type === 'CHAMFER' ? 14 : 2;
    const wp = (u, z) => { const q = Math.max(0.03, rho(z)); const a0 = f0(q); if (u <= 0.8) { const a = a0 + (u / 0.8) * (Math.PI / 2 - a0); return [q * Math.cos(a), q * Math.sin(a), z]; } return [-X * ((u - 0.8) / 0.2), q, z]; };
    surf(nA, nz, (u, v) => m(wp(u, v * ap)), wall);
    const top = []; const out = [[X, yE]]; for (let k = 0; k <= nA; k += 1) { const p = wp(k / nA, ap); out.push([p[0], p[1]]); } out.push([-X, Y], [X, Y]);
    poly(out, (p) => m([p[0], p[1], ap]), [0, 0, 1], top);
    const side = []; const xs = rt * Math.cos(f0(rt));
    if (!slot) quad(m([xs, yE, 0]), m([X, yE, 0]), m([X, yE, ap]), m([xs, yE, ap]), side);
    quad(m([X, yE, 0]), m([X, Y, 0]), m([X, Y, ap]), m([X, yE, ap]), side); quad(m([-X, rt, 0]), m([-X, Y, 0]), m([-X, Y, ap]), m([-X, rt, ap]), side); quad([-X, Y, base], [X, Y, base], [X, Y, ap], [-X, Y, ap], side);
    if (slot) box(-X, X, yF, -1, 0, ap, side);
    const look = stockLook(); const slab = []; const floor = [];
    quad([-X, yF, base], [X, yF, base], [X, yF, 0], [-X, yF, 0], slab); quad([X, yF, base], [X, Y, base], [X, Y, 0], [X, yF, 0], slab); quad([-X, Y, base], [-X, yF, base], [-X, yF, 0], [-X, Y, 0], slab);
    quad([-X, yF, 0], [X, yF, 0], [X, Y, 0], [-X, Y, 0], floor);
    parts.push({ v: wall, look, kind: 3 }, { v: top, look, kind: 1 }, { v: side, look, kind: 0 }, { v: slab, look, kind: 0 }, { v: floor, look, kind: 2 });
    const xd = 2.2;
    return {
      parts, marks: [sx, Math.max(0.1, Math.min(ae, 2)), 1], shadow: [1, 0, L], centre: [0, 0.25, Math.min(L * 0.46, 7)], size: Math.max(3.4, L * 0.56 + 0.95),
      dims: {
        ap: [m([X, slot ? 1 : yE, 0]), m([X, slot ? 1 : yE, ap])], ae: [m([xd, yE, ap]), m([xd, rt, ap])],
        stickout: [[sx * -1.25, -0.6, 0], [sx * -1.25, -0.6, L]], diameter: [[-1, 0, Math.min(L * 0.72, L - 0.3)], [1, 0, Math.min(L * 0.72, L - 0.3)]],
        flutes: [[sx * -0.5, -0.86, Math.min(L * 0.36, 1.6)]], cornerRadius: [[sx * -0.9, -0.3, cr * 0.4]], chamferAngle: [[sx * -0.6, -0.4, 0.5]],
      },
    };
  },

  /** Block cut in half through a hole whose radius is bore(angle, depth). */
  sectioned(bore, depth, tipZ, bottom, X, steps) {
    const face = []; const wall = []; const top = []; const side = []; const Y = 1.9;
    surf(56, steps, (u, v) => { const a = u * Math.PI; const z = -v * depth; const q = bore(a, z); return [Math.cos(a) * q, Math.sin(a) * q, z]; }, wall);
    if (tipZ != null) surf(56, 6, (u, v) => { const a = u * Math.PI; const q = bore(a, -depth) * (1 - v); return [Math.cos(a) * q, Math.sin(a) * q, -depth + (tipZ + depth) * v]; }, wall);
    for (const s of [1, -1]) {
      const pts = [[s * X, 0]]; for (let k = 0; k <= steps; k += 1) { const z = -(k / steps) * depth; pts.push([s * bore(s > 0 ? 0 : Math.PI, z), z]); }
      if (tipZ != null) pts.push([0, tipZ], [0, bottom]); pts.push([s * X, bottom]);
      poly(pts, (p) => [p[0], 0, p[1]], [0, -1, 0], face);
    }
    const ring = [[X, 0]]; for (let k = 0; k <= 40; k += 1) { const a = (k / 40) * Math.PI; const q = bore(a, 0); ring.push([Math.cos(a) * q, Math.sin(a) * q]); } ring.push([-X, 0], [-X, Y], [X, Y]);
    poly(ring, (p) => [p[0], p[1], 0], [0, 0, 1], top);
    quad([X, 0, bottom], [X, Y, bottom], [X, Y, 0], [X, 0, 0], side); quad([-X, Y, bottom], [-X, 0, bottom], [-X, 0, 0], [-X, Y, 0], side);
    const look = stockLook(); return [{ v: face, look, kind: 4 }, { v: wall, look, kind: 3 }, { v: top, look, kind: 1 }, { v: side, look, kind: 0 }];
  },
  drill() {
    const i = IN.drill; const R = i.diameter / 2; const type = i.drillType; const ang = { HSS_TWIST: 118, COBALT_SPLIT: 135, SPOT: 90 }[type] || 140; const flat = type === 'INDEXABLE'; const ream = type === 'REAMER';
    const d = clamp(i.depth / R, 0.2, 30); const pt = flat ? 0.08 : ream ? 0.12 : 1 / Math.tan((ang * Math.PI) / 360); const L = d + 1.5; const X = 2.7; const pre = clamp((i.preHoleDiameter || 0) / 2 / R, 0, 0.98);
    const env = [[0.001, -pt, 1], [ream ? 0.85 : 1, ream ? -0.12 : 0, 1], [1, 0.02, 1], [1, L - 0.6, 1], [1, L, 0], [1, L + 0.5, 0]].map(([a, z, m]) => [a, z - d, m]);
    const n = ream ? clamp(i.flutes, 2, 12) : 2; const coat = flat ? ['#6d7378', 0.34] : COAT[i.coating];
    const tool = surf(n * (ream ? 22 : 64), dense(env, 0.14).length - 1, ((E) => (u, v, a, j) => { const [rho, z, m] = E[j]; const th = u * TAU + (ream ? 0.05 : flat ? 0.18 : 0.62) * (z + d); const s = section((u * n) % 1, ream ? 0.76 : 0.3, ream ? 0.5 : 0.34); const q = rho * (1 + (s - 1) * m) * 0.985; return [Math.cos(th) * q, Math.sin(th) * q, z]; })(dense(env, 0.14)));
    const parts = [{ v: tool, look: [coat[0], coat[1], 1], spin: 1, tool: 1 }, { v: lathe([[1.02, L - d], [1.5, L - d], [1.62, L - d + 0.14], [1.62, L - d + 1.3], [1.75, L - d + 1.4], [1.85, L - d + 16]]), look: HOLDER, spin: 1, tool: 1 }];
    if (flat) { const ins = []; for (const s of [0, Math.PI]) prism([[s ? 0.02 : 0.42, 0], [s ? 0.6 : 1, 0], [s ? 0.6 : 1, 0.5], [s ? 0.02 : 0.42, 0.5]], 0.12, 0.015, ([x, z, t]) => [Math.cos(s) * x, (s ? -1 : 1) * -(t - 0.02), z - d - 0.08], ins); parts.push({ v: ins, look: INSERT, spin: 1, tool: 1 }); }
    const bottom = -(d + pt + (pre ? 0 : 0.8)); parts.push(...BUILD.sectioned(() => 1, d, -d - pt, -(d + pt + 0.8), X, 2));
    return { parts, marks: [1, 1, 0], shadow: [0, 0, 0], centre: [0, 0, 0.8 - d / 2], size: Math.max(2.6, d * 0.52 + 1.7), dims: { diameter: [[-1, -0.2, 0.8], [1, -0.2, 0.8]], depth: [[1.55, 0, 0], [1.55, 0, -d]], preHoleDiameter: [[-0.4, -0.5, -d]], z: bottom } };
  },
  tap(r) {
    const i = IN.tap; const t = r.thread; const R = t.major / 2; const P = t.pitch / R; const d = clamp(i.threadDepth / R, P * 2, 14); const rd = clamp(r.drill / 2 / R, 0.4, 0.995); const root = 1 - 0.61 * P * 2 * 0.5 * 1.02;
    const wave = (a, z) => { const q = z / P - a / TAU; const f = q - Math.floor(q); return clamp(1.18 * (1 - 2 * Math.abs(f - 0.5)) - 0.1, 0, 1); };
    const bore = (a, z) => Math.max(rd, root + (1 - root) * wave(a, z)); const rows = clamp(Math.round((d / P) * 10), 30, 260);
    const lift = -d * 0.42; const Lt = Math.min(d * 0.75 + 1, 6); const n = clamp(i.flutes, 1, 6); const form = i.tapType === 'FORM'; const spiral = i.tapType === 'SPIRAL_FLUTE' ? 0.75 : i.tapType === 'SPIRAL_POINT' ? -0.04 : 0; const coat = COAT[i.coating];
    const lead = { TAPER: 8, PLUG: 4, SEMI_BOTTOMING: 2.5, BOTTOMING: 1.5 }[i.chamfer] || 3; const nz = clamp(Math.round((Lt / P) * 9), 40, 220);
    const tool = surf(n * 34, nz + 14, (u, v, a, j) => {
      const z = j <= nz ? (j / nz) * Lt : Lt + ((j - nz) / 14) * 2.2; const th = u * TAU + spiral * z; const s = section((u * n) % 1, form ? 0.93 : 0.5, 0.52); const k = j <= nz ? 1 : Math.max(0, 1 - (j - nz) / 7);
      const cut = Math.min(1, 0.55 + 0.45 * (z / (lead * P))); let q = j <= nz ? Math.min(root + (1 - root) * wave(th, z + lift), root + (1 - root) * cut) : 0.86; if (z < 0.08) q *= 0.6 + z * 5; q *= 1 + (s - 1) * k * (form ? 0.6 : 1);
      if (j === 0) q = 0.001; return [Math.cos(th) * q * 0.965, Math.sin(th) * q * 0.965, z + lift];
    });
    const hz = lift + Lt + 2.1;
    const parts = [{ v: tool, look: [coat[0], coat[1], 1], spin: 1, tool: 1 }, { v: lathe([[0.88, hz], [1.35, hz], [1.45, hz + 0.12], [1.45, hz + 1.2], [1.6, hz + 1.3], [1.7, hz + 16]]), look: HOLDER, spin: 1, tool: 1 }];
    const pt = i.blindHole ? 0.35 : null; const deep = d + (i.blindHole ? 0.7 : 0); const bore2 = (a, z) => (z < -d ? rd : bore(a, z));
    parts.push(...BUILD.sectioned(bore2, deep, pt == null ? null : -deep - pt, i.blindHole ? -(deep + pt + 0.6) : -d, 2.5, rows));
    return { parts, marks: [1, 1, 0], shadow: [0, 0, 0], centre: [0, 0, 0.7 - d / 2], size: Math.max(2.4, d * 0.5 + 1.7), dims: { threadDepth: [[1.5, 0, 0], [1.5, 0, -d]], drillDiameter: [[-rd, 0, -d * 0.82], [rd, 0, -d * 0.82]] } };
  },
  turn(r) {
    const i = IN.turn; const R = i.diameter / 2; const ap = clamp(r.ap / R, 0.012, 0.9); const L = clamp(i.lengthOfCut / R, 0.6, 6); const parts = []; const xt = L * 0.42; const x0 = -0.5; const q = 1 - ap; const look = stockLook();
    const about = (prof, seg = 90) => surf(seg, prof.length - 1, (u, v, a, j) => { const th = u * TAU; const [rr, x] = prof[j]; return [x, Math.cos(th) * rr, -Math.sin(th) * rr]; });
    parts.push({ v: about([[1, x0 - 0.4], [1, xt - 0.02], [q, xt]]), look, spin: 2, kind: 0 }, { v: about([[q, xt], [q, L - 0.05], [q - 0.05, L]]), look, spin: 2, kind: 5 }, { v: about([[q - 0.05, L], [0.001, L]]), look, spin: 2, kind: 6 });
    const cx = x0 - 0.35; parts.push({ v: about([[0.4, cx], [1.95, cx], [2.05, cx - 0.1], [2.05, cx - 1.1], [1.95, cx - 1.2], [0.001, cx - 1.2]]), look: ['#8b9196', 0.3, 1], spin: 2 });
    const jaws = []; for (let k = 0; k < 3; k += 1) { const a = (k / 3) * TAU + 0.5; const c = Math.cos(a); const s = Math.sin(a); for (const [r0, r1, x] of [[1.0, 1.42, cx + 0.62], [1.42, 1.85, cx + 0.34]]) { const b = box(cx - 0.02, x, r0, r1, -0.27, 0.27); for (let v = 0; v < b.length; v += 6) { for (const o of [0, 3]) { const y = b[v + o + 1]; const z = b[v + o + 2]; b[v + o + 1] = c * y - s * z; b[v + o + 2] = s * y + c * z; } jaws.push(...b.slice(v, v + 6)); } } }
    parts.push({ v: jaws, look: ['#5d6368', 0.32, 1], spin: 2 });
    // 80° insert, tip on the finished diameter, on the operator's side.
    const ea = ((i.enteringAngle || 95) * Math.PI) / 180; const s = 0.62; const dir = (a) => [Math.cos(a), Math.sin(a)]; const e1 = dir(-Math.PI + ea + Math.PI / 2 - Math.PI / 2 + 0); const a1 = Math.PI + ea; const u1 = [Math.cos(a1) * -1 * -1, Math.sin(a1)]; const a2 = a1 + (80 * Math.PI) / 180; const u2 = dir(a2); void e1;
    const tip = [xt, -q]; const pts = [tip, [tip[0] + u1[0] * s, tip[1] + u1[1] * s], [tip[0] + (u1[0] + u2[0]) * s, tip[1] + (u1[1] + u2[1]) * s], [tip[0] + u2[0] * s, tip[1] + u2[1] * s]];
    parts.push({ v: prism(pts, 0.17, 0.02, ([x, y, z]) => [x, y, z - 0.17]), look: i.grade.includes('CERAMIC') ? ['#ece9e0', 0.5, 0.1] : INSERT, tool: 1 });
    parts.push({ v: box(xt + 0.1, xt + 0.98, -q - 2.1, -q - 0.3, -0.72, -0.18), look: HOLDER, tool: 1 }, { v: lathe([[0.001, 0.05], [0.1, 0.05], [0.13, 0.02], [0.13, 0], [0.13, -0.05]], 24).map((v, k) => (k % 6 === 0 ? v + (pts[0][0] + pts[2][0]) / 2 : k % 6 === 1 ? v + (pts[0][1] + pts[2][1]) / 2 : v)), look: STEEL, tool: 1 });
    return { parts, marks: [1, 1, 0], shadow: [0, 0, 0], centre: [(L + cx - 0.6) / 2, -0.3, -0.15], size: Math.max(2.9, (L + 2.6) * 0.46), wide: (L + 3) * 0.62, yaw: 0.5, pitch: 0.36,
      dims: { diameter: [[x0 + 0.42, 0, -1], [x0 + 0.42, 0, 1]], lengthOfCut: [[x0, 0, 1.22], [L, 0, 1.22]], ap: [[Math.min(L, xt + 1.25), -q, 0.02], [Math.min(L, xt + 1.25), -1, 0.02]], feed: [[xt, -q, 0]] } };
  },
};

const VS = `#version 300 es
in vec3 p; in vec3 n; uniform mat4 vp; uniform mat3 rot; out vec3 wp; out vec3 wn; out vec3 op;
void main(){ op=p; wp=rot*p; wn=rot*n; gl_Position=vp*vec4(wp,1.); }`;
const FS = `#version 300 es
precision highp float; in vec3 wp; in vec3 wn; in vec3 op; out vec4 o;
uniform vec3 eye, col, marks, shadow, sky, ground; uniform float rough, metal, kind, tool, day; 
float slab(vec3 r, vec3 d, vec3 u, vec2 s, float b){ float k=dot(r,d); if(k<=0.) return 0.; vec3 v=cross(d,u); vec2 q=vec2(dot(r,v),dot(r,u))/k; vec2 e=smoothstep(s+b,s-b,abs(q)); return e.x*e.y; }
vec3 env(vec3 r, float b){
  vec3 c=mix(ground,sky,smoothstep(-.55-b,.65+b,r.z));
  c+=vec3(1.,.985,.95)*2.6*slab(r,normalize(vec3(-.55,-.45,.75)),normalize(vec3(.5,.35,.6)),vec2(.42,.8),.06+b);
  c+=vec3(.9,.96,1.)*1.7*slab(r,normalize(vec3(.95,-.3,.28)),normalize(vec3(-.2,.0,1.)),vec2(.16,1.1),.05+b);
  c+=vec3(1.)*.75*slab(r,normalize(vec3(-.95,.2,.2)),normalize(vec3(.2,.0,1.)),vec2(.1,1.),.05+b);
  c+=vec3(.97,1.,.98)*1.05*slab(r,normalize(vec3(.1,.75,.62)),normalize(vec3(0.,.6,.7)),vec2(1.3,.55),.28+b);
  return c; }
float hash(float x){ return fract(sin(x*127.1)*43758.5); }
float line(float x){ float i=floor(x), f=fract(x); return mix(hash(i),hash(i+1.),f*f*(3.-2.*f))-.5; }
void main(){
  vec3 N=normalize(wn), E=normalize(eye-wp); if(dot(N,E)<0.) N=-N; float ro=rough, ao=1.; vec3 base=col;
  if(kind>.5 && kind<1.5){ float a=1.-smoothstep(.2,1.,fwidth(wp.y*60.)); N=normalize(N+vec3(0,line(wp.y*60.)*.10*a+line(wp.y*17.)*.05,0)); ro+=.06; }
  if(kind>1.5 && kind<2.5){ float y=1.-mod(1.-wp.y,marks.y); float s=sqrt(max(.02,1.-y*y)); float x=wp.x*marks.x; float ph=(x-s)*5.5; float a=1.-smoothstep(.25,1.2,fwidth(ph)); vec2 g=vec2(marks.x,y/s); N=normalize(N+vec3(g*sin(ph*6.283)*.13*a/(1.+length(g)*.3),0)); }
  if(kind>2.5 && kind<3.5){ ro+=.03; }
  if(kind>3.5 && kind<4.5){ float h=(wp.x+wp.z)*4.2; float w=fwidth(h); float l=1.-smoothstep(.05,.05+w*1.2,abs(fract(h)-.5)); base*=1.-.42*l*(1.-smoothstep(.3,.9,w)); ro+=.18; }
  if(kind>4.5 && kind<5.5){ float ph=op.x*13.; float a=1.-smoothstep(.25,1.,fwidth(ph)); N=normalize(N+vec3(sin(ph*6.283)*.16*a,0,0)); }
  if(kind>5.5){ float ph=length(op.yz)*20.; float a=1.-smoothstep(.25,1.,fwidth(ph)); vec2 d=normalize(wp.yz+1e-5); N=normalize(N+vec3(0,d*sin(ph*6.283)*.08*a)); }
  vec3 L=normalize(vec3(-.55,-.45,.75)); float sh=1.;
  if(shadow.x>.5 && tool<.5){ vec2 l=normalize(L.xy), c=-wp.xy; float t=dot(c,l); float d=abs(c.x*l.y-c.y*l.x); float z=wp.z+t*L.z/length(L.xy); if(t>0.) sh=1.-(1.-smoothstep(.7,1.3+t*.05,d))*smoothstep(shadow.y-.3,shadow.y+.3,z)*(1.-smoothstep(4.,9.,t)); ao*=mix(.42,1.,smoothstep(0.,.75,length(wp.xy)-1.+max(0.,wp.z)*.2)); }
  if(tool>.5 && shadow.x>.5) ao*=mix(.6,1.,smoothstep(0.,1.4,wp.z));
  vec3 r=normalize(reflect(-E,N)+(tool>.5?vec3(0):wp*vec3(.07,.07,.02))); float f=pow(1.-max(dot(N,E),0.),5.); vec3 F=mix(vec3(.05),base,metal); F+=(1.-F)*f*(1.-ro)*.7;
  vec3 spec=env(r,ro*.9)*F; spec=mix(spec, spec*.55+base*env(N,.9)*.35*metal, ro); 
  vec3 diff=base*(env(N,.95)*.55+max(dot(N,L),0.)*.8*sh)*(1.-metal*.86);
  vec3 c=(spec*mix(.5,1.,sh)+diff)*ao; c=c*mix(1.32,1.12,tool); c=c/(1.+max(max(c.r,c.g),c.b)*.28); o=vec4(pow(c,vec3(1./2.2)),1.); }`;

const Scene = (() => {
  const canvas = document.createElement('canvas'); canvas.className = 'gl'; canvas.setAttribute('role', 'img');
  let gl; let U = {}; let prog; let parts = []; let model = null; let buffers = [];
  const cam = { yaw: -0.5, pitch: 0.42, c: null, d: 0 }; const goal = { c: [0, 0, 0], d: 10 }; let raf = 0; let last = 0; let drag = null;
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  function init() {
    gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true }); if (!gl) return false;
    const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
    prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.bindAttribLocation(prog, 0, 'p'); gl.bindAttribLocation(prog, 1, 'n'); gl.linkProgram(prog); gl.useProgram(prog);
    for (const k of ['vp', 'rot', 'eye', 'col', 'marks', 'shadow', 'sky', 'ground', 'rough', 'metal', 'kind', 'tool', 'day']) U[k] = gl.getUniformLocation(prog, k);
    gl.enable(gl.DEPTH_TEST); return true;
  }
  let ok = null; let tabSeen = '';
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); ok = null; });
  canvas.addEventListener('webglcontextrestored', () => { buffers = []; ok = init(); if (model) set(model); });
  canvas.addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => { if (!drag) return; cam.yaw = clamp(cam.yaw - (e.clientX - drag[0]) * 0.006, -1.35, 1.1); cam.pitch = clamp(cam.pitch + (e.clientY - drag[1]) * 0.005, 0.08, 1.2); drag = [e.clientX, e.clientY]; kick(); });
  for (const ev of ['pointerup', 'pointercancel']) canvas.addEventListener(ev, () => { drag = null; });
  function set(m) {
    if (tabSeen !== S.tab) { tabSeen = S.tab; cam.yaw = m.yaw ?? -0.5; cam.pitch = m.pitch ?? 0.42; cam.c = null; }
    model = m; if (ok == null) ok = init(); if (!ok) { document.body.classList.add('no-gl'); return; }
    for (const b of buffers) { gl.deleteBuffer(b.b); gl.deleteVertexArray(b.a); }
    buffers = m.parts.map((q) => { const a = gl.createVertexArray(); gl.bindVertexArray(a); const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(q.v), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12); return { a, b, n: q.v.length / 6 }; });
    parts = m.parts; kick();
  }
  let view = null;
  function layout() {
    const w = canvas.clientWidth || 1; const h = canvas.clientHeight || 1; const css = getComputedStyle(canvas.parentElement); const px = (n) => parseFloat(css.getPropertyValue(n)) || 0;
    const t = px('--in-t'); const b = px('--in-b'); const sd = px('--in-s'); const rw = Math.max(60, w - 2 * sd); const rh = Math.max(60, h - t - b);
    const fov = 0.42; const f = 1 / Math.tan(fov / 2); // focal length in half-heights of the free area
    goal.c = model.centre; goal.d = Math.max(model.size, (model.wide || model.size * 0.92) * (rh / rw)) * f * 1.06; return { w, h, t, b, rh, f };
  }
  function matrices() {
    const { w, h, t, b, rh, f } = layout();
    const { yaw, pitch, d, c } = cam;
    const dir = [Math.sin(yaw) * Math.cos(pitch), -Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch)]; const eye = [c[0] + dir[0] * d, c[1] + dir[1] * d, c[2] + dir[2] * d];
    const z = dir; const x = V.norm(V.cross([0, 0, 1], z)); const y = V.cross(z, x); const fx = (f * rh) / w; const fy = (f * rh) / h; const ox = 0; const oy = (b - t) / h; const zn = 0.5; const zf = d + 60;
    const row = (v) => [v[0], v[1], v[2], -V.dot(v, eye)]; const X = row(x); const Y = row(y); const Z = row(z); const a = -(zf + zn) / (zf - zn); const e = (-2 * zf * zn) / (zf - zn); const m = [];
    for (let i = 0; i < 4; i += 1) { const wv = -Z[i]; m.push(fx * X[i] + ox * wv, fy * Y[i] + oy * wv, a * Z[i] + (i === 3 ? e : 0), wv); }
    return { m, eye, w, h };
  }
  function project(p) { const m = view.m; const q = [0, 1, 2, 3].map((r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]); return [((q[0] / q[3]) * 0.5 + 0.5) * view.w, (0.5 - (q[1] / q[3]) * 0.5) * view.h]; }
  function frame(now) {
    raf = 0; const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now; if (!canvas.isConnected || !model || !ok) return;
    layout(); if (!cam.c) { cam.c = goal.c.slice(); cam.d = goal.d; }
    const k = still() ? 1 : 1 - Math.exp(-dt * 7); let busy = false;
    for (let i = 0; i < 3; i += 1) { const e = goal.c[i] - cam.c[i]; cam.c[i] += e * k; if (Math.abs(e) > 0.003) busy = true; }
    const e = goal.d - cam.d; cam.d += e * k; if (Math.abs(e) > 0.01) busy = true;
    view = matrices(); const dpr = Math.min(2, window.devicePixelRatio || 1); const W = Math.round(view.w * dpr); const H = Math.round(view.h * dpr); if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.useProgram(prog);
    const cs = getComputedStyle(document.documentElement); const c3 = (n) => hex(cs.getPropertyValue(n).trim()); gl.uniform3fv(U.sky, c3('--env-sky')); gl.uniform3fv(U.ground, c3('--env-ground'));
    gl.uniformMatrix4fv(U.vp, false, view.m); gl.uniform3fv(U.eye, view.eye); gl.uniform3fv(U.marks, model.marks); gl.uniform3fv(U.shadow, model.shadow);
    parts.forEach((q, i) => {
      gl.uniformMatrix3fv(U.rot, false, [1, 0, 0, 0, 1, 0, 0, 0, 1]);
      gl.uniform3fv(U.col, hex(q.look[0])); gl.uniform1f(U.rough, q.look[1]); gl.uniform1f(U.metal, q.look[2]); gl.uniform1f(U.kind, q.kind || 0); gl.uniform1f(U.tool, q.tool || 0); gl.bindVertexArray(buffers[i].a); gl.drawArrays(gl.TRIANGLES, 0, buffers[i].n);
    });
    drawDims(); if (busy) kick();
  }
  /** One still picture of a tool, taken with the same renderer. */
  function snap(m, w, h) {
    if (ok == null) ok = init(); if (!ok) return '';
    const tools = m.parts.filter((q) => q.tool); const f = 1 / Math.tan(0.21); let lo = 1e9; let rad = 0; for (const q of tools) if (q.look !== HOLDER) for (let i = 0; i < q.v.length; i += 6) { lo = Math.min(lo, q.v[i + 2]); rad = Math.max(rad, Math.abs(q.v[i])); }
    const half = 1.65 * rad; const c = [0, 0, lo + half * 0.72]; const d = half * f; const dir = [Math.sin(-0.5) * Math.cos(0.3), -Math.cos(-0.5) * Math.cos(0.3), Math.sin(0.3)]; const eye = c.map((v, i) => v + dir[i] * d);
    canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.useProgram(prog);
    const x = V.norm(V.cross([0, 0, 1], dir)); const y = V.cross(dir, x); const row = (v) => [v[0], v[1], v[2], -V.dot(v, eye)]; const X = row(x); const Y = row(y); const Z = row(dir); const zn = 0.5; const zf = d + 60; const a = -(zf + zn) / (zf - zn); const e = (-2 * zf * zn) / (zf - zn); const vp = [];
    for (let i = 0; i < 4; i += 1) vp.push((f * h / w) * X[i], f * Y[i], a * Z[i] + (i === 3 ? e : 0), -Z[i]);
    gl.uniformMatrix4fv(U.vp, false, vp); gl.uniformMatrix3fv(U.rot, false, [1, 0, 0, 0, 1, 0, 0, 0, 1]); gl.uniform3fv(U.eye, eye); gl.uniform3fv(U.marks, m.marks); gl.uniform3fv(U.shadow, [0, 0, 0]); gl.uniform3fv(U.sky, hex('#b4babf')); gl.uniform3fv(U.ground, hex('#53585c'));
    for (const q of tools) {
      const va = gl.createVertexArray(); gl.bindVertexArray(va); const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(q.v), gl.STREAM_DRAW); gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
      gl.uniform3fv(U.col, hex(q.look[0])); gl.uniform1f(U.rough, q.look[1]); gl.uniform1f(U.metal, q.look[2]); gl.uniform1f(U.kind, 0); gl.uniform1f(U.tool, 1); gl.drawArrays(gl.TRIANGLES, 0, q.v.length / 6); gl.deleteBuffer(b); gl.deleteVertexArray(va);
    }
    const url = canvas.toDataURL(); kick(); return url;
  }
  function kick() { if (!raf) raf = requestAnimationFrame(frame); }
  /** Dimension lines from the real geometry to the input that sets them; inputs sit in a column on each side. */
  function drawDims() {
    const svg = document.getElementById('dimlines'); if (!svg) return; const st = canvas.parentElement; const css = getComputedStyle(st); const t0 = parseFloat(css.getPropertyValue('--in-t')) || 0; const b0 = parseFloat(css.getPropertyValue('--in-b')) || 0; const cols = { l: [], r: [] };
    for (const el of st.querySelectorAll('[data-dim]')) { const d = model.dims[el.dataset.dim]; if (!d) { el.style.visibility = 'hidden'; continue; } el.style.visibility = ''; const P = d.map(project); const mid = P.length > 1 ? [(P[0][0] + P[1][0]) / 2, (P[0][1] + P[1][1]) / 2] : P[0]; cols[el.dataset.side].push({ el, P, mid }); }
    let s = ''; const f = (v) => v.toFixed(1);
    for (const [side, list] of Object.entries(cols)) {
      list.sort((a, b) => a.mid[1] - b.mid[1]); const gap = 10; const hs = list.map((q) => q.el.offsetHeight); const lo = t0 + 4; const hi = view.h - b0 - 6; let y = lo;
      list.forEach((q, i) => { q.y = Math.max(y, q.mid[1] - hs[i] / 2); y = q.y + hs[i] + gap; }); let lim = hi; for (let i = list.length - 1; i >= 0; i -= 1) { list[i].y = Math.max(lo, Math.min(list[i].y, lim - hs[i])); lim = list[i].y - gap; }
      list.forEach((q, i) => {
        q.el.style.transform = `translateY(${f(q.y)}px)`; const w = q.el.offsetWidth; const x = side === 'l' ? q.el.offsetLeft + w : q.el.offsetLeft; const ly = q.y + hs[i] - 1; const [a, b] = q.P; const on = q.el.classList.contains('on') ? ' on' : '';
        s += `<path class="lead${on}" d="M${f(q.el.offsetLeft)} ${f(ly)}h${f(w)}M${f(x)} ${f(ly)}L${f(q.mid[0])} ${f(q.mid[1])}"/>`;
        if (b) { const dx = b[0] - a[0]; const dy = b[1] - a[1]; const l = Math.hypot(dx, dy) || 1; const ux = (-dy / l) * 5; const uy = (dx / l) * 5; s += `<path class="dimline${on}" d="M${f(a[0])} ${f(a[1])}L${f(b[0])} ${f(b[1])}M${f(a[0] - ux)} ${f(a[1] - uy)}l${f(2 * ux)} ${f(2 * uy)}M${f(b[0] - ux)} ${f(b[1] - uy)}l${f(2 * ux)} ${f(2 * uy)}"/>`; } else s += `<circle class="dot${on}" cx="${f(a[0])}" cy="${f(a[1])}" r="3"/>`;
      });
    }
    svg.innerHTML = s;
  }
  new ResizeObserver(() => kick()).observe(canvas);
  return { canvas, set, kick, snap };
})();
// ------------------------------------------------------------------------------ calculator page: control panel, readouts, 3D view
/** Dimensions named on the drawing: [side, key, short name]. The values are edited in the panel; the tag jumps there. */
const DIMS = {
  mill() { const i = IN.mill; const T = MILL_TYPE[i.toolType]; const cut = i.climb ? 'l' : 'r'; const body = i.climb ? 'r' : 'l';
    return [[body, 'diameter', 'Diameter'], T.arborMounted || (lastResult && lastResult.arborMounted) ? null : [body, 'stickout', 'Stick-out'], [cut, 'ae', 'Width of cut'], [cut, 'ap', 'Depth of cut']]; },
  drill: () => [['l', 'diameter', 'Diameter'], ['r', 'depth', 'Hole depth']],
  tap: () => [['l', 'drillDiameter', 'Drill Ø'], ['r', 'threadDepth', 'Thread depth']],
  turn: () => [['l', 'diameter', 'Diameter'], ['r', 'lengthOfCut', 'Length of cut'], ['r', 'ap', 'Depth of cut']],
};
const tagHtml = () => DIMS[S.tab]().filter(Boolean).map(([side, key, name]) => `<button class="dim" data-dim="${key}" data-side="${side}" data-focus="${S.tab}.${key}"><span>${esc(name)}</span><b></b></button>`).join('');
function updateTags() {
  document.querySelectorAll('.dim').forEach((d) => {
    const inp = document.querySelector(`.panel [data-num="${d.dataset.focus}"]`); if (!inp) return;
    const unit = inp.parentElement.querySelector('em'); d.querySelector('b').textContent = `${inp.value || inp.placeholder.replace('auto', '').trim()} ${unit ? unit.textContent : ''}`.trim();
  });
}
function insets() {
  const st = document.querySelector('.stage'); if (!st) return; const phone = innerWidth <= 1000;
  st.style.setProperty('--in-t', '14px'); st.style.setProperty('--in-b', (phone ? 14 : 44) + 'px'); st.style.setProperty('--in-s', (phone ? (S.tab === 'turn' ? 56 : 78) : S.tab === 'turn' ? 72 : 104) + 'px');
}
const panelInput = (id) => document.querySelector(`.panel [data-num="${id}"]`);
document.addEventListener('click', (e) => {
  const d = e.target.closest('.dim'); if (!d) return; const inp = panelInput(d.dataset.focus); if (!inp) return;
  const fold = inp.closest('details'); if (fold) fold.open = true; inp.focus(); inp.select(); inp.scrollIntoView({ block: 'nearest' });
});
// The dimension being edited is picked out on the drawing, and the other way round.
const litUp = (id, on) => { const d = document.querySelector(`.dim[data-focus="${id}"]`); if (d) { d.classList.toggle('on', on); Scene.kick(); } };
document.addEventListener('focusin', (e) => { if (e.target.dataset && e.target.dataset.num) litUp(e.target.dataset.num, true); });
document.addEventListener('focusout', (e) => { if (e.target.dataset && e.target.dataset.num) litUp(e.target.dataset.num, false); });

// ---- tool picker
const TOOLKEY = { mill: ['toolType', () => OPT.millToolTypes], drill: ['drillType', () => OPT.drillTypes], tap: ['tapType', () => OPT.tapTypes], turn: ['grade', () => OPT.insertGrades] };
const toolOptions = (calc) => TOOLKEY[calc][1]();
const toolNow = (calc) => toolOptions(calc).find((o) => o.id === IN[calc][TOOLKEY[calc][0]]);
const changeRow = (action, label, name, detail, lead = '') => `<button class="chooser" data-action="${action}">${lead}<span class="meta"><span class="k">${label}</span><span class="name">${esc(name)}</span>${detail ? `<span class="ex">${esc(detail)}</span>` : ''}</span><span class="chg">Change</span></button>`;
function setTool(calc, id) {
  const key = TOOLKEY[calc][0]; const previous = IN[calc][key]; if (id === previous) return;
  IN[calc][key] = id;
  if (calc === 'mill') applyMillType(id, previous);
  if (calc === 'tap') { IN.tap.drillDiameter = null; IN.tap.targetPercent = null; IN.tap.millDia = null; }
}
/** Pictures for the picker, drawn from the same models as the main view. */
function toolPictures(calc) {
  const keep = JSON.stringify(IN[calc]); const out = {};
  for (const o of toolOptions(calc)) {
    try { setTool(calc, o.id); const m = BUILD[calc](CALCS[calc].compute()); out[o.id] = Scene.snap(m, 264, 200); } catch (e) { console.error(e); }
    Object.assign(IN[calc], JSON.parse(keep));
  }
  return out;
}
function openToolPicker() {
  const calc = S.tab; const cur = IN[calc][TOOLKEY[calc][0]]; const pics = calc === 'turn' ? {} : toolPictures(calc); const groups = [];
  for (const o of toolOptions(calc)) { let g = groups.find((x) => x.name === (o.group || '')); if (!g) groups.push(g = { name: o.group || '', items: [] }); g.items.push(o); }
  const tile = (o) => `<button class="tooltile ${o.id === cur ? 'on' : ''}" data-tool="${esc(o.id)}" aria-pressed="${o.id === cur}">${pics[o.id] ? `<img src="${pics[o.id]}" alt="" width="132" height="100">` : ''}<span>${esc(o.label)}</span></button>`;
  openModal(calc === 'turn' ? 'Select insert grade' : 'Select tool', groups.map((g) => `${g.name ? `<h3 class="toolgroup">${esc(g.name)}</h3>` : ''}<div class="toolgrid${calc === 'turn' ? ' plain' : ''}">${g.items.map(tile).join('')}</div>`).join(''), (m) => {
    m.classList.add('toolmodal'); (m.querySelector('.tooltile.on') || m.querySelector('.tooltile')).focus();
    m.addEventListener('click', (e) => { const t = e.target.closest('[data-tool]'); if (t) { setTool(calc, t.dataset.tool); closeModal(); render(); document.querySelector('[data-action="tool"]').focus(); } });
  });
}
/** The calculator's own form, with the tool and material as two large buttons on top. */
function panelHtml(c) {
  const t = document.createElement('template'); t.innerHTML = c.inputs(); const f = t.content; const key = TOOLKEY[S.tab][0]; const now = toolNow(S.tab); const m = MAT[S.material];
  f.querySelectorAll(`.matsel, .typedesc`).forEach((x) => x.remove()); const s = f.querySelector(`[data-sel="${S.tab}.${key}"]`); if (s) s.closest('.field').remove();
  const box = document.createElement('div'); box.append(f);
  return changeRow('tool', S.tab === 'turn' ? 'Insert grade' : 'Tool', now ? now.label : '') + changeRow('material', 'Material', m.name, `${m.examples} · ${m.hardness}`) + box.innerHTML;
}

const FULL = { Spindle: 'Spindle speed', Feed: 'Feed rate', Speed: 'Cutting speed' };
const answer = (items) => items.map((it, n) => `<div class="ro ${n < 2 ? 'big' : ''} ${it.status || ''}"><div class="k"><span>${esc(FULL[it.k] || it.k)}</span></div><div class="v"><b>${esc(it.v)}</b><span class="u">${esc(it.u || '')}${/holes/.test(it.c || '') ? `<span class="also">, ${esc(it.c)}</span>` : ''}</span></div></div>`).join('');
let base = null; let baseKey = ''; let settle = null;
function markChanges(items) {
  const key = S.tab + S.units + IN[S.tab][TOOLKEY[S.tab][0]]; const now = items.map((x) => parseFloat(x.v)); clearTimeout(settle);
  if (!base || baseKey !== key) { base = now; baseKey = key; return; }
  document.querySelectorAll('#kpis .ro').forEach((el, n) => { const d = base[n] ? (now[n] / base[n] - 1) * 100 : 0; if (Math.abs(d) >= 0.5 && Math.abs(d) < 900) el.querySelector('.k').insertAdjacentHTML('beforeend', `<span class="delta">${d > 0 ? '+' : '−'}${fmtN(Math.abs(d), 0)}%</span>`); });
  settle = setTimeout(() => { base = now; document.querySelectorAll('#kpis .delta').forEach((e) => e.remove()); }, 2600);
}

function recompute() {
  const c = CALCS[S.tab];
  let r;
  try {
    r = c.compute();
  } catch (e) {
    console.error(e);
    return;
  }
  lastResult = r;
  const items = c.kpis(r).filter(Boolean);
  document.getElementById('kpis').innerHTML = answer(items); markChanges(items);
  // Cautions and dangers sit right under the key numbers so they are never below the fold; notes go last.
  document.getElementById('alerts').innerHTML = r.advice.filter((a) => a.level !== 'INFO').map((a) => `<div class="adv ${a.level}">${esc(a.text)}</div>`).join('');
  document.getElementById('results').innerHTML = c.results(r);
  if (c.after) c.after(r);
  insets();
  try { Scene.set(BUILD[S.tab](r)); } catch (e) { console.error(e); }
  // Overrides sit under "More options"; say so on the closed line while one is in effect.
  const inp = IN[S.tab];
  const active = [inp.cuttingSpeed == null && inp.speedPercent !== 100 ? `speed ${inp.speedPercent}%` : '', (inp.feedPercent ?? 100) !== 100 ? `feed ${inp.feedPercent}%` : ''].filter(Boolean);
  const moreLine = document.querySelector('.more > summary');
  if (moreLine) moreLine.dataset.active = active.join(' · ');
  bindChart();
  // A typed cutting speed replaces the recommendation, so the speed override no longer applies.
  for (const el of document.querySelectorAll('[data-range$=".speedPercent"]')) {
    const off = IN[S.tab].cuttingSpeed != null;
    el.disabled = off;
    el.closest('.slider').title = off ? 'Speed override applies only while the cutting speed is blank.' : '';
    el.closest('.slider').style.opacity = off ? '0.45' : '';
  }
  for (const el of document.querySelectorAll('input[data-auto]')) {
    const [calc, key] = el.dataset.num.split('.');
    const autoKey = el.dataset.auto;
    const auto = autoKey === 'diameter' ? IN[calc].diameter : r[autoKey];
    el.placeholder = auto == null ? '' : 'auto' + ' ' + fmtEdit(auto, el.dataset.q, 0);
    if (IN[calc][key] == null && document.activeElement !== el) el.value = '';
  }
  persist();
  updateTags();
  Scene.kick();
}

// ------------------------------------------------------------------------------ reference pages

const REF_PAGES = [
  ['TAP_DRILLS', 'Tap drill charts', 'Metric, UNC/UNF/UNEF, NPT and BSP — cut & form tap drills, minor Ø limits'],
  ['THREAD_PERCENT', 'Thread engagement', 'Percent thread for any drill, drill for any %'],
  ['DRILL_SIZES', 'Drill sizes', 'Number, letter, fractional and metric drills'],
  ['CLEARANCE', 'Clearance holes', 'ISO 273 metric and inch close/free fits'],
  ['COUNTERBORES', 'Counterbores & countersinks', 'Socket head and flat head screws, countersink depth'],
  ['FITS', 'Fits & tolerances', 'ISO 286 hole/shaft limits and fit calculator'],
  ['HARDNESS', 'Hardness conversion', 'HRC ↔ HV ↔ HB ↔ approx. tensile strength'],
  ['SURFACE', 'Surface finish', 'Ra/RMS, N-grades and process capability'],
  ['CALCULATORS', 'Quick calculators', 'rpm ↔ surface speed, feed ↔ chip load, unit conversions'],
  ['MATERIALS', 'Material data', 'Kienzle constants and base speeds for every material'],
  ['FORMULAS', 'Formulas & references', 'Equations used by the calculators with academic citations'],
];

const R_DEF = {
  std: 'METRIC_COARSE', pctStd: 'UNC', pctThread: '1/4-20 UNC', pctDrill: null, series: '', near: null, screws: 'METRIC',
  fitSize: 25, hole: 'H', hg: 7, shaft: 'g', sg: 6, hrc: 45, ra: 1.6, vc: 100, dia: 10, rpm: 3000, fz: 0.05, z: 4, feed: 600,
  conv: 'LENGTH', base: 25.4, cskDia: 12, cskAngle: 90, cskTip: 0,
};
const R = Object.assign({}, R_DEF, store.get('ref.state', {}));

/**
 * Round inch equivalents of the metric defaults, in groups that switch together. A value is only
 * swapped while it still equals the other system's default, so nothing the user typed is touched.
 */
const INCH_DEFAULTS = [
  ['mill', { diameter: 12.7 }], ['mill', { cornerRadius: 0.762 }],
  ['drill', { diameter: 9.525 }], ['drill', { depth: 28.575 }], ['drill', { spotDia: 6.35 }],
  ['tap', { standard: 'UNC', thread: '1/4-20 UNC' }], ['tap', { threadDepth: 12.7 }],
  ['turn', { diameter: 50.8 }], ['turn', { lengthOfCut: 101.6 }], ['turn', { targetRa: 63 / 39.37007874 }],
  ['ref', { std: 'UNC' }], ['ref', { screws: 'INCH' }], ['ref', { fitSize: 25.4 }], ['ref', { vc: 91.44 }], ['ref', { dia: 12.7 }],
  ['ref', { fz: 0.0508 }], ['ref', { feed: 609.6 }], ['ref', { cskDia: 12.7 }],
];
function swapUnitDefaults(toImperial) {
  const same = (a, b) => (typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 1e-9 : a === b);
  for (const [calc, inch] of INCH_DEFAULTS) {
    const target = calc === 'ref' ? R : IN[calc];
    const metric = calc === 'ref' ? R_DEF : DEF[calc];
    const keys = Object.keys(inch);
    const from = (k) => (toImperial ? metric[k] : inch[k]);
    if (keys.every((k) => same(target[k], from(k)))) for (const k of keys) target[k] = toImperial ? inch[k] : metric[k];
  }
}
function setUnits(units) {
  if (units === S.units) return;
  S.units = units;
  swapUnitDefaults(units === 'IMPERIAL');
  store.set('ref.state', R);
}
if (S.units === 'IMPERIAL') swapUnitDefaults(true);

const len = (mm) => fmt(mm, 'LENGTH');
const drillSub = (label, mm) => (!imperial() && / mm$/.test(label) ? fmtN(mm / 25.4, 4) + ' in' : len(mm));
const chips = (name, items, cur) => `<div class="chips">${items.map(([id, label]) => `<button class="chip ${String(id) === String(cur) ? 'on' : ''}" data-chip="${name}" data-v="${esc(id)}">${esc(label)}</button>`).join('')}</div>`;
const table = (head, body, opts = {}) => `<div class="tablewrap ${opts.tall ? 'tall' : ''}"><table><thead><tr>${head.map((h, i) => `<th class="${opts.num && i > 0 ? 'n' : ''}">${h}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div>`;
const rnum = (key, label, q, o = {}) => {
  const v = R[key];
  const unit = q === 'NONE' ? (o.unit || '') : uLabel(q);
  return `<label class="field ${o.cls || ''}"><span class="lbl">${esc(label)}</span><span class="inp"><input data-rnum="${key}" data-q="${q}" ${o.sys ? `data-sys="${o.sys}"` : ''}
    inputmode="decimal" autocomplete="off" value="${esc(v == null ? '' : (o.sys ? fmtSys(v, q, o.sys) : fmtEdit(v, q, 0)))}" ${o.ph ? `placeholder="${esc(o.ph)}"` : ''}>${unit || o.sys ? `<em>${esc(o.sys ? o.sys === 'IMPERIAL' ? Q[q].imperial : Q[q].metric : unit)}</em>` : ''}</span></label>`;
};
function fmtSys(v, q, sys) {
  const val = sys === 'IMPERIAL' ? v * Q[q].toImperial : v;
  let s = val.toFixed((sys === 'IMPERIAL' ? Q[q].imperialDecimals : Q[q].metricDecimals) + 2);
  if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
  return s;
}

const REF = {
  TAP_DRILLS() {
    const stds = OPT.threadStandards.map((s) => [s.id, s.label]);
    const list = E.threads(R.std);
    const std = OPT.threadStandards.find((s) => s.id === R.std);
    const u = uLabel('LENGTH');
    let html;
    if (std.isPipe) {
      html = table(['Size', 'Major Ø' + ` (${u})`, 'Tap drill', R.std === 'NPT' ? 'With reamer' : 'Pitch'],
        list.map((th) => `<tr><td><b>${esc(th.designation)}</b></td><td class="n">${len(th.major)}</td><td class="n">${esc(th.tapDrillLabel)}<small>${drillSub(th.tapDrillLabel, th.tapDrillMm)}</small></td>
          <td class="n">${esc(th.reamedDrillLabel || `${fmtN(th.tpi, 0)} TPI`)}</td></tr>`).join(''), { num: true });
    } else {
      html = table(['Thread', 'Pitch', 'Cut tap (≈75%)', 'Form tap (65%)', 'Minor Ø' + ` (${u})`],
        list.map((th) => `<tr><td><b>${esc(th.designation)}</b></td><td class="n">${th.isInch ? fmtN(th.tpi, th.tpi % 1 ? 1 : 0) + ' TPI' : fmtN(th.pitch, 2) + ' mm'}</td>
          <td class="n">${esc(th.tapDrillLabel)}<small>${drillSub(th.tapDrillLabel, th.tapDrillMm)}</small></td><td class="n">${esc(th.formDrill.label)}<small>${drillSub(th.formDrill.label, th.formDrill.mm)}</small></td>
          <td class="n">${len(th.minorMin)} – ${th.minorMax != null ? len(th.minorMax) : '—'}</td></tr>`).join(''), { num: true });
    }
    return chips('std', stds, R.std) + html + note('Cut-tap drills are the common chart sizes (≈75% thread). Form-tap drills use d = D − 0.0068·%·P. Minor Ø shows the internal-thread limits (6H metric, 2B unified).');
  },
  THREAD_PERCENT() {
    const stds = OPT.threadStandards.filter((s) => !s.isPipe);
    const list = E.threads(R.pctStd);
    let th = list.find((x) => x.designation === R.pctThread);
    if (!th) { th = list[0]; R.pctThread = th.designation; R.pctDrill = null; }
    const drill = R.pctDrill ?? th.tapDrillMm;
    const p = E.threadPercent(th.major, th.pitch, drill);
    const near = E.nearestDrill(drill, 'all');
    const set = th.isInch ? 'inch' : 'metric';
    const rowsHtml = [50, 55, 60, 65, 70, 75, 80, 85].map((pct) => [pct, false]).concat([55, 60, 65, 70].map((pct) => [pct, true])).map(([pct, form]) => {
      const exact = E.drillForPercent(th.major, th.pitch, pct, form);
      const d = E.nearestDrill(exact, set);
      const actual = E.threadPercent(th.major, th.pitch, d.mm)[form ? 'form' : 'cut'];
      return `<tr><td>${esc(form ? `${pct}% form` : `${pct}% cut`)}</td><td class="n">${len(exact)}</td><td class="n">${esc(d.label)}<small>${len(d.mm)}</small></td><td class="n">${fmtN(actual, 0)}%</td></tr>`;
    }).join('');
    return `<div class="grid2">${card('Thread &amp; drill', fields(
      `<label class="field span2"><span class="lbl">Standard</span><select data-rsel="pctStd">${stds.map((s) => `<option value="${s.id}" ${s.id === R.pctStd ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}</select></label>`,
      `<label class="field"><span class="lbl">Size</span><select data-rsel="pctThread">${list.map((x) => `<option ${x.designation === th.designation ? 'selected' : ''}>${esc(x.designation)}</option>`).join('')}</select></label>`,
      rnum('pctDrill', 'Drill Ø', 'LENGTH', { ph: fmtEdit(th.tapDrillMm, 'LENGTH', 0) }),
    ) + note(esc(`Nearest standard drill: ${near.label} (${fmtU(near.mm, 'LENGTH')})`)) + rows([
      ['Cut tap engagement', fmtN(p.cut, 1) + '%', 'em'],
      ['Form tap engagement', fmtN(p.form, 1) + '%', 'em'],
    ]))}${card('Drill for a target engagement', table(['%', 'Exact Ø', 'Nearest drill', 'Actual'], rowsHtml, { num: true })
      + note('Above ≈75% thread, strength barely increases while tapping torque rises sharply. Use 60–65% in tough materials (stainless, titanium, nickel alloys).'))}</div>`;
  },
  DRILL_SIZES() {
    const series = [['', 'All']].concat(OPT.drillSeries.map((s) => [s.id, s.label]));
    const all = E.drills().filter((d) => !R.series || d.series === R.series);
    let nearest = null;
    if (R.near != null && all.length) nearest = all.reduce((a, b) => (Math.abs(b.mm - R.near) < Math.abs(a.mm - R.near) ? b : a));
    const lbl = Object.fromEntries(OPT.drillSeries.map((s) => [s.id, s.label]));
    return chips('series', series, R.series) + `<div class="fields" style="max-width:420px">${rnum('near', 'Find nearest drill to…', 'LENGTH', { cls: 'span2' })}</div>`
      + table(['Drill', 'mm', 'inch', 'Series'], all.map((d) => `<tr class="${nearest && d === nearest ? 'hl' : ''}" ${nearest && d === nearest ? 'id="nearRow"' : ''}><td><b>${esc(d.label)}</b></td>
        <td class="n">${fmtN(d.mm, 3)}</td><td class="n">${fmtN(d.inch, 4)}</td><td class="n">${esc(lbl[d.series])}</td></tr>`).join(''), { num: true, tall: true });
  },
  CLEARANCE() {
    const h = E.holes();
    const u = uLabel('LENGTH');
    const tbl = R.screws === 'METRIC'
      ? table(['Screw', 'Fine' + ` (${u})`, 'Medium', 'Coarse'], h.metricClearance.map((c) => `<tr><td><b>${c.size}</b></td><td class="n">${len(c.close)}</td><td class="n">${len(c.normal)}</td><td class="n">${c.loose != null ? len(c.loose) : '—'}</td></tr>`).join(''), { num: true })
        + note('ISO 273 series: fine (close fit), medium (normal), coarse (loose).')
      : table(['Screw', 'Close fit' + ` (${u})`, 'Free fit'], h.inchClearance.map((c) => `<tr><td><b>${c.size}</b></td><td class="n">${esc(c.closeLabel)}<small>${len(c.close)}</small></td><td class="n">${esc(c.normalLabel)}<small>${len(c.normal)}</small></td></tr>`).join(''), { num: true });
    return chips('screws', [['METRIC', 'Metric (ISO)'], ['INCH', 'Inch (UNC/UNF)']], R.screws) + tbl;
  },
  COUNTERBORES() {
    const h = E.holes();
    const metric = R.screws === 'METRIC';
    const cb = metric ? h.metricCounterbores : h.inchCounterbores;
    const cs = metric ? h.metricCountersinks : h.inchCountersinks;
    const u = uLabel('LENGTH');
    return chips('screws', [['METRIC', 'Metric (ISO)'], ['INCH', 'Inch (UNC/UNF)']], R.screws)
      + `<div class="grid2"><div>${card(esc(`Socket head cap screws (${u})`), table(['Screw', 'Head Ø', "C'bore Ø", 'Depth', 'Thru hole'],
        cb.map((c) => `<tr><td><b>${c.size}</b></td><td class="n">${len(c.head)}</td><td class="n">${len(c.cbore)}</td><td class="n">${len(c.depth)}</td><td class="n">${len(c.clearance)}</td></tr>`).join(''), { num: true }))}</div>
      <div style="display:flex;flex-direction:column;gap:16px">${card(esc(`Flat (countersunk) head screws (${u})`), table(['Screw', 'Head Ø', 'Angle', 'Thru hole', 'Head depth†', 'Spot depth*'],
        cs.map((c) => `<tr><td><b>${c.size}</b></td><td class="n">${len(c.head)}</td><td class="n">${fmtN(c.angle, 0)}°</td><td class="n">${len(c.clearance)}</td><td class="n">${len(c.headDepth)}</td><td class="n">${len(c.spotDepth)}</td></tr>`).join(''), { num: true })
        + note('†Countersink depth from the surface to the screw\'s nominal Ø for a flush head (= head height).')
        + note('*Plunge depth of a sharp-pointed countersink/spot drill of the same angle for a head slightly below flush.'))}
      ${card('Countersink calculator', fields(rnum('cskDia', 'Countersink Ø', 'LENGTH'), rnum('cskAngle', 'Angle', 'ANGLE'), rnum('cskTip', 'Tool tip Ø (0 = sharp)', 'LENGTH', { cls: 'span2' }))
        + rows([['Plunge depth', fmtU(E.countersinkDepth(R.cskDia, R.cskAngle, R.cskTip), 'LENGTH'), 'em']]))}</div></div>`;
  },
  FITS() {
    const info = E.fitsInfo();
    const f = E.fit(R.hole, R.hg, R.shaft, R.sg, R.fitSize);
    const common = info.commonFits.find((c) => c.hole === R.hole && c.holeGrade === R.hg && c.shaft === R.shaft && c.shaftGrade === R.sg);
    const dev = (um) => (um > 0 ? '+' : '') + fmtN(um, um % 1 ? 1 : 0);
    const lim = (tol) => { const d = imperial() ? 5 : 3; return fmt(R.fitSize + tol.upper / 1000, 'LENGTH', d) + ' / ' + fmt(R.fitSize + tol.lower / 1000, 'LENGTH', d) + ' ' + uLabel('LENGTH'); };
    const clr = (um) => (imperial() ? (um > 0 ? '+' : '') + fmtN(um / 25400, 5) + ' in' : dev(um) + ' µm');
    const grades = [5, 6, 7, 8, 9, 10, 11];
    const selL = (key, letters) => `<select data-rsel="${key}">${letters.map((l) => `<option ${l === R[key] ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
    const selG = (key) => `<select data-rsel="${key}" data-numeric="1">${grades.map((g) => `<option value="${g}" ${g === R[key] ? 'selected' : ''}>IT${g}</option>`).join('')}</select>`;
    const type = f ? { CLEARANCE: 'Clearance', TRANSITION: 'Transition', INTERFERENCE: 'Interference' }[f.type] : '';
    const it = E.itGrades(R.fitSize);
    return `<div class="grid2">${card('Fit', fields(rnum('fitSize', 'Nominal size', 'LENGTH', { cls: 'span2' }),
      `<label class="field"><span class="lbl">Hole</span>${selL('hole', info.holeLetters)}</label>`, `<label class="field"><span class="lbl">IT</span>${selG('hg')}</label>`,
      `<label class="field"><span class="lbl">Shaft</span>${selL('shaft', info.shaftLetters)}</label>`, `<label class="field"><span class="lbl">IT</span>${selG('sg')}</label>`)
      + `<div class="chips" style="margin-top:12px">${info.commonFits.map((c) => `<button class="chip ${common === c ? 'on' : ''}" data-fit="${c.label}" title="${esc(c.name)}">${c.label}</button>`).join('')}</div>`
      + (common ? note(`<b>${esc(common.name)}</b>: ${esc(common.use)}`) : ''))}
      ${f ? card('{0} at {1}'.replace('{0}', `<span class="keep">${R.hole}${R.hg} / ${R.shaft}${R.sg}</span>`).replace('{1}', `<span class="keep">${esc(fmtU(R.fitSize, 'LENGTH'))}</span>`), rows([
        ['Hole deviations', `${dev(f.hole.upper)} / ${dev(f.hole.lower)} µm`], ['Hole limits', lim(f.hole), 'em'],
        ['Shaft deviations', `${dev(f.shaft.upper)} / ${dev(f.shaft.lower)} µm`], ['Shaft limits', lim(f.shaft), 'em'], '-',
        ['Max clearance', clr(f.maxClearance)], ['Min clearance', clr(f.minClearance)], ['Fit type', type, 'em'],
      ]) + note('Negative clearance = interference.'))
      : card('Fit', note('This combination is not available (sizes up to 500 mm; K/M/N holes up to IT8, P/R/S up to IT7).')) }</div>`
      + card('Standard tolerance grades at this size (µm)', table(it.map((g) => 'IT' + g.grade), `<tr>${it.map((g) => `<td class="n">${g.value ?? '—'}</td>`).join('')}</tr>`)
        + note('ISO 286-1. Typical: IT6–IT7 ground/reamed, IT8–IT9 fine turned/milled, IT11 general machining.'));
  },
  HARDNESS() {
    const rowsH = E.hardness();
    const hv = E.hvFromHrc(R.hrc);
    const near = rowsH.reduce((a, b) => (Math.abs(b.hrc - R.hrc) < Math.abs(a.hrc - R.hrc) ? b : a));
    return `<div class="grid2">${card('Convert from HRC', fields(rnum('hrc', 'Rockwell C', 'NONE', { unit: 'HRC' })) + rows([
      ['Vickers HV', hv != null ? fmtN(hv, 0) : 'out of range', 'em'],
      ['Brinell HB (≈)', near.hb != null ? String(near.hb) : '—'],
      ['Tensile strength (≈)', near.tensile != null ? `${near.tensile} MPa / ${fmtN(near.tensile * 0.1450377, 0)} ksi` : '—'],
    ]) + note('Approximate conversions for non-austenitic steels (ASTM E140). Tensile ≈ 3.45·HB.'))}
    ${table(['HRC', 'HV', 'HB', 'Rm MPa (≈)'], rowsH.map((r) => `<tr class="${r === near ? 'hl' : ''}"><td><b>${r.hrc}</b></td><td class="n">${r.hv}</td><td class="n">${r.hb ?? '—'}</td><td class="n">${r.tensile ?? '—'}</td></tr>`).join(''), { num: true, tall: true })}</div>`;
  },
  SURFACE() {
    const s = E.surface();
    const grade = s.grades.reduce((a, b) => (Math.abs(Math.log(b.ra / R.ra)) < Math.abs(Math.log(a.ra / R.ra)) ? b : a));
    const trim = (v) => String(+v.toFixed(3));
    return `<div class="grid2">${card('Convert', fields(rnum('ra', 'Ra', 'ROUGHNESS', { sys: 'METRIC' }), rnum('ra', 'Ra', 'ROUGHNESS', { sys: 'IMPERIAL' })) + rows([
      ['Rq (RMS) ≈ 1.11·Ra', fmtU(R.ra * 1.11, 'ROUGHNESS')],
      ['Rz ≈ 4–7·Ra (typical 5.5)', fmtU(R.ra * 5.5, 'ROUGHNESS')],
      ['Nearest ISO grade', grade.grade, 'em'],
    ]))}${table(['Grade', 'Ra µm', 'Ra µin'], s.grades.map((g) => `<tr class="${g === grade ? 'hl' : ''}"><td><b>${g.grade}</b></td><td class="n">${trim(g.ra)}</td><td class="n">${g.uin}</td></tr>`).join(''), { num: true })}</div>`
      + table(['Process', 'Ra min µm', 'Ra max µm'], s.processes.map((p) => `<tr><td>${esc(p.process)}</td><td class="n">${trim(p.min)}</td><td class="n">${trim(p.max)}</td></tr>`).join(''), { num: true });
  },
  CALCULATORS() {
    const conv = ['LENGTH', 'CUTTING_SPEED', 'FEED_RATE', 'FEED_PER_REV', 'POWER', 'FORCE', 'TORQUE', 'STRESS', 'MRR', 'ROUGHNESS'];
    const rpm = (1000 * R.vc) / (Math.PI * R.dia);
    const vc = (Math.PI * R.dia * R.rpm) / 1000;
    return `<div class="grid2">${card('Spindle speed from cutting speed', fields(rnum('vc', 'Cutting speed', 'CUTTING_SPEED'), rnum('dia', 'Diameter', 'LENGTH'))
      + rows([['Spindle speed', fmtU(rpm, 'SPINDLE_SPEED'), 'em']]))}
      ${card('Cutting speed from spindle speed', fields(rnum('rpm', 'Spindle', 'SPINDLE_SPEED'), rnum('dia', 'Diameter', 'LENGTH')) + rows([['Cutting speed', fmtU(vc, 'CUTTING_SPEED'), 'em']]))}
      ${card('Feed ↔ chip load', fields(rnum('fz', 'Chip load fz', 'CHIP_LOAD'), rnum('z', 'Flutes', 'NONE'), rnum('feed', 'Feed rate', 'FEED_RATE', { cls: 'span2' }))
        + rows([[`Feed at ${fmtU(R.rpm, 'SPINDLE_SPEED')}`, fmtU(R.fz * R.z * R.rpm, 'FEED_RATE'), 'em'], [`Chip load at ${fmtU(R.rpm, 'SPINDLE_SPEED')}`, fmtU(R.rpm > 0 ? R.feed / (R.z * R.rpm) : 0, 'CHIP_LOAD'), 'em']]))}
      ${card('Unit converter', fields(`<label class="field span2"><span class="lbl">Quantity</span><select data-rsel="conv">${conv.map((q) => `<option value="${q}" ${q === R.conv ? 'selected' : ''}>${esc(Q[q].metric)} ↔ ${esc(Q[q].imperial)}</option>`).join('')}</select></label>`,
        rnum('base', 'Metric', R.conv, { sys: 'METRIC' }), rnum('base', 'Imperial', R.conv, { sys: 'IMPERIAL' })) + note('Edit either side. Inch lengths accept fractions such as 1-1/4.'))}</div>`;
  },
  MATERIALS() {
    const vcU = (v) => (v > 0 ? fmt(v, 'CUTTING_SPEED') : '—');
    const sp = uLabel('CUTTING_SPEED');
    return table(['ISO', 'Material data', 'kc1.1 N/mm²', 'mc', `Solid carbide (${sp})`, `HSS (${sp})`, 'hmax/D', 'fn/D', `Tap (${sp})`, `Turning (${sp})`],
      MATS.map((m) => `<tr><td>${isoBadge(m.group, true)}</td><td><b>${esc(m.name)}</b><small>${esc(m.examples)} · ${esc(m.hardness)}</small>${m.notes ? `<small>${esc(m.notes)}</small>` : ''}</td>
        <td class="n">${m.kc11}</td><td class="n">${fmtN(m.mc, 2)}</td><td class="n">${vcU(m.vcCarbide)}</td><td class="n">${vcU(m.vcHss)}</td><td class="n">${fmtN(m.fzPerD, 4)}</td>
        <td class="n">${fmtN(m.drillFnPerD, 3)}</td><td class="n">${m.tapVc > 0 ? vcU(m.tapVc) : 'thread mill'}</td><td class="n">${vcU(m.turnVc)}</td></tr>`).join(''), { num: true, tall: true })
      + note('Speeds: uncoated tools, base values before coating/engagement corrections. kc1.1 referenced to 0° rake.');
  },
  FORMULAS() {
    return `<div class="grid2">${card('Formulas', E.formulas().map((f) => `<div style="padding:6px 0 10px"><b>${esc(f.title)}</b>
      <div class="formula">${esc(f.formula)}</div><div>${esc(f.notes)}</div><div class="note">Refs: ${esc(f.refs.join(', '))}</div></div>`).join(''))}
      ${card('References', E.citations().map((c) => `<div class="cite"><b>[${esc(c.key)}]</b> ${esc(c.text)}<div class="note">${esc(`Used for: ${c.usedFor}`)}</div></div>`).join(''))}</div>`;
  },
};

function renderRef() {
  const page = REF_PAGES.find((p) => p[0] === S.ref) || REF_PAGES[0];
  keepScroll('ref', () => {
    document.getElementById('view').innerHTML = `<div class="shell ref">
      <nav class="pane refnav">${REF_PAGES.map(([id, title, desc]) => `<button class="${id === page[0] ? 'on' : ''}" data-ref="${id}" title="${esc(desc)}">${esc(title)}</button>`).join('')}</nav>
      <section class="pane refbody"><h2>${esc(page[1])}</h2><div id="refContent">${REF[page[0]]()}</div>${footer()}</section></div>`;
  });
  store.set('ref.state', R);
}

function refreshRef(focusKey) {
  const active = document.activeElement;
  const key = active && active.dataset ? active.dataset.rnum : null;
  const sys = active && active.dataset ? active.dataset.sys : null;
  const typed = key ? active.value : null;
  const pos = key ? active.selectionStart : null;
  document.getElementById('refContent').innerHTML = REF[S.ref]();
  if (key && focusKey !== false) {
    const el = document.querySelector(`[data-rnum="${key}"]${sys ? `[data-sys="${sys}"]` : ':not([data-sys])'}`);
    if (el) {
      el.value = typed;
      el.focus();
      try { el.setSelectionRange(pos, pos); } catch (e) { /* non-text input */ }
    }
  }
  store.set('ref.state', R);
}

// ------------------------------------------------------------------------------ modals

function openModal(title, bodyHtml, onMount) {
  const root = document.getElementById('modalRoot');
  root.innerHTML = `<div class="modal-back" data-close="1"><div class="modal" role="dialog" aria-modal="true"><header><h2>${esc(title)}</h2>
    <button class="icon-btn" data-close="1" aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6.4 5 5 6.4 10.6 12 5 17.6 6.4 19l5.6-5.6 5.6 5.6 1.4-1.4-5.6-5.6L19 6.4 17.6 5 12 10.6z"/></svg></button></header>
    <div class="body">${bodyHtml}</div></div></div>`;
  if (onMount) onMount(root.querySelector('.modal'));
}
function closeModal() { document.getElementById('modalRoot').innerHTML = ''; }

function openMaterialPicker() {
  let group = '';
  let query = '';
  const list = () => {
    const q = query.trim().toLowerCase();
    return MATS.filter((m) => (!group || m.group === group) && (!q || [m.name, m.name, m.examples, m.family, m.family].some((s) => s.toLowerCase().includes(q))))
      .map((m) => `<button class="matrow ${m.id === S.material ? 'on' : ''}" data-mat="${m.id}">${isoBadge(m.group)}<span class="meta"><b>${esc(m.name)}</b>
        <div class="ex">${esc(m.examples)} · ${esc(m.hardness)}</div></span></button>`).join('');
  };
  const groupChips = () => chips('mgroup', [['', 'All']].concat(GROUPS.map((g) => [g.id, `${g.label} · ${g.description}`])), group);
  openModal('Select material', `<input class="search" id="matSearch" placeholder="Search: 6061, 304, Inconel, PEEK…" autocomplete="off">
    <div id="matGroups">${groupChips()}</div><div class="matlist" id="matList">${list()}</div>`, (m) => {
    const search = m.querySelector('#matSearch');
    search.focus();
    search.addEventListener('input', () => { query = search.value; m.querySelector('#matList').innerHTML = list(); });
    m.addEventListener('click', (e) => {
      const chip = e.target.closest('[data-chip="mgroup"]');
      if (chip) { group = chip.dataset.v; m.querySelector('#matGroups').innerHTML = groupChips(); m.querySelector('#matList').innerHTML = list(); return; }
      const row = e.target.closest('[data-mat]');
      if (row) { S.material = row.dataset.mat; closeModal(); render(); }
    });
  });
}

function machineEditor(which, title) {
  const m = S[which];
  const f = (key, label, q, o = {}) => {
    const v = o.scale ? m[key] * o.scale : m[key];
    return `<label class="field"><span class="lbl">${esc(label)}</span><span class="inp"><input data-mach="${which}.${key}" data-q="${q}" data-scale="${o.scale || 1}" inputmode="decimal" value="${esc(fmtEdit(v, q, 0))}">
      <em>${esc(q === 'NONE' ? (o.unit || '') : uLabel(q))}</em></span></label>`;
  };
  return card(esc(title), fields(
    `<label class="field span2"><span class="lbl">Load preset</span><select data-preset="${which}"><option value="">—</option>${PRESETS.map((p, i) => `<option value="${i}">${esc(p.name)}</option>`).join('')}</select></label>`,
    `<label class="field span2"><span class="lbl">Name</span><span class="inp"><input data-machname="${which}" value="${esc(m.name)}"></span></label>`,
    f('maxRpm', 'Max rpm', 'SPINDLE_SPEED'), f('minRpm', 'Min rpm', 'SPINDLE_SPEED'), f('powerKw', 'Spindle power', 'POWER'),
    f('maxTorqueNm', 'Max torque (0 = n/a)', 'TORQUE'), f('maxFeed', 'Max feed', 'FEED_RATE'), f('efficiency', 'Efficiency', 'NONE', { scale: 100, unit: '%' }),
    `<label class="field span2"><span class="lbl">Rigidity</span><select data-rig="${which}">${OPT.rigidity.map((r) => `<option value="${r.id}" ${r.id === m.rigidity ? 'selected' : ''}>${esc(r.label)}</option>`).join('')}</select></label>`,
  ) + note('Rigidity scales recommended depths and chip loads. Max torque enables the constant-torque region below base speed.'));
}

function openSettings() {
  const body = () => card('Units', chips('units', [['METRIC', 'Metric (mm, m/min, kW, N)'], ['IMPERIAL', 'Inch (in, SFM, hp, lbf)']], S.units))
    + card('Theme', chips('theme', [['auto', 'System'], ['light', 'Light'], ['dark', 'Dark']], S.theme))
    + card('Milling recommendations', `<div class="fields">${sel('S', 'level', 'Cutting level', OPT.chipLoadLevels, { cls: 'full' })}</div>`
      + note('Scales the recommended chip load and cutting speed. Conservative ≈ cautious catalogue starting values; Aggressive ≈ high-end catalogue / HEM practice on a rigid machine with a good holder.'))
    + machineEditor('mill', 'Milling machine') + machineEditor('lathe', 'Lathe')
    + card('About', `<p>Shop Ref — machining reference and feeds &amp; speeds calculator.</p>`
      + note(esc("Recommendations are starting points computed from published cutting-mechanics models and typical catalogue data (see Reference → Formulas & references). Always follow your tool manufacturer's data, start conservatively and watch the cut. Forces assume a rigid tool without runout or chatter.")));
  openModal('Settings', body(), (m) => {
    const rerenderBody = () => { m.querySelector('.body').innerHTML = body(); m.querySelector('header h2').textContent = 'Settings'; };
    m.addEventListener('click', (e) => {
      const chip = e.target.closest('[data-chip]');
      if (!chip) return;
      const name = chip.dataset.chip;
      if (name === 'units' || name === 'theme') {
        if (name === 'units') setUnits(chip.dataset.v);
        else S[name] = chip.dataset.v;
        applyTheme();
        render();
        rerenderBody();
      }
    });
    m.addEventListener('change', (e) => {
      const el = e.target;
      if (el.dataset.preset != null && el.value !== '') {
        S[el.dataset.preset] = Object.assign({}, PRESETS[+el.value]);
        render();
        rerenderBody();
      } else if (el.dataset.rig) {
        S[el.dataset.rig].rigidity = el.value;
        render();
      } else if (el.dataset.sel === 'S.level') {
        S.level = el.value;
        render();
      }
    });
    m.addEventListener('input', (e) => {
      const el = e.target;
      if (el.dataset.mach) {
        const [which, key] = el.dataset.mach.split('.');
        const v = parseNum(el.value, false);
        if (v != null && Number.isFinite(v) && v >= 0) {
          S[which][key] = fromDisp(v, el.dataset.q) / (+el.dataset.scale || 1);
          if (key === 'efficiency') S[which][key] = Math.min(1, Math.max(0.1, S[which][key]));
          render();
        }
      } else if (el.dataset.machname) {
        S[el.dataset.machname].name = el.value;
        persist();
      }
    });
  });
}

// ------------------------------------------------------------------------------ shell

const TABS = [['mill', 'Milling'], ['drill', 'Drilling'], ['tap', 'Tapping'], ['turn', 'Turning'], ['ref', 'Reference']];

function footer() {
  return `<footer class="site"><a href="${RELEASES}">Download the Android app</a> · <a href="${REPO}">GitHub</a> · <a href="privacy.html">Privacy</a></footer>`;
}

function renderHeader() {
  document.getElementById('tabs').innerHTML = TABS.map(([id, label]) => `<button class="tab ${S.tab === id ? 'active' : ''}" data-tab="${id}">${esc(label)}</button>`).join('');
  document.getElementById('unitSeg').innerHTML = [['METRIC', 'mm'], ['IMPERIAL', 'inch']].map(([id, l]) => `<button class="${S.units === id ? 'on' : ''}" data-units="${id}">${l}</button>`).join('');
  const label = document.querySelector('#adbar .adlabel');
  if (label) label.textContent = 'Advertisement';
  const sb = document.getElementById('settingsBtn');
  sb.title = 'Settings';
  sb.setAttribute('aria-label', 'Settings');
}

function applyTheme() {
  if (S.theme === 'auto') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', S.theme);
}

function render() {
  renderHeader();
  if (S.tab === 'ref') renderRef();
  else renderCalc();
  saveNow();
}

// ------------------------------------------------------------------------------ events

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-tab],[data-units],[data-action],[data-ref],[data-chip],[data-reset],[data-fit],[data-close],#settingsBtn');
  if (!el) return;
  if (el.dataset.close && e.target === el) { closeModal(); return; }
  if (el.dataset.close && el.tagName === 'BUTTON') { closeModal(); return; }
  if (el.closest('.modal')) return; // handled by the modal's own listener
  if (el.id === 'settingsBtn') { openSettings(); return; }
  if (el.dataset.tab) { S.tab = el.dataset.tab; render(); window.scrollTo(0, 0); return; }
  if (el.dataset.units) { setUnits(el.dataset.units); render(); return; }
  if (el.dataset.action === 'tool') { openToolPicker(); return; }
  if (el.dataset.action === 'material') { openMaterialPicker(); return; }
  if (el.dataset.ref) {
    S.ref = el.dataset.ref;
    renderRef();
    document.querySelector('.refbody').scrollTop = 0;
    persist();
    return;
  }
  if (el.dataset.reset) {
    const [calc, key] = el.dataset.reset.split('.');
    IN[calc][key] = 100;
    renderCalc();
    return;
  }
  if (el.dataset.fit) {
    const m = /^([A-Z]+)(\d+)\/([a-z]+)(\d+)$/.exec(el.dataset.fit);
    Object.assign(R, { hole: m[1], hg: +m[2], shaft: m[3], sg: +m[4] });
    refreshRef(false);
    return;
  }
  if (el.dataset.chip) {
    const name = el.dataset.chip;
    if (name === 'std') R.std = el.dataset.v;
    else if (name === 'series') R.series = el.dataset.v;
    else if (name === 'screws') R.screws = el.dataset.v;
    refreshRef(false);
  }
});

document.addEventListener('input', (e) => {
  const el = e.target;
  if (el.closest('.modal')) return;
  if (el.dataset.num) {
    const [calc, key] = el.dataset.num.split('.');
    const q = el.dataset.q;
    const v = parseNum(el.value, imperial() && q === 'LENGTH');
    const box = el.parentElement;
    if (v === null) {
      box.classList.remove('bad');
      if (el.dataset.auto) { IN[calc][key] = null; recompute(); }
      return;
    }
    let base = fromDisp(v, q) / (+el.dataset.scale || 1);
    if (el.dataset.int) base = Math.round(base);
    const ok = Number.isFinite(v) && (el.dataset.min == null || base >= +el.dataset.min);
    box.classList.toggle('bad', !ok);
    if (!ok) return;
    IN[calc][key] = base;
    recompute();
  } else if (el.dataset.range) {
    const [calc, key] = el.dataset.range.split('.');
    IN[calc][key] = +el.value;
    const pct = el.parentElement.querySelector('.pct');
    pct.textContent = el.value + '%';
    pct.classList.toggle('off', +el.value !== 100);
    recompute();
  } else if (el.dataset.rnum) {
    const key = el.dataset.rnum;
    const q = el.dataset.q;
    const v = parseNum(el.value, q === 'LENGTH' && (el.dataset.sys ? el.dataset.sys === 'IMPERIAL' : imperial()));
    if (v === null && (key === 'near' || key === 'pctDrill')) { R[key] = null; refreshRef(); return; }
    if (v == null || !Number.isFinite(v)) return;
    const sys = el.dataset.sys || S.units;
    R[key] = q === 'NONE' ? v : (sys === 'IMPERIAL' ? v / Q[q].toImperial : v);
    refreshRef();
  }
});

document.addEventListener('change', (e) => {
  const el = e.target;
  if (el.closest('.modal')) return;
  if (el.dataset.sel) {
    const [calc, key] = el.dataset.sel.split('.');
    const value = el.dataset.numeric ? +el.value : el.value;
    const previous = calc === 'S' ? S[key] : IN[calc][key];
    if (calc === 'S') S[key] = value;
    else IN[calc][key] = value;
    if (calc === 'mill' && key === 'strategy') { IN.mill.ap = null; IN.mill.ae = null; }
    if (calc === 'mill' && key === 'toolType') applyMillType(value, previous);
    if (calc === 'turn' && key === 'operation') { IN.turn.ap = null; IN.turn.feed = null; }
    if (calc === 'tap' && key === 'standard') { IN.tap.thread = E.threads(value)[0].designation; IN.tap.drillDiameter = null; IN.tap.millDia = null; }
    if (calc === 'tap' && (key === 'thread' || key === 'tapType')) { IN.tap.drillDiameter = null; IN.tap.targetPercent = null; IN.tap.millDia = null; }
    if (el.dataset.rerender) renderCalc();
    else recompute();
  } else if (el.dataset.tog) {
    const [calc, key] = el.dataset.tog.split('.');
    IN[calc][key] = el.checked;
    renderCalc();
  } else if (el.dataset.rsel) {
    const key = el.dataset.rsel;
    R[key] = el.dataset.numeric ? +el.value : el.value;
    if (key === 'pctStd') { R.pctThread = E.threads(R.pctStd)[0].designation; R.pctDrill = null; }
    if (key === 'pctThread') R.pctDrill = null;
    if (key === 'conv') R.base = Q[R.conv].toImperial > 0 ? 1 / Q[R.conv].toImperial : 1;
    refreshRef(false);
  }
});

document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });

// Blur re-formats a numeric field so it shows the stored value (e.g. after typing a fraction).
document.addEventListener('focusout', (e) => {
  const el = e.target;
  if (!el.dataset || !el.dataset.num) return;
  const [calc, key] = el.dataset.num.split('.');
  const v = IN[calc][key];
  if (v != null && !el.parentElement.classList.contains('bad')) el.value = fmtEdit(v * (+el.dataset.scale || 1), el.dataset.q, el.dataset.int ? 0 : 1);
});


// ------------------------------------------------------------------------------ ads

/**
 * One responsive AdSense banner in a strip below the app, outside the re-rendered views and away from
 * the inputs. It loads only when site.json sets a client and slot and only on the site's own domain;
 * consent in the EEA/UK is handled by Google's consent message configured in AdSense.
 */
function setupAds() {
  const cfg = typeof SITE === 'object' ? SITE : {};
  if (!cfg.adClient || !cfg.adSlot || !(cfg.adHosts || []).includes(location.hostname)) return;
  const bar = document.getElementById('adbar');
  bar.innerHTML = `<span class="adlabel"></span><ins class="adsbygoogle" data-ad-client="${esc(cfg.adClient)}" data-ad-slot="${esc(cfg.adSlot)}"
    data-ad-format="horizontal" data-full-width-responsive="true"></ins>`;
  document.body.classList.add('has-ads');
  const script = document.createElement('script');
  script.async = true;
  script.crossOrigin = 'anonymous';
  script.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + encodeURIComponent(cfg.adClient);
  // Blocked or offline: give the space back to the app.
  script.onerror = () => { document.body.classList.remove('has-ads'); bar.innerHTML = ''; };
  document.head.appendChild(script);
  (window.adsbygoogle = window.adsbygoogle || []).push({});
}

let resizeTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { if (S.tab !== 'ref') recompute(); }, 150);
});

document.fonts.ready.then(() => { insets(); Scene.kick(); });
applyTheme();
setupAds();
render();
