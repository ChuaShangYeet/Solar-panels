// SQ-04 · Prepare Staff Case — text for the SuiteCRM Case and the staff WhatsApp alert.
// CONFIG.STAFF_WA: staff WhatsApp number(s) to alert, comma separated digits (empty = CRM case only).
const CONFIG = {
  STAFF_WA: '',   // staff WhatsApp number in digits, e.g. '60123456789'. Empty = no alert. (Redacted in this public copy.)
  FORM_URL: 'https://n8n.example.com/form/solar-proposal',
};
const b = $('Check & Prepare').first().json;
const r = $input.first().json;
const p = b.project || {};
const caseNo = 'SZ-' + Math.random().toString(36).slice(2, 8).toUpperCase();
const yesNo = v => (v === true ? 'yes' : v === false ? 'no' : 'not stated');
const desc = [
  `Solar sizing needed — case ${caseNo}`,
  `Customer WhatsApp: +${b.phone}${b.customer_name ? ' (' + b.customer_name + ')' : ''}`,
  `Address: ${b.address}`,
  `Map: https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(b.address)}`,
  `Project type: ${p.type || 'not stated'}`,
  `Monthly usage: ${p.monthly_kwh ? p.monthly_kwh + ' kWh' : p.monthly_bill_rm ? 'RM' + p.monthly_bill_rm + ' bill' : 'not stated'}`,
  `Roof type: ${p.roof_type || 'not stated'} · Supply phase: ${p.phase || 'not stated'} · Battery: ${yesNo(p.battery)}`,
  `Why automatic sizing failed: ${r.reason || 'unknown'}`,
  '',
  `To reply: open ${CONFIG.FORM_URL}, enter case ${caseNo} and the product lines (PART-NUMBER x QTY).`,
  'The customer gets the list on WhatsApp and can customise it and ask for a quotation.',
].join('\n');
const staff = CONFIG.STAFF_WA.split(',').map(x => x.replace(/\D/g, '')).filter(Boolean);
return [{ json: {
  case_no: caseNo,
  case_name: `[SOLAR-SIZING] ${caseNo} +${b.phone}`.slice(0, 100),
  description: desc,
  staff_to: staff[0] || '',
  staff_text: `☀️ New solar sizing request ${caseNo}\nCustomer +${b.phone}\n${b.address}\nUsage: ${p.monthly_kwh ? p.monthly_kwh + ' kWh' : p.monthly_bill_rm ? 'RM' + p.monthly_bill_rm : '?'} · Roof: ${p.roof_type || '?'} · Phase: ${p.phase || '?'}\nReply via ${CONFIG.FORM_URL}`,
} }];
