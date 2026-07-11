<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\ConnectionManager;
use Illuminate\Http\JsonResponse;

class ServerController extends Controller
{
    public function __construct(protected ConnectionManager $manager)
    {
    }

    /**
     * Server-level overview: version, uptime-ish variables, and the list of
     * databases with table counts and on-disk sizes.
     */
    public function overview(): JsonResponse
    {
        $db = $this->manager->connection();

        $version = $db->select('SELECT VERSION() AS v')[0]->v ?? null;
        $current = $db->select('SELECT CURRENT_USER() AS u')[0]->u ?? null;

        $databases = $db->select(
            'SELECT s.SCHEMA_NAME AS name,
                    s.DEFAULT_CHARACTER_SET_NAME AS charset,
                    s.DEFAULT_COLLATION_NAME AS collation,
                    COUNT(t.TABLE_NAME) AS `tables`,
                    COALESCE(SUM(t.DATA_LENGTH + t.INDEX_LENGTH), 0) AS size
             FROM information_schema.SCHEMATA s
             LEFT JOIN information_schema.TABLES t
                    ON t.TABLE_SCHEMA = s.SCHEMA_NAME
             GROUP BY s.SCHEMA_NAME, s.DEFAULT_CHARACTER_SET_NAME, s.DEFAULT_COLLATION_NAME
             ORDER BY s.SCHEMA_NAME'
        );

        return response()->json([
            'version' => $version,
            'current_user' => $current,
            'host' => $this->manager->credentials()['host'] ?? null,
            'port' => $this->manager->credentials()['port'] ?? null,
            'databases' => array_map(fn ($d) => [
                'name' => $d->name,
                'charset' => $d->charset,
                'collation' => $d->collation,
                'tables' => (int) $d->tables,
                'size' => (int) $d->size,
            ], $databases),
        ]);
    }
}
