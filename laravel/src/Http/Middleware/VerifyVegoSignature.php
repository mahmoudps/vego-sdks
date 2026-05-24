<?php

declare(strict_types=1);

namespace Vego\Iot\Laravel\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;
use Vego\Iot\Lib\WebhookVerifier;

/**
 * Verifies the inbound `X-Vego-Signature` header against the raw request
 * body using the shared secret in `config('vego-iot.webhook.secret')`.
 *
 *   - 401 with `{detail: "<reason>"}` on bad signature / wrong secret /
 *     malformed header / replay (timestamp outside tolerance).
 *   - 500 if no secret is configured — fail closed rather than silently
 *     accepting unsigned webhooks in production.
 *
 * On success the request continues to the controller. The middleware
 * delegates the actual HMAC math to {@see WebhookVerifier} (PHP SDK) so
 * the algorithm stays in lockstep with the engine + every other SDK.
 */
final class VerifyVegoSignature
{
    public function handle(Request $request, Closure $next): Response
    {
        $secret = (string) config('vego-iot.webhook.secret', '');
        if ($secret === '') {
            return response()->json(
                ['detail' => 'vego-iot.webhook.secret is not configured'],
                500,
            );
        }

        $tolerance = (int) config('vego-iot.webhook.tolerance', 300);
        $header = (string) ($request->header('X-Vego-Signature') ?? '');
        $body = (string) $request->getContent();

        $result = WebhookVerifier::verify(
            secret: $secret,
            signatureHeader: $header,
            body: $body,
            tolerance: $tolerance,
        );

        if (!$result->valid) {
            return response()->json(
                ['detail' => $result->reason ?? 'invalid_signature'],
                401,
            );
        }

        return $next($request);
    }
}
