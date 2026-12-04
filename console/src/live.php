<?php
// Live backend: SuiteCRM V8 API + the WhatsApp bot (:3200) + n8n (SQ-01 webhook and public API).
// Every method returns plain arrays; the router never talks to these systems directly.
declare(strict_types=1);
require_once __DIR__ . '/shape.php';

final class LiveBackend {
    public string $mode = 'live';
    private string $crm, $bot, $n8n, $secret, $n8nKey, $sq01, $data;

    public function __construct(string $dataDir) {
        $e = fn($k, $d = '') => (string)(getenv($k) ?: $d);
        $this->crm = rtrim($e('SUITECRM_URL'), '/');
        $this->bot = rtrim($e('BOT_URL', 'http://chatbot-bot-solar-quote-1:3200'), '/');
        $this->n8n = rtrim($e('N8N_URL', 'http://hermes-n8n-vps:5678'), '/');
        $this->secret = $e('N8N_FORWARD_SECRET');
        $this->n8nKey = $e('N8N_API_KEY');
        $this->sq01 = $e('SQ01_WORKFLOW_ID', 'SALESQ01CHAT0001');
        $this->data = $dataDir;
    }
    public function missingConfig(): array {
        $need = ['SUITECRM_URL', 'SUITECRM_OAUTH_CLIENT_ID', 'SUITECRM_OAUTH_CLIENT_SECRET', 'SUITECRM_USER', 'SUITECRM_PASS', 'N8N_FORWARD_SECRET'];
        return array_values(array_filter($need, fn($k) => !getenv($k)));
    }

    // One HTTP call. Throws only when the system can't be reached at all.
    private function http(string $method, string $url, array $headers = [], ?string $body = null, int $timeout = 20): array {
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_CUSTOMREQUEST => $method, CURLOPT_RETURNTRANSFER => true, CURLOPT_HTTPHEADER => $headers,
            CURLOPT_TIMEOUT => $timeout, CURLOPT_CONNECTTIMEOUT => min(10, $timeout),
        ]);
        if ($body !== null) curl_setopt($ch, CURLOPT_POSTFIELDS, $body);
        $text = curl_exec($ch);
        $status = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        $err = curl_error($ch);
        curl_close($ch);
        if ($text === false) throw new RuntimeException($err ?: 'connection failed');
        $json = $text === '' ? [] : json_decode($text, true);
        if (!is_array($json)) $json = ['raw' => substr($text, 0, 300)];
        return ['status' => $status, 'ok' => $status >= 200 && $status < 300, 'json' => $json];
    }

    // ── SuiteCRM ─────────────────────────────────────────────────────────
    // The OAuth token is kept in a file so every PHP request doesn't log in again.
    private function crmToken(bool $force = false): string {
        $f = $this->data . '/crm-token.json';
        $t = is_file($f) ? json_decode((string)file_get_contents($f), true) : null;
        if (!$force && is_array($t) && !empty($t['value']) && time() < (int)$t['exp']) return $t['value'];
        $body = http_build_query([
            'grant_type' => 'password', 'client_id' => getenv('SUITECRM_OAUTH_CLIENT_ID'), 'client_secret' => getenv('SUITECRM_OAUTH_CLIENT_SECRET'),
            'username' => getenv('SUITECRM_USER'), 'password' => getenv('SUITECRM_PASS'),
        ]);
        $r = $this->http('POST', "{$this->crm}/Api/access_token", ['Content-Type: application/x-www-form-urlencoded'], $body);
        if (!$r['ok'] || empty($r['json']['access_token'])) throw new RuntimeException("SuiteCRM login failed ({$r['status']})");
        $t = ['value' => $r['json']['access_token'], 'exp' => time() + (int)($r['json']['expires_in'] ?? 3600) - 60];
        file_put_contents($f, json_encode($t), LOCK_EX);
        @chmod($f, 0600);
        return $t['value'];
    }
    private function crmCall(string $method, string $path, array $query = [], ?array $body = null): array {
        $qs = $query ? '?' . http_build_query($query, '', '&', PHP_QUERY_RFC3986) : '';
        $call = fn(bool $force) => $this->http($method, "{$this->crm}/Api/V8/$path$qs", [
            'Authorization: Bearer ' . $this->crmToken($force), 'Accept: application/vnd.api+json', 'Content-Type: application/vnd.api+json',
        ], $body === null ? null : json_encode($body, JSON_UNESCAPED_UNICODE));
        $r = $call(false);
        if ($r['status'] === 401) $r = $call(true);
        if (!$r['ok']) throw new RuntimeException("SuiteCRM $method " . implode('/', array_slice(explode('/', $path), 0, 3)) . " → {$r['status']}");
        return $r['json'];
    }
    private function listModule(string $module, ?string $fields = null, int $size = 100, string $sort = '-date_entered', array $filter = []): array {
        $q = ['page[size]' => (string)$size, 'sort' => $sort];
        if ($fields) $q["fields[$module]"] = $fields;
        foreach ($filter as $k => $v) $q["filter[$k][eq]"] = $v;
        return $this->crmCall('GET', "module/$module", $q)['data'] ?? [];
    }

    public function products(): array {
        // Same fields SQ-01 reads, so the console shows exactly what the bot prices from.
        $rows = $this->listModule('AOS_Products', 'name,price,part_number,description', 100, 'name');
        return array_values(array_filter(array_map('parse_product', $rows), fn($p) => $p['name'] !== ''));
    }
    public function cases(): array {
        return array_values(array_filter(array_map('parse_case', $this->listModule('Cases')), fn($c) => $c['case_no'] !== ''));
    }
    public function getCase(string $id): ?array {
        $j = $this->crmCall('GET', 'module/Cases/' . rawurlencode($id));
        return !empty($j['data']) ? parse_case($j['data']) : null;
    }
    public function updateCase(string $id, array $attributes): void {
        $this->crmCall('PATCH', 'module', [], ['data' => ['type' => 'Cases', 'id' => $id, 'attributes' => $attributes]]);
    }
    public function addNote(string $parentType, string $parentId, string $name, string $description): void {
        $this->crmCall('POST', 'module', [], ['data' => ['type' => 'Notes', 'attributes' => [
            'name' => mb_substr($name, 0, 250), 'description' => $description, 'parent_type' => $parentType, 'parent_id' => $parentId]]]);
    }
    public function quotes(): array {
        return array_map(function ($r) {
            $a = $r['attributes'] ?? [];
            $name = (string)($a['name'] ?? '');
            return [
                'id' => $r['id'], 'name' => $name, 'number' => $a['number'] ?? '', 'total' => (float)($a['total_amount'] ?? 0),
                'stage' => $a['stage'] ?? '', 'created' => $a['date_entered'] ?? '', 'contact_id' => $a['billing_contact_id'] ?? '',
                'assigned_user_id' => $a['assigned_user_id'] ?? '', 'contact_name' => $a['billing_contact'] ?? '',
                'address' => $a['billing_address_street'] ?? '', 'whatsapp' => str_starts_with($name, '[WA]'),
            ];
        }, $this->listModule('AOS_Quotes'));
    }
    // CRM users, for showing who a case or quote is assigned to. Cached 10 minutes in a file.
    public function users(): array {
        $f = $this->data . '/crm-users.json';
        if (is_file($f) && time() - filemtime($f) < 600) {
            $m = json_decode((string)file_get_contents($f), true);
            if (is_array($m)) return $m;
        }
        $m = [];
        foreach ($this->listModule('Users', null, 100, 'last_name') as $r) {
            $a = $r['attributes'] ?? [];
            $m[$r['id']] = trim((string)($a['full_name'] ?? $a['name'] ?? (($a['first_name'] ?? '') . ' ' . ($a['last_name'] ?? ''))));
        }
        file_put_contents($f, json_encode($m, JSON_UNESCAPED_UNICODE), LOCK_EX);
        return $m;
    }
    public function contacts(): array {
        $rows = $this->listModule('Contacts', 'first_name,last_name,phone_mobile,email1,primary_address_street,date_entered');
        return array_map(function ($r) {
            $a = $r['attributes'] ?? [];
            return [
                'id' => $r['id'], 'name' => trim(($a['first_name'] ?? '') . ' ' . ($a['last_name'] ?? '')), 'phone' => $a['phone_mobile'] ?? '',
                'phone_norm' => norm_phone($a['phone_mobile'] ?? ''), 'email' => $a['email1'] ?? '', 'address' => $a['primary_address_street'] ?? '',
                'created' => $a['date_entered'] ?? '',
            ];
        }, $rows);
    }
    public function crmLink(string $module, string $id): string {
        return $this->crm ? "{$this->crm}/index.php?module=$module&action=DetailView&record=" . rawurlencode($id) : '';
    }

    // ── n8n: live conversation memory of SQ-01 (workflow static data) ────
    public function sessions(): array {
        if (!$this->n8nKey) return ['available' => false, 'reason' => 'N8N_API_KEY is not set, so live chat state cannot be read.', 'sessions' => []];
        $r = $this->http('GET', "{$this->n8n}/api/v1/workflows/{$this->sq01}", ['X-N8N-API-KEY: ' . $this->n8nKey, 'Accept: application/json']);
        if (!$r['ok']) return ['available' => false, 'reason' => "n8n API returned {$r['status']}.", 'sessions' => []];
        $sd = $r['json']['staticData'] ?? [];
        return ['available' => true, 'sessions' => $sd['global']['sessions'] ?? $sd['sessions'] ?? []];
    }
    // The same staff_proposal event the SQ-03 form sends. SQ-01 prices it from the CRM and sends it.
    public function sendProposal(array $body): array {
        $r = $this->http('POST', "{$this->n8n}/webhook/sales-chat", ['Content-Type: application/json', 'x-webhook-secret: ' . $this->secret],
            json_encode($body, JSON_UNESCAPED_UNICODE), 60);
        // Mirrors n8n/sq03-result.js: only ok === true means the bot sent the message.
        $j = $r['json'];
        if (($j['ok'] ?? null) === true) return ['ok' => true];
        $e = $j['error'] ?? null;
        $raw = (string)((is_array($e) ? ($e['message'] ?? '') : $e) ?: ($j['message'] ?? '') ?: ($r['ok'] ? 'SQ-01 did not confirm the send' : "SQ-01 returned {$r['status']}"));
        $msg = preg_match('/"error":"([^"]+)"/', $raw, $m) ? $m[1] : $raw;
        return ['ok' => false, 'error' => mb_substr($msg, 0, 300)];
    }

    // ── WhatsApp bot ─────────────────────────────────────────────────────
    public function botHealth(): array {
        try {
            $r = $this->http('GET', "{$this->bot}/health", [], null, 5);
            return ['reachable' => $r['ok'], 'connected' => !empty($r['json']['connected'])];
        } catch (Throwable) { return ['reachable' => false, 'connected' => false]; }
    }
    public function sendWhatsApp(string $to, string $text, string $jid = ''): array {
        $body = ['to' => $to, 'text' => $text] + ($jid !== '' ? ['jid' => $jid] : []);
        $r = $this->http('POST', "{$this->bot}/send", ['Content-Type: application/json', 'x-webhook-secret: ' . $this->secret],
            json_encode($body, JSON_UNESCAPED_UNICODE), 30);
        if ($r['ok'] && !empty($r['json']['ok'])) return ['ok' => true, 'id' => $r['json']['id'] ?? ''];
        return ['ok' => false, 'error' => (string)($r['json']['error'] ?? "bot returned {$r['status']}")];
    }
    public function crmHealth(): bool {
        try { $this->crmToken(); return true; } catch (Throwable) { return false; }
    }
}
