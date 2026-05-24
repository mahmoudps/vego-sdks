<?php

declare(strict_types=1);

namespace Vego\Iot\Helpers;

/**
 * Webhook signature verifier.
 *
 * Mirrors the TypeScript SDK's helper: the engine signs outbound webhook
 * payloads with HMAC-SHA256 over `"{unix_seconds}.{raw_body}"` and emits
 * the result as `X-Vego-Signature: t=<unix>, v1=<hex_hmac_sha256>`.
 *
 *   $event = Webhook::verify(
 *       $request->headers->all(),
 *       $request->getContent(),
 *       config('services.vego.webhook_secret'),
 *   );
 *
 * Throws `WebhookVerificationException` on missing / stale / forged
 * signatures. The `code` property on the exception lets callers branch
 * (return 401 vs. 400 vs. 408).
 */
final class Webhook
{
    /**
     * Verify the signature and return the decoded JSON event body.
     *
     * @param array<string, string|array<int, string>> $headers
     *        Header bag — values may be strings or single-element arrays
     *        (as Symfony / Laravel typically expose them).
     * @return array<string, mixed>
     * @throws WebhookVerificationException
     */
    public static function verify(
        array $headers,
        string $rawBody,
        string $secret,
        int $toleranceSeconds = 300,
        ?int $nowOverride = null,
    ): array {
        $header = self::pickHeader($headers, 'x-vego-signature');
        if ($header === null) {
            throw new WebhookVerificationException(
                'missing',
                'X-Vego-Signature header is missing',
            );
        }

        $ts = null;
        $provided = null;
        foreach (explode(',', $header) as $part) {
            $part = trim($part);
            if ($part === '' || !str_contains($part, '=')) {
                continue;
            }
            [$k, $v] = explode('=', $part, 2);
            $k = strtolower(trim($k));
            $v = trim($v);
            if ($k === 't') {
                $ts = filter_var($v, FILTER_VALIDATE_INT);
                $ts = $ts === false ? null : $ts;
            } elseif ($k === 'v1') {
                $provided = strtolower($v);
            }
        }

        if ($ts === null || $provided === null || $provided === '') {
            throw new WebhookVerificationException(
                'missing',
                'X-Vego-Signature header is malformed (need t=… and v1=…)',
            );
        }

        $now = $nowOverride ?? time();
        if (abs($now - $ts) > $toleranceSeconds) {
            throw new WebhookVerificationException(
                'stale',
                sprintf(
                    'Webhook timestamp %d outside +/-%ds of %d',
                    $ts,
                    $toleranceSeconds,
                    $now,
                ),
            );
        }

        $expected = hash_hmac('sha256', $ts . '.' . $rawBody, $secret);
        if (!hash_equals($expected, $provided)) {
            throw new WebhookVerificationException(
                'bad_signature',
                'HMAC signature does not match expected value',
            );
        }

        try {
            /** @var array<string, mixed> $decoded */
            $decoded = json_decode($rawBody, true, flags: JSON_THROW_ON_ERROR);
        } catch (\JsonException $e) {
            throw new WebhookVerificationException(
                'bad_signature',
                'Webhook body is not valid JSON: ' . $e->getMessage(),
            );
        }

        if (!is_array($decoded)) {
            throw new WebhookVerificationException(
                'bad_signature',
                'Webhook body is not a JSON object',
            );
        }
        return $decoded;
    }

    /**
     * @param array<string, string|array<int, string>> $headers
     */
    private static function pickHeader(array $headers, string $name): ?string
    {
        $target = strtolower($name);
        foreach ($headers as $k => $v) {
            if (strtolower((string) $k) !== $target) {
                continue;
            }
            if (is_array($v)) {
                return isset($v[0]) ? (string) $v[0] : null;
            }
            return (string) $v;
        }
        return null;
    }
}

/**
 * Raised when a webhook signature fails verification. The `reason` is one
 * of: `missing`, `stale`, `bad_signature` — same vocabulary the TS SDK
 * uses, so docs / runbooks can refer to one set of error names.
 */
final class WebhookVerificationException extends \RuntimeException
{
    public function __construct(
        public readonly string $reason,
        string $message,
    ) {
        parent::__construct($message);
    }
}
