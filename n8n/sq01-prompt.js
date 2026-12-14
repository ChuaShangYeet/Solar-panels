// SQ-01 · Build AI Prompt
// Loads this customer's conversation state and the live CRM catalogue, and asks the AI to
// *understand* the message. The AI never writes prices or picks the system size: prices come
// from the CRM and sizing from the calculator in "Decide Reply".
const m = $('Check & Normalize').first().json;
const sd = $getWorkflowStaticData('global');
// CRM token + catalogue: fresh from the CRM every 10 minutes (Refresh CRM? → CRM Token → CRM Products), else from the cache.
if ($('CRM Products').isExecuted) {
  const catalog = ($('CRM Products').first().json.data || []).map(p => {
    const a = p.attributes || {};
    let spec = null;
    // SuiteCRM returns text HTML-escaped (&quot; etc.) — decode before reading the SPEC JSON.
    const desc = String(a.description || '').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    const sm = desc.match(/SPEC\s+(\{.*\})/);
    if (sm) { try { spec = JSON.parse(sm[1]); } catch (e) { spec = null; } }
    return { id: p.id, name: String(a.name || ''), part: String(a.part_number || ''), price: Number(a.price || 0), spec };
  }).filter(p => p.name);
  sd.crm = { url: $('Config').first().json.crm_url, token: $('CRM Token').first().json.access_token, catalog,
             until: Date.now() + 10 * 60e3 };
}
const crm = sd.crm || {};
const catalog = crm.catalog || [];

sd.sessions = sd.sessions || {};
const now = Date.now();
// Sessions waiting on staff or holding a proposal live longer than casual chats.
const KEEP = s => (['awaiting_staff', 'roof_check', 'proposal', 'quoted', 'pay_choice', 'paying'].includes(s.state) || s.case_no) ? 14 * 24 * 3600e3 : 24 * 3600e3;
for (const [k, v] of Object.entries(sd.sessions)) {
  if (now - (v.updated || 0) > KEEP(v)) delete sd.sessions[k];
}
let s = sd.sessions[m.phone];
const LONG_STATES = ['awaiting_staff', 'roof_check', 'proposal', 'collect_details', 'quoted', 'pay_choice', 'paying', 'need_bill', 'need_kwh'];
if (!s || (now - (s.updated || 0) > 30 * 60e3 && !LONG_STATES.includes(s.state))) {
  // New conversation after 30 min of silence; keep contact details (24 h) and project answers.
  s = {
    state: 'idle', history: [], details: (s && s.details) || {}, fullNameAsked: !!(s && s.fullNameAsked),
    options: [], product: null, qty: 1, qtyGiven: false, project: (s && s.project) || {}, cart: [],
    lang: (s && s.lang) || m.lang_hint,
    bill: (s && s.bill) || null,   // the electricity bill read earlier (no file, only the details)
    case_no: (s && s.case_no) || null, waitingCase: !!(s && (s.waitingCase || s.state === 'awaiting_staff')),
  };
}
s.project = s.project || {};
s.cart = s.cart || [];

const system = `You are the language-understanding step of a WhatsApp sales assistant for a Malaysian solar & building-supply company.
Customers write casually in English, Malay, Chinese or a mix. Read the newest message in context and return ONLY a JSON object.

Schema:
{
 "intent": "send_bill" | "price_inquiry" | "solar_project" | "project_info" | "modify_list" | "choose_option" | "browse_catalog" | "confirm_yes" | "confirm_no" | "give_details" | "accept_quote" | "choose_payment" | "cancel" | "agent" | "other",
 "wants_quote": boolean,
 "wants_alternatives": boolean,
 "product_ids": string[],
 "qty": number | null,
 "items": [ { "product_id": string, "qty": number | null } ],
 "project": { "type": "home"|"shop"|"factory"|"other"|null, "monthly_bill_rm": number|null, "monthly_kwh": number|null,
              "roof_area_m2": number|null, "address": string|null, "roof_type": "metal_deck"|"tile"|"flat"|null,
              "phase": "single"|"three"|"unsure"|null, "battery": boolean|null },
 "changes": [ { "op": "set_qty"|"add"|"remove"|"replace", "product_id": string, "qty": number|null, "replace_id": string|null } ],
 "details": { "name": string|null, "company": string|null, "phone": string|null, "email": string|null, "address": string|null },
 "payment_plan": "full" | 3 | 6 | 9 | 12 | null,
 "bill": { "is_bill": boolean, "provider": "TNB"|"SESB"|"SEB"|"other"|null, "account_no": string|null, "name": string|null,
           "premises_address": string|null, "bill_date": string|null, "period_from": string|null, "period_to": string|null,
           "days": number|null, "tariff": string|null, "kwh": number|null } | null,
 "lang": "en" | "ms" | "zh",
 "reply": string
}

Rules:
- BILL_TEXT (only when the customer sent a photo or PDF): the OCR text of that file. Then intent = send_bill and fill "bill":
  is_bill = true only for a Malaysian electricity bill (TNB / Tenaga Nasional, SESB / Sabah Electricity, SEB / Sarawak Energy);
  kwh = the electricity USED in THIS bill ("Penggunaan", "Jumlah Penggunaan (kWh)", "Units/Unit kWh", "Consumption"), a number.
  NOT a meter reading, NOT the past months' history chart, NOT a RM amount. Several tariff blocks → their sum. Unclear → null.
  days = days in the bill period if shown ("Tempoh bil", "Bil. hari", from/to dates), else null. Dates as YYYY-MM-DD.
  tariff = the tariff name as printed (e.g. "Domestik", "Komersial B", "C1", "DM"). premises_address = the supply / premises address.
  Copy values exactly; never invent. No BILL_TEXT → bill null. Not an electricity bill → is_bill false, other fields null.
- intent:
  price_inquiry = asks the price/availability of a specific product;
  solar_project = wants a solar system / installation / recommendation for a home, shop, factory or project ("I want solar for my house", "pasang solar", "装太阳能");
  project_info = answers questions about their project (bill, roof size, address, roof type, phase, battery, project type);
  modify_list = ONLY when CART is not empty: asks to change the proposed product list (more/fewer panels, add/remove battery, another inverter brand, etc.);
  browse_catalog = wants to see what products / the catalogue / price list you have, without naming a specific product ("show me your catalogue", "what do you sell?", "senarai produk", "有什么产品");
  When CART is empty, "more battery", "battery please", "I want 3 panels" = price_inquiry with those product_ids (and qty if stated).
  choose_option = picks one of OPTIONS; confirm_yes = clearly agrees to what the bot just asked (yes, ok, sure, boleh, 好); confirm_no = declines;
  acknowledgements like "I see", "I see, ok", "noted", "got it", "thanks" are intent other (wants_quote false), NOT confirm_yes;
  give_details = gives name/phone/email/address for the quotation; cancel = stop/start over; agent = wants a human; other = anything else.
  accept_quote = accepts the quotation PDF they already received and wants to go ahead / be invoiced ("ACCEPT", "I accept the quotation",
  "agree with the quote, proceed", "setuju, teruskan", "接受报价"). When state is quoted, a plain "yes"/"ok"/"confirm" is also accept_quote.
  Agreeing to a product list or asking FOR a quotation is NOT accept_quote.
  choose_payment = state is pay_choice or paying and the customer says how they want to pay (full payment or 3/6/9/12 monthly installments).
- wants_quote: true only if THIS message asks for, or agrees to, a quotation.
- product_ids: CATALOG ids for price_inquiry/choose_option (best first, max 10, [] if none). A product type ("solar panel", "inverters", "list of batteries") → ALL CATALOG items of that type. Never invent ids.
- items: when THIS message picks SEVERAL products to buy (by option number from OPTIONS or by name), one entry per product with its own qty
  (null if not stated). "5 of 1, 2 and 4" → the ids of options 1, 2 and 4, qty 5 each; "2 Huawei and 3 Solis" → qty 2 and 3.
  Then intent = choose_option and product_ids = the same ids. One product or none → [].
- wants_alternatives: true when THIS message asks for other / more / different / cheaper options, brands or models
  ("do you have other batteries?", "any other?", "what else do you have?", "ada lain?", "还有别的吗？"), even if very short — use recent_conversation
  and last_shown to know what they mean. Then intent = price_inquiry and product_ids = ALL CATALOG items of that kind, INCLUDING the ones in last_shown
  (so it is clear when there is nothing else). Otherwise false.
- project: only values stated in THIS message, else null. Convert units: sq ft → m² (÷10.764); "RM300 bill" → monthly_bill_rm 300; "600 kWh" → monthly_kwh 600.
  When the state is project_intake or awaiting a roof answer and the customer gives a street address, put it in project.address (NOT details.address).
  roof_type: metal sheet/zinc/metal deck → metal_deck; genting/clay/concrete tiles → tile; flat concrete/slab → flat. "not sure" about phase → "unsure". "no battery" → false.
- changes (only for modify_list), using ids from CART or CATALOG:
  "make it 15 panels" → set_qty on the cart's panel id, qty 15;  "remove the battery" → remove;  "add a battery" → add battery id, qty 1;
  "use Huawei inverter" → replace: product_id = current inverter id in CART, replace_id = the matching CATALOG inverter id.
- details: only for give_details (the quotation contact details), values from THIS message.
  The customer may send back the bot's form ("Name: ...", "Company name (if any): ...", "Phone: ...", "Email: ...", "Address: ...", or the Malay/Chinese labels):
  read each value from its own line. A company line left empty (or "-", "none", "tiada") → company "-"; other empty lines → null.
  company = ONLY a business name the customer clearly wrote (e.g. "ABC Sdn Bhd", "Lim Trading"); never copy the person's name into company. Not mentioned → null. Only when they explicitly say it's for their home / personal / "skip" / no company → "-".
- payment_plan: only for choose_payment: "full" for pay in full / one payment / "bayar penuh" / "一次付清"; otherwise the number of months
  the customer picked (3, 6, 9 or 12), e.g. "6 months", "12", "ansuran 9 bulan", "分12期". Anything else → null.
- When state is need_kwh, a number the customer types ("620", "620 kWh") is the kWh from their bill: intent project_info, project.monthly_kwh = that number.
  When state is need_bill and they send no file, use the normal intents (e.g. other).
- lang: language of the newest message (Malay = "ms").
- reply: only when intent is "other": a short friendly answer (max 2 sentences) in the customer's language. Never state prices or make promises, and never mention engineers, proposals or timelines (the system adds those). Otherwise "".`;

const cartView = s.cart.map((l, i) => {
  const p = catalog.find(c => c.id === l.id);
  return { n: i + 1, id: l.id, name: p ? p.name : l.id, qty: l.qty };
});
const user = JSON.stringify({
  state: s.state,
  options: (s.options || []).map((o, i) => ({ n: i + 1, id: o.id, name: o.name })),
  current_product: s.product ? s.product.name : null,
  last_shown: (s.shown || []).map(id => { const p = catalog.find(c => c.id === id); return p ? p.name : id; }),
  project_known: s.project,
  cart: cartView,
  collected_details: s.details,
  recent_conversation: (s.history || []).slice(-8),
  catalog: catalog.map(p => ({ id: p.id, name: p.name })),
  message: m.text,
  ...(m.media ? { BILL_TEXT: m.media.ocr_text || '(the file had no readable text)' } : {}),
  have_bill: !!s.bill,
});

// ── Quick reader: short, clear answers skip the AI (about 2 s faster). Same JSON shape as the AI's answer. ──
// Only exact replies to the question the bot just asked; anything else, or anything unsure, still goes to the AI.
function quickRead() {
  if (m.event || m.media || !m.text) return null;
  const raw = String(m.text).trim();
  const tx = raw.toLowerCase().replace(/\s+/g, ' ').replace(/[.!~。！]+$/, '').trim();
  const out = (intent, more = {}) => ({
    intent, wants_quote: false, wants_alternatives: false, product_ids: [], qty: null, items: [], project: {}, changes: [],
    details: {}, payment_plan: null, bill: null, reply: '', ...more,
  });
  // Language of the reply: only when the word clearly shows it; numbers and "ok" keep the chat's language.
  const MS = /^(boleh|ok boleh|setuju|baik|tak|tidak|tak nak|tak mau|tak payah|terima|batal|penuh|bayar penuh|.*bulan)$/;
  const EN = /^(yes|yes please|yes pls|sure|ok sure|yup|yep|yeah|confirm|proceed|go ahead|yes proceed|no|no thanks|no thank you|not now|nope|accept|i accept|cancel|start over|full|full payment|pay full|pay in full|one payment|\d+ months?)$/;
  const lang = /[一-鿿]/.test(tx) ? 'zh' : MS.test(tx) ? 'ms' : EN.test(tx) ? 'en' : undefined;
  const L = o => (lang ? { ...o, lang } : o);

  if (/^(cancel|batal|取消|start over)$/.test(tx)) return L(out('cancel'));

  if (s.state === 'need_kwh') {
    const k = tx.match(/^(\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?\s*(kwh|kw h|unit|units)?$/);
    const n = k ? Number(k[1].replace(/,/g, '')) : 0;
    return n >= 1 && n <= 100000 ? L(out('project_info', { project: { monthly_kwh: n } })) : null;
  }
  if (['pay_choice', 'paying'].includes(s.state)) {
    if (/^(full|full payment|pay full|pay in full|one payment|penuh|bayar penuh|一次付清|全额|全款)$/.test(tx)) return L(out('choose_payment', { payment_plan: 'full' }));
    const p = tx.match(/^(?:ansuran\s*)?(3|6|9|12)\s*(?:months?|bulan|个月|期|x)?$/) || tx.match(/^分\s*(3|6|9|12)\s*期$/);
    return p ? L(out('choose_payment', { payment_plan: Number(p[1]) })) : null;
  }
  if (s.state === 'pick_product') {
    const p = tx.match(/^(?:no\.?\s*|option\s*|pilihan\s*|#)?(\d{1,2})$/);
    const o = p && (s.options || [])[Number(p[1]) - 1];
    return o ? L(out('choose_option', { product_ids: [o.id] })) : null;
  }
  if (['offer_quote', 'proposal', 'quoted'].includes(s.state)) {
    if (/^(yes|yes please|yes pls|ok|okay|ok sure|sure|yup|yep|yeah|ya|boleh|ok boleh|setuju|baik|好|好的|可以|是|是的|要|confirm|proceed|go ahead|yes proceed|👍)$/.test(tx))
      return L(out('confirm_yes', { wants_quote: s.state !== 'quoted' }));
    if (s.state === 'quoted' && /^(accept|i accept|terima|接受)$/.test(tx)) return L(out('accept_quote'));
    if (s.state !== 'quoted' && /^(no|no thanks|no thank you|not now|nope|tak|tidak|tak nak|tak mau|tak payah|不|不用|不要|不用了)$/.test(tx))
      return L(out('confirm_no'));
    return null;
  }
  if (s.state === 'collect_details') {
    // The details form sent back: every line is "Label: value" (address may run on to the next lines).
    const LBL = [
      ['name', /^(name|full name|nama|nama penuh|姓名)$/],
      ['company', /^(company|company name|nama syarikat|syarikat|公司|公司名称)\s*(\((if any|jika ada)\)|（如有）)?$/],
      ['phone', /^(phone|phone number|tel|telefon|no\.? telefon|电话)$/],
      ['email', /^(email|e-mail|emel|电邮|邮箱)$/],
      ['address', /^(address|alamat|地址)$/],
    ];
    const got = {};
    let last = '';
    for (const line0 of raw.split(/\r?\n/)) {
      const line = line0.replace(/^\s*[-*•]\s*/, '').trim();
      if (!line) continue;
      const mm = line.match(/^([^:：]{2,40})[:：]\s*(.*)$/);
      const hit = mm && LBL.find(([, re]) => re.test(mm[1].trim().toLowerCase()));
      if (hit) { if (hit[0] in got) return null; got[hit[0]] = mm[2].trim(); last = hit[0]; }
      else if (last === 'address') got.address = got.address.replace(/[,\s]+$/, '') + (got.address ? ', ' : '') + line;
      else return null;
    }
    const keys = Object.keys(got);
    if (!keys.length || keys.some(k => got[k].includes('?'))) return null;
    const d = { name: null, company: null, phone: null, email: null, address: null };
    for (const k of keys) d[k] = got[k] || null;
    if ('company' in got && !got.company) d.company = '-';   // company line left empty = no company
    // Anything that doesn't look right goes to the AI, which can read it in context.
    if (d.name && (d.name.length < 2 || /^(same|sama|一样|一樣)$/i.test(d.name))) return null;
    if (d.phone && (d.phone.replace(/\D/g, '').length < 9 || /[a-z]/i.test(d.phone))) return null;
    if (d.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(d.email)) return null;
    if (!keys.some(k => d[k])) return null;
    return out('give_details', { details: d });
  }
  return null;
}
const quick = quickRead();

return [{ json: {
  session: s,
  catalog,
  quick,
  crm_token: crm.token || '',   // for Find / Close CRM Case
  needs_ai: !m.event && !quick,
  body: {
    model: $('Config').first().json.deepseek_model || 'deepseek-chat',
    messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
    response_format: { type: 'json_object' },
    temperature: 0.1,
    max_tokens: 4000,   // deepseek-flash reasons before answering; a low cap returns an empty answer
  },
} }];
