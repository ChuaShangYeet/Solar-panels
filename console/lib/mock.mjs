// Demo backend (CONSOLE_MOCK=1): in-memory stand-ins for SuiteCRM, the bot and n8n, shaped like
// the real records so the whole console can be tried without touching live customers.
// All names, numbers and prices here are made up.
import { parseProduct, parseCase, normPhone } from './shape.mjs';

export const mode = 'demo';
export const missingConfig = () => [];
const id = () => crypto.randomUUID();
const ago = (h) => new Date(Date.now() - h * 3600e3).toISOString().slice(0, 19) + '+00:00';   // SuiteCRM V8 format
const DEMO_ASSIGNEE = '00000000-0000-4000-8000-0000000000e1';
const spec = (o) => `SPEC ${JSON.stringify(o).replace(/"/g, '&quot;')}`;   // HTML-escaped, like SuiteCRM

const P = (name, part, price, s, extra = '') => ({ id: id(), attributes: { name, part_number: part, price: String(price), description: `${extra}${s ? '\n' + spec(s) : ''}` } });
const productRows = [
  P('Solar Panel 450W', 'PNL-450', 480, null, 'Mono PERC panel'),
  P('Solar Panel 550W', 'PNL-550', 620, null, 'Mono PERC panel'),
  P('Inverter 5kW', 'INV-5K', 4800, null),
  P('Solar Panel 620W N-type', 'SOLAR-PNL-620', 700, { category: 'panel', watt: 620, area_m2: 2.69 }),
  P('On-grid Inverter 5kW 1-phase', 'SOLAR-INV-5K-1P', 4200, { category: 'inverter', phase: 'single', kwac: 5, type: 'ongrid', tier: 'standard' }),
  P('On-grid Inverter 5kW 1-phase (Huawei)', 'SOLAR-INV-5K-1P-H', 5100, { category: 'inverter', phase: 'single', kwac: 5, type: 'ongrid', tier: 'premium' }),
  P('On-grid Inverter 10kW 3-phase', 'SOLAR-INV-10K-3P', 7400, { category: 'inverter', phase: 'three', kwac: 10, type: 'ongrid', tier: 'standard' }),
  P('On-grid Inverter 15kW 3-phase', 'SOLAR-INV-15K-3P', 9800, { category: 'inverter', phase: 'three', kwac: 15, type: 'ongrid', tier: 'standard' }),
  P('Hybrid Inverter 5kW 1-phase', 'SOLAR-HYB-5K-1P', 6900, { category: 'inverter', phase: 'single', kwac: 5, type: 'hybrid', tier: 'standard' }),
  P('Hybrid Inverter 10kW 3-phase', 'SOLAR-HYB-10K-3P', 11800, { category: 'inverter', phase: 'three', kwac: 10, type: 'hybrid', tier: 'standard' }),
  P('Lithium Battery 5kWh', 'SOLAR-BAT-5KWH', 8500, { category: 'battery', kwh: 5 }),
  P('Mounting Kit – Metal Deck (per panel)', 'SOLAR-MNT-METAL', 150, { category: 'mounting', roof: 'metal_deck' }),
  P('Mounting Kit – Tile Roof (per panel)', 'SOLAR-MNT-TILE', 210, { category: 'mounting', roof: 'tile' }),
  P('Mounting Kit – Flat Concrete (per panel)', 'SOLAR-MNT-FLAT', 260, { category: 'mounting', roof: 'flat' }),
  P('Protection & Cabling Kit 1-phase', 'SOLAR-BOS-1P', 1800, { category: 'bos', phase: 'single' }),
  P('Protection & Cabling Kit 3-phase', 'SOLAR-BOS-3P', 2900, { category: 'bos', phase: 'three' }),
  P('Installation & Solar ATAP Application (per kWp)', 'SOLAR-SVC-KWP', 900, { category: 'service', unit: 'kwp' }),
];

const caseDesc = (no, phone, name, addr, type, usage, roof, phase, bat, why) => [
  `Solar sizing needed — case ${no}`, `Customer WhatsApp: +${phone}${name ? ` (${name})` : ''}`, `Address: ${addr}`,
  `Map: https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addr)}`, `Project type: ${type}`,
  `Monthly usage: ${usage}`, `Roof type: ${roof} · Supply phase: ${phase} · Battery: ${bat}`, `Why automatic sizing failed: ${why}`,
].join('\n');
const C = (no, phone, name, addr, type, usage, roof, phase, bat, why, hours, state = 'Open', status = 'Open_New') => ({
  id: id(), attributes: {
    name: `[SOLAR-SIZING] ${no} +${phone}`, description: caseDesc(no, phone, name, addr, type, usage, roof, phase, bat, why),
    state, status, priority: 'P2', assigned_user_id: state === 'Closed' ? '' : DEMO_ASSIGNEE, resolution: state === 'Closed' ? 'Customer cancelled the request on WhatsApp.' : '',
    date_entered: ago(hours), date_modified: ago(hours),
  },
});
const caseRows = [
  C('SZ-9EEL03', '60123456701', 'Demo Customer A', '12 Jalan Contoh 3, Taman Demo, 43000 Kajang', 'residential', 'RM450 bill', 'tile', 'single', 'no', 'automatic roof check not configured', 5),
  C('SZ-K2M7QX', '60198765402', 'Demo Customer B', 'Lot 8, Jalan Industri Demo, 41050 Klang', 'commercial', '1800 kWh', 'metal_deck', 'three', 'yes', 'address not precise (street level only)', 26),
  C('SZ-P4T1ZB', '60161112203', '', '3 Lorong Sampel, 11900 Bayan Lepas', 'residential', 'RM220 bill', 'flat', 'single', 'not stated', 'shared terrace roof', 80, 'Closed', 'Closed_Closed'),
];

const contactRows = [
  { id: id(), attributes: { first_name: 'Demo', last_name: 'Customer A', phone_mobile: '012-345 6701', email1: 'customer.a@example.com', primary_address_street: '12 Jalan Contoh 3, Taman Demo, 43000 Kajang', date_entered: ago(30) } },
  { id: id(), attributes: { first_name: 'Demo', last_name: 'Customer D', phone_mobile: '0172223304', email1: 'customer.d@example.com', primary_address_street: '22 Jalan Uji, 47300 Petaling Jaya', date_entered: ago(50) } },
  { id: id(), attributes: { first_name: '', last_name: 'TEST n8n Demo', phone_mobile: '0123456789', email1: 'test@example.com', primary_address_street: '1 Test Road', date_entered: ago(90) } },
];
const Q = (name, no, total, stage, c, hours) => ({ id: id(), assigned_user_id: name.startsWith('[WA]') && hours < 30 ? DEMO_ASSIGNEE : '', name, number: no, total, stage, created: ago(hours), contact_id: c.id, contact_name: `${c.attributes.first_name} ${c.attributes.last_name}`.trim(), address: c.attributes.primary_address_street, whatsapp: name.startsWith('[WA]') });
const quoteRows = [
  Q('[WA] Q-20261129-1530-AB12', 44, 21340.5, 'Delivered', contactRows[1], 20),
  Q('[WA] Q-20261128-0915-CD34', 43, 7440, 'Delivered', contactRows[0], 45),
  Q('[WA] Q-20261127-0211-OGP2', 42, 7440, 'Delivered', contactRows[2], 70),
  Q('Office supply restock', 41, 1290, 'Draft', contactRows[2], 120),
];

const sess = {
  '60123456701': { state: 'idle', waitingCase: true, case_no: 'SZ-9EEL03', lang: 'en', jid: '60123456701@s.whatsapp.net', updated: Date.now() - 5 * 3600e3,
    details: { name: 'Demo Customer A' }, project: { type: 'residential', monthly_bill_rm: 450, roof_type: 'tile', phase: 'single', battery: false, address: '12 Jalan Contoh 3, Taman Demo, 43000 Kajang' }, cart: [],
    history: [
      { r: 'customer', t: 'Hi, I want solar for my house' },
      { r: 'bot', t: 'Great! To size it I need: your average monthly TNB bill (RM) or kWh used, the roof area (or the property address), and the roof type.' },
      { r: 'customer', t: 'Bill about RM450, tile roof, 12 Jalan Contoh 3, Taman Demo, Kajang' },
      { r: 'bot', t: 'Thanks! Our engineer will check your roof and reply within 1–2 working days (case SZ-9EEL03).' },
    ] },
  '60198765402': { state: 'idle', waitingCase: true, case_no: 'SZ-K2M7QX', lang: 'ms', jid: '60198765402@s.whatsapp.net', updated: Date.now() - 26 * 3600e3,
    details: { name: 'Demo Customer B' }, project: { type: 'commercial', monthly_kwh: 1800, roof_type: 'metal_deck', phase: 'three', battery: true }, cart: [],
    history: [
      { r: 'customer', t: 'Nak pasang solar untuk kilang, 1800kWh sebulan, 3 fasa, nak bateri' },
      { r: 'bot', t: 'Terima kasih! Jurutera kami akan semak bumbung anda dan membalas dalam 1–2 hari bekerja (kes SZ-K2M7QX).' },
    ] },
  '60172223304': { state: 'collect_details', lang: 'en', jid: '60172223304@s.whatsapp.net', updated: Date.now() - 40 * 60e3,
    details: { name: 'Demo Customer D', email: 'customer.d@example.com' }, product: { name: 'Solar Panel 550W' }, qty: 20, cart: [],
    history: [
      { r: 'customer', t: 'how much for 20 pcs 550w panel' },
      { r: 'bot', t: 'Solar Panel 550W: 20 × RM620.00 = RM12,400.00. Would you like a quotation?' },
      { r: 'customer', t: 'yes' },
      { r: 'bot', t: 'Please provide your phone number and address.' },
    ] },
  '60135550105': { state: 'offer_quote', lang: 'zh', jid: '60135550105@s.whatsapp.net', updated: Date.now() - 8 * 60e3, details: {}, cart: [],
    history: [{ r: 'customer', t: '5kW 逆变器多少钱？' }, { r: 'bot', t: 'Inverter 5kW 的价格是 RM4,800.00/件。需要为您准备报价单吗？' }] },
};
const sent = [];   // outbound WhatsApp log (demo only)

export const products = async () => productRows.map(parseProduct);
export const cases = async () => caseRows.map(parseCase);
export const getCase = async (cid) => { const r = caseRows.find(c => c.id === cid); return r ? parseCase(r) : null; };
export async function updateCase(cid, attributes) {
  const r = caseRows.find(c => c.id === cid);
  if (!r) throw new Error('case not found');
  Object.assign(r.attributes, attributes, { date_modified: ago(0) });
}
const notes = [];
export async function addNote(parent_type, parent_id, name, description) { notes.push({ parent_type, parent_id, name, description, at: ago(0) }); }
export const quotes = async () => quoteRows;
export const contacts = async () => contactRows.map(r => {
  const a = r.attributes;
  return { id: r.id, name: `${a.first_name} ${a.last_name}`.trim(), phone: a.phone_mobile, phone_norm: normPhone(a.phone_mobile), email: a.email1, address: a.primary_address_street, created: a.date_entered };
});
export const crmLink = () => '';
export const users = async () => new Map([[DEMO_ASSIGNEE, 'Demo Engineer']]);
export const sessions = async () => ({ available: true, sessions: sess });
export const botHealth = async () => ({ reachable: true, connected: true });
export const crmHealth = async () => true;

export async function sendWhatsApp({ to, text }) {
  if (!/^\d{7,15}$/.test(to)) return { ok: false, error: 'invalid to' };
  // Like the real bot: a manual send does not enter SQ-01's conversation memory.
  sent.push({ to, text, at: Date.now() });
  return { ok: true, id: 'DEMO' + sent.length };
}

// Behaves like SQ-01's staff_proposal branch: find the chat by case no, price from the catalogue, send.
export async function sendProposal({ case_no, lines, note }) {
  const hit = Object.entries(sess).find(([, s]) => s.case_no === case_no);
  if (!hit) return { ok: false, error: `Case ${case_no} not found, or the conversation expired.` };
  const [, s] = hit;
  if (!s.waitingCase && s.state !== 'awaiting_staff' && s.state !== 'proposal') return { ok: false, error: `Case ${case_no} is not waiting for a proposal (state: ${s.state}).` };
  const cat = await products();
  const priced = lines.map(l => ({ p: cat.find(c => c.part === l.part), qty: l.qty }));
  const bad = priced.find(x => !x.p);
  if (bad) return { ok: false, error: 'a part number is not in the CRM' };
  const total = priced.reduce((n, x) => n + x.p.price * x.qty, 0);
  const text = ['Our engineer has prepared your solar system:', ...priced.map(x => `• ${x.qty} × ${x.p.name}`), `Estimated total: RM${total.toLocaleString('en-MY', { minimumFractionDigits: 2 })}`, ...(note ? ['', note] : []), '', 'OK? Shall I prepare the quotation?'].join('\n');
  Object.assign(s, { state: 'proposal', waitingCase: false, cart: priced.map(x => ({ id: x.p.id, qty: x.qty })), updated: Date.now() });
  s.history = [...s.history, { r: 'bot', t: text.slice(0, 400) }].slice(-10);
  return { ok: true };
}
