// SQ-01 · Check & Normalize
// Two kinds of input arrive on this webhook:
//   1. customer messages forwarded by the bot           { from, jid, text, message_id, ... }
//   2. internal events from SQ-03 / SQ-04 (no AI needed) { event, ... }
//        roof_result    { event, from, ok, area_m2, max_panels, source }      (SQ-04, roof size found)
//        staff_pending  { event, from, case_no }                              (SQ-04, handed to staff)
//        staff_proposal { event, case_no, lines:[{part,qty}], note }          (SQ-03 staff form)
//        invoice_ready  { event, from, invoice_id, invoice_no, total, pdf_base64?, file_name?, again? } (SQ-06)
//        accept_none    { event, from }                                       (SQ-06, no open quotation)
//        payment_received { event, from, invoice_id, invoice_no, plan, total, rc, amt, n, of, next, pdf_base64, file_name } (SQ-07)
//        payment_due    { event, from, invoice_no, n, of, amt, due, link }    (SQ-07 daily reminder)
// Edit CONFIG to point this flow at another bot tenant (container name, port 3200).
const CONFIG = {
  BOT_URL: 'http://chatbot-bot-solar-quote-1:3200',   // WhatsApp 601158585878 (tenant solar-quote)
};

const req = $input.first().json;
const headers = req.headers || {};
const secret = $env.N8N_FORWARD_SECRET || '';
if (!secret || headers['x-webhook-secret'] !== secret) return [];

const b = req.body || {};
const sd = $getWorkflowStaticData('global');
sd.sessions = sd.sessions || {};
const EVENTS = ['roof_result', 'staff_pending', 'staff_proposal', 'invoice_ready', 'accept_none', 'payment_received', 'payment_due'];

if (b.event) {
  if (!EVENTS.includes(b.event)) return [];
  let phone = String(b.from || '').replace(/\D/g, '');
  let error = '';
  if (b.event === 'staff_proposal') {
    const cn = String(b.case_no || '').trim().toUpperCase();
    const hit = Object.entries(sd.sessions).find(([, s]) => s.case_no === cn);
    if (!hit) error = `Case ${cn || '(empty)'} not found, or the conversation expired.`;
    else if (!hit[1].waitingCase && hit[1].state !== 'awaiting_staff' && hit[1].state !== 'proposal') error = `Case ${cn} is not waiting for a proposal (state: ${hit[1].state}).`;
    else phone = hit[0];
  }
  if (!phone && !error) return [];
  return [{ json: { ...CONFIG, event: b.event, payload: b, phone, jid: (sd.sessions[phone] || {}).jid || '', text: '', error, lang_hint: 'en' } }];
}

const phone = String(b.from || '').replace(/\D/g, '');
const text = String(b.text || '').trim().slice(0, 1500);
if (!phone || !text) return [];

// Drop WhatsApp re-deliveries of the same message.
sd.seen = Array.isArray(sd.seen) ? sd.seen : [];
const mid = String(b.message_id || '');
if (mid && sd.seen.includes(mid)) return [];
if (mid) { sd.seen.push(mid); if (sd.seen.length > 500) sd.seen = sd.seen.slice(-500); }

return [{ json: {
  ...CONFIG,
  event: '',
  phone,
  jid: String(b.jid || ''),
  text,
  push_name: String(b.push_name || ''),
  lang_hint: ['en', 'ms', 'zh'].includes(b.lang) ? b.lang : 'en',
} }];
