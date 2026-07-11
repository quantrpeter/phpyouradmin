"use client";

import { useCallback, useEffect, useState } from "react";
import { api, formatBytes } from "@/lib/api";
import type { ServerOverview as Overview } from "@/lib/types";
import type { Selection } from "./Workspace";

export default function ServerOverview({
  onSelect,
}: {
  onSelect: (s: Selection) => void;
}) {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [newDb, setNewDb] = useState("");

  const load = useCallback(async () => {
    setError(null);
    try {
      setData(await api.overview());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load overview");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function createDatabase(e: React.FormEvent) {
    e.preventDefault();
    if (!newDb.trim()) return;
    try {
      await api.createDatabase({ name: newDb.trim() });
      setNewDb("");
      setCreating(false);
      load();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to create database");
    }
  }

  async function dropDatabase(name: string) {
    if (!confirm(`Drop database "${name}"? This cannot be undone.`)) return;
    try {
      await api.dropDatabase(name);
      load();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to drop database");
    }
  }

  return (
    <div className="p-6">
      <div className="mb-6 flex items-center justify-between">
        <h2 className="text-lg font-semibold">Server Overview</h2>
        <button className="btn-secondary" onClick={() => setCreating((c) => !c)}>
          + New database
        </button>
      </div>

      {error && (
        <div className="mb-4 rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-300">
          {error}
        </div>
      )}

      {creating && (
        <form onSubmit={createDatabase} className="card mb-4 flex gap-2 p-3">
          <input
            autoFocus
            className="input"
            placeholder="database_name"
            value={newDb}
            onChange={(e) => setNewDb(e.target.value)}
          />
          <button type="submit" className="btn-primary">
            Create
          </button>
        </form>
      )}

      {data && (
        <>
          <div className="mb-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Stat label="MySQL version" value={data.version ?? "—"} />
            <Stat label="Current user" value={data.current_user ?? "—"} />
            <Stat label="Databases" value={String(data.databases.length)} />
            <Stat
              label="Total size"
              value={formatBytes(
                data.databases.reduce((sum, d) => sum + d.size, 0),
              )}
            />
          </div>

          <div className="card overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-[var(--surface-2)] text-left text-xs uppercase text-[var(--muted)]">
                <tr>
                  <th className="px-4 py-2">Database</th>
                  <th className="px-4 py-2">Tables</th>
                  <th className="px-4 py-2">Collation</th>
                  <th className="px-4 py-2 text-right">Size</th>
                  <th className="px-4 py-2"></th>
                </tr>
              </thead>
              <tbody>
                {data.databases.map((db) => (
                  <tr
                    key={db.name}
                    className="border-t border-[var(--border)] hover:bg-[var(--surface-2)]"
                  >
                    <td className="px-4 py-2">
                      <button
                        className="text-amber-400 hover:underline"
                        onClick={() =>
                          onSelect({ view: "database", database: db.name })
                        }
                      >
                        {db.name}
                      </button>
                    </td>
                    <td className="px-4 py-2">{db.tables}</td>
                    <td className="px-4 py-2 text-[var(--muted)]">{db.collation ?? "—"}</td>
                    <td className="px-4 py-2 text-right">{formatBytes(db.size)}</td>
                    <td className="px-4 py-2 text-right">
                      <button
                        className="text-xs text-red-400 hover:underline"
                        onClick={() => dropDatabase(db.name)}
                      >
                        Drop
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="card p-4">
      <div className="text-xs uppercase text-[var(--muted)]">{label}</div>
      <div className="mt-1 truncate text-lg font-semibold" title={value}>
        {value}
      </div>
    </div>
  );
}
