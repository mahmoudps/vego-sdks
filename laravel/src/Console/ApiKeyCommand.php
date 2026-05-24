<?php

declare(strict_types=1);

namespace Vego\Iot\Laravel\Console;

use Illuminate\Console\Command;
use Vego\Iot\VegoClient;
use Vego\Iot\VegoException;

/**
 *   php artisan vego:api-key list
 *   php artisan vego:api-key create --name=mobile-app --role=operator
 *   php artisan vego:api-key create --name=ci --scope=events:read --scope=simulators:write
 *   php artisan vego:api-key revoke <key-id>
 *   php artisan vego:api-key scopes
 *   php artisan vego:api-key roles
 *
 * Manages API keys from the shell so a Laravel app can provision its
 * own service credential without opening the Vego SPA. Requires the
 * acting principal to have an admin role.
 */
final class ApiKeyCommand extends Command
{
    protected $signature = 'vego:api-key
        {action : One of: list, create, revoke, scopes, roles}
        {id? : Key id (required for "revoke")}
        {--name= : Display name (for "create")}
        {--role= : Curated role preset name (viewer | operator | dispatcher | fleet_admin | super_admin)}
        {--scope=* : Extra scope grants, repeatable. Combined with --role if both are set.}
        {--expires= : ISO date for expiry (for "create"), e.g. 2027-01-01T00:00:00Z}';

    protected $description = 'Mint, list, or revoke Vego IoT API keys.';

    public function handle(VegoClient $vego): int
    {
        try {
            return match ((string) $this->argument('action')) {
                'list'   => $this->listKeys($vego),
                'create' => $this->createKey($vego),
                'revoke' => $this->revokeKey($vego),
                'scopes' => $this->listScopes($vego),
                'roles'  => $this->listRoles($vego),
                default  => $this->invalidAction('action must be one of: list, create, revoke, scopes, roles'),
            };
        } catch (VegoException $e) {
            $this->error("Vego API error {$e->status}: {$e->detail}");
            return self::FAILURE;
        }
    }

    private function listKeys(VegoClient $vego): int
    {
        $rows = $vego->admin()->apiKeys()->list();
        if (empty($rows)) {
            $this->info('No API keys configured.');
            return self::SUCCESS;
        }
        $this->table(
            ['id', 'name', 'role', 'prefix', 'scopes', 'last used', 'revoked'],
            array_map(fn ($r) => [
                $r['id'],
                $r['name'],
                $r['role'] ?? '—',
                $r['prefix'] ?? '—',
                implode(',', $r['scopes'] ?? []),
                $r['last_used_at'] ?? '—',
                $r['revoked_at'] ?? '',
            ], $rows),
        );
        return self::SUCCESS;
    }

    private function createKey(VegoClient $vego): int
    {
        $name = (string) ($this->option('name') ?: $this->ask('Key name'));
        $role = $this->option('role') ?: null;
        $scopes = array_values(array_filter((array) $this->option('scope')));
        if (!$role && empty($scopes)) {
            $role = (string) $this->ask(
                'Role preset (viewer / operator / dispatcher / fleet_admin / super_admin), or blank to pick scopes',
                'operator',
            );
            if ($role === '') {
                $role = null;
                $scopes = explode(',', (string) $this->ask(
                    'Scopes (comma-separated, e.g. events:read,commands:write)',
                ));
                $scopes = array_values(array_filter(array_map('trim', $scopes)));
            }
        }
        $expires = $this->option('expires') ?: null;
        $created = $vego->admin()->apiKeys()->create(
            name: $name,
            role: $role,
            scopes: $scopes,
            expiresAt: $expires,
        );
        $this->info('API key minted — copy this token NOW (it is shown only once):');
        $this->newLine();
        $this->line("  {$created['token']}");
        $this->newLine();
        $this->line("  id:      {$created['id']}");
        $this->line("  prefix:  {$created['prefix']}");
        $this->line("  role:    " . ($created['role'] ?? '—'));
        $this->line('  scopes:  ' . implode(', ', $created['scopes'] ?? []));
        return self::SUCCESS;
    }

    private function revokeKey(VegoClient $vego): int
    {
        $id = $this->argument('id') ?: $this->ask('Key id to revoke');
        $row = $vego->admin()->apiKeys()->revoke((string) $id);
        $this->info("Revoked: {$row['name']} ({$row['prefix']})");
        return self::SUCCESS;
    }

    private function listScopes(VegoClient $vego): int
    {
        $scopes = $vego->admin()->apiKeys()->scopes();
        $this->line(implode("\n", $scopes));
        return self::SUCCESS;
    }

    private function listRoles(VegoClient $vego): int
    {
        $rows = $vego->admin()->apiKeys()->roles();
        $this->table(
            ['key', 'label', 'scopes', 'description'],
            array_map(fn ($r) => [
                $r['key'],
                $r['label'],
                in_array('*', $r['scopes'] ?? [], true) ? '*' : implode(',', $r['scopes'] ?? []),
                $r['description'],
            ], $rows),
        );
        return self::SUCCESS;
    }

    private function invalidAction(string $msg): int
    {
        $this->error($msg);
        return self::FAILURE;
    }
}
