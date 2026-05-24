<?php

declare(strict_types=1);

namespace Vego\Iot\Helpers;

/**
 * Cursor-pagination helper, powered by a native PHP generator.
 *
 *     foreach (Paginate::stream(fn ($cursor) =>
 *         $vego->devices()->listPage(['cursor' => $cursor])
 *     ) as $device) {
 *         // …
 *     }
 *
 * The callable receives the opaque cursor (null on the first page) and
 * must return an associative array shaped exactly like the engine
 * response: `['data' => [...], 'meta' => ['next_cursor' => string|null]]`.
 *
 * Mirrors the TypeScript SDK's `paginate()` / `collect()` pair so docs
 * and runbooks can refer to one mental model regardless of language.
 */
final class Paginate
{
    /**
     * @template T
     * @param callable(string|null): array{data: array<int, T>, meta: array{next_cursor: string|null}} $fetchPage
     * @return \Generator<int, T, mixed, void>
     */
    public static function stream(callable $fetchPage): \Generator
    {
        $cursor = null;
        $lastCursor = null;
        $firstPage = true;

        while (true) {
            $page = $fetchPage($cursor);
            $data = $page['data'] ?? [];
            foreach ($data as $item) {
                yield $item;
            }
            $next = $page['meta']['next_cursor'] ?? null;
            if ($next === null) {
                return;
            }
            if (!$firstPage && $next === $lastCursor) {
                throw new \RuntimeException(
                    'Paginate::stream: server returned the same next_cursor twice; refusing to loop',
                );
            }
            $lastCursor = $cursor;
            $cursor = $next;
            $firstPage = false;
        }
    }

    /**
     * Materialise the generator into an array. Pass `$max` to truncate.
     *
     * @template T
     * @param \Generator<int, T, mixed, void> $iter
     * @return array<int, T>
     */
    public static function collect(\Generator $iter, ?int $max = null): array
    {
        $out = [];
        foreach ($iter as $item) {
            $out[] = $item;
            if ($max !== null && count($out) >= $max) {
                break;
            }
        }
        return $out;
    }
}
