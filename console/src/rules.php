<?php
// Solar sizing rules: the server-side copy of public/rules.js, which itself follows CFG in
// n8n/sq01-decide.js. Keep all three in step. These rules still need an installer's approval.
declare(strict_types=1);

const CFG = [
    'YIELD_KWH_PER_KWP_MONTH' => 105,
    'LAYOUT_FACTOR' => 1.25,
    'RM_PER_KWH' => 0.4443,
    'PHASE_CAP_KWAC' => ['single' => 5, 'three' => 15],
    'PHASE_MAX_KWP' => ['single' => 7.44, 'three' => 19.84],
    'MAX_DC_AC' => 1.5,
    'BATTERY_SHARE_OF_DAILY' => 0.35,
    'MIN_PANELS' => 4,
];
const CATEGORY_ORDER = ['panel', 'inverter', 'battery', 'mounting', 'bos', 'service'];

// A number printed the way JavaScript prints it: 5, 7.44, 6.82 (no trailing ".0").
function js_num($n): string {
    $n = (float)$n;
    if ($n == floor($n) && abs($n) < 1e15) return (string)(int)$n;
    return rtrim(rtrim(sprintf('%.10F', $n), '0'), '.');
}
function fixed2($n): string { return number_format((float)$n, 2, '.', ''); }

function phase_of($p): string {
    $p = (string)($p ?? '');
    if (preg_match('/three|3/i', $p)) return 'three';
    if (preg_match('/single|1/i', $p)) return 'single';
    return '';
}
function roof_of(string $r): string {
    if (preg_match('/metal|zinc|deck/i', $r)) return 'metal_deck';
    if (preg_match('/tile|genting/i', $r)) return 'tile';
    if (preg_match('/flat|concrete|slab/i', $r)) return 'flat';
    return '';
}
function usage_kwh(array $project): array {
    $kwh = (float)($project['monthly_kwh'] ?? 0);
    if ($kwh > 0) return ['kwh' => $kwh, 'fromBill' => false];
    $bill = (float)($project['monthly_bill_rm'] ?? 0);
    if ($bill > 0) return ['kwh' => round($bill / CFG['RM_PER_KWH']), 'fromBill' => true];
    return ['kwh' => 0, 'fromBill' => false];
}

// lines: [['part'=>..,'qty'=>..]] → priced lines, totals and rule warnings.
function check_list(array $lines, array $catalog, array $project = []): array {
    $byPart = [];
    foreach ($catalog as $p) $byPart[$p['part']] = $p;
    $priced = []; $errors = []; $warnings = [];
    foreach ($lines as $l) {
        $part = strtoupper((string)($l['part'] ?? ''));
        $p = $byPart[$part] ?? null;
        $qty = (float)($l['qty'] ?? 0);
        if (!$p) { $errors[] = (($l['part'] ?? '') ?: '(empty)') . ' is not a part number in the CRM catalogue.'; continue; }
        if (!($qty > 0)) { $errors[] = "{$p['part']}: quantity must be more than 0."; continue; }
        $priced[] = $p + ['qty' => $qty, 'amount' => $p['price'] * $qty];
    }
    $cat = fn(string $c) => array_values(array_filter($priced, fn($l) => ($l['spec']['category'] ?? null) === $c));
    $sum = fn(array $ls, callable $f) => array_reduce($ls, fn($n, $l) => $n + $f($l), 0.0);
    $panels = $sum($cat('panel'), fn($l) => $l['qty']);
    $kwp = $sum($cat('panel'), fn($l) => $l['qty'] * ($l['spec']['watt'] ?? 0) / 1000);
    $total = $sum($priced, fn($l) => $l['amount']);
    $phase = phase_of($project['phase'] ?? '');

    if ($priced) {
        if (!$panels) $warnings[] = 'No solar panel line.';
        if ($panels && $panels != floor($panels)) $warnings[] = 'Panel quantity should be a whole number.';
        if ($panels && $panels < CFG['MIN_PANELS']) $warnings[] = 'Fewer than ' . CFG['MIN_PANELS'] . ' panels.';
        if ($phase && $kwp > CFG['PHASE_MAX_KWP'][$phase] + 1e-9) {
            $warnings[] = fixed2($kwp) . " kWp is above the Solar ATAP limit for {$phase}-phase (" . js_num(CFG['PHASE_MAX_KWP'][$phase]) . ' kWp).';
        }
        $inv = $cat('inverter');
        $kwac = $sum($inv, fn($l) => $l['qty'] * ($l['spec']['kwac'] ?? 0));
        if (!$inv) $warnings[] = 'No inverter line.';
        else {
            if ($kwac + 1e-9 < $kwp / CFG['MAX_DC_AC']) {
                $warnings[] = 'Inverter ' . js_num($kwac) . ' kWac is too small for ' . fixed2($kwp) . ' kWp (needs at least ' . fixed2($kwp / CFG['MAX_DC_AC']) . ' kWac).';
            }
            foreach ($inv as $l) {
                if ($phase && !empty($l['spec']['phase']) && $l['spec']['phase'] !== $phase) { $warnings[] = "Inverter phase does not match the customer's {$phase}-phase supply."; break; }
            }
            $hasHybrid = (bool)array_filter($inv, fn($l) => ($l['spec']['type'] ?? '') === 'hybrid');
            if ($cat('battery') && !$hasHybrid) $warnings[] = 'A battery needs a hybrid inverter.';
        }
        $mount = $cat('mounting');
        $mountQty = $sum($mount, fn($l) => $l['qty']);
        if ($panels && $mountQty != $panels) $warnings[] = 'Mounting kits (' . js_num($mountQty) . ') should equal the panel count (' . js_num($panels) . ').';
        $roof = roof_of((string)($project['roof_type'] ?? ''));
        foreach ($mount as $l) {
            if ($roof && !empty($l['spec']['roof']) && $l['spec']['roof'] !== $roof) { $warnings[] = 'Mounting kit does not match the ' . str_replace('_', ' ', $roof) . ' roof.'; break; }
        }
        $bos = $cat('bos');
        if (!$bos) $warnings[] = 'No protection & cabling kit.';
        else foreach ($bos as $l) {
            if ($phase && !empty($l['spec']['phase']) && $l['spec']['phase'] !== $phase) { $warnings[] = 'Protection kit phase does not match the supply.'; break; }
        }
        $svc = null;
        foreach ($cat('service') as $l) if (($l['spec']['unit'] ?? '') === 'kwp') { $svc = $l; break; }
        if (!$svc) $warnings[] = 'No installation line.';
        elseif (abs($svc['qty'] - $kwp) > 0.01) $warnings[] = 'Installation is ' . js_num($svc['qty']) . ' kWp but the panels add up to ' . fixed2($kwp) . ' kWp.';
    }
    $kwh = usage_kwh($project)['kwh'];
    return [
        'lines' => $priced, 'errors' => $errors, 'warnings' => $warnings, 'total' => $total, 'panels' => $panels, 'kwp' => $kwp,
        'monthlyGen' => round($kwp * CFG['YIELD_KWH_PER_KWP_MONTH']),
        'offset' => $kwh ? round($kwp * CFG['YIELD_KWH_PER_KWP_MONTH'] / $kwh * 100) : null,
    ];
}

// A starting list from the case answers, following plan() + rebalance() in sq01-decide.js.
function suggest(array $project, array $catalog): array {
    $byCat = fn(string $c) => array_values(array_filter($catalog, fn($p) => ($p['spec']['category'] ?? null) === $c));
    $panels = $byCat('panel');
    usort($panels, fn($a, $b) => ($b['spec']['watt'] ?? 0) <=> ($a['spec']['watt'] ?? 0));
    $panel = $panels[0] ?? null;
    if (!$panel) return [];
    $phase = phase_of($project['phase'] ?? '') ?: 'single';
    $pk = $panel['spec']['watt'] / 1000;
    $kwh = usage_kwh($project)['kwh'];
    $cap = (int)floor(CFG['PHASE_MAX_KWP'][$phase] / $pk);
    $n = min($cap, max(CFG['MIN_PANELS'], (int)ceil($kwh / CFG['YIELD_KWH_PER_KWP_MONTH'] / $pk)));
    $battery = (bool)preg_match('/^yes/i', (string)($project['battery'] ?? ''));
    $pref = fn($c) => (($c['spec']['type'] ?? '') === ($battery ? 'hybrid' : 'ongrid')) ? 0 : 1;
    $invs = array_values(array_filter($byCat('inverter'), fn($c) => ($c['spec']['phase'] ?? '') === $phase
        && ($c['spec']['kwac'] ?? 0) <= CFG['PHASE_CAP_KWAC'][$phase] && (!$battery || ($c['spec']['type'] ?? '') === 'hybrid')));
    $fit = array_values(array_filter($invs, fn($c) => $c['spec']['kwac'] + 1e-9 >= $n * $pk / CFG['MAX_DC_AC']));
    usort($fit, fn($a, $b) => ($pref($a) <=> $pref($b)) ?: ($a['spec']['kwac'] <=> $b['spec']['kwac']) ?: ($a['price'] <=> $b['price']));
    $inv = $fit[0] ?? null;
    if (!$inv && $invs) {
        // No inverter is big enough (e.g. 3-phase + battery with only a 10 kW hybrid): size to the largest one.
        usort($invs, fn($a, $b) => ($b['spec']['kwac'] <=> $a['spec']['kwac']) ?: ($pref($a) <=> $pref($b)) ?: ($a['price'] <=> $b['price']));
        $inv = $invs[0];
        $n = max(1, (int)floor($inv['spec']['kwac'] * CFG['MAX_DC_AC'] / $pk));
    }
    $kwp = round($n * $pk, 2);
    $out = [['part' => $panel['part'], 'qty' => $n]];
    if ($inv) $out[] = ['part' => $inv['part'], 'qty' => 1];
    if ($battery) {
        $bat = $byCat('battery')[0] ?? null;
        // Same rule as the bot (sq01-decide.js plan()): the battery covers the night share of the system's own output.
        if ($bat) $out[] = ['part' => $bat['part'], 'qty' => max(1, (int)ceil(min($kwh, $kwp * CFG['YIELD_KWH_PER_KWP_MONTH']) / 30 * CFG['BATTERY_SHARE_OF_DAILY'] / ($bat['spec']['kwh'] ?? 5)))];
    }
    $roof = roof_of((string)($project['roof_type'] ?? '')) ?: 'metal_deck';
    $mounts = $byCat('mounting');
    $mount = null;
    foreach ($mounts as $c) if (($c['spec']['roof'] ?? '') === $roof) { $mount = $c; break; }
    $mount = $mount ?? ($mounts[0] ?? null);
    if ($mount) $out[] = ['part' => $mount['part'], 'qty' => $n];
    foreach ($byCat('bos') as $c) if (($c['spec']['phase'] ?? '') === $phase) { $out[] = ['part' => $c['part'], 'qty' => 1]; break; }
    foreach ($byCat('service') as $c) if (($c['spec']['unit'] ?? '') === 'kwp') { $out[] = ['part' => $c['part'], 'qty' => $kwp]; break; }
    $rank = function ($l) use ($catalog) {
        foreach ($catalog as $p) if ($p['part'] === $l['part']) return array_search($p['spec']['category'] ?? '', CATEGORY_ORDER, true);
        return -1;
    };
    usort($out, fn($a, $b) => $rank($a) <=> $rank($b));
    return $out;
}
