"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { Selection } from "./Workspace";
import BrowseTab from "./BrowseTab";
import StructureTab from "./StructureTab";
import SqlConsole from "./SqlConsole";

interface Props {
  database: string;
  table: string;
  filter?: { column: string; value: string };
  onSelect: (s: Selection) => void;
  onRefresh: () => void;
}

type Tab = "browse" | "structure" | "sql" | "export";

const TABS: { id: Tab; label: string }[] = [
  { id: "browse", label: "Browse" },
  { id: "structure", label: "Structure" },
  { id: "sql", label: "SQL" },
  { id: "export", label: "Export" },
];

const TAB_KEY = "table-tab";

function readTab(): Tab {
  if (typeof window === "undefined") return "browse";
  const stored = sessionStorage.getItem(TAB_KEY);
  return TABS.some((t) => t.id === stored) ? (stored as Tab) : "browse";
}

export default function TablePanel({ database, table, filter, onSelect, onRefresh }: Props) {
  const [tab, setTab] = useState<Tab>(readTab);

  useEffect(() => {
    sessionStorage.setItem(TAB_KEY, tab);
  }, [tab]);

  // Jumping to a linked record always lands on Browse, where the filter applies.
  useEffect(() => {
    if (filter) setTab("browse");
  }, [filter]);

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-[var(--border)] px-6 pt-4">
        <div className="mb-3 flex items-center gap-2 text-sm text-[var(--muted)]">
          <button className="hover:text-amber-400" onClick={() => onSelect({ view: "database", database })}>
            {database}
          </button>
          <span>/</span>
          <span className="font-semibold text-[var(--foreground)]">{table}</span>
        </div>
        <div className="flex gap-1">
          {TABS.map((t) => (
            <button
              key={t.id}
              className={`tab ${tab === t.id ? "tab-active" : ""}`}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-auto p-6">
        {tab === "browse" && (
          <BrowseTab database={database} table={table} filter={filter} onSelect={onSelect} />
        )}
        {tab === "structure" && <StructureTab database={database} table={table} />}
        {tab === "sql" && (
          <SqlConsole
            database={database}
            initialSql={`SELECT * FROM \`${database}\`.\`${table}\` LIMIT 100;`}
          />
        )}
        {tab === "export" && <ExportTab database={database} table={table} onRefresh={onRefresh} onSelect={onSelect} />}
      </div>
    </div>
  );
}

function ExportTab({
  database,
  table,
  onRefresh,
  onSelect,
}: {
  database: string;
  table: string;
  onRefresh: () => void;
  onSelect: (s: Selection) => void;
}) {
  const [busy, setBusy] = useState(false);

  async function download(format: "sql" | "csv") {
    setBusy(true);
    try {
      await api.downloadExport(database, table, format);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Export failed");
    } finally {
      setBusy(false);
    }
  }

  async function truncate() {
    if (!confirm(`Truncate "${table}"? All rows deleted.`)) return;
    try {
      await api.truncateTable(database, table);
      onRefresh();
      alert("Table truncated.");
    } catch (err) {
      alert(err instanceof Error ? err.message : "Truncate failed");
    }
  }

  async function drop() {
    if (!confirm(`Drop table "${table}"?`)) return;
    try {
      await api.dropTable(database, table);
      onRefresh();
      onSelect({ view: "database", database });
    } catch (err) {
      alert(err instanceof Error ? err.message : "Drop failed");
    }
  }

  return (
    <div className="max-w-lg space-y-6">
      <div className="card p-4">
        <h3 className="mb-1 font-semibold">Export</h3>
        <p className="mb-3 text-sm text-[var(--muted)]">
          Download the full table contents.
        </p>
        <div className="flex gap-2">
          <button className="btn-primary" disabled={busy} onClick={() => download("sql")}>
            Export as SQL
          </button>
          <button className="btn-secondary" disabled={busy} onClick={() => download("csv")}>
            Export as CSV
          </button>
        </div>
      </div>

      <div className="card border-red-500/30 p-4">
        <h3 className="mb-1 font-semibold text-red-300">Danger zone</h3>
        <p className="mb-3 text-sm text-[var(--muted)]">
          Destructive operations on this table.
        </p>
        <div className="flex gap-2">
          <button className="btn-secondary" onClick={truncate}>
            Truncate table
          </button>
          <button className="btn-danger" onClick={drop}>
            Drop table
          </button>
        </div>
      </div>
    </div>
  );
}
