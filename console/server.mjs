// Solar Sales Console: a staff web interface over SuiteCRM and the WhatsApp quotation bot.
// No dependencies (Node 20+). Run: node server.mjs   ·   Demo data: CONSOLE_MOCK=1 node server.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { checkList, suggest } from './public/rules.js';
import { normPhone } from './lib/shape.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const E = process.env;
const B = E.CONSOLE_MOCK === '1' ? await import('./lib/mock.mjs') : await import('./lib/live.mjs');
const PORT = Number(E.PORT || 8080);
const DATA = path.resolve(E.CONSOLE_DATA_DIR || path.join(DIR, 'data'));
fs.mkdirSync(DATA, { recursive: true });

// ── staff accounts: CONSOLE_USERS="name:password,name2:password2" ────────
const USERS = new Map(String(E.CONSOLE_USERS || (B.mode === 'demo' ? 'demo:demo' : ''))
  .split(',').map(x => x.trim()).filter(Boolean).map(x => { const i = x.indexOf(':'); return [x.slice(0, i), x.slice(i + 1)]; })
  .filter(([u, p]) => u && p));
if (!USERS.size) { console.error('Set CONSOLE_USERS="name:password,..." before starting.'); process.exit(1); }
const missing = B.missingConfig();
if (missing.length) { console.error('Missing environment variables: ' + missing.join(', ')); process.exit(1); }
const KEY = E.SESSION_SECRET || crypto.randomBytes(32).toString('hex');   // random → logins reset on restart
const SECURE = E.COOKIE_SECURE === '1';
const DAY = 24 * 3600e3;

const sign = v => crypto.createHmac('sha256', KEY).update(v).digest('base64url');
const sameText = (a, b) => {
  const x = crypto.createHash('sha256').update(String(a)).digest(), y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
};
function userOf(req) {
  const m = String(req.headers.cookie || '').match(/(?:^|;\s*)ssc=([^;]+)/);
  if (!m) return null;
  const [u64, exp, sig] = decodeURIComponent(m[1]).split('.');
  if (!u64 || !exp || !sig || !sameText(sig, sign(`${u64}.${exp}`)) || Date.now() > Number(exp)) return null;
  const user = Buffer.from(u64, 'base64url').toString();
  return USERS.has(user) ? user : null;
}
const cookie = (v, maxAge) => `ssc=${v}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${SECURE ? '; Secure' : ''}`;

// ── small rate limiter (login attempts, outbound WhatsApp) ───────────────
const buckets = new Map();
function allow(key, max, windowMs) {
  const now = Date.now();
  const hits = (buckets.get(key) || []).filter(t => now - t < windowMs);
  if (hits.length >= max) { buckets.set(key, hits); return false; }
  hits.push(now); buckets.set(key, hits); return true;
}

// ── audit log: every action a staff member takes, one JSON line each ─────
const AUDIT = path.join(DATA, 'audit.jsonl');
function audit(user, action, detail) {
  fs.appendFileSync(AUDIT, JSON.stringify({ at: new Date().toISOString(), user, action, ...detail }) + '\n');
}
function readAudit(limit = 200) {
  try {
    return fs.readFileSync(AUDIT, 'utf8').trim().split('\n').filter(Boolean).slice(-limit).map(l => JSON.parse(l)).reverse();
  } catch { return []; }
}

// ── caches (catalogue changes rarely; everything else is read live) ──────
let prodCache = { at: 0, data: null };
async function products(force) {
  if (!force && prodCache.data && Date.now() - prodCache.at < 60e3) return prodCache.data;
  prodCache = { at: Date.now(), data: await B.products() };
  return prodCache.data;
}

// ── helpers ──────────────────────────────────────────────────────────────
const sessionSummary = (phone, s, contactsByPhone, casesByNo) => {
  const hist = s.history || [];
  const last = hist[hist.length - 1] || null;
  const c = contactsByPhone.get(phone);
  const k = s.case_no ? casesByNo.get(s.case_no) : null;
  return {
    phone, state: s.state || 'idle', waiting_case: !!s.waitingCase, case_no: s.case_no || '', case_id: k ? k.id : '',
    lang: s.lang || '', updated: s.updated || 0, name: (s.details && s.details.name) || (c && c.name) || '',
    contact_id: c ? c.id : '', last: last ? { r: last.r, t: last.t } : null, cart_lines: (s.cart || []).length,
  };
};
// SuiteCRM V8 returns ISO dates with an offset ("2026-11-30T01:43:00+00:00"); older setups give "YYYY-MM-DD HH:MM:SS" in UTC.
const crmMs = v => { const t = String(v || '').replace(' ', 'T'); return t ? Date.parse(/(Z|[+-]\d\d:?\d\d)$/.test(t) ? t : t + 'Z') || 0 : 0; };
const bySortDate = (a, b) => crmMs(b.created) - crmMs(a.created);
async function chatsSnapshot() {
  const [ss, cs, ks] = await Promise.all([B.sessions(), B.contacts().catch(() => []), B.cases().catch(() => [])]);
  const contactsByPhone = new Map(cs.filter(c => c.phone_norm).map(c => [c.phone_norm, c]));
  const casesByNo = new Map(ks.map(k => [k.case_no, k]));
  const list = Object.entries(ss.sessions || {}).map(([p, s]) => sessionSummary(p, s, contactsByPhone, casesByNo)).sort((a, b) => b.updated - a.updated);
  return { ss, list, contactsByPhone, casesByNo, contacts: cs };
}

// ── API ──────────────────────────────────────────────────────────────────
const routes = [];
const route = (method, pattern, fn, open = false) => routes.push({ method, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), fn, open });

route('POST', '/api/login', async ({ req, body, res }) => {
  const ip = req.socket.remoteAddress || '';
  if (!allow('login:' + ip, 10, 15 * 60e3)) return [429, { error: 'Too many attempts. Try again in 15 minutes.' }];
  const u = String(body.user || '').trim(), p = String(body.password || '');
  const ok = USERS.has(u) && sameText(USERS.get(u), p);
  if (!ok) return [401, { error: 'Wrong name or password.' }];
  const u64 = Buffer.from(u).toString('base64url'), exp = Date.now() + 12 * 3600e3;
  res.setHeader('Set-Cookie', cookie(encodeURIComponent(`${u64}.${exp}.${sign(`${u64}.${exp}`)}`), 12 * 3600));
  audit(u, 'login', {});
  return [200, { user: u, mode: B.mode }];
}, true);
route('POST', '/api/logout', async ({ res }) => { res.setHeader('Set-Cookie', cookie('', 0)); return [200, { ok: true }]; }, true);
route('GET', '/api/me', async ({ user }) => [200, { user, mode: B.mode }], true);

route('GET', '/api/overview', async () => {
  const [ks, qs, chats, bot, crmOk] = await Promise.all([
    B.cases(), B.quotes(), chatsSnapshot(), B.botHealth(), B.crmHealth(),
  ]);
  const wa = qs.filter(q => q.whatsapp && crmMs(q.created) >= Date.now() - 30 * DAY);
  const open = ks.filter(k => k.open).sort(bySortDate);
  return [200, {
    open_cases: open.length,
    oldest_open_hours: open.length ? Math.round((Date.now() - crmMs(open[open.length - 1].created)) / 3600e3) : 0,
    quotes_30d: wa.length, quoted_30d: wa.reduce((n, q) => n + q.total, 0),
    chats_24h: chats.list.filter(c => Date.now() - c.updated < DAY).length,
    chats_available: chats.ss.available, chats_reason: chats.ss.reason || '',
    awaiting_details: chats.list.filter(c => c.state === 'collect_details').length,
    in_proposal: chats.list.filter(c => c.state === 'proposal').length,
    health: { crm: crmOk, bot_reachable: bot.reachable, bot_connected: bot.connected, n8n_api: chats.ss.available },
    recent_cases: open.slice(0, 5),
    recent_chats: chats.list.slice(0, 6),
    activity: readAudit(8).filter(a => a.action !== 'login'),
  }];
});

route('GET', '/api/products', async ({ url }) => [200, { products: await products(url.searchParams.get('fresh') === '1') }]);

const assigneeName = (us, uid) => (uid ? us.get(uid) || 'Unknown user' : '');
route('GET', '/api/cases', async () => {
  const [ks, ss, us] = await Promise.all([B.cases(), B.sessions(), B.users().catch(() => new Map())]);
  const byNo = new Map(Object.entries(ss.sessions || {}).map(([p, s]) => [s.case_no, { phone: p, state: s.state, waiting: !!s.waitingCase }]));
  const list = ks.map(k => ({ ...k, description: undefined, assigned_to: assigneeName(us, k.assigned_user_id), chat: byNo.get(k.case_no) || null }))
    .sort((a, b) => (b.open - a.open) || bySortDate(a, b));
  return [200, { cases: list, chats_available: ss.available }];
});
route('GET', '/api/cases/:id', async ({ params }) => {
  const k = await B.getCase(params.id);
  if (!k) return [404, { error: 'Case not found in SuiteCRM.' }];
  const [cat, chats] = await Promise.all([products(), chatsSnapshot()]);
  const entry = Object.entries(chats.ss.sessions || {}).find(([, s]) => s.case_no === k.case_no);
  const s = entry ? entry[1] : null;
  return [200, {
    case: { ...k, assigned_to: assigneeName(await B.users().catch(() => new Map()), k.assigned_user_id) }, crm_url: B.crmLink('Cases', k.id),
    chat: s ? { phone: entry[0], state: s.state, waiting: !!s.waitingCase, project: s.project || {}, history: s.history || [] } : null,
    chats_available: chats.ss.available,
    contact: chats.contactsByPhone.get(normPhone(k.phone)) || null,
    suggestion: suggest(k, cat),
    history: readAudit(500).filter(a => a.case_no === k.case_no),
  }];
});
route('POST', '/api/cases/:id/proposal', async ({ params, body, user }) => {
  const k = await B.getCase(params.id);
  if (!k) return [404, { error: 'Case not found in SuiteCRM.' }];
  if (!k.open) return [409, { error: `Case ${k.case_no} is closed in SuiteCRM.` }];
  const lines = (Array.isArray(body.lines) ? body.lines : []).slice(0, 50)
    .map(l => ({ part: String(l.part || '').trim().toUpperCase(), qty: Math.round(Number(l.qty) * 100) / 100 }));
  if (!lines.length) return [422, { error: 'Add at least one product line.' }];
  const note = String(body.note || '').trim().slice(0, 300);
  const check = checkList(lines, await products(true), k);
  if (check.errors.length) return [422, { error: check.errors.join(' ') }];
  if (check.warnings.length && !body.accept_warnings) return [409, { error: 'The list breaks some sizing rules.', warnings: check.warnings }];
  const r = await B.sendProposal({ event: 'staff_proposal', case_no: k.case_no, lines, note });
  audit(user, r.ok ? 'proposal_sent' : 'proposal_failed', { case_no: k.case_no, phone: k.phone, lines, note, total: check.total, error: r.error || undefined, warnings: check.warnings });
  if (!r.ok) return [502, { error: r.error }];
  // CRM bookkeeping is best-effort: the customer already has the list.
  const crmNotes = [];
  await B.addNote('Cases', k.id, `Proposal sent on WhatsApp by ${user}`,
    [...lines.map(l => `${l.part} x ${l.qty}`), `Estimated total RM${check.total.toFixed(2)} (${check.kwp.toFixed(2)} kWp)`, note && `Note to customer: ${note}`,
      check.warnings.length && `Accepted rule warnings: ${check.warnings.join(' | ')}`].filter(Boolean).join('\n')).catch(e => crmNotes.push('note: ' + e.message));
  await B.updateCase(k.id, { status: 'Open_Pending Input' }).catch(e => crmNotes.push('status: ' + e.message));
  return [200, { ok: true, total: check.total, crm_warnings: crmNotes }];
});
route('POST', '/api/cases/:id/close', async ({ params, body, user }) => {
  const k = await B.getCase(params.id);
  if (!k) return [404, { error: 'Case not found in SuiteCRM.' }];
  const resolution = String(body.resolution || '').trim().slice(0, 500) || `Closed from the sales console by ${user}.`;
  await B.updateCase(k.id, { state: 'Closed', status: 'Closed_Closed', resolution });
  audit(user, 'case_closed', { case_no: k.case_no, phone: k.phone, resolution });
  return [200, { ok: true }];
});

route('GET', '/api/chats', async () => {
  const c = await chatsSnapshot();
  return [200, { chats: c.list, available: c.ss.available, reason: c.ss.reason || '' }];
});
route('GET', '/api/chats/:phone', async ({ params }) => {
  const phone = String(params.phone).replace(/\D/g, '');
  const [c, qs, cat] = await Promise.all([chatsSnapshot(), B.quotes(), products()]);
  const s = (c.ss.sessions || {})[phone];
  const contact = c.contactsByPhone.get(phone) || null;
  if (!s && !contact) return [404, { error: 'No conversation or CRM contact for this number.' }];
  const byId = new Map(cat.map(p => [p.id, p]));
  const staffSends = readAudit(1000).filter(a => a.action === 'whatsapp_sent' && a.to === phone).map(a => ({ r: 'staff', t: a.text, at: a.at, user: a.user }));
  return [200, {
    phone, session: s ? {
      ...sessionSummary(phone, s, c.contactsByPhone, c.casesByNo),
      details: s.details || {}, project: s.project || {}, history: s.history || [],
      product: s.product || null, qty: s.qty || null,
      cart: (s.cart || []).map(l => ({ ...l, name: (byId.get(l.id) || {}).name || '(product removed)', part: (byId.get(l.id) || {}).part || '', price: (byId.get(l.id) || {}).price || 0 })),
    } : null,
    staff_messages: staffSends.reverse(),
    contact, contact_url: contact ? B.crmLink('Contacts', contact.id) : '',
    quotes: contact ? qs.filter(q => q.contact_id === contact.id).sort(bySortDate) : [],
  }];
});
route('POST', '/api/whatsapp/send', async ({ body, user }) => {
  const to = normPhone(body.to);
  const text = String(body.text || '').trim();
  if (!/^\d{7,15}$/.test(to)) return [422, { error: 'Enter a valid WhatsApp number.' }];
  if (!text || text.length > 1000) return [422, { error: 'The message must be 1–1000 characters.' }];
  // WhatsApp bans numbers that blast messages; this is for replying to customers, not campaigns.
  if (!allow('wa-send', 30, 3600e3)) return [429, { error: 'Sending limit reached (30 messages an hour from the console).' }];
  const r = await B.sendWhatsApp({ to, text, jid: String(body.jid || '') });
  audit(user, r.ok ? 'whatsapp_sent' : 'whatsapp_failed', { to, text, error: r.error || undefined });
  return r.ok ? [200, { ok: true }] : [502, { error: `WhatsApp bot: ${r.error}` }];
});

route('GET', '/api/quotes', async () => {
  const [qs, cs, us] = await Promise.all([B.quotes(), B.contacts().catch(() => []), B.users().catch(() => new Map())]);
  const byId = new Map(cs.map(c => [c.id, c]));
  return [200, { quotes: qs.sort(bySortDate).map(q => ({ ...q, phone: (byId.get(q.contact_id) || {}).phone_norm || '', contact_name: q.contact_name || (byId.get(q.contact_id) || {}).name || '', crm_url: B.crmLink('AOS_Quotes', q.id), assigned_to: assigneeName(us, q.assigned_user_id) })) }];
});
route('GET', '/api/activity', async () => [200, { activity: readAudit(200) }]);

// ── HTTP plumbing ────────────────────────────────────────────────────────
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };
const SEC_HEADERS = {
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'",
};
function serveStatic(res, pathname) {
  const rel = pathname === '/' || !path.extname(pathname) ? 'index.html' : pathname.replace(/^\/+/, '');
  const file = path.join(DIR, 'public', rel);
  if (!file.startsWith(path.join(DIR, 'public'))) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { ...SEC_HEADERS, 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(buf);
  });
}
const readBody = req => new Promise((ok, fail) => {
  let s = '';
  req.on('data', c => { s += c; if (s.length > 100_000) { req.destroy(); fail(new Error('body too large')); } });
  req.on('end', () => { try { ok(s ? JSON.parse(s) : {}); } catch { ok({}); } });
  req.on('error', fail);
});

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const json = (st, obj) => { res.writeHead(st, { ...SEC_HEADERS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); };
  if (url.pathname === '/healthz') return json(200, { ok: true, mode: B.mode });
  if (!url.pathname.startsWith('/api/')) return serveStatic(res, url.pathname);
  const r = routes.find(x => x.method === req.method && x.re.test(url.pathname));
  if (!r) return json(404, { error: 'not found' });
  const user = userOf(req);
  if (!r.open && !user) return json(401, { error: 'Please sign in.' });
  // Cross-site form posts can't set custom headers, so this plus SameSite=Strict blocks CSRF.
  if (req.method !== 'GET' && req.headers['x-console'] !== '1') return json(403, { error: 'missing header' });
  try {
    const body = req.method === 'GET' ? {} : await readBody(req);
    const [st, obj] = await r.fn({ req, res, url, body, user, params: url.pathname.match(r.re).groups || {} });
    json(st, obj);
  } catch (e) {
    console.error(`[${req.method} ${url.pathname}]`, e.message);
    json(502, { error: `Could not reach a connected system: ${e.message}` });
  }
}).listen(PORT, () => console.log(`Solar Sales Console (${B.mode}) on http://localhost:${PORT}`));
