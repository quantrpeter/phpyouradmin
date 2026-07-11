export interface ServerInfo {
  host: string;
  port: number;
  username: string;
  version: string | null;
}

export interface ConnectResponse {
  token: string;
  server: ServerInfo;
}

export interface DatabaseSummary {
  name: string;
  charset: string | null;
  collation: string | null;
  tables: number;
  size: number;
}

export interface ServerOverview {
  version: string | null;
  current_user: string | null;
  host: string | null;
  port: number | null;
  databases: DatabaseSummary[];
}

export interface TableSummary {
  name: string;
  type: string;
  engine: string | null;
  rows: number | null;
  collation: string | null;
  size: number;
  comment: string | null;
}

export interface DatabaseView {
  database: string;
  charset: string | null;
  collation: string | null;
  tables: TableSummary[];
}

export interface ColumnInfo {
  name: string;
  type: string;
  nullable: boolean;
  default: string | null;
  key: string;
  extra: string;
  collation: string | null;
  comment: string | null;
}

export interface IndexInfo {
  name: string;
  unique: boolean;
  type: string;
  columns: string[];
}

export interface StructureView {
  database: string;
  table: string;
  columns: ColumnInfo[];
  indexes: IndexInfo[];
}

export interface SchemaColumn {
  name: string;
  type: string;
  nullable: boolean;
  key: string;
  extra: string;
}

export interface SchemaTable {
  name: string;
  columns: SchemaColumn[];
}

export interface ForeignKey {
  constraint: string;
  table: string;
  columns: string[];
  referencedTable: string;
  referencedColumns: string[];
}

export interface SchemaView {
  database: string;
  tables: SchemaTable[];
  foreignKeys: ForeignKey[];
}

export interface ServerStatus {
  version: string | null;
  uptime: number;
  started_at: string;
  traffic: {
    received: number;
    sent: number;
    total: number;
    received_per_hour: number;
    sent_per_hour: number;
  };
  connections: {
    total: number;
    per_hour: number;
    max_used: number;
    max_allowed: number;
    aborted_connects: number;
    aborted_clients: number;
    failed_pct: number;
    threads_connected: number;
    threads_running: number;
  };
  queries: {
    total: number;
    per_hour: number;
    slow: number;
  };
}

export interface StatusVariable {
  name: string;
  value: string;
}

export interface ProcessInfo {
  id: number;
  user: string | null;
  host: string | null;
  database: string | null;
  command: string | null;
  time: number;
  state: string | null;
  info: string | null;
}

export interface MetricsSnapshot {
  timestamp: number;
  uptime: number;
  questions: number;
  bytes_received: number;
  bytes_sent: number;
  threads_connected: number;
  threads_running: number;
}

export interface DbUser {
  user: string;
  host: string;
}

export interface UsersView {
  current_user: string;
  users: DbUser[];
}

export type Row = Record<string, unknown>;

export interface RowsView {
  database: string;
  table: string;
  columns: string[];
  primary_key: string[];
  rows: Row[];
  total: number;
  page: number;
  perPage: number;
  pages: number;
}

export interface QueryResult {
  type: "result";
  columns: string[];
  rows: Row[];
  row_count: number;
  time_ms: number;
}

export interface QueryAffected {
  type: "affected";
  affected: number;
  time_ms: number;
}

export type QueryResponse = QueryResult | QueryAffected;

export interface QueryHistoryEntry {
  id: number;
  database: string | null;
  sql: string;
  created_at: string;
}

export interface NewColumn {
  name: string;
  type: string;
  nullable?: boolean;
  default?: string;
  auto_increment?: boolean;
  primary?: boolean;
}
