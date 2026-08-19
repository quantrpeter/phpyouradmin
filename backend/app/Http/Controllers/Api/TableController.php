<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\ConnectionManager;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use RuntimeException;

class TableController extends Controller
{
    public function __construct(protected ConnectionManager $manager)
    {
    }

    /**
     * Create a table. Body:
     * {
     *   name: string,
     *   engine?: string,
     *   columns: [
     *     { name, type, nullable?, default?, auto_increment?, primary? }
     *   ]
     * }
     */
    public function store(Request $request, string $database): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:64'],
            'engine' => ['nullable', 'string', 'max:64'],
            'columns' => ['required', 'array', 'min:1'],
            'columns.*.name' => ['required', 'string', 'max:64'],
            'columns.*.type' => ['required', 'string', 'max:128'],
            'columns.*.nullable' => ['nullable', 'boolean'],
            'columns.*.default' => ['nullable', 'string'],
            'columns.*.auto_increment' => ['nullable', 'boolean'],
            'columns.*.primary' => ['nullable', 'boolean'],
        ]);

        $db = $this->manager->connection($database);

        $defs = [];
        $primaries = [];

        foreach ($data['columns'] as $col) {
            $def = ConnectionManager::quoteIdentifier($col['name']).' '.$col['type'];

            $def .= empty($col['nullable']) ? ' NOT NULL' : ' NULL';

            if (! empty($col['auto_increment'])) {
                $def .= ' AUTO_INCREMENT';
            } elseif (array_key_exists('default', $col) && $col['default'] !== null && $col['default'] !== '') {
                // Bind-free but escaped default literal.
                $def .= ' DEFAULT '.$db->getPdo()->quote($col['default']);
            }

            $defs[] = $def;

            if (! empty($col['primary'])) {
                $primaries[] = ConnectionManager::quoteIdentifier($col['name']);
            }
        }

        if (! empty($primaries)) {
            $defs[] = 'PRIMARY KEY ('.implode(', ', $primaries).')';
        }

        $sql = 'CREATE TABLE '.ConnectionManager::quoteIdentifier($database)
            .'.'.ConnectionManager::quoteIdentifier($data['name'])
            .' ('.implode(', ', $defs).')';

        if (! empty($data['engine'])) {
            $sql .= ' ENGINE='.$data['engine'];
        }

        $db->statement($sql);

        return response()->json(['message' => "Table '{$data['name']}' created."], 201);
    }

    /**
     * Drop a table.
     */
    public function destroy(string $database, string $table): JsonResponse
    {
        $this->manager->connection($database)->statement(
            'DROP TABLE '.$this->qualified($database, $table)
        );

        return response()->json(['message' => "Table '{$table}' dropped."]);
    }

    /**
     * Truncate a table.
     */
    public function truncate(string $database, string $table): JsonResponse
    {
        $this->manager->connection($database)->statement(
            'TRUNCATE TABLE '.$this->qualified($database, $table)
        );

        return response()->json(['message' => "Table '{$table}' truncated."]);
    }

    /**
     * Refresh optimizer statistics for a table.
     */
    public function analyze(string $database, string $table): JsonResponse
    {
        $this->manager->connection($database)->statement(
            'ANALYZE TABLE '.$this->qualified($database, $table)
        );

        return response()->json(['message' => "Table '{$table}' analyzed."]);
    }

    protected function qualified(string $database, string $table): string
    {
        if ($table === '') {
            throw new RuntimeException('Table name is required.');
        }

        return ConnectionManager::quoteIdentifier($database).'.'.ConnectionManager::quoteIdentifier($table);
    }
}
