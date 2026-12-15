import type { Edge, Snapshot } from "../model/types";

/** Grupo visual de unidades en tránsito. Solo cambia posiciones; los conteos
 * provienen literalmente del snapshot del backend. */
export type FlowGroup = {
  key: string;
  edgeId: string;
  progress: number;
  units: number;
};
export type QueueBadge = { edgeId: string; units: number };
export type FlowLayout = {
  groups: FlowGroup[];
  queues: QueueBadge[];
  arrivals: { nodeId: string; units: number }[];
  inTransit: number;
  queued: number;
  aggregated: boolean;
};

export const MAX_VISUAL_GROUPS = 120;

/** Calcula la representación visual de un snapshot.
 * `fraction` (0–1) interpola solo la posición entre ticks; con movimiento
 * reducido se pasa 0 y los grupos saltan de tick en tick. Si hay más grupos
 * que `maxGroups`, se agrupan por tramo conservando la suma de unidades. */
export function flowLayout(
  snapshot: Snapshot | undefined,
  edges: Map<string, Edge>,
  fraction: number,
  tickSeconds = 10,
  maxGroups = MAX_VISUAL_GROUPS,
): FlowLayout {
  if (!snapshot)
    return {
      groups: [],
      queues: [],
      arrivals: [],
      inTransit: 0,
      queued: 0,
      aggregated: false,
    };
  const f = Math.max(0, Math.min(1, fraction));
  let groups: FlowGroup[] = snapshot.movements
    .filter((m) => edges.has(m.edge_id))
    .map((m, i) => ({
      key: `${m.edge_id}:${m.duration_seconds}:${m.remaining_seconds}:${i}`,
      edgeId: m.edge_id,
      units: m.units,
      progress: Math.max(
        0,
        Math.min(
          1,
          1 - (m.remaining_seconds - f * tickSeconds) / m.duration_seconds,
        ),
      ),
    }));
  let aggregated = false;
  if (groups.length > maxGroups) {
    aggregated = true;
    const byEdge = new Map<string, { units: number; weighted: number }>();
    for (const g of groups) {
      const v = byEdge.get(g.edgeId) ?? { units: 0, weighted: 0 };
      v.units += g.units;
      v.weighted += g.progress * g.units;
      byEdge.set(g.edgeId, v);
    }
    groups = [...byEdge].map(([edgeId, v]) => ({
      key: edgeId,
      edgeId,
      units: v.units,
      progress: v.weighted / v.units,
    }));
  }
  const queues = Object.entries(snapshot.edges)
    .filter(([id, e]) => e.queue > 0 && edges.has(id))
    .map(([edgeId, e]) => ({ edgeId, units: e.queue }));
  return {
    groups,
    queues,
    arrivals: (snapshot.arrivals ?? []).map((a) => ({
      nodeId: a.node_id,
      units: a.units,
    })),
    inTransit: groups.reduce((n, g) => n + g.units, 0),
    queued: queues.reduce((n, q) => n + q.units, 0),
    aggregated,
  };
}
