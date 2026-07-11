"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import type { QueryHistoryEntry, QueryResponse } from "@/lib/types";
import Modal from "./Modal";

interface Props {
  database?: string;
  initialSql?: string;
}

/** Render the query as a PHP `$sql` string, phpMyAdmin's "Create PHP code" style. */
function generatePhpCode(sql: string): string {
  const escape = (s: string) =>
    s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\$/g, "\\$");

  const lines = sql.trim().split("\n").map(escape);
  if (lines.length === 1) {
    return `$sql = "${lines[0]}";`;
  }
  return lines
    .map((line, i) => {
      const isFirst = i === 0;
      const isLast = i === lines.length - 1;
      const prefix = isFirst ? '$sql = "' : '     . "';
      return `${prefix}${line}${isLast ? '";' : '\\n"'}`;
    })
    .join("\n");
}

export default function SqlConsole({ database, initialSql }: Props) {
  const [sql, setSql] = useState(initialSql ?? "");
  const [result, setResult] = useState<QueryResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [phpCode, setPhpCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [history, setHistory] = useState<QueryHistoryEntry[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [historyFilter, setHistoryFilter] = useState("");

  const filteredHistory = useMemo(() => {
    const q = historyFilter.trim().toLowerCase();
    if (!q) return history;
    return history.filter(
      (entry) =>
        entry.sql.toLowerCase().includes(q) ||
        (entry.database ?? "").toLowerCase().includes(q),
    );
  }, [history, historyFilter]);

  const loadHistory = useCallback(() => {
    api
      .queryHistory()
      .then((res) => setHistory(res.history))
      .catch(() => setHistory([]));
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  async function execute(statement: string) {
    setRunning(true);
    setError(null);
    setResult(null);
    try {
      const res = await api.query(statement, database);
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Query failed");
    } finally {
      setRunning(false);
      loadHistory();
    }
  }

  async function run(explain = false) {
    if (!sql.trim()) return;
    await execute(explain ? `EXPLAIN ${sql.trim()}` : sql);
  }

  function rerun(entry: QueryHistoryEntry) {
    setSql(entry.sql);
    setShowHistory(false);
    execute(entry.sql);
  }

  async function removeHistory(id?: number) {
    if (id === undefined && !confirm("Clear the entire query history?")) return;
    try {
      await api.deleteQueryHistory(id);
      loadHistory();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to delete history");
    }
  }

  function genPhp() {
    if (!sql.trim()) return;
    setPhpCode((current) => (current === null ? generatePhpCode(sql) : null));
    setCopied(false);
  }

  async function copyPhp() {
    if (!phpCode) return;
    await navigator.clipboard.writeText(phpCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      run();
    }
  }

  return (
    <div className="space-y-4">
      <div className="card overflow-hidden">
        <textarea
          className="h-40 w-full resize-y bg-[var(--surface-2)] p-3 font-mono text-sm text-[var(--foreground)] outline-none"
          placeholder="SELECT * FROM ..."
          value={sql}
          onChange={(e) => setSql(e.target.value)}
          onKeyDown={onKeyDown}
          spellCheck={false}
        />
        <div className="flex items-center justify-between border-t border-[var(--border)] px-3 py-2">
          <span className="text-xs text-[var(--muted)]">
            {database ? `Running on ${database}` : "No default database"} · ⌘/Ctrl + Enter to run
          </span>
          <div className="flex gap-2">
            <button
              className="btn-secondary"
              onClick={() => setShowHistory((s) => !s)}
              title="Saved query history"
            >
              History{history.length > 0 ? ` (${history.length})` : ""}
            </button>
            <button
              className="btn-secondary"
              onClick={genPhp}
              disabled={!sql.trim()}
              title="Show this query as PHP code"
            >
              Gen PHP Code
            </button>
            <button
              className="btn-secondary"
              onClick={() => run(true)}
              disabled={running || !sql.trim()}
              title="Run EXPLAIN on this query"
            >
              Explain SQL
            </button>
            <button className="btn-primary" onClick={() => run()} disabled={running}>
              {running ? "Running…" : "Run"}
            </button>
          </div>
        </div>
      </div>

      {showHistory && (
        <Modal title="Query history" wide onClose={() => setShowHistory(false)}>
          <div className="mb-3 flex items-center gap-2">
            <input
              autoFocus
              className="input py-1 text-sm"
              placeholder="Filter history…"
              value={historyFilter}
              onChange={(e) => setHistoryFilter(e.target.value)}
            />
            {history.length > 0 && (
              <button
                className="shrink-0 text-xs text-red-400 hover:underline"
                onClick={() => removeHistory()}
              >
                Clear all
              </button>
            )}
          </div>
          {history.length === 0 ? (
            <div className="py-4 text-center text-sm text-[var(--muted)]">
              No saved queries yet.
            </div>
          ) : filteredHistory.length === 0 ? (
            <div className="py-4 text-center text-sm text-[var(--muted)]">
              No queries match the filter.
            </div>
          ) : (
            <ul className="divide-y divide-[var(--border)]">
              {filteredHistory.map((entry) => (
                <li
                  key={entry.id}
                  className="flex items-center gap-3 px-1 py-2 hover:bg-[var(--surface-2)]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-mono text-xs" title={entry.sql}>
                      {entry.sql}
                    </div>
                    <div className="mt-0.5 text-[10px] text-[var(--muted)]">
                      {entry.database ? `${entry.database} · ` : ""}
                      {new Date(entry.created_at).toLocaleString()}
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-2 text-xs">
                    <button
                      className="text-amber-400 hover:underline"
                      disabled={running}
                      onClick={() => rerun(entry)}
                      title="Load into the editor and run"
                    >
                      Rerun
                    </button>
                    <button
                      className="text-[var(--muted)] hover:text-[var(--foreground)] hover:underline"
                      onClick={() => {
                        setSql(entry.sql);
                        setShowHistory(false);
                      }}
                      title="Load into the editor without running"
                    >
                      Load
                    </button>
                    <button
                      className="text-red-400 hover:underline"
                      onClick={() => removeHistory(entry.id)}
                      title="Delete this entry"
                    >
                      ×
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Modal>
      )}

      {phpCode !== null && (
        <div className="card overflow-hidden">
          <div className="flex items-center justify-between border-b border-[var(--border)] px-3 py-2">
            <span className="text-xs uppercase text-[var(--muted)]">PHP code</span>
            <button className="text-xs text-amber-400 hover:underline" onClick={copyPhp}>
              {copied ? "Copied!" : "Copy"}
            </button>
          </div>
          <pre className="overflow-x-auto bg-[var(--surface-2)] p-3 font-mono text-xs leading-5">
            {phpCode}
          </pre>
        </div>
      )}

      {error && (
        <div className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-3 font-mono text-sm text-red-300">
          {error}
        </div>
      )}

      {result?.type === "affected" && (
        <div className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-3 text-sm text-emerald-300">
          Query OK — {result.affected} row(s) affected ({result.time_ms} ms)
        </div>
      )}

      {result?.type === "result" && (
        <div>
          <div className="mb-2 text-xs text-[var(--muted)]">
            {result.row_count} row(s) · {result.time_ms} ms
          </div>
          {result.columns.length === 0 ? (
            <div className="card p-4 text-sm text-[var(--muted)]">Empty result set.</div>
          ) : (
            <div className="card overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-[var(--surface-2)] text-left text-xs uppercase text-[var(--muted)]">
                  <tr>
                    {result.columns.map((c) => (
                      <th key={c} className="whitespace-nowrap px-3 py-2">
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {result.rows.map((row, i) => (
                    <tr key={i} className="border-t border-[var(--border)] hover:bg-[var(--surface-2)]">
                      {result.columns.map((c) => (
                        <td
                          key={c}
                          className="max-w-xs truncate px-3 py-1.5 font-mono text-xs"
                          title={row[c] === null ? "NULL" : String(row[c])}
                        >
                          {row[c] === null ? (
                            <span className="italic text-[var(--muted)]">NULL</span>
                          ) : (
                            String(row[c])
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
