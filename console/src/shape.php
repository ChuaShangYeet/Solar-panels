<?php
// Turns raw SuiteCRM records into the shapes the console uses.
declare(strict_types=1);

// SuiteCRM returns text HTML-escaped (&quot; etc.), the same quirk SQ-01 handles.
function decode_crm($s): string {
    $s = (string)($s ?? '');
    $s = str_replace('&quot;', '"', $s);
    $s = preg_replace('/&#0?39;/', "'", $s);
    return str_replace(['&lt;', '&gt;', '&amp;'], ['<', '>', '&'], $s);
}

// Malaysian numbers: "012-345 6789" and "+60 12-345 6789" both become 60123456789.
function norm_phone($v): string {
    $d = preg_replace('/\D/', '', (string)($v ?? ''));
    if (str_starts_with($d, '0')) $d = '60' . substr($d, 1);
    return $d;
}

function parse_product(array $row): array {
    $a = $row['attributes'] ?? [];
    $desc = decode_crm($a['description'] ?? '');
    $spec = null;
    if (preg_match('/SPEC\s+(\{.*\})/', $desc, $m)) {
        $j = json_decode($m[1], true);
        $spec = is_array($j) ? $j : null;
    }
    return [
        'id' => $row['id'] ?? '',
        'name' => decode_crm($a['name'] ?? ''),
        'part' => strtoupper((string)($a['part_number'] ?? '')),
        'price' => (float)($a['price'] ?? 0),
        'spec' => $spec,
        'description' => trim(preg_replace('/SPEC\s+\{.*\}/', '', $desc)),
    ];
}

// Cases created by SQ-04: name "[SOLAR-SIZING] SZ-XXXXXX +60...", description written by sq04-case.js.
function parse_case(array $row): array {
    $a = $row['attributes'] ?? [];
    $name = decode_crm($a['name'] ?? '');
    if (!preg_match('/^\[SOLAR-SIZING\]\s+(SZ-[A-Z0-9]{6})\s*\+?(\d*)/', $name, $m)) {
        return ['id' => $row['id'] ?? '', 'case_no' => ''];
    }
    $desc = decode_crm($a['description'] ?? '');
    $field = function (string $label) use ($desc): string {
        return preg_match('/' . preg_quote($label, '/') . ':\s*([^\n·]*)/u', $desc, $mm) ? trim($mm[1]) : '';
    };
    preg_match('/Customer WhatsApp:\s*\+?(\d+)(?:\s*\(([^)]*)\))?/', $desc, $wa);
    $usage = $field('Monthly usage');
    $kwh = preg_match('/([\d.]+)\s*kWh/i', $usage, $k) ? (float)$k[1] : null;
    $bill = preg_match('/RM\s*([\d.]+)/i', $usage, $b) ? (float)$b[1] : null;
    $state = (string)($a['state'] ?? '');
    $status = (string)($a['status'] ?? '');
    $closed = $state === 'Closed' || str_starts_with($status, 'Closed');
    return [
        'id' => $row['id'] ?? '', 'case_no' => $m[1], 'name' => $name,
        'phone' => ($wa[1] ?? '') ?: ($m[2] ?? ''),
        'customer_name' => $wa[2] ?? '',
        'address' => $field('Address'),
        'project_type' => $field('Project type'),
        'monthly_kwh' => $kwh,
        'monthly_bill_rm' => $bill,
        'roof_type' => $field('Roof type'),
        'phase' => $field('Supply phase'),
        'battery' => $field('Battery'),
        'reason' => $field('Why automatic sizing failed'),
        'status' => $status, 'state' => $state, 'priority' => $a['priority'] ?? '',
        'open' => !$closed, 'resolution' => decode_crm($a['resolution'] ?? ''), 'assigned_user_id' => $a['assigned_user_id'] ?? '',
        'created' => $a['date_entered'] ?? '', 'modified' => $a['date_modified'] ?? '',
        'description' => $desc,
    ];
}
