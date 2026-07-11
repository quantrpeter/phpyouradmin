"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import type { RowsView, StructureView, Row } from "@/lib/types";
import type { Selection } from "./Workspace";
import RowEditor from "./RowEditor";

interface Props {
  database: string;
  table: string;
  filter?: { column: string; value: string };
  onSelect?: (s: Selection) => void;
}

/** column name -> the table/column its foreign key points at */
type FkMap = Record<string, { table: string; column: string }>;

export default function BrowseTab({ database, table, filter: initialFilter, onSelect }: Props) {
  const [data, setData] = useState<RowsView | null>(null);
  const [structure, setStructure] = useState<StructureView | null>(null);
  const [fkMap, setFkMap] = useState<FkMap>({});
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(50);
  const [orderBy, setOrderBy] = useState<string | undefined>(undefined);
  const [direction, setDirection] = useState<"asc" | "desc">("asc");
  const [filter, setFilter] = useState(initialFilter);

  const [editing, setEditing] = useState<Row | null>(null);
  const [inserting, setInserting] = useState(false);

  // Adopt a new filter when jumping to a linked record (covers same-table
  // FKs too, where this component doesn't remount).
  useEffect(() => {
    setFilter(initialFilter);
    setPage(1);
  }, [initialFilter]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.rows(database, table, {
        page,
        perPage,
        orderBy,
        direction,
        filterColumn: filter?.column,
        filterValue: filter?.value,
      });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load rows");
    } finally {
      setLoading(false);
    }
  }, [database, table, page, perPage, orderBy, direction, filter]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    api.structure(database, table).then(setStructure).catch(() => setStructure(null));
  }, [database, table]);

  useEffect(() => {
    api
      .schema(database)
      .then((schema) => {
        const map: FkMap = {};
        for (const fk of schema.foreignKeys) {
          if (fk.table !== table) continue;
          fk.columns.forEach((col, i) => {
            map[col] = {
              table: fk.referencedTable,
              column: fk.referencedColumns[i] ?? fk.referencedColumns[0],
            };
          });
        }
        setFkMap(map);
      })
      .catch(() => setFkMap({}));
  }, [database, table]);

  const fkColumns = useMemo(() => new Set(Object.keys(fkMap)), [fkMap]);

  function jumpTo(column: string, value: unknown) {
    const target = fkMap[column];
    if (!target || value === null || value === undefined || !onSelect) return;
    onSelect({
      view: "table",
      database,
      table: target.table,
      filter: { column: target.column, value: String(value) },
    });
  }

  function sort(col: string) {
    if (orderBy === col) {
      setDirection((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setOrderBy(col);
      setDirection("asc");
    }
    setPage(1);
  }

  function keysFor(row: Row): Row {
    const pk = data?.primary_key ?? [];
    const source = pk.length > 0 ? pk : (data?.columns ?? []);
    const keys: Row = {};
    for (const k of source) keys[k] = row[k];
    return keys;
  }

  async function remove(row: Row) {
    if (!confirm("Delete this row?")) return;
    try {
      await api.deleteRow(database, table, keysFor(row));
      load();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Delete failed");
    }
  }

  async function saveEdit(values: Row) {
    if (!editing) return;
    await api.updateRow(database, table, values, keysFor(editing));
    load();
  }

  async function saveInsert(values: Row) {
    await api.insertRow(database, table, values);
    load();
  }

  const columns = data?.columns ?? [];

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <button className="btn-primary" onClick={() => setInserting(true)}>
          + Insert row
        </button>
        <div className="text-sm text-[var(--muted)]">
          {data ? (
            <>
              <span className="font-semibold text-[var(--foreground)]">{data.total}</span> rows
              total
            </>
          ) : (
            "—"
          )}
        </div>
        <div className="ml-auto flex items-center gap-2 text-sm">
          <label className="text-[var(--muted)]">Per page</label>
          <select
            className="input w-20 py-1"
            value={perPage}
            onChange={(e) => {
              setPerPage(Number(e.target.value));
              setPage(1);
            }}
          >
            {[25, 50, 100, 200].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </div>
      </div>

      {filter && (
        <div className="mb-3 flex items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
          <span className="text-[var(--muted)]">Filtered:</span>
          <span className="font-mono text-xs">
            {filter.column} = {filter.value}
          </span>
          <button
            className="ml-auto text-xs text-amber-400 hover:underline"
            onClick={() => {
              setFilter(undefined);
              setPage(1);
            }}
          >
            Clear filter
          </button>
        </div>
      )}

      {error && (
        <div className="mb-3 rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-300">
          {error}
        </div>
      )}

      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-[var(--surface-2)] text-left text-xs uppercase text-[var(--muted)]">
            <tr>
              <th className="px-3 py-2 text-right">#</th>
              {columns.map((col) => (
                <th
                  key={col}
                  className="cursor-pointer whitespace-nowrap px-3 py-2 hover:text-[var(--foreground)]"
                  onClick={() => sort(col)}
                >
                  {col}
                  {orderBy === col && <span className="ml-1">{direction === "asc" ? "▲" : "▼"}</span>}
                </th>
              ))}
              <th className="px-3 py-2 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr>
                <td colSpan={columns.length + 2} className="px-3 py-6 text-center text-[var(--muted)]">
                  Loading…
                </td>
              </tr>
            )}
            {!loading &&
              data?.rows.map((row, i) => (
                <tr key={i} className="border-t border-[var(--border)] hover:bg-[var(--surface-2)]">
                  <td className="px-3 py-1.5 text-right text-xs text-[var(--muted)]">
                    {(data.page - 1) * data.perPage + i + 1}
                  </td>
                  {columns.map((col) => {
                    const isFkLink =
                      fkColumns.has(col) && row[col] !== null && row[col] !== undefined;
                    return (
                      <td
                        key={col}
                        className="max-w-xs truncate px-3 py-1.5 font-mono text-xs"
                        title={
                          isFkLink
                            ? `Go to ${fkMap[col].table}.${fkMap[col].column} = ${cellText(row[col])}`
                            : cellText(row[col])
                        }
                      >
                        {isFkLink ? (
                          <button
                            className="text-amber-400 hover:underline"
                            onClick={() => jumpTo(col, row[col])}
                          >
                            {String(row[col])}
                          </button>
                        ) : (
                          renderCell(row[col])
                        )}
                      </td>
                    );
                  })}
                  <td className="whitespace-nowrap px-3 py-1.5 text-right">
                    <div className="flex justify-end gap-2 text-xs">
                      <button className="text-amber-400 hover:underline" onClick={() => setEditing(row)}>
                        Edit
                      </button>
                      <button className="text-red-400 hover:underline" onClick={() => remove(row)}>
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            {!loading && data?.rows.length === 0 && (
              <tr>
                <td colSpan={columns.length + 2} className="px-3 py-6 text-center text-[var(--muted)]">
                  No rows.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {data && data.pages > 1 && (
        <div className="mt-3 flex items-center justify-center gap-2 text-sm">
          <button className="btn-secondary" disabled={page <= 1} onClick={() => setPage(1)}>
            « First
          </button>
          <button className="btn-secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            ‹ Prev
          </button>
          <span className="px-2 text-[var(--muted)]">
            Page {data.page} of {data.pages}
          </span>
          <button
            className="btn-secondary"
            disabled={page >= data.pages}
            onClick={() => setPage((p) => p + 1)}
          >
            Next ›
          </button>
          <button
            className="btn-secondary"
            disabled={page >= data.pages}
            onClick={() => setPage(data.pages)}
          >
            Last »
          </button>
        </div>
      )}

      {inserting && structure && (
        <RowEditor
          mode="insert"
          columns={structure.columns}
          onSave={saveInsert}
          onClose={() => setInserting(false)}
        />
      )}
      {editing && structure && (
        <RowEditor
          mode="edit"
          columns={structure.columns}
          initial={editing}
          onSave={saveEdit}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function cellText(v: unknown): string {
  if (v === null || v === undefined) return "NULL";
  return String(v);
}

function renderCell(v: unknown) {
  if (v === null || v === undefined) {
    return <span className="italic text-[var(--muted)]">NULL</span>;
  }
  return String(v);
}
