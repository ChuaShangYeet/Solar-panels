// SQ-06 · Accepted Quotes. Two ways in:
//   a) webhook from SQ-01: the customer replied ACCEPT on WhatsApp → that customer's open quote is accepted now
//   b) every 5 minutes: quotes staff set to "Closed Accepted" in the CRM, plus the Opportunity % / Weighted Amount sync
// For each accepted quote: Invoice (copy of the quote and its lines) + invoice PDF saved on the Invoice
//   + Opportunity Closed Won 100% + WhatsApp: invoice PDF and the payment options (through SQ-01)
//   + installation Project with tasks assigned to the staff below.
// ── CONFIG ──
const START_IN_DAYS = 3;   // first task starts this many days after the quote is accepted
const STAFF = {            // SuiteCRM users (the 4 demo staff, created 2026-12-01). Project manager = ASSIGNEE (Yeet).
  surveyor: 'c7e7869e-2f12-42c7-85c7-a0e1d7e8e0d0',     // Aiman Hakim, Site Surveyor
  permit: 'e5bdd4e2-06a1-4456-a01d-dbf2a234eb70',       // Nurul Izzah, Permit Officer
  procurement: 'b52e6c5a-a5c1-44e3-9a67-32553b35ae5c',  // Jason Lim, Procurement Executive
  installer: '83bd7091-fe54-415f-92eb-82c61f295bed',    // Ravi Kumar, Installation Team Lead
};
const TASKS = [            // days = working length; they run one after another
  { name: 'Site survey', days: 1, assignee: STAFF.surveyor },
  { name: 'SEDA / TNB application', days: 5, assignee: STAFF.permit },
  { name: 'Equipment order & delivery', days: 5, assignee: STAFF.procurement },
  { name: 'Installation', days: 3, assignee: STAFF.installer },
  { name: 'Testing & commissioning', days: 1, assignee: STAFF.installer },
  { name: 'Handover & customer training', days: 1, assignee: STAFF.installer },
];
const INVOICE_DUE_DAYS = 30;
// Quote stage → Opportunity stage and %. Other quote stages leave the Opportunity alone.
const STAGE_MAP = {
  'Negotiation': ['Negotiation/Review', 80],
  'Closed Accepted': ['Closed Won', 100],
  'Closed Lost': ['Closed Lost', 0],
  'Closed Dead': ['Closed Lost', 0],
};
// ──────────────────────────────────────────────────────────────────────────────

const log = [];
const inp = $input.first().json;
const fromChat = !!inp.body;   // webhook (customer ACCEPT) vs. schedule
const digits = v => String(v || '').replace(/\D/g, '');
const toChat = body => helpers.httpRequest({ method: 'POST', url: 'http://localhost:5678/webhook/sales-chat',
  headers: { 'x-webhook-secret': $env.N8N_FORWARD_SECRET, 'Content-Type': 'application/json' }, body: JSON.stringify(body), timeout: 60000 })
  .catch(e => log.push('chat event failed: ' + e.message));
const addDays = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 86400e3).toISOString().slice(0, 10);
const SKIP = new Set(['id', 'date_entered', 'date_modified', 'modified_user_id', 'modified_by_name', 'created_by',
  'created_by_name', 'deleted', 'parent_id', 'parent_type', 'parent_name', 'group_id', 'group_name', 'number']);
const copy = (attrs, extra) => {
  const o = {};
  for (const [k, v] of Object.entries(attrs || {})) {
    if (SKIP.has(k) || v === null || typeof v === 'object' || /_link$|_usdollar$/.test(k)) continue;
    o[k] = v;
  }
  return { ...o, ...extra };
};

// WhatsApp number for a quote: the Lead SQ-02 converted (its WhatsApp number), else the contact's mobile.
async function waOf(a) {
  if (a.opportunity_id) {
    const l = (await crm.list('Leads', `filter[opportunity_id][eq]=${a.opportunity_id}&fields[Leads]=phone_mobile&page[size]=1`))[0];
    if (l && digits(l.attributes.phone_mobile)) return digits(l.attributes.phone_mobile);
  }
  if (a.billing_contact_id) {
    const c = await crm.get('Contacts', a.billing_contact_id).catch(() => null);
    if (c && digits(c.attributes.phone_mobile)) return digits(c.attributes.phone_mobile);
  }
  return '';
}

function invoicePdf(a, inv, lines, who) {
  const d = pdfFrame('INVOICE', `No. ${inv.no}`);
  let y = 122;
  d.text(48, y, 'Bill to', { size: 9, bold: true, color: '#666666' });
  const bill = [who.company, who.name, who.phone ? '+' + who.phone : '', who.email].filter(Boolean);
  bill.forEach((s, i) => d.text(48, y + 16 + i * 14, s, { size: 10, bold: i === 0 }));
  let by = y + 16 + bill.length * 14;
  if (a.billing_address_street) by = d.para(48, by, a.billing_address_street, 250, { size: 9, color: '#444444' });
  const meta = [['Invoice no.', inv.no], ['Invoice date', inv.date], ['Due date', inv.due], ['Quotation', `#${a.number}`]];
  meta.forEach(([k, v], i) => { d.text(400, y + i * 16, k, { size: 9, color: '#666666' }); d.text(547, y + i * 16, v, { size: 10, align: 'right' }); });
  y = Math.max(by, y + 70) + 20;
  d.box(48, y, 499, 20, '#f3f3f3');
  d.text(54, y + 14, '#', { size: 9, bold: true }).text(72, y + 14, 'Description', { size: 9, bold: true })
    .text(380, y + 14, 'Qty', { size: 9, bold: true, align: 'right' }).text(462, y + 14, 'Unit price', { size: 9, bold: true, align: 'right' })
    .text(541, y + 14, 'Amount', { size: 9, bold: true, align: 'right' });
  y += 20;
  const shown = lines.slice(0, 18);
  shown.forEach((l, i) => {
    const qty = +l.product_qty || 0, unit = +l.product_unit_price || 0, amt = +l.product_total_price || qty * unit;
    let name = unescapeHtml(l.name || l.product_name || 'Item');
    while (d.width(name, 9) > 280 && name.length > 4) name = name.slice(0, -2);
    d.text(54, y + 14, String(i + 1), { size: 9 }).text(72, y + 14, name, { size: 9 })
      .text(380, y + 14, String(+qty.toFixed(2)), { size: 9, align: 'right' }).text(462, y + 14, rm(unit), { size: 9, align: 'right' })
      .text(541, y + 14, rm(amt), { size: 9, align: 'right' });
    y += 20; d.line(48, y, 547, y, { color: '#eeeeee' });
  });
  if (lines.length > shown.length) { d.text(72, y + 14, `... and ${lines.length - shown.length} more item(s)`, { size: 9, color: '#666666' }); y += 20; }
  y += 14;
  const tot = [['Subtotal', +a.subtotal_amount], ['Discount', -Math.abs(+a.discount_amount || 0)], ['Tax', +a.tax_amount]]
    .filter(([k, v]) => k === 'Subtotal' || Math.abs(v) > 0.004);
  for (const [k, v] of tot) { d.text(462, y, k, { size: 9, color: '#666666', align: 'right' }).text(541, y, rm(v), { size: 9, align: 'right' }); y += 15; }
  d.box(330, y - 4, 217, 22, '#111111');
  d.text(340, y + 11, 'TOTAL', { size: 10, bold: true, color: '#ffffff' }).text(541, y + 11, rm(inv.total), { size: 11, bold: true, color: '#ffffff', align: 'right' });
  y += 44;
  d.text(48, y, 'Payment options (credit card only)', { size: 10, bold: true }); y += 16;
  for (const p of PLANS) {
    const s = schedule(inv.total, p);
    d.text(60, y, p === 'full' ? `Pay in full: ${rm(inv.total)}` : `${p} months: ${rm(s[0].amt)} per month`, { size: 9 });
    if (p !== 'full') d.text(250, y, `${interestTxt(p)}, total ${rm(planTotal(inv.total, p))}`, { size: 9, color: '#666666' });
    y += 14;
  }
  y += 6;
  d.text(48, y, 'Pay online:', { size: 9, bold: true });
  d.para(104, y, payLink(inv.id), 440, { size: 8, color: '#1a56db' });
  return d.base64();
}

// Accepts one quote: Invoice, lines, Opportunity, PDF, WhatsApp, Project. `wa` = customer WhatsApp number ('' = don't message).
async function processQuote(qid, wa, setStage) {
  const a = (await crm.get('AOS_Quotes', qid)).attributes;
  const r = { quote: a.name };
  try {
    // Invoice header. The quote is marked Invoiced straight after, so a later failure can never make a second invoice.
    const today = dayKL(), due = dayKL(INVOICE_DUE_DAYS);
    const inv = await crm.create('AOS_Invoices', {
      name: a.name, assigned_user_id: a.assigned_user_id || ASSIGNEE, currency_id: a.currency_id || MYR,
      billing_account_id: a.billing_account_id, billing_contact_id: a.billing_contact_id,
      billing_address_street: a.billing_address_street, billing_address_city: a.billing_address_city,
      billing_address_state: a.billing_address_state, billing_address_postalcode: a.billing_address_postalcode,
      billing_address_country: a.billing_address_country,
      shipping_address_street: a.shipping_address_street || a.billing_address_street,
      total_amt: a.total_amt, subtotal_amount: a.subtotal_amount, discount_amount: a.discount_amount,
      tax_amount: a.tax_amount, shipping_amount: a.shipping_amount, shipping_tax: a.shipping_tax,
      shipping_tax_amt: a.shipping_tax_amt, subtotal_tax_amount: a.subtotal_tax_amount, total_amount: a.total_amount,
      template_ddown_c: a.template_ddown_c, quote_number: a.number, quote_date: today,
      invoice_date: today, due_date: due, status: 'Unpaid',
      description: `Created from quotation #${a.number} by n8n SQ-06 when the quote was accepted` +
        (setStage ? ' by the customer on WhatsApp.' : ' in the CRM.'),
    });
    await crm.update('AOS_Quotes', qid, { invoice_status: 'Invoiced', ...(setStage ? { stage: 'Closed Accepted' } : {}) });
    await crm.link('AOS_Quotes', qid, 'aos_quotes_aos_invoices', 'AOS_Invoices', inv.id).catch(() => {});
    const invNo = (await crm.get('AOS_Invoices', inv.id)).attributes.number;
    r.invoice = (invNo && typeof invNo !== 'object') ? String(invNo) : inv.id;

    // Invoice lines: copy the quote's groups and line items
    const groups = await crm.list('AOS_Line_Item_Groups', `filter[parent_id][eq]=${qid}&page[size]=50`);
    const gmap = {};
    for (const g of groups) {
      const ng = await crm.create('AOS_Line_Item_Groups', copy(g.attributes, { parent_type: 'AOS_Invoices', parent_id: inv.id,
        number: g.attributes.number }));
      gmap[g.id] = ng.id;
    }
    const lines = await crm.list('AOS_Products_Quotes', `filter[parent_id][eq]=${qid}&page[size]=100`);
    for (const l of lines) {
      await crm.create('AOS_Products_Quotes', copy(l.attributes, { parent_type: 'AOS_Invoices', parent_id: inv.id,
        group_id: gmap[l.attributes.group_id] || '', number: l.attributes.number }));
    }
    r.lines = lines.length;

    // Opportunity → Closed Won 100%, so the forecast (Weighted Amount) = the full amount
    if (a.opportunity_id) {
      const o = await crm.get('Opportunities', a.opportunity_id).catch(() => null);
      if (o) {
        await crm.update('Opportunities', o.id, { sales_stage: 'Closed Won', probability: 100, date_closed: today,
          weighted_amount_rm_c: +(+o.attributes.amount || 0).toFixed(2), next_step: `Invoice #${r.invoice} sent, waiting for payment` });
        r.opportunity = 'Closed Won 100%';
      }
    }

    // Invoice PDF → saved on the Invoice (Notes) and sent on WhatsApp with the payment options
    const total = +a.total_amount || 0;
    const contact = a.billing_contact_id ? await crm.get('Contacts', a.billing_contact_id).catch(() => null) : null;
    const ca = contact ? contact.attributes : {};
    const who = { company: a.billing_account && a.billing_account !== `${ca.first_name || ''} ${ca.last_name || ''}`.trim() ? a.billing_account : '',
      name: `${ca.first_name || ''} ${ca.last_name || ''}`.trim() || a.billing_contact || '', phone: digits(ca.phone_mobile) || wa, email: ca.email1 || '' };
    const pdf = invoicePdf(a, { id: inv.id, no: r.invoice, date: today, due, total }, lines.map(l => l.attributes), who);
    const fileName = `Invoice-${r.invoice}.pdf`;
    await crm.create('Notes', { name: `Invoice PDF #${r.invoice}`, filename: fileName, file_mime_type: 'application/pdf',
      filecontents: pdf, parent_type: 'AOS_Invoices', parent_id: inv.id, contact_id: a.billing_contact_id || '',
      assigned_user_id: ASSIGNEE, description: wa ? `Sent to the customer on WhatsApp (+${wa}) by n8n SQ-06` : 'Made by n8n SQ-06' });
    const st = { inv: inv.id, wa, plan: null, start: null, paid: [], reminded: 0 };
    await crm.update('AOS_Invoices', inv.id, { description: writePay(`Created from quotation #${a.number} by n8n SQ-06.`, st, total) });
    if (wa) {
      await toChat({ event: 'invoice_ready', from: wa, invoice_id: inv.id, invoice_no: r.invoice, total,
        pdf_base64: pdf, file_name: fileName });
      r.whatsapp = '+' + wa;
    }

    // Project + tasks
    const start = dayKL(START_IN_DAYS);
    let day = 0;
    const plan = TASKS.map((t, i) => {
      const s = addDays(start, day); day += Math.max(1, t.days);
      return { ...t, i, s, f: addDays(start, day - 1) };
    });
    const proj = await crm.create('Project', {
      name: `Install Q#${a.number} – ${who.company || who.name || 'Customer'}`.slice(0, 50),   // SuiteCRM project names are max 50 characters
      status: 'Draft', priority: 'High', assigned_user_id: a.assigned_user_id || ASSIGNEE,
      estimated_start_date: start, estimated_end_date: plan[plan.length - 1].f, override_business_hours: 0,
      description: `Quotation ${a.name} (#${a.number}), invoice #${r.invoice}.\nSite: ${a.billing_address_street || '-'}`,
    });
    await crm.link('Project', proj.id, 'aos_quotes_project', 'AOS_Quotes', qid).catch(() => {});
    if (a.billing_account_id) await crm.link('Project', proj.id, 'accounts', 'Accounts', a.billing_account_id).catch(() => {});
    if (a.billing_contact_id) await crm.link('Project', proj.id, 'project_contacts_1', 'Contacts', a.billing_contact_id).catch(() => {});
    if (a.opportunity_id) await crm.link('Project', proj.id, 'opportunities', 'Opportunities', a.opportunity_id).catch(() => {});
    for (const t of plan) {
      await crm.create('ProjectTask', {
        name: t.name, project_id: proj.id, project_task_id: t.i + 1, order_number: t.i + 1,
        date_start: t.s, date_finish: t.f, duration: Math.max(1, t.days), duration_unit: 'Days',
        predecessors: t.i ? String(t.i) : '', relationship_type: 'FS', percent_complete: 0,
        status: 'Not Started', priority: 'Medium', milestone_flag: 0, assigned_user_id: t.assignee || ASSIGNEE,
        description: `Quotation #${a.number}, site: ${a.billing_address_street || '-'}`,
      });
    }
    r.project = proj.id;
    r.tasks = plan.length;
  } catch (e) {
    r.error = String(e.message || e).slice(0, 300);
  }
  return r;
}

// ── a) Customer replied ACCEPT on WhatsApp ──
if (fromChat) {
  if (!$env.N8N_FORWARD_SECRET || (inp.headers || {})['x-webhook-secret'] !== $env.N8N_FORWARD_SECRET) return [];
  const wa = digits(inp.body.phone);
  if (!/^\d{4,15}$/.test(wa)) return [];
  // This customer's quotes: through the Lead SQ-02 converted (latest Opportunity), else the Contact's mobile.
  let cands = [];
  const lead = (await crm.list('Leads', `filter[phone_mobile][eq]=${wa}&sort=-date_modified&fields[Leads]=opportunity_id&page[size]=1`))[0];
  const F = '&fields[AOS_Quotes]=name,number,stage,invoice_status,total_amount&sort=-date_entered&page[size]=5';
  if (lead && lead.attributes.opportunity_id) cands = await crm.list('AOS_Quotes', `filter[opportunity_id][eq]=${lead.attributes.opportunity_id}${F}`);
  if (!cands.length) {
    const c = (await crm.list('Contacts', `filter[phone_mobile][eq]=${wa}&fields[Contacts]=first_name&page[size]=1`))[0];
    if (c) cands = await crm.list('AOS_Quotes', `filter[billing_contact_id][eq]=${c.id}${F}`);
  }
  const open = cands.find(q => !/^Closed/.test(q.attributes.stage) && q.attributes.invoice_status !== 'Invoiced');
  const done = cands.find(q => q.attributes.invoice_status === 'Invoiced');
  if (open) log.push(await processQuote(open.id, wa, true));
  else if (done) {
    // Already accepted: show the payment options again for that invoice.
    const inv = (await crm.list('AOS_Invoices', `filter[quote_number][eq]=${done.attributes.number}&fields[AOS_Invoices]=number,total_amount,status&sort=-date_entered&page[size]=1`))[0];
    if (inv) await toChat({ event: 'invoice_ready', from: wa, invoice_id: inv.id, invoice_no: String(inv.attributes.number), total: +inv.attributes.total_amount, again: true });
    log.push({ quote: done.attributes.name, already: true, invoice: inv && inv.attributes.number });
  } else {
    await toChat({ event: 'accept_none', from: wa });
    log.push({ wa, quote: 'none open' });
  }
  return [{ json: { accept: wa, log } }];
}

// ── b) Schedule ──
const quotes = await crm.list('AOS_Quotes', 'page[size]=100&sort=-date_modified' +
  '&fields[AOS_Quotes]=name,number,stage,invoice_status,opportunity_id,billing_contact_id');

// 1) Opportunity sync (quote stage set by staff)
for (const q of quotes) {
  const a = q.attributes, target = STAGE_MAP[a.stage];
  if (!target || !a.opportunity_id) continue;
  const opp = await crm.get('Opportunities', a.opportunity_id).catch(() => null);
  if (!opp || opp.attributes.sales_stage === target[0]) continue;
  const upd = { sales_stage: target[0], probability: target[1] };
  if (target[0].startsWith('Closed')) upd.date_closed = dayKL();
  await crm.update('Opportunities', opp.id, upd);
  log.push(`opportunity ${opp.attributes.name}: ${opp.attributes.sales_stage} → ${target[0]} ${target[1]}%`);
}

// 1b) Weighted Amount (custom Decimal field weighted_amount_rm_c, plain RM so SuiteCRM never converts it from USD) = Amount × Probability,
//     for the 100 most recently changed Opportunities. This also catches staff changing the % or the amount by hand in the CRM.
const opps = await crm.list('Opportunities', 'page[size]=100&sort=-date_modified' +
  '&fields[Opportunities]=name,amount,probability,weighted_amount_rm_c');
for (const o of opps) {
  const a = o.attributes;
  const want = +((+a.amount || 0) * (+a.probability || 0) / 100).toFixed(2);
  if (a.weighted_amount_rm_c !== '' && a.weighted_amount_rm_c !== null && Math.abs(+a.weighted_amount_rm_c - want) < 0.005) continue;
  await crm.update('Opportunities', o.id, { weighted_amount_rm_c: want });
  log.push(`weighted ${a.name}: ${+a.amount} × ${+a.probability}% = ${want}`);
}

// 2) Quotes accepted by staff → Invoice + Project (WhatsApp only for quotes that came from the WhatsApp bot)
for (const q of quotes.filter(q => q.attributes.stage === 'Closed Accepted' && q.attributes.invoice_status !== 'Invoiced')) {
  const wa = q.attributes.name.startsWith('[WA]') ? await waOf(q.attributes) : '';
  log.push(await processQuote(q.id, wa, false));
}
return [{ json: { checked: quotes.length, log } }];
