<?php
/**
 * PHP SDK contract runner.
 *
 * Walks every JSON case file in ../cases/ and asserts the mock server's
 * response. SDK-routed cases (auth.login, devices.list/get,
 * commands.dispatch) exercise the typed Vego\Iot\VegoClient surface;
 * the rest use raw cURL so we cover SSE, idempotency replay header,
 * webhook signature, products, OTA without forcing the SDK to add a
 * method for every endpoint.
 *
 * Exits non-zero on any failed case.
 */

declare(strict_types=1);

require_once __DIR__ . '/../../php/vendor/autoload.php';

use Vego\Iot\VegoClient;
use Vego\Iot\VegoException;

const BASE_URL = 'http://127.0.0.1:8765';

// ---------------------------------------------------------------------------
// "*" matcher — mirrors run_python.py:matches().
// ---------------------------------------------------------------------------

function matchSpec(mixed $actual, mixed $spec): array {
    if ($spec === '*') {
        if ($actual === null) return [false, 'expected non-empty, got null'];
        if (is_string($actual) && $actual === '') return [false, 'expected non-empty, got empty string'];
        if (is_array($actual) && count($actual) === 0) return [false, 'expected non-empty, got empty array'];
        return [true, ''];
    }
    if (is_array($spec) && array_keys($spec) !== range(0, count($spec) - 1)) {
        // associative — treat as object
        if (!is_array($actual)) return [false, 'expected object'];
        foreach ($spec as $k => $sub) {
            if (!array_key_exists($k, $actual)) return [false, "missing key '{$k}'"];
            [$ok, $why] = matchSpec($actual[$k], $sub);
            if (!$ok) return [false, "key '{$k}': {$why}"];
        }
        return [true, ''];
    }
    if (is_array($spec)) {
        if (!is_array($actual) || count($actual) !== count($spec)) return [false, 'list length mismatch'];
        foreach ($spec as $i => $sub) {
            [$ok, $why] = matchSpec($actual[$i], $sub);
            if (!$ok) return [false, "index {$i}: {$why}"];
        }
        return [true, ''];
    }
    return $actual === $spec ? [true, ''] : [false, "expected " . json_encode($spec) . ", got " . json_encode($actual)];
}

// ---------------------------------------------------------------------------
// Raw HTTP via cURL (decoupled from Guzzle so we can verify the SDK's
// response shape without secondary-parsing through the SDK).
// ---------------------------------------------------------------------------

function rawRequest(string $method, string $path, ?array $body = null, array $headers = []): array {
    $ch = curl_init();
    curl_setopt_array($ch, [
        CURLOPT_URL => BASE_URL . $path,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CUSTOMREQUEST => $method,
        CURLOPT_HEADER => true,
        CURLOPT_TIMEOUT => 15,
    ]);
    $hdrLines = ['Accept: application/json'];
    foreach ($headers as $k => $v) {
        $hdrLines[] = "{$k}: {$v}";
    }
    if ($body !== null) {
        $hdrLines[] = 'Content-Type: application/json';
        curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($body));
    }
    curl_setopt($ch, CURLOPT_HTTPHEADER, $hdrLines);
    $resp = curl_exec($ch);
    if ($resp === false) {
        throw new RuntimeException('curl failed: ' . curl_error($ch));
    }
    $status = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $hsize = curl_getinfo($ch, CURLINFO_HEADER_SIZE);
    $headerText = substr($resp, 0, $hsize);
    $bodyText = substr($resp, $hsize);
    curl_close($ch);

    $respHeaders = [];
    foreach (explode("\r\n", $headerText) as $line) {
        if (str_contains($line, ':')) {
            [$k, $v] = explode(':', $line, 2);
            $respHeaders[strtolower(trim($k))] = trim($v);
        }
    }
    $isJson = str_contains($respHeaders['content-type'] ?? '', 'json');
    $parsed = $isJson && $bodyText !== '' ? json_decode($bodyText, true) : $bodyText;
    return ['status' => $status, 'headers' => $respHeaders, 'body' => $parsed];
}

function rawStream(string $path, int $maxSeconds): array {
    $ch = curl_init();
    $events = [];
    $terminal = null;
    $buffer = '';
    $startedAt = time();
    curl_setopt_array($ch, [
        CURLOPT_URL => BASE_URL . $path,
        CURLOPT_HTTPHEADER => ['Accept: text/event-stream'],
        CURLOPT_TIMEOUT => $maxSeconds + 2,
        CURLOPT_RETURNTRANSFER => false,
        CURLOPT_WRITEFUNCTION => function ($_, $chunk) use (&$buffer, &$events, &$terminal, $startedAt, $maxSeconds) {
            $buffer .= $chunk;
            while (($pos = strpos($buffer, "\n\n")) !== false) {
                $piece = substr($buffer, 0, $pos);
                $buffer = substr($buffer, $pos + 2);
                foreach (explode("\n", $piece) as $line) {
                    if (str_starts_with($line, 'event:')) {
                        $evt = trim(substr($line, 6));
                        $events[] = $evt;
                        if ($evt === 'end') {
                            $terminal = $evt;
                        }
                    }
                }
                if ($terminal !== null) {
                    return 0; // abort transfer
                }
            }
            if (time() - $startedAt > $maxSeconds) {
                return 0;
            }
            return strlen($chunk);
        },
    ]);
    curl_exec($ch);
    $status = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $ct = curl_getinfo($ch, CURLINFO_CONTENT_TYPE);
    curl_close($ch);
    return ['status' => $status, 'content_type' => $ct, 'events' => $events, 'terminal' => $terminal];
}

// ---------------------------------------------------------------------------
// SDK-routed path.
// ---------------------------------------------------------------------------

function viaSdk(string $id, array $request): ?array {
    $client = new VegoClient(['base_url' => BASE_URL]);
    try {
        switch ($id) {
            case 'auth-login-happy-path':
                $body = $client->auth()->login('admin@vego.sa', 'test');
                return ['status' => 200, 'headers' => [], 'body' => $body];
            case 'list-devices':
                $body = $client->devices()->list();
                return ['status' => 200, 'headers' => [], 'body' => $body];
            case 'get-device-by-id':
                $body = $client->devices()->get('11111111-1111-4111-8111-111111111111');
                return ['status' => 200, 'headers' => [], 'body' => $body];
            case 'device-twin-desired-patch':
                $body = $client->devices()->patchTwinDesired(
                    '11111111-1111-4111-8111-111111111111',
                    ['headlight' => 'off'],
                    '"mock-twin-v3"',
                );
                return ['status' => 200, 'headers' => [], 'body' => $body];
            case 'send-command-happy-path':
                $body = $client->commands()->dispatch(
                    '11111111-1111-4111-8111-111111111111',
                    ['name' => 'unlock', 'idempotency_key' => '11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'user_id' => 42],
                );
                return ['status' => 200, 'headers' => [], 'body' => $body];
        }
    } catch (VegoException $e) {
        return ['status' => $e->getCode() ?: 500, 'headers' => [], 'body' => null];
    }
    return null;
}

// ---------------------------------------------------------------------------
// Validator.
// ---------------------------------------------------------------------------

function validate(array $case, array $resp): array {
    $expect = $case['expect'];
    if ($resp['status'] !== $expect['status']) {
        return [false, "status {$resp['status']} != {$expect['status']}"];
    }
    if (isset($expect['content_type'])) {
        $ct = $resp['headers']['content-type'] ?? ($resp['content_type'] ?? '');
        if (!str_contains($ct, $expect['content_type'])) {
            return [false, "content-type '{$ct}' missing '{$expect['content_type']}'"];
        }
    }
    if (isset($expect['header_has'])) {
        foreach ($expect['header_has'] as $k => $v) {
            $got = $resp['headers'][strtolower($k)] ?? null;
            if ($got !== $v) return [false, "header {$k}: expected {$v}, got " . ($got ?? 'null')];
        }
    }
    if (!empty($expect['body_is_array'])) {
        if (!is_array($resp['body']) || array_keys($resp['body']) !== range(0, count($resp['body']) - 1)) {
            return [false, 'expected array body'];
        }
        if (isset($expect['body_length']) && count($resp['body']) !== $expect['body_length']) {
            return [false, "body length " . count($resp['body']) . " != {$expect['body_length']}"];
        }
        if (isset($expect['body_array_item_has'])) {
            foreach ($resp['body'] as $i => $item) {
                [$ok, $why] = matchSpec($item, $expect['body_array_item_has']);
                if (!$ok) return [false, "item {$i}: {$why}"];
            }
        }
    }
    if (isset($expect['body_has'])) {
        [$ok, $why] = matchSpec($resp['body'], $expect['body_has']);
        if (!$ok) return [false, $why];
    }
    if (isset($expect['body_array_at'])) {
        $ba = $expect['body_array_at'];
        $nested = $resp['body'];
        foreach (array_filter(explode('.', $ba['path'] ?? '')) as $part) {
            if (!is_array($nested) || !array_key_exists($part, $nested)) {
                return [false, "body_array_at: missing '{$part}'"];
            }
            $nested = $nested[$part];
        }
        if (!is_array($nested)) return [false, 'body_array_at not list'];
        if (isset($ba['min_length']) && count($nested) < $ba['min_length']) {
            return [false, "body_array_at length too small"];
        }
        if (isset($ba['item_has'])) {
            [$ok, $why] = matchSpec($nested[0], $ba['item_has']);
            if (!$ok) return [false, "body_array_at[0]: {$why}"];
        }
    }
    if (isset($expect['signature_check'])) {
        $sc = $expect['signature_check'];
        $secret = $case['request']['body'][$sc['secret_from_request_body']];
        $signature = $resp['body'][$sc['signature_field']] ?? null;
        $signed = $resp['body'][$sc['signed_body_field']] ?? null;
        if (!$secret || !$signature || !$signed) return [false, 'signature_check: missing'];
        $parts = [];
        foreach (explode(',', $signature) as $p) {
            [$k, $v] = explode('=', trim($p), 2);
            $parts[$k] = $v;
        }
        $expected = hash_hmac('sha256', "{$parts['t']}.{$signed}", $secret);
        if (!hash_equals($expected, $parts['v1'])) return [false, "HMAC mismatch"];
    }
    if (isset($expect['sse_min_events'])) {
        if (count($resp['events']) < $expect['sse_min_events']) {
            return [false, "sse events " . count($resp['events']) . " < {$expect['sse_min_events']}"];
        }
        if (($expect['sse_terminal_event'] ?? null) && $resp['terminal'] !== $expect['sse_terminal_event']) {
            return [false, "sse terminal '{$resp['terminal']}' != '{$expect['sse_terminal_event']}'"];
        }
    }
    return [true, ''];
}

// ---------------------------------------------------------------------------
// Driver.
// ---------------------------------------------------------------------------

$cases_dir = realpath(__DIR__ . '/../cases');
$files = glob($cases_dir . '/*.json');
sort($files);
$failed = 0;
foreach ($files as $f) {
    $case = json_decode(file_get_contents($f), true);
    $req = $case['request'];

    if (($req['mode'] ?? null) === 'sse') {
        $resp = rawStream($req['path'], $req['max_seconds'] ?? 12);
    } else {
        $resp = viaSdk($case['id'], $req);
        if ($resp === null) {
            $resp = rawRequest($req['method'], $req['path'], $req['body'] ?? null, $req['headers'] ?? []);
        }
    }

    [$ok, $why] = validate($case, $resp);
    $mark = $ok ? 'PASS' : 'FAIL';
    printf("[%s] %-40s  %s\n", $mark, $case['id'], $case['title']);
    if (!$ok) {
        printf("        reason: %s\n", $why);
        $failed++;
    }
    if ($ok && isset($case['follow_up'])) {
        $fuReq = $case['follow_up']['request'];
        $fuResp = rawRequest($fuReq['method'], $fuReq['path'], $fuReq['body'] ?? null, $fuReq['headers'] ?? []);
        [$fok, $fwhy] = validate(['request' => $fuReq, 'expect' => $case['follow_up']['expect']], $fuResp);
        if (!$fok) {
            printf("        follow_up: %s\n", $fwhy);
            $failed++;
        }
    }
}

if ($failed > 0) {
    fwrite(STDERR, "\n{$failed} case(s) failed.\n");
    exit(1);
}
printf("\nAll %d cases passed.\n", count($files));
