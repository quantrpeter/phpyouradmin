"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api, getServerInfo, formatBytes } from "@/lib/api";
import type { DatabaseSummary, TableSummary } from "@/lib/types";
import type { Selection } from "./Workspace";
import ThemeToggle from "./ThemeToggle";

const EXPANDED_KEY = "sidebar-expanded";

function readExpanded(): Record<string, boolean> {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(sessionStorage.getItem(EXPANDED_KEY) ?? "{}");
  } catch {
    return {};
  }
}

interface Props {
  selection: Selection;
  onSelect: (s: Selection) => void;
  treeVersion: number;
  onRefresh: () => void;
}

export default function Sidebar({ selection, onSelect, treeVersion, onRefresh }: Props) {
  const router = useRouter();
  const [databases, setDatabases] = useState<DatabaseSummary[]>([]);
  const [expanded, setExpanded] = useState<Record<string, boolean>>(readExpanded);
  const [tables, setTables] = useState<Record<string, TableSummary[]>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("");

  const server = getServerInfo();

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.overview();
      setDatabases(data.databases);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load databases");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadTables = useCallback(async (db: string) => {
    try {
      const data = await api.database(db);
      setTables((t) => ({ ...t, [db]: data.tables }));
    } catch {
      setTables((t) => ({ ...t, [db]: [] }));
    }
  }, []);

  const expandedRef = useRef(expanded);
  expandedRef.current = expanded;

  useEffect(() => {
    sessionStorage.setItem(EXPANDED_KEY, JSON.stringify(expanded));
  }, [expanded]);

  useEffect(() => {
    load();
    setTables({});
    for (const [db, open] of Object.entries(expandedRef.current)) {
      if (open) loadTables(db);
    }
  }, [load, loadTables, treeVersion]);

  async function toggle(db: string) {
    const next = !expanded[db];
    setExpanded((e) => ({ ...e, [db]: next }));
    if (next && !tables[db]) {
      loadTables(db);
    }
  }

  async function logout() {
    await api.disconnect();
    router.replace("/login");
  }

  const query = filter.toLowerCase();
  const visible = databases.filter(
    (d) =>
      d.name.toLowerCase().includes(query) ||
      tables[d.name]?.some((t) => t.name.toLowerCase().includes(query)),
  );

  return (
    <aside className="flex h-full w-72 flex-col border-r border-[var(--border)] bg-[var(--surface)]">
      <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
        <button
          onClick={() => onSelect({ view: "server" })}
          className="text-lg font-bold tracking-tight"
        >
          <span>php</span>
          <span className="text-amber-500">Your</span>
          <span>Admin</span>
        </button>
        <div className="flex items-center gap-1">
          <ThemeToggle />
          <button
            onClick={logout}
            title="Disconnect"
            className="rounded p-1 text-[var(--muted)] hover:text-red-400"
          >
            ⏻
          </button>
        </div>
      </div>

      {server && (
        <div className="border-b border-[var(--border)] px-4 py-2 text-xs text-[var(--muted)]">
          <div className="truncate">
            {server.username}@{server.host}:{server.port}
          </div>
          {server.version && <div className="truncate">MySQL {server.version}</div>}
        </div>
      )}

      <div className="grid grid-cols-4 gap-1 border-b border-[var(--border)] px-2 py-2">
        {([
          { key: "server", label: "Server" },
          { key: "status", label: "Status" },
          { key: "users", label: "Users" },
          { key: "sql", label: "SQL" },
        ] as const).map((item) => (
          <button
            key={item.key}
            className={`rounded px-2 py-1 text-xs ${
              selection.view === item.key
                ? "bg-[var(--surface-2)] text-[var(--foreground)]"
                : "text-[var(--muted)] hover:text-[var(--foreground)]"
            }`}
            onClick={() =>
              onSelect(item.key === "sql" ? { view: "sql" } : { view: item.key })
            }
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="flex items-center gap-1 px-2 py-2">
        <input
          className="input py-1 text-xs"
          placeholder="Filter databases & tables…"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        <button
          className="shrink-0 rounded px-2 py-1 text-xl text-[var(--muted)] hover:text-[var(--foreground)]"
          onClick={onRefresh}
          title="Refresh"
        >
          ⟳
        </button>
      </div>

      <div className="flex-1 overflow-auto px-2 pb-4">
        {loading && <div className="px-2 py-1 text-xs text-[var(--muted)]">Loading…</div>}
        {error && <div className="px-2 py-1 text-xs text-red-400">{error}</div>}

        {visible.map((db) => {
          const isOpen = expanded[db.name];
          const dbMatches = db.name.toLowerCase().includes(query);
          const visibleTables = tables[db.name]?.filter(
            (t) => dbMatches || t.name.toLowerCase().includes(query),
          );
          const dbSelected =
            (selection.view === "database" || selection.view === "table") &&
            selection.database === db.name;
          return (
            <div key={db.name}>
              <div
                className={`group flex items-center gap-1 rounded px-1 py-1 text-sm ${
                  dbSelected
                    ? "hover:bg-[var(--surface-3)] text-[var(--color-amber-400)]"
                    : "hover:bg-[var(--surface-3)] hover:text-[var(--foreground)]"
                }`}
              >
                <button
                  onClick={() => toggle(db.name)}
                  className="w-4 shrink-0 text-[var(--muted)] text-xl"
                >
                  {isOpen ? "▾" : "▸"}
                </button>
                <button
                  onClick={() => onSelect({ view: "database", database: db.name })}
                  onDoubleClick={() => toggle(db.name)}
                  className="flex flex-1 items-center gap-2 truncate text-left"
                >
                  <svg
                    className="h-3.5 w-3.5 shrink-0 text-amber-500"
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
                  <span className="truncate">{db.name}</span>
                  <span className="ml-auto shrink-0 text-[10px] text-[var(--muted)]">
                    {db.tables}
                  </span>
                </button>
              </div>

              {isOpen && (
                <div className="ml-5 border-l border-[var(--border)] pl-2">
                  {!tables[db.name] && (
                    <div className="py-1 text-xs text-[var(--muted)]">Loading…</div>
                  )}
                  {visibleTables?.length === 0 && (
                    <div className="py-1 text-xs text-[var(--muted)]">
                      {tables[db.name]?.length === 0 ? "No tables" : "No matching tables"}
                    </div>
                  )}
                  {visibleTables?.map((t) => {
                    const tblSelected =
                      selection.view === "table" &&
                      selection.database === db.name &&
                      selection.table === t.name;
                    return (
                      <button
                        key={t.name}
                        onClick={() =>
                          onSelect({ view: "table", database: db.name, table: t.name })
                        }
                        className={`flex w-full items-center gap-2 truncate rounded px-1 py-0.5 text-left text-sm ${
                          tblSelected
                            ? "bg-[var(--surface-2)] text-amber-400"
                            : "text-[var(--foreground)] hover:bg-[var(--surface-4)]"
                        }`}
                        title={`${t.rows ?? "?"} rows · ${formatBytes(t.size)}`}
                      >
                        <span>▤</span>
                        <span className="truncate">{t.name}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}

        {!loading && visible.length === 0 && !error && (
          <div className="px-2 py-1 text-xs text-[var(--muted)]">No databases</div>
        )}
      </div>
    </aside>
  );
}
