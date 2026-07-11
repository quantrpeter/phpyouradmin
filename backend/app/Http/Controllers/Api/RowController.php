<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\ConnectionManager;
use Illuminate\Database\Connection;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use RuntimeException;

class RowController extends Controller
{
    public function __construct(protected ConnectionManager $manager)
    {
    }

    /**
     * Paginated, optionally-sorted browse of a table's rows.
     */
    public function index(Request $request, string $database, string $table): JsonResponse
    {
        $db = $this->manager->connection($database);

        $columns = $this->columnNames($db, $database, $table);
        $qualified = $this->qualified($database, $table);

        $perPage = min(max((int) $request->query('perPage', 50), 1), 500);
        $page = max((int) $request->query('page', 1), 1);
        $offset = ($page - 1) * $perPage;

        $orderBy = $request->query('orderBy');
        $direction = strtolower((string) $request->query('direction', 'asc')) === 'desc' ? 'DESC' : 'ASC';

        // Optional exact-match filter (used to jump to a referenced record).
        $filterColumn = $request->query('filterColumn');
        $where = '';
        $bindings = [];
        if ($filterColumn !== null && $filterColumn !== '') {
            if (! in_array($filterColumn, $columns, true)) {
                throw new RuntimeException("Unknown filter column '{$filterColumn}'.");
            }
            $where = ' WHERE '.ConnectionManager::quoteIdentifier($filterColumn).' = ?';
            $bindings[] = (string) $request->query('filterValue', '');
        }

        $sql = 'SELECT * FROM '.$qualified.$where;

        if ($orderBy !== null && $orderBy !== '') {
            if (! in_array($orderBy, $columns, true)) {
                throw new RuntimeException("Unknown sort column '{$orderBy}'.");
            }
            $sql .= ' ORDER BY '.ConnectionManager::quoteIdentifier($orderBy).' '.$direction;
        }

        $sql .= ' LIMIT '.$perPage.' OFFSET '.$offset;

        $rows = $db->select($sql, $bindings);
        $total = (int) ($db->select('SELECT COUNT(*) AS c FROM '.$qualified.$where, $bindings)[0]->c ?? 0);

        return response()->json([
            'database' => $database,
            'table' => $table,
            'columns' => $columns,
            'primary_key' => $this->primaryKey($db, $database, $table),
            'rows' => array_map(fn ($r) => (array) $r, $rows),
            'total' => $total,
            'page' => $page,
            'perPage' => $perPage,
            'pages' => (int) ceil($total / $perPage),
        ]);
    }

    /**
     * Insert a row. Body: { values: { column: value, ... } }
     */
    public function store(Request $request, string $database, string $table): JsonResponse
    {
        $db = $this->manager->connection($database);
        $columns = $this->columnNames($db, $database, $table);

        $values = (array) $request->input('values', []);
        $values = $this->onlyKnownColumns($values, $columns);

        if (empty($values)) {
            throw new RuntimeException('No column values provided.');
        }

        $cols = array_map(fn ($c) => ConnectionManager::quoteIdentifier($c), array_keys($values));
        $placeholders = array_fill(0, count($values), '?');

        $sql = 'INSERT INTO '.$this->qualified($database, $table)
            .' ('.implode(', ', $cols).') VALUES ('.implode(', ', $placeholders).')';

        $db->insert($sql, array_values($values));

        return response()->json([
            'message' => 'Row inserted.',
            'insert_id' => $db->getPdo()->lastInsertId(),
        ], 201);
    }

    /**
     * Update a row by primary key. Body: { values: {...}, keys: { pk: value } }
     */
    public function update(Request $request, string $database, string $table): JsonResponse
    {
        $db = $this->manager->connection($database);
        $columns = $this->columnNames($db, $database, $table);

        $values = $this->onlyKnownColumns((array) $request->input('values', []), $columns);
        $keys = $this->onlyKnownColumns((array) $request->input('keys', []), $columns);

        if (empty($values)) {
            throw new RuntimeException('No column values provided to update.');
        }
        if (empty($keys)) {
            throw new RuntimeException('No key columns provided to identify the row.');
        }

        $set = implode(', ', array_map(
            fn ($c) => ConnectionManager::quoteIdentifier($c).' = ?',
            array_keys($values)
        ));
        $where = implode(' AND ', array_map(
            fn ($c) => ConnectionManager::quoteIdentifier($c).' = ?',
            array_keys($keys)
        ));

        $sql = 'UPDATE '.$this->qualified($database, $table).' SET '.$set.' WHERE '.$where;
        $affected = $db->update($sql, array_merge(array_values($values), array_values($keys)));

        return response()->json(['message' => 'Row updated.', 'affected' => $affected]);
    }

    /**
     * Delete a row by primary key. Body: { keys: { pk: value } }
     */
    public function destroy(Request $request, string $database, string $table): JsonResponse
    {
        $db = $this->manager->connection($database);
        $columns = $this->columnNames($db, $database, $table);

        $keys = $this->onlyKnownColumns((array) $request->input('keys', []), $columns);

        if (empty($keys)) {
            throw new RuntimeException('No key columns provided to identify the row.');
        }

        $where = implode(' AND ', array_map(
            fn ($c) => ConnectionManager::quoteIdentifier($c).' = ?',
            array_keys($keys)
        ));

        $sql = 'DELETE FROM '.$this->qualified($database, $table).' WHERE '.$where;
        $affected = $db->delete($sql, array_values($keys));

        return response()->json(['message' => 'Row deleted.', 'affected' => $affected]);
    }

    protected function qualified(string $database, string $table): string
    {
        return ConnectionManager::quoteIdentifier($database).'.'.ConnectionManager::quoteIdentifier($table);
    }

    /**
     * @return array<int,string>
     */
    protected function columnNames(Connection $db, string $database, string $table): array
    {
        $rows = $db->select(
            'SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS
             WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? ORDER BY ORDINAL_POSITION',
            [$database, $table]
        );

        if (empty($rows)) {
            throw new RuntimeException("Table '{$database}.{$table}' not found.");
        }

        return array_map(fn ($r) => $r->name, $rows);
    }

    /**
     * @return array<int,string>
     */
    protected function primaryKey(Connection $db, string $database, string $table): array
    {
        $rows = $db->select(
            'SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS
             WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_KEY = "PRI"
             ORDER BY ORDINAL_POSITION',
            [$database, $table]
        );

        return array_map(fn ($r) => $r->name, $rows);
    }

    /**
     * Filter a payload down to keys that are real columns of the table.
     *
     * @param  array<string,mixed>  $values
     * @param  array<int,string>  $columns
     * @return array<string,mixed>
     */
    protected function onlyKnownColumns(array $values, array $columns): array
    {
        return array_filter(
            $values,
            fn ($key) => in_array($key, $columns, true),
            ARRAY_FILTER_USE_KEY
        );
    }
}
