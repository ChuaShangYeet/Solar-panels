// SQ-01 · Decide Reply
// Conversation state machine. The AI's JSON says what the customer meant; this node decides
// what to do, takes prices from the CRM catalogue, sizes solar systems with fixed rules, and
// writes the reply in the customer's language.
//
// Scenario 1 (single product):  idle → offer_quote / pick_product → collect_details → quoted
// Scenario 2 (solar project):   idle → project_intake → [roof_check → awaiting_staff] → proposal
//                               ⟲ customisation → collect_details → quoted
// After the quotation PDF:      quoted → (ACCEPT) accepting → SQ-06 invoice_ready → pay_choice → (plan) paying
const m = $('Check & Normalize').first().json;
const prep = $('Build AI Prompt').first().json;
const catalog = prep.catalog || [];
const s = JSON.parse(JSON.stringify(prep.session));
// An engineer case no longer locks the chat: it waits in the background (waitingCase) while the customer keeps chatting.
if (s.state === 'awaiting_staff') { s.state = 'idle'; s.waitingCase = true; }
s.details = s.details || {};
s.options = s.options || [];
s.history = s.history || [];
s.project = s.project || {};
s.cart = s.cart || [];
if (m.jid) s.jid = m.jid;   // kept so SQ-03/SQ-04 events can reply to the same WhatsApp chat

let ai = {};
if (prep.quick) ai = JSON.parse(JSON.stringify(prep.quick));   // a short, clear answer read without the AI (Build AI Prompt)
else if (!m.event) {
  try { ai = JSON.parse($input.first().json.choices?.[0]?.message?.content || '{}'); } catch (e) { ai = {}; }
}
const aiOk = !!m.event || typeof ai.intent === 'string';
// "more battery" with no proposal list on screen is a product request, not a list change.
// A list the customer picked themselves ("5 of 1, 2 and 4") can be changed the same way.
const listOnScreen = s.cart.length && (s.state === 'proposal' || (s.state === 'offer_quote' && s.cartPicked));
if (ai.intent === 'modify_list' && !listOnScreen) {
  const ch = Array.isArray(ai.changes) ? ai.changes : [];
  ai.product_ids = [...(Array.isArray(ai.product_ids) ? ai.product_ids : []),
    ...ch.map(c => (c.op === 'replace' ? c.replace_id : c.product_id)).filter(Boolean)];
  const cq = ch.map(c => c.qty).find(q => Number.isInteger(q) && q > 0);
  if (!ai.qty && cq) ai.qty = cq;
  ai.intent = 'price_inquiry';
}
const lang = ['en', 'ms', 'zh'].includes(ai.lang) ? ai.lang : (s.lang || 'en');
s.lang = lang;

const money = n => 'RM' + Number(n || 0).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// The details form: one "Label:" line per field, for the customer to copy and fill in.
const FORM = {
  name: { en: 'Name', ms: 'Nama', zh: '姓名' },
  company: { en: 'Company name (if any)', ms: 'Nama syarikat (jika ada)', zh: '公司名称（如有）' },
  phone: { en: 'Phone', ms: 'Telefon', zh: '电话' },
  email: { en: 'Email', ms: 'Emel', zh: '电邮' },
  address: { en: 'Address', ms: 'Alamat', zh: '地址' },
};
const form = keys => keys.map(k => `${FORM[k][lang] || FORM[k].en}${lang === 'zh' ? '：' : ':'} `).join('\n');
const BILL_LBL = {
  account: { en: 'Account no.', ms: 'No. akaun', zh: '账户号码' },
  name: { en: 'Name', ms: 'Nama', zh: '姓名' },
  tariff: { en: 'Tariff', ms: 'Tarif', zh: '电价类别' },
  usage: { en: 'Usage', ms: 'Penggunaan', zh: '用电量' },
  period: { en: 'Bill period', ms: 'Tempoh bil', zh: '账单期' },
  date: { en: 'Bill date', ms: 'Tarikh bil', zh: '账单日期' },
  premises: { en: 'Premises', ms: 'Premis', zh: '用电地址' },
};
const FIELD = {
  name: { en: 'name', ms: 'nama', zh: '姓名' },
  phone: { en: 'phone number', ms: 'nombor telefon', zh: '电话号码' },
  email: { en: 'email', ms: 'emel', zh: '电邮' },
  address: { en: 'address', ms: 'alamat', zh: '地址' },
  company: { en: 'company name', ms: 'nama syarikat', zh: '公司名称' },
  usage: { en: 'your average monthly TNB bill (RM) or kWh used', ms: 'purata bil TNB bulanan (RM) atau kWh digunakan', zh: '每月平均电费（RM）或用电量（kWh）' },
  roof: { en: 'the roof area for the panels (or the property address so I can check it)', ms: 'keluasan bumbung untuk panel (atau alamat premis supaya saya boleh semak)', zh: '可安装面板的屋顶面积（或物业地址，让我帮您查）' },
  roof_type: { en: 'the roof type (metal sheet, tiles or flat concrete)', ms: 'jenis bumbung (zink/metal, genting atau konkrit rata)', zh: '屋顶类型（铁皮、瓦片或平顶水泥）' },
};
const joinList = (arr) => {
  if (lang === 'zh') return arr.join('、');
  const and = lang === 'ms' ? ' dan ' : ' and ';
  return arr.length > 1 ? arr.slice(0, -1).join(', ') + and + arr[arr.length - 1] : arr[0];
};
const T = {
  price: (n, p) => ({
    en: `The price of the ${n} is ${p} per unit. Would you like a quotation?`,
    ms: `Harga ${n} ialah ${p} seunit. Adakah anda mahu sebut harga?`,
    zh: `${n} 的价格是 ${p}/件。需要为您准备报价单吗？`,
  }),
  priceQty: (n, q, p, tot, pct) => ({
    en: `${n}: ${q} × ${p} = ${tot}${pct ? ` (after ${pct}% bulk discount)` : ''}. Would you like a quotation?`,
    ms: `${n}: ${q} × ${p} = ${tot}${pct ? ` (selepas diskaun pukal ${pct}%)` : ''}. Adakah anda mahu sebut harga?`,
    zh: `${n}：${q} × ${p} = ${tot}${pct ? `（已含 ${pct}% 批量折扣）` : ''}。需要为您准备报价单吗？`,
  }),
  options: (list) => ({
    en: `Here are the prices:\n${list}\nWould you like a quotation? Just tell me which one (and how many).`,
    ms: `Berikut harganya:\n${list}\nMahu sebut harga? Beritahu saya yang mana satu (dan berapa unit).`,
    zh: `价格如下：\n${list}\n需要报价吗？请告诉我选哪一款（以及数量）。`,
  }),
  cartPicked: (list, tot) => ({
    en: `Here's your list:\n${list}\nTotal: ${tot}\nWould you like a quotation? You can also change a quantity, for example "make the first one 3".`,
    ms: `Ini senarai anda:\n${list}\nJumlah: ${tot}\nMahu sebut harga? Anda juga boleh ubah kuantiti, contohnya "yang pertama 3 unit".`,
    zh: `您的清单：\n${list}\n合计：${tot}\n需要报价吗？也可以修改数量，例如“第一款改成 3 台”。`,
  }),
  askBill: () => ({
    en: 'Before I prepare the quotation, please send a photo or PDF of your latest electricity bill (TNB, SESB or SEB). We need it for every quotation, and the kWh on it helps us check the right system for your usage.',
    ms: 'Sebelum saya sediakan sebut harga, sila hantar gambar atau PDF bil elektrik terkini anda (TNB, SESB atau SEB). Kami perlukannya untuk setiap sebut harga, dan kWh pada bil membantu kami memilih sistem yang sesuai.',
    zh: '在准备报价单之前，请发送您最新电费单（TNB、SESB 或 SEB）的照片或 PDF。每份报价都需要电费单，单上的用电量（kWh）能帮我们确认适合您的系统。',
  }),
  askBillAgain: () => ({
    en: 'I still need a photo or PDF of your latest electricity bill before I can prepare the quotation. Reply "agent" if you would like to talk to our team.',
    ms: 'Saya masih perlukan gambar atau PDF bil elektrik terkini anda sebelum menyediakan sebut harga. Balas "ejen" jika mahu bercakap dengan pasukan kami.',
    zh: '还需要您最新电费单的照片或 PDF 才能准备报价单。如需人工协助，请回复“人工”。',
  }),
  billRead: (prov, lines) => ({
    en: `Thanks, I've read your ${prov} bill:\n${lines}\nIf anything is wrong, just tell me the right value.`,
    ms: `Terima kasih, saya sudah baca bil ${prov} anda:\n${lines}\nJika ada yang salah, beritahu saya nilai yang betul.`,
    zh: `谢谢，已读取您的 ${prov} 电费单：\n${lines}\n如有不对，请告诉我正确的数字。`,
  }),
  billNoKwh: () => ({
    en: 'Thanks, I received your bill, but I could not read the kWh used. Please type the kWh shown on the bill (for example "620 kWh").',
    ms: 'Terima kasih, bil anda sudah diterima, tetapi saya tidak dapat membaca kWh yang digunakan. Sila taip kWh pada bil (contohnya "620 kWh").',
    zh: '谢谢，已收到您的电费单，但读不到用电量。请输入单上的用电量（例如“620 kWh”）。',
  }),
  notBill: () => ({
    en: 'That does not look like an electricity bill. Please send a clear photo or the PDF of your latest TNB, SESB or SEB bill.',
    ms: 'Itu nampaknya bukan bil elektrik. Sila hantar gambar yang jelas atau PDF bil TNB, SESB atau SEB terkini anda.',
    zh: '这看起来不是电费单。请发送最新 TNB、SESB 或 SEB 电费单的清晰照片或 PDF。',
  }),
  billUnreadable: () => ({
    en: 'Sorry, I could not read that file. Please send a clearer photo of the whole bill (good light, not blurry) or the PDF bill.',
    ms: 'Maaf, saya tidak dapat membaca fail itu. Sila hantar gambar seluruh bil yang lebih jelas (cahaya terang, tidak kabur) atau bil PDF.',
    zh: '抱歉，读不出这个文件。请发送更清晰的整张电费单照片（光线充足、不模糊）或 PDF 电费单。',
  }),
  pickOne: () => ({
    en: 'Which one would you like? Reply with the name or number.',
    ms: 'Yang mana satu anda mahu? Balas dengan nama atau nombor.',
    zh: '您要哪一款呢？请回复名称或编号。',
  }),
  askAll: (form) => ({
    en: `For the quotation, please copy this form, fill it in and send it back:\n\n${form}`,
    ms: `Untuk sebut harga, sila salin borang ini, isi dan hantar semula:\n\n${form}`,
    zh: `为了准备报价单，请复制以下表格，填写后发回给我：\n\n${form}`,
  }),
  askMissing: (form) => ({
    en: `Thanks! Please fill in the rest and send it back:\n\n${form}`,
    ms: `Terima kasih! Sila lengkapkan yang selebihnya dan hantar semula:\n\n${form}`,
    zh: `谢谢！请填写以下剩余资料后发回：\n\n${form}`,
  }),
  badValue: (list) => ({
    en: `The ${list} doesn't look right — could you check it?`,
    ms: `${list} itu nampaknya tidak betul — boleh semak semula?`,
    zh: `${list}好像不正确，请再确认一下。`,
  }),
  askCompany: () => ({
    en: 'Which company is this quotation for? (Reply "skip" if it\'s for your home.)',
    ms: 'Sebut harga ini untuk syarikat apa? (Balas "skip" jika untuk rumah anda.)',
    zh: '这份报价单是给哪家公司的？（如果是家用，请回复“skip”。）',
  }),
  askFullName: (n) => ({
    en: `Thanks, ${n}! Could I have your full name as it should appear on the quotation? (Reply "same" to keep "${n}".)`,
    ms: `Terima kasih, ${n}! Boleh berikan nama penuh untuk sebut harga? (Balas "sama" untuk kekalkan "${n}".)`,
    zh: `谢谢 ${n}！请提供报价单上要显示的全名。（回复“一样”则保留“${n}”。）`,
  }),
  preparing: (n, what) => ({
    en: `Thank you, ${n}! I'm preparing your quotation for ${what} now. The PDF will arrive here in a moment.`,
    ms: `Terima kasih, ${n}! Saya sedang menyediakan sebut harga untuk ${what}. PDF akan dihantar sebentar lagi.`,
    zh: `谢谢 ${n}！正在为您准备 ${what} 的报价单，PDF 稍后发送给您。`,
  }),
  solarSystem: () => ({ en: 'your solar system', ms: 'sistem solar anda', zh: '您的太阳能系统' }),
  onlyThese: (list, one) => ({
    en: one ? `Sorry, that's the only one we carry right now: ${list}. Would you like a quotation for it, or can I help with something else?`
            : `Sorry, these are all the options we carry right now:
${list}
Would you like a quotation for one of them, or can I help with something else?`,
    ms: one ? `Maaf, itu sahaja yang kami ada buat masa ini: ${list}. Mahu sebut harga untuknya, atau ada apa-apa lagi yang boleh saya bantu?`
            : `Maaf, ini sahaja pilihan yang kami ada buat masa ini:
${list}
Mahu sebut harga untuk salah satu, atau ada apa-apa lagi yang boleh saya bantu?`,
    zh: one ? `抱歉，目前我们只有这一款：${list}。需要为它准备报价单吗？或者还有其他可以帮您的？`
            : `抱歉，目前我们只有以下选项：
${list}
需要其中一款的报价单吗？或者还有其他可以帮您的？`,
  }),
  notFound: () => ({
    en: 'Sorry, I couldn\'t find that product in our catalogue. Could you describe it another way, or reply "agent" to talk to our team?',
    ms: 'Maaf, produk itu tiada dalam katalog kami. Boleh terangkan dengan cara lain, atau balas "ejen" untuk bercakap dengan pasukan kami?',
    zh: '抱歉，目录里找不到这个产品。可以换个说法吗？或回复“人工”联系我们的团队。',
  }),
  noProblem: () => ({
    en: 'No problem! Let me know if you need anything else.',
    ms: 'Tiada masalah! Beritahu saya jika perlukan apa-apa lagi.',
    zh: '好的！有其他需要随时告诉我。',
  }),
  cancelCase: (cn) => ({
    en: `OK, cancelled — including your solar sizing request (ref ${cn}). How else can I help?`,
    ms: `OK, dibatalkan — termasuk permintaan saiz solar anda (ruj ${cn}). Ada apa-apa lagi yang boleh saya bantu?`,
    zh: `好的，已取消，包括您的太阳能评估请求（编号 ${cn}）。还有什么可以帮您？`,
  }),
  cancel: () => ({
    en: 'OK, cancelled. How else can I help?',
    ms: 'OK, dibatalkan. Ada apa-apa lagi yang boleh saya bantu?',
    zh: '好的，已取消。还有什么可以帮您？',
  }),
  agent: () => ({
    en: 'Sure. Please leave your question here and our sales team will reply to you during business hours.',
    ms: 'Baik. Sila tinggalkan soalan anda di sini dan pasukan jualan kami akan membalas pada waktu pejabat.',
    zh: '好的，请在这里留下您的问题，我们的销售团队会在办公时间回复您。',
  }),
  catalog: (list) => ({
    en: `Here's what we carry:\n${list}\nWhich one would you like prices for? Or tell me about your project (e.g. "solar for my shop") and I'll suggest a complete system.`,
    ms: `Ini produk yang kami ada:\n${list}\nYang mana satu anda mahu tahu harganya? Atau ceritakan projek anda (cth. "solar untuk kedai saya") dan saya cadangkan sistem lengkap.`,
    zh: `我们的产品如下：\n${list}\n想了解哪一类的价格？或者告诉我您的项目（例如“店铺装太阳能”），我来推荐整套系统。`,
  }),
  stillWorkingFree: (cn) => ({
    en: `Our engineer is still working on your solar proposal (ref ${cn}) — you'll get it here once it's ready. Meanwhile, feel free to ask about prices or other products.`,
    ms: `Jurutera kami masih menyediakan cadangan solar anda (ruj ${cn}) — anda akan menerimanya di sini sebaik siap. Sementara itu, tanya sahaja tentang harga atau produk lain.`,
    zh: `工程师仍在准备您的太阳能方案（编号 ${cn}），完成后会发到这里。在此期间，欢迎随时询问价格或其他产品。`,
  }),
  help: () => ({
    en: 'I can check product prices, suggest a solar system for your project, and prepare quotations. How can I help?',
    ms: 'Saya boleh semak harga produk, cadangkan sistem solar untuk projek anda, dan sediakan sebut harga. Apa yang boleh saya bantu?',
    zh: '我可以帮您查询产品价格、为您的项目推荐太阳能系统，并准备报价单。请问需要什么帮助？',
  }),
  aiDown: () => ({
    en: 'Sorry, I\'m having a little trouble right now. Please try again in a minute.',
    ms: 'Maaf, saya menghadapi sedikit masalah sekarang. Sila cuba lagi sebentar.',
    zh: '抱歉，系统暂时有点问题，请稍后再试。',
  }),
  // ── Scenario 2 ──
  askProject: () => ({
    en: 'Great, I can suggest a solar system for you! Please tell me:\n1) What is the project — home, shop or factory?\n2) Your average monthly TNB bill (RM) or kWh used (easiest: send a photo of your electricity bill)\n3) The roof area for the panels — or, if you\'re not sure, the property address and I\'ll check the roof size\n4) Roof type: metal sheet, tiles or flat concrete?\n5) Single- or three-phase supply? (not sure is fine)\n6) Do you want battery backup?',
    ms: 'Baik, saya boleh cadangkan sistem solar untuk anda! Sila beritahu:\n1) Projek apa — rumah, kedai atau kilang?\n2) Purata bil TNB bulanan (RM) atau kWh digunakan (paling mudah: hantar gambar bil elektrik anda)\n3) Keluasan bumbung untuk panel — atau jika tidak pasti, alamat premis dan saya akan semak saiz bumbung\n4) Jenis bumbung: zink/metal, genting atau konkrit rata?\n5) Bekalan satu fasa atau tiga fasa? (tidak pasti pun tak apa)\n6) Mahu bateri simpanan?',
    zh: '好的，我可以为您推荐太阳能系统！请告诉我：\n1）项目类型——住家、店屋还是工厂？\n2）每月平均电费（RM）或用电量（kWh）（最方便：直接发电费单照片）\n3）可安装面板的屋顶面积——不确定的话，给我物业地址，我帮您查屋顶大小\n4）屋顶类型：铁皮、瓦片还是平顶水泥？\n5）单相还是三相电？（不确定也没关系）\n6）需要电池储能吗？',
  }),
  // Customer answered only optional questions (project type, phase, battery): confirm them, then ask for the rest.
  projectNoted: (noted, list) => ({
    en: `Thanks, noted: ${noted}. To size your system I still need ${list}.`,
    ms: `Terima kasih, dicatat: ${noted}. Untuk mengira saiz sistem, saya masih perlukan ${list}.`,
    zh: `谢谢，已记下：${noted}。为了计算系统大小，还需要：${list}。`,
  }),
  askProjectMissing: (list) => ({
    en: `Thanks! To size your system I still need ${list}.`,
    ms: `Terima kasih! Untuk mengira saiz sistem, saya masih perlukan ${list}.`,
    zh: `谢谢！为了计算系统大小，还需要：${list}。`,
  }),
  roofChecking: () => ({
    en: 'Thanks! Let me check the roof size for that address — one moment…',
    ms: 'Terima kasih! Biar saya semak saiz bumbung untuk alamat itu — sebentar…',
    zh: '谢谢！我正在根据地址查询屋顶大小，请稍等…',
  }),
  staffPending: (cn) => ({
    en: `I couldn't measure your roof automatically, so I've passed it to our engineer (ref ${cn}). They will calculate the right system and send the product list to you here — this usually takes 1–2 working days.`,
    ms: `Saya tidak dapat mengukur bumbung anda secara automatik, jadi saya telah serahkan kepada jurutera kami (ruj ${cn}). Mereka akan mengira sistem yang sesuai dan menghantar senarai produk di sini — biasanya 1–2 hari bekerja.`,
    zh: `无法自动测量您的屋顶，已转交给我们的工程师（编号 ${cn}）。他们会计算合适的系统并在这里发送产品清单，通常需要 1–2 个工作日。`,
  }),
  stillWorking: (cn) => ({
    en: `Our engineer is still working on your solar proposal (ref ${cn}). You'll get it here as soon as it's ready.`,
    ms: `Jurutera kami masih menyediakan cadangan solar anda (ruj ${cn}). Anda akan menerimanya di sini sebaik sahaja siap.`,
    zh: `工程师仍在准备您的太阳能方案（编号 ${cn}），完成后会第一时间发给您。`,
  }),
  propAuto: () => ({ en: '☀️ Suggested solar system for you:', ms: '☀️ Cadangan sistem solar untuk anda:', zh: '☀️ 为您推荐的太阳能系统：' }),
  propStaff: () => ({ en: '☀️ Our engineer prepared this solar system for you:', ms: '☀️ Jurutera kami telah menyediakan sistem solar ini untuk anda:', zh: '☀️ 工程师为您准备的太阳能系统：' }),
  propUpdated: () => ({ en: '☀️ Updated product list:', ms: '☀️ Senarai produk dikemas kini:', zh: '☀️ 更新后的产品清单：' }),
  sysSize: (kwp, kwh) => ({
    en: `System size: ${kwp} kWp (about ${kwh} kWh/month)`,
    ms: `Saiz sistem: ${kwp} kWp (anggaran ${kwh} kWh/bulan)`,
    zh: `系统容量：${kwp} kWp（约 ${kwh} kWh/月）`,
  }),
  estTotal: (tot) => ({ en: `Estimated total: ${tot}`, ms: `Anggaran jumlah: ${tot}`, zh: `预计总额：${tot}` }),
  prelim: () => ({
    en: 'Preliminary — the final design is confirmed after a site survey.',
    ms: 'Awal — reka bentuk muktamad disahkan selepas tinjauan tapak.',
    zh: '初步方案——最终设计以现场勘察为准。',
  }),
  okQuote: () => ({
    en: 'Are you OK with this list? Would you like a quotation? You can also ask for changes, e.g. more panels, add a battery, or a different inverter brand.',
    ms: 'Adakah anda setuju dengan senarai ini? Mahu sebut harga? Anda juga boleh minta perubahan, cth. tambah panel, tambah bateri, atau jenama inverter lain.',
    zh: '这个清单可以吗？需要报价吗？也可以要求修改，例如增加面板、加电池或换其他品牌的逆变器。',
  }),
  propNo: () => ({
    en: 'No problem — tell me what you\'d like to change, or say "cancel" to stop.',
    ms: 'Tiada masalah — beritahu saya apa yang mahu diubah, atau balas "cancel" untuk berhenti.',
    zh: '没问题——请告诉我想修改什么，或回复“取消”结束。',
  }),
  noChange: () => ({
    en: 'Sorry, I didn\'t catch which item to change. You can say e.g. "make it 10 panels", "add a battery" or "use the Huawei inverter".',
    ms: 'Maaf, saya kurang jelas item mana yang mahu diubah. Contoh: "jadikan 10 panel", "tambah bateri" atau "guna inverter Huawei".',
    zh: '抱歉，没听清要改哪一项。例如可以说“改成 10 片面板”、“加一个电池”或“用华为逆变器”。',
  }),
  accepting: () => ({
    en: 'Thank you for accepting the quotation! I\'m preparing your invoice now. It will arrive here in a moment.',
    ms: 'Terima kasih kerana menerima sebut harga! Saya sedang menyediakan invois anda. Ia akan dihantar sebentar lagi.',
    zh: '感谢您接受报价！正在为您准备发票，稍后发送给您。',
  }),
  acceptNone: () => ({
    en: 'Sorry, I couldn\'t find an open quotation for this number. Tell me what you need for a new quotation, or reply "agent" to talk to our team.',
    ms: 'Maaf, saya tidak menemui sebut harga yang masih terbuka untuk nombor ini. Beritahu saya keperluan anda untuk sebut harga baharu, atau balas "ejen".',
    zh: '抱歉，找不到此号码未处理的报价单。请告诉我您的需求以重新报价，或回复“人工”联系我们的团队。',
  }),
  payOptions: (no, tot, opts, again) => ({
    en: `${again ? `Your quotation is already accepted. Your invoice #${no}, total ${tot}.` : `Here is your invoice #${no}, total ${tot}. Thank you for your order!`}

How would you like to pay? Credit card only:
${opts}

Reply FULL, 3, 6, 9 or 12.`,
    ms: `${again ? `Sebut harga anda sudah diterima. Invois #${no}, jumlah ${tot}.` : `Ini invois anda #${no}, jumlah ${tot}. Terima kasih atas pesanan anda!`}

Bagaimana anda mahu membayar? Kad kredit sahaja:
${opts}

Balas FULL, 3, 6, 9 atau 12.`,
    zh: `${again ? `您的报价已确认。发票 #${no}，总额 ${tot}。` : `这是您的发票 #${no}，总额 ${tot}。感谢您的订购！`}

请选择付款方式（仅限信用卡）：
${opts}

请回复 FULL、3、6、9 或 12。`,
  }),
  payFull: (tot) => ({ en: `FULL: pay in full, ${tot}`, ms: `FULL: bayar penuh, ${tot}`, zh: `FULL：一次付清 ${tot}` }),
  payMonths: (n, amt, r) => ({ en: `${n}: ${n} months, ${amt} per month (${r ? r + '% interest' : 'interest free'})`,
    ms: `${n}: ${n} bulan, ${amt} sebulan (${r ? r + '% faedah' : 'tanpa faedah'})`, zh: `${n}：分 ${n} 期，每月 ${amt}（${r ? r + '% 利息' : '免息'}）` }),
  payLink: (what, url) => ({
    en: `Great choice: ${what}. Pay securely by credit card here:
${url}

Your receipt will be sent here right after the payment.`,
    ms: `Pilihan yang baik: ${what}. Bayar dengan kad kredit di sini:
${url}

Resit anda akan dihantar di sini sejurus selepas pembayaran.`,
    zh: `好的：${what}。请通过以下链接用信用卡付款：
${url}

付款后收据会立即发送到这里。`,
  }),
  planFixed: (what, url) => ({
    en: `Your payment plan is already fixed: ${what}. It can't be changed after the first payment. Your schedule and next payment are here:
${url}

Reply "agent" if you need help from our team.`,
    ms: `Pelan bayaran anda sudah ditetapkan: ${what}. Ia tidak boleh diubah selepas bayaran pertama. Jadual dan bayaran seterusnya ada di sini:
${url}

Balas "ejen" jika perlukan bantuan pasukan kami.`,
    zh: `您的付款方案已确定：${what}。首期付款后不能更改。付款计划和下一期付款请看这里：
${url}

如需协助，请回复“人工”。`,
  }),
  planFullTxt: (tot) => ({ en: `pay in full, ${tot}`, ms: `bayar penuh, ${tot}`, zh: `一次付清 ${tot}` }),
  planMonthsTxt: (n, amt, r, tot) => ({ en: `${n} monthly installments of ${amt} (${r ? `${r}% interest, total ${tot}` : 'interest free'})`,
    ms: `${n} ansuran bulanan ${amt} (${r ? `${r}% faedah, jumlah ${tot}` : 'tanpa faedah'})`, zh: `分 ${n} 期，每月 ${amt}（${r ? `${r}% 利息，总额 ${tot}` : '免息'}）` }),
  paid: (rc, amt, n, of, next, first) => ({
    en: `Payment received, thank you! Receipt ${rc}: ${amt}${of > 1 ? ` (installment ${n} of ${of})` : ''}.` +
      (next ? ` Next installment: ${next.amt}, due ${next.due}. I'll remind you here.` : ' Your invoice is now fully paid.') +
      (first ? ' Our project team will contact you to arrange the site survey.' : ''),
    ms: `Bayaran diterima, terima kasih! Resit ${rc}: ${amt}${of > 1 ? ` (ansuran ${n} daripada ${of})` : ''}.` +
      (next ? ` Ansuran seterusnya: ${next.amt}, perlu dibayar pada ${next.due}. Saya akan ingatkan anda di sini.` : ' Invois anda kini telah dijelaskan sepenuhnya.') +
      (first ? ' Pasukan projek kami akan menghubungi anda untuk mengatur tinjauan tapak.' : ''),
    zh: `已收到付款，谢谢！收据 ${rc}：${amt}${of > 1 ? `（第 ${n}/${of} 期）` : ''}。` +
      (next ? `下一期：${next.amt}，到期日 ${next.due}，届时会在这里提醒您。` : '您的发票已全部付清。') +
      (first ? '我们的项目团队会联系您安排现场勘察。' : ''),
  }),
  payDue: (no, n, of, amt, due, url) => ({
    en: `Reminder: installment ${n} of ${of} for invoice #${no}, ${amt}, is due on ${due}. Pay by credit card here:
${url}`,
    ms: `Peringatan: ansuran ${n} daripada ${of} untuk invois #${no}, ${amt}, perlu dibayar pada ${due}. Bayar dengan kad kredit di sini:
${url}`,
    zh: `提醒：发票 #${no} 的第 ${n}/${of} 期 ${amt} 将于 ${due} 到期。请在此用信用卡付款：
${url}`,
  }),
  planFail: () => ({
    en: 'Sorry, I couldn\'t work out a system from those details. I\'ve noted your request — reply "agent" and our team will help you.',
    ms: 'Maaf, saya tidak dapat mengira sistem daripada maklumat itu. Balas "ejen" dan pasukan kami akan membantu.',
    zh: '抱歉，根据这些信息无法计算系统。请回复“人工”，我们的团队会协助您。',
  }),
};
const t = (k, ...a) => { const o = T[k](...a); return o[lang] || o.en; };
const NOTE = {
  assumePhase: (ph) => ({
    en: `• I assumed ${ph}-phase supply — tell me if that's wrong.`,
    ms: `• Saya andaikan bekalan ${ph === 'single' ? 'satu' : 'tiga'} fasa — beritahu jika salah.`,
    zh: `• 我先假设是${ph === 'single' ? '单相' : '三相'}电，如不对请告诉我。`,
  }),
  usageFromTnb: (kwh) => ({
    en: `• Usage from your electricity bill: ${kwh} kWh/month.`,
    ms: `• Penggunaan daripada bil elektrik anda: ${kwh} kWh/bulan.`,
    zh: `• 根据您的电费单：每月用电 ${kwh} kWh。`,
  }),
  usageFromBill: (kwh) => ({
    en: `• Usage estimated from your bill: about ${kwh} kWh/month.`,
    ms: `• Penggunaan dianggar daripada bil anda: kira-kira ${kwh} kWh/bulan.`,
    zh: `• 根据电费估算用电量：约 ${kwh} kWh/月。`,
  }),
  roofLimit: (n) => ({
    en: `• Limited to ${n} panels by the roof space.`,
    ms: `• Dihadkan kepada ${n} panel oleh ruang bumbung.`,
    zh: `• 受屋顶面积限制，最多 ${n} 片面板。`,
  }),
  phaseLimit: (n, ph) => ({
    en: `• Limited to ${n} panels by the Solar ATAP cap for ${ph}-phase supply.${ph === 'single' ? ' A three-phase supply allows a bigger system.' : ''}`,
    ms: `• Dihadkan kepada ${n} panel oleh had Solar ATAP untuk bekalan ${ph === 'single' ? 'satu' : 'tiga'} fasa.${ph === 'single' ? ' Bekalan tiga fasa membolehkan sistem lebih besar.' : ''}`,
    zh: `• 受 Solar ATAP ${ph === 'single' ? '单相' : '三相'}上限限制，最多 ${n} 片面板。${ph === 'single' ? '三相电可安装更大的系统。' : ''}`,
  }),
  inverterLimit: (n, kw, hyb) => ({
    en: `• Limited to ${n} panels: that is all our largest ${hyb ? 'battery-ready (hybrid) ' : ''}inverter (${kw} kW) can take.${hyb ? ' Without a battery, more panels fit.' : ''}`,
    ms: `• Dihadkan kepada ${n} panel: itu maksimum untuk inverter ${hyb ? 'hibrid ' : ''}terbesar kami (${kw} kW).${hyb ? ' Tanpa bateri, lebih banyak panel boleh dipasang.' : ''}`,
    zh: `• 最多 ${n} 片面板：这是我们最大的${hyb ? '混合型（可接电池）' : ''}逆变器（${kw} kW）的上限。${hyb ? '不加电池可以装更多面板。' : ''}`,
  }),
  inverterChanged: (n) => ({
    en: `• Inverter changed to ${n} to match the system.`,
    ms: `• Inverter ditukar kepada ${n} supaya sepadan dengan sistem.`,
    zh: `• 逆变器已调整为 ${n} 以匹配系统。`,
  }),
  needsHybrid: (n) => ({
    en: `• A battery needs a hybrid (battery-ready) inverter, so I used ${n}. Remove the battery if you prefer an on-grid inverter.`,
    ms: `• Bateri memerlukan inverter hibrid, jadi saya guna ${n}. Buang bateri jika anda mahu inverter on-grid.`,
    zh: `• 电池需要混合型（可接电池）逆变器，所以用了 ${n}。如果想用并网逆变器，请去掉电池。`,
  }),
  required: (n) => ({
    en: `• ${n} is needed for the installation, so I kept it.`,
    ms: `• ${n} diperlukan untuk pemasangan, jadi saya kekalkan.`,
    zh: `• ${n} 是安装必需的，已保留。`,
  }),
  satellite: (n) => ({
    en: `• Roof estimated from satellite imagery: room for about ${n} panels.`,
    ms: `• Bumbung dianggar daripada imej satelit: muat kira-kira ${n} panel.`,
    zh: `• 根据卫星影像估算，屋顶约可安装 ${n} 片面板。`,
  }),
  staffNote: (x) => ({ en: `• Note from our engineer: ${x}`, ms: `• Nota jurutera: ${x}`, zh: `• 工程师备注：${x}` }),
};
const note = (k, ...a) => { const o = NOTE[k](...a); return o[lang] || o.en; };

// ── Scenario 1 helpers ──
const byId = id => catalog.find(p => p.id === id);
const found = (Array.isArray(ai.product_ids) ? ai.product_ids : []).map(byId).filter(Boolean);
const uniq = [...new Map(found.map(p => [p.id, p])).values()].slice(0, 10);   // a whole category (the biggest has 7) fits
const qty = Number.isInteger(ai.qty) && ai.qty > 0 && ai.qty <= 100000 ? ai.qty : null;
if (qty) { s.qty = qty; s.qtyGiven = true; }
// Bulk discount tiers — must match the bot's OCR_TIERS (ocr-quote.mjs default "100:0.05,500:0.1").
const TIERS = [[100, 0.05], [500, 0.1]];
const tierDisc = q => TIERS.reduce((d, [min, disc]) => (q >= min ? disc : d), 0);

const normPhone = v => {
  let d = String(v || '').replace(/\D/g, '');
  if (d.startsWith('0')) d = '6' + d;          // 012-3456789 → 60123456789
  return /^\d{10,13}$/.test(d) ? d : '';
};
const bad = [];
function mergeDetails() {
  const d = ai.details || {};
  if (d.name && String(d.name).trim().length >= 2 && !/^(same|sama|一样|一樣|ok|okay|yes|ya|boleh|keep)$/i.test(String(d.name).trim())) s.details.name = String(d.name).trim().slice(0, 100);
  if (d.phone) { const p = normPhone(d.phone); if (p) s.details.phone = p; else bad.push(FIELD.phone[lang]); }
  if (d.email) {
    const e = String(d.email).trim().toLowerCase();
    if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) s.details.email = e.slice(0, 120); else bad.push(FIELD.email[lang]);
  }
  // The AI sometimes copies the person's name into company — ignore that.
  const coName = String(d.company || '').trim().toLowerCase();
  if (coName && coName === String(d.name || s.details.name || '').trim().toLowerCase()) d.company = null;
  // A "no company" answer only counts once we have asked (the company question, or the details form,
  // which has a company line); before that the AI's "-" just means "not mentioned".
  if (/^(-|skip|none|no)$/i.test(coName) && !s.companyAsked && !s.formSent) d.company = null;
  if (d.company && String(d.company).trim()) {
    const co = String(d.company).trim();
    s.details.company = /^(-|skip|none|no|tiada|personal|home|rumah)$/i.test(co) ? '-' : co.replace(/\s+/g, ' ').slice(0, 100);
  }
  if (d.address && String(d.address).trim().length >= 8) s.details.address = String(d.address).trim().replace(/\s+/g, ' ').slice(0, 200);
}
const missing = () => ['name', 'phone', 'email', 'address'].filter(k => !s.details[k]);

let build = null;
let roofCheck = null;
let closeCase = '';   // exact CRM Case name to close (customer cancelled while an engineer case was open)
let accept = null;    // customer accepted the quotation → SQ-06 makes the invoice
let doc = null;       // PDF to send with the reply (invoice or receipt from SQ-06 / SQ-07)
// Payment plans (same maths as pay-lib.js in SQ-06/SQ-07): interest added once to the total, equal months, the last one takes the rounding.
const PAY_URL = $('Config').first().json.public_url + 'webhook/solar-pay';   // public_url in SQ Settings
const RATES = { 3: 0, 6: 0, 9: 1, 12: 2 };   // % interest per plan, keep in step with pay-lib.js
const planTotal = (total, n) => Math.round(total * (100 + (RATES[n] || 0))) / 100;
const firstAmt = (total, n) => Math.floor(Math.round(planTotal(total, n) * 100) / n) / 100;
const payOptions = (inv, again) => t('payOptions', inv.no, money(inv.total), [t('payFull', money(inv.total)),
  ...[3, 6, 9, 12].map(n => t('payMonths', n, money(firstAmt(inv.total, n)), RATES[n]))].join('\n'), again);
// Plan from the AI, or straight from the text ("full", "6", "12 months").
const planOf = () => {
  if (ai.payment_plan === 'full' || /^\s*(full|penuh|bayar penuh|一次|全额)/i.test(m.text || '')) return 'full';
  const n = Number(ai.payment_plan) || Number(((m.text || '').match(/\b(3|6|9|12)\b/) || [])[1]);
  return [3, 6, 9, 12].includes(n) ? n : null;
};
const setProduct = p => { s.product = { id: p.id, name: p.name, price: p.price }; s.options = []; s.quoteKind = 'single'; s.cartPicked = false; };
const priceReply = p => {
  setProduct(p);
  s.shown = [p.id];
  s.state = 'offer_quote';
  const q = s.qty || 1;
  if (!s.qtyGiven || q < 2) return t('price', p.name, money(p.price));
  const disc = tierDisc(q);
  return t('priceQty', p.name, q, money(p.price), money(+(p.price * q * (1 - disc)).toFixed(2)), Math.round(disc * 100));
};
function finish() {
  s.state = 'quoted';
  const base = { phone: m.phone, jid: m.jid, bot_url: m.BOT_URL, lang, customer: { ...s.details } };
  if (s.quoteKind === 'cart' && s.cart.length) {
    build = { ...base, items: s.cart.map(l => ({ product_id: l.id, name: (byId(l.id) || {}).name || '', qty: l.qty })) };
    if (!s.cartPicked) return t('preparing', s.details.name, t('solarSystem'));
    const what = joinList(s.cart.map(l => `${l.qty} x ${(byId(l.id) || {}).name || '?'}`));
    s.cart = []; s.cartPicked = false;   // a picked list is done once quoted; an empty cart keeps later picks as new questions
    return t('preparing', s.details.name, what);
  }
  build = { ...base, product: { id: s.product.id, name: s.product.name }, qty: s.qty || 1 };
  return t('preparing', s.details.name, `${s.qty || 1} x ${s.product.name}`);
}
function detailsStep() {
  s.state = 'collect_details';
  mergeDetails();
  const miss = missing();
  if (bad.length) return t('badValue', joinList(bad)) + (miss.length ? '\n' + t('askMissing', form(miss)) : '');
  // One-word name ("Chua"): ask once for the full name; any reply without a new name keeps it.
  if (!miss.length && !s.fullNameAsked && s.details.name.split(/\s+/).length < 2) {
    s.fullNameAsked = true;
    return t('askFullName', s.details.name);
  }
  // Company (for the CRM Account): asked once. A reply the AI didn't read as a company is taken as-is,
  // unless it's a "skip"/home answer or a question.
  if (!miss.length && s.companyAsked && !s.details.company) {
    const raw = String(m.text || '').trim();
    if (!raw || /^(-|skip|no|none|nope|tiada|tak ada|takde|personal|home|rumah|个人|家用|没有|不用)(?![a-z])/i.test(raw) || /\b(home|house|rumah|personal)\b/i.test(raw)) s.details.company = '-';
    else if (!raw.includes('?') && raw.length <= 80) s.details.company = raw.replace(/\s+/g, ' ');
  }
  if (!miss.length && !s.details.company) {
    s.companyAsked = true;
    return t('askCompany');
  }
  if (!miss.length) return finish();
  if (miss.length === 4) {
    s.formSent = true;
    return t('askAll', form(['name', 'company', 'phone', 'email', 'address']));
  }
  return t('askMissing', form(miss));
}

// ── Scenario 2: solar planner ──
// Rules from solar-project-research.md §4. Tune here; an engineer should approve these numbers.
const CFG = {
  YIELD_KWH_PER_KWP_MONTH: 105,                      // 3.5 effective sun-hours × 30 days
  LAYOUT_FACTOR: 1.25,                               // +25% spacing / walkways / setbacks
  RM_PER_KWH: 0.4443,                                // domestic avoided cost, to turn an RM bill into kWh
  PHASE_CAP_KWAC: { single: 5, three: 15 },          // Solar ATAP inverter limits
  PHASE_MAX_KWP: { single: 7.44, three: 19.84 },     // panel capacity installers fit on those inverters
  MAX_DC_AC: 1.5,                                    // inverter kWac ≥ kWp ÷ 1.5
  BATTERY_SHARE_OF_DAILY: 0.35,                      // night use covered by a battery
  MIN_PANELS: 4,
};
const specOf = id => (byId(id) || {}).spec || {};
const byCat = (cat) => catalog.filter(c => c.spec && c.spec.category === cat);
// "Show me the catalogue": solar product groups with item count and starting price.
const CAT_GROUPS = [
  ['panel', /solar panel/i, { en: 'Solar panels', ms: 'Panel solar', zh: '太阳能板' }],
  ['inverter', /inverter/i, { en: 'Inverters (on-grid & hybrid)', ms: 'Inverter (on-grid & hibrid)', zh: '逆变器（并网与混合）' }],
  ['battery', /battery/i, { en: 'Batteries', ms: 'Bateri', zh: '电池' }],
  ['mounting', /mounting/i, { en: 'Roof mounting kits', ms: 'Kit pemasangan bumbung', zh: '屋顶支架' }],
  ['bos', /protection|cabling/i, { en: 'Protection & cabling kits', ms: 'Kit perlindungan & kabel', zh: '保护与线缆套件' }],
  ['service', /installation/i, { en: 'Installation & Solar ATAP application', ms: 'Pemasangan & permohonan Solar ATAP', zh: '安装与 Solar ATAP 申请' }],
];
const catalogGroups = () => {
  const lines = CAT_GROUPS.map(([cat, re, label]) => {
    const items = catalog.filter(c => (c.spec && c.spec.category === cat) || (!c.spec && /^SOLAR-/i.test(c.part) && re.test(c.name)));
    if (!items.length) return null;
    const low = money(Math.min(...items.map(c => c.price)));
    if (lang === 'zh') return `• ${label.zh}（${items.length} 款）– ${low} 起`;
    return `• ${label[lang] || label.en} (${items.length}) – ${lang === 'ms' ? 'dari' : 'from'} ${low}`;
  }).filter(Boolean);
  return lines.join('\n');
};
const cartKwp = cart => +(cart.filter(l => specOf(l.id).category === 'panel').reduce((a, l) => a + l.qty * (specOf(l.id).watt || 0), 0) / 1000).toFixed(2);
const cartPanels = cart => cart.filter(l => specOf(l.id).category === 'panel').reduce((a, l) => a + l.qty, 0);
const ORDER = ['panel', 'inverter', 'battery', 'mounting', 'bos', 'service'];
const REQUIRED = ['mounting', 'bos', 'service'];

function mergeProject() {
  const p = ai.project || {};
  for (const k of ['type', 'monthly_bill_rm', 'monthly_kwh', 'roof_area_m2', 'address', 'roof_type', 'phase', 'battery']) {
    if (p[k] !== null && p[k] !== undefined && p[k] !== '') s.project[k] = p[k];
  }
  // Address given as "details" while we were asking about the roof.
  if (!s.project.address && !s.project.roof_area_m2 && ai.details && ai.details.address) s.project.address = String(ai.details.address);
  if (p.roof_area_m2) { delete s.project.roof_max_panels; }
  if (p.monthly_kwh) delete s.project.kwh_from_bill;
  if (p.address) { delete s.project.roof_max_panels; }
}
function missingProject() {
  const p = s.project, miss = [];
  if (!(p.monthly_kwh > 0) && !(p.monthly_bill_rm > 0)) miss.push('usage');
  if (!(p.roof_area_m2 > 0) && !p.address && !(p.roof_max_panels > 0)) miss.push('roof');
  if (!p.roof_type) miss.push('roof_type');
  return miss;
}
function phaseOf() {
  const p = s.project;
  if (p.phase === 'single' || p.phase === 'three') return p.phase;
  return p.type === 'factory' ? 'three' : 'single';
}
function roofCapPanels(panelSpec) {
  const p = s.project;
  if (p.roof_max_panels > 0) return Math.floor(p.roof_max_panels);
  if (p.roof_area_m2 > 0) return Math.floor(p.roof_area_m2 / ((panelSpec.area_m2 || 2.7) * CFG.LAYOUT_FACTOR));
  return Infinity;
}

// Enforce the rules on any cart (calculator output or customer changes). Returns notes.
function rebalance(cart, notes) {
  const phase = phaseOf();
  s.project.phase_used = phase;
  const panelLine = cart.find(l => specOf(l.id).category === 'panel');
  if (!panelLine) return cart;
  const ps = specOf(panelLine.id);
  const pk = (ps.watt || 620) / 1000;
  // caps (apply to the main panel line)
  const phaseCap = Math.floor(CFG.PHASE_MAX_KWP[phase] / pk);
  const roofCap = roofCapPanels(ps);
  const others = cartPanels(cart) - panelLine.qty;
  if (panelLine.qty + others > roofCap) { panelLine.qty = Math.max(1, roofCap - others); notes.push(note('roofLimit', roofCap)); }
  // battery ⇒ hybrid inverter
  const hasBat = cart.some(l => specOf(l.id).category === 'battery' && l.qty > 0);
  // inverter cap: never more panels than the largest inverter we carry for this phase/type can take
  // (e.g. three-phase + battery: the 10 kW hybrid carries 24 × 620 W, not the 32 the phase cap allows)
  const usable = byCat('inverter').filter(c => c.spec.phase === phase && c.spec.kwac <= CFG.PHASE_CAP_KWAC[phase] && (!hasBat || c.spec.type === 'hybrid'));
  const maxKwac = usable.length ? Math.max(...usable.map(c => c.spec.kwac)) : 0;
  const invCap = usable.length ? Math.floor((maxKwac * CFG.MAX_DC_AC + 1e-9) / pk) : Infinity;
  if (panelLine.qty + others > Math.min(phaseCap, invCap)) {
    if (invCap < phaseCap) { panelLine.qty = Math.max(1, invCap - others); notes.push(note('inverterLimit', invCap, maxKwac, hasBat)); }
    else { panelLine.qty = Math.max(1, phaseCap - others); notes.push(note('phaseLimit', phaseCap, phase)); }
  }
  const kwp = cartKwp(cart);
  const need = kwp / CFG.MAX_DC_AC;
  const invLine = cart.find(l => specOf(l.id).category === 'inverter');
  const fits = sp => sp.phase === phase && sp.kwac + 1e-9 >= need && sp.kwac <= CFG.PHASE_CAP_KWAC[phase] && (!hasBat || sp.type === 'hybrid');
  if (!invLine || !fits(specOf(invLine.id))) {
    const cur = invLine ? specOf(invLine.id) : {};
    const cands = byCat('inverter').filter(c => fits(c.spec))
      .sort((a, b) => ((a.spec.tier === cur.tier ? 0 : 1) - (b.spec.tier === cur.tier ? 0 : 1)) ||
        ((a.spec.type === (hasBat ? 'hybrid' : 'ongrid') ? 0 : 1) - (b.spec.type === (hasBat ? 'hybrid' : 'ongrid') ? 0 : 1)) ||
        (a.spec.kwac - b.spec.kwac) || (a.price - b.price));
    if (cands[0]) {
      if (invLine) {
        if (invLine.id !== cands[0].id) notes.push(hasBat && cur.type !== 'hybrid' ? note('needsHybrid', cands[0].name) : note('inverterChanged', cands[0].name));
        invLine.id = cands[0].id; invLine.qty = 1;
      }
      else cart.push({ id: cands[0].id, qty: 1 });
    }
  } else invLine.qty = 1;
  // mounting kits follow the panel count and roof type
  const n = cartPanels(cart);
  const mount = byCat('mounting').find(c => c.spec.roof === (s.project.roof_type || 'metal_deck')) || byCat('mounting')[0];
  cart = cart.filter(l => specOf(l.id).category !== 'mounting');
  if (mount) cart.push({ id: mount.id, qty: n });
  // protection & cabling kit per phase, installation per kWp
  const bos = byCat('bos').find(c => c.spec.phase === phase);
  cart = cart.filter(l => specOf(l.id).category !== 'bos');
  if (bos) cart.push({ id: bos.id, qty: 1 });
  const svc = byCat('service').find(c => c.spec.unit === 'kwp');
  cart = cart.filter(l => specOf(l.id).category !== 'service');
  if (svc) cart.push({ id: svc.id, qty: cartKwp(cart) });
  cart = cart.filter(l => l.qty > 0);
  cart.sort((a, b) => ORDER.indexOf(specOf(a.id).category) - ORDER.indexOf(specOf(b.id).category));
  return cart;
}
// Fresh system from the project answers.
function plan(notes) {
  const p = s.project;
  const panel = byCat('panel').sort((a, b) => (b.spec.watt || 0) - (a.spec.watt || 0))[0];
  if (!panel) return null;
  const pk = panel.spec.watt / 1000;
  let kwh = Number(p.monthly_kwh) || 0;
  if (kwh && p.kwh_from_bill) notes.push(note('usageFromTnb', kwh));
  if (!kwh && p.monthly_bill_rm) { kwh = Math.round(p.monthly_bill_rm / CFG.RM_PER_KWH); notes.push(note('usageFromBill', kwh)); }
  if (p.phase !== 'single' && p.phase !== 'three') notes.push(note('assumePhase', phaseOf()));
  const wanted = Math.max(CFG.MIN_PANELS, Math.ceil(kwh / CFG.YIELD_KWH_PER_KWP_MONTH / pk));
  const cart = [{ id: panel.id, qty: wanted }];
  const bat = p.battery === true ? byCat('battery')[0] : null;
  if (bat) cart.push({ id: bat.id, qty: 1 });   // sized below, once the panel count is final
  if (roofCapPanels(panel.spec) < 1) return null;
  const out = rebalance(cart, notes);
  if (bat) {
    // The battery stores what the panels make, not what the bill says: size it to the night share of the
    // system's own daily output (capped panels can't fill more), and never above the customer's usage.
    const daily = Math.min(kwh, cartKwp(out) * CFG.YIELD_KWH_PER_KWP_MONTH) / 30;
    const line = out.find(l => l.id === bat.id);
    if (line) line.qty = Math.max(1, Math.ceil(daily * CFG.BATTERY_SHARE_OF_DAILY / (bat.spec.kwh || 5)));
  }
  return out;
}
function proposal(headKey, notes) {
  const lines = s.cart.map(l => {
    const p = byId(l.id) || { name: '?', price: 0 };
    return `• ${l.qty} × ${p.name} — ${money(p.price * l.qty)}`;
  });
  const total = s.cart.reduce((a, l) => a + (byId(l.id) || { price: 0 }).price * l.qty, 0);
  const kwp = cartKwp(s.cart);
  return [t(headKey), ...lines, '', t('sysSize', kwp, Math.round(kwp * CFG.YIELD_KWH_PER_KWP_MONTH)), t('estTotal', money(total)),
    ...(notes.length ? ['', ...notes] : []), '', t('prelim'), t('okQuote')].join('\n');
}
function applyChanges(changes, notes) {
  let applied = 0;
  for (const c of (Array.isArray(changes) ? changes : [])) {
    const p = byId(c.product_id);
    const q = Number.isFinite(Number(c.qty)) && Number(c.qty) >= 0 ? Math.min(1000, Math.floor(Number(c.qty))) : null;
    const line = s.cart.find(l => l.id === c.product_id);
    if (c.op === 'replace') {
      const to = byId(c.replace_id);
      const target = line || s.cart.find(l => to && to.spec && specOf(l.id).category === to.spec.category);
      if (to && target) { target.id = to.id; applied++; }
    } else if (!p) {
      continue;
    } else if (c.op === 'remove' || (c.op === 'set_qty' && q === 0)) {
      const cat = (p.spec || {}).category;
      if (REQUIRED.includes(cat) || cat === 'panel' || cat === 'inverter') { notes.push(note('required', p.name)); continue; }
      s.cart = s.cart.filter(l => l.id !== c.product_id);
      if (cat === 'battery') s.project.battery = false;
      applied++;
    } else if (c.op === 'set_qty' && q) {
      if (line) line.qty = q; else s.cart.push({ id: p.id, qty: q });
      applied++;
    } else if (c.op === 'add') {
      if (line) line.qty += q || 1; else s.cart.push({ id: p.id, qty: q || 1 });
      if ((p.spec || {}).category === 'battery') s.project.battery = true;
      applied++;
    }
  }
  return applied;
}
const NOTED = {
  type: { home: { en: 'home', ms: 'rumah', zh: '住家' }, shop: { en: 'shop', ms: 'kedai', zh: '店屋' },
          factory: { en: 'factory', ms: 'kilang', zh: '工厂' }, other: { en: 'other project', ms: 'projek lain', zh: '其他项目' } },
  phase: { single: { en: 'single phase', ms: 'satu fasa', zh: '单相' }, three: { en: 'three phase', ms: 'tiga fasa', zh: '三相' },
           unsure: { en: 'phase not sure', ms: 'fasa tidak pasti', zh: '不确定单相或三相' } },
  battery: { true: { en: 'with battery', ms: 'dengan bateri', zh: '需要电池' }, false: { en: 'no battery', ms: 'tanpa bateri', zh: '不需要电池' } },
};
function projectStep() {
  const wasIntake = s.state === 'project_intake';   // the 6 questions were already sent
  mergeProject();
  applyBill();
  const miss = missingProject();
  if (miss.length) {
    s.state = 'project_intake';
    const p = ai.project || {};
    const noted = ['type', 'phase', 'battery'].map(k => (p[k] !== null && p[k] !== undefined) ? NOTED[k][String(p[k])] : null)
      .filter(Boolean).map(x => x[lang] || x.en);
    // Don't resend the whole intro when the customer answered something; confirm it and ask for the rest.
    if (miss.length === 3 && wasIntake && noted.length) return t('projectNoted', joinList(noted), joinList(miss.map(k => FIELD[k][lang])));
    if (miss.length === 3) return t('askProject');
    return t('askProjectMissing', joinList(miss.map(k => FIELD[k][lang])));
  }
  if (!(s.project.roof_area_m2 > 0) && !(s.project.roof_max_panels > 0) && s.project.address) {
    s.state = 'roof_check';
    roofCheck = {
      phone: m.phone, jid: m.jid, bot_url: m.BOT_URL, lang,
      address: String(s.project.address).slice(0, 300),
      customer_name: s.details.name || m.push_name || '',
      project: s.project,
    };
    return t('roofChecking');
  }
  const notes = [];
  const cart = plan(notes);
  if (!cart) { s.state = 'idle'; return t('planFail'); }
  s.cart = cart;
  s.state = 'proposal';
  return proposal('propAuto', notes);
}

// ── Electricity bill ──
// The bot reads the photo / PDF (OCR); the AI picks out the fields; only the kWh is used for sizing.
let billLog = null;   // bill details + file for SQ-05 (saved as a Note on the CRM Lead)
const billKwhMonth = b => {
  const k = Number(b.kwh) || 0, d = Number(b.days) || 0;
  return k > 0 ? Math.round(d >= 45 && d <= 70 ? k * 30 / d : k) : 0;   // two-month bills (SESB, SEB) → per month
};
function applyBill() {
  const b = s.bill;
  if (!b) return;
  if (b.kwh_month > 0 && !(s.project.monthly_kwh > 0)) { s.project.monthly_kwh = b.kwh_month; s.project.kwh_from_bill = true; }
  const tf = String(b.tariff || '');
  if (!s.project.type) s.project.type = /domes|kediaman|residen/i.test(tf) ? 'home' : /komers|commerc|perdagangan|^\s*(B|C1|C2)\b/i.test(tf) ? 'shop'
    : /industri|^\s*(D|E1|E2|E3)\b/i.test(tf) ? 'factory' : s.project.type;
  if (!s.project.address && !(s.project.roof_area_m2 > 0) && b.premises_address) s.project.address = b.premises_address;
}
function billSummary(b) {
  const L = k => BILL_LBL[k][lang] || BILL_LBL[k].en;
  const per = b.period_from && b.period_to ? `${b.period_from} to ${b.period_to}` : '';
  return [
    b.account_no && `• ${L('account')}: ${b.account_no}`,
    b.name && `• ${L('name')}: ${b.name}`,
    b.tariff && `• ${L('tariff')}: ${b.tariff}`,
    b.kwh && `• ${L('usage')}: ${b.kwh} kWh${b.kwh_month && b.kwh_month !== b.kwh ? ` (about ${b.kwh_month} kWh/month)` : ''}`,
    per ? `• ${L('period')}: ${per}` : (b.bill_date && `• ${L('date')}: ${b.bill_date}`),
    b.premises_address && `• ${L('premises')}: ${b.premises_address}`,
  ].filter(Boolean).join('\n');
}
// A quotation can only start once we have the customer's bill.
function startQuote() {
  if (s.bill) return detailsStep();
  s.billFor = 'quote';
  s.state = 'need_bill';
  return t('askBill');
}
// After the bill (or its kWh) arrives: carry on where the customer was.
function afterBill() {
  const forQuote = s.billFor === 'quote';
  s.billFor = null;
  if (forQuote && s.quoteKind === 'cart' && !s.cartPicked && s.cart.length) {
    // A solar proposal was waiting: size it again from the real kWh; ask again only if the list changed.
    applyBill();
    const before = JSON.stringify(s.cart), notes = [], cart = plan(notes);
    if (cart && JSON.stringify(cart) !== before) { s.cart = cart; s.state = 'proposal'; return proposal('propUpdated', notes); }
    return detailsStep();
  }
  if (forQuote) return detailsStep();
  if (s.state === 'proposal') {
    applyBill();
    const notes = [], cart = plan(notes);
    if (cart) { s.cart = cart; return proposal('propUpdated', notes); }
    return t('planFail');
  }
  if (['collect_details', 'offer_quote', 'pick_product'].includes(s.state)) return '';
  // Bill sent on its own: it's a solar enquiry, so start (or continue) the system sizing.
  if (s.state !== 'project_intake') { s.cart = []; s.cartPicked = false; }
  return projectStep();
}
function billStep() {
  const b = ai.bill || {};
  if (!String(m.media.ocr_text || '').trim()) return t('billUnreadable');
  if (b.is_bill !== true) return t('notBill');
  const clean = v => (v === null || v === undefined || String(v).trim() === '' ? null : String(v).replace(/\s+/g, ' ').trim().slice(0, 200));
  const bill = {
    provider: ['TNB', 'SESB', 'SEB'].includes(b.provider) ? b.provider : 'electricity',
    account_no: clean(b.account_no), name: clean(b.name), premises_address: clean(b.premises_address),
    bill_date: clean(b.bill_date), period_from: clean(b.period_from), period_to: clean(b.period_to),
    days: Number(b.days) > 0 ? Number(b.days) : null, tariff: clean(b.tariff),
    kwh: Number(b.kwh) > 0 && Number(b.kwh) < 10000000 ? Math.round(Number(b.kwh)) : null,
    at: new Date().toISOString().slice(0, 10),
  };
  // Page 2 of the same bill (sent the same day, same or unknown account): keep what page 1 already gave.
  const old = s.bill;
  if (old && old.at === bill.at && (!bill.account_no || !old.account_no || bill.account_no === old.account_no)) {
    for (const k of Object.keys(bill)) if (bill[k] === null && old[k] !== null && old[k] !== undefined) bill[k] = old[k];
  }
  bill.kwh_month = billKwhMonth(bill);
  s.bill = bill;
  billLog = { ...bill, file: { base64: m.media.base64, mime: m.media.mime, file_name: m.media.file_name } };
  if (bill.kwh_month > 0) { s.project.monthly_kwh = bill.kwh_month; s.project.kwh_from_bill = true; }
  const head = t('billRead', bill.provider, billSummary(bill));
  if (!bill.kwh) {
    s.billPrevState = s.state;
    s.state = 'need_kwh';
    return head + '\n\n' + t('billNoKwh');
  }
  const next = afterBill();
  return next ? head + '\n\n' + next : head;
}

// ── state machine ──
let reply = '';
let error = '';
const intent = aiOk && !m.event ? ai.intent : '';
// "accept" while a list/quote request is still open means "yes, quote me", not "accept the quotation".
const OPEN_STEPS = ['proposal', 'offer_quote', 'pick_product', 'collect_details', 'project_intake', 'roof_check'];
const acceptQuote = (intent === 'accept_quote' && !OPEN_STEPS.includes(s.state)) ||
  (s.state === 'quoted' && (intent === 'confirm_yes' || /^\s*accept/i.test(m.text || '')));
const yes = intent === 'confirm_yes' || ai.wants_quote === true || (intent === 'accept_quote' && !acceptQuote);
// Several products picked in one message, each with its own quantity (default: the stated qty, else 1).
const okQty = v => (Number.isInteger(Number(v)) && Number(v) > 0 && Number(v) <= 100000 ? Number(v) : null);
const picks = [...new Map((Array.isArray(ai.items) ? ai.items : [])
  .filter(x => x && byId(x.product_id))
  .map(x => [x.product_id, { id: x.product_id, qty: okQty(x.qty) || qty || 1 }])).values()].slice(0, 20);
const cartSummary = () => {
  let tot = 0;
  const lines = s.cart.map((l, i) => {
    const p = byId(l.id) || { name: '?', price: 0 }, disc = tierDisc(l.qty), sum = +(p.price * l.qty * (1 - disc)).toFixed(2);
    tot += sum;
    return `${i + 1}) ${l.qty} x ${p.name} = ${money(sum)}${disc ? ` (${Math.round(disc * 100)}% bulk discount)` : ''}`;
  });
  return t('cartPicked', lines.join('\n'), money(tot));
};
// Changes to a picked list: any line can change, be removed or be swapped.
function editPicked(changes) {
  let n = 0;
  for (const c of (Array.isArray(changes) ? changes : [])) {
    const line = s.cart.find(l => l.id === c.product_id), q = Number(c.qty);
    if (c.op === 'replace' && line && byId(c.replace_id)) { line.id = c.replace_id; n++; }
    else if ((c.op === 'remove' || (c.op === 'set_qty' && q === 0)) && line && s.cart.length > 1) { s.cart = s.cart.filter(l => l !== line); n++; }
    else if (c.op === 'set_qty' && okQty(q)) { if (line) line.qty = q; else if (byId(c.product_id)) s.cart.push({ id: c.product_id, qty: q }); n++; }
    else if (c.op === 'add' && byId(c.product_id)) { if (line) line.qty += okQty(q) || 1; else s.cart.push({ id: c.product_id, qty: okQty(q) || 1 }); n++; }
  }
  return n;
}
// Products shown in the last price reply, so "any other?" can be answered honestly instead of repeating them.
const alt = ai.wants_alternatives === true && intent === 'price_inquiry';
const shownBefore = new Set(s.shown || []);
const nothingNew = alt && shownBefore.size > 0 && uniq.every(p => shownBefore.has(p.id));
const projectFields = ai.project && Object.values(ai.project).some(v => v !== null && v !== undefined && v !== '');

if (m.event === 'roof_result') {
  if (s.state === 'roof_check' && m.payload.ok && Number(m.payload.max_panels) > 0) {
    s.project.roof_max_panels = Math.floor(Number(m.payload.max_panels));
    if (Number(m.payload.area_m2) > 0) s.project.roof_area_sat_m2 = Number(m.payload.area_m2);
    const notes = [note('satellite', s.project.roof_max_panels)];
    const cart = plan(notes);
    if (cart) { s.cart = cart; s.state = 'proposal'; reply = proposal('propAuto', notes); }
    else { s.state = 'idle'; reply = t('planFail'); }
  }
} else if (m.event === 'staff_pending') {
  s.state = 'idle';
  s.waitingCase = true;
  s.case_no = String(m.payload.case_no || '');
  reply = t('staffPending', s.case_no);
} else if (m.event === 'staff_proposal') {
  if (m.error) error = m.error;
  else {
    const lines = Array.isArray(m.payload.lines) ? m.payload.lines : [];
    const cart = [], unknown = [];
    for (const l of lines) {
      const p = catalog.find(c => c.part.toUpperCase() === String(l.part || '').trim().toUpperCase());
      const q = Number(l.qty);
      if (!p || !(q > 0)) unknown.push(`${l.part || '?'} x ${l.qty}`); else cart.push({ id: p.id, qty: +q.toFixed(2) });
    }
    if (unknown.length) error = `Unknown part number or bad qty: ${unknown.join(', ')}`;
    else if (!cart.length) error = 'No product lines.';
    else {
      // Staff composed the list: keep it as is (no automatic rebalance).
      s.cart = cart;
      const inv = cart.map(l => specOf(l.id)).find(sp => sp.category === 'inverter');
      if (inv && inv.phase) { s.project.phase = inv.phase; s.project.phase_used = inv.phase; }
      s.state = 'proposal';
      s.waitingCase = false;
      const notes = m.payload.note ? [note('staffNote', String(m.payload.note).slice(0, 300))] : [];
      reply = proposal('propStaff', notes);
    }
  }
} else if (m.event === 'invoice_ready') {
  const p = m.payload;
  s.invoice = { id: String(p.invoice_id || ''), no: String(p.invoice_no || ''), total: Number(p.total) || 0 };
  s.state = 'pay_choice';
  reply = payOptions(s.invoice, !!p.again);
  if (p.pdf_base64) doc = { base64: String(p.pdf_base64), file_name: String(p.file_name || 'Invoice.pdf') };
} else if (m.event === 'accept_none') {
  s.state = 'idle';
  reply = t('acceptNone');
} else if (m.event === 'payment_received') {
  const p = m.payload;
  reply = t('paid', p.rc, money(p.amt), p.n, p.of, p.next ? { amt: money(p.next.amt), due: p.next.due } : null, Number(p.n) === 1);
  if (p.pdf_base64) doc = { base64: String(p.pdf_base64), file_name: String(p.file_name || 'Receipt.pdf') };
  if (!p.next) { s.state = 'idle'; s.invoice = null; }
  else {
    // First payment made: the plan can't change any more (SQ-07 fixes it on the first payment).
    s.invoice = { ...(s.invoice || {}), id: String(p.invoice_id || (s.invoice || {}).id || ''), no: String(p.invoice_no || ''),
      total: Number(p.total) || (s.invoice || {}).total || 0, plan: p.plan || (s.invoice || {}).plan, locked: true };
    s.state = 'paying';
  }
} else if (m.event === 'payment_due') {
  const p = m.payload;
  reply = t('payDue', p.invoice_no, p.n, p.of, money(p.amt), p.due, p.link);
} else if (!aiOk) {
  reply = t('aiDown');
} else if (intent === 'cancel') {
  const openCase = s.waitingCase && s.case_no ? s.case_no : '';
  // Same name SQ-04 gives the case: "[SOLAR-SIZING] SZ-XXXXXX +<phone>"
  if (openCase) closeCase = `[SOLAR-SIZING] ${openCase} +${m.phone}`.slice(0, 100);
  Object.assign(s, { state: 'idle', options: [], product: null, qty: 1, qtyGiven: false, cart: [], case_no: null, waitingCase: false, project: {}, billFor: null });
  reply = openCase ? t('cancelCase', openCase) : t('cancel');
} else if (intent === 'agent') {
  s.state = 'idle';
  reply = t('agent');
} else if (m.media) {
  reply = billStep();
} else if (s.state === 'need_kwh' && Number((ai.project || {}).monthly_kwh) > 0) {
  // The kWh the OCR missed, typed by the customer.
  const k = Math.round(Number(ai.project.monthly_kwh));
  s.bill = { ...(s.bill || {}), kwh: k, days: null, kwh_month: k };
  s.project.monthly_kwh = k; s.project.kwh_from_bill = true;
  billLog = { ...s.bill, file: null };
  s.state = s.billPrevState || 'idle';
  reply = afterBill() || t('okQuote');
} else if (s.state === 'need_kwh' && !['price_inquiry', 'browse_catalog', 'solar_project', 'choose_option'].includes(intent)) {
  reply = t('billNoKwh');
} else if (s.state === 'need_bill' && !['price_inquiry', 'browse_catalog', 'solar_project', 'choose_option', 'modify_list'].includes(intent)) {
  reply = t('askBillAgain');
} else if (acceptQuote) {
  s.state = 'accepting';
  accept = { phone: m.phone, jid: m.jid };
  reply = t('accepting');
} else if (s.state === 'paying' && s.invoice && s.invoice.locked && (planOf() || intent === 'choose_payment')) {
  const p = s.invoice.plan, tot = s.invoice.total;
  reply = t('planFixed', p === 'full' ? t('planFullTxt', money(tot)) : t('planMonthsTxt', p, money(firstAmt(tot, p)), RATES[p], money(planTotal(tot, p))),
    `${PAY_URL}?inv=${s.invoice.id}`);
} else if (['pay_choice', 'paying'].includes(s.state) && s.invoice && planOf()) {
  // Plan chosen (it can still be changed on the payment page until the first payment).
  const plan = planOf();
  s.state = 'paying';
  s.invoice.plan = plan;
  reply = t('payLink', plan === 'full' ? t('planFullTxt', money(s.invoice.total)) : t('planMonthsTxt', plan, money(firstAmt(s.invoice.total, plan)), RATES[plan], money(planTotal(s.invoice.total, plan))),
    `${PAY_URL}?inv=${s.invoice.id}&plan=${plan}`);
} else if (s.state === 'pay_choice' && s.invoice && ['choose_payment', 'confirm_yes', 'choose_option', 'confirm_no', 'other'].includes(intent)) {
  reply = ((intent === 'other' && ai.reply) ? ai.reply + '\n\n' : '') + payOptions(s.invoice, true);
} else if (s.state === 'roof_check') {
  reply = t('stillWorking', s.case_no || '-');
} else if (intent === 'browse_catalog') {
  s.state = 'idle';
  reply = t('catalog', catalogGroups());
} else if (intent === 'solar_project' && s.waitingCase && s.state !== 'proposal') {
  // The project is already with the engineer — don't start a second one.
  reply = t('stillWorkingFree', s.case_no || '-');
} else if (intent === 'solar_project' && s.state !== 'proposal') {
  s.project = {}; s.cart = []; s.case_no = null; s.cartPicked = false;
  reply = projectStep();
} else if (s.state === 'project_intake' && (intent === 'project_info' || projectFields || intent === 'give_details')) {
  reply = projectStep();
} else if (s.state === 'proposal' && intent === 'modify_list') {
  const notes = [];
  if (applyChanges(ai.changes, notes)) {
    s.cart = rebalance(s.cart, notes);
    reply = proposal('propUpdated', notes);
  } else reply = notes.length ? notes.join('\n') + '\n' + t('okQuote') : t('noChange');
} else if (s.state === 'proposal' && (intent === 'project_info' || (projectFields && intent === 'solar_project'))) {
  mergeProject();
  const notes = [];
  const cart = plan(notes);
  if (cart) { s.cart = cart; reply = proposal('propUpdated', notes); } else reply = t('planFail');
} else if (s.state === 'proposal' && yes) {
  s.quoteKind = 'cart'; s.cartPicked = false;
  reply = startQuote();
} else if (s.state === 'proposal' && intent === 'confirm_no') {
  reply = t('propNo');
} else if (picks.length >= 2 && !['collect_details', 'project_intake'].includes(s.state)
    && ['choose_option', 'price_inquiry', 'confirm_yes'].includes(intent)) {
  // Several products picked at once ("5 of 1, 2 and 4"): one quotation with a line for each.
  s.cart = picks; s.quoteKind = 'cart'; s.cartPicked = true; s.options = []; s.product = null;
  s.shown = picks.map(l => l.id); s.state = 'offer_quote';
  reply = cartSummary();
} else if (s.state === 'offer_quote' && s.cartPicked && intent === 'modify_list') {
  reply = editPicked(ai.changes) ? cartSummary() : t('noChange');
} else if (s.state === 'pick_product' && uniq.length === 1 && s.options.some(o => o.id === uniq[0].id)) {
  // Customer picked one of the listed options.
  if (yes) { setProduct(uniq[0]); reply = startQuote(); }
  else reply = priceReply(uniq[0]);
} else if (nothingNew) {
  // "Do you have other ...?" but the catalogue has nothing beyond what was already shown.
  const list = [...shownBefore].map(byId).filter(Boolean);
  if (list.length === 1) { setProduct(list[0]); s.shown = [list[0].id]; s.state = 'offer_quote'; }
  else { s.options = list.map(p => ({ id: p.id, name: p.name, price: p.price })); s.state = 'pick_product'; }
  reply = t('onlyThese', list.length === 1 ? `${list[0].name} – ${money(list[0].price)}`
    : list.map((o, i) => `${i + 1}) ${o.name} – ${money(o.price)}`).join(String.fromCharCode(10)), list.length === 1);
} else if (uniq.length && (intent === 'price_inquiry' || intent === 'choose_option' || ai.wants_quote === true)) {
  if (uniq.length === 1) {
    if (ai.wants_quote === true) { setProduct(uniq[0]); reply = startQuote(); }
    else reply = priceReply(uniq[0]);
  } else {
    s.options = uniq.map(p => ({ id: p.id, name: p.name, price: p.price }));
    s.shown = uniq.map(p => p.id);
    s.state = 'pick_product';
    reply = t('options', s.options.map((o, i) => `${i + 1}) ${o.name} – ${money(o.price)}`).join('\n'));
  }
} else if (intent === 'price_inquiry') {
  s.state = 'idle';
  reply = t('notFound');
} else if (s.state === 'pick_product' && yes) {
  reply = t('pickOne');
} else if (s.state === 'offer_quote' && yes) {
  reply = startQuote();
} else if (s.state === 'offer_quote' && intent === 'confirm_no') {
  s.state = 'idle';
  reply = t('noProblem');
} else if (s.state === 'collect_details') {
  const before = JSON.stringify(s.details);
  const r = detailsStep();
  reply = (JSON.stringify(s.details) === before && !bad.length && intent === 'other' && ai.reply)
    ? `${ai.reply}\n${r}` : r;
} else if (s.state === 'proposal') {
  reply = ((intent === 'other' && ai.reply) ? ai.reply + '\n' : '') + t('okQuote');
} else {
  const friendly = (typeof ai.reply === 'string' && ai.reply.trim()) ? ai.reply.trim().slice(0, 500) : '';
  if (s.waitingCase) reply = (friendly ? friendly + '\n' : '') + t('stillWorkingFree', s.case_no || '-');
  else reply = friendly || t('help');
}

// ── save state ──
if (reply) {
  if (m.text) s.history.push({ r: 'customer', t: m.text.slice(0, 300) });
  s.history = [...s.history, { r: 'bot', t: reply.slice(0, 400) }].slice(-10);
}
s.updated = Date.now();
const sd = $getWorkflowStaticData('global');
sd.sessions = sd.sessions || {};
if (!error) sd.sessions[m.phone] = s;

return [{ json: {
  bot_url: m.BOT_URL,
  to: error ? '' : m.phone,
  jid: m.jid,
  text: error ? '' : reply,
  build,
  roof_check: roofCheck,
  close_case: closeCase,
  accept,
  doc,
  // SQ-05 writes this into the customer's CRM Lead (chat log + details).
  lead_log: (!error && reply) ? { phone: m.phone, push_name: m.push_name || '', lang, in_text: m.text || '',
    out_text: doc ? `[${doc.file_name}] ${reply}` : reply, details: s.details, event: m.event || '', bill: billLog } : null,
  error,
  debug: { event: m.event || '', intent: ai.intent || (m.event ? 'event' : 'ai_failed'), quick: !!prep.quick, state: s.state, products: uniq.map(p => p.name), cart: s.cart.length, lang },
} }];
