<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\ConnectionManager;
use Illuminate\Http\JsonResponse;

class StructureController extends Controller
{
    public function __construct(protected ConnectionManager $manager)
    {
    }

    /**
     * Column definitions and indexes for a table.
     */
    public function show(string $database, string $table): JsonResponse
    {
        $db = $this->manager->connection($database);

        $columns = $db->select(
            'SELECT COLUMN_NAME AS name,
                    COLUMN_TYPE AS type,
                    IS_NULLABLE AS nullable,
                    COLUMN_DEFAULT AS `default`,
                    COLUMN_KEY AS `key`,
                    EXTRA AS extra,
                    COLLATION_NAME AS collation,
                    COLUMN_COMMENT AS comment
             FROM information_schema.COLUMNS
             WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?
             ORDER BY ORDINAL_POSITION',
            [$database, $table]
        );

        $indexRows = $db->select(
            'SHOW INDEX FROM '.ConnectionManager::quoteIdentifier($database)
                .'.'.ConnectionManager::quoteIdentifier($table)
        );

        // Group SHOW INDEX rows by index name, preserving column order.
        $indexes = [];
        foreach ($indexRows as $row) {
            $name = $row->Key_name;
            if (! isset($indexes[$name])) {
                $indexes[$name] = [
                    'name' => $name,
                    'unique' => ((int) $row->Non_unique) === 0,
                    'type' => $row->Index_type,
                    'columns' => [],
                ];
            }
            $indexes[$name]['columns'][] = $row->Column_name;
        }

        return response()->json([
            'database' => $database,
            'table' => $table,
            'columns' => array_map(fn ($c) => [
                'name' => $c->name,
                'type' => $c->type,
                'nullable' => strtoupper((string) $c->nullable) === 'YES',
                'default' => $c->default,
                'key' => $c->key,
                'extra' => $c->extra,
                'collation' => $c->collation,
                'comment' => $c->comment,
            ], $columns),
            'indexes' => array_values($indexes),
        ]);
    }
}
