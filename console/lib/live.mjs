// Live backend: SuiteCRM V8 API + the WhatsApp bot (:3200) + n8n (SQ-01 webhook and public API).
// Every function returns plain objects; the server never talks to these systems directly.
import { parseProduct, parseCase, normPhone } from './shape.mjs';

const E = process.env;
const CRM = String(E.SUITECRM_URL || '').replace(/\/+$/, '');
const BOT = String(E.BOT_URL || 'http://chatbot-bot-solar-quote-1:3200').replace(/\/+$/, '');
const N8N = String(E.N8N_URL || 'http://hermes-n8n-vps:5678').replace(/\/+$/, '');
const SECRET = E.N8N_FORWARD_SECRET || '';
const N8N_KEY = E.N8N_API_KEY || '';
const SQ01_ID = E.SQ01_WORKFLOW_ID || 'SALESQ01CHAT0001';

export const mode = 'live';
export function missingConfig() {
  const need = ['SUITECRM_URL', 'SUITECRM_OAUTH_CLIENT_ID', 'SUITECRM_OAUTH_CLIENT_SECRET', 'SUITECRM_USER', 'SUITECRM_PASS', 'N8N_FORWARD_SECRET'];
  return need.filter(k => !E[k]);
}

async function fetchJson(url, opts = {}, timeout = 20000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeout);
  try {
    const r = await fetch(url, { ...opts, signal: ctl.signal });
    const text = await r.text();
    let json = null;
    try { json = text ? JSON.parse(text) : {}; } catch { json = { raw: text.slice(0, 300) }; }
    return { status: r.status, ok: r.ok, json };
  } finally { clearTimeout(t); }
}

// ── SuiteCRM ─────────────────────────────────────────────────────────────
let tok = { value: '', exp: 0 };
async function crmToken(force = false) {
  if (!force && tok.value && Date.now() < tok.exp) return tok.value;
  const body = new URLSearchParams({
    grant_type: 'password', client_id: E.SUITECRM_OAUTH_CLIENT_ID, client_secret: E.SUITECRM_OAUTH_CLIENT_SECRET,
    username: E.SUITECRM_USER, password: E.SUITECRM_PASS,
  });
  const r = await fetchJson(`${CRM}/Api/access_token`, { method: 'POST', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
  if (!r.ok || !r.json.access_token) throw new Error(`SuiteCRM login failed (${r.status})`);
  tok = { value: r.json.access_token, exp: Date.now() + (Number(r.json.expires_in || 3600) - 60) * 1000 };
  return tok.value;
}
async function crm(method, path, { query, body } = {}) {
  const qs = query ? '?' + new URLSearchParams(query).toString() : '';
  const call = async (force) => fetchJson(`${CRM}/Api/V8/${path}${qs}`, {
    method,
    headers: { Authorization: `Bearer ${await crmToken(force)}`, Accept: 'application/vnd.api+json', 'Content-Type': 'application/vnd.api+json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  let r = await call(false);
  if (r.status === 401) r = await call(true);
  if (!r.ok) throw new Error(`SuiteCRM ${method} ${path.split('/').slice(0, 3).join('/')} → ${r.status}`);
  return r.json;
}
const list = (module, { fields, size = 100, sort = '-date_entered', filter = {} } = {}) => {
  const query = { 'page[size]': String(size), sort };
  if (fields) query[`fields[${module}]`] = fields;
  for (const [k, v] of Object.entries(filter)) query[`filter[${k}][eq]`] = v;
  return crm('GET', `module/${module}`, { query }).then(j => j.data || []);
};

export async function products() {
  // Same fields SQ-01 reads, so the console shows exactly what the bot prices from.
  const rows = await list('AOS_Products', { fields: 'name,price,part_number,description', sort: 'name' });
  return rows.map(parseProduct).filter(p => p.name);
}

export async function cases() {
  const rows = await list('Cases', { size: 100 });
  return rows.map(parseCase).filter(c => c.case_no);
}
export async function getCase(id) {
  const j = await crm('GET', `module/Cases/${encodeURIComponent(id)}`);
  return j.data ? parseCase(j.data) : null;
}
export async function updateCase(id, attributes) {
  await crm('PATCH', 'module', { body: { data: { type: 'Cases', id, attributes } } });
}
export async function addNote(parentType, parentId, name, description) {
  await crm('POST', 'module', { body: { data: { type: 'Notes', attributes: { name: name.slice(0, 250), description, parent_type: parentType, parent_id: parentId } } } });
}

export async function quotes() {
  const rows = await list('AOS_Quotes', { size: 100 });
  return rows.map(r => {
    const a = r.attributes || {};
    return {
      id: r.id, name: String(a.name || ''), number: a.number || '', total: Number(a.total_amount || 0),
      stage: a.stage || '', created: a.date_entered || '', contact_id: a.billing_contact_id || '', assigned_user_id: a.assigned_user_id || '',
      contact_name: a.billing_contact || '', address: a.billing_address_street || '',
      whatsapp: /^\[WA\]/.test(String(a.name || '')),
    };
  });
}

// CRM users, for showing who a case or quote is assigned to. Cached 10 min.
let userCache = { at: 0, map: null };
export async function users() {
  if (userCache.map && Date.now() - userCache.at < 600e3) return userCache.map;
  const rows = await list('Users', { size: 100, sort: 'last_name' });
  userCache = { at: Date.now(), map: new Map(rows.map(r => [r.id, decodeName(r.attributes)])) };
  return userCache.map;
}
const decodeName = a => String(a.full_name || a.name || `${a.first_name || ''} ${a.last_name || ''}`).trim();

export async function contacts() {
  const rows = await list('Contacts', { fields: 'first_name,last_name,phone_mobile,email1,primary_address_street,date_entered', size: 100 });
  return rows.map(r => {
    const a = r.attributes || {};
    return {
      id: r.id, name: `${a.first_name || ''} ${a.last_name || ''}`.trim(), phone: a.phone_mobile || '',
      phone_norm: normPhone(a.phone_mobile), email: a.email1 || '', address: a.primary_address_street || '', created: a.date_entered || '',
    };
  });
}
export const crmLink = (module, id) => (CRM ? `${CRM}/index.php?module=${module}&action=DetailView&record=${encodeURIComponent(id)}` : '');

// ── n8n: live conversation memory of SQ-01 (workflow static data) ────────
export async function sessions() {
  if (!N8N_KEY) return { available: false, reason: 'N8N_API_KEY is not set, so live chat state cannot be read.', sessions: {} };
  const r = await fetchJson(`${N8N}/api/v1/workflows/${SQ01_ID}`, { headers: { 'X-N8N-API-KEY': N8N_KEY, Accept: 'application/json' } });
  if (!r.ok) return { available: false, reason: `n8n API returned ${r.status}.`, sessions: {} };
  const sd = r.json.staticData || {};
  return { available: true, sessions: (sd.global && sd.global.sessions) || sd.sessions || {} };
}

// The same staff_proposal event the SQ-03 form sends. SQ-01 prices it from the CRM and sends it.
export async function sendProposal(body) {
  const r = await fetchJson(`${N8N}/webhook/sales-chat`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-webhook-secret': SECRET }, body: JSON.stringify(body),
  }, 60000);
  return interpretSq01(r);
}
function interpretSq01(r) {
  // Mirrors n8n/sq03-result.js: only ok === true means the bot sent the message.
  const j = r.json || {};
  if (j.ok === true) return { ok: true };
  const raw = String((j.error && (j.error.message || j.error)) || j.message || (r.ok ? 'SQ-01 did not confirm the send' : `SQ-01 returned ${r.status}`));
  const inner = raw.match(/"error":"([^"]+)"/);
  return { ok: false, error: (inner ? inner[1] : raw).slice(0, 300) };
}

// ── WhatsApp bot ─────────────────────────────────────────────────────────
export async function botHealth() {
  try {
    const r = await fetchJson(`${BOT}/health`, {}, 5000);
    return { reachable: r.ok, connected: !!r.json.connected };
  } catch { return { reachable: false, connected: false }; }
}
export async function sendWhatsApp({ to, text, jid }) {
  const r = await fetchJson(`${BOT}/send`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-webhook-secret': SECRET },
    body: JSON.stringify({ to, text, ...(jid ? { jid } : {}) }),
  }, 30000);
  if (r.ok && r.json.ok) return { ok: true, id: r.json.id || '' };
  return { ok: false, error: String(r.json.error || `bot returned ${r.status}`) };
}

export async function crmHealth() {
  try { await crmToken(); return true; } catch { return false; }
}
