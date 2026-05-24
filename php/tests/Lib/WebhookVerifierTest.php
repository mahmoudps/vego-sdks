<?php

declare(strict_types=1);

namespace Vego\Iot\Tests\Lib;

use PHPUnit\Framework\TestCase;
use Vego\Iot\Lib\VerifyResult;
use Vego\Iot\Lib\WebhookVerifier;

/**
 * Covers RFC-VEGO-IOT-001 §14 — webhook signature verification.
 *
 * The signed-string format must match the engine exactly:
 *   HMAC_SHA256(secret, "{t}.{raw_body}") → lowercase hex
 *   Header: "X-Vego-Signature: t=<t>, v1=<hex>"
 */
final class WebhookVerifierTest extends TestCase
{
    private const SECRET = 's3cret-shared-with-engine';
    private const NOW = 1715432100;
    private const BODY =
        '{"id":"evt_abc123","kind":"device.location","payload":{"lat":24.7,"lon":46.6}}';

    private static function sign(int $ts, string $body, string $secret = self::SECRET): string
    {
        $mac = hash_hmac('sha256', $ts . '.' . $body, $secret);
        return sprintf('t=%d, v1=%s', $ts, $mac);
    }

    public function testHappyPathAcceptsFreshlySignedPayload(): void
    {
        $r = WebhookVerifier::verify(
            self::SECRET,
            self::sign(self::NOW, self::BODY),
            self::BODY,
            300,
            self::NOW,
        );
        $this->assertInstanceOf(VerifyResult::class, $r);
        $this->assertTrue($r->valid);
        $this->assertNull($r->reason);
    }

    public function testReplayProtectionRejectsStaleTimestamp(): void
    {
        // 10 minutes ago, default tolerance is 300s.
        $stale = self::NOW - 600;
        $r = WebhookVerifier::verify(
            self::SECRET,
            self::sign($stale, self::BODY),
            self::BODY,
            300,
            self::NOW,
        );
        $this->assertFalse($r->valid);
        $this->assertSame('timestamp_skew', $r->reason);
    }

    public function testWrongSecretYieldsBadHmac(): void
    {
        $r = WebhookVerifier::verify(
            self::SECRET,
            self::sign(self::NOW, self::BODY, 'other-secret'),
            self::BODY,
            300,
            self::NOW,
        );
        $this->assertFalse($r->valid);
        $this->assertSame('bad_hmac', $r->reason);
    }

    public function testMalformedHeaderDoesNotThrow(): void
    {
        $r = WebhookVerifier::verify(
            self::SECRET,
            'this is not a signature header',
            self::BODY,
            300,
            self::NOW,
        );
        $this->assertFalse($r->valid);
        $this->assertSame('malformed', $r->reason);
    }

    public function testMissingV1Token(): void
    {
        $r = WebhookVerifier::verify(
            self::SECRET,
            sprintf('t=%d', self::NOW),
            self::BODY,
            300,
            self::NOW,
        );
        $this->assertFalse($r->valid);
        $this->assertSame('missing_v1', $r->reason);
    }

    public function testMissingTToken(): void
    {
        $fakeHex = str_repeat('0', 64);
        $r = WebhookVerifier::verify(
            self::SECRET,
            sprintf('v1=%s', $fakeHex),
            self::BODY,
            300,
            self::NOW,
        );
        $this->assertFalse($r->valid);
        $this->assertSame('missing_t', $r->reason);
    }

    public function testUppercaseHexIsAcceptedCaseInsensitively(): void
    {
        $header = strtoupper(self::sign(self::NOW, self::BODY));
        $r = WebhookVerifier::verify(
            self::SECRET,
            $header,
            self::BODY,
            300,
            self::NOW,
        );
        $this->assertTrue($r->valid);
    }

    public function testCustomToleranceWindow(): void
    {
        $ts = self::NOW - 30;
        $tight = WebhookVerifier::verify(
            self::SECRET,
            self::sign($ts, self::BODY),
            self::BODY,
            10,
            self::NOW,
        );
        $this->assertSame('timestamp_skew', $tight->reason);

        $loose = WebhookVerifier::verify(
            self::SECRET,
            self::sign($ts, self::BODY),
            self::BODY,
            60,
            self::NOW,
        );
        $this->assertTrue($loose->valid);
    }
}
