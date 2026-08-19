<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\ConnectionManager;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class DatabaseController extends Controller
{
    public function __construct(protected ConnectionManager $manager)
    {
    }

    /**
     * List all databases (schemas) the connected user can see.
     */
    public function index(): JsonResponse
    {
        $rows = $this->manager->connection()->select('SHOW DATABASES');
        $key = 'Database';

        $databases = array_map(fn ($r) => $r->$key ?? array_values((array) $r)[0], $rows);

        return response()->json(['databases' => $databases]);
    }

    /**
     * List tables within a database with row counts, engine, collation, size.
     */
    public function show(string $database): JsonResponse
    {
        $db = $this->manager->connection();

        $dbQ = $db->getPdo()->quote($database);

        $tables = $db->select(
            "SELECT TABLE_NAME AS name,
                    TABLE_TYPE AS type,
                    ENGINE AS engine,
                    TABLE_ROWS AS `rows`,
                    TABLE_COLLATION AS collation,
                    COALESCE(DATA_LENGTH + INDEX_LENGTH, 0) AS size,
                    TABLE_COMMENT AS comment
             FROM information_schema.TABLES
             WHERE TABLE_SCHEMA = $dbQ
             ORDER BY TABLE_NAME"
        );

        $meta = $db->select(
            "SELECT DEFAULT_CHARACTER_SET_NAME AS charset, DEFAULT_COLLATION_NAME AS collation
             FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = $dbQ"
        );

        return response()->json([
            'database' => $database,
            'charset' => $meta[0]->charset ?? null,
            'collation' => $meta[0]->collation ?? null,
            'tables' => array_map(fn ($t) => [
                'name' => $t->name,
                'type' => $t->type,
                'engine' => $t->engine,
                'rows' => $t->rows === null ? null : (int) $t->rows,
                'collation' => $t->collation,
                'size' => (int) $t->size,
                'comment' => $t->comment,
            ], $tables),
        ]);
    }

    /**
     * Refresh optimizer statistics for every base table in a database.
     */
    public function analyze(string $database): JsonResponse
    {
        $db = $this->manager->connection($database);
        $tables = $db->select(
            "SELECT TABLE_NAME AS name
             FROM information_schema.TABLES
             WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'BASE TABLE'",
            [$database]
        );

        foreach ($tables as $table) {
            $db->statement(
                'ANALYZE TABLE '.ConnectionManager::quoteIdentifier($database)
                .'.'.ConnectionManager::quoteIdentifier($table->name)
            );
        }

        $count = count($tables);

        return response()->json([
            'message' => $count === 1 ? 'Analyzed 1 table.' : "Analyzed {$count} tables.",
            'tables' => $count,
        ]);
    }

    /**
     * Full schema for a database: every base table with its columns, plus the
     * foreign-key relationships between them. Powers the ER diagram.
     */
    public function schema(string $database): JsonResponse
    {
        $db = $this->manager->connection($database);

        $dbQ = $db->getPdo()->quote($database);

        $tableRows = $db->select(
            "SELECT TABLE_NAME AS name
             FROM information_schema.TABLES
             WHERE TABLE_SCHEMA = $dbQ AND TABLE_TYPE = 'BASE TABLE'
             ORDER BY TABLE_NAME"
        );

        $columnRows = $db->select(
            "SELECT TABLE_NAME AS table_name,
                    COLUMN_NAME AS name,
                    COLUMN_TYPE AS type,
                    IS_NULLABLE AS nullable,
                    COLUMN_KEY AS `key`,
                    EXTRA AS extra
             FROM information_schema.COLUMNS
             WHERE TABLE_SCHEMA = $dbQ
             ORDER BY TABLE_NAME, ORDINAL_POSITION"
        );

        $columnsByTable = [];
        foreach ($columnRows as $c) {
            $columnsByTable[$c->table_name][] = [
                'name' => $c->name,
                'type' => $c->type,
                'nullable' => strtoupper((string) $c->nullable) === 'YES',
                'key' => $c->key,
                'extra' => $c->extra,
            ];
        }

        $fkRows = $db->select(
            "SELECT CONSTRAINT_NAME AS constraint_name,
                    TABLE_NAME AS table_name,
                    COLUMN_NAME AS column_name,
                    REFERENCED_TABLE_NAME AS referenced_table,
                    REFERENCED_COLUMN_NAME AS referenced_column
             FROM information_schema.KEY_COLUMN_USAGE
             WHERE TABLE_SCHEMA = $dbQ
               AND REFERENCED_TABLE_NAME IS NOT NULL
             ORDER BY TABLE_NAME, CONSTRAINT_NAME, ORDINAL_POSITION"
        );

        // Collapse multi-column foreign keys (same constraint name + table) into
        // a single relationship with parallel column arrays.
        $foreignKeys = [];
        foreach ($fkRows as $fk) {
            $id = $fk->table_name.'.'.$fk->constraint_name;
            if (! isset($foreignKeys[$id])) {
                $foreignKeys[$id] = [
                    'constraint' => $fk->constraint_name,
                    'table' => $fk->table_name,
                    'columns' => [],
                    'referencedTable' => $fk->referenced_table,
                    'referencedColumns' => [],
                ];
            }
            $foreignKeys[$id]['columns'][] = $fk->column_name;
            $foreignKeys[$id]['referencedColumns'][] = $fk->referenced_column;
        }

        return response()->json([
            'database' => $database,
            'tables' => array_map(fn ($t) => [
                'name' => $t->name,
                'columns' => $columnsByTable[$t->name] ?? [],
            ], $tableRows),
            'foreignKeys' => array_values($foreignKeys),
        ]);
    }

    /**
     * Create a database.
     */
    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:64'],
            'charset' => ['nullable', 'string', 'max:64'],
            'collation' => ['nullable', 'string', 'max:64'],
        ]);

        $sql = 'CREATE DATABASE '.ConnectionManager::quoteIdentifier($data['name']);

        if (! empty($data['charset'])) {
            $sql .= ' CHARACTER SET '.ConnectionManager::quoteIdentifier($data['charset']);
        }
        if (! empty($data['collation'])) {
            $sql .= ' COLLATE '.ConnectionManager::quoteIdentifier($data['collation']);
        }

        $this->manager->connection()->statement($sql);

        return response()->json(['message' => "Database '{$data['name']}' created."], 201);
    }

    /**
     * Drop a database.
     */
    public function destroy(string $database): JsonResponse
    {
        $this->manager->connection()->statement(
            'DROP DATABASE '.ConnectionManager::quoteIdentifier($database)
        );

        return response()->json(['message' => "Database '{$database}' dropped."]);
    }

    /**
     * Rename a database (create new + copy objects + drop old).
     * MySQL does not have a direct RENAME DATABASE; we emulate it safely.
     */
    public function rename(Request $request): JsonResponse
    {
        $data = $request->validate([
            'from' => ['required', 'string', 'max:64'],
            'to' => ['required', 'string', 'max:64', 'different:from'],
            'adjustPrivileges' => ['sometimes', 'boolean'],
        ]);

        $db = $this->manager->connection();

        // Ensure target does not exist
        $toDbQ = $db->getPdo()->quote($data['to']);
        $exists = $db->select("SHOW DATABASES LIKE $toDbQ");
        if (! empty($exists)) {
            return response()->json(['message' => "Database '{$data['to']}' already exists."], 409);
        }

        // Create target database (inherit charset/collation from source)
        $fromDbQ = $db->getPdo()->quote($data['from']);
        $meta = $db->select(
            "SELECT DEFAULT_CHARACTER_SET_NAME AS charset, DEFAULT_COLLATION_NAME AS collation
             FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = $fromDbQ"
        );
        $charset = $meta[0]->charset ?? 'utf8mb4';
        $collation = $meta[0]->collation ?? 'utf8mb4_unicode_ci';

        $db->statement('CREATE DATABASE '.ConnectionManager::quoteIdentifier($data['to'])
            .' CHARACTER SET '.ConnectionManager::quoteIdentifier($charset)
            .' COLLATE '.ConnectionManager::quoteIdentifier($collation));

        // Get list of tables (base tables only for rename semantics)
        $tables = $db->select(
            "SELECT TABLE_NAME AS name FROM information_schema.TABLES
             WHERE TABLE_SCHEMA = $fromDbQ AND TABLE_TYPE = 'BASE TABLE'"
        );

        foreach ($tables as $t) {
            $fromTable = ConnectionManager::quoteIdentifier($data['from']).'.'.ConnectionManager::quoteIdentifier($t->name);
            $toTable = ConnectionManager::quoteIdentifier($data['to']).'.'.ConnectionManager::quoteIdentifier($t->name);
            $db->statement('RENAME TABLE '.$fromTable.' TO '.$toTable);
        }

        // Optionally adjust privileges (best-effort; ignore errors if user lacks GRANT OPTION)
        if (! empty($data['adjustPrivileges'])) {
            try {
                $grants = $db->select('SHOW GRANTS');
                foreach ($grants as $g) {
                    $grant = (array) $g;
                    $sql = reset($grant);
                    if (is_string($sql) && preg_match('/ ON `?'.preg_quote($data['from'], '/').'`?\./i', $sql)) {
                        // Very naive rewrite; in production you'd parse grants properly.
                        $rewritten = preg_replace(
                            '/ ON `?'.preg_quote($data['from'], '/').'`?\./i',
                            ' ON `'.$data['to'].'`.',
                            $sql
                        );
                        if ($rewritten && $rewritten !== $sql) {
                            $db->statement($rewritten);
                        }
                    }
                }
            } catch (\Throwable $e) {
                // ignore privilege rewrite failures
            }
        }

        // Drop source database (only if empty or after objects moved)
        $db->statement('DROP DATABASE '.ConnectionManager::quoteIdentifier($data['from']));

        return response()->json(['message' => "Database renamed from '{$data['from']}' to '{$data['to']}'."]);
    }

    /**
     * Copy database to a new name with options.
     */
    public function copy(Request $request): JsonResponse
    {
        $data = $request->validate([
            'from' => ['required', 'string', 'max:64'],
            'to' => ['required', 'string', 'max:64', 'different:from'],
            'structure' => ['sometimes', 'boolean'],
            'data' => ['sometimes', 'boolean'],
            'createDb' => ['sometimes', 'boolean'],
            'drop' => ['sometimes', 'boolean'],
            'autoIncrement' => ['sometimes', 'boolean'],
            'constraints' => ['sometimes', 'boolean'],
            'adjustPrivileges' => ['sometimes', 'boolean'],
        ]);

        $db = $this->manager->connection();

        // Ensure target does not exist when createDb requested
        if (! empty($data['createDb'])) {
            $toDbQ = $db->getPdo()->quote($data['to']);
            $exists = $db->select("SHOW DATABASES LIKE $toDbQ");
            if (! empty($exists)) {
                return response()->json(['message' => "Database '{$data['to']}' already exists."], 409);
            }
            $fromDbQ = $db->getPdo()->quote($data['from']);
            $meta = $db->select(
                "SELECT DEFAULT_CHARACTER_SET_NAME AS charset, DEFAULT_COLLATION_NAME AS collation
                 FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = $fromDbQ"
            );
            $charset = $meta[0]->charset ?? 'utf8mb4';
            $collation = $meta[0]->collation ?? 'utf8mb4_unicode_ci';
            $db->statement('CREATE DATABASE '.ConnectionManager::quoteIdentifier($data['to'])
                .' CHARACTER SET '.ConnectionManager::quoteIdentifier($charset)
                .' COLLATE '.ConnectionManager::quoteIdentifier($collation));
        }

        // Get tables
        $fromDbQ = $db->getPdo()->quote($data['from']);
        $tables = $db->select(
            "SELECT TABLE_NAME AS name, TABLE_TYPE AS type
             FROM information_schema.TABLES WHERE TABLE_SCHEMA = $fromDbQ"
        );

        foreach ($tables as $t) {
            $fromTable = ConnectionManager::quoteIdentifier($data['from']).'.'.ConnectionManager::quoteIdentifier($t->name);
            $toTable = ConnectionManager::quoteIdentifier($data['to']).'.'.ConnectionManager::quoteIdentifier($t->name);

            if (! empty($data['drop'])) {
                if ($t->type === 'BASE TABLE') {
                    $db->statement('DROP TABLE IF EXISTS '.$toTable);
                } else {
                    $db->statement('DROP VIEW IF EXISTS '.$toTable);
                }
            }

            if (! empty($data['structure']) && empty($data['data'])) {
                // Structure only
                $create = $db->select('SHOW CREATE TABLE '.$fromTable);
                $ddl = $create[0]->{'Create Table'} ?? $create[0]->{'Create View'} ?? null;
                if ($ddl) {
                    // If copying a view, adjust the CREATE VIEW ... FROM ... to target DB if needed
                    $ddl = preg_replace('/CREATE (TABLE|VIEW)\s+`?'.preg_quote($t->name, '/').'`?/i', 'CREATE $1 '.$toTable, $ddl);
                    $db->statement($ddl);
                }
            } elseif (! empty($data['structure']) && ! empty($data['data'])) {
                // Structure + data
                $create = $db->select('SHOW CREATE TABLE '.$fromTable);
                $ddl = $create[0]->{'Create Table'} ?? $create[0]->{'Create View'} ?? null;
                if ($ddl) {
                    $ddl = preg_replace('/CREATE (TABLE|VIEW)\s+`?'.preg_quote($t->name, '/').'`?/i', 'CREATE $1 '.$toTable, $ddl);
                    $db->statement($ddl);
                }
                if ($t->type === 'BASE TABLE') {
                    $db->statement('INSERT INTO '.$toTable.' SELECT * FROM '.$fromTable);
                    if (! empty($data['autoIncrement'])) {
                        // Preserve AUTO_INCREMENT by resetting it to current value
                        try {
                            $fromQ2 = $db->getPdo()->quote($data['from']);
                            $tblQ = $db->getPdo()->quote($t->name);
                            $ai = $db->select("SELECT AUTO_INCREMENT FROM information_schema.TABLES WHERE TABLE_SCHEMA = $fromQ2 AND TABLE_NAME = $tblQ");
                            $val = $ai[0]->AUTO_INCREMENT ?? null;
                            if ($val) {
                                $db->statement('ALTER TABLE '.$toTable.' AUTO_INCREMENT = '.(int)$val);
                            }
                        } catch (\Throwable $e) {}
                    }
                }
            } elseif (empty($data['structure']) && ! empty($data['data'])) {
                // Data only: ensure target table exists (no-op if not), then insert
                if ($t->type === 'BASE TABLE') {
                    $db->statement('INSERT INTO '.$toTable.' SELECT * FROM '.$fromTable);
                }
            }
        }

        // Adjust privileges (best-effort)
        if (! empty($data['adjustPrivileges'])) {
            try {
                $grants = $db->select('SHOW GRANTS');
                foreach ($grants as $g) {
                    $grant = (array) $g;
                    $sql = reset($grant);
                    if (is_string($sql) && preg_match('/ ON `?'.preg_quote($data['from'], '/').'`?\./i', $sql)) {
                        $rewritten = preg_replace(
                            '/ ON `?'.preg_quote($data['from'], '/').'`?\./i',
                            ' ON `'.$data['to'].'`.',
                            $sql
                        );
                        if ($rewritten && $rewritten !== $sql) {
                            $db->statement($rewritten);
                        }
                    }
                }
            } catch (\Throwable $e) {}
        }

        return response()->json(['message' => "Database copied from '{$data['from']}' to '{$data['to']}'."]);
    }

    /**
     * Change database collation (and optionally all tables).
     */
    public function alterCollation(Request $request): JsonResponse
    {
        $data = $request->validate([
            'database' => ['required', 'string', 'max:64'],
            'collation' => ['required', 'string', 'max:64'],
            'changeAllTables' => ['sometimes', 'boolean'],
        ]);

        $db = $this->manager->connection();

        // Change default collation on the database
        // We need charset for the collation; derive from current collation prefix or default to utf8mb4
        $charset = str_contains($data['collation'], 'utf8mb4') ? 'utf8mb4' : 'utf8';
        $db->statement('ALTER DATABASE '.ConnectionManager::quoteIdentifier($data['database'])
            .' CHARACTER SET '.ConnectionManager::quoteIdentifier($charset)
            .' COLLATE '.ConnectionManager::quoteIdentifier($data['collation']));

        if (! empty($data['changeAllTables'])) {
            $dbQ = $db->getPdo()->quote($data['database']);
            $tables = $db->select(
                "SELECT TABLE_NAME AS name, TABLE_TYPE AS type
                 FROM information_schema.TABLES WHERE TABLE_SCHEMA = $dbQ AND TABLE_TYPE = 'BASE TABLE'"
            );
            foreach ($tables as $t) {
                $q = ConnectionManager::quoteIdentifier($data['database']).'.'.ConnectionManager::quoteIdentifier($t->name);
                try {
                    $db->statement('ALTER TABLE '.$q.' COLLATE '.ConnectionManager::quoteIdentifier($data['collation']));
                } catch (\Throwable $e) {
                    // continue on error for individual tables
                }
            }
        }

        return response()->json(['message' => "Collation updated for '{$data['database']}'."]);
    }
}
