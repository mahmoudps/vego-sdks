<?php

declare(strict_types=1);

namespace Vego\Iot;

use Ratchet\Client\Connector as PawlConnector;
use React\EventLoop\Loop;

/**
 * WebSocket event stream — auto-reconnects with exponential backoff and
 * invokes a user callback for each decoded event.
 *
 * Requires the optional ``ratchet/pawl`` dependency (suggested in
 * composer.json). For a polling fallback that needs no extra dep, use
 * ``$client->events()->query(['since' => ...])`` on a timer.
 *
 *   use Vego\Iot\{VegoClient, Stream};
 *   $vego = new VegoClient(['base_url' => '...']);
 *   $vego->auth()->login('admin@vego.sa', $pw);
 *   $stream = new Stream($vego, ['kinds' => ['location','alarm']]);
 *   $stream->on(function (array $ev) {
 *       error_log("{$ev['kind']} from {$ev['device_id']}");
 *   });
 *   $stream->run();  // blocks; call ->close() from a signal handler to stop
 */
final class Stream
{
    /** @var list<callable(array<string,mixed>):void> */
    private array $listeners = [];
    /** @var array{kinds?:list<string>, device_id?:string, max_attempts?:int, backoff_ms?:int} */
    private array $opts;
    private int $attempt = 0;
    private bool $closed = false;

    /** @param array{kinds?:list<string>, device_id?:string, max_attempts?:int, backoff_ms?:int} $opts */
    public function __construct(
        private readonly VegoClient $client,
        array $opts = [],
    ) {
        if (!class_exists(PawlConnector::class)) {
            throw new \RuntimeException(
                'Vego\\Iot\\Stream requires ratchet/pawl — install with `composer require ratchet/pawl`.',
            );
        }
        $this->opts = $opts;
    }

    /** @param callable(array<string,mixed>):void $cb */
    public function on(callable $cb): void
    {
        $this->listeners[] = $cb;
    }

    public function run(): void
    {
        if ($this->client->token() === null) {
            throw new \RuntimeException('Stream::run: not authenticated — call $client->auth()->login() first');
        }
        $this->connect();
        Loop::run();
    }

    public function close(): void
    {
        $this->closed = true;
        Loop::stop();
    }

    private function connect(): void
    {
        if ($this->closed) {
            return;
        }
        $this->attempt++;
        $connector = new PawlConnector(Loop::get());
        $url = $this->buildUrl();
        $connector($url)->then(
            function ($conn) {
                $this->attempt = 0;
                $conn->on('message', function ($msg) {
                    $payload = json_decode((string) $msg, true);
                    if (!is_array($payload)) {
                        return;
                    }
                    foreach ($this->listeners as $l) {
                        $l($payload);
                    }
                });
                $conn->on('close', fn () => $this->scheduleReconnect());
            },
            fn ($e) => $this->scheduleReconnect((string) $e->getMessage()),
        );
    }

    private function scheduleReconnect(string $reason = ''): void
    {
        if ($this->closed) {
            return;
        }
        $max = $this->opts['max_attempts'] ?? PHP_INT_MAX;
        if ($this->attempt >= $max) {
            $this->closed = true;
            Loop::stop();
            return;
        }
        $base = (int) ($this->opts['backoff_ms'] ?? 1_000);
        $delay = min(30_000, $base * (2 ** ($this->attempt - 1)));
        Loop::addTimer($delay / 1000, fn () => $this->connect());
        if ($reason !== '') {
            error_log("[Vego\\Iot\\Stream] reconnect in {$delay}ms (reason: {$reason})");
        }
    }

    private function buildUrl(): string
    {
        $wsBase = preg_replace('#^http#', 'ws', $this->client->baseUrl);
        $qs = http_build_query(array_filter([
            'token' => $this->client->token(),
            'kinds' => isset($this->opts['kinds']) ? implode(',', $this->opts['kinds']) : null,
            'device_id' => $this->opts['device_id'] ?? null,
        ], fn ($v) => $v !== null));
        return $wsBase . '/ws?' . $qs;
    }
}
