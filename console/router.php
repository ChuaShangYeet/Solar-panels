<?php
// For PHP's built-in server during development:  php -S 127.0.0.1:8080 router.php
// Production uses Apache (Dockerfile); this file only mirrors its rules.
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
if ($path === '/healthz' || str_starts_with($path, '/api/')) { require __DIR__ . '/public/api.php'; return true; }
$types = ['html' => 'text/html; charset=utf-8', 'js' => 'text/javascript; charset=utf-8', 'css' => 'text/css; charset=utf-8', 'svg' => 'image/svg+xml'];
$ext = pathinfo($path, PATHINFO_EXTENSION);
$rel = ($path === '/' || $ext === '') ? 'index.html' : ltrim($path, '/');
$file = realpath(__DIR__ . '/public/' . $rel);
$root = realpath(__DIR__ . '/public');
if (!$file || !str_starts_with($file, $root . DIRECTORY_SEPARATOR) || !isset($types[pathinfo($file, PATHINFO_EXTENSION)])) { http_response_code(404); echo 'not found'; return true; }
header('X-Content-Type-Options: nosniff'); header('Referrer-Policy: same-origin'); header('X-Frame-Options: DENY');
header("Content-Security-Policy: default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'");
header('Content-Type: ' . $types[pathinfo($file, PATHINFO_EXTENSION)]);
header('Cache-Control: no-cache');
readfile($file);
return true;
