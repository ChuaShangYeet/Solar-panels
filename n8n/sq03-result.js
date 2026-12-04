// SQ-03 · Result — what the staff member sees after pressing Submit.
const parsed = $('Parse Proposal').first().json;
if (!parsed.ok) {
  return [{ json: { result: 'NOT SENT — please fix: ' + (parsed.errors.join(' | ') || 'no product lines') } }];
}
const r = $input.first().json || {};
if (r.ok === true) return [{ json: { result: `Sent to the customer on WhatsApp (case ${parsed.body.case_no}). They can now customise it and ask for a quotation.` } }];
const raw = String((r.error && (r.error.message || r.error)) || r.error || 'unknown error');
const inner = raw.match(/"error":"([^"]+)"/);   // e.g. 422 - {"error":"invalid to"}
const reason = r.text === '' && r.error ? r.error : (inner ? inner[1] : raw);
return [{ json: { result: 'NOT SENT — ' + String(reason).slice(0, 300) } }];
