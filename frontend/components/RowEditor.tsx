"use client";

import { useState } from "react";
import Modal from "./Modal";
import type { ColumnInfo, Row } from "@/lib/types";

interface Props {
  mode: "insert" | "edit";
  columns: ColumnInfo[];
  initial?: Row;
  onSave: (values: Row) => Promise<void>;
  onClose: () => void;
}

interface FieldState {
  value: string;
  isNull: boolean;
}

function toField(v: unknown): FieldState {
  if (v === null || v === undefined) return { value: "", isNull: true };
  return { value: String(v), isNull: false };
}

export default function RowEditor({ mode, columns, initial, onSave, onClose }: Props) {
  const [fields, setFields] = useState<Record<string, FieldState>>(() => {
    const state: Record<string, FieldState> = {};
    for (const col of columns) {
      state[col.name] = initial
        ? toField(initial[col.name])
        : { value: "", isNull: col.nullable || col.default === null };
    }
    return state;
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function set(name: string, patch: Partial<FieldState>) {
    setFields((f) => ({ ...f, [name]: { ...f[name], ...patch } }));
  }

  async function save() {
    setError(null);
    setSaving(true);
    const values: Row = {};
    for (const col of columns) {
      const f = fields[col.name];
      // Skip auto-increment columns on insert when left blank.
      if (mode === "insert" && col.extra?.includes("auto_increment") && f.value === "" && f.isNull) {
        continue;
      }
      values[col.name] = f.isNull ? null : f.value;
    }
    try {
      await onSave(values);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title={mode === "insert" ? "Insert row" : "Edit row"}
      onClose={onClose}
      footer={
        <>
          <button className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary" onClick={save} disabled={saving}>
            {saving ? "Saving…" : mode === "insert" ? "Insert" : "Save"}
          </button>
        </>
      }
    >
      {error && (
        <div className="mb-3 rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-300">
          {error}
        </div>
      )}
      <div className="space-y-3">
        {columns.map((col) => {
          const f = fields[col.name];
          return (
            <div key={col.name}>
              <div className="mb-1 flex items-center justify-between">
                <label className="text-sm font-medium">
                  {col.name}
                  {col.key === "PRI" && <span className="ml-1 text-amber-500">🔑</span>}
                  <span className="ml-2 text-xs font-normal text-[var(--muted)]">{col.type}</span>
                </label>
                {col.nullable && (
                  <label className="flex items-center gap-1 text-xs text-[var(--muted)]">
                    <input
                      type="checkbox"
                      checked={f.isNull}
                      onChange={(e) => set(col.name, { isNull: e.target.checked })}
                    />
                    NULL
                  </label>
                )}
              </div>
              <input
                className="input"
                disabled={f.isNull}
                value={f.isNull ? "" : f.value}
                placeholder={f.isNull ? "NULL" : col.default ?? ""}
                onChange={(e) => set(col.name, { value: e.target.value, isNull: false })}
              />
            </div>
          );
        })}
      </div>
    </Modal>
  );
}
