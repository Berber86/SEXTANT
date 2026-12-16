"use client";

import { useMemo } from "react";
import {
  ReactFlow,
  Background,
  Controls,
  Handle,
  Position,
  type Node,
  type Edge,
  type NodeProps,
  type NodeTypes,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { Lock } from "lucide-react";
import { SPHERES, SPHERE_MAP, STATUS_META, type SphereKey } from "@/lib/spheres";
import { SphereIcon } from "@/components/sphere-icon";
import type { Report } from "@/lib/types";
import { cn } from "@/lib/utils";

export interface GraphNodeData extends Record<string, unknown> {
  sphere: SphereKey;
  score100?: number;
  health?: keyof typeof STATUS_META;
  declared?: "strength" | "bottleneck";
  onOpen?: (sphere: SphereKey) => void;
}

export type GraphNode = Node<GraphNodeData>;

const RADIUS = 215;
const CX = 330;
const CY = 300;

function positionFor(index: number) {
  const angle = ((-90 + index * 30) * Math.PI) / 180;
  return { x: CX + RADIUS * Math.cos(angle) - 52, y: CY + RADIUS * Math.sin(angle) - 40 };
}

function ActiveNode({ data }: NodeProps<GraphNode>) {
  const sphere = SPHERE_MAP[data.sphere];
  const s = data;
  const meta = STATUS_META[s.health ?? "yellow"];
  return (
    <div
      onClick={(e) => {
        e.stopPropagation();
        s.onOpen?.(s.sphere);
      }}
      className="group relative h-[80px] w-[104px] cursor-pointer"
      title={`${sphere.label}: ${s.score100}/100`}
    >
      <div
        className="absolute inset-0 rounded-full opacity-30 blur-md transition-opacity group-hover:opacity-70"
        style={{ background: meta.hex }}
      />
      <div
        className="absolute inset-0 rounded-full border-2 bg-card/95 shadow-lg transition-all group-hover:scale-105"
        style={{ borderColor: meta.hex, boxShadow: `0 0 18px ${meta.hex}66` }}
      >
        <div className="flex h-full flex-col items-center justify-center gap-0.5">
          <SphereIcon name={sphere.icon} className="h-5 w-5" style={{ color: meta.hex }} />
          <span className="px-1 text-center text-[10px] font-semibold leading-tight">{sphere.short}</span>
          <span className="font-mono text-xs font-bold tabular-nums" style={{ color: meta.hex }}>
            {s.score100 ?? "—"}
          </span>
        </div>
      </div>
      <span
        className="absolute -right-1 -top-1 rounded-full border bg-background px-1.5 py-px font-mono text-[8px] tracking-wider"
        style={{ color: meta.hex, borderColor: meta.hex }}
      >
        {s.declared === "strength" ? "СИЛА" : "ЯМА"}
      </span>
      <Handle type="target" position={Position.Right} className="!h-1 !w-1 !border-0 !bg-transparent" />
      <Handle type="source" position={Position.Right} className="!h-1 !w-1 !border-0 !bg-transparent" />
    </div>
  );
}

function LockedNode({ data }: NodeProps<GraphNode>) {
  const sphere = SPHERE_MAP[data.sphere];
  return (
    <div className="relative h-[80px] w-[104px]">
      <div className="absolute inset-0 rounded-full border border-dashed border-zinc-600/70 bg-zinc-900/50 backdrop-blur-[2px]" />
      <div className="flex h-full flex-col items-center justify-center gap-0.5 opacity-55 grayscale">
        <SphereIcon name={sphere.icon} className="h-5 w-5 text-zinc-500" />
        <span className="px-1 text-center text-[10px] leading-tight text-zinc-500">{sphere.short}</span>
        <Lock className="h-3.5 w-3.5 text-zinc-600" />
      </div>
      <span className="absolute -right-1 -top-1 rounded-full border border-zinc-700 bg-background px-1.5 py-px font-mono text-[8px] tracking-wider text-zinc-600">
        LOCKED
      </span>
      <Handle type="target" position={Position.Right} className="!h-1 !w-1 !border-0 !bg-transparent" />
      <Handle type="source" position={Position.Right} className="!h-1 !w-1 !border-0 !bg-transparent" />
    </div>
  );
}

const nodeTypes: NodeTypes = { active: ActiveNode, locked: LockedNode };

function buildGraph(report: Report, onOpen: (s: SphereKey) => void) {
  const activeKeys = report.spheres.map((s) => s.sphere);
  const nodes: GraphNode[] = SPHERES.map((meta, idx) => {
    const res = report.spheres.find((s) => s.sphere === meta.key);
    const pos = positionFor(idx);
    if (res) {
      return {
        id: meta.key,
        type: "active",
        position: pos,
        data: {
          sphere: meta.key,
          score100: res.score100,
          health: res.status,
          declared: res.declared,
          onOpen,
        },
        draggable: false,
      };
    }
    return {
      id: meta.key,
      type: "locked",
      position: pos,
      data: { sphere: meta.key },
      draggable: false,
    };
  });

  // Связи между 4 активными узлами: кольцо + диагонали (K4), натяжение по разнице баллов
  const edges: Edge[] = [];
  const score = (k: SphereKey) => report.spheres.find((s) => s.sphere === k)?.score100 ?? 0;
  for (let i = 0; i < activeKeys.length; i++) {
    for (let j = i + 1; j < activeKeys.length; j++) {
      const a = activeKeys[i];
      const b = activeKeys[j];
      const tension = Math.abs(score(a) - score(b));
      const color = tension > 25 ? "#f59e0b" : "#22d3ee";
      edges.push({
        id: `e-${a}-${b}`,
        source: a,
        target: b,
        animated: true,
        style: { stroke: color, strokeWidth: 1 + Math.min(2.5, tension / 18), opacity: 0.75 },
      });
    }
  }
  return { nodes, edges };
}

export function LifeGraph({
  report,
  onOpen,
  className,
}: {
  report: Report;
  onOpen: (sphere: SphereKey) => void;
  className?: string;
}) {
  const { nodes, edges } = useMemo(() => buildGraph(report, onOpen), [report, onOpen]);

  return (
    <div className={cn("relative h-full w-full", className)}>
      <div className="pointer-events-none absolute left-4 top-3 z-10">
        <div className="font-mono text-[11px] tracking-[0.25em] text-primary">LIFE-GRAPH · 12 СФЕР</div>
        <div className="mt-1 font-mono text-[10px] text-muted-foreground">
          4 АКТИВНЫХ · 8 В ТУМАНЕ ВОЙНЫ · КЛИК ПО УЗЛУ — ДЕТАЛИ
        </div>
      </div>
      <div className="pointer-events-none absolute bottom-3 left-4 z-10 flex flex-wrap gap-3 font-mono text-[10px] text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <i className="inline-block h-2 w-2 rounded-full bg-green-500" /> &gt;70 стойко
        </span>
        <span className="flex items-center gap-1.5">
          <i className="inline-block h-2 w-2 rounded-full bg-yellow-500" /> 45–70 наблюдение
        </span>
        <span className="flex items-center gap-1.5">
          <i className="inline-block h-2 w-2 rounded-full bg-red-500" /> &lt;45 сбой
        </span>
      </div>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        fitView
        fitViewOptions={{ padding: 0.12 }}
        minZoom={0.4}
        maxZoom={1.6}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        proOptions={{ hideAttribution: true }}
        zoomOnScroll={false}
      >
        <Background color="#1e293b" gap={36} />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
}
