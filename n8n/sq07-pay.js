// SQ-07 · Record Payment (POST /webhook/solar-pay from the payment page). DEMO: no card is charged.
// Fixes the plan on the first payment, records the payment on the CRM Invoice (Description + status),
// saves a receipt PDF on the Invoice and sends it to the customer on WhatsApp (through SQ-01).
const b = $input.first().json.body || {};
const invId = String(b.inv || ''), n = Number(b.n);
const page = (msg, ok) => [{ json: { html: htmlPage('Payment', `<div class="card">${ok ? '<div class="ok">Payment received</div>' : ''}<p>${msg}</p>
<p><a href="${esc(payLink(invId))}">Back to the invoice</a></p></div>`) } }];
if (!/^[0-9a-f-]{36}$/i.test(invId) || !(n >= 1)) return page('This payment request is not valid.');
const I = await crm.get('AOS_Invoices', invId).catch(() => null);
if (!I) return page('Invoice not found.');
const a = I.attributes, total = +a.total_amount || 0, no = String(a.number || '');
const st = readPay(a.description) || { inv: invId, wa: '', plan: null, start: null, paid: [], reminded: 0 };
st.inv = invId;
if (!st.plan) {
  const plan = normPlan(b.plan);
  if (!plan) return page('Please choose how you would like to pay.');
  st.plan = plan;
  st.start = dayKL();
}
const sch = schedule(total, st.plan, st.start), next = sch[st.paid.length];
if (!next) return page('This invoice is already fully paid. Thank you!', true);
if (n !== next.n) return page(`Payment ${n} was already received. Nothing more was charged.`, true);

// Record the payment
const rc = `RC${no}-${String(next.n).padStart(2, '0')}`;
const at = new Date(Date.now() + 8 * 3600e3).toISOString().replace('Z', '+08:00');
st.paid.push({ n: next.n, amt: next.amt, at, rc, card: '4242 (demo)' });
const after = sch[st.paid.length] || null;
const paidSum = +st.paid.reduce((s, p) => s + p.amt, 0).toFixed(2), payable = planTotal(total, st.plan);
await crm.update('AOS_Invoices', invId, { status: after ? 'Unpaid' : 'Paid', description: writePay(a.description, st, total) });

// Receipt PDF
const c = a.billing_contact_id ? await crm.get('Contacts', a.billing_contact_id).catch(() => null) : null;
const ca = c ? c.attributes : {};
const name = `${ca.first_name || ''} ${ca.last_name || ''}`.trim() || unescapeHtml(a.billing_contact || a.billing_account || 'Customer');
const d = pdfFrame('RECEIPT', `No. ${rc}`);
let y = 122;
d.text(48, y, 'Received from', { size: 9, bold: true, color: '#666666' });
[unescapeHtml(a.billing_account) !== name ? unescapeHtml(a.billing_account) : '', name, st.wa ? '+' + st.wa : '', ca.email1 || '']
  .filter(Boolean).forEach((s, i) => d.text(48, y + 16 + i * 14, s, { size: 10, bold: i === 0 }));
[['Receipt no.', rc], ['Date', at.slice(0, 10)], ['Invoice no.', no], ['Payment method', 'Credit card **** 4242 (demo)']]
  .forEach(([k, v], i) => { d.text(330, y + i * 16, k, { size: 9, color: '#666666' }); d.text(547, y + i * 16, v, { size: 10, align: 'right' }); });
y = 210;
d.box(48, y, 499, 64, '#f3f3f3');
d.text(64, y + 24, sch.length > 1 ? `Installment ${next.n} of ${sch.length} (${st.plan} months, ${interestTxt(st.plan)})` : 'Full payment', { size: 10, color: '#444444' });
d.text(64, y + 48, 'Amount received', { size: 11, bold: true });
d.text(531, y + 48, rm(next.amt), { size: 20, bold: true, align: 'right' });
y += 96;
const sum = [['Invoice total', rm(total)],
  ...(payable > total ? [[`Interest (${rateOf(st.plan)}%)`, rm(payable - total)], ['Total payable', rm(payable)]] : []),
  ['Paid to date', rm(paidSum)], ['Balance', rm(payable - paidSum)]];
if (after) sum.push(['Next payment', `${rm(after.amt)} due ${after.due}`]);
sum.forEach(([k, v], i) => { d.text(48, y + i * 18, k, { size: 10, color: '#666666' }); d.text(547, y + i * 18, v, { size: 10, bold: k === 'Balance', align: 'right' }); });
y += sum.length * 18 + 20;
d.para(48, y, after ? 'Thank you for your payment. We will remind you on WhatsApp before each next installment.'
  : 'Thank you! This invoice is now fully paid.', 499, { size: 10 });
const pdf = d.base64(), fileName = `Receipt-${rc}.pdf`;
await crm.create('Notes', { name: `Receipt ${rc} (${rm(next.amt)})`, filename: fileName, file_mime_type: 'application/pdf',
  filecontents: pdf, parent_type: 'AOS_Invoices', parent_id: invId, contact_id: a.billing_contact_id || '', assigned_user_id: ASSIGNEE,
  description: `Payment ${next.n} of ${sch.length}, ${rm(next.amt)}, credit card **** 4242 (DEMO, nothing charged). n8n SQ-07.` });

// WhatsApp receipt
let sent = false;
if (st.wa) {
  await helpers.httpRequest({ method: 'POST', url: 'http://localhost:5678/webhook/sales-chat',
    headers: { 'x-webhook-secret': $env.N8N_FORWARD_SECRET, 'Content-Type': 'application/json' }, timeout: 60000,
    body: JSON.stringify({ event: 'payment_received', from: st.wa, invoice_id: invId, invoice_no: no, plan: st.plan, total, rc, amt: next.amt, n: next.n, of: sch.length,
      next: after ? { amt: after.amt, due: after.due } : null, pdf_base64: pdf, file_name: fileName }) })
    .then(() => { sent = true; }).catch(() => {});
}
return page(`${rm(next.amt)} paid by credit card (demo). Receipt <strong>${esc(rc)}</strong>${sent ? ' has been sent to your WhatsApp' : ' is saved with your invoice'}.` +
  (after ? `<br>Next payment: ${rm(after.amt)}, due ${esc(after.due)}.` : '<br>Your invoice is now fully paid.'), true);
