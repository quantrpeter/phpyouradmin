"use client";

import { useCallback, useEffect, useState } from "react";
import { api, formatBytes } from "@/lib/api";
import type { DatabaseView, NewColumn } from "@/lib/types";
import type { Selection } from "./Workspace";
import CreateTableForm from "./CreateTableForm";
import ERDiagram from "./ERDiagram";
import SqlConsole from "./SqlConsole";

interface Props {
  database: string;
  onSelect: (s: Selection) => void;
  onRefresh: () => void;
}

type Tab = "tables" | "diagram" | "sql";

const TAB_KEY = "database-tab";

function readTab(): Tab {
  if (typeof window === "undefined") return "tables";
  const stored = sessionStorage.getItem(TAB_KEY);
  return stored === "diagram" || stored === "sql" ? stored : "tables";
}

export default function DatabasePanel({ database, onSelect, onRefresh }: Props) {
  const [data, setData] = useState<DatabaseView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [tab, setTab] = useState<Tab>(readTab);

  useEffect(() => {
    sessionStorage.setItem(TAB_KEY, tab);
  }, [tab]);

  const load = useCallback(async () => {
    setError(null);
    try {
      setData(await api.database(database));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load database");
    }
  }, [database]);

  useEffect(() => {
    load();
  }, [load]);

  async function createTable(input: { name: string; engine?: string; columns: NewColumn[] }) {
    await api.createTable(database, input);
    setShowCreate(false);
    onRefresh();
    load();
  }

  async function dropTable(table: string) {
    if (!confirm(`Drop table "${table}"?`)) return;
    try {
      await api.dropTable(database, table);
      onRefresh();
      load();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to drop table");
    }
  }

  async function truncateTable(table: string) {
    if (!confirm(`Truncate table "${table}"? All rows will be deleted.`)) return;
    try {
      await api.truncateTable(database, table);
      onRefresh();
      load();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to truncate table");
    }
  }

  async function dropDatabase() {
    if (!confirm(`Drop database "${database}"? This cannot be undone.`)) return;
    try {
      await api.dropDatabase(database);
      onRefresh();
      onSelect({ view: "server" });
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to drop database");
    }
  }

  return (
    <div className="p-6">
      <div className="mb-1 flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <svg
            className="h-4 w-4 shrink-0 text-amber-500"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <ellipse cx="12" cy="5" rx="9" ry="3" />
            <path d="M3 5v14a9 3 0 0 0 18 0V5" />
            <path d="M3 12a9 3 0 0 0 18 0" />
          </svg>
          {database}
        </h2>
        <div className="flex gap-2">
          <button
            className="btn-secondary"
            onClick={() => {
              setTab("tables");
              setShowCreate((s) => !s);
            }}
          >
            + New table
          </button>
          <button className="btn-danger" onClick={dropDatabase}>
            Drop database
          </button>
        </div>
      </div>
      {data && (
        <p className="mb-4 text-xs text-[var(--muted)]">
          {data.collation ?? ""} · {data.tables.length} tables
        </p>
      )}

      <div className="mb-4 flex gap-4 border-b border-[var(--border)]">
        <button
          className={`tab ${tab === "tables" ? "tab-active" : ""}`}
          onClick={() => setTab("tables")}
        >
          Tables
        </button>
        <button
          className={`tab ${tab === "diagram" ? "tab-active" : ""}`}
          onClick={() => setTab("diagram")}
        >
          ER diagram
        </button>
        <button
          className={`tab ${tab === "sql" ? "tab-active" : ""}`}
          onClick={() => setTab("sql")}
        >
          SQL
        </button>
      </div>

      {error && (
        <div className="mb-4 rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-300">
          {error}
        </div>
      )}

      {tab === "diagram" && <ERDiagram database={database} />}

      {tab === "sql" && <SqlConsole database={database} />}

      {tab === "tables" && showCreate && (
        <CreateTableForm onSubmit={createTable} onCancel={() => setShowCreate(false)} />
      )}

      {tab === "tables" && data && data.tables.length === 0 && (
        <div className="card p-8 text-center text-sm text-[var(--muted)]">
          No tables in this database yet.
        </div>
      )}

      {tab === "tables" && data && data.tables.length > 0 && (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[var(--surface-2)] text-left text-xs uppercase text-[var(--muted)]">
              <tr>
                <th className="px-4 py-2">Table</th>
                <th className="px-4 py-2 text-right">Rows</th>
                <th className="px-4 py-2">Engine</th>
                <th className="px-4 py-2">Collation</th>
                <th className="px-4 py-2 text-right">Size</th>
                <th className="px-4 py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {data.tables.map((t) => (
                <tr
                  key={t.name}
                  className="border-t border-[var(--border)] hover:bg-[var(--surface-2)]"
                >
                  <td className="px-4 py-2">
                    <button
                      className="text-amber-400 hover:underline"
                      onClick={() =>
                        onSelect({ view: "table", database, table: t.name })
                      }
                    >
                      {t.name}
                    </button>
                  </td>
                  <td className="px-4 py-2 text-right">{t.rows ?? "—"}</td>
                  <td className="px-4 py-2 text-[var(--muted)]">{t.engine ?? "—"}</td>
                  <td className="px-4 py-2 text-[var(--muted)]">{t.collation ?? "—"}</td>
                  <td className="px-4 py-2 text-right">{formatBytes(t.size)}</td>
                  <td className="px-4 py-2">
                    <div className="flex justify-end gap-3 text-xs">
                      <button
                        className="text-[var(--muted)] hover:text-amber-400"
                        onClick={() => truncateTable(t.name)}
                      >
                        Truncate
                      </button>
                      <button
                        className="text-red-400 hover:underline"
                        onClick={() => dropTable(t.name)}
                      >
                        Drop
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
