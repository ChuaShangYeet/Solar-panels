<?php
// Solar Desk (staff console) JSON API in plain PHP 8. public/api.php hands every /api/* and /healthz
// request here. Demo data: set CONSOLE_MOCK=1. No Composer packages.
declare(strict_types=1);
require_once __DIR__ . '/shape.php';
require_once __DIR__ . '/rules.php';

const DAY_MS = 86400000;
const SEC_HEADERS = [
    'X-Content-Type-Options: nosniff', 'Referrer-Policy: same-origin', 'X-Frame-Options: DENY',
    "Content-Security-Policy: default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'",
];

final class HttpError extends Exception {
    public function __construct(public int $status, public array $payload) { parent::__construct($payload['error'] ?? ''); }
}

function now_ms(): int { return (int)round(microtime(true) * 1000); }
function send_json(int $status, $obj): never {
    http_response_code($status);
    foreach (SEC_HEADERS as $h) header($h);
    header('Content-Type: application/json');
    header('Cache-Control: no-store');
    echo json_encode($obj, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}
// json_decode turns {} into []; give the front end an object back where it expects one.
function obj($v) { return (is_array($v) && $v) ? $v : (object)($v ?: []); }
function b64url(string $s): string { return rtrim(strtr(base64_encode($s), '+/', '-_'), '='); }
function b64url_dec(string $s): string { return (string)base64_decode(strtr($s, '-_', '+/')); }

// ── configuration ────────────────────────────────────────────────────────
$MOCK = getenv('CONSOLE_MOCK') === '1';
$DATA = rtrim(getenv('CONSOLE_DATA_DIR') ?: dirname(__DIR__) . '/data', '/\\');
if (!is_dir($DATA)) mkdir($DATA, 0770, true);
if ($MOCK) { require_once __DIR__ . '/mock.php'; $B = new MockBackend($DATA); }
else { require_once __DIR__ . '/live.php'; $B = new LiveBackend($DATA); }

if (parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) === '/healthz') send_json(200, ['ok' => true, 'mode' => $B->mode]);

// Staff accounts: CONSOLE_USERS="name:password,name2:password2"
$USERS = [];
foreach (explode(',', (string)(getenv('CONSOLE_USERS') ?: ($MOCK ? 'demo:demo' : ''))) as $x) {
    $x = trim($x); $i = strpos($x, ':');
    if ($i === false) continue;
    [$u, $p] = [substr($x, 0, $i), substr($x, $i + 1)];
    if ($u !== '' && $p !== '') $USERS[$u] = $p;
}
if (!$USERS) send_json(500, ['error' => 'Set CONSOLE_USERS="name:password,..." on the server.']);
if ($missing = $B->missingConfig()) send_json(500, ['error' => 'Missing environment variables: ' . implode(', ', $missing)]);

// Signs login cookies. Without SESSION_SECRET a random key is kept in the data folder, so logins survive restarts.
$KEY = (string)getenv('SESSION_SECRET');
if ($KEY === '') {
    $kf = "$DATA/secret.key";
    if (!is_file($kf)) { file_put_contents($kf, bin2hex(random_bytes(32)), LOCK_EX); @chmod($kf, 0600); }
    $KEY = trim((string)file_get_contents($kf));
}
$SECURE = getenv('COOKIE_SECURE') === '1';

$sign = fn(string $v) => b64url(hash_hmac('sha256', $v, $KEY, true));
$same = fn($a, $b) => hash_equals(hash('sha256', (string)$a), hash('sha256', (string)$b));
function set_cookie(string $v, int $maxAge, bool $secure): void {
    header("Set-Cookie: ssc=$v; Path=/; HttpOnly; SameSite=Strict; Max-Age=$maxAge" . ($secure ? '; Secure' : ''), false);
}
$userOf = function () use ($USERS, $sign, $same): ?string {
    $raw = $_COOKIE['ssc'] ?? '';
    $parts = explode('.', $raw);
    if (count($parts) !== 3) return null;
    [$u64, $exp, $sig] = $parts;
    if ($u64 === '' || $exp === '' || $sig === '' || !$same($sig, $sign("$u64.$exp")) || now_ms() > (int)$exp) return null;
    $user = b64url_dec($u64);
    return isset($USERS[$user]) ? $user : null;
};

// ── small rate limiter (login attempts, outbound WhatsApp), shared across requests via a locked file ──
function allow(string $data, string $key, int $max, int $windowMs): bool {
    $fh = fopen("$data/ratelimit.json", 'c+');
    flock($fh, LOCK_EX);
    $all = json_decode((string)stream_get_contents($fh), true) ?: [];
    $now = now_ms();
    foreach ($all as $k => $hits) $all[$k] = array_values(array_filter($hits, fn($t) => $now - $t < 3600000 * 2));
    $hits = array_values(array_filter($all[$key] ?? [], fn($t) => $now - $t < $windowMs));
    $ok = count($hits) < $max;
    if ($ok) $hits[] = $now;
    $all[$key] = $hits;
    $all = array_filter($all);
    ftruncate($fh, 0); rewind($fh);
    fwrite($fh, json_encode($all));
    flock($fh, LOCK_UN); fclose($fh);
    return $ok;
}

// ── audit log: every action a staff member takes, one JSON line each ─────
function audit(string $data, string $user, string $action, array $detail): void {
    $row = ['at' => gmdate('Y-m-d\TH:i:s') . sprintf('.%03dZ', now_ms() % 1000), 'user' => $user, 'action' => $action]
        + array_filter($detail, fn($v) => $v !== null);
    file_put_contents("$data/audit.jsonl", json_encode($row, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . "\n", FILE_APPEND | LOCK_EX);
}
function read_audit(string $data, int $limit = 200): array {
    $f = "$data/audit.jsonl";
    if (!is_file($f)) return [];
    $lines = array_slice(array_filter(explode("\n", trim((string)file_get_contents($f)))), -$limit);
    return array_reverse(array_values(array_filter(array_map(fn($l) => json_decode($l, true), $lines))));
}

// ── helpers ──────────────────────────────────────────────────────────────
// The catalogue changes rarely: cache it for 60 s; everything else is read live.
function products($B, string $data, bool $force = false): array {
    $f = "$data/products-cache.json";
    if (!$force && is_file($f) && time() - filemtime($f) < 60) {
        $p = json_decode((string)file_get_contents($f), true);
        if (is_array($p)) return $p;
    }
    $p = $B->products();
    file_put_contents($f, json_encode($p, JSON_UNESCAPED_UNICODE), LOCK_EX);
    return $p;
}
// SuiteCRM V8 returns ISO dates with an offset ("2026-11-30T01:43:00+00:00"); older setups give "YYYY-MM-DD HH:MM:SS" in UTC.
function crm_ms($v): int {
    $t = str_replace(' ', 'T', (string)($v ?? ''));
    if ($t === '') return 0;
    if (!preg_match('/(Z|[+-]\d\d:?\d\d)$/', $t)) $t .= 'Z';
    $ts = strtotime($t);
    return $ts === false ? 0 : $ts * 1000;
}
function by_sort_date($a, $b): int { return crm_ms($b['created']) <=> crm_ms($a['created']); }
function try_or($fn, $fallback) { try { return $fn(); } catch (Throwable) { return $fallback; } }
function assignee_name(array $us, $uid): string { return $uid ? ($us[$uid] ?? 'Unknown user') : ''; }

function session_summary(string $phone, array $s, array $contactsByPhone, array $casesByNo): array {
    $hist = $s['history'] ?? [];
    $last = $hist ? $hist[count($hist) - 1] : null;
    $c = $contactsByPhone[$phone] ?? null;
    $k = !empty($s['case_no']) ? ($casesByNo[$s['case_no']] ?? null) : null;
    return [
        'phone' => $phone, 'state' => ($s['state'] ?? '') ?: 'idle', 'waiting_case' => !empty($s['waitingCase']), 'case_no' => $s['case_no'] ?? '',
        'case_id' => $k ? $k['id'] : '', 'lang' => $s['lang'] ?? '', 'updated' => $s['updated'] ?? 0,
        'name' => ($s['details']['name'] ?? '') ?: ($c['name'] ?? ''), 'contact_id' => $c ? $c['id'] : '',
        'last' => $last ? ['r' => $last['r'] ?? null, 't' => $last['t'] ?? null] : null, 'cart_lines' => count($s['cart'] ?? []),
    ];
}
function chats_snapshot($B): array {
    $ss = $B->sessions();
    $cs = try_or(fn() => $B->contacts(), []);
    $ks = try_or(fn() => $B->cases(), []);
    $contactsByPhone = [];
    foreach ($cs as $c) if ($c['phone_norm'] !== '') $contactsByPhone[$c['phone_norm']] = $c;
    $casesByNo = [];
    foreach ($ks as $k) $casesByNo[$k['case_no']] = $k;
    $list = [];
    foreach ($ss['sessions'] ?? [] as $p => $s) $list[] = session_summary((string)$p, $s, $contactsByPhone, $casesByNo);
    usort($list, fn($a, $b) => $b['updated'] <=> $a['updated']);
    return ['ss' => $ss, 'list' => $list, 'contactsByPhone' => $contactsByPhone, 'casesByNo' => $casesByNo];
}

// ── routes ───────────────────────────────────────────────────────────────
$routes = [];
$route = function (string $method, string $pattern, callable $fn, bool $open = false) use (&$routes) {
    $routes[] = ['method' => $method, 're' => '#^' . preg_replace('/:(\w+)/', '(?<$1>[^/]+)', $pattern) . '$#', 'fn' => $fn, 'open' => $open];
};

$route('POST', '/api/login', function ($c) use ($USERS, $DATA, $B, $sign, $same, $SECURE) {
    if (!allow($DATA, 'login:' . ($_SERVER['REMOTE_ADDR'] ?? ''), 10, 15 * 60000)) return [429, ['error' => 'Too many attempts. Try again in 15 minutes.']];
    $u = trim((string)($c['body']['user'] ?? '')); $p = (string)($c['body']['password'] ?? '');
    if (!(isset($USERS[$u]) && $same($USERS[$u], $p))) return [401, ['error' => 'Wrong name or password.']];
    $u64 = b64url($u); $exp = now_ms() + 12 * 3600000;
    set_cookie("$u64.$exp." . $sign("$u64.$exp"), 12 * 3600, $SECURE);
    audit($DATA, $u, 'login', []);
    return [200, ['user' => $u, 'mode' => $B->mode]];
}, true);
$route('POST', '/api/logout', function () use ($SECURE) { set_cookie('', 0, $SECURE); return [200, ['ok' => true]]; }, true);
$route('GET', '/api/me', fn($c) => [200, ['user' => $c['user'], 'mode' => $B->mode]], true);

$route('GET', '/api/overview', function () use ($B, $DATA) {
    $ks = $B->cases(); $qs = $B->quotes(); $chats = chats_snapshot($B); $bot = $B->botHealth(); $crmOk = $B->crmHealth();
    $now = now_ms();
    $wa = array_values(array_filter($qs, fn($q) => $q['whatsapp'] && crm_ms($q['created']) >= $now - 30 * DAY_MS));
    $open = array_values(array_filter($ks, fn($k) => $k['open']));
    usort($open, 'by_sort_date');
    $list = $chats['list'];
    return [200, [
        'open_cases' => count($open),
        'oldest_open_hours' => $open ? (int)round(($now - crm_ms($open[count($open) - 1]['created'])) / 3600000) : 0,
        'quotes_30d' => count($wa), 'quoted_30d' => array_sum(array_column($wa, 'total')),
        'chats_24h' => count(array_filter($list, fn($c) => $now - $c['updated'] < DAY_MS)),
        'chats_available' => $chats['ss']['available'], 'chats_reason' => $chats['ss']['reason'] ?? '',
        'awaiting_details' => count(array_filter($list, fn($c) => $c['state'] === 'collect_details')),
        'in_proposal' => count(array_filter($list, fn($c) => $c['state'] === 'proposal')),
        'health' => ['crm' => $crmOk, 'bot_reachable' => $bot['reachable'], 'bot_connected' => $bot['connected'], 'n8n_api' => $chats['ss']['available']],
        'recent_cases' => array_slice($open, 0, 5),
        'recent_chats' => array_slice($list, 0, 6),
        'activity' => array_values(array_filter(read_audit($DATA, 8), fn($a) => $a['action'] !== 'login')),
    ]];
});

$route('GET', '/api/products', fn() => [200, ['products' => products($B, $DATA, ($_GET['fresh'] ?? '') === '1')]]);

$route('GET', '/api/cases', function () use ($B) {
    $ks = $B->cases(); $ss = $B->sessions(); $us = try_or(fn() => $B->users(), []);
    $byNo = [];
    foreach ($ss['sessions'] ?? [] as $p => $s) $byNo[$s['case_no'] ?? ''] = ['phone' => (string)$p, 'state' => $s['state'] ?? null, 'waiting' => !empty($s['waitingCase'])];
    $list = array_map(function ($k) use ($us, $byNo) {
        unset($k['description']);
        return $k + ['assigned_to' => assignee_name($us, $k['assigned_user_id']), 'chat' => $byNo[$k['case_no']] ?? null];
    }, $ks);
    usort($list, fn($a, $b) => ((int)$b['open'] <=> (int)$a['open']) ?: by_sort_date($a, $b));
    return [200, ['cases' => $list, 'chats_available' => $ss['available']]];
});
$route('GET', '/api/cases/:id', function ($c) use ($B, $DATA) {
    $k = $B->getCase($c['params']['id']);
    if (!$k) return [404, ['error' => 'Case not found in SuiteCRM.']];
    $cat = products($B, $DATA); $chats = chats_snapshot($B);
    $phone = null; $s = null;
    foreach ($chats['ss']['sessions'] ?? [] as $p => $x) if (($x['case_no'] ?? '') === $k['case_no']) { $phone = (string)$p; $s = $x; break; }
    return [200, [
        'case' => $k + ['assigned_to' => assignee_name(try_or(fn() => $B->users(), []), $k['assigned_user_id'])], 'crm_url' => $B->crmLink('Cases', $k['id']),
        'chat' => $s ? ['phone' => $phone, 'state' => $s['state'] ?? null, 'waiting' => !empty($s['waitingCase']), 'project' => obj($s['project'] ?? []), 'history' => $s['history'] ?? []] : null,
        'chats_available' => $chats['ss']['available'],
        'contact' => $chats['contactsByPhone'][norm_phone($k['phone'])] ?? null,
        'suggestion' => suggest($k, $cat),
        'history' => array_values(array_filter(read_audit($DATA, 500), fn($a) => ($a['case_no'] ?? null) === $k['case_no'])),
    ]];
});
$route('POST', '/api/cases/:id/proposal', function ($c) use ($B, $DATA) {
    $body = $c['body']; $user = $c['user'];
    $k = $B->getCase($c['params']['id']);
    if (!$k) return [404, ['error' => 'Case not found in SuiteCRM.']];
    if (!$k['open']) return [409, ['error' => "Case {$k['case_no']} is closed in SuiteCRM."]];
    $lines = array_map(fn($l) => ['part' => strtoupper(trim((string)($l['part'] ?? ''))), 'qty' => round(is_numeric($l['qty'] ?? null) ? (float)$l['qty'] : 0.0, 2)],
        array_slice(is_array($body['lines'] ?? null) ? array_values(array_filter($body['lines'], 'is_array')) : [], 0, 50));
    if (!$lines) return [422, ['error' => 'Add at least one product line.']];
    $note = mb_substr(trim((string)($body['note'] ?? '')), 0, 300);
    $check = check_list($lines, products($B, $DATA, true), $k);
    if ($check['errors']) return [422, ['error' => implode(' ', $check['errors'])]];
    if ($check['warnings'] && empty($body['accept_warnings'])) return [409, ['error' => 'The list breaks some sizing rules.', 'warnings' => $check['warnings']]];
    $r = $B->sendProposal(['event' => 'staff_proposal', 'case_no' => $k['case_no'], 'lines' => $lines, 'note' => $note]);
    audit($DATA, $user, $r['ok'] ? 'proposal_sent' : 'proposal_failed', ['case_no' => $k['case_no'], 'phone' => $k['phone'], 'lines' => $lines, 'note' => $note,
        'total' => $check['total'], 'error' => $r['error'] ?? null, 'warnings' => $check['warnings']]);
    if (!$r['ok']) return [502, ['error' => $r['error']]];
    // CRM bookkeeping is best-effort: the customer already has the list.
    $crmNotes = [];
    $text = array_filter(array_merge(
        array_map(fn($l) => $l['part'] . ' x ' . js_num($l['qty']), $lines),
        ['Estimated total RM' . fixed2($check['total']) . ' (' . fixed2($check['kwp']) . ' kWp)', $note !== '' ? "Note to customer: $note" : '',
            $check['warnings'] ? 'Accepted rule warnings: ' . implode(' | ', $check['warnings']) : ''],
    ));
    try { $B->addNote('Cases', $k['id'], "Proposal sent on WhatsApp by $user", implode("\n", $text)); } catch (Throwable $e) { $crmNotes[] = 'note: ' . $e->getMessage(); }
    try { $B->updateCase($k['id'], ['status' => 'Open_Pending Input']); } catch (Throwable $e) { $crmNotes[] = 'status: ' . $e->getMessage(); }
    return [200, ['ok' => true, 'total' => $check['total'], 'crm_warnings' => $crmNotes]];
});
$route('POST', '/api/cases/:id/close', function ($c) use ($B, $DATA) {
    $k = $B->getCase($c['params']['id']);
    if (!$k) return [404, ['error' => 'Case not found in SuiteCRM.']];
    $resolution = mb_substr(trim((string)($c['body']['resolution'] ?? '')), 0, 500) ?: "Closed from the sales console by {$c['user']}.";
    $B->updateCase($k['id'], ['state' => 'Closed', 'status' => 'Closed_Closed', 'resolution' => $resolution]);
    audit($DATA, $c['user'], 'case_closed', ['case_no' => $k['case_no'], 'phone' => $k['phone'], 'resolution' => $resolution]);
    return [200, ['ok' => true]];
});

$route('GET', '/api/chats', function () use ($B) {
    $c = chats_snapshot($B);
    return [200, ['chats' => $c['list'], 'available' => $c['ss']['available'], 'reason' => $c['ss']['reason'] ?? '']];
});
$route('GET', '/api/chats/:phone', function ($ctx) use ($B, $DATA) {
    $phone = preg_replace('/\D/', '', $ctx['params']['phone']);
    $c = chats_snapshot($B); $qs = $B->quotes(); $cat = products($B, $DATA);
    $s = $c['ss']['sessions'][$phone] ?? null;
    $contact = $c['contactsByPhone'][$phone] ?? null;
    if (!$s && !$contact) return [404, ['error' => 'No conversation or CRM contact for this number.']];
    $byId = array_column($cat, null, 'id');
    $staff = array_map(fn($a) => ['r' => 'staff', 't' => $a['text'], 'at' => $a['at'], 'user' => $a['user']],
        array_values(array_filter(read_audit($DATA, 1000), fn($a) => $a['action'] === 'whatsapp_sent' && ($a['to'] ?? '') === $phone)));
    $quotes = [];
    if ($contact) { $quotes = array_values(array_filter($qs, fn($q) => $q['contact_id'] === $contact['id'])); usort($quotes, 'by_sort_date'); }
    return [200, [
        'phone' => $phone,
        'session' => $s ? session_summary($phone, $s, $c['contactsByPhone'], $c['casesByNo']) + [
            'details' => obj($s['details'] ?? []), 'project' => obj($s['project'] ?? []), 'history' => $s['history'] ?? [],
            'product' => $s['product'] ?? null, 'qty' => $s['qty'] ?? null,
            'cart' => array_map(fn($l) => $l + ['name' => $byId[$l['id'] ?? '']['name'] ?? '(product removed)', 'part' => $byId[$l['id'] ?? '']['part'] ?? '', 'price' => $byId[$l['id'] ?? '']['price'] ?? 0], $s['cart'] ?? []),
        ] : null,
        'staff_messages' => array_reverse($staff),
        'contact' => $contact, 'contact_url' => $contact ? $B->crmLink('Contacts', $contact['id']) : '',
        'quotes' => $quotes,
    ]];
});
$route('POST', '/api/whatsapp/send', function ($c) use ($B, $DATA) {
    $to = norm_phone($c['body']['to'] ?? '');
    $text = trim((string)($c['body']['text'] ?? ''));
    if (!preg_match('/^\d{7,15}$/', $to)) return [422, ['error' => 'Enter a valid WhatsApp number.']];
    if ($text === '' || mb_strlen($text) > 1000) return [422, ['error' => 'The message must be 1–1000 characters.']];
    // WhatsApp bans numbers that blast messages; this is for replying to customers, not campaigns.
    if (!allow($DATA, 'wa-send', 30, 3600000)) return [429, ['error' => 'Sending limit reached (30 messages an hour from the console).']];
    $r = $B->sendWhatsApp($to, $text, (string)($c['body']['jid'] ?? ''));
    audit($DATA, $c['user'], $r['ok'] ? 'whatsapp_sent' : 'whatsapp_failed', ['to' => $to, 'text' => $text, 'error' => $r['error'] ?? null]);
    return $r['ok'] ? [200, ['ok' => true]] : [502, ['error' => "WhatsApp bot: {$r['error']}"]];
});

$route('GET', '/api/quotes', function () use ($B) {
    $qs = $B->quotes(); $cs = try_or(fn() => $B->contacts(), []); $us = try_or(fn() => $B->users(), []);
    $byId = array_column($cs, null, 'id');
    usort($qs, 'by_sort_date');
    return [200, ['quotes' => array_map(fn($q) => $q + [
        'phone' => $byId[$q['contact_id']]['phone_norm'] ?? '',
        'crm_url' => $B->crmLink('AOS_Quotes', $q['id']), 'assigned_to' => assignee_name($us, $q['assigned_user_id']),
    ], array_map(fn($q) => ['contact_name' => $q['contact_name'] ?: ($byId[$q['contact_id']]['name'] ?? '')] + $q, $qs))]];
});
$route('GET', '/api/activity', fn() => [200, ['activity' => read_audit($DATA, 200)]]);

// ── dispatch ─────────────────────────────────────────────────────────────
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH);
$hit = null; $params = [];
foreach ($routes as $r) {
    if ($r['method'] === $method && preg_match($r['re'], $path, $m)) { $hit = $r; $params = array_map('rawurldecode', array_filter($m, 'is_string', ARRAY_FILTER_USE_KEY)); break; }
}
if (!$hit) send_json(404, ['error' => 'not found']);
$user = $userOf();
if (!$hit['open'] && !$user) send_json(401, ['error' => 'Please sign in.']);
// Cross-site form posts can't set custom headers, so this plus SameSite=Strict blocks CSRF.
if ($method !== 'GET' && ($_SERVER['HTTP_X_CONSOLE'] ?? '') !== '1') send_json(403, ['error' => 'missing header']);
try {
    $body = [];
    if ($method !== 'GET') {
        $raw = (string)file_get_contents('php://input', false, null, 0, 100001);
        if (strlen($raw) > 100000) send_json(413, ['error' => 'body too large']);
        $body = json_decode($raw, true);
        if (!is_array($body)) $body = [];
    }
    [$st, $out] = ($hit['fn'])(['body' => $body, 'user' => $user, 'params' => $params]);
    send_json($st, $out);
} catch (Throwable $e) {
    error_log("[$method $path] " . $e->getMessage());
    send_json(502, ['error' => 'Could not reach a connected system: ' . $e->getMessage()]);
}
