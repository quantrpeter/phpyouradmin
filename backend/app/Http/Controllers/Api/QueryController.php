<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\QueryHistory;
use App\Services\ConnectionManager;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class QueryController extends Controller
{
    public function __construct(protected ConnectionManager $manager)
    {
    }

    /**
     * Execute an arbitrary SQL statement. SELECT-like statements return a
     * result set (columns + rows); everything else returns an affected-row
     * count. This is intentionally raw — it's the point of the SQL console.
     */
    public function run(Request $request): JsonResponse
    {
        $data = $request->validate([
            'sql' => ['required', 'string'],
            'database' => ['nullable', 'string'],
        ]);

        $db = $this->manager->connection($data['database'] ?? null);
        $sql = trim($data['sql']);

        $this->recordHistory($sql, $data['database'] ?? null);

        $start = microtime(true);

        if ($this->returnsRows($sql)) {
            $rows = array_map(fn ($r) => (array) $r, $db->select($sql));
            $columns = empty($rows) ? [] : array_keys($rows[0]);

            return response()->json([
                'type' => 'result',
                'columns' => $columns,
                'rows' => $rows,
                'row_count' => count($rows),
                'time_ms' => round((microtime(true) - $start) * 1000, 2),
            ]);
        }

        $affected = $db->affectingStatement($sql);

        return response()->json([
            'type' => 'affected',
            'affected' => $affected,
            'time_ms' => round((microtime(true) - $start) * 1000, 2),
        ]);
    }

    /**
     * List the saved query history for the connected server account,
     * newest first.
     */
    public function history(Request $request): JsonResponse
    {
        $limit = min(max((int) $request->query('limit', 100), 1), 500);

        $entries = $this->historyScope()
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->limit($limit)
            ->get();

        return response()->json([
            'history' => $entries->map(fn (QueryHistory $h) => [
                'id' => $h->id,
                'database' => $h->database,
                'sql' => $h->sql,
                'created_at' => $h->created_at?->toIso8601String(),
            ]),
        ]);
    }

    /**
     * Delete one history entry, or all of them when no id is given.
     */
    public function deleteHistory(Request $request): JsonResponse
    {
        $data = $request->validate(['id' => ['nullable', 'integer']]);

        $query = $this->historyScope();
        if (! empty($data['id'])) {
            $query->where('id', $data['id']);
        }
        $deleted = $query->delete();

        return response()->json(['message' => "{$deleted} history entr".($deleted === 1 ? 'y' : 'ies').' deleted.']);
    }

    /**
     * Save an executed statement, deduping consecutive re-runs: running the
     * same SQL again just bumps the existing entry's timestamp.
     */
    protected function recordHistory(string $sql, ?string $database): void
    {
        $credentials = $this->manager->credentials();
        if ($credentials === null || $sql === '') {
            return;
        }

        try {
            $hash = hash('sha256', ($database ?? '')."\0".$sql);

            $existing = $this->historyScope()->where('sql_hash', $hash)->first();
            if ($existing !== null) {
                $existing->update(['created_at' => now()]);

                return;
            }

            QueryHistory::create([
                'server_host' => $credentials['host'],
                'server_port' => (int) ($credentials['port'] ?? 3306),
                'username' => $credentials['username'],
                'database' => $database,
                'sql' => $sql,
                'sql_hash' => $hash,
                'created_at' => now(),
            ]);
        } catch (\Throwable) {
            // History is best-effort; never block the query on it.
        }
    }

    /**
     * History rows belonging to the currently connected server + account.
     */
    protected function historyScope(): \Illuminate\Database\Eloquent\Builder
    {
        $credentials = $this->manager->credentials() ?? [];

        return QueryHistory::query()
            ->where('server_host', $credentials['host'] ?? '')
            ->where('server_port', (int) ($credentials['port'] ?? 3306))
            ->where('username', $credentials['username'] ?? '');
    }

    /**
     * Whether the statement produces a result set we should stream back.
     */
    protected function returnsRows(string $sql): bool
    {
        $sql = ltrim($sql, "( \t\n\r");
        $keyword = strtolower(strtok($sql, " \t\n\r("));

        return in_array($keyword, [
            'select', 'show', 'describe', 'desc', 'explain', 'with', 'pragma', 'analyze', 'check',
        ], true);
    }
}
