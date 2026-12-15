import type { Edge, Scenario } from "../model/types";
// Dos segmentos de una misma vía pueden compartir sus cruces y tener geometrías diferentes.
export const segmentKey = (e: Edge) =>
  /^W\d+_\d+[FR]$/.test(e.id) ? e.id.slice(0, -1) : e.id;
export function intersections(s: Scenario, start: string, end: string) {
  const closed = new Set(
    s.nodes.filter((n) => n.enabled === false).map((n) => n.id),
  );
  for (const e of s.edges)
    if (!e.enabled)
      for (const id of [e.from, e.to])
        if (id !== start && id !== end) closed.add(id);
  return closed;
}
export function editsFor(s: Scenario, blocked: Set<string>) {
  return {
    scenario_id: s.id,
    closed_node_ids: s.nodes.filter((n) => blocked.has(n.id)).map((n) => n.id),
    enabled_overrides: Object.fromEntries(
      s.edges.map((e) => [e.id, e.enabled]),
    ),
    occupancy_overrides: Object.fromEntries(
      s.edges.map((e) => [e.id, e.background_occupancy_units]),
    ),
  };
}
export function setSegment(
  s: Scenario,
  edge: Edge,
  enabled: boolean,
): Scenario {
  return {
    ...s,
    edges: s.edges.map((e) =>
      segmentKey(e) === segmentKey(edge) ? { ...e, enabled } : e,
    ),
  };
}
