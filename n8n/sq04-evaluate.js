// SQ-04 · Evaluate Roof — trust the satellite estimate only when it is clearly about this building.
const b = $('Check & Prepare').first().json;
const geo = $('Geocode Address').first().json || {};
const sol = $('Solar API Roof').first().json || {};
const PANEL_M2 = 2.69;                    // 620 W panel, same as the CRM spec
const RANGE = { home: [15, 400], shop: [15, 1500], factory: [30, 20000], other: [15, 20000] };

let ok = false, reason = '', area = 0, maxPanels = 0;
const g = (geo.results || [])[0];
if (geo.status !== 'OK' || !g) reason = `geocode: ${geo.status || geo.error?.message || 'failed'}`;
else if (g.partial_match || g.geometry?.location_type !== 'ROOFTOP') reason = `geocode not precise (${g.geometry?.location_type || '?'}${g.partial_match ? ', partial' : ''})`;
else if (!sol.solarPotential) reason = `solar api: ${sol.error?.message || 'no data'}`.slice(0, 200);
else {
  area = Number(sol.solarPotential.maxArrayAreaMeters2 || 0);
  maxPanels = Math.floor(area / PANEL_M2);
  const [lo, hi] = RANGE[b.project.type] || RANGE.other;
  if (!(area >= lo && area <= hi)) reason = `roof area ${Math.round(area)} m² outside plausible range ${lo}-${hi} m² (shared terrace roof?)`;
  else if (maxPanels < 4) reason = `room for only ${maxPanels} panels`;
  else ok = true;
}
return [{ json: { ok, reason, area_m2: Math.round(area), max_panels: maxPanels, source: 'google_solar_api' } }];
