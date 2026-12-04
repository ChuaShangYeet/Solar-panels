// Case study page script: sizing calculator, sidebar highlight, section entrances.
(() => {
  // ── Sizing calculator: the same rules as SQ-01 (n8n/sq01-decide.js, CFG + plan + rebalance) ──
  const CFG = {
    YIELD_KWH_PER_KWP_MONTH: 105,
    LAYOUT_FACTOR: 1.25,
    RM_PER_KWH: 0.4443,
    PHASE_CAP_KWAC: { single: 5, three: 15 },
    PHASE_MAX_KWP: { single: 7.44, three: 19.84 },
    MAX_DC_AC: 1.5,
    BATTERY_SHARE_OF_DAILY: 0.35,
    MIN_PANELS: 4,
  };
  const PANEL_KW = 0.62, PANEL_M2 = 2.69, BATTERY_KWH = 5;
  // Largest inverter in the demo catalogue per phase and type (on-grid / hybrid).
  const MAX_INV = { single: { ongrid: 5, hybrid: 5 }, three: { ongrid: 15, hybrid: 10 } };

  const $ = id => document.getElementById(id);
  const bill = $('bill'), roof = $('roof'), bat = $('bat');
  if (!bill) return;
  const fmt = n => n.toLocaleString('en-MY');
  const round2 = n => Math.round(n * 100) / 100;

  function size() {
    const rm = Number(bill.value);
    const phase = document.querySelector('input[name=phase]:checked').value;
    const area = Number(roof.value) || 0;
    const battery = bat.checked;
    const kwh = Math.round(rm / CFG.RM_PER_KWH);
    const wanted = Math.max(CFG.MIN_PANELS, Math.ceil(kwh / CFG.YIELD_KWH_PER_KWP_MONTH / PANEL_KW));
    const phaseCap = Math.floor(CFG.PHASE_MAX_KWP[phase] / PANEL_KW);
    const maxKwac = MAX_INV[phase][battery ? 'hybrid' : 'ongrid'];
    const invCap = Math.floor((maxKwac * CFG.MAX_DC_AC + 1e-9) / PANEL_KW);
    const roofCap = area > 0 ? Math.floor(area / (PANEL_M2 * CFG.LAYOUT_FACTOR)) : Infinity;

    let panels = wanted, why = '';
    if (panels > roofCap) { panels = Math.max(1, roofCap); why = `Capped at ${roofCap} panels: that is what fits on ${fmt(area)} m² with room for walkways (2.69 m² per panel + 25%).`; }
    if (panels > Math.min(phaseCap, invCap)) {
      if (invCap < phaseCap) { panels = invCap; why = `Capped at ${invCap} panels: with a battery, the largest three-phase hybrid inverter is ${maxKwac} kW.`; }
      else { panels = phaseCap; why = phase === 'single'
        ? `Capped at ${phaseCap} panels: a single-phase home is limited to a 5 kW inverter under Solar ATAP.`
        : `Capped at ${phaseCap} panels: the Solar ATAP limit for a three-phase home (15 kW inverter).`; }
    }
    if (roofCap < CFG.MIN_PANELS && area > 0) why = `Only ${Math.max(roofCap, 0)} panels fit on ${fmt(area)} m². The bot would pass this roof to an engineer.`;
    if (!why) why = `${panels} panels cover the bill: ${fmt(kwh)} kWh a month at 105 kWh per kWp.`;

    const kwp = round2(panels * PANEL_KW);
    const gen = Math.round(kwp * CFG.YIELD_KWH_PER_KWP_MONTH);
    const cover = Math.min(100, Math.round(gen / kwh * 100));
    const needKw = round2(kwp / CFG.MAX_DC_AC);
    let batNote = '';
    if (battery) {
      const daily = Math.min(kwh, gen) / 30;
      const mods = Math.max(1, Math.ceil(daily * CFG.BATTERY_SHARE_OF_DAILY / BATTERY_KWH));
      batNote = `, ${mods} × ${BATTERY_KWH} kWh battery`;
    }

    $('billOut').textContent = 'RM' + fmt(rm);
    set('oPanels', String(panels));
    set('oKwp', kwp.toFixed(2) + ' kWp');
    set('oGen', fmt(gen) + ' kWh');
    $('oCover').textContent = `${cover}% of ${fmt(kwh)} kWh used`;
    set('oInv', '≥ ' + needKw.toFixed(2) + ' kW');
    $('oInvNote').textContent = `${battery ? 'hybrid' : 'on-grid'}, ${phase}-phase${batNote}`;
    $('oWhy').textContent = why;
  }
  function set(id, text) {
    const el = $(id);
    if (el.textContent === text) return;
    el.textContent = text;
    el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump');
  }
  ['input', 'change'].forEach(ev => document.getElementById('calc').addEventListener(ev, size));
  size();

  // ── Sidebar: highlight the section in view ──
  const links = [...document.querySelectorAll('.side-nav a')];
  const byId = new Map(links.map(a => [a.getAttribute('href').slice(1), a]));
  const spy = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (!e.isIntersecting) return;
      links.forEach(a => a.classList.remove('on'));
      const a = byId.get(e.target.id);
      if (a) a.classList.add('on');
    });
  }, { rootMargin: '-35% 0px -60% 0px' });
  byId.forEach((_, id) => { const s = document.getElementById(id); if (s) spy.observe(s); });

  // ── Entrances: each section's parts rise in once ──
  const reveal = new IntersectionObserver(entries => {
    entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); reveal.unobserve(e.target); } });
  }, { rootMargin: '0px 0px -8% 0px' });
  document.querySelectorAll('.reveal').forEach(el => reveal.observe(el));
})();
