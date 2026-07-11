"use client";

import { useState } from "react";
import type { NewColumn } from "@/lib/types";

interface Props {
  onSubmit: (input: { name: string; engine?: string; columns: NewColumn[] }) => Promise<void>;
  onCancel: () => void;
}

interface DraftColumn extends NewColumn {
  id: number;
}

const COMMON_TYPES = [
  "INT",
  "BIGINT",
  "VARCHAR(255)",
  "TEXT",
  "DATETIME",
  "TIMESTAMP",
  "DATE",
  "DECIMAL(10,2)",
  "BOOLEAN",
  "JSON",
];

let counter = 0;
const nextId = () => ++counter;

export default function CreateTableForm({ onSubmit, onCancel }: Props) {
  const [name, setName] = useState("");
  const [engine, setEngine] = useState("InnoDB");
  const [columns, setColumns] = useState<DraftColumn[]>([
    { id: nextId(), name: "id", type: "INT", primary: true, auto_increment: true, nullable: false },
  ]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function updateColumn(id: number, patch: Partial<DraftColumn>) {
    setColumns((cols) => cols.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  }

  function addColumn() {
    setColumns((cols) => [
      ...cols,
      { id: nextId(), name: "", type: "VARCHAR(255)", nullable: true },
    ]);
  }

  function removeColumn(id: number) {
    setColumns((cols) => cols.filter((c) => c.id !== id));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!name.trim()) return setError("Table name is required.");
    const cleaned = columns
      .filter((c) => c.name.trim() && c.type.trim())
      .map((c): NewColumn => ({
        name: c.name,
        type: c.type,
        nullable: c.nullable,
        default: c.default,
        auto_increment: c.auto_increment,
        primary: c.primary,
      }));
    if (cleaned.length === 0) return setError("Add at least one column.");
    setSaving(true);
    try {
      await onSubmit({ name: name.trim(), engine, columns: cleaned });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create table");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="card mb-4 space-y-4 p-4">
      {error && (
        <div className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-300">
          {error}
        </div>
      )}
      <div className="flex gap-3">
        <div className="flex-1">
          <label className="mb-1 block text-xs text-[var(--muted)]">Table name</label>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </div>
        <div className="w-40">
          <label className="mb-1 block text-xs text-[var(--muted)]">Engine</label>
          <input className="input" value={engine} onChange={(e) => setEngine(e.target.value)} />
        </div>
      </div>

      <div className="space-y-2">
        <div className="grid grid-cols-12 gap-2 text-xs uppercase text-[var(--muted)]">
          <div className="col-span-3">Name</div>
          <div className="col-span-3">Type</div>
          <div className="col-span-2">Default</div>
          <div className="col-span-1 text-center">Null</div>
          <div className="col-span-1 text-center">PK</div>
          <div className="col-span-1 text-center">AI</div>
          <div className="col-span-1"></div>
        </div>
        {columns.map((col) => (
          <div key={col.id} className="grid grid-cols-12 items-center gap-2">
            <input
              className="input col-span-3 py-1"
              placeholder="column"
              value={col.name}
              onChange={(e) => updateColumn(col.id, { name: e.target.value })}
            />
            <input
              className="input col-span-3 py-1"
              list="column-types"
              value={col.type}
              onChange={(e) => updateColumn(col.id, { type: e.target.value })}
            />
            <input
              className="input col-span-2 py-1"
              placeholder="—"
              value={col.default ?? ""}
              onChange={(e) => updateColumn(col.id, { default: e.target.value })}
            />
            <div className="col-span-1 text-center">
              <input
                type="checkbox"
                checked={!!col.nullable}
                onChange={(e) => updateColumn(col.id, { nullable: e.target.checked })}
              />
            </div>
            <div className="col-span-1 text-center">
              <input
                type="checkbox"
                checked={!!col.primary}
                onChange={(e) => updateColumn(col.id, { primary: e.target.checked })}
              />
            </div>
            <div className="col-span-1 text-center">
              <input
                type="checkbox"
                checked={!!col.auto_increment}
                onChange={(e) => updateColumn(col.id, { auto_increment: e.target.checked })}
              />
            </div>
            <button
              type="button"
              className="col-span-1 text-red-400 hover:text-red-300"
              onClick={() => removeColumn(col.id)}
            >
              ✕
            </button>
          </div>
        ))}
        <datalist id="column-types">
          {COMMON_TYPES.map((t) => (
            <option key={t} value={t} />
          ))}
        </datalist>
        <button type="button" className="btn-secondary" onClick={addColumn}>
          + Add column
        </button>
      </div>

      <div className="flex justify-end gap-2">
        <button type="button" className="btn-secondary" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="btn-primary" disabled={saving}>
          {saving ? "Creating…" : "Create table"}
        </button>
      </div>
    </form>
  );
}
