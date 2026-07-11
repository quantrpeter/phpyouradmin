"use client";

import { useCallback, useEffect, useState } from "react";
import Sidebar from "./Sidebar";
import ServerOverview from "./ServerOverview";
import DatabasePanel from "./DatabasePanel";
import TablePanel from "./TablePanel";
import SqlConsole from "./SqlConsole";
import StatusPanel from "./StatusPanel";
import UsersPanel from "./UsersPanel";

export type Selection =
  | { view: "server" }
  | { view: "status" }
  | { view: "users" }
  | { view: "sql"; database?: string }
  | { view: "database"; database: string }
  | {
      view: "table";
      database: string;
      table: string;
      filter?: { column: string; value: string };
    };

const SELECTION_KEY = "workspace-selection";

// Safe to read synchronously: Workspace is only mounted client-side after the
// auth check in app/page.tsx, so it's never part of pre-rendered HTML and
// can't cause a hydration mismatch.
function readSelection(): Selection {
  try {
    const stored = JSON.parse(sessionStorage.getItem(SELECTION_KEY) ?? "");
    const views = ["server", "status", "users", "sql", "database", "table"];
    if (stored && views.includes(stored.view)) return stored as Selection;
  } catch {
    // ignore corrupt/missing value
  }
  return { view: "server" };
}

export default function Workspace() {
  const [selection, setSelection] = useState<Selection>(readSelection);
  const [treeVersion, setTreeVersion] = useState(0);

  useEffect(() => {
    sessionStorage.setItem(SELECTION_KEY, JSON.stringify(selection));
  }, [selection]);

  // Bump to force the sidebar tree (and current panel) to refetch after
  // structural changes like creating/dropping a database or table.
  const refreshTree = useCallback(() => setTreeVersion((v) => v + 1), []);

  return (
    <div className="flex h-screen overflow-hidden">
      <Sidebar
        selection={selection}
        onSelect={setSelection}
        treeVersion={treeVersion}
        onRefresh={refreshTree}
      />
      <main className="flex-1 overflow-auto bg-[var(--background)]">
        {selection.view === "server" && (
          <ServerOverview onSelect={setSelection} />
        )}
        {selection.view === "status" && <StatusPanel />}
        {selection.view === "users" && <UsersPanel />}
        {selection.view === "database" && (
          <DatabasePanel
            key={selection.database}
            database={selection.database}
            onSelect={setSelection}
            onRefresh={refreshTree}
          />
        )}
        {selection.view === "table" && (
          <TablePanel
            key={`${selection.database}.${selection.table}`}
            database={selection.database}
            table={selection.table}
            filter={selection.filter}
            onSelect={setSelection}
            onRefresh={refreshTree}
          />
        )}
        {selection.view === "sql" && (
          <div className="p-6">
            <h2 className="mb-4 text-lg font-semibold">
              SQL Console
              {selection.database ? (
                <span className="ml-2 text-sm font-normal text-[var(--muted)]">
                  on {selection.database}
                </span>
              ) : null}
            </h2>
            <SqlConsole database={selection.database} />
          </div>
        )}
      </main>
    </div>
  );
}
