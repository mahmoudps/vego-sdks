<?php

return [
    /*
    |--------------------------------------------------------------------------
    | Engine base URL
    |--------------------------------------------------------------------------
    | Full HTTPS URL of the Vego IoT Engine, no trailing slash. The SDK
    | appends "/api/v1/..." paths to this. WebSocket URLs are derived by
    | rewriting "http" → "ws" on this same base.
    */
    'base_url' => env('VEGO_IOT_BASE_URL', 'https://app.iot.vego.sa'),

    /*
    |--------------------------------------------------------------------------
    | Static token (optional)
    |--------------------------------------------------------------------------
    | For headless / server-to-server use, set a pre-issued JWT here.
    | When empty, the application is expected to call Vego::auth()->login()
    | at request time (typically via a console command) and the token will
    | be cached for the lifetime of the container.
    */
    'token' => env('VEGO_IOT_TOKEN'),

    /*
    |--------------------------------------------------------------------------
    | API key (optional, mutually exclusive with `token`)
    |--------------------------------------------------------------------------
    | Long-lived bearer credential minted in the engine's Settings →
    | API keys panel. Recommended for service-to-service integrations
    | (Laravel ↔ engine) because it carries explicit scopes and is
    | revocable from the SPA without restarting Laravel.
    |
    | The full token (prefix `vego_iot_…`) is visible only at creation
    | time — copy it into VEGO_IOT_API_KEY then.
    */
    'api_key' => env('VEGO_IOT_API_KEY'),

    /*
    |--------------------------------------------------------------------------
    | HTTP timeout (seconds)
    |--------------------------------------------------------------------------
    */
    'timeout' => env('VEGO_IOT_TIMEOUT', 15),

    /*
    |--------------------------------------------------------------------------
    | Event broadcasting bridge
    |--------------------------------------------------------------------------
    | When true, the package's Artisan command `vego:listen` opens a
    | WebSocket connection to the engine and re-broadcasts every event on
    | a Laravel channel (default: "vego.events"). Pair with Reverb,
    | Pusher, or Soketi for the client side.
    */
    'broadcast' => [
        'enabled' => env('VEGO_IOT_BROADCAST', false),
        'channel' => env('VEGO_IOT_BROADCAST_CHANNEL', 'vego.events'),
        // Filter what gets rebroadcast — null = everything.
        'kinds'   => null,
    ],

    /*
    |--------------------------------------------------------------------------
    | WebSocket stream transport
    |--------------------------------------------------------------------------
    | Optional DNS resolver IP for ReactPHP/Pawl. Leave null on Linux/macOS.
    | On Windows hosts where system DNS discovery is unavailable, set this to
    | a trusted resolver such as your internal DNS or 1.1.1.1.
    */
    'stream' => [
        'dns' => env('VEGO_IOT_WS_DNS'),
    ],

    /*
    |--------------------------------------------------------------------------
    | Inbound webhook receiver
    |--------------------------------------------------------------------------
    | The engine signs outbound webhooks with HMAC-SHA256 over the body and
    | a Unix timestamp. Set `secret` to the same shared secret you gave
    | the engine on the webhook subscription, and the package will:
    |
    |   1. expose a POST route at `path` (default `/vego/webhook`)
    |   2. verify the `X-Vego-Signature` header via `VerifyVegoSignature`
    |      middleware (401 on bad / stale signatures, 400 on bad body)
    |   3. dispatch a Laravel event for every successfully-verified delivery
    |      — `VegoIotEvent` for the generic shape, plus a `DeviceEvent`
    |      subclass for any kind beginning with `device.`
    |
    | Set `path` to null or empty to disable the route entirely.
    */
    'webhook' => [
        'path'      => env('VEGO_IOT_WEBHOOK_PATH', '/vego/webhook'),
        'secret'    => env('VEGO_IOT_WEBHOOK_SECRET'),
        'tolerance' => (int) env('VEGO_IOT_WEBHOOK_TOLERANCE', 300),
        // HTTP middleware groups applied to the route. The signature
        // verifier is always prepended automatically.
        'middleware' => ['api'],
    ],
];
