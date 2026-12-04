<?php
/* Bumbung Cerah Solar: the sizer, server side.
   ------------------------------------------------------------------
   A PHP copy of sizeSystem() in assets/site.js, which copies the WhatsApp bot's
   rules (n8n/sq01-decide.js, CFG + plan() + rebalance()). The page renders the
   slip with this first, so the sizer works with scripts off; site.js then takes
   over and redraws it live. Keep all three in step.
   ------------------------------------------------------------------ */
declare(strict_types=1);

const SITE_WHATSAPP = '601158585878';          // solar-quote bot number
const SITE_WHATSAPP_LABEL = '+60 11-5858 5878';

const SIZER_CFG = [
    'YIELD_KWH_PER_KWP_MONTH' => 105, 'LAYOUT_FACTOR' => 1.25, 'RM_PER_KWH' => 0.4443,
    'PHASE_CAP_KWAC' => ['single' => 5, 'three' => 15], 'PHASE_MAX_KWP' => ['single' => 7.44, 'three' => 19.84],
    'MAX_DC_AC' => 1.5, 'BATTERY_SHARE_OF_DAILY' => 0.35, 'MIN_PANELS' => 4,
];

// SuiteCRM demo catalogue (SOLAR-* products with their SPEC line). Prices are placeholders in the CRM too.
const CATALOG = [
    ['id' => 'SOLAR-PNL-620', 'name' => 'Solar Panel 620W N-type', 'price' => 700, 'spec' => ['category' => 'panel', 'watt' => 620, 'area_m2' => 2.69]],
    ['id' => 'SOLAR-INV-5K-1P', 'name' => 'On-grid Inverter 5kW 1-phase', 'price' => 4200, 'spec' => ['category' => 'inverter', 'phase' => 'single', 'kwac' => 5, 'type' => 'ongrid']],
    ['id' => 'SOLAR-INV-5K-1P-H', 'name' => 'On-grid Inverter 5kW 1-phase (Huawei)', 'price' => 5100, 'spec' => ['category' => 'inverter', 'phase' => 'single', 'kwac' => 5, 'type' => 'ongrid']],
    ['id' => 'SOLAR-INV-10K-3P', 'name' => 'On-grid Inverter 10kW 3-phase', 'price' => 7400, 'spec' => ['category' => 'inverter', 'phase' => 'three', 'kwac' => 10, 'type' => 'ongrid']],
    ['id' => 'SOLAR-INV-15K-3P', 'name' => 'On-grid Inverter 15kW 3-phase', 'price' => 9800, 'spec' => ['category' => 'inverter', 'phase' => 'three', 'kwac' => 15, 'type' => 'ongrid']],
    ['id' => 'SOLAR-HYB-5K-1P', 'name' => 'Hybrid Inverter 5kW 1-phase', 'price' => 6900, 'spec' => ['category' => 'inverter', 'phase' => 'single', 'kwac' => 5, 'type' => 'hybrid']],
    ['id' => 'SOLAR-HYB-10K-3P', 'name' => 'Hybrid Inverter 10kW 3-phase', 'price' => 11800, 'spec' => ['category' => 'inverter', 'phase' => 'three', 'kwac' => 10, 'type' => 'hybrid']],
    ['id' => 'SOLAR-BAT-5KWH', 'name' => 'Lithium Battery 5kWh', 'price' => 8500, 'spec' => ['category' => 'battery', 'kwh' => 5]],
    ['id' => 'SOLAR-MNT-METAL', 'name' => 'Mounting Kit – Metal Deck (per panel)', 'price' => 150, 'spec' => ['category' => 'mounting', 'roof' => 'metal_deck']],
    ['id' => 'SOLAR-MNT-TILE', 'name' => 'Mounting Kit – Tile Roof (per panel)', 'price' => 210, 'spec' => ['category' => 'mounting', 'roof' => 'tile']],
    ['id' => 'SOLAR-MNT-FLAT', 'name' => 'Mounting Kit – Flat Concrete (per panel)', 'price' => 260, 'spec' => ['category' => 'mounting', 'roof' => 'flat']],
    ['id' => 'SOLAR-BOS-1P', 'name' => 'Protection & Cabling Kit 1-phase', 'price' => 1800, 'spec' => ['category' => 'bos', 'phase' => 'single']],
    ['id' => 'SOLAR-BOS-3P', 'name' => 'Protection & Cabling Kit 3-phase', 'price' => 2900, 'spec' => ['category' => 'bos', 'phase' => 'three']],
    ['id' => 'SOLAR-SVC-KWP', 'name' => 'Installation & Solar ATAP Application (per kWp)', 'price' => 900, 'spec' => ['category' => 'service', 'unit' => 'kwp']],
];
const ORDER = ['panel', 'inverter', 'battery', 'mounting', 'bos', 'service'];

function h($s): string { return htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8'); }
function by_id(string $id): ?array { foreach (CATALOG as $p) if ($p['id'] === $id) return $p; return null; }
function spec_of(string $id): array { return by_id($id)['spec'] ?? []; }
function by_cat(string $c): array { return array_values(array_filter(CATALOG, fn($p) => $p['spec']['category'] === $c)); }
function money($n): string { return 'RM' . number_format((float)$n, 2); }
function num($n): string {   // as JavaScript prints a number: 12, 7.44
    $n = (float)$n;
    return $n == floor($n) ? (string)(int)$n : rtrim(rtrim(sprintf('%.6F', $n), '0'), '.');
}
function cart_kwp(array $cart): float {
    $w = 0.0;
    foreach ($cart as $l) if ((spec_of($l['id'])['category'] ?? '') === 'panel') $w += $l['qty'] * (spec_of($l['id'])['watt'] ?? 0);
    return round($w / 1000, 2);
}
function cart_panels(array $cart): float {
    $n = 0.0;
    foreach ($cart as $l) if ((spec_of($l['id'])['category'] ?? '') === 'panel') $n += $l['qty'];
    return $n;
}

// The bot's own wording (sq01-decide.js T and NOTE), minus the emoji.
function words(string $k, string $lang, ...$a): string {
    $ph = fn($p, $one, $three) => $p === 'single' ? $one : $three;
    $W = [
        'head' => ['en' => 'Suggested solar system for you:', 'ms' => 'Cadangan sistem solar untuk anda:', 'zh' => '为您推荐的太阳能系统：'],
        'size' => ['en' => fn($k, $h) => "System size: $k kWp (about $h kWh/month)", 'ms' => fn($k, $h) => "Saiz sistem: $k kWp (anggaran $h kWh/bulan)", 'zh' => fn($k, $h) => "系统容量：$k kWp（约 $h kWh/月）"],
        'total' => ['en' => 'Estimated total', 'ms' => 'Anggaran jumlah', 'zh' => '预计总额'],
        'prelim' => ['en' => 'Preliminary — the final design is confirmed after a site survey.', 'ms' => 'Awal — reka bentuk muktamad disahkan selepas tinjauan tapak.', 'zh' => '初步方案——最终设计以现场勘察为准。'],
        'ask' => ['en' => 'Are you OK with this list? Would you like a quotation?', 'ms' => 'Adakah anda setuju dengan senarai ini? Mahu sebut harga?', 'zh' => '这个清单可以吗？需要报价吗？'],
        'usageFromBill' => ['en' => fn($k) => "Usage estimated from your bill: about $k kWh/month.", 'ms' => fn($k) => "Penggunaan dianggar daripada bil anda: kira-kira $k kWh/bulan.", 'zh' => fn($k) => "根据电费估算用电量：约 $k kWh/月。"],
        'assumePhase' => ['en' => fn($p) => "I assumed $p-phase supply — tell me if that's wrong.", 'ms' => fn($p) => 'Saya andaikan bekalan ' . $ph($p, 'satu', 'tiga') . ' fasa — beritahu jika salah.', 'zh' => fn($p) => '我先假设是' . $ph($p, '单相', '三相') . '电，如不对请告诉我。'],
        'roofLimit' => ['en' => fn($n) => "Limited to $n panels by the roof space.", 'ms' => fn($n) => "Dihadkan kepada $n panel oleh ruang bumbung.", 'zh' => fn($n) => "受屋顶面积限制，最多 $n 片面板。"],
        'phaseLimit' => [
            'en' => fn($n, $p) => "Limited to $n panels by the Solar ATAP cap for $p-phase supply." . ($p === 'single' ? ' A three-phase supply allows a bigger system.' : ''),
            'ms' => fn($n, $p) => "Dihadkan kepada $n panel oleh had Solar ATAP untuk bekalan " . $ph($p, 'satu', 'tiga') . ' fasa.' . ($p === 'single' ? ' Bekalan tiga fasa membolehkan sistem lebih besar.' : ''),
            'zh' => fn($n, $p) => '受 Solar ATAP ' . $ph($p, '单相', '三相') . "上限限制，最多 $n 片面板。" . ($p === 'single' ? '三相电可安装更大的系统。' : ''),
        ],
        'address' => [
            'en' => "The bot will check the roof at your address first. If it can't measure it, our engineer sends this list to the chat within 1–2 working days.",
            'ms' => 'Bot akan semak bumbung di alamat anda dahulu. Jika tidak dapat diukur, jurutera kami menghantar senarai ini dalam 1–2 hari bekerja.',
            'zh' => '机器人会先根据地址查屋顶。如果无法测量，工程师会在 1–2 个工作日内把清单发到聊天里。',
        ],
        'inverterLimit' => [
            'en' => fn($n, $kw, $hyb) => "Limited to $n panels: that is all our largest " . ($hyb ? 'battery-ready (hybrid) ' : '') . "inverter ($kw kW) can take." . ($hyb ? ' Without a battery, more panels fit.' : ''),
            'ms' => fn($n, $kw, $hyb) => "Dihadkan kepada $n panel: itu maksimum untuk inverter " . ($hyb ? 'hibrid ' : '') . "terbesar kami ($kw kW)." . ($hyb ? ' Tanpa bateri, lebih banyak panel boleh dipasang.' : ''),
            'zh' => fn($n, $kw, $hyb) => "最多 $n 片面板：这是我们最大的" . ($hyb ? '混合型（可接电池）' : '') . "逆变器（{$kw} kW）的上限。" . ($hyb ? '不加电池可以装更多面板。' : ''),
        ],
        'noInverter' => ['en' => 'No inverter in the list fits this size; our engineer will choose one.', 'ms' => 'Tiada inverter dalam senarai yang sesuai; jurutera kami akan memilih.', 'zh' => '清单中没有合适的逆变器，工程师会为您选择。'],
    ];
    $v = $W[$k][$lang] ?? $W[$k]['en'];
    return is_callable($v) ? $v(...$a) : $v;
}

/* $p = [type: home|shop|factory, bill, area, address, roof: metal_deck|tile|flat, phase: single|three|unsure, battery: bool]
   Returns [cart, notes, kwp, total, panels, phase, kwhMonth] exactly as the bot would size it. */
function size_system(array $p, string $lang = 'en'): array {
    $C = SIZER_CFG;
    $notes = [];
    $phase = in_array($p['phase'], ['single', 'three'], true) ? $p['phase'] : ($p['type'] === 'factory' ? 'three' : 'single');
    $panels = by_cat('panel');
    usort($panels, fn($a, $b) => $b['spec']['watt'] <=> $a['spec']['watt']);
    $panel = $panels[0];
    $pk = $panel['spec']['watt'] / 1000;
    $kwh = 0;
    if ($p['bill']) { $kwh = (int)round($p['bill'] / $C['RM_PER_KWH']); $notes[] = words('usageFromBill', $lang, $kwh); }
    if (!in_array($p['phase'], ['single', 'three'], true)) $notes[] = words('assumePhase', $lang, $phase);
    $cart = [['id' => $panel['id'], 'qty' => max($C['MIN_PANELS'], (int)ceil($kwh / $C['YIELD_KWH_PER_KWP_MONTH'] / $pk))]];
    $bat = $p['battery'] ? by_cat('battery')[0] : null;
    if ($bat) $cart[] = ['id' => $bat['id'], 'qty' => 1];   // sized once the panel count is final
    // rebalance(): roof cap, phase cap, inverter, mounting, protection, installation
    $roofCap = $p['area'] > 0 ? (int)floor($p['area'] / ($panel['spec']['area_m2'] * $C['LAYOUT_FACTOR'])) : PHP_INT_MAX;
    $phaseCap = (int)floor($C['PHASE_MAX_KWP'][$phase] / $pk);
    if ($roofCap < 1) return ['cart' => [], 'notes' => $notes, 'kwp' => 0, 'total' => 0, 'panels' => 0, 'phase' => $phase, 'tooSmall' => true, 'kwhMonth' => 0];
    if ($cart[0]['qty'] > $roofCap) { $cart[0]['qty'] = max(1, $roofCap); $notes[] = words('roofLimit', $lang, $roofCap); }
    $hasBat = (bool)$bat;
    // inverter cap: never more panels than our largest inverter for this phase/type can take
    $usable = array_values(array_filter(by_cat('inverter'), fn($c) => $c['spec']['phase'] === $phase && $c['spec']['kwac'] <= $C['PHASE_CAP_KWAC'][$phase] && (!$hasBat || $c['spec']['type'] === 'hybrid')));
    $maxKwac = $usable ? max(array_map(fn($c) => $c['spec']['kwac'], $usable)) : 0;
    $invCap = $usable ? (int)floor(($maxKwac * $C['MAX_DC_AC'] + 1e-9) / $pk) : PHP_INT_MAX;
    if ($cart[0]['qty'] > min($phaseCap, $invCap)) {
        if ($invCap < $phaseCap) { $cart[0]['qty'] = max(1, $invCap); $notes[] = words('inverterLimit', $lang, $invCap, $maxKwac, $hasBat); }
        else { $cart[0]['qty'] = max(1, $phaseCap); $notes[] = words('phaseLimit', $lang, $phaseCap, $phase); }
    }
    $kwp = cart_kwp($cart);
    $need = $kwp / $C['MAX_DC_AC'];
    $want = $hasBat ? 'hybrid' : 'ongrid';
    $fits = array_values(array_filter(by_cat('inverter'), fn($c) => $c['spec']['phase'] === $phase && $c['spec']['kwac'] + 1e-9 >= $need
        && $c['spec']['kwac'] <= $C['PHASE_CAP_KWAC'][$phase] && (!$hasBat || $c['spec']['type'] === 'hybrid')));
    usort($fits, fn($a, $b) => ((int)($a['spec']['type'] !== $want) <=> (int)($b['spec']['type'] !== $want)) ?: ($a['spec']['kwac'] <=> $b['spec']['kwac']) ?: ($a['price'] <=> $b['price']));
    if ($fits) $cart[] = ['id' => $fits[0]['id'], 'qty' => 1]; else $notes[] = words('noInverter', $lang);
    $n = cart_panels($cart);
    foreach (by_cat('mounting') as $m) if ($m['spec']['roof'] === ($p['roof'] ?: 'metal_deck')) { $cart[] = ['id' => $m['id'], 'qty' => $n]; break; }
    foreach (by_cat('bos') as $b) if ($b['spec']['phase'] === $phase) { $cart[] = ['id' => $b['id'], 'qty' => 1]; break; }
    $cart[] = ['id' => 'SOLAR-SVC-KWP', 'qty' => cart_kwp($cart)];
    usort($cart, fn($a, $b) => array_search(spec_of($a['id'])['category'], ORDER, true) <=> array_search(spec_of($b['id'])['category'], ORDER, true));
    if ($bat) foreach ($cart as &$l) if ($l['id'] === $bat['id']) {
        $l['qty'] = max(1, (int)ceil(min($kwh, $kwp * $C['YIELD_KWH_PER_KWP_MONTH']) / 30 * $C['BATTERY_SHARE_OF_DAILY'] / $bat['spec']['kwh']));
    }
    unset($l);
    $total = 0.0;
    foreach ($cart as $l) $total += by_id($l['id'])['price'] * $l['qty'];
    if (!($p['area'] > 0) && trim($p['address']) !== '') $notes[] = words('address', $lang);
    return ['cart' => $cart, 'notes' => $notes, 'kwp' => $kwp, 'total' => $total, 'panels' => $n, 'phase' => $phase, 'kwhMonth' => (int)round($kwp * $C['YIELD_KWH_PER_KWP_MONTH'])];
}

/* The first WhatsApp message, written the way a customer would, in the chosen language.
   The bot's AI reads all six answers from it and replies with the sized list. */
function first_message(array $p, string $lang): string {
    $T = [
        'en' => ['type' => ['home' => 'my house', 'shop' => 'my shop', 'factory' => 'my factory'],
            'roof' => ['metal_deck' => 'metal sheet', 'tile' => 'tiles', 'flat' => 'flat concrete'],
            'phase' => ['single' => 'Single-phase supply.', 'three' => 'Three-phase supply.', 'unsure' => "Not sure if it's single- or three-phase."],
            'msg' => fn($x) => "Hi, I want solar for {$x['type']}. My TNB bill is about RM{$x['bill']} a month. " . ($x['area'] ? "Roof area is about {$x['area']} m²." : "Not sure of the roof size, the address is {$x['address']}.") . " Roof type: {$x['roof']}. {$x['phase']} " . ($x['battery'] ? 'I want battery backup.' : 'No battery.')],
        'ms' => ['type' => ['home' => 'rumah saya', 'shop' => 'kedai saya', 'factory' => 'kilang saya'],
            'roof' => ['metal_deck' => 'zink/metal', 'tile' => 'genting', 'flat' => 'konkrit rata'],
            'phase' => ['single' => 'Bekalan satu fasa.', 'three' => 'Bekalan tiga fasa.', 'unsure' => 'Tidak pasti satu atau tiga fasa.'],
            'msg' => fn($x) => "Hai, saya mahu solar untuk {$x['type']}. Bil TNB saya kira-kira RM{$x['bill']} sebulan. " . ($x['area'] ? "Keluasan bumbung kira-kira {$x['area']} m²." : "Tidak pasti saiz bumbung, alamatnya {$x['address']}.") . " Jenis bumbung: {$x['roof']}. {$x['phase']} " . ($x['battery'] ? 'Saya mahu bateri simpanan.' : 'Tidak mahu bateri.')],
        'zh' => ['type' => ['home' => '住家', 'shop' => '店屋', 'factory' => '工厂'],
            'roof' => ['metal_deck' => '铁皮', 'tile' => '瓦片', 'flat' => '平顶水泥'],
            'phase' => ['single' => '单相电。', 'three' => '三相电。', 'unsure' => '不确定是单相还是三相。'],
            'msg' => fn($x) => "你好，我想为我的{$x['type']}安装太阳能。每月电费约 RM{$x['bill']}。" . ($x['area'] ? "屋顶面积约 {$x['area']} 平方米。" : "不确定屋顶大小，地址是 {$x['address']}。") . "屋顶类型：{$x['roof']}。{$x['phase']}" . ($x['battery'] ? '需要电池储能。' : '不需要电池。')],
    ][$lang] ?? null;
    if (!$T) return '';
    return $T['msg']([
        'type' => $T['type'][$p['type']], 'bill' => (int)round($p['bill']), 'area' => $p['area'] > 0 ? (int)round($p['area']) : 0,
        'address' => trim($p['address']), 'roof' => $T['roof'][$p['roof']], 'phase' => $T['phase'][$p['phase']], 'battery' => $p['battery'],
    ]);
}
function wa_link(string $text = ''): string { return 'https://wa.me/' . SITE_WHATSAPP . ($text !== '' ? '?text=' . rawurlencode($text) : ''); }

// The sizer's answers from the query string (the no-script form submits by GET), checked against the allowed values.
function sizer_input(array $q): array {
    $pick = fn($k, array $ok, $d) => in_array($q[$k] ?? null, $ok, true) ? $q[$k] : $d;
    $num = fn($k, $d, $lo, $hi) => isset($q[$k]) && is_numeric($q[$k]) ? max($lo, min($hi, (float)$q[$k])) : $d;
    $roofBy = $pick('roofBy', ['area', 'address'], 'area');
    $address = mb_substr(trim(is_string($q['address'] ?? null) ? $q['address'] : ''), 0, 200);
    return [
        'type' => $pick('type', ['home', 'shop', 'factory'], 'home'),
        'bill' => $num('bill', 350, 0, 50000),
        'roofBy' => $roofBy,
        'areaField' => $num('area', 60, 0, 20000),
        'area' => $roofBy === 'area' ? $num('area', 60, 0, 20000) : 0,
        'address' => $roofBy === 'address' ? $address : '',
        'addressField' => $address,
        'roof' => $pick('roof', ['metal_deck', 'tile', 'flat'], 'tile'),
        'phase' => $pick('phase', ['single', 'three', 'unsure'], 'unsure'),
        'battery' => ($q['battery'] ?? 'no') === 'yes',
        'lang' => $pick('lang', ['en', 'ms', 'zh'], 'en'),
    ];
}
