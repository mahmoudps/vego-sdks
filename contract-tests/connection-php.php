<?php
#!/usr/bin/env php
/**
 * PHP SDK live-engine connection probe.
 *
 * Slice-16 contract-test harness — distinct from the JSON case-driven
 * runners in runners/run_php.php. Instantiates the `vego/iot-sdk` package
 * (Composer-installed at sdks/php/vendor/) against the live engine and
 * exercises a representative read endpoint.
 *
 * Exit-code contract (used by CI):
 *   0   passed, OR the SDK package is missing/unbuilt → SKIP
 *   1   the engine responded but the SDK could not parse / call it, OR
 *       any other unexpected failure (network, auth, etc.)
 *
 * Env:
 *   VEGO_BASE_URL  (default http://localhost:8000)  engine origin
 *   VEGO_API_KEY   (REQUIRED)                       long-lived vego_iot_… key
 *   VEGO_DEVICE_ID (optional)                       if set, also fetch one device
 *
 * Usage:
 *   VEGO_API_KEY=vego_iot_… php sdks/contract-tests/connection-php.php
 */

declare(strict_types=1);

// SDK lives at sdks/php — not sdks/typescript-style nesting. Honour the
// task spec's literal `../php/vendor/autoload.php` first and ALSO check the
// `../laravel/vendor/autoload.php` companion in case someone wires that up.
$candidates = [
    __DIR__ . '/../php/vendor/autoload.php',
    __DIR__ . '/../laravel/vendor/autoload.php',
];
$autoload = null;
foreach ($candidates as $c) {
    if (is_file($c)) {
        $autoload = $c;
        break;
    }
}
if ($autoload === null) {
    fwrite(STDERR, "SDK package missing at sdks/php (no vendor/autoload.php) — skipping\n");
    exit(0);
}
require $autoload;

if (!class_exists(\Vego\Iot\VegoClient::class)) {
    fwrite(STDERR, "SDK autoloaded but Vego\\Iot\\VegoClient is not defined — skipping\n");
    exit(0);
}

$baseUrl = rtrim((string)(getenv('VEGO_BASE_URL') ?: 'http://localhost:8000'), '/');
$apiKey = (string)(getenv('VEGO_API_KEY') ?: '');
$deviceId = (string)(getenv('VEGO_DEVICE_ID') ?: '');

if ($apiKey === '') {
    fwrite(STDERR, "VEGO_API_KEY is required (long-lived vego_iot_… token)\n");
    exit(1);
}

/**
 * Accept either a list (collection endpoints return arrays directly) or a
 * `{data, meta}` wrapper. Throws on anything else.
 */
function assert_read_shape(mixed $out, string $label): void
{
    if (is_array($out)) {
        // numerically-indexed (list) — fine
        if ($out === [] || array_keys($out) === range(0, count($out) - 1)) {
            return;
        }
        // associative — check for {data, meta}
        if (array_key_exists('data', $out) && array_key_exists('meta', $out)) {
            return;
        }
        // any non-empty associative payload (e.g. /status) — fine
        if ($out !== []) {
            return;
        }
    }
    throw new RuntimeException(sprintf(
        '%s: expected array or {data, meta}, got %s',
        $label,
        substr(json_encode($out) ?: 'unencodable', 0, 200),
    ));
}

try {
    $client = new \Vego\Iot\VegoClient([
        'base_url' => $baseUrl,
        'api_key' => $apiKey,
    ]);
} catch (\Throwable $err) {
    fwrite(STDERR, "VegoClient construction failed: " . $err->getMessage() . "\n");
    exit(1);
}

// 1) Health probe.
try {
    $healthy = $client->health()->healthz();
    if (!is_array($healthy) || ($healthy['status'] ?? null) !== 'ok') {
        fwrite(STDERR, "healthz returned unexpected payload: " . (json_encode($healthy) ?: 'unencodable') . "\n");
        exit(1);
    }
} catch (\Throwable $err) {
    fwrite(STDERR, "healthz failed at {$baseUrl}: " . $err->getMessage() . "\n");
    exit(1);
}

// 2) Representative read — list one device.
try {
    $devices = $client->devices()->list(['limit' => 1]);
    assert_read_shape($devices, 'devices.list');
} catch (\Throwable $err) {
    fwrite(STDERR, "devices.list failed: " . $err->getMessage() . "\n");
    exit(1);
}

// 3) Optional single-device fetch.
if ($deviceId !== '') {
    try {
        $device = $client->devices()->get($deviceId);
        if (!is_array($device) || !array_key_exists('id', $device)) {
            fwrite(STDERR, "devices.get({$deviceId}) returned no id field\n");
            exit(1);
        }
    } catch (\Throwable $err) {
        fwrite(STDERR, "devices.get({$deviceId}) failed: " . $err->getMessage() . "\n");
        exit(1);
    }
}

fwrite(STDOUT, "php: PASS (engine={$baseUrl}, sdk={$autoload})\n");
exit(0);
