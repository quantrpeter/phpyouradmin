"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api, formatBytes } from "@/lib/api";
import type {
  MetricsSnapshot,
  ProcessInfo,
  ServerStatus,
  StatusVariable,
} from "@/lib/types";

type Tab = "server" | "processes" | "variables" | "monitor";

const TABS: { key: Tab; label: string }[] = [
  { key: "server", label: "Server" },
  { key: "processes", label: "Processes" },
  { key: "variables", label: "Status variables" },
  { key: "monitor", label: "Monitor" },
];

export default function StatusPanel() {
  const [tab, setTab] = useState<Tab>("server");

  return (
    <div className="p-6">
      <h2 className="mb-4 text-lg font-semibold">Status</h2>

      <div className="mb-4 flex flex-wrap gap-4 border-b border-[var(--border)]">
        {TABS.map((t) => (
          <button
            key={t.key}
            className={`tab ${tab === t.key ? "tab-active" : ""}`}
            onClick={() => setTab(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "server" && <ServerStatusTab />}
      {tab === "processes" && <ProcessesTab />}
      {tab === "variables" && <VariablesTab />}
      {tab === "monitor" && <MonitorTab />}
    </div>
  );
}

function useAsync<T>(fn: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [nonce, setNonce] = useState(0);

  const reload = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    fn()
      .then((d) => {
        if (active) setData(d);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Request failed");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fn, nonce]);

  return { data, error, loading, reload };
}

function ErrorBox({ message }: { message: string }) {
  return (
    <div className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-300">
      {message}
    </div>
  );
}

function formatUptime(seconds: number): string {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const parts = [];
  if (d) parts.push(`${d}d`);
  if (h) parts.push(`${h}h`);
  if (m) parts.push(`${m}m`);
  parts.push(`${s}s`);
  return parts.join(" ");
}

function ServerStatusTab() {
  const fetchStatus = useCallback(() => api.status(), []);
  const { data, error, loading } = useAsync<ServerStatus>(fetchStatus);

  if (loading) return <Loading />;
  if (error) return <ErrorBox message={error} />;
  if (!data) return null;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Stat label="Uptime" value={formatUptime(data.uptime)} />
        <Stat label="Version" value={data.version ?? "—"} />
        <Stat
          label="Total traffic"
          value={formatBytes(data.traffic.total)}
        />
        <Stat
          label="Threads running"
          value={`${data.connections.threads_running} / ${data.connections.threads_connected}`}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card overflow-hidden">
          <TableHeader title="Traffic" />
          <table className="w-full text-sm">
            <tbody>
              <Row2 label="Received" value={formatBytes(data.traffic.received)} sub={`${formatBytes(data.traffic.received_per_hour)}/h`} />
              <Row2 label="Sent" value={formatBytes(data.traffic.sent)} sub={`${formatBytes(data.traffic.sent_per_hour)}/h`} />
              <Row2 label="Total" value={formatBytes(data.traffic.total)} />
            </tbody>
          </table>
        </div>

        <div className="card overflow-hidden">
          <TableHeader title="Connections" />
          <table className="w-full text-sm">
            <tbody>
              <Row2 label="Total" value={data.connections.total.toLocaleString()} sub={`${data.connections.per_hour.toFixed(1)}/h`} />
              <Row2 label="Max concurrent" value={String(data.connections.max_used)} sub={`of ${data.connections.max_allowed} allowed`} />
              <Row2 label="Failed attempts" value={data.connections.aborted_connects.toLocaleString()} sub={`${data.connections.failed_pct.toFixed(2)}%`} />
              <Row2 label="Aborted clients" value={data.connections.aborted_clients.toLocaleString()} />
            </tbody>
          </table>
        </div>

        <div className="card overflow-hidden">
          <TableHeader title="Queries" />
          <table className="w-full text-sm">
            <tbody>
              <Row2 label="Total questions" value={data.queries.total.toLocaleString()} sub={`${data.queries.per_hour.toFixed(1)}/h`} />
              <Row2 label="Slow queries" value={data.queries.slow.toLocaleString()} />
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function ProcessesTab() {
  const fetchProcesses = useCallback(() => api.processes(), []);
  const { data, error, loading, reload } =
    useAsync<{ processes: ProcessInfo[] }>(fetchProcesses);
  const [auto, setAuto] = useState(false);
  const [busy, setBusy] = useState<number | null>(null);

  useEffect(() => {
    if (!auto) return;
    const t = setInterval(reload, 3000);
    return () => clearInterval(t);
  }, [auto, reload]);

  async function kill(id: number) {
    if (!confirm(`Kill process ${id}?`)) return;
    setBusy(id);
    try {
      await api.killProcess(id);
      reload();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to kill process");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      <div className="mb-3 flex items-center gap-3">
        <button className="btn-secondary" onClick={reload}>
          Refresh
        </button>
        <label className="flex items-center gap-2 text-sm text-[var(--muted)]">
          <input
            type="checkbox"
            checked={auto}
            onChange={(e) => setAuto(e.target.checked)}
          />
          Auto refresh (3s)
        </label>
      </div>

      {error && <ErrorBox message={error} />}
      {loading && !data && <Loading />}

      {data && (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[var(--surface-2)] text-left text-xs uppercase text-[var(--muted)]">
              <tr>
                <th className="px-3 py-2">ID</th>
                <th className="px-3 py-2">User</th>
                <th className="px-3 py-2">Host</th>
                <th className="px-3 py-2">DB</th>
                <th className="px-3 py-2">Command</th>
                <th className="px-3 py-2 text-right">Time</th>
                <th className="px-3 py-2">State</th>
                <th className="px-3 py-2">Info</th>
                <th className="px-3 py-2"></th>
              </tr>
            </thead>
            <tbody>
              {data.processes.map((p) => (
                <tr key={p.id} className="border-t border-[var(--border)] align-top">
                  <td className="px-3 py-2">{p.id}</td>
                  <td className="px-3 py-2">{p.user ?? "—"}</td>
                  <td className="px-3 py-2 text-[var(--muted)]">{p.host ?? "—"}</td>
                  <td className="px-3 py-2 text-[var(--muted)]">{p.database ?? "—"}</td>
                  <td className="px-3 py-2">{p.command ?? "—"}</td>
                  <td className="px-3 py-2 text-right">{p.time}</td>
                  <td className="px-3 py-2 text-[var(--muted)]">{p.state ?? "—"}</td>
                  <td className="max-w-xs truncate px-3 py-2 font-mono text-xs" title={p.info ?? ""}>
                    {p.info ?? "—"}
                  </td>
                  <td className="px-3 py-2">
                    <button
                      className="text-xs text-red-400 hover:underline disabled:opacity-50"
                      onClick={() => kill(p.id)}
                      disabled={busy === p.id}
                    >
                      Kill
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function VariablesTab() {
  const fetchVariables = useCallback(() => api.statusVariables(), []);
  const { data, error, loading } =
    useAsync<{ variables: StatusVariable[] }>(fetchVariables);
  const [filter, setFilter] = useState("");

  const visible = useMemo(() => {
    const list = data?.variables ?? [];
    if (!filter) return list;
    const f = filter.toLowerCase();
    return list.filter((v) => v.name.toLowerCase().includes(f));
  }, [data, filter]);

  return (
    <div>
      <input
        className="input mb-3 max-w-xs text-sm"
        placeholder="Filter variables…"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
      />

      {error && <ErrorBox message={error} />}
      {loading && !data && <Loading />}

      {data && (
        <div className="card max-h-[70vh] overflow-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-[var(--surface-2)] text-left text-xs uppercase text-[var(--muted)]">
              <tr>
                <th className="px-4 py-2">Variable</th>
                <th className="px-4 py-2">Value</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((v) => (
                <tr key={v.name} className="border-t border-[var(--border)]">
                  <td className="px-4 py-1.5 font-mono text-xs">{v.name}</td>
                  <td className="px-4 py-1.5 font-mono text-xs text-[var(--muted)]">
                    {v.value}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

const MAX_SAMPLES = 40;

function MonitorTab() {
  const [samples, setSamples] = useState<MetricsSnapshot[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(true);

  useEffect(() => {
    if (!running) return;
    let active = true;

    async function tick() {
      try {
        const m = await api.metrics();
        if (!active) return;
        setError(null);
        setSamples((s) => [...s, m].slice(-MAX_SAMPLES));
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Request failed");
      }
    }

    tick();
    const t = setInterval(tick, 2000);
    return () => {
      active = false;
      clearInterval(t);
    };
  }, [running]);

  // Derive per-second rates from consecutive counter samples.
  const { questionsRate, trafficRate, threads } = useMemo(() => {
    const q: number[] = [];
    const tr: number[] = [];
    const th: number[] = [];
    for (let i = 1; i < samples.length; i++) {
      const a = samples[i - 1];
      const b = samples[i];
      const dt = (b.timestamp - a.timestamp) / 1000 || 1;
      q.push(Math.max(0, (b.questions - a.questions) / dt));
      tr.push(
        Math.max(
          0,
          (b.bytes_sent + b.bytes_received - a.bytes_sent - a.bytes_received) / dt,
        ),
      );
      th.push(b.threads_running);
    }
    return { questionsRate: q, trafficRate: tr, threads: th };
  }, [samples]);

  const latest = samples[samples.length - 1];

  return (
    <div>
      <div className="mb-4 flex items-center gap-3">
        <button className="btn-secondary" onClick={() => setRunning((r) => !r)}>
          {running ? "Pause monitor" : "Resume monitor"}
        </button>
        <span className="text-xs text-[var(--muted)]">
          Sampling every 2s · {samples.length} samples
        </span>
      </div>

      {error && <ErrorBox message={error} />}

      <div className="grid gap-4 lg:grid-cols-3">
        <Chart
          title="Questions / sec"
          values={questionsRate}
          latest={questionsRate[questionsRate.length - 1]}
          format={(n) => n.toFixed(1)}
        />
        <Chart
          title="Traffic / sec"
          values={trafficRate}
          latest={trafficRate[trafficRate.length - 1]}
          format={(n) => `${formatBytes(n)}/s`}
        />
        <Chart
          title="Threads running"
          values={threads}
          latest={latest?.threads_running}
          format={(n) => String(Math.round(n))}
        />
      </div>

      {latest && (
        <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Stat label="Threads connected" value={String(latest.threads_connected)} />
          <Stat label="Threads running" value={String(latest.threads_running)} />
          <Stat label="Total questions" value={latest.questions.toLocaleString()} />
          <Stat label="Uptime" value={formatUptime(latest.uptime)} />
        </div>
      )}
    </div>
  );
}

function Chart({
  title,
  values,
  latest,
  format,
}: {
  title: string;
  values: number[];
  latest: number | undefined;
  format: (n: number) => string;
}) {
  const width = 320;
  const height = 120;
  const max = Math.max(1, ...values);
  const points = values
    .map((v, i) => {
      const x = values.length > 1 ? (i / (values.length - 1)) * width : 0;
      const y = height - (v / max) * (height - 8) - 4;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <div className="card p-4">
      <div className="mb-2 flex items-baseline justify-between">
        <span className="text-xs uppercase text-[var(--muted)]">{title}</span>
        <span className="text-sm font-semibold">
          {latest !== undefined ? format(latest) : "—"}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        className="h-28 w-full"
      >
        {values.length > 1 ? (
          <>
            <polyline
              points={`0,${height} ${points} ${width},${height}`}
              fill="var(--accent-2)"
              opacity={0.12}
            />
            <polyline
              points={points}
              fill="none"
              stroke="var(--accent-2)"
              strokeWidth={2}
              vectorEffect="non-scaling-stroke"
            />
          </>
        ) : (
          <text
            x={width / 2}
            y={height / 2}
            textAnchor="middle"
            className="fill-[var(--muted)] text-xs"
          >
            collecting…
          </text>
        )}
      </svg>
    </div>
  );
}

function Loading() {
  return <div className="text-sm text-[var(--muted)]">Loading…</div>;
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

function TableHeader({ title }: { title: string }) {
  return (
    <div className="border-b border-[var(--border)] bg-[var(--surface-2)] px-4 py-2 text-xs font-semibold uppercase text-[var(--muted)]">
      {title}
    </div>
  );
}

function Row2({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <tr className="border-t border-[var(--border)] first:border-t-0">
      <td className="px-4 py-2 text-[var(--muted)]">{label}</td>
      <td className="px-4 py-2 text-right font-medium">{value}</td>
      <td className="px-4 py-2 text-right text-xs text-[var(--muted)]">{sub ?? ""}</td>
    </tr>
  );
}
