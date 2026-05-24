<?php

declare(strict_types=1);

namespace Vego\Iot\Laravel\Http\Controllers;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Event;
use Vego\Iot\Laravel\Events\DeviceEvent;
use Vego\Iot\Laravel\Events\VegoIotEvent;

/**
 * Receives signed webhook deliveries from the Vego IoT Engine.
 *
 * The HTTP signature itself is validated by the
 * {@see \Vego\Iot\Laravel\Http\Middleware\VerifyVegoSignature} middleware
 * (prepended in the service provider), so by the time this controller
 * runs the request body is trusted. The controller's only job is to
 * (a) decode the JSON, (b) dispatch a typed Laravel event so application
 * code can react via the normal `EventServiceProvider`, and (c) respond
 * with 204 No Content so the engine's retry queue clears.
 *
 * Two events are dispatched per delivery:
 *
 *   - {@see VegoIotEvent}  — always, for every kind
 *   - {@see DeviceEvent}   — additionally, for device-scoped kinds
 *
 * Listeners can subscribe to either; the base class is best for catch-all
 * logging / analytics, the subclass for device-scoped business logic
 * including Device Twin reported-state patches.
 */
final class VegoWebhookController
{
    public function handle(Request $request): JsonResponse
    {
        $raw = (string) $request->getContent();
        if ($raw === '') {
            return response()->json(['detail' => 'empty_body'], 400);
        }

        try {
            $payload = json_decode($raw, true, flags: JSON_THROW_ON_ERROR);
        } catch (\JsonException $e) {
            return response()->json(
                ['detail' => 'malformed_json: ' . $e->getMessage()],
                400,
            );
        }

        if (!is_array($payload)) {
            return response()->json(['detail' => 'expected_json_object'], 400);
        }

        $kind = isset($payload['kind']) && is_string($payload['kind'])
            ? $payload['kind']
            : 'unknown';

        // Always fan into the Laravel event bus. The base event covers the
        // catch-all case; the typed subclass fires when the kind matches a
        // family we have a dedicated class for.
        Event::dispatch(new VegoIotEvent($kind, $payload));
        if (str_starts_with($kind, 'device.') || str_starts_with($kind, 'device_twin.')) {
            Event::dispatch(new DeviceEvent($kind, $payload));
        }

        // Also fan into the string-named channel used by the WebSocket
        // listen command so applications can register a single listener
        // for "vego.iot.<kind>" regardless of delivery transport.
        Event::dispatch('vego.iot.' . $kind, [$payload]);

        return response()->json(null, 204);
    }
}
