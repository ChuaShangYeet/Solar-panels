// Solar Desk front end. No framework: hash routes, an escaping html`` helper, event delegation.
import { checkList } from './rules.js';

// ── helpers ──────────────────────────────────────────────────────────────
class Raw { constructor(s) { this.s = s; } }
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = v => v instanceof Raw ? v.s : Array.isArray(v) ? v.map(fmt).join('') : (v === false || v == null) ? '' : esc(v);
const html = (strs, ...vals) => new Raw(strs.reduce((o, s, i) => o + s + (i < vals.length ? fmt(vals[i]) : ''), ''));
const $ = (sel, el = document) => el.querySelector(sel);
const rm = n => 'RM' + Number(n || 0).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const rm0 = n => 'RM' + Math.round(Number(n || 0)).toLocaleString('en-MY');
const crmTime = s => { const t = String(s || '').replace(' ', 'T'); return t ? Date.parse(/(Z|[+-]\d\d:?\d\d)$/.test(t) ? t : t + 'Z') || 0 : 0; };
function ago(ms) {
  if (!ms) return '';
  const m = Math.round((Date.now() - ms) / 60e3);
  if (m < 1) return 'just now'; if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60); if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24); return `${d} day${d > 1 ? 's' : ''} ago`;
}
const phoneFmt = p => (p ? '+' + String(p).replace(/^(60)(\d{2})(\d{3,4})(\d{4})$/, '$1 $2-$3 $4') : '');

async function api(path, body) {
  const r = await fetch(path, body === undefined ? { headers: { 'x-console': '1' } }
    : { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-console': '1' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && path !== '/api/login') { me = null; renderLogin(); throw Object.assign(new Error('signed out'), { quiet: true }); }
  if (!r.ok) throw Object.assign(new Error(j.error || `Request failed (${r.status})`), { status: r.status, data: j });
  return j;
}
function toast(msg, bad = false) {
  const t = document.createElement('div');
  t.className = 'toast' + (bad ? ' bad' : ''); t.textContent = msg; t.setAttribute('role', 'status');
  document.body.append(t); setTimeout(() => t.remove(), bad ? 6000 : 3500);
}
function modal(content, { onOk, okLabel = 'Confirm', danger = false } = {}) {
  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  bg.innerHTML = html`<div class="card modal" role="dialog" aria-modal="true">${content}
    <div class="actions"><button class="btn" data-x>Cancel</button><button class="btn ${danger ? 'danger' : 'primary'}" data-ok>${okLabel}</button></div></div>`.s;
  const close = () => { bg.remove(); document.removeEventListener('keydown', key); };
  const key = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', key);
  bg.addEventListener('click', async e => {
    if (e.target === bg || e.target.closest('[data-x]')) return close();
    const ok = e.target.closest('[data-ok]');
    if (!ok) return;
    ok.disabled = true;
    try { if ((await onOk(bg)) !== false) close(); } finally { ok.disabled = false; }
  });
  document.body.append(bg);
  ($('textarea, input', bg) || $('[data-ok]', bg)).focus();
}

const STATE = {
  idle: ['Browsing', ''], offer_quote: ['Offered a quote', 'info'], pick_product: ['Choosing a product', 'info'],
  collect_details: ['Giving contact details', 'accent'], quoted: ['Quote sent', 'ok'], project_intake: ['Answering solar questions', 'info'],
  roof_check: ['Roof check running', 'warn'], awaiting_staff: ['Waiting for engineer', 'warn'], proposal: ['Reviewing proposal', 'accent'],
};
const statePill = (state, waiting) => html`<span class="pill ${(STATE[state] || ['', ''])[1]}">${(STATE[state] || [state])[0]}</span>${waiting && state !== 'awaiting_staff' ? html` <span class="pill warn">Engineer case open</span>` : ''}`;
const CATS = [['panel', 'Solar panels'], ['inverter', 'Inverters'], ['battery', 'Batteries'], ['mounting', 'Mounting kits'], ['bos', 'Protection & cabling'], ['service', 'Installation'], ['', 'Other products']];
const catOf = p => (p.spec && p.spec.category) || '';
const specChips = s => !s ? '' : [
  s.watt && `${s.watt} W`, s.area_m2 && `${s.area_m2} m²`, s.kwac && `${s.kwac} kWac`, s.phase && `${s.phase}-phase`,
  s.type && (s.type === 'hybrid' ? 'hybrid' : 'on-grid'), s.tier && s.tier, s.kwh && `${s.kwh} kWh`, s.roof && s.roof.replace('_', ' ') + ' roof', s.unit && `per ${s.unit}`,
].filter(Boolean).map(x => html`<span class="pill">${x}</span>`);

// ── app shell ────────────────────────────────────────────────────────────
let me = null, mode = '', navCounts = { cases: 0 }, health = null;
const app = $('#app');

function renderLogin() {
  app.innerHTML = html`<div class="login"><div class="card">
    <div class="brand"><img src="/icon.svg" alt=""><div>Solar Desk<small>Sales console · SuiteCRM + WhatsApp</small></div></div>
    <form id="login">
      <div><label class="f" for="u">Name</label><input id="u" type="text" autocomplete="username" required></div>
      <div><label class="f" for="p">Password</label><input id="p" type="password" autocomplete="current-password" required></div>
      <div class="err" id="err" role="alert"></div>
      <button class="btn primary" type="submit">Sign in</button>
    </form></div></div>`.s;
  $('#u').focus();
  $('#login').addEventListener('submit', async e => {
    e.preventDefault();
    try {
      const r = await api('/api/login', { user: $('#u').value, password: $('#p').value });
      me = r.user; mode = r.mode || mode; start();
    } catch (err) { $('#err').textContent = err.message; }
  });
}

const NAV = [['overview', 'Overview'], ['cases', 'Sizing cases'], ['chats', 'WhatsApp chats'], ['quotes', 'Quotations'], ['catalogue', 'Catalogue'], ['activity', 'Activity']];
function renderShell() {
  app.innerHTML = html`<div class="shell">
    <aside class="side">
      <div class="brand"><img src="/icon.svg" alt=""><div>Solar Desk<small>Sales console</small></div></div>
      <nav class="nav" id="nav"></nav>
      <div class="foot"><div class="health" id="health"></div>
        <div>Signed in as <b>${me}</b> · <a href="#" id="logout">Sign out</a></div></div>
    </aside>
    <main class="main" id="main"></main></div>`.s;
  $('#logout').addEventListener('click', async e => { e.preventDefault(); await api('/api/logout', {}); me = null; renderLogin(); });
  paintNav();
}
function paintNav() {
  const cur = (location.hash.slice(2) || 'overview').split('/')[0];
  $('#nav').innerHTML = NAV.map(([k, l]) => html`<a href="#/${k}" class="${cur === k ? 'on' : ''}">${l}${k === 'cases' && navCounts.cases ? html`<span class="count">${navCounts.cases}</span>` : ''}</a>`).map(fmt).join('');
  if (health) {
    const h = (ok, label, bad) => html`<span class="${ok ? '' : 'muted'}"><span class="dot" style="color:var(--${ok ? 'ok' : 'bad'})"></span>${ok ? label : bad}</span>`;
    $('#health').innerHTML = html`${h(health.crm, 'SuiteCRM connected', 'SuiteCRM unreachable')}
      ${h(health.bot_connected, 'WhatsApp bot online', health.bot_reachable ? 'WhatsApp not paired' : 'WhatsApp bot unreachable')}
      ${h(health.n8n_api, 'Chat memory readable', 'Chat memory unavailable')}`.s;
  }
}

const VIEWS = {};
let viewToken = 0;
async function route() {
  if (!me) return;
  const [name, ...args] = (location.hash.slice(2) || 'overview').split('/');
  const view = VIEWS[name] || VIEWS.overview;
  paintNav();
  const main = $('#main'), token = ++viewToken;
  main.innerHTML = '<div class="loading">Loading…</div>';
  try {
    const out = await view(...args.map(decodeURIComponent));
    if (token !== viewToken) return;
    main.innerHTML = (mode === 'demo' ? html`<div class="demo"><b>Demo mode.</b> Made-up data. Nothing is read from SuiteCRM or sent on WhatsApp.</div>`.s : '') + out.html.s;
    out.mount && out.mount(main);
    window.scrollTo(0, 0);
  } catch (e) {
    if (e.quiet || token !== viewToken) return;
    main.innerHTML = html`<div class="card pad"><h2>Couldn't load this page</h2><p class="muted">${e.message}</p><button class="btn" id="retry">Try again</button></div>`.s;
    $('#retry').addEventListener('click', route);
  }
}
async function start() {
  renderShell();
  route();
  refreshCounts();
}
async function refreshCounts() {
  try {
    const o = await api('/api/overview');
    navCounts.cases = o.open_cases; health = o.health; paintNav();
  } catch { /* shown on the page itself */ }
}
window.addEventListener('hashchange', route);
setInterval(() => { if (me && document.visibilityState === 'visible') refreshCounts(); }, 60e3);

// ── Overview ─────────────────────────────────────────────────────────────
VIEWS.overview = async () => {
  const o = await api('/api/overview');
  navCounts.cases = o.open_cases; health = o.health; paintNav();
  const kpi = (l, v, s, alert) => html`<div class="card kpi ${alert ? 'alert' : ''}"><div class="l">${l}</div><div class="v num">${v}</div><div class="s">${s}</div></div>`;
  return { html: html`
    <div class="head"><div><h1>Overview</h1><p>Live from SuiteCRM and the WhatsApp quotation bot.</p></div>
      <button class="btn" id="refresh">Refresh</button></div>
    <div class="kpis">
      ${kpi('Cases waiting for an engineer', o.open_cases, o.open_cases ? `Oldest waiting ${o.oldest_open_hours} h` : 'Nothing waiting', o.open_cases > 0)}
      ${kpi('WhatsApp quotations, 30 days', o.quotes_30d, `${rm0(o.quoted_30d)} quoted`)}
      ${kpi('Active chats, 24 h', o.chats_available ? o.chats_24h : '–', o.chats_available ? `${o.in_proposal} reviewing a proposal` : 'Chat memory unavailable')}
      ${kpi('Giving contact details', o.chats_available ? o.awaiting_details : '–', 'Close to a quotation')}
    </div>
    <div class="grid cols-2">
      <section class="card"><div class="section-title"><h2>Waiting for an engineer</h2><a class="btn sm ghost" href="#/cases">All cases</a></div>
        <div class="rows">${o.recent_cases.length ? o.recent_cases.map(c => html`<a class="row-2" href="#/cases/${c.id}">
          <div><b>${c.case_no}</b> · ${c.customer_name || phoneFmt(c.phone)}<div class="small muted">${c.address}</div></div>
          <div class="small muted r">${ago(crmTime(c.created))}</div></a>`) : html`<div class="empty">No open sizing cases.</div>`}</div></section>
      <section class="card"><div class="section-title"><h2>Latest conversations</h2><a class="btn sm ghost" href="#/chats">All chats</a></div>
        <div class="rows">${!o.chats_available ? html`<div class="empty">${o.chats_reason}</div>` : o.recent_chats.length ? o.recent_chats.map(c => html`<a class="row-2" href="#/chats/${c.phone}">
          <div><b>${c.name || phoneFmt(c.phone)}</b> ${statePill(c.state, c.waiting_case)}<div class="small muted">${c.last ? (c.last.r === 'customer' ? '' : 'Bot: ') + c.last.t.slice(0, 90) : ''}</div></div>
          <div class="small muted">${ago(c.updated)}</div></a>`) : html`<div class="empty">No conversations yet.</div>`}</div></section>
    </div>
    ${o.activity.length ? html`<section class="card" style="margin-top:16px"><div class="section-title"><h2>Recent staff activity</h2><a class="btn sm ghost" href="#/activity">All activity</a></div>
      <div class="rows">${o.activity.map(activityRow)}</div></section>` : ''}`,
  mount: () => $('#refresh').addEventListener('click', route) };
};
const ACT = {
  proposal_sent: a => `sent a proposal for ${a.case_no} (${rm(a.total)})`, proposal_failed: a => `tried to send a proposal for ${a.case_no}: ${a.error}`,
  case_closed: a => `closed ${a.case_no}`, whatsapp_sent: a => `messaged ${phoneFmt(a.to)}`, whatsapp_failed: a => `could not message ${phoneFmt(a.to)}: ${a.error}`, login: () => 'signed in',
};
const activityRow = a => html`<div class="row-2"><div><b>${a.user}</b> ${(ACT[a.action] || (() => a.action))(a)}${a.text ? html`<div class="small muted">“${a.text.slice(0, 140)}”</div>` : ''}</div>
  <div class="small muted">${ago(Date.parse(a.at))}</div></div>`;

// ── Sizing cases ─────────────────────────────────────────────────────────
let caseFilter = 'open';
VIEWS.cases = async (id) => {
  if (id) return caseDetail(id);
  const { cases } = await api('/api/cases');
  const shown = cases.filter(c => caseFilter === 'all' || c.open);
  navCounts.cases = cases.filter(c => c.open).length; paintNav();
  return { html: html`
    <div class="head"><div><h1>Sizing cases</h1><p>Solar requests the bot could not size automatically (SuiteCRM Cases named [SOLAR-SIZING]).</p></div>
      <div class="seg" id="seg"><button data-f="open" class="${caseFilter === 'open' ? 'on' : ''}">Open</button><button data-f="all" class="${caseFilter === 'all' ? 'on' : ''}">All</button></div></div>
    <div class="card table-wrap">${shown.length ? html`<table><thead><tr><th>Case</th><th>Customer</th><th>Usage</th><th>Roof · phase · battery</th><th>Why it needs an engineer</th><th>Assigned to</th><th>Chat</th><th class="r">Opened</th></tr></thead><tbody>
      ${shown.map(c => html`<tr class="link" data-href="#/cases/${c.id}">
        <td style="white-space:nowrap"><b>${c.case_no}</b><div>${c.open ? (c.status === 'Open_Pending Input' ? html`<span class="pill info">Proposal sent</span>` : html`<span class="pill warn">Waiting</span>`) : html`<span class="pill">Closed</span>`}</div></td>
        <td>${c.customer_name || '—'}<div class="small muted num">${phoneFmt(c.phone)}</div><div class="small muted">${c.address}</div></td>
        <td class="num">${c.monthly_kwh ? `${c.monthly_kwh} kWh` : c.monthly_bill_rm ? `RM${c.monthly_bill_rm} bill` : '—'}<div class="small muted">${c.project_type}</div></td>
        <td>${[c.roof_type, c.phase && c.phase + '-phase', c.battery && 'battery: ' + c.battery].filter(Boolean).join(' · ')}</td>
        <td class="small">${c.reason}</td>
        <td>${c.assigned_to || html`<span class="pill warn">Unassigned</span>`}</td>
        <td>${c.chat ? statePill(c.chat.state, c.chat.waiting) : html`<span class="small faint">No live chat</span>`}</td>
        <td class="r small muted">${ago(crmTime(c.created))}</td></tr>`)}
      </tbody></table>` : html`<div class="empty">${caseFilter === 'open' ? 'No open sizing cases. New ones appear when a customer gives an address the bot cannot measure.' : 'No sizing cases in SuiteCRM yet.'}</div>`}</div>`,
  mount: el => {
    $('#seg').addEventListener('click', e => { const b = e.target.closest('[data-f]'); if (b) { caseFilter = b.dataset.f; route(); } });
    el.addEventListener('click', e => { const tr = e.target.closest('tr[data-href]'); if (tr) location.hash = tr.dataset.href; });
  } };
};

async function caseDetail(id) {
  const [d, { products }] = await Promise.all([api('/api/cases/' + encodeURIComponent(id)), api('/api/products')]);
  const k = d.case;
  let lines = d.suggestion.map(l => ({ ...l }));
  const solar = products.filter(p => p.spec);
  const options = sel => CATS.map(([c, label]) => {
    const items = products.filter(p => catOf(p) === c);
    return items.length ? html`<optgroup label="${label}">${items.map(p => html`<option value="${p.part}" ${p.part === sel ? 'selected' : ''}>${p.name} · ${rm(p.price)}</option>`)}</optgroup>` : '';
  });
  const lineRow = (l, i) => html`<tr data-i="${i}">
    <td><select data-k="part" aria-label="Product">${!l.part ? html`<option value="">Choose a product…</option>` : ''}${options(l.part)}</select></td>
    <td class="qty"><input type="number" data-k="qty" min="0" step="any" value="${l.qty}" aria-label="Quantity"></td>
    <td class="amt r num" data-amt></td>
    <td class="x"><button class="btn sm ghost" data-del title="Remove line" aria-label="Remove line">✕</button></td></tr>`;
  const facts = [
    ['Customer', html`${k.customer_name || '—'}${d.contact ? html` <span class="pill ok">CRM contact</span>` : ''}`],
    ['WhatsApp', html`<a href="#/chats/${k.phone}">${phoneFmt(k.phone)}</a>`],
    ['Address', html`${k.address}<div><a class="small" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(k.address)}">Open in Google Maps ↗</a></div>`],
    ['Project', k.project_type], ['Usage', k.monthly_kwh ? `${k.monthly_kwh} kWh a month` : k.monthly_bill_rm ? `RM${k.monthly_bill_rm} monthly bill` : 'Not stated'],
    ['Assigned to', k.assigned_to || html`<span class="pill warn">Unassigned</span> <span class="small muted">Assign it in SuiteCRM</span>`],
    ['Roof', k.roof_type], ['Supply', k.phase ? k.phase + '-phase' : ''], ['Battery', k.battery],
  ];
  const canSend = k.open && d.chat && (d.chat.waiting || ['awaiting_staff', 'proposal'].includes(d.chat.state));
  const blocker = !k.open ? 'This case is closed.' : !d.chats_available ? 'The bot’s chat memory cannot be read, so the console cannot confirm the chat is still waiting. SQ-01 will reject the send if it is not.'
    : !d.chat ? 'The bot no longer remembers this conversation (cases are kept 14 days). Message the customer directly instead.'
    : !canSend ? `The chat is not waiting for a proposal (it is “${(STATE[d.chat.state] || [d.chat.state])[0]}”).` : '';

  return { html: html`
    <div class="head"><div><a class="small muted" href="#/cases">← Sizing cases</a><h1>${k.case_no} <span class="pill ${k.open ? 'warn' : ''}">${k.open ? (k.status === 'Open_Pending Input' ? 'Proposal sent' : 'Waiting for engineer') : 'Closed'}</span></h1>
      <p>Opened ${ago(crmTime(k.created))}${d.crm_url ? html` · <a target="_blank" rel="noopener" href="${d.crm_url}">Open in SuiteCRM ↗</a>` : ''}</p></div>
      ${k.open ? html`<button class="btn danger" id="close">Close case</button>` : ''}</div>
    <div class="grid split">
      <div class="grid">
        <section class="card pad"><h2>Customer & site</h2>
          <dl class="facts">${facts.filter(f => f[1]).map(([a, b]) => html`<dt>${a}</dt><dd>${b}</dd>`)}</dl>
          ${k.reason ? html`<div class="reason"><b>Why the bot couldn't size it:</b> ${k.reason}</div>` : ''}
          ${!k.open && k.resolution ? html`<p class="small muted">Resolution: ${k.resolution}</p>` : ''}</section>
        <section class="card"><div class="section-title"><h2>WhatsApp conversation</h2>${d.chat ? statePill(d.chat.state, d.chat.waiting) : ''}</div>
          ${d.chat ? transcript(d.chat.history) : html`<div class="empty">${d.chats_available ? 'No live conversation for this case.' : 'Chat memory unavailable.'}</div>`}</section>
        ${d.history.length ? html`<section class="card"><div class="section-title"><h2>Console history</h2></div><div class="rows">${d.history.map(activityRow)}</div></section>` : ''}
      </div>
      <section class="card">
        <div class="section-title"><h2>Proposal for the customer</h2>
          <div class="toolbar"><button class="btn sm" id="suggest">Start from the bot's sizing</button><button class="btn sm" id="clear">Clear</button></div></div>
        <div class="table-wrap"><table class="lines"><thead><tr><th>Product (live CRM price)</th><th>Qty</th><th class="r">Amount</th><th></th></tr></thead><tbody id="lines"></tbody></table></div>
        <div class="pad" style="padding-top:8px"><button class="btn sm" id="add">+ Add line</button></div>
        <div class="summary" id="summary"></div>
        <div class="pad" style="border-top:1px solid var(--line)"><h3>Sizing rule checks</h3><ul class="checks" id="checks"></ul></div>
        <div class="pad" style="border-top:1px solid var(--line)">
          <label class="f" for="note">Note to customer (optional, sent with the list)</label>
          <textarea id="note" maxlength="300" placeholder="e.g. East-facing roof, so we used 11 panels instead of 12."></textarea>
          <div class="small faint" id="noteCount">0 / 300</div>
          ${blocker ? html`<div class="reason" style="margin-top:12px">${blocker}</div>` : ''}
          <div class="toolbar" style="margin-top:12px;justify-content:space-between">
            <span class="small muted">The bot prices each line from SuiteCRM and sends it on WhatsApp. The customer can then change it or ask for a quotation.</span>
            <button class="btn primary" id="send" ${!k.open || (d.chats_available && !canSend) ? 'disabled' : ''}>Send to customer on WhatsApp</button></div>
        </div>
      </section>
    </div>`,
  mount: el => {
    const body = $('#lines');
    const paintLines = () => { body.innerHTML = lines.map(lineRow).map(fmt).join(''); recalc(); };
    const recalc = () => {
      const res = checkList(lines.filter(l => l.part), products, k);
      [...body.children].forEach((tr, i) => {
        const p = products.find(x => x.part === lines[i].part);
        $('[data-amt]', tr).textContent = p ? rm(p.price * Number(lines[i].qty || 0)) : '—';
      });
      $('#summary').innerHTML = html`<div><div class="small muted">System size</div><div class="v num">${res.kwp.toFixed(2)} kWp</div><div class="small muted">${res.panels} panels</div></div>
        <div><div class="small muted">Est. generation</div><div class="v num">${res.monthlyGen.toLocaleString()} kWh</div><div class="small muted">per month</div></div>
        <div><div class="small muted">Covers usage</div><div class="v num">${res.offset == null ? '—' : res.offset + '%'}</div><div class="small muted">of monthly kWh</div></div>
        <div><div class="small muted">Estimated total</div><div class="v num">${rm(res.total)}</div><div class="small muted">before quotation</div></div>`.s;
      const items = [...res.errors.map(t => ['bad', '!', t]), ...res.warnings.map(t => ['warn', '!', t])];
      $('#checks').innerHTML = (items.length ? items : (lines.some(l => l.part) ? [['ok', '✓', 'Panels, inverter, mounting, protection and installation are consistent.']] : [['warn', '!', 'Add products to check the system.']]))
        .map(([c, i, t]) => html`<li class="${c}"><span class="ic">${i}</span><span>${t}</span></li>`).map(fmt).join('');
      return res;
    };
    paintLines();
    body.addEventListener('input', e => {
      const tr = e.target.closest('tr'); if (!tr) return;
      const l = lines[Number(tr.dataset.i)];
      if (e.target.dataset.k === 'part') l.part = e.target.value; else l.qty = e.target.value;
      recalc();
    });
    body.addEventListener('click', e => { const b = e.target.closest('[data-del]'); if (b) { lines.splice(Number(b.closest('tr').dataset.i), 1); paintLines(); } });
    $('#add').addEventListener('click', () => { lines.push({ part: '', qty: 1 }); paintLines(); $('tr:last-child select', body).focus(); });
    $('#suggest').addEventListener('click', () => { lines = d.suggestion.map(l => ({ ...l })); paintLines(); toast('Filled from the bot’s sizing rules. Check the roof before sending.'); });
    $('#clear').addEventListener('click', () => { lines = []; paintLines(); });
    $('#note').addEventListener('input', e => { $('#noteCount').textContent = `${e.target.value.length} / 300`; });
    if (!solar.length) toast('No SOLAR-* products with a SPEC line in SuiteCRM. Rule checks are limited.', true);

    $('#send').addEventListener('click', () => {
      const res = recalc();
      const clean = lines.filter(l => l.part).map(l => ({ part: l.part, qty: Number(l.qty) }));
      if (res.errors.length || !clean.length) return toast(res.errors[0] || 'Add at least one product.', true);
      const note = $('#note').value.trim();
      modal(html`<h2>Send this proposal to ${k.customer_name || phoneFmt(k.phone)}?</h2>
        <p class="muted">${clean.length} lines · ${res.kwp.toFixed(2)} kWp · ${rm(res.total)}, sent on WhatsApp to ${phoneFmt(k.phone)}.</p>
        ${res.warnings.length ? html`<div class="reason"><b>It breaks ${res.warnings.length} sizing rule${res.warnings.length > 1 ? 's' : ''}:</b><ul style="margin:6px 0 0;padding-left:18px">${res.warnings.map(w => html`<li>${w}</li>`)}</ul></div>` : ''}`,
      { okLabel: res.warnings.length ? 'Send anyway' : 'Send', onOk: async () => {
        try {
          const r = await api(`/api/cases/${encodeURIComponent(k.id)}/proposal`, { lines: clean, note, accept_warnings: res.warnings.length > 0 });
          toast(`Sent to ${phoneFmt(k.phone)} on WhatsApp.`);
          if (r.crm_warnings && r.crm_warnings.length) toast('Sent, but SuiteCRM was not updated: ' + r.crm_warnings.join('; '), true);
          refreshCounts(); route();
        } catch (e) { toast(e.message, true); return false; }
      } });
    });
    const close = $('#close');
    if (close) close.addEventListener('click', () => modal(html`<h2>Close ${k.case_no}?</h2>
      <p class="muted">Closes the Case in SuiteCRM. The customer is not told; message them from the chat if needed.</p>
      <label class="f" for="res">Resolution</label><textarea id="res" maxlength="500" placeholder="e.g. Customer chose another installer."></textarea>`,
    { okLabel: 'Close case', danger: true, onOk: async bg => {
      try { await api(`/api/cases/${encodeURIComponent(k.id)}/close`, { resolution: $('#res', bg).value }); toast(`${k.case_no} closed.`); refreshCounts(); route(); }
      catch (e) { toast(e.message, true); return false; }
    } }));
  } };
}

function transcript(history, extra = []) {
  const who = { customer: 'Customer', bot: 'Bot', staff: 'Staff' };
  const items = [...(history || []).map(m => ({ ...m })), ...extra];
  if (!items.length) return html`<div class="empty">No messages kept.</div>`;
  return html`<div class="chat">${items.map(m => html`<div class="msg ${m.r}"><span class="who">${who[m.r] || m.r}${m.user ? ` · ${m.user}` : ''}${m.at ? ` · ${ago(Date.parse(m.at))}` : ''}</span>${m.t}</div>`)}</div>`;
}

// ── WhatsApp chats ───────────────────────────────────────────────────────
VIEWS.chats = async (phone) => {
  if (phone) return chatDetail(phone);
  const d = await api('/api/chats');
  return { html: html`
    <div class="head"><div><h1>WhatsApp chats</h1><p>Conversations the bot is holding in memory (casual chats reset after 30 min, solar cases after 14 days).</p></div>
      <div class="toolbar"><input type="text" id="q" placeholder="Search name or number" style="width:220px"><button class="btn" id="new">New message</button></div></div>
    <div class="card table-wrap">${!d.available ? html`<div class="empty">${d.reason}</div>` : d.chats.length ? html`<table><thead><tr><th>Customer</th><th>Where they are</th><th>Last message</th><th class="r">Updated</th></tr></thead><tbody id="tb">
      ${d.chats.map(c => html`<tr class="link" data-href="#/chats/${c.phone}" data-s="${(c.name + ' ' + c.phone).toLowerCase()}">
        <td><b>${c.name || '—'}</b>${c.contact_id ? html` <span class="pill ok">CRM</span>` : ''}<div class="small muted num">${phoneFmt(c.phone)}</div></td>
        <td>${statePill(c.state, c.waiting_case)}${c.case_no ? html`<div class="small muted">${c.case_no}</div>` : ''}</td>
        <td class="small" style="max-width:420px">${c.last ? html`<span class="muted">${c.last.r === 'customer' ? 'Customer' : 'Bot'}:</span> ${c.last.t.slice(0, 140)}` : ''}</td>
        <td class="r small muted">${ago(c.updated)}</td></tr>`)}</tbody></table>` : html`<div class="empty">No conversations in the bot’s memory right now.</div>`}</div>`,
  mount: el => {
    el.addEventListener('click', e => { const tr = e.target.closest('tr[data-href]'); if (tr) location.hash = tr.dataset.href; });
    const q = $('#q');
    q.addEventListener('input', () => { const v = q.value.toLowerCase().replace(/[\s+-]/g, ''); el.querySelectorAll('tr[data-s]').forEach(tr => { tr.hidden = v && !tr.dataset.s.replace(/[\s+-]/g, '').includes(v); }); });
    $('#new').addEventListener('click', () => composeModal(''));
  } };
};
function composeModal(to) {
  modal(html`<h2>Send a WhatsApp message</h2>
    <p class="muted small">Sent from the bot's number. For replying to customers, not campaigns (30 an hour).</p>
    <label class="f" for="to">WhatsApp number</label><input id="to" type="text" value="${to}" placeholder="012-345 6789 or 60123456789">
    <label class="f" for="tx" style="margin-top:10px">Message</label><textarea id="tx" maxlength="1000"></textarea>`,
  { okLabel: 'Send', onOk: async bg => {
    try { await api('/api/whatsapp/send', { to: $('#to', bg).value, text: $('#tx', bg).value }); toast('Message sent.'); if (location.hash.startsWith('#/chats')) route(); }
    catch (e) { toast(e.message, true); return false; }
  } });
}
async function chatDetail(phone) {
  const d = await api('/api/chats/' + encodeURIComponent(phone));
  const s = d.session, c = d.contact;
  const det = (s && s.details) || {}, pj = (s && s.project) || {};
  const projFacts = [['Type', pj.type], ['Usage', pj.monthly_kwh ? pj.monthly_kwh + ' kWh' : pj.monthly_bill_rm ? 'RM' + pj.monthly_bill_rm + ' bill' : ''], ['Roof', pj.roof_area_m2 ? pj.roof_area_m2 + ' m²' : ''],
    ['Roof type', pj.roof_type], ['Phase', pj.phase], ['Battery', pj.battery === true ? 'yes' : pj.battery === false ? 'no' : ''], ['Address', pj.address]].filter(f => f[1]);
  const cartTotal = s ? s.cart.reduce((n, l) => n + l.price * l.qty, 0) : 0;
  return { html: html`
    <div class="head"><div><a class="small muted" href="#/chats">← WhatsApp chats</a><h1>${(s && s.name) || (c && c.name) || phoneFmt(phone)}</h1>
      <p class="num">${phoneFmt(phone)} ${s ? html` · ${statePill(s.state, s.waiting_case)} · updated ${ago(s.updated)}` : ' · no live conversation'}</p></div>
      ${s && s.case_id ? html`<a class="btn" href="#/cases/${s.case_id}">Open case ${s.case_no}</a>` : ''}</div>
    <div class="grid split">
      <div class="grid">
        <section class="card pad"><h2>Customer</h2>
          <dl class="facts">
            ${[['Name', det.name || (c && c.name)], ['Phone', det.phone || (c && c.phone)], ['Email', det.email || (c && c.email)], ['Address', det.address || (c && c.address)], ['Language', s && { en: 'English', ms: 'Malay', zh: 'Chinese' }[s.lang]]]
              .filter(f => f[1]).map(([a, b]) => html`<dt>${a}</dt><dd>${b}</dd>`)}
          </dl>
          <p class="small" style="margin:12px 0 0">${c ? html`<span class="pill ok">SuiteCRM contact</span> ${d.contact_url ? html`<a target="_blank" rel="noopener" href="${d.contact_url}">Open ↗</a>` : ''}` : html`<span class="pill">Not in SuiteCRM yet</span> <span class="muted">Created with their first quotation.</span>`}</p></section>
        ${projFacts.length ? html`<section class="card pad"><h2>Solar project</h2><dl class="facts">${projFacts.map(([a, b]) => html`<dt>${a}</dt><dd>${b}</dd>`)}</dl></section>` : ''}
        ${s && s.cart.length ? html`<section class="card"><div class="section-title"><h2>List on the customer's screen</h2><span class="num">${rm(cartTotal)}</span></div>
          <div class="rows">${s.cart.map(l => html`<div class="row-2"><div>${l.qty} × ${l.name}<div class="small muted part">${l.part}</div></div><div class="num">${rm(l.price * l.qty)}</div></div>`)}</div></section>` : ''}
        ${s && s.product ? html`<section class="card pad"><h2>Asking about</h2>${s.qty || 1} × ${s.product.name}</section>` : ''}
        <section class="card"><div class="section-title"><h2>Quotations</h2></div>
          <div class="rows">${d.quotes.length ? d.quotes.map(q => html`<div class="row-2"><div><b>${q.name}</b><div class="small muted">${q.stage} · ${ago(crmTime(q.created))}</div></div><div class="num">${rm(q.total)}</div></div>`) : html`<div class="empty">No quotations yet.</div>`}</div></section>
      </div>
      <section class="card"><div class="section-title"><h2>Conversation</h2><span class="small muted">The bot keeps the last 10 messages</span></div>
        ${s ? transcript(s.history) : html`<div class="empty">The bot holds no conversation for this number.</div>`}
        ${d.staff_messages.length ? html`<div class="section-title" style="border-top:1px solid var(--line)"><h2>Sent from this console</h2></div>${transcript([], d.staff_messages)}` : ''}
        <div class="composer"><textarea id="tx" maxlength="1000" placeholder="Write to ${phoneFmt(phone)} on WhatsApp…" aria-label="Message"></textarea><button class="btn primary" id="send">Send</button></div>
        <div class="small faint" style="padding:0 12px 12px">The bot doesn't see console messages. If the customer replies, the bot answers from where the conversation was.</div>
      </section>
    </div>`,
  mount: () => {
    $('#send').addEventListener('click', async e => {
      const text = $('#tx').value.trim();
      if (!text) return;
      e.target.disabled = true;
      try { await api('/api/whatsapp/send', { to: phone, text }); toast('Message sent.'); route(); }
      catch (err) { toast(err.message, true); e.target.disabled = false; }
    });
  } };
}

// ── Quotations ───────────────────────────────────────────────────────────
let quoteFilter = 'wa';
VIEWS.quotes = async () => {
  const { quotes } = await api('/api/quotes');
  const shown = quotes.filter(q => quoteFilter === 'all' || q.whatsapp);
  const total = shown.reduce((n, q) => n + q.total, 0);
  return { html: html`
    <div class="head"><div><h1>Quotations</h1><p>SuiteCRM Quotes. Ones the bot made start with [WA]; their PDF is attached as a Note in SuiteCRM.</p></div>
      <div class="seg" id="seg"><button data-f="wa" class="${quoteFilter === 'wa' ? 'on' : ''}">From WhatsApp</button><button data-f="all" class="${quoteFilter === 'all' ? 'on' : ''}">All quotes</button></div></div>
    <div class="card table-wrap">${shown.length ? html`<table><thead><tr><th>Quotation</th><th>Customer</th><th>Assigned to</th><th>Stage</th><th class="r">Total</th><th class="r">Created</th><th></th></tr></thead><tbody>
      ${shown.map(q => html`<tr><td><b>${q.name}</b><div class="small muted">#${q.number}</div></td>
        <td>${q.contact_name || '—'}${q.phone ? html`<div class="small"><a href="#/chats/${q.phone}">${phoneFmt(q.phone)}</a></div>` : ''}</td>
        <td>${q.assigned_to || html`<span class="faint">—</span>`}</td>
        <td><span class="pill">${q.stage || '—'}</span></td><td class="r num">${rm(q.total)}</td><td class="r small muted">${ago(crmTime(q.created))}</td>
        <td class="r">${q.crm_url ? html`<a class="btn sm" target="_blank" rel="noopener" href="${q.crm_url}">SuiteCRM ↗</a>` : ''}</td></tr>`)}
      </tbody><tfoot><tr><td colspan="4" class="muted">${shown.length} quotations</td><td class="r num"><b>${rm(total)}</b></td><td colspan="2"></td></tr></tfoot></table>`
      : html`<div class="empty">No quotations yet.</div>`}</div>`,
  mount: () => $('#seg').addEventListener('click', e => { const b = e.target.closest('[data-f]'); if (b) { quoteFilter = b.dataset.f; route(); } }) };
};

// ── Catalogue ────────────────────────────────────────────────────────────
VIEWS.catalogue = async () => {
  const { products } = await api('/api/products?fresh=1');
  return { html: html`
    <div class="head"><div><h1>Catalogue</h1><p>SuiteCRM Products, the same list and prices the bot quotes from. Change prices in SuiteCRM; the bot uses them on the next message.</p></div></div>
    <div class="grid">${CATS.map(([c, label]) => {
      const items = products.filter(p => catOf(p) === c);
      return items.length ? html`<section class="card"><div class="section-title"><h2>${label}</h2><span class="small muted">${items.length}</span></div>
        <div class="rows">${items.map(p => html`<div class="prod"><span class="part">${p.part || '—'}</span>
          <div>${p.name}<div class="spec">${specChips(p.spec)}${!p.part ? html`<span class="pill warn">No part number: staff can't add it to a proposal</span>` : ''}</div></div>
          <b class="num">${rm(p.price)}</b></div>`)}</div></section>` : '';
    })}</div>`,
  };
};

// ── Activity ─────────────────────────────────────────────────────────────
VIEWS.activity = async () => {
  const { activity } = await api('/api/activity');
  return { html: html`<div class="head"><div><h1>Activity</h1><p>Everything staff did in this console, newest first.</p></div></div>
    <div class="card"><div class="rows">${activity.length ? activity.map(activityRow) : html`<div class="empty">Nothing yet.</div>`}</div></div>` };
};

// ── boot ─────────────────────────────────────────────────────────────────
(async () => {
  const r = await api('/api/me').catch(() => ({}));
  mode = r.mode || '';
  if (r.user) { me = r.user; start(); } else renderLogin();
})();
