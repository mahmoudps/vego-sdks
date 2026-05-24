<?php

declare(strict_types=1);

namespace Vego\Iot\Laravel\Tests;

use Illuminate\Http\Request;
use Orchestra\Testbench\TestCase;
use Symfony\Component\HttpFoundation\Response;
use Vego\Iot\Laravel\Http\Middleware\VerifyVegoSignature;
use Vego\Iot\Laravel\VegoIotServiceProvider;

/**
 * Unit tests for the signature-verifier middleware in isolation —
 * exercises each branch of the underlying WebhookVerifier (missing
 * header, missing secret, malformed value, stale timestamp, valid
 * signature) without going through the HTTP kernel.
 */
final class WebhookSignatureMiddlewareTest extends TestCase
{
    private const SECRET = 'middleware-shared-secret';

    /**
     * @return array<class-string>
     */
    protected function getPackageProviders($app): array
    {
        return [VegoIotServiceProvider::class];
    }

    protected function defineEnvironment($app): void
    {
        $app['config']->set('vego-iot.base_url', 'https://example.invalid');
        $app['config']->set('vego-iot.webhook.secret', self::SECRET);
        $app['config']->set('vego-iot.webhook.tolerance', 300);
    }

    public function test_valid_signature_passes_through(): void
    {
        $body = json_encode(['kind' => 'device.online']);
        $request = $this->makeRequest($body, $this->sign($body));

        $response = (new VerifyVegoSignature())->handle($request, function (Request $r) {
            return response('inner', 200);
        });

        $this->assertSame(200, $response->getStatusCode());
        $this->assertSame('inner', $response->getContent());
    }

    public function test_missing_header_returns_401(): void
    {
        $req = $this->makeRequest('{"k":1}', null);
        $resp = (new VerifyVegoSignature())->handle($req, $this->passthrough());
        $this->assertSame(401, $resp->getStatusCode());
    }

    public function test_missing_secret_returns_500(): void
    {
        config()->set('vego-iot.webhook.secret', '');
        $req = $this->makeRequest('{}', 't=1, v1=' . str_repeat('a', 64));
        $resp = (new VerifyVegoSignature())->handle($req, $this->passthrough());
        $this->assertSame(500, $resp->getStatusCode());
    }

    public function test_bad_hmac_returns_401_with_reason(): void
    {
        $body = '{"kind":"device.online"}';
        $bad = 't=' . time() . ', v1=' . str_repeat('f', 64);
        $req = $this->makeRequest($body, $bad);
        $resp = (new VerifyVegoSignature())->handle($req, $this->passthrough());
        $this->assertSame(401, $resp->getStatusCode());
        $body = (array) json_decode((string) $resp->getContent(), true);
        $this->assertSame('bad_hmac', $body['detail'] ?? null);
    }

    public function test_stale_timestamp_returns_401_with_skew_reason(): void
    {
        $body = '{"kind":"device.online"}';
        $oldTs = time() - 3600;       // 1h in the past, well past tolerance.
        $mac = hash_hmac('sha256', $oldTs . '.' . $body, self::SECRET);
        $req = $this->makeRequest($body, 't=' . $oldTs . ', v1=' . $mac);

        $resp = (new VerifyVegoSignature())->handle($req, $this->passthrough());
        $this->assertSame(401, $resp->getStatusCode());
        $payload = (array) json_decode((string) $resp->getContent(), true);
        $this->assertSame('timestamp_skew', $payload['detail'] ?? null);
    }

    public function test_malformed_header_returns_401(): void
    {
        $req = $this->makeRequest('{}', 'garbage-without-equals');
        $resp = (new VerifyVegoSignature())->handle($req, $this->passthrough());
        $this->assertSame(401, $resp->getStatusCode());
    }

    private function makeRequest(string $body, ?string $signatureHeader): Request
    {
        $server = ['CONTENT_TYPE' => 'application/json'];
        $request = Request::create('/vego/webhook', 'POST', [], [], [], $server, $body);
        if ($signatureHeader !== null) {
            $request->headers->set('X-Vego-Signature', $signatureHeader);
        }
        return $request;
    }

    private function sign(string $body, ?int $ts = null): string
    {
        $ts ??= time();
        $mac = hash_hmac('sha256', $ts . '.' . $body, self::SECRET);
        return 't=' . $ts . ', v1=' . $mac;
    }

    private function passthrough(): \Closure
    {
        return fn (Request $r): Response => response('ok', 200);
    }
}
