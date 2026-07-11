<?php

namespace App\Services;

use Illuminate\Database\Connection;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use PDO;
use RuntimeException;

/**
 * Builds a dynamic MySQL connection from user-supplied credentials that are
 * carried between requests inside an encrypted token (the X-Connection header).
 *
 * Nothing is persisted server-side: the token is the source of truth and is
 * decrypted on every request, used to configure the "dynamic" connection, then
 * the connection is purged so requests never leak into one another.
 */
class ConnectionManager
{
    public const CONNECTION_NAME = 'dynamic';

    /** @var array<string,mixed>|null */
    protected ?array $credentials = null;

    /**
     * Encrypt a set of credentials into an opaque token for the client.
     *
     * @param  array{host:string,port:int,username:string,password:string,database?:string|null}  $credentials
     */
    public static function issueToken(array $credentials): string
    {
        return Crypt::encryptString(json_encode($credentials));
    }

    /**
     * Decode an encrypted token back into a credentials array.
     *
     * @return array<string,mixed>
     */
    public static function decodeToken(string $token): array
    {
        try {
            $data = json_decode(Crypt::decryptString($token), true, 512, JSON_THROW_ON_ERROR);
        } catch (\Throwable $e) {
            throw new RuntimeException('Invalid or expired connection token.');
        }

        if (! is_array($data) || ! isset($data['host'], $data['username'])) {
            throw new RuntimeException('Malformed connection token.');
        }

        return $data;
    }

    /**
     * Load credentials from an encrypted token for use in this request.
     */
    public function useToken(string $token): static
    {
        $this->credentials = static::decodeToken($token);

        return $this;
    }

    /**
     * @param  array<string,mixed>  $credentials
     */
    public function useCredentials(array $credentials): static
    {
        $this->credentials = $credentials;

        return $this;
    }

    /**
     * Configure and return the dynamic connection, optionally targeting a
     * specific database (defaults to the one embedded in the credentials).
     */
    public function connection(?string $database = null): Connection
    {
        if ($this->credentials === null) {
            throw new RuntimeException('No connection credentials loaded.');
        }

        $database = $database ?? ($this->credentials['database'] ?? '');

        Config::set('database.connections.'.self::CONNECTION_NAME, [
            'driver' => 'mysql',
            'host' => $this->credentials['host'],
            'port' => (int) ($this->credentials['port'] ?? 3306),
            'database' => $database ?? '',
            'username' => $this->credentials['username'],
            'password' => $this->credentials['password'] ?? '',
            'charset' => 'utf8mb4',
            'collation' => 'utf8mb4_unicode_ci',
            'prefix' => '',
            'strict' => false,
            'options' => [
                PDO::ATTR_EMULATE_PREPARES => false,
                PDO::ATTR_TIMEOUT => 10,
            ],
        ]);

        // Drop any pooled PDO from a previous request/database so we always
        // reconnect with the freshly-set config.
        DB::purge(self::CONNECTION_NAME);

        return DB::connection(self::CONNECTION_NAME);
    }

    /**
     * Test the credentials by opening a connection and running SELECT 1.
     */
    public function test(): void
    {
        $this->connection()->select('SELECT 1');
    }

    /**
     * Quote a MySQL identifier (database/table/column) with backticks.
     */
    public static function quoteIdentifier(string $identifier): string
    {
        return '`'.str_replace('`', '``', $identifier).'`';
    }

    /**
     * @return array<string,mixed>|null
     */
    public function credentials(): ?array
    {
        return $this->credentials;
    }
}
