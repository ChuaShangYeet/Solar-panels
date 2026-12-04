// SQ-04 · Check & Prepare
// Called by SQ-01 when a customer gives an address instead of a roof size.
// Automatic roof estimate needs $env.GOOGLE_SOLAR_API_KEY (Geocoding + Solar API enabled).
// Without it, or when the result isn't trustworthy, the request goes to staff.
const req = $input.first().json;
const headers = req.headers || {};
const secret = $env.N8N_FORWARD_SECRET || '';
if (!secret || headers['x-webhook-secret'] !== secret) return [];
const b = req.body || {};
const phone = String(b.phone || '').replace(/\D/g, '');
if (!phone || !b.address) return [];
if (!/^http:\/\/[a-z0-9-]+:3200$/.test(String(b.bot_url || ''))) return [];
return [{ json: {
  phone,
  jid: String(b.jid || ''),
  bot_url: b.bot_url,
  lang: ['en', 'ms', 'zh'].includes(b.lang) ? b.lang : 'en',
  address: String(b.address).slice(0, 300),
  customer_name: String(b.customer_name || '').slice(0, 100),
  project: b.project || {},
  has_key: !!($env.GOOGLE_SOLAR_API_KEY || ''),
} }];
