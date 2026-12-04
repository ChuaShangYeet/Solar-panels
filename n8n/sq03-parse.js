// SQ-03 · Parse Proposal — turns the staff form into a staff_proposal event for SQ-01.
const raw = $input.first().json;
// Form answers are keyed by field name (case_no / lines / note) or, on some n8n versions, by label.
const pick = (name, label) => raw[name] ?? Object.entries(raw).find(([k]) => k.toLowerCase().startsWith(label))?.[1] ?? '';
const f = { case_no: pick('case_no', 'case number'), lines: pick('lines', 'product lines'), note: pick('note', 'note to customer') };
const caseNo = String(f.case_no || '').trim().toUpperCase();
const lines = [], errors = [];
for (const raw of String(f.lines || '').split(/\r?\n/)) {
  const line = raw.trim();
  if (!line) continue;
  const mm = line.match(/^([A-Za-z0-9][A-Za-z0-9-]*)\s*[x×*]\s*(\d+(?:\.\d+)?)$/);
  if (mm) lines.push({ part: mm[1].toUpperCase(), qty: Number(mm[2]) });
  else errors.push(line);
}
if (!/^SZ-[A-Z0-9]{6}$/.test(caseNo)) errors.unshift(`case number "${caseNo}" should look like SZ-ABC123`);
return [{ json: {
  ok: !errors.length && lines.length > 0,
  errors,
  body: { event: 'staff_proposal', case_no: caseNo, lines, note: String(f.note || '').trim().slice(0, 300) },
} }];
