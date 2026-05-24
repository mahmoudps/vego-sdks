<?php

declare(strict_types=1);

namespace Vego\Iot\Tests\Helpers;

use PHPUnit\Framework\TestCase;
use Vego\Iot\Helpers\Webhook;
use Vego\Iot\Helpers\WebhookVerificationException;

final class WebhookTest extends TestCase
{
    private const SECRET = 'sdk-webhook-secret';
    private const NOW = 1715432100;
    private const BODY = '{"kind":"location","payload":{"device_id":"dev-1"}}';

    public function testVerifyReturnsDecodedPayload(): void
    {
        $payload = Webhook::verify(
            ['X-Vego-Signature' => self::signature(self::NOW)],
            self::BODY,
            self::SECRET,
            300,
            self::NOW,
        );

        $this->assertSame('location', $payload['kind']);
    }

    public function testUppercaseSignatureKeysAreAccepted(): void
    {
        $header = strtoupper(self::signature(self::NOW));
        $payload = Webhook::verify(
            ['X-Vego-Signature' => $header],
            self::BODY,
            self::SECRET,
            300,
            self::NOW,
        );

        $this->assertSame('location', $payload['kind']);
    }

    public function testVerificationExceptionExposesReasonWithoutConflictingWithExceptionCode(): void
    {
        try {
            Webhook::verify(
                ['X-Vego-Signature' => 'invalid'],
                self::BODY,
                self::SECRET,
                300,
                self::NOW,
            );
            $this->fail('Expected webhook verification to fail');
        } catch (WebhookVerificationException $e) {
            $this->assertSame('missing', $e->reason);
            $this->assertSame(0, $e->getCode());
        }
    }

    private static function signature(int $ts): string
    {
        return sprintf(
            't=%d, v1=%s',
            $ts,
            hash_hmac('sha256', $ts . '.' . self::BODY, self::SECRET),
        );
    }
}
