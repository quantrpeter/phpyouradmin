<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\ConnectionManager;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ExportController extends Controller
{
    public function __construct(protected ConnectionManager $manager)
    {
    }

    /**
     * Export a table as SQL (CREATE TABLE + INSERTs) or CSV.
     * Query param: format=sql|csv (default sql).
     */
    public function table(Request $request, string $database, string $table): Response
    {
        $format = strtolower((string) $request->query('format', 'sql'));
        $db = $this->manager->connection($database);
        $qualified = ConnectionManager::quoteIdentifier($database).'.'.ConnectionManager::quoteIdentifier($table);

        $rows = array_map(fn ($r) => (array) $r, $db->select('SELECT * FROM '.$qualified));

        if ($format === 'csv') {
            return $this->csv($table, $rows);
        }

        return $this->sql($db, $table, $qualified, $rows);
    }

    /**
     * @param  array<int,array<string,mixed>>  $rows
     */
    protected function csv(string $table, array $rows): StreamedResponse
    {
        $filename = $table.'.csv';

        return response()->streamDownload(function () use ($rows) {
            $out = fopen('php://output', 'w');

            if (! empty($rows)) {
                fputcsv($out, array_keys($rows[0]), ',', '"', '\\');
                foreach ($rows as $row) {
                    fputcsv($out, array_map(fn ($v) => $v ?? '', array_values($row)), ',', '"', '\\');
                }
            }

            fclose($out);
        }, $filename, ['Content-Type' => 'text/csv']);
    }

    /**
     * @param  array<int,array<string,mixed>>  $rows
     */
    protected function sql(\Illuminate\Database\Connection $db, string $table, string $qualified, array $rows): Response
    {
        $createRow = (array) $db->select('SHOW CREATE TABLE '.$qualified)[0];
        $createSql = $createRow['Create Table'] ?? $createRow['Create View'] ?? '';

        $pdo = $db->getPdo();
        $tableIdent = ConnectionManager::quoteIdentifier($table);

        $lines = [];
        $lines[] = '-- phpYourAdmin SQL export';
        $lines[] = '-- Table: '.$table;
        $lines[] = '-- Generated: '.now()->toDateTimeString();
        $lines[] = '';
        $lines[] = 'DROP TABLE IF EXISTS '.$tableIdent.';';
        $lines[] = $createSql.';';
        $lines[] = '';

        if (! empty($rows)) {
            $cols = implode(', ', array_map(
                fn ($c) => ConnectionManager::quoteIdentifier($c),
                array_keys($rows[0])
            ));

            foreach ($rows as $row) {
                $values = array_map(function ($v) use ($pdo) {
                    if ($v === null) {
                        return 'NULL';
                    }
                    if (is_int($v) || is_float($v)) {
                        return (string) $v;
                    }

                    return $pdo->quote((string) $v);
                }, array_values($row));

                $lines[] = 'INSERT INTO '.$tableIdent.' ('.$cols.') VALUES ('.implode(', ', $values).');';
            }
        }

        $content = implode("\n", $lines)."\n";

        return response($content, 200, [
            'Content-Type' => 'application/sql',
            'Content-Disposition' => 'attachment; filename="'.$table.'.sql"',
        ]);
    }
}
