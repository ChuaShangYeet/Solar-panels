// Solar sizing rules, copied from CFG in n8n/sq01-decide.js so the engineer sees the same
// checks the bot applies when the customer later edits the list. Used by the browser and the server.
// These rules still need an installer's approval (see README).
export const CFG = {
  YIELD_KWH_PER_KWP_MONTH: 105,
  LAYOUT_FACTOR: 1.25,
  RM_PER_KWH: 0.4443,
  PHASE_CAP_KWAC: { single: 5, three: 15 },
  PHASE_MAX_KWP: { single: 7.44, three: 19.84 },
  MAX_DC_AC: 1.5,
  BATTERY_SHARE_OF_DAILY: 0.35,
  MIN_PANELS: 4,
};
const ORDER = ['panel', 'inverter', 'battery', 'mounting', 'bos', 'service'];

export const phaseOf = p => (/three|3/i.test(String(p || '')) ? 'three' : /single|1/i.test(String(p || '')) ? 'single' : '');
const roofOf = r => (/metal|zinc|deck/i.test(r) ? 'metal_deck' : /tile|genting/i.test(r) ? 'tile' : /flat|concrete|slab/i.test(r) ? 'flat' : '');

export function usageKwh(project) {
  if (Number(project.monthly_kwh) > 0) return { kwh: Number(project.monthly_kwh), fromBill: false };
  if (Number(project.monthly_bill_rm) > 0) return { kwh: Math.round(project.monthly_bill_rm / CFG.RM_PER_KWH), fromBill: true };
  return { kwh: 0, fromBill: false };
}

// lines: [{ part, qty }] → priced lines, totals and rule warnings.
export function checkList(lines, catalog, project = {}) {
  const byPart = new Map(catalog.map(p => [p.part, p]));
  const priced = [], errors = [], warnings = [];
  for (const l of lines) {
    const p = byPart.get(String(l.part || '').toUpperCase());
    const qty = Number(l.qty);
    if (!p) { errors.push(`${l.part || '(empty)'} is not a part number in the CRM catalogue.`); continue; }
    if (!(qty > 0)) { errors.push(`${p.part}: quantity must be more than 0.`); continue; }
    priced.push({ ...p, qty, amount: p.price * qty });
  }
  const cat = c => priced.filter(l => l.spec && l.spec.category === c);
  const panels = cat('panel').reduce((n, l) => n + l.qty, 0);
  const kwp = cat('panel').reduce((n, l) => n + l.qty * (l.spec.watt || 0) / 1000, 0);
  const total = priced.reduce((n, l) => n + l.amount, 0);
  const phase = phaseOf(project.phase);

  if (priced.length) {
    if (!panels) warnings.push('No solar panel line.');
    if (panels && !Number.isInteger(panels)) warnings.push('Panel quantity should be a whole number.');
    if (panels && panels < CFG.MIN_PANELS) warnings.push(`Fewer than ${CFG.MIN_PANELS} panels.`);
    if (phase && kwp > CFG.PHASE_MAX_KWP[phase] + 1e-9) warnings.push(`${kwp.toFixed(2)} kWp is above the Solar ATAP limit for ${phase}-phase (${CFG.PHASE_MAX_KWP[phase]} kWp).`);
    const inv = cat('inverter');
    const kwac = inv.reduce((n, l) => n + l.qty * (l.spec.kwac || 0), 0);
    if (!inv.length) warnings.push('No inverter line.');
    else {
      if (kwac + 1e-9 < kwp / CFG.MAX_DC_AC) warnings.push(`Inverter ${kwac} kWac is too small for ${kwp.toFixed(2)} kWp (needs at least ${(kwp / CFG.MAX_DC_AC).toFixed(2)} kWac).`);
      if (phase && inv.some(l => l.spec.phase && l.spec.phase !== phase)) warnings.push(`Inverter phase does not match the customer's ${phase}-phase supply.`);
      if (cat('battery').length && !inv.some(l => l.spec.type === 'hybrid')) warnings.push('A battery needs a hybrid inverter.');
    }
    const mount = cat('mounting');
    const mountQty = mount.reduce((n, l) => n + l.qty, 0);
    if (panels && mountQty !== panels) warnings.push(`Mounting kits (${mountQty}) should equal the panel count (${panels}).`);
    const roof = roofOf(project.roof_type || '');
    if (roof && mount.some(l => l.spec.roof && l.spec.roof !== roof)) warnings.push(`Mounting kit does not match the ${roof.replace('_', ' ')} roof.`);
    if (!cat('bos').length) warnings.push('No protection & cabling kit.');
    else if (phase && cat('bos').some(l => l.spec.phase && l.spec.phase !== phase)) warnings.push('Protection kit phase does not match the supply.');
    const svc = cat('service').find(l => l.spec.unit === 'kwp');
    if (!svc) warnings.push('No installation line.');
    else if (Math.abs(svc.qty - kwp) > 0.01) warnings.push(`Installation is ${svc.qty} kWp but the panels add up to ${kwp.toFixed(2)} kWp.`);
  }
  const { kwh } = usageKwh(project);
  return {
    lines: priced, errors, warnings, total, panels, kwp,
    monthlyGen: Math.round(kwp * CFG.YIELD_KWH_PER_KWP_MONTH),
    offset: kwh ? Math.round(kwp * CFG.YIELD_KWH_PER_KWP_MONTH / kwh * 100) : null,
  };
}

// A starting list from the case answers, following plan() + rebalance() in sq01-decide.js.
export function suggest(project, catalog) {
  const byCat = c => catalog.filter(p => p.spec && p.spec.category === c);
  const panel = byCat('panel').sort((a, b) => (b.spec.watt || 0) - (a.spec.watt || 0))[0];
  if (!panel) return [];
  const phase = phaseOf(project.phase) || 'single';
  const pk = panel.spec.watt / 1000;
  const { kwh } = usageKwh(project);
  const cap = Math.floor(CFG.PHASE_MAX_KWP[phase] / pk);
  let n = Math.min(cap, Math.max(CFG.MIN_PANELS, Math.ceil(kwh / CFG.YIELD_KWH_PER_KWP_MONTH / pk)));
  const battery = /^yes/i.test(String(project.battery || ''));
  const pref = c => (c.spec.type === (battery ? 'hybrid' : 'ongrid') ? 0 : 1);
  const invs = byCat('inverter')
    .filter(c => c.spec.phase === phase && c.spec.kwac <= CFG.PHASE_CAP_KWAC[phase] && (!battery || c.spec.type === 'hybrid'));
  let inv = invs.filter(c => c.spec.kwac + 1e-9 >= n * pk / CFG.MAX_DC_AC)
    .sort((a, b) => (pref(a) - pref(b)) || (a.spec.kwac - b.spec.kwac) || (a.price - b.price))[0];
  if (!inv && invs.length) {
    // No inverter is big enough (e.g. 3-phase + battery with only a 10 kW hybrid): size to the largest one.
    inv = invs.sort((a, b) => (b.spec.kwac - a.spec.kwac) || (pref(a) - pref(b)) || (a.price - b.price))[0];
    n = Math.max(1, Math.floor(inv.spec.kwac * CFG.MAX_DC_AC / pk));
  }
  const kwp = +(n * pk).toFixed(2);
  const out = [{ part: panel.part, qty: n }];
  if (inv) out.push({ part: inv.part, qty: 1 });
  if (battery) {
    const bat = byCat('battery')[0];
    // Same rule as the bot (sq01-decide.js plan()): the battery covers the night share of the system's own output.
    if (bat) out.push({ part: bat.part, qty: Math.max(1, Math.ceil(Math.min(kwh, kwp * CFG.YIELD_KWH_PER_KWP_MONTH) / 30 * CFG.BATTERY_SHARE_OF_DAILY / (bat.spec.kwh || 5))) });
  }
  const roof = roofOf(project.roof_type || '') || 'metal_deck';
  const mount = byCat('mounting').find(c => c.spec.roof === roof) || byCat('mounting')[0];
  if (mount) out.push({ part: mount.part, qty: n });
  const bos = byCat('bos').find(c => c.spec.phase === phase);
  if (bos) out.push({ part: bos.part, qty: 1 });
  const svc = byCat('service').find(c => c.spec.unit === 'kwp');
  if (svc) out.push({ part: svc.part, qty: kwp });
  const rank = l => ORDER.indexOf((catalog.find(p => p.part === l.part)?.spec || {}).category);
  return out.sort((a, b) => rank(a) - rank(b));
}
