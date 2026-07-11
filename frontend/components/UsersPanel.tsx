"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { DbUser, UsersView } from "@/lib/types";

export default function UsersPanel() {
  const [data, setData] = useState<UsersView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [selected, setSelected] = useState<DbUser | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await api.users());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load users");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function dropUser(u: DbUser) {
    if (!confirm(`Drop user '${u.user}'@'${u.host}'? This cannot be undone.`)) return;
    try {
      await api.dropUser(u.user, u.host);
      if (selected && selected.user === u.user && selected.host === u.host) {
        setSelected(null);
      }
      load();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to drop user");
    }
  }

  return (
    <div className="p-6">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-lg font-semibold">User accounts</h2>
        <button className="btn-secondary" onClick={() => setShowCreate((s) => !s)}>
          + New user
        </button>
      </div>

      {error && (
        <div className="mb-4 rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-300">
          {error}
        </div>
      )}

      {showCreate && (
        <CreateUserForm
          onDone={() => {
            setShowCreate(false);
            load();
          }}
          onCancel={() => setShowCreate(false)}
        />
      )}

      {loading && !data && <div className="text-sm text-[var(--muted)]">Loading…</div>}

      {data && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="card overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-[var(--surface-2)] text-left text-xs uppercase text-[var(--muted)]">
                <tr>
                  <th className="px-4 py-2">User</th>
                  <th className="px-4 py-2">Host</th>
                  <th className="px-4 py-2"></th>
                </tr>
              </thead>
              <tbody>
                {data.users.map((u) => {
                  const isSelf =
                    data.current_user === `${u.user}@${u.host}` ||
                    data.current_user.startsWith(`${u.user}@`);
                  const isActive =
                    selected?.user === u.user && selected?.host === u.host;
                  return (
                    <tr
                      key={`${u.user}@${u.host}`}
                      className={`border-t border-[var(--border)] ${
                        isActive ? "bg-[var(--surface-2)]" : "hover:bg-[var(--surface-2)]"
                      }`}
                    >
                      <td className="px-4 py-2">
                        <button
                          className="text-amber-400 hover:underline"
                          onClick={() => setSelected(u)}
                        >
                          {u.user || "(anonymous)"}
                        </button>
                        {isSelf && (
                          <span className="ml-2 text-[10px] uppercase text-[var(--muted)]">
                            you
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2 text-[var(--muted)]">{u.host}</td>
                      <td className="px-4 py-2 text-right">
                        <button
                          className="text-xs text-red-400 hover:underline"
                          onClick={() => dropUser(u)}
                        >
                          Drop
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {data.users.length === 0 && (
                  <tr>
                    <td colSpan={3} className="px-4 py-6 text-center text-[var(--muted)]">
                      No accounts visible (needs access to mysql.user).
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div>
            {selected ? (
              <UserDetail user={selected} onChanged={load} />
            ) : (
              <div className="card p-8 text-center text-sm text-[var(--muted)]">
                Select a user to view privileges.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

const DB_PRIVILEGE_GROUPS: { label: string; privileges: string[] }[] = [
  { label: "Data", privileges: ["SELECT", "INSERT", "UPDATE", "DELETE"] },
  {
    label: "Structure",
    privileges: [
      "CREATE",
      "ALTER",
      "INDEX",
      "DROP",
      "CREATE TEMPORARY TABLES",
      "SHOW VIEW",
      "CREATE ROUTINE",
      "ALTER ROUTINE",
      "EXECUTE",
      "CREATE VIEW",
      "EVENT",
      "TRIGGER",
    ],
  },
  {
    label: "Administration",
    privileges: ["GRANT OPTION", "LOCK TABLES", "REFERENCES"],
  },
];

const ALL_DB_PRIVILEGES = DB_PRIVILEGE_GROUPS.flatMap((g) => g.privileges);

function DatabaseAccess({ user, onChanged }: { user: DbUser; onChanged: () => void }) {
  const [databases, setDatabases] = useState<string[]>([]);
  const [database, setDatabase] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .databases()
      .then((res) =>
        setDatabases(
          res.databases.filter(
            (d) => !["information_schema", "performance_schema", "mysql", "sys"].includes(d),
          ),
        ),
      )
      .catch(() => setDatabases([]));
  }, []);

  useEffect(() => {
    setSelected(new Set());
    setError(null);
    if (!database) return;
    let cancelled = false;
    setLoading(true);
    api
      .userDatabasePrivileges(user.user, user.host, database)
      .then((res) => {
        if (!cancelled) setSelected(new Set(res.privileges));
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load privileges");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user, database]);

  function toggle(priv: string) {
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(priv)) next.delete(priv);
      else next.add(priv);
      return next;
    });
  }

  function toggleGroup(privs: string[], on: boolean) {
    setSelected((s) => {
      const next = new Set(s);
      for (const p of privs) {
        if (on) next.add(p);
        else next.delete(p);
      }
      return next;
    });
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await api.setUserDatabasePrivileges(
        user.user,
        user.host,
        database,
        Array.from(selected),
      );
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save privileges");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mt-4 border-t border-[var(--border)] pt-4">
      <div className="mb-2 text-xs uppercase text-[var(--muted)]">Database access</div>

      <select
        className="input text-sm"
        value={database}
        onChange={(e) => setDatabase(e.target.value)}
      >
        <option value="">Select a database…</option>
        {databases.map((d) => (
          <option key={d} value={d}>
            {d}
          </option>
        ))}
      </select>

      {error && <div className="mt-2 text-sm text-red-400">{error}</div>}
      {loading && <div className="mt-2 text-sm text-[var(--muted)]">Loading privileges…</div>}

      {database && !loading && (
        <>
          <label className="mt-3 flex items-center gap-2 text-xs font-medium">
            <input
              type="checkbox"
              checked={selected.size === ALL_DB_PRIVILEGES.length}
              onChange={(e) => toggleGroup(ALL_DB_PRIVILEGES, e.target.checked)}
            />
            Check all
          </label>

          <div className="mt-2 grid gap-4 sm:grid-cols-3">
            {DB_PRIVILEGE_GROUPS.map((group) => (
              <fieldset
                key={group.label}
                className="rounded-md border border-[var(--border)] p-2"
              >
                <legend className="px-1 text-xs font-medium">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={group.privileges.every((p) => selected.has(p))}
                      onChange={(e) => toggleGroup(group.privileges, e.target.checked)}
                    />
                    {group.label}
                  </label>
                </legend>
                <div className="space-y-1">
                  {group.privileges.map((priv) => (
                    <label
                      key={priv}
                      className="flex items-center gap-2 rounded px-1 py-0.5 font-mono text-xs hover:bg-[var(--surface-2)]"
                    >
                      <input
                        type="checkbox"
                        checked={selected.has(priv)}
                        onChange={() => toggle(priv)}
                      />
                      {priv}
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}
          </div>

          <button className="btn-primary mt-3" disabled={saving} onClick={save}>
            {saving ? "Saving…" : "Save privileges"}
          </button>
        </>
      )}
    </div>
  );
}

function UserDetail({ user, onChanged }: { user: DbUser; onChanged: () => void }) {
  const [grants, setGrants] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    setGrants(null);
    try {
      const res = await api.userGrants(user.user, user.host);
      setGrants(res.grants);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load grants");
    }
  }, [user]);

  useEffect(() => {
    load();
  }, [load]);

  async function savePassword(e: React.FormEvent) {
    e.preventDefault();
    if (!password) return;
    setSaving(true);
    try {
      await api.setUserPassword(user.user, user.host, password);
      setPassword("");
      alert("Password updated.");
      onChanged();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to set password");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="card p-4">
      <h3 className="mb-1 font-semibold">
        <span className="text-amber-400">{user.user || "(anonymous)"}</span>
        <span className="text-[var(--muted)]">@{user.host}</span>
      </h3>

      <div className="mt-3 text-xs uppercase text-[var(--muted)]">Grants</div>
      {error && <div className="mt-1 text-sm text-red-400">{error}</div>}
      {!grants && !error && <div className="mt-1 text-sm text-[var(--muted)]">Loading…</div>}
      {grants && (
        <ul className="mt-1 space-y-1">
          {grants.map((g, i) => (
            <li
              key={i}
              className="rounded bg-[var(--surface-2)] px-3 py-2 font-mono text-xs break-all"
            >
              {g}
            </li>
          ))}
        </ul>
      )}

      <DatabaseAccess user={user} onChanged={load} />

      <form onSubmit={savePassword} className="mt-4 border-t border-[var(--border)] pt-4">
        <div className="mb-1 text-xs uppercase text-[var(--muted)]">Change password</div>
        <div className="flex gap-2">
          <input
            type="password"
            className="input text-sm"
            placeholder="New password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <button type="submit" className="btn-primary" disabled={saving || !password}>
            Set
          </button>
        </div>
      </form>
    </div>
  );
}

function CreateUserForm({
  onDone,
  onCancel,
}: {
  onDone: () => void;
  onCancel: () => void;
}) {
  const [form, setForm] = useState({ user: "", host: "%", password: "" });
  const [allPrivileges, setAllPrivileges] = useState<string[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api
      .userPrivileges()
      .then((res) => setAllPrivileges(res.privileges))
      .catch(() => setAllPrivileges([]));
  }, []);

  function toggle(priv: string) {
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(priv)) next.delete(priv);
      else next.add(priv);
      return next;
    });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.user.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await api.createUser({
        user: form.user.trim(),
        host: form.host.trim() || "%",
        password: form.password || undefined,
        privileges: Array.from(selected),
      });
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create user");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="card mb-6 space-y-4 p-4">
      {error && (
        <div className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div>
          <label className="mb-1 block text-xs font-medium text-[var(--muted)]">
            Username
          </label>
          <input
            autoFocus
            className="input"
            value={form.user}
            onChange={(e) => setForm((f) => ({ ...f, user: e.target.value }))}
            required
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-[var(--muted)]">
            Host
          </label>
          <input
            className="input"
            value={form.host}
            onChange={(e) => setForm((f) => ({ ...f, host: e.target.value }))}
            placeholder="%"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-[var(--muted)]">
            Password
          </label>
          <input
            type="password"
            className="input"
            value={form.password}
            onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
          />
        </div>
      </div>

      <div>
        <div className="mb-2 text-xs font-medium uppercase text-[var(--muted)]">
          Global privileges
        </div>
        <div className="grid grid-cols-2 gap-1 sm:grid-cols-3 lg:grid-cols-4">
          {allPrivileges.map((priv) => (
            <label
              key={priv}
              className="flex items-center gap-2 rounded px-2 py-1 text-xs hover:bg-[var(--surface-2)]"
            >
              <input
                type="checkbox"
                checked={selected.has(priv)}
                onChange={() => toggle(priv)}
              />
              <span className="truncate" title={priv}>
                {priv}
              </span>
            </label>
          ))}
        </div>
      </div>

      <div className="flex gap-2">
        <button type="submit" className="btn-primary" disabled={saving}>
          {saving ? "Creating…" : "Create user"}
        </button>
        <button type="button" className="btn-secondary" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
