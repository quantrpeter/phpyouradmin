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

        $tables = $db->select(
            'SELECT TABLE_NAME AS name,
                    TABLE_TYPE AS type,
                    ENGINE AS engine,
                    TABLE_ROWS AS `rows`,
                    TABLE_COLLATION AS collation,
                    COALESCE(DATA_LENGTH + INDEX_LENGTH, 0) AS size,
                    TABLE_COMMENT AS comment
             FROM information_schema.TABLES
             WHERE TABLE_SCHEMA = ?
             ORDER BY TABLE_NAME',
            [$database]
        );

        $meta = $db->select(
            'SELECT DEFAULT_CHARACTER_SET_NAME AS charset, DEFAULT_COLLATION_NAME AS collation
             FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = ?',
            [$database]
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
     * Full schema for a database: every base table with its columns, plus the
     * foreign-key relationships between them. Powers the ER diagram.
     */
    public function schema(string $database): JsonResponse
    {
        $db = $this->manager->connection($database);

        $tableRows = $db->select(
            "SELECT TABLE_NAME AS name
             FROM information_schema.TABLES
             WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'BASE TABLE'
             ORDER BY TABLE_NAME",
            [$database]
        );

        $columnRows = $db->select(
            'SELECT TABLE_NAME AS table_name,
                    COLUMN_NAME AS name,
                    COLUMN_TYPE AS type,
                    IS_NULLABLE AS nullable,
                    COLUMN_KEY AS `key`,
                    EXTRA AS extra
             FROM information_schema.COLUMNS
             WHERE TABLE_SCHEMA = ?
             ORDER BY TABLE_NAME, ORDINAL_POSITION',
            [$database]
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
            'SELECT CONSTRAINT_NAME AS constraint_name,
                    TABLE_NAME AS table_name,
                    COLUMN_NAME AS column_name,
                    REFERENCED_TABLE_NAME AS referenced_table,
                    REFERENCED_COLUMN_NAME AS referenced_column
             FROM information_schema.KEY_COLUMN_USAGE
             WHERE TABLE_SCHEMA = ?
               AND REFERENCED_TABLE_NAME IS NOT NULL
             ORDER BY TABLE_NAME, CONSTRAINT_NAME, ORDINAL_POSITION',
            [$database]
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
}
