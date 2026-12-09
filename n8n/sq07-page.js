// SQ-07 · Payment Page (GET /webhook/solar-pay?inv=<invoice id>&plan=<full|3|6|9|12>)
// DEMO checkout: shows the invoice, the plan choice (pay in full or 3/6/9/12 monthly credit card installments)
// or the installment schedule, and a demo card. Nothing is charged. The link carries the invoice's random CRM id.
const q = $('Open Payment Page').first().json.query || {};
const invId = String(q.inv || '');
const fail = msg => [{ json: { html: htmlPage('Payment', `<div class="card"><p>${esc(msg)}</p></div>`) } }];
if (!/^[0-9a-f-]{36}$/i.test(invId)) return fail('This payment link is not valid. Please use the link we sent on WhatsApp.');
const I = await crm.get('AOS_Invoices', invId).catch(() => null);
if (!I) return fail('Invoice not found. Please contact us on WhatsApp.');
const a = I.attributes, total = +a.total_amount || 0, no = String(a.number || '');
const st = readPay(a.description) || { inv: invId, wa: '', plan: null, start: null, paid: [], reminded: 0 };
const who = unescapeHtml(a.billing_contact || a.billing_account || '');
const head = `<div class="card"><div class="muted">Invoice #${esc(no)}${who ? ' · ' + esc(who) : ''}</div>
<div class="big">${rm(total)}</div><div class="muted">Due ${esc(a.due_date || '')}</div></div>`;
const card = `<div class="card"><div style="display:flex;justify-content:space-between;align-items:center">
<strong>Credit card</strong><span class="demo">DEMO, no real charge</span></div>
<input class="field" value="4242 4242 4242 4242" disabled aria-label="Card number">
<div class="row"><input class="field" value="12 / 30" disabled aria-label="Expiry"><input class="field" value="123" disabled aria-label="CVC"></div>
<p class="muted" style="margin:10px 0 0">This is a demo checkout. A real payment gateway replaces this box later.</p></div>`;
const action = esc(PAY_URL);

let body;
if (!st.plan) {
  const pick = normPlan(q.plan) || 'full';
  const opts = PLANS.map(p => {
    const s = schedule(total, p);
    return `<label class="opt"><span><input type="radio" name="plan" value="${p}" data-amt="${rm(s[0].amt)}"${p === pick ? ' checked' : ''}>
${p === 'full' ? 'Pay in full' : `${p} months`}${p === 'full' ? '' : `<div class="muted" style="margin-left:26px">${interestTxt(p)}, total ${rm(planTotal(total, p))}</div>`}</span>
<span class="amt">${p === 'full' ? rm(total) : rm(s[0].amt) + ' / month'}</span></label>`;
  }).join('');
  const first = schedule(total, pick)[0].amt;
  body = `${head}<form method="post" action="${action}" onsubmit="this.querySelector('button').disabled=true">
<input type="hidden" name="inv" value="${esc(invId)}"><input type="hidden" name="n" value="1">
<div class="card"><strong>How would you like to pay?</strong><div class="muted">By credit card only. 3 and 6 months are interest free.</div>${opts}</div>
${card}<button type="submit" id="pay">Pay ${rm(first)} now</button></form>
<script>document.querySelectorAll('input[name=plan]').forEach(r=>r.addEventListener('change',()=>{document.getElementById('pay').textContent='Pay '+r.dataset.amt+' now'}))</script>`;
} else {
  const sch = schedule(total, st.plan, st.start), next = sch[st.paid.length];
  const rows = sch.map(s => {
    const p = st.paid.find(x => x.n === s.n);
    const tag = p ? `<span class="tag paid">Paid</span>` : s === next ? `<span class="tag due">Next</span>` : '';
    return `<tr><td>${sch.length > 1 ? `Payment ${s.n}` : 'Full payment'} ${tag}<div class="muted">${p ? 'Receipt ' + esc(p.rc) : 'Due ' + esc(s.due)}</div></td><td class="amt">${rm(s.amt)}</td></tr>`;
  }).join('');
  const plan = `<div class="card"><strong>${esc(planName(st.plan))}</strong>${st.plan === 'full' ? '' : `<div class="muted">${interestTxt(st.plan)}, total payable ${rm(planTotal(total, st.plan))}, credit card</div>`}<table>${rows}</table></div>`;
  body = next
    ? `${head}${plan}<form method="post" action="${action}" onsubmit="this.querySelector('button').disabled=true">
<input type="hidden" name="inv" value="${esc(invId)}"><input type="hidden" name="n" value="${next.n}">${card}
<button type="submit">Pay payment ${next.n} of ${sch.length}: ${rm(next.amt)}</button></form>`
    : `${head}<div class="card"><div class="ok">Fully paid. Thank you!</div><p class="muted">Every receipt was sent to your WhatsApp.</p></div>${plan}`;
}
return [{ json: { html: htmlPage(`Invoice #${no}`, body) } }];
