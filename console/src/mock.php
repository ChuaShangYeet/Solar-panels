<?php
// Demo backend (CONSOLE_MOCK=1): stand-ins for SuiteCRM, the bot and n8n, shaped like the real
// records so the whole console can be tried without touching live customers. PHP forgets
// everything between requests, so the demo state lives in DATA/mock-state.json (delete it to reset).
// All names, numbers and prices here are made up.
declare(strict_types=1);
require_once __DIR__ . '/shape.php';

final class MockBackend {
    public string $mode = 'demo';
    private const ASSIGNEE = '00000000-0000-4000-8000-0000000000e1';
    private string $file;
    private array $s;

    public function __construct(string $dataDir) {
        $this->file = $dataDir . '/mock-state.json';
        $raw = is_file($this->file) ? json_decode((string)file_get_contents($this->file), true) : null;
        $this->s = is_array($raw) ? $raw : self::seed();
        if (!is_array($raw)) $this->save();
    }
    public function missingConfig(): array { return []; }
    private function save(): void {
        file_put_contents($this->file, json_encode($this->s, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION), LOCK_EX);
    }

    // SuiteCRM V8 date format, h hours ago.
    public static function ago(float $h): string { return gmdate('Y-m-d\TH:i:s', (int)(time() - $h * 3600)) . '+00:00'; }
    private static function uuid(): string {
        $b = random_bytes(16);
        $b[6] = chr(ord($b[6]) & 0x0f | 0x40); $b[8] = chr(ord($b[8]) & 0x3f | 0x80);
        return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($b), 4));
    }

    private static function seed(): array {
        $now = (int)round(microtime(true) * 1000);
        $spec = fn(array $o) => 'SPEC ' . str_replace('"', '&quot;', json_encode($o, JSON_UNESCAPED_SLASHES));
        $P = fn($name, $part, $price, $s, $extra = '') => ['id' => self::uuid(), 'attributes' => [
            'name' => $name, 'part_number' => $part, 'price' => (string)$price, 'description' => $extra . ($s ? "\n" . $spec($s) : '')]];
        $products = [
            $P('Solar Panel 450W', 'PNL-450', 480, null, 'Mono PERC panel'),
            $P('Solar Panel 550W', 'PNL-550', 620, null, 'Mono PERC panel'),
            $P('Inverter 5kW', 'INV-5K', 4800, null),
            $P('Solar Panel 620W N-type', 'SOLAR-PNL-620', 700, ['category' => 'panel', 'watt' => 620, 'area_m2' => 2.69]),
            $P('On-grid Inverter 5kW 1-phase', 'SOLAR-INV-5K-1P', 4200, ['category' => 'inverter', 'phase' => 'single', 'kwac' => 5, 'type' => 'ongrid', 'tier' => 'standard']),
            $P('On-grid Inverter 5kW 1-phase (Huawei)', 'SOLAR-INV-5K-1P-H', 5100, ['category' => 'inverter', 'phase' => 'single', 'kwac' => 5, 'type' => 'ongrid', 'tier' => 'premium']),
            $P('On-grid Inverter 10kW 3-phase', 'SOLAR-INV-10K-3P', 7400, ['category' => 'inverter', 'phase' => 'three', 'kwac' => 10, 'type' => 'ongrid', 'tier' => 'standard']),
            $P('On-grid Inverter 15kW 3-phase', 'SOLAR-INV-15K-3P', 9800, ['category' => 'inverter', 'phase' => 'three', 'kwac' => 15, 'type' => 'ongrid', 'tier' => 'standard']),
            $P('Hybrid Inverter 5kW 1-phase', 'SOLAR-HYB-5K-1P', 6900, ['category' => 'inverter', 'phase' => 'single', 'kwac' => 5, 'type' => 'hybrid', 'tier' => 'standard']),
            $P('Hybrid Inverter 10kW 3-phase', 'SOLAR-HYB-10K-3P', 11800, ['category' => 'inverter', 'phase' => 'three', 'kwac' => 10, 'type' => 'hybrid', 'tier' => 'standard']),
            $P('Lithium Battery 5kWh', 'SOLAR-BAT-5KWH', 8500, ['category' => 'battery', 'kwh' => 5]),
            $P('Mounting Kit – Metal Deck (per panel)', 'SOLAR-MNT-METAL', 150, ['category' => 'mounting', 'roof' => 'metal_deck']),
            $P('Mounting Kit – Tile Roof (per panel)', 'SOLAR-MNT-TILE', 210, ['category' => 'mounting', 'roof' => 'tile']),
            $P('Mounting Kit – Flat Concrete (per panel)', 'SOLAR-MNT-FLAT', 260, ['category' => 'mounting', 'roof' => 'flat']),
            $P('Protection & Cabling Kit 1-phase', 'SOLAR-BOS-1P', 1800, ['category' => 'bos', 'phase' => 'single']),
            $P('Protection & Cabling Kit 3-phase', 'SOLAR-BOS-3P', 2900, ['category' => 'bos', 'phase' => 'three']),
            $P('Installation & Solar ATAP Application (per kWp)', 'SOLAR-SVC-KWP', 900, ['category' => 'service', 'unit' => 'kwp']),
        ];
        $C = function ($no, $phone, $name, $addr, $type, $usage, $roof, $phase, $bat, $why, $hours, $state = 'Open', $status = 'Open_New') {
            $desc = implode("\n", [
                "Solar sizing needed — case $no", "Customer WhatsApp: +$phone" . ($name ? " ($name)" : ''), "Address: $addr",
                'Map: https://www.google.com/maps/search/?api=1&query=' . rawurlencode($addr), "Project type: $type",
                "Monthly usage: $usage", "Roof type: $roof · Supply phase: $phase · Battery: $bat", "Why automatic sizing failed: $why",
            ]);
            $closed = $state === 'Closed';
            return ['id' => self::uuid(), 'attributes' => [
                'name' => "[SOLAR-SIZING] $no +$phone", 'description' => $desc, 'state' => $state, 'status' => $status, 'priority' => 'P2',
                'assigned_user_id' => $closed ? '' : self::ASSIGNEE, 'resolution' => $closed ? 'Customer cancelled the request on WhatsApp.' : '',
                'date_entered' => self::ago($hours), 'date_modified' => self::ago($hours),
            ]];
        };
        $cases = [
            $C('SZ-9EEL03', '60123456701', 'Demo Customer A', '12 Jalan Contoh 3, Taman Demo, 43000 Kajang', 'residential', 'RM450 bill', 'tile', 'single', 'no', 'automatic roof check not configured', 5),
            $C('SZ-K2M7QX', '60198765402', 'Demo Customer B', 'Lot 8, Jalan Industri Demo, 41050 Klang', 'commercial', '1800 kWh', 'metal_deck', 'three', 'yes', 'address not precise (street level only)', 26),
            $C('SZ-P4T1ZB', '60161112203', '', '3 Lorong Sampel, 11900 Bayan Lepas', 'residential', 'RM220 bill', 'flat', 'single', 'not stated', 'shared terrace roof', 80, 'Closed', 'Closed_Closed'),
        ];
        $K = fn($first, $last, $phone, $email, $street, $hours) => ['id' => self::uuid(), 'attributes' => [
            'first_name' => $first, 'last_name' => $last, 'phone_mobile' => $phone, 'email1' => $email, 'primary_address_street' => $street, 'date_entered' => self::ago($hours)]];
        $contacts = [
            $K('Demo', 'Customer A', '012-345 6701', 'customer.a@example.com', '12 Jalan Contoh 3, Taman Demo, 43000 Kajang', 30),
            $K('Demo', 'Customer D', '0172223304', 'customer.d@example.com', '22 Jalan Uji, 47300 Petaling Jaya', 50),
            $K('', 'TEST n8n Demo', '0123456789', 'test@example.com', '1 Test Road', 90),
        ];
        $Q = function ($name, $no, $total, $stage, array $c, $hours) {
            $wa = str_starts_with($name, '[WA]');
            return ['id' => self::uuid(), 'assigned_user_id' => $wa && $hours < 30 ? self::ASSIGNEE : '', 'name' => $name, 'number' => $no,
                'total' => (float)$total, 'stage' => $stage, 'created' => self::ago($hours), 'contact_id' => $c['id'],
                'contact_name' => trim($c['attributes']['first_name'] . ' ' . $c['attributes']['last_name']),
                'address' => $c['attributes']['primary_address_street'], 'whatsapp' => $wa];
        };
        $quotes = [
            $Q('[WA] Q-20261129-1530-AB12', 44, 21340.5, 'Delivered', $contacts[1], 20),
            $Q('[WA] Q-20261128-0915-CD34', 43, 7440, 'Delivered', $contacts[0], 45),
            $Q('[WA] Q-20261127-0211-OGP2', 42, 7440, 'Delivered', $contacts[2], 70),
            $Q('Office supply restock', 41, 1290, 'Draft', $contacts[2], 120),
        ];
        $h = 3600 * 1000;
        $sessions = [
            '60123456701' => ['state' => 'idle', 'waitingCase' => true, 'case_no' => 'SZ-9EEL03', 'lang' => 'en', 'jid' => '60123456701@s.whatsapp.net', 'updated' => $now - 5 * $h,
                'details' => ['name' => 'Demo Customer A'], 'project' => ['type' => 'residential', 'monthly_bill_rm' => 450, 'roof_type' => 'tile', 'phase' => 'single', 'battery' => false, 'address' => '12 Jalan Contoh 3, Taman Demo, 43000 Kajang'], 'cart' => [],
                'history' => [
                    ['r' => 'customer', 't' => 'Hi, I want solar for my house'],
                    ['r' => 'bot', 't' => 'Great! To size it I need: your average monthly TNB bill (RM) or kWh used, the roof area (or the property address), and the roof type.'],
                    ['r' => 'customer', 't' => 'Bill about RM450, tile roof, 12 Jalan Contoh 3, Taman Demo, Kajang'],
                    ['r' => 'bot', 't' => 'Thanks! Our engineer will check your roof and reply within 1–2 working days (case SZ-9EEL03).'],
                ]],
            '60198765402' => ['state' => 'idle', 'waitingCase' => true, 'case_no' => 'SZ-K2M7QX', 'lang' => 'ms', 'jid' => '60198765402@s.whatsapp.net', 'updated' => $now - 26 * $h,
                'details' => ['name' => 'Demo Customer B'], 'project' => ['type' => 'commercial', 'monthly_kwh' => 1800, 'roof_type' => 'metal_deck', 'phase' => 'three', 'battery' => true], 'cart' => [],
                'history' => [
                    ['r' => 'customer', 't' => 'Nak pasang solar untuk kilang, 1800kWh sebulan, 3 fasa, nak bateri'],
                    ['r' => 'bot', 't' => 'Terima kasih! Jurutera kami akan semak bumbung anda dan membalas dalam 1–2 hari bekerja (kes SZ-K2M7QX).'],
                ]],
            '60172223304' => ['state' => 'collect_details', 'lang' => 'en', 'jid' => '60172223304@s.whatsapp.net', 'updated' => $now - 40 * 60000,
                'details' => ['name' => 'Demo Customer D', 'email' => 'customer.d@example.com'], 'product' => ['name' => 'Solar Panel 550W'], 'qty' => 20, 'cart' => [],
                'history' => [
                    ['r' => 'customer', 't' => 'how much for 20 pcs 550w panel'],
                    ['r' => 'bot', 't' => 'Solar Panel 550W: 20 × RM620.00 = RM12,400.00. Would you like a quotation?'],
                    ['r' => 'customer', 't' => 'yes'],
                    ['r' => 'bot', 't' => 'Please provide your phone number and address.'],
                ]],
            '60135550105' => ['state' => 'offer_quote', 'lang' => 'zh', 'jid' => '60135550105@s.whatsapp.net', 'updated' => $now - 8 * 60000, 'details' => new stdClass(), 'cart' => [],
                'history' => [['r' => 'customer', 't' => '5kW 逆变器多少钱？'], ['r' => 'bot', 't' => 'Inverter 5kW 的价格是 RM4,800.00/件。需要为您准备报价单吗？']]],
        ];
        return ['products' => $products, 'cases' => $cases, 'contacts' => $contacts, 'quotes' => $quotes, 'sessions' => $sessions, 'notes' => [], 'sent' => []];
    }

    public function products(): array { return array_map('parse_product', $this->s['products']); }
    public function cases(): array { return array_map('parse_case', $this->s['cases']); }
    public function getCase(string $id): ?array {
        foreach ($this->s['cases'] as $r) if ($r['id'] === $id) return parse_case($r);
        return null;
    }
    public function updateCase(string $id, array $attributes): void {
        foreach ($this->s['cases'] as &$r) {
            if ($r['id'] !== $id) continue;
            $r['attributes'] = array_merge($r['attributes'], $attributes, ['date_modified' => self::ago(0)]);
            $this->save();
            return;
        }
        throw new RuntimeException('case not found');
    }
    public function addNote(string $parentType, string $parentId, string $name, string $description): void {
        $this->s['notes'][] = ['parent_type' => $parentType, 'parent_id' => $parentId, 'name' => $name, 'description' => $description, 'at' => self::ago(0)];
        $this->save();
    }
    public function quotes(): array { return $this->s['quotes']; }
    public function contacts(): array {
        return array_map(function ($r) {
            $a = $r['attributes'];
            return ['id' => $r['id'], 'name' => trim($a['first_name'] . ' ' . $a['last_name']), 'phone' => $a['phone_mobile'], 'phone_norm' => norm_phone($a['phone_mobile']),
                'email' => $a['email1'], 'address' => $a['primary_address_street'], 'created' => $a['date_entered']];
        }, $this->s['contacts']);
    }
    public function crmLink(string $module, string $id): string { return ''; }
    public function users(): array { return [self::ASSIGNEE => 'Demo Engineer']; }
    public function sessions(): array { return ['available' => true, 'sessions' => $this->s['sessions']]; }
    public function botHealth(): array { return ['reachable' => true, 'connected' => true]; }
    public function crmHealth(): bool { return true; }

    public function sendWhatsApp(string $to, string $text, string $jid = ''): array {
        if (!preg_match('/^\d{7,15}$/', $to)) return ['ok' => false, 'error' => 'invalid to'];
        // Like the real bot: a manual send does not enter SQ-01's conversation memory.
        $this->s['sent'][] = ['to' => $to, 'text' => $text, 'at' => time()];
        $this->save();
        return ['ok' => true, 'id' => 'DEMO' . count($this->s['sent'])];
    }

    // Behaves like SQ-01's staff_proposal branch: find the chat by case no, price from the catalogue, send.
    public function sendProposal(array $body): array {
        $caseNo = $body['case_no']; $lines = $body['lines']; $note = $body['note'] ?? '';
        $phone = null;
        foreach ($this->s['sessions'] as $p => $s) if (($s['case_no'] ?? '') === $caseNo) { $phone = (string)$p; break; }
        if ($phone === null) return ['ok' => false, 'error' => "Case $caseNo not found, or the conversation expired."];
        $s = &$this->s['sessions'][$phone];
        $state = $s['state'] ?? '';
        if (empty($s['waitingCase']) && $state !== 'awaiting_staff' && $state !== 'proposal') return ['ok' => false, 'error' => "Case $caseNo is not waiting for a proposal (state: $state)."];
        $byPart = [];
        foreach ($this->products() as $p) $byPart[$p['part']] = $p;
        $priced = []; $total = 0.0;
        foreach ($lines as $l) {
            $p = $byPart[$l['part']] ?? null;
            if (!$p) return ['ok' => false, 'error' => 'a part number is not in the CRM'];
            $priced[] = ['p' => $p, 'qty' => $l['qty']];
            $total += $p['price'] * $l['qty'];
        }
        $text = implode("\n", array_merge(
            ['Our engineer has prepared your solar system:'],
            array_map(fn($x) => '• ' . js_num($x['qty']) . ' × ' . $x['p']['name'], $priced),
            ['Estimated total: RM' . number_format($total, 2)],
            $note !== '' ? ['', $note] : [],
            ['', 'OK? Shall I prepare the quotation?'],
        ));
        $s['state'] = 'proposal'; $s['waitingCase'] = false; $s['updated'] = (int)round(microtime(true) * 1000);
        $s['cart'] = array_map(fn($x) => ['id' => $x['p']['id'], 'qty' => $x['qty']], $priced);
        $s['history'] = array_slice(array_merge($s['history'] ?? [], [['r' => 'bot', 't' => mb_substr($text, 0, 400)]]), -10);
        unset($s);
        $this->save();
        return ['ok' => true];
    }
}
