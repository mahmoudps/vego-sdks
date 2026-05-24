<?php

declare(strict_types=1);

namespace Vego\Iot;

use Ratchet\Client\Connector as PawlConnector;
use React\EventLoop\Loop;
use React\Socket\Connector as ReactConnector;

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
    /** @var array{kinds?:list<string>, device_id?:string, max_attempts?:int, backoff_ms?:int, dns?:string} */
    private array $opts;
    private int $attempt = 0;
    private bool $closed = false;

    /** @param array{kinds?:list<string>, device_id?:string, max_attempts?:int, backoff_ms?:int, dns?:string} $opts */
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

    /**
     * Subscribe to durable Device Twin reported-state patches. Frames have
     * `kind=device_twin.reported.patch` and carry `device_twin`, matching the
     * REST twin payload. Pass `device_id` to restrict to one device.
     *
     * @param array{device_id?:string, max_attempts?:int, backoff_ms?:int, dns?:string} $opts
     */
    public static function twin(VegoClient $client, array $opts = []): self
    {
        return new self($client, [...$opts, 'kinds' => ['device_twin.reported.patch']]);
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
        $socketOptions = ['timeout' => 20];
        if (!empty($this->opts['dns'])) {
            $socketOptions['dns'] = (string) $this->opts['dns'];
        }
        $connector = new PawlConnector(
            Loop::get(),
            new ReactConnector($socketOptions, Loop::get()),
        );
        $url = $this->buildUrl();
        $connector($url, [], [
            'Authorization' => 'Bearer ' . $this->client->token(),
        ])->then(
            function ($conn) {
                $this->attempt = 0;
                $conn->on('message', function ($msg) {
                    $payload = json_decode((string) $msg, true);
                    if (!is_array($payload)) {
                        return;
                    }
                    if (!$this->matchesFilter($payload)) {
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
        $kinds = $this->opts['kinds'] ?? [];
        $qs = http_build_query(array_filter([
            'subscribe' => count($kinds) === 1 ? $kinds[0] : null,
        ], fn ($v) => $v !== null));
        return $wsBase . '/ws' . ($qs !== '' ? '?' . $qs : '');
    }

    /** @param array<string,mixed> $payload */
    private function matchesFilter(array $payload): bool
    {
        $kinds = $this->opts['kinds'] ?? [];
        if ($kinds !== [] && !in_array((string) ($payload['kind'] ?? ''), $kinds, true)) {
            return false;
        }
        if (!empty($this->opts['device_id'])
            && (string) ($payload['device_id'] ?? '') !== (string) $this->opts['device_id']) {
            return false;
        }
        return true;
    }
}
