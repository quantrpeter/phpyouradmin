<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\ConnectionManager;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class UserController extends Controller
{
    /**
     * Global privileges that may be granted on *.*. User-supplied privileges are
     * checked against this allow-list because they cannot be parameter-bound and
     * are interpolated directly into the GRANT statement.
     */
    private const GLOBAL_PRIVILEGES = [
        'ALL PRIVILEGES', 'ALTER', 'ALTER ROUTINE', 'CREATE', 'CREATE ROLE',
        'CREATE ROUTINE', 'CREATE TABLESPACE', 'CREATE TEMPORARY TABLES',
        'CREATE USER', 'CREATE VIEW', 'DELETE', 'DROP', 'DROP ROLE', 'EVENT',
        'EXECUTE', 'FILE', 'GRANT OPTION', 'INDEX', 'INSERT', 'LOCK TABLES',
        'PROCESS', 'REFERENCES', 'RELOAD', 'REPLICATION CLIENT',
        'REPLICATION SLAVE', 'SELECT', 'SHOW DATABASES', 'SHOW VIEW',
        'SHUTDOWN', 'SUPER', 'TRIGGER', 'UPDATE', 'USAGE',
    ];

    /**
     * Database-level privileges, mapped to their column in mysql.db. Keys are
     * the only values accepted for database-specific GRANT statements.
     */
    private const DB_PRIVILEGES = [
        'SELECT' => 'Select_priv',
        'INSERT' => 'Insert_priv',
        'UPDATE' => 'Update_priv',
        'DELETE' => 'Delete_priv',
        'CREATE' => 'Create_priv',
        'ALTER' => 'Alter_priv',
        'INDEX' => 'Index_priv',
        'DROP' => 'Drop_priv',
        'CREATE TEMPORARY TABLES' => 'Create_tmp_table_priv',
        'SHOW VIEW' => 'Show_view_priv',
        'CREATE ROUTINE' => 'Create_routine_priv',
        'ALTER ROUTINE' => 'Alter_routine_priv',
        'EXECUTE' => 'Execute_priv',
        'CREATE VIEW' => 'Create_view_priv',
        'EVENT' => 'Event_priv',
        'TRIGGER' => 'Trigger_priv',
        'GRANT OPTION' => 'Grant_priv',
        'LOCK TABLES' => 'Lock_tables_priv',
        'REFERENCES' => 'References_priv',
    ];

    public function __construct(protected ConnectionManager $manager)
    {
    }

    /**
     * List MySQL user accounts (from mysql.user).
     */
    public function index(): JsonResponse
    {
        $db = $this->manager->connection();

        $current = $db->select('SELECT CURRENT_USER() AS u')[0]->u ?? '';

        $rows = $db->select(
            'SELECT User AS user, Host AS host FROM mysql.user ORDER BY User, Host'
        );

        return response()->json([
            'current_user' => $current,
            'users' => array_map(fn ($r) => [
                'user' => $r->user,
                'host' => $r->host,
            ], $rows),
        ]);
    }

    /**
     * SHOW GRANTS for a specific account.
     */
    public function grants(Request $request): JsonResponse
    {
        $data = $request->validate([
            'user' => ['required', 'string', 'max:255'],
            'host' => ['required', 'string', 'max:255'],
        ]);

        $db = $this->manager->connection();
        $account = $this->accountLiteral($data['user'], $data['host']);

        $rows = $db->select('SHOW GRANTS FOR '.$account);

        $grants = array_map(fn ($r) => array_values((array) $r)[0], $rows);

        return response()->json(['grants' => $grants]);
    }

    /**
     * Create a user, optionally granting global privileges.
     */
    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'user' => ['required', 'string', 'max:32'],
            'host' => ['required', 'string', 'max:255'],
            'password' => ['nullable', 'string'],
            'privileges' => ['array'],
            'privileges.*' => ['string'],
        ]);

        $db = $this->manager->connection();
        $account = $this->accountLiteral($data['user'], $data['host']);

        $create = 'CREATE USER '.$account;
        if (! empty($data['password'])) {
            $create .= ' IDENTIFIED BY '.$db->getPdo()->quote($data['password']);
        }
        $db->statement($create);

        $privileges = $this->sanitizePrivileges($data['privileges'] ?? []);
        if ($privileges !== []) {
            $withGrant = in_array('GRANT OPTION', $privileges, true);
            $privileges = array_values(array_filter($privileges, fn ($p) => $p !== 'GRANT OPTION'));
            if ($privileges === []) {
                $privileges = ['USAGE'];
            }

            $grant = 'GRANT '.implode(', ', $privileges).' ON *.* TO '.$account;
            if ($withGrant) {
                $grant .= ' WITH GRANT OPTION';
            }
            $db->statement($grant);
        }

        return response()->json(['message' => "User '{$data['user']}'@'{$data['host']}' created."], 201);
    }

    /**
     * Change an account's password.
     */
    public function setPassword(Request $request): JsonResponse
    {
        $data = $request->validate([
            'user' => ['required', 'string', 'max:32'],
            'host' => ['required', 'string', 'max:255'],
            'password' => ['required', 'string'],
        ]);

        $db = $this->manager->connection();
        $account = $this->accountLiteral($data['user'], $data['host']);

        $db->statement('ALTER USER '.$account.' IDENTIFIED BY '.$db->getPdo()->quote($data['password']));

        return response()->json(['message' => 'Password updated.']);
    }

    /**
     * Drop a user account.
     */
    public function destroy(Request $request): JsonResponse
    {
        $data = $request->validate([
            'user' => ['required', 'string', 'max:255'],
            'host' => ['required', 'string', 'max:255'],
        ]);

        $db = $this->manager->connection();
        $account = $this->accountLiteral($data['user'], $data['host']);

        $db->statement('DROP USER '.$account);

        return response()->json(['message' => "User '{$data['user']}'@'{$data['host']}' dropped."]);
    }

    /**
     * The list of grantable global privileges (for building the create form).
     */
    public function privileges(): JsonResponse
    {
        return response()->json(['privileges' => self::GLOBAL_PRIVILEGES]);
    }

    /**
     * The privileges an account holds on one specific database (from mysql.db).
     */
    public function databasePrivileges(Request $request): JsonResponse
    {
        $data = $request->validate([
            'user' => ['required', 'string', 'max:255'],
            'host' => ['required', 'string', 'max:255'],
            'database' => ['required', 'string', 'max:64'],
        ]);

        $row = $this->findDbRow($data['user'], $data['host'], $data['database']);

        $current = [];
        if ($row !== null) {
            foreach (self::DB_PRIVILEGES as $priv => $column) {
                if (($row->$column ?? 'N') === 'Y') {
                    $current[] = $priv;
                }
            }
        }

        return response()->json([
            'database' => $data['database'],
            'privileges' => $current,
            'available' => array_keys(self::DB_PRIVILEGES),
        ]);
    }

    /**
     * Replace an account's privileges on one database: any existing grant on
     * that database is revoked, then the requested set is granted.
     */
    public function setDatabasePrivileges(Request $request): JsonResponse
    {
        $data = $request->validate([
            'user' => ['required', 'string', 'max:255'],
            'host' => ['required', 'string', 'max:255'],
            'database' => ['required', 'string', 'max:64'],
            'privileges' => ['array'],
            'privileges.*' => ['string'],
        ]);

        $db = $this->manager->connection();
        $account = $this->accountLiteral($data['user'], $data['host']);

        $privileges = [];
        foreach ($data['privileges'] ?? [] as $priv) {
            $upper = strtoupper(trim($priv));
            if (isset(self::DB_PRIVILEGES[$upper]) && ! in_array($upper, $privileges, true)) {
                $privileges[] = $upper;
            }
        }

        // Revoke using the Db value exactly as stored (it may contain escaped
        // wildcards like `hr\_4`), otherwise MySQL won't match the grant row.
        $existing = $this->findDbRow($data['user'], $data['host'], $data['database']);
        if ($existing !== null) {
            $db->statement(
                'REVOKE ALL PRIVILEGES, GRANT OPTION ON '
                .$this->dbIdentifier($existing->Db).'.* FROM '.$account
            );
        }

        if ($privileges !== []) {
            $withGrant = in_array('GRANT OPTION', $privileges, true);
            $grantable = array_values(array_filter($privileges, fn ($p) => $p !== 'GRANT OPTION'));
            if ($grantable === []) {
                $grantable = ['USAGE'];
            }

            // Escape LIKE wildcards so the grant applies to this exact
            // database name rather than a pattern (phpMyAdmin does the same).
            $target = $this->dbIdentifier(addcslashes($data['database'], '%_'));

            $grant = 'GRANT '.implode(', ', $grantable).' ON '.$target.'.* TO '.$account;
            if ($withGrant) {
                $grant .= ' WITH GRANT OPTION';
            }
            $db->statement($grant);
        }

        return response()->json([
            'message' => "Privileges on '{$data['database']}' updated for '{$data['user']}'@'{$data['host']}'.",
        ]);
    }

    /**
     * Build a safe `'user'@'host'` literal. Account names can't be parameter
     * bound, so both parts are escaped as quoted string literals via PDO.
     */
    private function accountLiteral(string $user, string $host): string
    {
        $pdo = $this->manager->connection()->getPdo();

        return $pdo->quote($user).'@'.$pdo->quote($host);
    }

    /**
     * Backtick-quote a database name for use in a GRANT/REVOKE ON clause.
     */
    private function dbIdentifier(string $database): string
    {
        return '`'.str_replace('`', '``', $database).'`';
    }

    /**
     * Find the mysql.db grant row for an account and database. Stored Db
     * values may escape wildcard characters (`hr\_4`), so match after
     * stripping backslashes.
     */
    private function findDbRow(string $user, string $host, string $database): ?object
    {
        $rows = $this->manager->connection()->select(
            'SELECT * FROM mysql.db WHERE User = ? AND Host = ?',
            [$user, $host]
        );

        foreach ($rows as $row) {
            if (str_replace('\\', '', $row->Db) === $database) {
                return $row;
            }
        }

        return null;
    }

    /**
     * @param  array<int,string>  $requested
     * @return array<int,string>
     */
    private function sanitizePrivileges(array $requested): array
    {
        $allowed = array_map('strtoupper', self::GLOBAL_PRIVILEGES);
        $clean = [];
        foreach ($requested as $priv) {
            $upper = strtoupper(trim($priv));
            if (in_array($upper, $allowed, true) && ! in_array($upper, $clean, true)) {
                $clean[] = $upper;
            }
        }

        // ALL PRIVILEGES subsumes everything else.
        if (in_array('ALL PRIVILEGES', $clean, true)) {
            return in_array('GRANT OPTION', $clean, true)
                ? ['ALL PRIVILEGES', 'GRANT OPTION']
                : ['ALL PRIVILEGES'];
        }

        return $clean;
    }
}
