/* Bumbung Cerah Solar: site script
   ------------------------------------------------------------------
   The sizing on this page is a copy of the WhatsApp bot's rules
   (n8n SQ-01 "Decide Reply", n8n-sales-quote/n8n/sq01-decide.js, CFG + plan()
   + rebalance()). Keep the two in step: if CFG or the CRM catalogue
   changes, change CFG and CATALOG below too.
   ------------------------------------------------------------------ */
const SITE = {
  WHATSAPP: "601158585878",           // solar-quote bot number (+60 11-5858 5878)
  WHATSAPP_LABEL: "+60 11-5858 5878"
};

// sq01-decide.js CFG, unchanged
const CFG = {
  YIELD_KWH_PER_KWP_MONTH: 105,
  LAYOUT_FACTOR: 1.25,
  RM_PER_KWH: 0.4443,
  PHASE_CAP_KWAC: { single: 5, three: 15 },
  PHASE_MAX_KWP: { single: 7.44, three: 19.84 },
  MAX_DC_AC: 1.5,
  BATTERY_SHARE_OF_DAILY: 0.35,
  MIN_PANELS: 4
};

// SuiteCRM demo catalogue (SOLAR-* products with their SPEC line). Prices are placeholders in the CRM too.
const CATALOG = [
  { id: "SOLAR-PNL-620", name: "Solar Panel 620W N-type", price: 700, spec: { category: "panel", watt: 620, area_m2: 2.69 } },
  { id: "SOLAR-INV-5K-1P", name: "On-grid Inverter 5kW 1-phase", price: 4200, spec: { category: "inverter", phase: "single", kwac: 5, type: "ongrid", tier: "standard" } },
  { id: "SOLAR-INV-5K-1P-H", name: "On-grid Inverter 5kW 1-phase (Huawei)", price: 5100, spec: { category: "inverter", phase: "single", kwac: 5, type: "ongrid", tier: "premium" } },
  { id: "SOLAR-INV-10K-3P", name: "On-grid Inverter 10kW 3-phase", price: 7400, spec: { category: "inverter", phase: "three", kwac: 10, type: "ongrid", tier: "standard" } },
  { id: "SOLAR-INV-15K-3P", name: "On-grid Inverter 15kW 3-phase", price: 9800, spec: { category: "inverter", phase: "three", kwac: 15, type: "ongrid", tier: "standard" } },
  { id: "SOLAR-HYB-5K-1P", name: "Hybrid Inverter 5kW 1-phase", price: 6900, spec: { category: "inverter", phase: "single", kwac: 5, type: "hybrid", tier: "standard" } },
  { id: "SOLAR-HYB-10K-3P", name: "Hybrid Inverter 10kW 3-phase", price: 11800, spec: { category: "inverter", phase: "three", kwac: 10, type: "hybrid", tier: "standard" } },
  { id: "SOLAR-BAT-5KWH", name: "Lithium Battery 5kWh", price: 8500, spec: { category: "battery", kwh: 5 } },
  { id: "SOLAR-MNT-METAL", name: "Mounting Kit – Metal Deck (per panel)", price: 150, spec: { category: "mounting", roof: "metal_deck" } },
  { id: "SOLAR-MNT-TILE", name: "Mounting Kit – Tile Roof (per panel)", price: 210, spec: { category: "mounting", roof: "tile" } },
  { id: "SOLAR-MNT-FLAT", name: "Mounting Kit – Flat Concrete (per panel)", price: 260, spec: { category: "mounting", roof: "flat" } },
  { id: "SOLAR-BOS-1P", name: "Protection & Cabling Kit 1-phase", price: 1800, spec: { category: "bos", phase: "single" } },
  { id: "SOLAR-BOS-3P", name: "Protection & Cabling Kit 3-phase", price: 2900, spec: { category: "bos", phase: "three" } },
  { id: "SOLAR-SVC-KWP", name: "Installation & Solar ATAP Application (per kWp)", price: 900, spec: { category: "service", unit: "kwp" } }
];

const byId = id => CATALOG.find(p => p.id === id);
const specOf = id => (byId(id) || {}).spec || {};
const byCat = cat => CATALOG.filter(c => c.spec.category === cat);
const ORDER = ["panel", "inverter", "battery", "mounting", "bos", "service"];
const money = n => "RM" + Number(n || 0).toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const cartKwp = cart => +(cart.filter(l => specOf(l.id).category === "panel").reduce((a, l) => a + l.qty * (specOf(l.id).watt || 0), 0) / 1000).toFixed(2);
const cartPanels = cart => cart.filter(l => specOf(l.id).category === "panel").reduce((a, l) => a + l.qty, 0);

// The bot's own wording (sq01-decide.js T and NOTE), minus the emoji.
const WORDS = {
  head: { en: "Suggested solar system for you:", ms: "Cadangan sistem solar untuk anda:", zh: "为您推荐的太阳能系统：" },
  size: { en: (k, h) => `System size: ${k} kWp (about ${h} kWh/month)`, ms: (k, h) => `Saiz sistem: ${k} kWp (anggaran ${h} kWh/bulan)`, zh: (k, h) => `系统容量：${k} kWp（约 ${h} kWh/月）` },
  total: { en: "Estimated total", ms: "Anggaran jumlah", zh: "预计总额" },
  prelim: { en: "Preliminary — the final design is confirmed after a site survey.", ms: "Awal — reka bentuk muktamad disahkan selepas tinjauan tapak.", zh: "初步方案——最终设计以现场勘察为准。" },
  ask: { en: "Are you OK with this list? Would you like a quotation?", ms: "Adakah anda setuju dengan senarai ini? Mahu sebut harga?", zh: "这个清单可以吗？需要报价吗？" },
  usageFromBill: { en: k => `Usage estimated from your bill: about ${k} kWh/month.`, ms: k => `Penggunaan dianggar daripada bil anda: kira-kira ${k} kWh/bulan.`, zh: k => `根据电费估算用电量：约 ${k} kWh/月。` },
  assumePhase: { en: p => `I assumed ${p}-phase supply — tell me if that's wrong.`, ms: p => `Saya andaikan bekalan ${p === "single" ? "satu" : "tiga"} fasa — beritahu jika salah.`, zh: p => `我先假设是${p === "single" ? "单相" : "三相"}电，如不对请告诉我。` },
  roofLimit: { en: n => `Limited to ${n} panels by the roof space.`, ms: n => `Dihadkan kepada ${n} panel oleh ruang bumbung.`, zh: n => `受屋顶面积限制，最多 ${n} 片面板。` },
  phaseLimit: {
    en: (n, p) => `Limited to ${n} panels by the Solar ATAP cap for ${p}-phase supply.${p === "single" ? " A three-phase supply allows a bigger system." : ""}`,
    ms: (n, p) => `Dihadkan kepada ${n} panel oleh had Solar ATAP untuk bekalan ${p === "single" ? "satu" : "tiga"} fasa.${p === "single" ? " Bekalan tiga fasa membolehkan sistem lebih besar." : ""}`,
    zh: (n, p) => `受 Solar ATAP ${p === "single" ? "单相" : "三相"}上限限制，最多 ${n} 片面板。${p === "single" ? "三相电可安装更大的系统。" : ""}`
  },
  address: {
    en: "The bot will check the roof at your address first. If it can't measure it, our engineer sends this list to the chat within 1–2 working days.",
    ms: "Bot akan semak bumbung di alamat anda dahulu. Jika tidak dapat diukur, jurutera kami menghantar senarai ini dalam 1–2 hari bekerja.",
    zh: "机器人会先根据地址查屋顶。如果无法测量，工程师会在 1–2 个工作日内把清单发到聊天里。"
  },
  inverterLimit: {
    en: (n, kw, hyb) => `Limited to ${n} panels: that is all our largest ${hyb ? "battery-ready (hybrid) " : ""}inverter (${kw} kW) can take.${hyb ? " Without a battery, more panels fit." : ""}`,
    ms: (n, kw, hyb) => `Dihadkan kepada ${n} panel: itu maksimum untuk inverter ${hyb ? "hibrid " : ""}terbesar kami (${kw} kW).${hyb ? " Tanpa bateri, lebih banyak panel boleh dipasang." : ""}`,
    zh: (n, kw, hyb) => `最多 ${n} 片面板：这是我们最大的${hyb ? "混合型（可接电池）" : ""}逆变器（${kw} kW）的上限。${hyb ? "不加电池可以装更多面板。" : ""}`
  },
  noInverter: { en: "No inverter in the list fits this size; our engineer will choose one.", ms: "Tiada inverter dalam senarai yang sesuai; jurutera kami akan memilih.", zh: "清单中没有合适的逆变器，工程师会为您选择。" }
};
const w = (k, lang, ...a) => { const v = WORDS[k][lang] || WORDS[k].en; return typeof v === "function" ? v(...a) : v; };

/* p = { type: home|shop|factory, bill, kwh, area, address, roof: metal_deck|tile|flat, phase: single|three|unsure, battery: bool }
   Returns { cart, notes, kwp, total, panels, phase } exactly as the bot would size it. */
function sizeSystem(p, lang = "en") {
  const notes = [];
  const phase = p.phase === "single" || p.phase === "three" ? p.phase : (p.type === "factory" ? "three" : "single");
  const panel = byCat("panel").sort((a, b) => b.spec.watt - a.spec.watt)[0];
  const pk = panel.spec.watt / 1000;
  let kwh = Number(p.kwh) || 0;
  if (!kwh && p.bill) { kwh = Math.round(p.bill / CFG.RM_PER_KWH); notes.push(w("usageFromBill", lang, kwh)); }
  if (p.phase !== "single" && p.phase !== "three") notes.push(w("assumePhase", lang, phase));
  let cart = [{ id: panel.id, qty: Math.max(CFG.MIN_PANELS, Math.ceil(kwh / CFG.YIELD_KWH_PER_KWP_MONTH / pk)) }];
  const bat = p.battery ? byCat("battery")[0] : null;
  if (bat) cart.push({ id: bat.id, qty: 1 });   // sized once the panel count is final
  // rebalance(): roof cap, phase cap, inverter, mounting, protection, installation
  const line = cart[0];
  const roofCap = p.area > 0 ? Math.floor(p.area / (panel.spec.area_m2 * CFG.LAYOUT_FACTOR)) : Infinity;
  const phaseCap = Math.floor(CFG.PHASE_MAX_KWP[phase] / pk);
  if (roofCap < 1) return { cart: [], notes, kwp: 0, total: 0, panels: 0, phase, tooSmall: true };
  if (line.qty > roofCap) { line.qty = Math.max(1, roofCap); notes.push(w("roofLimit", lang, roofCap)); }
  const hasBat = cart.some(l => specOf(l.id).category === "battery");
  // inverter cap: never more panels than our largest inverter for this phase/type can take
  const usable = byCat("inverter").filter(c => c.spec.phase === phase && c.spec.kwac <= CFG.PHASE_CAP_KWAC[phase] && (!hasBat || c.spec.type === "hybrid"));
  const maxKwac = usable.length ? Math.max(...usable.map(c => c.spec.kwac)) : 0;
  const invCap = usable.length ? Math.floor((maxKwac * CFG.MAX_DC_AC + 1e-9) / pk) : Infinity;
  if (line.qty > Math.min(phaseCap, invCap)) {
    if (invCap < phaseCap) { line.qty = Math.max(1, invCap); notes.push(w("inverterLimit", lang, invCap, maxKwac, hasBat)); }
    else { line.qty = Math.max(1, phaseCap); notes.push(w("phaseLimit", lang, phaseCap, phase)); }
  }
  const kwp = cartKwp(cart);
  const need = kwp / CFG.MAX_DC_AC;
  const fits = s => s.phase === phase && s.kwac + 1e-9 >= need && s.kwac <= CFG.PHASE_CAP_KWAC[phase] && (!hasBat || s.type === "hybrid");
  const inv = byCat("inverter").filter(c => fits(c.spec)).sort((a, b) =>
    ((a.spec.type === (hasBat ? "hybrid" : "ongrid") ? 0 : 1) - (b.spec.type === (hasBat ? "hybrid" : "ongrid") ? 0 : 1)) ||
    (a.spec.kwac - b.spec.kwac) || (a.price - b.price))[0];
  if (inv) cart.push({ id: inv.id, qty: 1 }); else notes.push(w("noInverter", lang));
  const n = cartPanels(cart);
  const mount = byCat("mounting").find(c => c.spec.roof === (p.roof || "metal_deck"));
  cart.push({ id: mount.id, qty: n });
  cart.push({ id: byCat("bos").find(c => c.spec.phase === phase).id, qty: 1 });
  cart.push({ id: "SOLAR-SVC-KWP", qty: cartKwp(cart) });
  cart.sort((a, b) => ORDER.indexOf(specOf(a.id).category) - ORDER.indexOf(specOf(b.id).category));
  if (bat) cart.find(l => l.id === bat.id).qty = Math.max(1, Math.ceil(Math.min(kwh, kwp * CFG.YIELD_KWH_PER_KWP_MONTH) / 30 * CFG.BATTERY_SHARE_OF_DAILY / bat.spec.kwh));
  const total = cart.reduce((a, l) => a + byId(l.id).price * l.qty, 0);
  if (!(p.area > 0) && p.address) notes.push(w("address", lang));
  return { cart, notes, kwp, total, panels: n, phase, kwhMonth: Math.round(kwp * CFG.YIELD_KWH_PER_KWP_MONTH) };
}

/* The first WhatsApp message, written the way a customer would, in the chosen language.
   The bot's AI reads all six answers from it and replies with the sized list. */
function firstMessage(p, lang) {
  const T = {
    en: {
      type: { home: "my house", shop: "my shop", factory: "my factory" },
      roof: { metal_deck: "metal sheet", tile: "tiles", flat: "flat concrete" },
      phase: { single: "Single-phase supply.", three: "Three-phase supply.", unsure: "Not sure if it's single- or three-phase." },
      msg: x => `Hi, I want solar for ${x.type}. My TNB bill is about RM${x.bill} a month. ${x.area ? `Roof area is about ${x.area} m².` : `Not sure of the roof size, the address is ${x.address}.`} Roof type: ${x.roof}. ${x.phase} ${x.battery ? "I want battery backup." : "No battery."}`
    },
    ms: {
      type: { home: "rumah saya", shop: "kedai saya", factory: "kilang saya" },
      roof: { metal_deck: "zink/metal", tile: "genting", flat: "konkrit rata" },
      phase: { single: "Bekalan satu fasa.", three: "Bekalan tiga fasa.", unsure: "Tidak pasti satu atau tiga fasa." },
      msg: x => `Hai, saya mahu solar untuk ${x.type}. Bil TNB saya kira-kira RM${x.bill} sebulan. ${x.area ? `Keluasan bumbung kira-kira ${x.area} m².` : `Tidak pasti saiz bumbung, alamatnya ${x.address}.`} Jenis bumbung: ${x.roof}. ${x.phase} ${x.battery ? "Saya mahu bateri simpanan." : "Tidak mahu bateri."}`
    },
    zh: {
      type: { home: "住家", shop: "店屋", factory: "工厂" },
      roof: { metal_deck: "铁皮", tile: "瓦片", flat: "平顶水泥" },
      phase: { single: "单相电。", three: "三相电。", unsure: "不确定是单相还是三相。" },
      msg: x => `你好，我想为我的${x.type}安装太阳能。每月电费约 RM${x.bill}。${x.area ? `屋顶面积约 ${x.area} 平方米。` : `不确定屋顶大小，地址是 ${x.address}。`}屋顶类型：${x.roof}。${x.phase}${x.battery ? "需要电池储能。" : "不需要电池。"}`
    }
  }[lang] || null;
  return T.msg({
    type: T.type[p.type], bill: Math.round(p.bill), area: p.area > 0 ? Math.round(p.area) : 0,
    address: (p.address || "").trim(), roof: T.roof[p.roof], phase: T.phase[p.phase], battery: p.battery
  });
}
const waLink = text => `https://wa.me/${SITE.WHATSAPP}${text ? "?text=" + encodeURIComponent(text) : ""}`;

/* ---------------- page wiring ---------------- */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

document.documentElement.classList.add("js");

// Every plain "chat" link opens the bot.
$$("[data-wa]").forEach(a => { a.href = waLink(a.dataset.wa || ""); a.target = "_blank"; a.rel = "noopener"; });

// The live slip: the six questions in, the bot's list out.
function bindSizer(form) {
  if (!form) return;
  const slip = $("#slip"), send = $("#sendWa"), bill = form.elements.bill, range = form.elements.billRange;
  const read = () => {
    const v = n => (form.querySelector(`input[name=${n}]:checked`) || {}).value;
    return {
      type: v("type"), bill: Math.max(0, Number(bill.value) || 0), roofBy: v("roofBy"),
      area: v("roofBy") === "area" ? Number(form.elements.area.value) || 0 : 0,
      address: v("roofBy") === "address" ? form.elements.address.value : "",
      roof: v("roof"), phase: v("phase"), battery: v("battery") === "yes", lang: v("lang")
    };
  };
  function run() {
    const p = read();
    form.dataset.roofBy = p.roofBy;
    const r = sizeSystem(p, p.lang);
    const rows = r.cart.map(l => {
      const it = byId(l.id);
      return `<li><span>${l.qty} × ${esc(it.name)}</span><span>${money(it.price * l.qty)}</span></li>`;
    }).join("");
    slip.lang = p.lang === "zh" ? "zh" : p.lang === "ms" ? "ms" : "en";
    slip.innerHTML = r.tooSmall
      ? `<p class="slip-head">${esc(w("roofLimit", p.lang, 0))}</p>`
      : `<p class="slip-head">${esc(w("head", p.lang))}</p>
         <ul class="slip-rows">${rows}</ul>
         <p class="slip-size">${esc(w("size", p.lang, r.kwp, r.kwhMonth))}</p>
         ${r.notes.length ? `<ul class="slip-notes">${r.notes.map(n => `<li>${esc(n)}</li>`).join("")}</ul>` : ""}
         <p class="slip-prelim">${esc(w("prelim", p.lang))} ${esc(w("ask", p.lang))}</p>
         <p class="slip-total"><span>${esc(w("total", p.lang))}</span><span>${money(r.total)}</span></p>`;
    const needAddr = p.roofBy === "address" && !p.address.trim();
    send.href = waLink(firstMessage({ ...p, address: p.address || "…" }, p.lang));
    send.setAttribute("aria-disabled", needAddr ? "true" : "false");
    $("#sendNote").textContent = needAddr ? "Type the address first, or switch to roof area." : "Opens WhatsApp with your answers already typed. Press send and the bot replies with this list.";
  }
  bill.addEventListener("input", () => { range.value = Math.min(Number(range.max), Number(bill.value) || 0); run(); });
  range.addEventListener("input", () => { bill.value = range.value; run(); });
  form.addEventListener("input", e => { if (e.target !== bill && e.target !== range) run(); });
  form.addEventListener("change", run);
  form.addEventListener("submit", e => e.preventDefault());
  send.addEventListener("click", e => { if (send.getAttribute("aria-disabled") === "true") { e.preventDefault(); form.elements.address.focus(); } });
  run();
}
bindSizer($("#sizer"));

// The rail docks as the header once the photographs have passed.
(function () {
  const rail = $(".rail"), after = $("#after-hero");
  if (!rail || !after) return;
  const io = new IntersectionObserver(([e]) => rail.classList.toggle("docked", e.boundingClientRect.top < 70), { threshold: [0, 1], rootMargin: "-64px 0px 0px 0px" });
  io.observe(after);
  addEventListener("scroll", () => rail.classList.toggle("docked", after.getBoundingClientRect().top < 70), { passive: true });
})();

// Signature move: the hero's roofscapes crossfade like light shifting.
(function () {
  const pics = $$(".hero-a .fade");
  if (pics.length < 2 || reduced()) return;
  let i = 0, t;
  const tick = () => { pics[i].classList.remove("on"); i = (i + 1) % pics.length; pics[i].classList.add("on"); };
  const start = () => { clearInterval(t); t = setInterval(tick, 6200); };
  document.addEventListener("visibilitychange", () => document.hidden ? clearInterval(t) : start());
  start();
})();

// Entrances: parts of each section rise in turn, once.
(function () {
  const groups = $$("[data-rise]");
  if (!("IntersectionObserver" in window) || reduced()) { groups.forEach(g => g.classList.add("in")); return; }
  groups.forEach(g => [...g.children].forEach((c, k) => c.style.setProperty("--d", (k * 75) + "ms")));
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { rootMargin: "0px 0px -12% 0px" });
  groups.forEach(g => io.observe(g));
})();

// Footer year
$$("[data-year]").forEach(e => e.textContent = new Date().getFullYear());
