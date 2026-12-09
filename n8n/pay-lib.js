// ── Payment plan helper (build.py puts this at the top of the SQ-06/SQ-07 Code nodes) ──
// The payment record lives in the CRM Invoice's Description, so staff can read it and it survives
// n8n re-imports:  a readable summary + one machine line "PAYPLAN {json}".
//   { wa, plan: null|'full'|3|6|9|12, start, paid: [{ n, amt, at, rc }], reminded }
const PLANS = ['full', 3, 6, 9, 12];                      // credit card only
// Interest per plan, in %, added ONCE to the invoice total (9 months: RM6,000 + 1% = RM6,060). Keep in step with RATES in sq01-decide.js.
const RATES = { full: 0, 3: 0, 6: 0, 9: 1, 12: 2 };
const rateOf = plan => RATES[plan] || 0;
const planTotal = (total, plan) => Math.round(total * (100 + rateOf(plan))) / 100;   // what the customer pays in all
const PAY_URL = CFG.public_url + 'webhook/solar-pay';   // public_url in SQ Settings
const EVENTS = [];   // WhatsApp messages for SQ-01 (receipts, reminders), sent by the nodes after this one
const payLink = (invId, plan) => `${PAY_URL}?inv=${invId}${plan ? '&plan=' + plan : ''}`;
const months = plan => (plan === 'full' ? 1 : Number(plan));
const normPlan = p => { const v = String(p ?? '').toLowerCase(); return v === 'full' ? 'full' : PLANS.includes(Number(v)) ? Number(v) : null; };
const planName = plan => (plan === 'full' ? 'Pay in full' : `${plan} monthly installments`);
const interestTxt = plan => (rateOf(plan) ? `${rateOf(plan)}% interest` : 'interest free');
const addMonths = (iso, k) => {
  const [y, m, d] = iso.split('-').map(Number);
  const last = new Date(Date.UTC(y, m - 1 + k + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + k, Math.min(d, last))).toISOString().slice(0, 10);
};
// Equal monthly amounts of the plan total (interest included); the last month takes the rounding difference.
const schedule = (total, plan, start) => {
  const n = months(plan), cents = Math.round(planTotal(total, plan) * 100), each = Math.floor(cents / n);
  return Array.from({ length: n }, (_, i) => ({
    n: i + 1, amt: (i === n - 1 ? cents - each * (n - 1) : each) / 100, due: start ? addMonths(start, i) : null,
  }));
};
const unescapeHtml = s => String(s || '').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const PAY_MARK = '\n\n=== Payment ===';
const readPay = desc => {
  const m = unescapeHtml(desc).match(/PAYPLAN\s+(\{.*\})/);
  try { return m ? JSON.parse(m[1]) : null; } catch (e) { return null; }
};
// Rebuilds the Description: the original text, then the payment summary and the PAYPLAN line.
const writePay = (desc, st, total) => {
  const head = unescapeHtml(desc).split(PAY_MARK)[0].trim();
  const lines = [];
  if (!st.plan) lines.push(`Payment plan: not chosen yet. Payment link: ${payLink(st.inv)}`);
  else {
    const sch = schedule(total, st.plan, st.start), paidSum = st.paid.reduce((a, p) => a + p.amt, 0), due = planTotal(total, st.plan);
    lines.push(st.plan === 'full' ? `Payment plan: pay in full by credit card, ${rm(total)}`
      : `Payment plan: ${st.plan} monthly credit card installments of ${rm(sch[0].amt)} (${interestTxt(st.plan)}` +
        (rateOf(st.plan) ? `, ${rm(due - total)}, total payable ${rm(due)})` : ')'));
    lines.push(`Paid: ${st.paid.length} of ${sch.length} payment(s), ${rm(paidSum)} of ${rm(due)}`);
    for (const p of st.paid) lines.push(`  Receipt ${p.rc}: payment ${p.n}, ${rm(p.amt)}, ${p.at.slice(0, 16).replace('T', ' ')}`);
    const next = sch[st.paid.length];
    lines.push(next ? `Next payment: ${next.n} of ${sch.length}, ${rm(next.amt)}, due ${next.due}` : 'Fully paid.');
  }
  return `${head}${PAY_MARK}\n${lines.join('\n')}\nPAYPLAN ${JSON.stringify(st)}`;
};
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Page shell for the SQ-07 payment pages (phone first, light and dark).
const htmlPage = (title, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><style>
:root{--bg:#f4f2ee;--card:#fff;--ink:#1d1d1b;--mute:#6b6a66;--line:#e6e3dc;--acc:#f2a900;--ok:#1f7a4d;--okbg:#e6f4ec;--btn:#1d1d1b;--btnink:#fff}
@media (prefers-color-scheme:dark){:root{--bg:#141413;--card:#1f1f1d;--ink:#f2f0ea;--mute:#a3a19b;--line:#33322f;--ok:#5cc28f;--okbg:#1b3327;--btn:#f2a900;--btnink:#141413}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:480px;margin:0 auto;padding:24px 16px 48px}.brand{font-weight:700;letter-spacing:.2px}.brand span{color:var(--acc)}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:20px;margin-top:16px}
.muted{color:var(--mute);font-size:13px}.big{font-size:30px;font-weight:700;font-variant-numeric:tabular-nums;margin:2px 0}
.demo{display:inline-block;background:var(--acc);color:#141413;font-size:12px;font-weight:700;border-radius:99px;padding:2px 10px}
label.opt{display:flex;justify-content:space-between;align-items:center;gap:12px;border:1px solid var(--line);border-radius:10px;padding:12px 14px;margin-top:8px;cursor:pointer}
label.opt:has(input:checked){border-color:var(--acc);box-shadow:0 0 0 1px var(--acc)}label.opt input{margin-right:10px;accent-color:var(--acc)}
.amt{font-variant-numeric:tabular-nums;font-weight:600;white-space:nowrap}
.field{display:block;width:100%;border:1px solid var(--line);border-radius:8px;padding:10px 12px;margin-top:6px;background:transparent;color:var(--mute);font:inherit}
.row{display:flex;gap:10px}.row>*{flex:1}
button{width:100%;margin-top:18px;border:0;border-radius:10px;padding:14px;font:inherit;font-weight:700;background:var(--btn);color:var(--btnink);cursor:pointer}
button:disabled{opacity:.6}table{width:100%;border-collapse:collapse;font-size:14px}td{padding:8px 0;border-bottom:1px solid var(--line)}
td:last-child{text-align:right}.tag{font-size:12px;font-weight:600;border-radius:99px;padding:1px 8px}.paid{background:var(--okbg);color:var(--ok)}
.due{background:var(--acc);color:#141413}.ok{color:var(--ok);font-weight:700;font-size:20px}a{color:inherit}
</style></head><body><main><div class="brand">${esc(CFG.company_name || 'Payment')}</div>${body}</main></body></html>`;
// ── end of payment helper ──
