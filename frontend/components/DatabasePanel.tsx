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

type Tab = "tables" | "diagram" | "sql" | "operations";

const TAB_KEY = "database-tab";

function readTab(): Tab {
  if (typeof window === "undefined") return "tables";
  const stored = sessionStorage.getItem(TAB_KEY);
  return stored === "diagram" || stored === "sql" || stored === "operations" ? (stored as Tab) : "tables";
}

export default function DatabasePanel({ database, onSelect, onRefresh }: Props) {
  const [data, setData] = useState<DatabaseView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [tab, setTab] = useState<Tab>(readTab);
  const [analyzingTable, setAnalyzingTable] = useState<string | null>(null);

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

  async function analyzeTable(table: string) {
    setAnalyzingTable(table);
    setMessage(null);
    setError(null);
    try {
      const result = await api.analyzeTable(database, table);
      await load();
      setMessage(result.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to analyze table");
    } finally {
      setAnalyzingTable(null);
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
        <button
          className={`tab ${tab === "operations" ? "tab-active" : ""}`}
          onClick={() => setTab("operations")}
        >
          Operations
        </button>
      </div>

      {error && (
        <div className="mb-4 rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-300">
          {error}
        </div>
      )}

      {message && (
        <div className="mb-4 rounded-md border border-green-500/40 bg-green-500/10 px-3 py-2 text-sm text-green-500">
          {message}
        </div>
      )}

      {tab === "diagram" && <ERDiagram database={database} />}

      {tab === "sql" && <SqlConsole database={database} />}

      {tab === "operations" && (
        <DatabaseOperations
          database={database}
          currentCollation={data?.collation ?? null}
          onRefresh={onRefresh}
          onAnalyzed={async () => {
            onRefresh();
            await load();
          }}
          onSelect={onSelect}
        />
      )}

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
                  <td className="px-4 py-2 text-right">
                    {t.type === "BASE TABLE" ? (
                      <button
                        type="button"
                        className="rounded px-1 text-amber-400 underline-offset-4 hover:underline disabled:cursor-wait disabled:text-[var(--muted)]"
                        onClick={() => analyzeTable(t.name)}
                        disabled={analyzingTable !== null}
                        aria-label={`Analyze ${t.name} and refresh its row estimate`}
                        aria-busy={analyzingTable === t.name}
                        title={`Analyze ${t.name} and refresh its row estimate`}
                      >
                        <span className={analyzingTable === t.name ? "animate-pulse" : ""}>
                          {t.rows ?? "—"}
                        </span>
                      </button>
                    ) : (
                      t.rows ?? "—"
                    )}
                  </td>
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

interface DatabaseOperationsProps {
  database: string;
  currentCollation: string | null;
  onRefresh: () => void;
  onAnalyzed: () => Promise<void>;
  onSelect: (s: Selection) => void;
}

function DatabaseOperations({ database, currentCollation, onRefresh, onAnalyzed, onSelect }: DatabaseOperationsProps) {
  const [renameTo, setRenameTo] = useState("");
  const [adjustPrivsRename, setAdjustPrivsRename] = useState(true);

  const [copyTo, setCopyTo] = useState("");
  const [copyStructure, setCopyStructure] = useState(true);
  const [copyData, setCopyData] = useState(true);
  const [copyCreateDb, setCopyCreateDb] = useState(true);
  const [copyDrop, setCopyDrop] = useState(false);
  const [copyAutoInc, setCopyAutoInc] = useState(true);
  const [copyConstraints, setCopyConstraints] = useState(true);
  const [copyAdjustPrivs, setCopyAdjustPrivs] = useState(true);
  const [copySwitch, setCopySwitch] = useState(false);

  const [newCollation, setNewCollation] = useState(currentCollation ?? "utf8mb4_unicode_ci");
  const [changeAllTables, setChangeAllTables] = useState(false);

  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function doRename() {
    const target = renameTo.trim();
    if (!target || target === database) return;
    if (!confirm(`Rename database "${database}" to "${target}"?`)) return;
    setBusy(true); setMsg(null); setErr(null);
    try {
      await api.renameDatabase(database, target, adjustPrivsRename);
      setMsg(`Renamed to "${target}".`);
      onRefresh();
      onSelect({ view: "database", database: target });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Rename failed");
    } finally {
      setBusy(false);
    }
  }

  async function doCopy() {
    const target = copyTo.trim();
    if (!target) return;
    if (!confirm(`Copy database "${database}" to "${target}"?`)) return;
    setBusy(true); setMsg(null); setErr(null);
    try {
      await api.copyDatabase(database, target, {
        structure: copyStructure,
        data: copyData,
        createDb: copyCreateDb,
        drop: copyDrop,
        autoIncrement: copyAutoInc,
        constraints: copyConstraints,
        adjustPrivileges: copyAdjustPrivs,
      });
      setMsg(`Copied to "${target}".`);
      onRefresh();
      if (copySwitch) onSelect({ view: "database", database: target });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Copy failed");
    } finally {
      setBusy(false);
    }
  }

  async function doCollation() {
    if (!newCollation || newCollation === currentCollation) return;
    if (!confirm(`Change collation of "${database}" to ${newCollation}${changeAllTables ? " (and all tables)" : ""}?`)) return;
    setBusy(true); setMsg(null); setErr(null);
    try {
      await api.alterDatabaseCollation(database, newCollation, changeAllTables);
      setMsg("Collation updated.");
      onRefresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Collation change failed");
    } finally {
      setBusy(false);
    }
  }

  async function doDrop() {
    if (!confirm(`Drop database "${database}"? This cannot be undone.`)) return;
    setBusy(true); setMsg(null); setErr(null);
    try {
      await api.dropDatabase(database);
      onRefresh();
      onSelect({ view: "server" });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Drop failed");
    } finally {
      setBusy(false);
    }
  }

  async function doAnalyze() {
    setBusy(true); setMsg(null); setErr(null);
    try {
      const result = await api.analyzeDatabase(database);
      await onAnalyzed();
      setMsg(result.message);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Analyze failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {msg && (
        <div className="rounded-md border border-green-500/40 bg-green-500/10 px-3 py-2 text-sm text-green-500">
          {msg}
        </div>
      )}
      {err && (
        <div className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-300">
          {err}
        </div>
      )}

      <div className="card p-4">
        <div className="mb-2 flex items-center gap-2 text-sm font-medium">
          <span>📊</span> Analyze tables
        </div>
        <button className="btn-secondary" disabled={busy} onClick={doAnalyze}>
          Analyze all tables
        </button>
      </div>

      {/* Rename database */}
      <div className="card p-4">
        <div className="mb-2 flex items-center gap-2 text-sm font-medium">
          <span>✏️</span> Rename database to
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <input
            className="input w-64"
            placeholder="new_database_name"
            value={renameTo}
            onChange={(e) => setRenameTo(e.target.value)}
            disabled={busy}
          />
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={adjustPrivsRename}
              onChange={(e) => setAdjustPrivsRename(e.target.checked)}
            />
            Adjust privileges
          </label>
          <button className="btn-secondary" disabled={busy || !renameTo.trim()} onClick={doRename}>
            Go
          </button>
        </div>
      </div>

      {/* Remove database */}
      <div className="card p-4">
        <div className="mb-2 flex items-center gap-2 text-sm font-medium text-red-300">
          <span>🗑️</span> Remove database
        </div>
        <p className="mb-2 text-xs text-[var(--muted)]">
          Drop the database (DROP)
        </p>
        <button className="btn-danger" disabled={busy} onClick={doDrop}>
          Drop database
        </button>
      </div>

      {/* Copy database */}
      <div className="card p-4">
        <div className="mb-2 flex items-center gap-2 text-sm font-medium">
          <span>📋</span> Copy database to
        </div>
        <div className="mb-3 flex flex-wrap items-end gap-3">
          <input
            className="input w-64"
            placeholder="target_database_name"
            value={copyTo}
            onChange={(e) => setCopyTo(e.target.value)}
            disabled={busy}
          />
          <button className="btn-secondary" disabled={busy || !copyTo.trim()} onClick={doCopy}>
            Go
          </button>
        </div>

        <div className="grid grid-cols-1 gap-x-8 gap-y-1 text-sm sm:grid-cols-2">
          <label className="flex items-center gap-2">
            <input type="radio" name="copyMode" checked={copyStructure && !copyData} onChange={() => { setCopyStructure(true); setCopyData(false); }} /> Structure only
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" name="copyMode" checked={copyStructure && copyData} onChange={() => { setCopyStructure(true); setCopyData(true); }} /> Structure and data
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" name="copyMode" checked={!copyStructure && copyData} onChange={() => { setCopyStructure(false); setCopyData(true); }} /> Data only
          </label>

          <label className="mt-2 flex items-center gap-2 text-xs">
            <input type="checkbox" checked={copyCreateDb} onChange={(e) => setCopyCreateDb(e.target.checked)} /> CREATE DATABASE before copying
          </label>
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={copyDrop} onChange={(e) => setCopyDrop(e.target.checked)} /> Add DROP TABLE / DROP VIEW
          </label>
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={copyAutoInc} onChange={(e) => setCopyAutoInc(e.target.checked)} /> Add AUTO_INCREMENT value
          </label>
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={copyConstraints} onChange={(e) => setCopyConstraints(e.target.checked)} /> Add constraints
          </label>
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={copyAdjustPrivs} onChange={(e) => setCopyAdjustPrivs(e.target.checked)} /> Adjust privileges
          </label>
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={copySwitch} onChange={(e) => setCopySwitch(e.target.checked)} /> Switch to copied database
          </label>
        </div>
      </div>

      {/* Collation */}
      <div className="card p-4">
        <div className="mb-2 flex items-center gap-2 text-sm font-medium">
          <span>🔤</span> Collation
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <select
            className="input w-64"
            value={newCollation}
            onChange={(e) => setNewCollation(e.target.value)}
            disabled={busy}
          >
            <option value="utf8mb4_unicode_ci">utf8mb4_unicode_ci</option>
            <option value="utf8mb4_general_ci">utf8mb4_general_ci</option>
            <option value="utf8mb4_0900_ai_ci">utf8mb4_0900_ai_ci</option>
            <option value="latin1_swedish_ci">latin1_swedish_ci</option>
            <option value="utf8_general_ci">utf8_general_ci</option>
          </select>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={changeAllTables}
              onChange={(e) => setChangeAllTables(e.target.checked)}
            />
            Change all tables collations
          </label>
          <button className="btn-secondary" disabled={busy || !newCollation || newCollation === currentCollation} onClick={doCollation}>
            Go
          </button>
        </div>
      </div>
    </div>
  );
}
