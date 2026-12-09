// SQ-02 · Check & Prepare
// Accepts either one product (Scenario 1: product + qty) or a product list (Scenario 2: items[]).
// Called by SQ-01 (Execute Workflow), so no secret check is needed here.
const b = $('Called by SQ-01').first().json.data || {};
const c = b.customer || {};
const botUrl = $('Config').first().json.bot_url;   // bot_url in SQ Settings
if (!c.name || !c.phone) return [];
if (!/^https?:\/\/[\w.-]+(:\d+)?(\/[\w.\/-]*)?$/.test(botUrl)) return [];

let items = [];
if (Array.isArray(b.items) && b.items.length) {
  items = b.items
    .filter(it => it && it.product_id && Number(it.qty) > 0)
    .slice(0, 50)
    .map(it => ({ name: String(it.name || '').trim() || 'Item', product_id: String(it.product_id), qty: Number(it.qty) }));
} else if (b.product && b.product.id) {
  items = [{ name: String(b.product.name || ''), product_id: String(b.product.id), qty: Number(b.qty) > 0 ? Math.floor(Number(b.qty)) : 1 }];
}
if (!items.length) return [];

const name = String(c.name).trim();
const parts = name.split(/\s+/);
return [{ json: {
  bot_url: botUrl,
  to: String(b.phone || '').replace(/\D/g, ''),
  jid: String(b.jid || ''),
  lang: ['en', 'ms', 'zh'].includes(b.lang) ? b.lang : 'en',
  items,
  customer: {
    name,
    first_name: parts.length > 1 ? parts[0] : '',
    last_name: parts.length > 1 ? parts.slice(1).join(' ') : parts[0],
    phone: String(c.phone || ''),
    email: String(c.email || ''),
    address: String(c.address || ''),
    company: c.company && c.company !== '-' ? String(c.company).trim().slice(0, 100) : '',   // '' = home customer
  },
} }];
