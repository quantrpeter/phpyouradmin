"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  Panel,
  Position,
  ReactFlow,
  useEdgesState,
  useNodesState,
  type Edge,
  type Node,
  type NodeProps,
  type NodeTypes,
  type ReactFlowInstance,
} from "@xyflow/react";
import ELK, { type ElkNode } from "elkjs/lib/elk.bundled.js";
import "@xyflow/react/dist/style.css";
import { api } from "@/lib/api";
import type { SchemaTable, SchemaView } from "@/lib/types";

const ROW_HEIGHT = 26;
const HEADER_HEIGHT = 38;
const NODE_WIDTH = 240;
const COL_GAP = 320;
const ROW_GAP = 48;

type TableNodeData = { table: SchemaTable };
type TableNodeType = Node<TableNodeData, "table">;

function TableNode({ data }: NodeProps<TableNodeType>) {
  const { table } = data;
  return (
    <div
      className="overflow-hidden rounded-md border border-[var(--border)] bg-[var(--surface)] text-xs shadow-lg"
      style={{ width: NODE_WIDTH }}
    >
      <div className="border-b border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 font-semibold text-[var(--foreground)]">
        {table.name}
      </div>
      <div>
        {table.columns.map((col) => {
          const isPk = col.key === "PRI";
          const isFk = col.key === "MUL";
          return (
            <div
              key={col.name}
              className="relative flex items-center justify-between gap-3 border-b border-[var(--border)] px-3 py-1 last:border-b-0"
              style={{ height: ROW_HEIGHT }}
            >
              <Handle
                type="target"
                position={Position.Left}
                id={col.name}
                className="!h-2 !w-2 !border-none !bg-[var(--accent-2)]"
                style={{ left: -4, opacity: 0 }}
                isConnectable={false}
              />
              <span className="flex items-center gap-1 truncate">
                {isPk && <span title="Primary key" className="text-amber-500">🔑</span>}
                {isFk && <span title="Foreign key" className="text-[var(--accent-2)]">↗</span>}
                <span
                  className={`truncate ${isPk ? "font-semibold text-[var(--foreground)]" : "text-[var(--foreground)]"}`}
                >
                  {col.name}
                </span>
              </span>
              <span className="shrink-0 truncate text-[var(--muted)]">{col.type}</span>
              <Handle
                type="source"
                position={Position.Right}
                id={col.name}
                className="!h-2 !w-2 !border-none !bg-[var(--accent-2)]"
                style={{ right: -4, opacity: 0 }}
                isConnectable={false}
              />
            </div>
          );
        })}
        {table.columns.length === 0 && (
          <div className="px-3 py-2 text-[var(--muted)]">No columns</div>
        )}
      </div>
    </div>
  );
}

const nodeTypes: NodeTypes = { table: TableNode };

/**
 * Simple dependency-free layout: tables are stacked into columns (a rough grid),
 * with each grid column tracking its own running height so tall tables don't
 * overlap their neighbours below. Users can drag nodes to fine-tune.
 */
function layout(tables: SchemaTable[]): TableNodeType[] {
  const cols = Math.max(1, Math.ceil(Math.sqrt(tables.length)));
  const colHeights = new Array<number>(cols).fill(0);

  return tables.map((table, i) => {
    const col = i % cols;
    const x = col * COL_GAP;
    const y = colHeights[col];
    const height = HEADER_HEIGHT + Math.max(1, table.columns.length) * ROW_HEIGHT;
    colHeights[col] = y + height + ROW_GAP;
    return {
      id: table.name,
      type: "table" as const,
      position: { x, y },
      data: { table },
    };
  });
}

function nodeHeight(table: SchemaTable): number {
  return HEADER_HEIGHT + Math.max(1, table.columns.length) * ROW_HEIGHT;
}

const elk = new ELK();

function columnPortY(table: SchemaTable, column: string): number {
  const idx = Math.max(0, table.columns.findIndex((c) => c.name === column));
  return HEADER_HEIGHT + idx * ROW_HEIGHT + ROW_HEIGHT / 2;
}

/**
 * Auto-layout using ELK's layered algorithm with fixed port positions: every
 * FK edge is anchored to the exact row of its column, so ELK orders and
 * places tables to minimize edge crossings and route edges around nodes,
 * accounting for where on each table the edges actually connect.
 */
async function autoLayout(
  nodes: TableNodeType[],
  edges: Edge[],
): Promise<TableNodeType[]> {
  const graph: ElkNode = {
    id: "root",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": "RIGHT",
      "elk.layered.spacing.nodeNodeBetweenLayers": "140",
      "elk.spacing.nodeNode": "60",
      "elk.spacing.componentComponent": "80",
      "elk.separateConnectedComponents": "true",
      "elk.layered.nodePlacement.strategy": "NETWORK_SIMPLEX",
      "elk.layered.crossingMinimization.strategy": "LAYER_SWEEP",
      "elk.layered.thoroughness": "30",
    },
    children: nodes.map((node) => ({
      id: node.id,
      width: NODE_WIDTH,
      height: nodeHeight(node.data.table),
      layoutOptions: { "elk.portConstraints": "FIXED_POS" },
      ports: node.data.table.columns.flatMap((col) => [
        {
          id: `${node.id}::${col.name}::out`,
          x: NODE_WIDTH,
          y: columnPortY(node.data.table, col.name),
        },
        {
          id: `${node.id}::${col.name}::in`,
          x: 0,
          y: columnPortY(node.data.table, col.name),
        },
      ]),
    })),
    edges: edges.map((edge) => ({
      id: edge.id,
      sources: [
        edge.sourceHandle ? `${edge.source}::${edge.sourceHandle}::out` : edge.source,
      ],
      targets: [
        edge.targetHandle ? `${edge.target}::${edge.targetHandle}::in` : edge.target,
      ],
    })),
  };

  const result = await elk.layout(graph);
  const positions = new Map(
    (result.children ?? []).map((child) => [child.id, child]),
  );

  return nodes.map((node) => {
    const pos = positions.get(node.id);
    return pos
      ? { ...node, position: { x: pos.x ?? 0, y: pos.y ?? 0 } }
      : node;
  });
}

function buildEdges(schema: SchemaView): Edge[] {
  return schema.foreignKeys.flatMap((fk) =>
    fk.columns.map((column, i) => {
      const referencedColumn = fk.referencedColumns[i] ?? fk.referencedColumns[0];
      return {
        id: `${fk.table}.${fk.constraint}.${column}`,
        source: fk.table,
        sourceHandle: column,
        target: fk.referencedTable,
        targetHandle: referencedColumn,
        type: "smoothstep",
        animated: true,
        style: { stroke: "var(--accent-2)", strokeWidth: 1.5 },
        markerEnd: { type: MarkerType.ArrowClosed, color: "var(--accent-2)" },
      } satisfies Edge;
    }),
  );
}

export default function ERDiagram({ database }: { database: string }) {
  const [schema, setSchema] = useState<SchemaView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [nodes, setNodes, onNodesChange] = useNodesState<TableNodeType>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [filter, setFilter] = useState("");
  const flowRef = useRef<ReactFlowInstance<TableNodeType, Edge> | null>(null);

  const applyLayout = useCallback(async () => {
    const laidOut = await autoLayout(nodes, edges);
    setNodes(laidOut);
    // Wait for the new positions to render before re-fitting the viewport.
    requestAnimationFrame(() => {
      flowRef.current?.fitView({ padding: 0.15, duration: 300 });
    });
  }, [nodes, edges, setNodes]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setSchema(await api.schema(database));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load schema");
    } finally {
      setLoading(false);
    }
  }, [database]);

  useEffect(() => {
    load();
  }, [load]);

  const computed = useMemo(
    () =>
      schema
        ? { nodes: layout(schema.tables), edges: buildEdges(schema) }
        : { nodes: [], edges: [] },
    [schema],
  );

  useEffect(() => {
    setNodes(computed.nodes);
    setEdges(computed.edges);
  }, [computed, setNodes, setEdges]);

  // Hide tables that don't match the filter, keeping direct FK neighbours
  // of matches visible. Edges to hidden nodes are hidden by React Flow.
  useEffect(() => {
    const query = filter.trim().toLowerCase();
    setNodes((current) => {
      if (!query) {
        return current.map((node) => ({ ...node, hidden: false }));
      }
      const matched = new Set(
        current
          .filter((node) => node.id.toLowerCase().includes(query))
          .map((node) => node.id),
      );
      const visible = new Set(matched);
      for (const edge of computed.edges) {
        if (matched.has(edge.source)) visible.add(edge.target);
        if (matched.has(edge.target)) visible.add(edge.source);
      }
      return current.map((node) => ({ ...node, hidden: !visible.has(node.id) }));
    });
  }, [filter, computed.edges, setNodes]);

  if (loading) {
    return (
      <div className="card flex h-[70vh] items-center justify-center text-sm text-[var(--muted)]">
        Loading schema…
      </div>
    );
  }

  if (error) {
    return (
      <div className="card border-red-500/40 bg-red-500/10 p-4 text-sm text-red-300">
        {error}
      </div>
    );
  }

  if (schema && schema.tables.length === 0) {
    return (
      <div className="card p-8 text-center text-sm text-[var(--muted)]">
        No tables to diagram.
      </div>
    );
  }

  const hasForeignKeys = (schema?.foreignKeys.length ?? 0) > 0;

  return (
    <div className="card relative h-[70vh] overflow-hidden">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        nodeTypes={nodeTypes}
        onInit={(instance) => {
          flowRef.current = instance;
        }}
        fitView
        minZoom={0.1}
        proOptions={{ hideAttribution: true }}
      >
        <Panel position="top-left">
          <input
            className="input w-52 py-1 text-xs"
            placeholder="Filter tables…"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
        </Panel>
        <Panel position="top-right">
          <button className="btn-secondary text-xs" onClick={applyLayout} title="Auto-arrange tables">
            Layout
          </button>
        </Panel>
        <Background variant={BackgroundVariant.Dots} gap={16} color="var(--border)" />
        <Controls showInteractive={false} />
        <MiniMap
          pannable
          zoomable
          nodeColor="var(--surface-2)"
          maskColor="rgba(0,0,0,0.4)"
          style={{ background: "var(--surface)" }}
        />
      </ReactFlow>
      {!hasForeignKeys && (
        <div className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-3 py-1.5 text-xs text-[var(--muted)]">
          No foreign keys found — tables have no defined relationships to draw.
        </div>
      )}
    </div>
  );
}
