<?php

declare(strict_types=1);

namespace Vego\Iot\Resources;

use Vego\Iot\VegoClient;

final class AuthResource
{
    public function __construct(private readonly VegoClient $client) {}

    /**
     * Exchange email + password for a JWT bearer token. Caches the token
     * on the client so subsequent calls are authenticated.
     *
     * @return array{access_token: string, role: string, email: string}
     */
    public function login(string $email, string $password, bool $persist = true): array
    {
        /** @var array{access_token: string, role: string, email: string} $session */
        $session = $this->client->request('POST', '/api/v1/auth/login', [
            'body' => ['email' => $email, 'password' => $password],
        ]);
        if ($persist) {
            $this->client->setToken($session['access_token']);
        }
        return $session;
    }

    /** @return array<string,mixed> */
    public function me(): array
    {
        /** @var array<string,mixed> $u */
        $u = $this->client->request('GET', '/api/v1/auth/me');
        return $u;
    }

    public function logout(): void
    {
        $this->client->setToken(null);
    }
}
