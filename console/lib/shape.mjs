// Turns raw SuiteCRM records into the shapes the console uses.

// SuiteCRM returns text HTML-escaped (&quot; etc.), the same quirk SQ-01 handles.
export const decode = s => String(s || '')
  .replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

// Malaysian numbers: "012-345 6789" and "+60 12-345 6789" both become 60123456789.
export function normPhone(v) {
  let d = String(v || '').replace(/\D/g, '');
  if (d.startsWith('0')) d = '60' + d.slice(1);
  return d;
}

export function parseProduct(row) {
  const a = row.attributes || {};
  const desc = decode(a.description);
  let spec = null;
  const sm = desc.match(/SPEC\s+(\{.*\})/);
  if (sm) { try { spec = JSON.parse(sm[1]); } catch { spec = null; } }
  return {
    id: row.id, name: decode(a.name), part: String(a.part_number || '').toUpperCase(), price: Number(a.price || 0),
    spec, description: desc.replace(/SPEC\s+\{.*\}/, '').trim(),
  };
}

// Cases created by SQ-04: name "[SOLAR-SIZING] SZ-XXXXXX +60...", description written by sq04-case.js.
export function parseCase(row) {
  const a = row.attributes || {};
  const name = decode(a.name);
  const m = name.match(/^\[SOLAR-SIZING\]\s+(SZ-[A-Z0-9]{6})\s*\+?(\d*)/);
  if (!m) return { id: row.id, case_no: '' };
  const desc = decode(a.description);
  const field = label => {
    const mm = desc.match(new RegExp(`${label}:\\s*([^\\n·]*)`));
    return mm ? mm[1].trim() : '';
  };
  const wa = desc.match(/Customer WhatsApp:\s*\+?(\d+)(?:\s*\(([^)]*)\))?/);
  const usage = field('Monthly usage');
  const kwh = usage.match(/([\d.]+)\s*kWh/i);
  const bill = usage.match(/RM\s*([\d.]+)/i);
  const closed = String(a.state || '') === 'Closed' || /^Closed/.test(String(a.status || ''));
  return {
    id: row.id, case_no: m[1], name,
    phone: (wa && wa[1]) || m[2] || '',
    customer_name: (wa && wa[2]) || '',
    address: field('Address'),
    project_type: field('Project type'),
    monthly_kwh: kwh ? Number(kwh[1]) : null,
    monthly_bill_rm: bill ? Number(bill[1]) : null,
    roof_type: field('Roof type'),
    phase: field('Supply phase'),
    battery: field('Battery'),
    reason: field('Why automatic sizing failed'),
    status: a.status || '', state: a.state || '', priority: a.priority || '',
    open: !closed, resolution: decode(a.resolution), assigned_user_id: a.assigned_user_id || '',
    created: a.date_entered || '', modified: a.date_modified || '',
    description: desc,
  };
}
