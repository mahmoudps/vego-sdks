<?php

declare(strict_types=1);

namespace Vego\Iot\Helpers;

use Vego\Iot\VegoException;

/**
 * Jittered exponential backoff for transient SDK failures.
 *
 *     $devices = Retry::call(fn () => $vego->devices()->list());
 *
 * Defaults: 5 attempts, 500 ms base, 30 s cap, full jitter. Retries on
 * VegoException with status >= 500 plus network-style failures (read
 * timeout, connection refused). Override `retry_on` for finer control.
 *
 * Mirrors the TypeScript SDK's `withRetry()`.
 */
final class Retry
{
    /**
     * @template T
     * @param callable(): T $fn
     * @param array{
     *     max_attempts?: int,
     *     base_ms?: int,
     *     cap_ms?: int,
     *     jitter?: 'full'|'equal'|'none',
     *     retry_on?: callable(\Throwable): bool,
     *     sleep?: callable(int): void,
     *     random?: callable(): float,
     * } $policy
     * @return T
     */
    public static function call(callable $fn, array $policy = []): mixed
    {
        $maxAttempts = $policy['max_attempts'] ?? 5;
        $baseMs = $policy['base_ms'] ?? 500;
        $capMs = $policy['cap_ms'] ?? 30_000;
        $jitter = $policy['jitter'] ?? 'full';
        $retryOn = $policy['retry_on'] ?? [self::class, 'defaultRetryOn'];
        $sleep = $policy['sleep'] ?? static function (int $ms): void {
            usleep($ms * 1000);
        };
        $random = $policy['random'] ?? static fn (): float => mt_rand() / mt_getrandmax();

        $attempt = 0;
        while (true) {
            $attempt++;
            try {
                return $fn();
            } catch (\Throwable $err) {
                $lastAttempt = $attempt >= $maxAttempts;
                if ($lastAttempt || !$retryOn($err)) {
                    throw $err;
                }
                $delay = self::computeBackoff($attempt, $baseMs, $capMs, $jitter, $random);
                $sleep((int) $delay);
            }
        }
    }

    public static function computeBackoff(
        int $attempt,
        int $baseMs,
        int $capMs,
        string $jitter,
        callable $random,
    ): float {
        $raw = min($capMs, $baseMs * (2 ** ($attempt - 1)));
        return match ($jitter) {
            'none' => (float) $raw,
            'equal' => $raw / 2 + $random() * ($raw / 2),
            default => $random() * $raw, // 'full'
        };
    }

    public static function defaultRetryOn(\Throwable $err): bool
    {
        if ($err instanceof VegoException) {
            // Status 0 = connection error in our client; status >= 500 = upstream.
            return $err->status === 0 || $err->status >= 500;
        }
        // Guzzle's transfer-level failures bubble up as ConnectException —
        // those reach us here when a caller uses Retry::call() around a
        // raw Guzzle request rather than the wrapped VegoClient.
        $name = get_class($err);
        if (str_contains($name, 'ConnectException')
            || str_contains($name, 'RequestException')
            || str_contains($name, 'TransferException')) {
            return true;
        }
        return false;
    }
}
