"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { StructureView } from "@/lib/types";

export default function StructureTab({
  database,
  table,
}: {
  database: string;
  table: string;
}) {
  const [data, setData] = useState<StructureView | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .structure(database, table)
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load structure"));
  }, [database, table]);

  if (error) {
    return (
      <div className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-300">
        {error}
      </div>
    );
  }

  if (!data) return <div className="text-[var(--muted)]">Loading…</div>;

  return (
    <div className="space-y-8">
      <div>
        <h3 className="mb-2 font-semibold">Columns</h3>
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[var(--surface-2)] text-left text-xs uppercase text-[var(--muted)]">
              <tr>
                <th className="px-4 py-2">Name</th>
                <th className="px-4 py-2">Type</th>
                <th className="px-4 py-2">Nullable</th>
                <th className="px-4 py-2">Default</th>
                <th className="px-4 py-2">Key</th>
                <th className="px-4 py-2">Extra</th>
              </tr>
            </thead>
            <tbody>
              {data.columns.map((c) => (
                <tr key={c.name} className="border-t border-[var(--border)]">
                  <td className="px-4 py-2 font-medium">
                    {c.name}
                    {c.key === "PRI" && <span className="ml-1 text-amber-500">🔑</span>}
                  </td>
                  <td className="px-4 py-2 font-mono text-xs text-[var(--muted)]">{c.type}</td>
                  <td className="px-4 py-2">{c.nullable ? "YES" : "NO"}</td>
                  <td className="px-4 py-2 text-[var(--muted)]">
                    {c.default === null ? <span className="italic">NULL</span> : c.default}
                  </td>
                  <td className="px-4 py-2 text-[var(--muted)]">{c.key || "—"}</td>
                  <td className="px-4 py-2 text-[var(--muted)]">{c.extra || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div>
        <h3 className="mb-2 font-semibold">Indexes</h3>
        {data.indexes.length === 0 ? (
          <div className="card p-4 text-sm text-[var(--muted)]">No indexes.</div>
        ) : (
          <div className="card overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[var(--surface-2)] text-left text-xs uppercase text-[var(--muted)]">
                <tr>
                  <th className="px-4 py-2">Name</th>
                  <th className="px-4 py-2">Unique</th>
                  <th className="px-4 py-2">Type</th>
                  <th className="px-4 py-2">Columns</th>
                </tr>
              </thead>
              <tbody>
                {data.indexes.map((idx) => (
                  <tr key={idx.name} className="border-t border-[var(--border)]">
                    <td className="px-4 py-2 font-medium">{idx.name}</td>
                    <td className="px-4 py-2">{idx.unique ? "YES" : "NO"}</td>
                    <td className="px-4 py-2 text-[var(--muted)]">{idx.type}</td>
                    <td className="px-4 py-2 font-mono text-xs">{idx.columns.join(", ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
