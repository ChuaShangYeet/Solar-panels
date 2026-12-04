// SQ-07 · Installment Reminders (every day 09:00 Malaysia time)
// For each unpaid invoice on a monthly plan whose next payment is due today or earlier, sends the customer one
// WhatsApp reminder with the payment link (through SQ-01), and notes that on the Invoice.
const today = dayKL();
const invs = await crm.list('AOS_Invoices', 'filter[status][eq]=Unpaid&filter[description][like]=%25PAYPLAN%25' +
  '&fields[AOS_Invoices]=number,total_amount,description&page[size]=100');
const log = [];
for (const i of invs) {
  const a = i.attributes, st = readPay(a.description);
  if (!st || !st.plan || !st.wa) continue;
  const total = +a.total_amount || 0, sch = schedule(total, st.plan, st.start), next = sch[st.paid.length];
  if (!next || next.due > today || (st.reminded || 0) >= next.n) continue;
  await helpers.httpRequest({ method: 'POST', url: 'http://localhost:5678/webhook/sales-chat',
    headers: { 'x-webhook-secret': $env.N8N_FORWARD_SECRET, 'Content-Type': 'application/json' }, timeout: 60000,
    body: JSON.stringify({ event: 'payment_due', from: st.wa, invoice_no: String(a.number), n: next.n, of: sch.length,
      amt: next.amt, due: next.due, link: payLink(i.id) }) });
  st.reminded = next.n;
  await crm.update('AOS_Invoices', i.id, { description: writePay(a.description, st, total) });
  log.push(`invoice #${a.number}: reminded payment ${next.n} of ${sch.length}`);
}
return [{ json: { checked: invs.length, log } }];
