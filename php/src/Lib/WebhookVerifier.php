<?php

// Webhook signature verifier — RFC-VEGO-IOT-001 §14.

declare(strict_types=1);

namespace Vego\Iot\Lib;

/**
 * Result of a webhook signature verification. Pure data, no exceptions:
 * the caller branches on `$valid` and (when false) on `$reason`. The
 * reason vocabulary matches the TypeScript and Dart SDKs, so docs and
 * runbooks can use a single set of error names.
 *
 * `$reason` is one of:
 *   - missing_t        : header had no `t=...` token
 *   - missing_v1       : header had no `v1=...` token
 *   - timestamp_skew   : `t` is outside the tolerance window
 *   - bad_hmac         : MAC does not match (wrong secret / tampered body)
 *   - malformed        : header could not be parsed at all
 */
final class VerifyResult
{
    /**
     * Allowed values for {@see $reason} when {@see $valid} is false.
     */
    public const REASONS = [
        'missing_t',
        'missing_v1',
        'timestamp_skew',
        'bad_hmac',
        'malformed',
    ];

    public function __construct(
        public readonly bool $valid,
        public readonly ?string $reason = null,
    ) {
    }

    public static function ok(): self
    {
        return new self(true, null);
    }

    public static function fail(string $reason): self
    {
        return new self(false, $reason);
    }
}

/**
 * Pure verifier for inbound Vego webhook signatures.
 *
 * The engine emits an `X-Vego-Signature` header of the form
 * `t=<unix-seconds>, v1=<lowercase-hex-hmac>` where the HMAC is taken
 * over the UTF-8 bytes of `"{t}.{raw_body}"` with the shared secret.
 * Verification re-computes the MAC, requires lengths match exactly, and
 * uses `hash_equals` to defeat timing attacks.
 *
 * The method never throws on malformed input — it returns a tagged
 * {@see VerifyResult} so callers can map directly to HTTP responses.
 */
final class WebhookVerifier
{
    /**
     * @param string   $secret           Shared secret with the engine.
     * @param string   $signatureHeader  Raw value of the X-Vego-Signature header.
     * @param string   $body             Raw request body bytes — NOT a decoded array.
     * @param int      $tolerance        Replay window in seconds (default 300).
     * @param int|null $now              Override clock (Unix seconds) for testing.
     */
    public static function verify(
        string $secret,
        string $signatureHeader,
        string $body,
        int $tolerance = 300,
        ?int $now = null,
    ): VerifyResult {
        if ($signatureHeader === '') {
            return VerifyResult::fail('malformed');
        }

        $tsRaw = null;
        $v1Raw = null;

        foreach (explode(',', $signatureHeader) as $part) {
            $trimmed = trim($part);
            if ($trimmed === '') {
                continue;
            }
            $eq = strpos($trimmed, '=');
            if ($eq === false || $eq === 0) {
                // Tokens with no key=value form make the whole header malformed.
                return VerifyResult::fail('malformed');
            }
            $key = strtolower(trim(substr($trimmed, 0, $eq)));
            $value = trim(substr($trimmed, $eq + 1));
            if ($key === 't') {
                if ($tsRaw !== null) {
                    return VerifyResult::fail('malformed');
                }
                $tsRaw = $value;
            } elseif ($key === 'v1') {
                if ($v1Raw !== null) {
                    return VerifyResult::fail('malformed');
                }
                $v1Raw = strtolower($value);
            }
            // Unknown keys are tolerated for forward compatibility.
        }

        if ($tsRaw === null) {
            return VerifyResult::fail('missing_t');
        }
        if ($v1Raw === null || $v1Raw === '') {
            return VerifyResult::fail('missing_v1');
        }

        // Require the timestamp to parse as a pure integer (no trailing junk).
        if (!preg_match('/^-?\d+$/', $tsRaw)) {
            return VerifyResult::fail('malformed');
        }
        $ts = (int) $tsRaw;

        // SHA-256 hex digest must be exactly 64 lowercase hex chars.
        if (strlen($v1Raw) !== 64 || !ctype_xdigit($v1Raw)) {
            return VerifyResult::fail('malformed');
        }

        $clock = $now ?? time();
        if (abs($clock - $ts) > $tolerance) {
            return VerifyResult::fail('timestamp_skew');
        }

        $signed = $ts . '.' . $body;
        $expectedHex = hash_hmac('sha256', $signed, $secret);
        if (!is_string($expectedHex) || strlen($expectedHex) !== 64) {
            // hash_hmac returns false on unknown algos — defensive only.
            return VerifyResult::fail('malformed');
        }

        // hash_equals is timing-safe for equal-length strings; we already
        // enforced both sides are 64 hex chars.
        if (!hash_equals($expectedHex, $v1Raw)) {
            return VerifyResult::fail('bad_hmac');
        }
        return VerifyResult::ok();
    }
}
