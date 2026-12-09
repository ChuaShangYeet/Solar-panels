// SQ-05 · Save to Lead — one SuiteCRM Lead per WhatsApp number, with the chat written into its Description.
// Called by SQ-01 after every reply. First message → new Lead (status New); later messages are appended,
// and the name / company / email / address are filled in as the customer gives them.
const b = $('Called by SQ-01').first().json.data || {};
const phone = String(b.phone || '').replace(/\D/g, '');
if (!/^\d{4,15}$/.test(phone)) return [{ json: { ok: false, reason: 'no phone' } }];
const d = b.details || {};
const MAX_LOG = 20000;   // characters of chat kept on the Lead (oldest lines are dropped)

const stamp = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');
const clean = v => String(v || '').replace(/\s+/g, ' ').trim();
const lines = [];
if (clean(b.in_text)) lines.push(`[${stamp}] Customer: ${clean(b.in_text).slice(0, 500)}`);
if (clean(b.out_text)) lines.push(`[${stamp}] Bot: ${clean(b.out_text).slice(0, 800)}`);

const company = d.company && d.company !== '-' ? clean(d.company).slice(0, 100) : '';
const name = clean(d.name) || clean(b.push_name);
const want = {};
if (name) Object.assign(want, splitName(name));
if (company) want.account_name = company;
if (d.email) want.email1 = String(d.email);
if (d.address) want.primary_address_street = clean(d.address);
if (d.phone && String(d.phone) !== phone) want.phone_other = String(d.phone);

const found = await crm.list('Leads', `filter[phone_mobile][eq]=${phone}&sort=-date_entered&page[size]=1` +
  '&fields[Leads]=first_name,last_name,account_name,email1,primary_address_street,phone_other,description,status');
let lead = found[0], action;
if (!lead) {
  lead = await crm.create('Leads', {
    ...want,
    last_name: want.last_name || '+' + phone,
    phone_mobile: phone,
    status: 'New',
    lead_source: 'Other',
    lead_source_description: 'WhatsApp chatbot (n8n SQ-05)',
    assigned_user_id: ASSIGNEE,
    description: lines.join('\n'),
  });
  action = 'created';
} else {
  const a = lead.attributes || {};
  const upd = {};
  for (const [k, v] of Object.entries(want)) if (v && String(a[k] || '') !== String(v)) upd[k] = v;
  // Don't replace a name staff typed in with the WhatsApp display name.
  if (!clean(d.name) && a.last_name && !/^\+\d+$/.test(a.last_name)) { delete upd.first_name; delete upd.last_name; }
  // SuiteCRM returns text HTML-encoded (&#039;); decode before appending so it can't be encoded twice.
  const old = String(a.description || '').replace(/&#0?39;/g, "'").replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  if (lines.length) upd.description = ((old ? old + '\n' : '') + lines.join('\n')).slice(-MAX_LOG);
  if (a.status === 'New' && (d.email || d.address)) upd.status = 'In Process';   // giving quotation details
  if (Object.keys(upd).length) await crm.update('Leads', lead.id, upd);
  action = 'updated: ' + Object.keys(upd).join(', ');
}
// Electricity bill read by the chat (SQ-01): saved as a Note on the Lead (History), with the bill file attached.
// Only the details and the kWh are kept, never the RM amounts. The OCR text itself is not saved anywhere.
const x = b.bill && typeof b.bill === 'object' ? b.bill : null;
if (x) {
  const v = k => (x[k] === null || x[k] === undefined ? '' : String(x[k]));
  const desc = [
    `Provider: ${v('provider')}`, `Account no.: ${v('account_no')}`, `Name on bill: ${v('name')}`,
    `Premises address: ${v('premises_address')}`, `Bill date: ${v('bill_date')}`,
    `Bill period: ${v('period_from')}${x.period_to ? ' to ' + v('period_to') : ''}${x.days ? ` (${x.days} days)` : ''}`,
    `Tariff: ${v('tariff')}`, `Usage: ${x.kwh ? x.kwh + ' kWh' : 'not read'}${x.kwh_month && x.kwh_month !== x.kwh ? ` (about ${x.kwh_month} kWh/month)` : ''}`,
    x.file ? 'Read automatically from the bill sent on WhatsApp. Check the attached file if a value looks wrong.' : 'kWh typed by the customer on WhatsApp (the bill photo did not show it clearly).',
  ].join('\n');
  const note = {
    name: `Electricity bill (${v('provider') || 'electricity'}): ${x.kwh ? x.kwh + ' kWh' : 'kWh not read'}${x.bill_date ? ', ' + x.bill_date : ''}`.slice(0, 250),
    description: desc, parent_type: 'Leads', parent_id: lead.id, assigned_user_id: ASSIGNEE,
  };
  const f = x.file || {};
  if (f.base64) Object.assign(note, { filename: String(f.file_name || 'bill.jpg'), file_mime_type: String(f.mime || 'image/jpeg'), filecontents: String(f.base64) });
  const n = await crm.create('Notes', note);
  action += `; bill note ${n.id}`;
}
return [{ json: { ok: true, lead_id: lead.id, action } }];
