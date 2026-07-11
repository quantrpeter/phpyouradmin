<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\ConnectionManager;
use Illuminate\Http\JsonResponse;

class StatusController extends Controller
{
    public function __construct(protected ConnectionManager $manager)
    {
    }

    /**
     * Server status summary: uptime, traffic and connection counters, modelled
     * after phpMyAdmin's Status > Server page.
     */
    public function status(): JsonResponse
    {
        $db = $this->manager->connection();

        $status = $this->keyValue($db->select('SHOW GLOBAL STATUS'));
        $vars = $this->keyValue($db->select('SHOW GLOBAL VARIABLES'));

        $uptime = (int) ($status['Uptime'] ?? 0);
        $perHour = fn (float $total) => $uptime > 0 ? $total / ($uptime / 3600) : 0.0;

        $received = (float) ($status['Bytes_received'] ?? 0);
        $sent = (float) ($status['Bytes_sent'] ?? 0);
        $connections = (float) ($status['Connections'] ?? 0);
        $aborted = (float) ($status['Aborted_connects'] ?? 0);
        $abortedClients = (float) ($status['Aborted_clients'] ?? 0);

        return response()->json([
            'version' => $vars['version'] ?? null,
            'uptime' => $uptime,
            'started_at' => now()->subSeconds($uptime)->toIso8601String(),
            'traffic' => [
                'received' => $received,
                'sent' => $sent,
                'total' => $received + $sent,
                'received_per_hour' => $perHour($received),
                'sent_per_hour' => $perHour($sent),
            ],
            'connections' => [
                'total' => $connections,
                'per_hour' => $perHour($connections),
                'max_used' => (int) ($status['Max_used_connections'] ?? 0),
                'max_allowed' => (int) ($vars['max_connections'] ?? 0),
                'aborted_connects' => $aborted,
                'aborted_clients' => $abortedClients,
                'failed_pct' => $connections > 0 ? ($aborted / $connections) * 100 : 0.0,
                'threads_connected' => (int) ($status['Threads_connected'] ?? 0),
                'threads_running' => (int) ($status['Threads_running'] ?? 0),
            ],
            'queries' => [
                'total' => (float) ($status['Questions'] ?? 0),
                'per_hour' => $perHour((float) ($status['Questions'] ?? 0)),
                'slow' => (float) ($status['Slow_queries'] ?? 0),
            ],
        ]);
    }

    /**
     * All global status variables (SHOW GLOBAL STATUS) as a name/value list.
     */
    public function variables(): JsonResponse
    {
        $db = $this->manager->connection();

        $variables = array_map(
            fn ($r) => ['name' => $r->Variable_name, 'value' => $r->Value],
            $db->select('SHOW GLOBAL STATUS')
        );

        return response()->json(['variables' => $variables]);
    }

    /**
     * Live process list (SHOW FULL PROCESSLIST).
     */
    public function processes(): JsonResponse
    {
        $db = $this->manager->connection();

        $rows = $db->select('SHOW FULL PROCESSLIST');

        return response()->json([
            'processes' => array_map(fn ($r) => [
                'id' => (int) $r->Id,
                'user' => $r->User,
                'host' => $r->Host,
                'database' => $r->db,
                'command' => $r->Command,
                'time' => (int) $r->Time,
                'state' => $r->State,
                'info' => $r->Info,
            ], $rows),
        ]);
    }

    /**
     * Kill a running connection/query by process id.
     */
    public function kill(int $id): JsonResponse
    {
        $this->manager->connection()->statement('KILL '.$id);

        return response()->json(['message' => "Killed process {$id}."]);
    }

    /**
     * Lightweight counter snapshot for the live monitor. The frontend polls
     * this and derives per-second rates from successive samples.
     */
    public function metrics(): JsonResponse
    {
        $db = $this->manager->connection();
        $status = $this->keyValue($db->select('SHOW GLOBAL STATUS'));

        return response()->json([
            'timestamp' => now()->valueOf(),
            'uptime' => (int) ($status['Uptime'] ?? 0),
            'questions' => (float) ($status['Questions'] ?? 0),
            'bytes_received' => (float) ($status['Bytes_received'] ?? 0),
            'bytes_sent' => (float) ($status['Bytes_sent'] ?? 0),
            'threads_connected' => (int) ($status['Threads_connected'] ?? 0),
            'threads_running' => (int) ($status['Threads_running'] ?? 0),
        ]);
    }

    /**
     * Turn SHOW ... rows ({Variable_name, Value}) into an associative array.
     *
     * @param  array<int,object>  $rows
     * @return array<string,string>
     */
    private function keyValue(array $rows): array
    {
        $out = [];
        foreach ($rows as $row) {
            $out[$row->Variable_name] = $row->Value;
        }

        return $out;
    }
}
