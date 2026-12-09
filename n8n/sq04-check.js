// SQ-04 · Check & Prepare
// Called by SQ-01 when a customer gives an address instead of a roof size.
// Automatic roof estimate: roof_check = on in SQ Settings, and the "SQ Google Maps" credential (Geocoding + Solar API).
// When it's off, or the result isn't trustworthy, the request goes to staff.
const cfg = $('Config').first().json;
const b = $('Called by SQ-01').first().json.data || {};
const phone = String(b.phone || '').replace(/\D/g, '');
if (!phone || !b.address) return [];
if (!/^https?:\/\/[\w.-]+(:\d+)?(\/[\w.\/-]*)?$/.test(cfg.bot_url)) return [];
return [{ json: {
  phone,
  jid: String(b.jid || ''),
  bot_url: cfg.bot_url,
  lang: ['en', 'ms', 'zh'].includes(b.lang) ? b.lang : 'en',
  address: String(b.address).slice(0, 300),
  customer_name: String(b.customer_name || '').slice(0, 100),
  project: b.project || {},
  has_key: /^(on|yes|true|1)$/i.test(cfg.roof_check || ''),
} }];
