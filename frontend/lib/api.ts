import type {
  ConnectResponse,
  DatabaseView,
  MetricsSnapshot,
  NewColumn,
  ProcessInfo,
  QueryHistoryEntry,
  QueryResponse,
  RowsView,
  Row,
  SchemaView,
  ServerOverview,
  ServerStatus,
  StatusVariable,
  StructureView,
  UsersView,
} from "./types";

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000/api";

const TOKEN_KEY = "phpyouradmin.token";
const SERVER_KEY = "phpyouradmin.server";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
    this.name = "ApiError";
  }
}

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string) {
  window.localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken() {
  window.localStorage.removeItem(TOKEN_KEY);
  window.localStorage.removeItem(SERVER_KEY);
}

export function getServerInfo(): ConnectResponse["server"] | null {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem(SERVER_KEY);
  return raw ? JSON.parse(raw) : null;
}

function saveServerInfo(server: ConnectResponse["server"]) {
  window.localStorage.setItem(SERVER_KEY, JSON.stringify(server));
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  query?: Record<string, string | number | undefined>;
  raw?: boolean;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = "GET", body, query, raw } = options;

  let url = `${API_BASE}${path}`;
  if (query) {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== "") params.set(k, String(v));
    }
    const qs = params.toString();
    if (qs) url += `?${qs}`;
  }

  const headers: Record<string, string> = { Accept: "application/json" };
  const token = getToken();
  if (token) headers["X-Connection"] = token;
  if (body !== undefined) headers["Content-Type"] = "application/json";

  const res = await fetch(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (raw) {
    if (!res.ok) {
      const msg = await safeMessage(res);
      throw new ApiError(msg, res.status);
    }
    return res as unknown as T;
  }

  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    throw new ApiError(
      (data as { message?: string })?.message ?? `Request failed (${res.status})`,
      res.status,
    );
  }

  return data as T;
}

async function safeMessage(res: Response): Promise<string> {
  try {
    const data = await res.json();
    return data?.message ?? `Request failed (${res.status})`;
  } catch {
    return `Request failed (${res.status})`;
  }
}

export const api = {
  async connect(input: {
    host: string;
    port: number;
    username: string;
    password: string;
    database?: string;
  }): Promise<ConnectResponse> {
    const data = await request<ConnectResponse>("/auth/connect", {
      method: "POST",
      body: input,
    });
    setToken(data.token);
    saveServerInfo(data.server);
    return data;
  },

  async disconnect(): Promise<void> {
    try {
      await request("/auth/disconnect", { method: "POST" });
    } finally {
      clearToken();
    }
  },

  overview() {
    return request<ServerOverview>("/server/overview");
  },

  status() {
    return request<ServerStatus>("/server/status");
  },

  statusVariables() {
    return request<{ variables: StatusVariable[] }>("/server/status-variables");
  },

  metrics() {
    return request<MetricsSnapshot>("/server/metrics");
  },

  processes() {
    return request<{ processes: ProcessInfo[] }>("/server/processes");
  },

  killProcess(id: number) {
    return request<{ message: string }>(`/server/processes/${id}`, {
      method: "DELETE",
    });
  },

  users() {
    return request<UsersView>("/users");
  },

  userPrivileges() {
    return request<{ privileges: string[] }>("/users/privileges");
  },

  userGrants(user: string, host: string) {
    return request<{ grants: string[] }>("/users/grants", {
      query: { user, host },
    });
  },

  createUser(input: {
    user: string;
    host: string;
    password?: string;
    privileges?: string[];
  }) {
    return request<{ message: string }>("/users", {
      method: "POST",
      body: input,
    });
  },

  userDatabasePrivileges(user: string, host: string, database: string) {
    return request<{ database: string; privileges: string[]; available: string[] }>(
      "/users/database-privileges",
      { query: { user, host, database } },
    );
  },

  setUserDatabasePrivileges(
    user: string,
    host: string,
    database: string,
    privileges: string[],
  ) {
    return request<{ message: string }>("/users/database-privileges", {
      method: "PUT",
      body: { user, host, database, privileges },
    });
  },

  setUserPassword(user: string, host: string, password: string) {
    return request<{ message: string }>("/users/password", {
      method: "PUT",
      body: { user, host, password },
    });
  },

  dropUser(user: string, host: string) {
    return request<{ message: string }>("/users", {
      method: "DELETE",
      body: { user, host },
    });
  },

  databases() {
    return request<{ databases: string[] }>("/databases");
  },

  database(name: string) {
    return request<DatabaseView>(`/databases/${encodeURIComponent(name)}`);
  },

  analyzeDatabase(name: string) {
    return request<{ message: string; tables: number }>(
      `/databases/${encodeURIComponent(name)}/analyze`,
      { method: "POST" },
    );
  },

  schema(name: string) {
    return request<SchemaView>(`/databases/${encodeURIComponent(name)}/schema`);
  },

  createDatabase(input: { name: string; charset?: string; collation?: string }) {
    return request<{ message: string }>("/databases", {
      method: "POST",
      body: input,
    });
  },

  dropDatabase(name: string) {
    return request<{ message: string }>(`/databases/${encodeURIComponent(name)}`, {
      method: "DELETE",
    });
  },

  renameDatabase(oldName: string, newName: string, adjustPrivileges: boolean) {
    return request<{ message: string }>("/databases/rename", {
      method: "POST",
      body: { from: oldName, to: newName, adjustPrivileges },
    });
  },

  copyDatabase(
    from: string,
    to: string,
    options: {
      structure: boolean;
      data: boolean;
      createDb: boolean;
      drop: boolean;
      autoIncrement: boolean;
      constraints: boolean;
      adjustPrivileges: boolean;
    },
  ) {
    return request<{ message: string }>("/databases/copy", {
      method: "POST",
      body: { from, to, ...options },
    });
  },

  alterDatabaseCollation(name: string, collation: string, changeAllTables: boolean) {
    return request<{ message: string }>("/databases/collation", {
      method: "POST",
      body: { database: name, collation, changeAllTables },
    });
  },

  createTable(database: string, input: { name: string; engine?: string; columns: NewColumn[] }) {
    return request<{ message: string }>(
      `/databases/${encodeURIComponent(database)}/tables`,
      { method: "POST", body: input },
    );
  },

  dropTable(database: string, table: string) {
    return request<{ message: string }>(
      `/databases/${encodeURIComponent(database)}/tables/${encodeURIComponent(table)}`,
      { method: "DELETE" },
    );
  },

  truncateTable(database: string, table: string) {
    return request<{ message: string }>(
      `/databases/${encodeURIComponent(database)}/tables/${encodeURIComponent(table)}/truncate`,
      { method: "POST" },
    );
  },

  analyzeTable(database: string, table: string) {
    return request<{ message: string }>(
      `/databases/${encodeURIComponent(database)}/tables/${encodeURIComponent(table)}/analyze`,
      { method: "POST" },
    );
  },

  structure(database: string, table: string) {
    return request<StructureView>(
      `/databases/${encodeURIComponent(database)}/tables/${encodeURIComponent(table)}/structure`,
    );
  },

  rows(
    database: string,
    table: string,
    params: {
      page?: number;
      perPage?: number;
      orderBy?: string;
      direction?: string;
      filterColumn?: string;
      filterValue?: string;
    },
  ) {
    return request<RowsView>(
      `/databases/${encodeURIComponent(database)}/tables/${encodeURIComponent(table)}/rows`,
      { query: params },
    );
  },

  insertRow(database: string, table: string, values: Row) {
    return request<{ message: string; insert_id: string }>(
      `/databases/${encodeURIComponent(database)}/tables/${encodeURIComponent(table)}/rows`,
      { method: "POST", body: { values } },
    );
  },

  updateRow(database: string, table: string, values: Row, keys: Row) {
    return request<{ message: string; affected: number }>(
      `/databases/${encodeURIComponent(database)}/tables/${encodeURIComponent(table)}/rows`,
      { method: "PUT", body: { values, keys } },
    );
  },

  deleteRow(database: string, table: string, keys: Row) {
    return request<{ message: string; affected: number }>(
      `/databases/${encodeURIComponent(database)}/tables/${encodeURIComponent(table)}/rows`,
      { method: "DELETE", body: { keys } },
    );
  },

  query(sql: string, database?: string) {
    return request<QueryResponse>("/query", {
      method: "POST",
      body: { sql, database },
    });
  },

  queryHistory(limit = 100) {
    return request<{ history: QueryHistoryEntry[] }>("/query/history", {
      query: { limit },
    });
  },

  deleteQueryHistory(id?: number) {
    return request<{ message: string }>("/query/history", {
      method: "DELETE",
      body: id !== undefined ? { id } : {},
    });
  },

  exportUrl(database: string, table: string, format: "sql" | "csv"): string {
    return `${API_BASE}/databases/${encodeURIComponent(database)}/tables/${encodeURIComponent(
      table,
    )}/export?format=${format}`;
  },

  async downloadExport(database: string, table: string, format: "sql" | "csv") {
    const res = await request<Response>(
      `/databases/${encodeURIComponent(database)}/tables/${encodeURIComponent(table)}/export`,
      { query: { format }, raw: true },
    );
    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${table}.${format}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  },
};

export function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}
