<?php

declare(strict_types=1);

namespace Vego\Iot;

/**
 * Raised on every non-2xx response from the Vego IoT Engine. The HTTP
 * status code and the parsed error body are exposed so callers can
 * branch on auth failures (401) vs. validation errors (422) vs.
 * downstream device failures (502).
 */
final class VegoException extends \RuntimeException
{
    public function __construct(
        public readonly int $status,
        public readonly string $detail,
        public readonly mixed $body = null,
    ) {
        parent::__construct(sprintf('Vego API error %d: %s', $status, $detail));
    }
}
