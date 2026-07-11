"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api, ApiError } from "@/lib/api";
import ThemeToggle from "@/components/ThemeToggle";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [form, setForm] = useState(() => ({
    host: searchParams.get("host") ?? "127.0.0.1",
    port: searchParams.get("port") ?? "3306",
    username: searchParams.get("username") ?? "root",
    password: searchParams.get("password") ?? "",
    database: searchParams.get("database") ?? "",
  }));
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const update = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await api.connect({
        host: form.host,
        port: Number(form.port) || 3306,
        username: form.username,
        password: form.password,
        database: form.database || undefined,
      });
      router.push("/");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Connection failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--background)] p-4">
      <div className="absolute right-4 top-4">
        <ThemeToggle />
      </div>
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <h1 className="text-3xl font-bold tracking-tight">
            <span className="text-[var(--foreground)]">php</span>
            <span className="text-amber-500">Your</span>
            <span className="text-[var(--foreground)]">Admin</span>
          </h1>
          <p className="mt-2 text-sm text-[var(--muted)]">
            Connect to a MySQL server to get started
          </p>
        </div>

        <form onSubmit={onSubmit} className="card space-y-4 p-6">
          {error && (
            <div className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-300">
              {error}
            </div>
          )}

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className="mb-1 block text-xs font-medium text-[var(--muted)]">
                Host
              </label>
              <input className="input" value={form.host} onChange={update("host")} required />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--muted)]">
                Port
              </label>
              <input
                type="number"
                min={1}
                max={65535}
                className="input"
                value={form.port}
                onChange={update("port")}
                required
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--muted)]">
              Username
            </label>
            <input
              className="input"
              value={form.username}
              onChange={update("username")}
              required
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
              onChange={update("password")}
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--muted)]">
              Default database <span className="opacity-60">(optional)</span>
            </label>
            <input
              className="input"
              value={form.database}
              onChange={update("database")}
              placeholder="Leave blank to browse all"
            />
          </div>

          <button type="submit" className="btn-primary w-full" disabled={loading}>
            {loading ? "Connecting…" : "Connect"}
          </button>
        </form>

        <p className="mt-4 text-center text-xs text-[var(--muted)]">
          Credentials are encrypted into a token and sent per request. Nothing is
          stored on the server.
        </p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
