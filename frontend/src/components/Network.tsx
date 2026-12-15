import type { Edge, Scenario, Snapshot } from "../model/types";
type Props = {
  scenario: Scenario;
  route: string[];
  visited: string[];
  frontier?: string[];
  current?: string;
  start: string;
  end: string;
  snapshot?: Snapshot;
  onNode: (id: string) => void;
  onEdge: (id: string) => void;
  disabled: boolean;
};
export function Network({
  scenario: s,
  route,
  visited,
  frontier = [],
  current,
  start,
  end,
  snapshot,
  onNode,
  onEdge,
  disabled,
}: Props) {
  const xs = s.nodes.map((n) => n.x_m),
    ys = s.nodes.map((n) => n.y_m);
  const minX = Math.min(...xs),
    minY = Math.min(...ys),
    width = Math.max(1, Math.max(...xs) - minX),
    height = Math.max(1, Math.max(...ys) - minY);
  const position = (id: string) => {
    const n = s.nodes.find((n) => n.id === id)!;
    return {
      x: 70 + ((n.x_m - minX) / width) * 660,
      y: 65 + ((n.y_m - minY) / height) * 350,
    };
  };
  const segment = (e: Edge) => {
    const a = position(e.from),
      b = position(e.to);
    const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const ox = (-(b.y - a.y) / d) * 6,
      oy = ((b.x - a.x) / d) * 6;
    return {
      x1: a.x + ((b.x - a.x) / d) * 22 + ox,
      y1: a.y + ((b.y - a.y) / d) * 22 + oy,
      x2: b.x - ((b.x - a.x) / d) * 25 + ox,
      y2: b.y - ((b.y - a.y) / d) * 25 + oy,
    };
  };
  return (
    <svg
      viewBox="0 0 800 490"
      role="img"
      aria-label="Red dirigida sintética; controles equivalentes en las tablas"
      className="network"
    >
      <defs>
        <pattern id="grid" width="22" height="22" patternUnits="userSpaceOnUse">
          <circle cx="1" cy="1" r="0.8" fill="#d5ddd6" />
        </pattern>
        <marker
          id="arrow"
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="5"
          markerHeight="5"
          orient="auto-start-reverse"
        >
          <path d="M 0 0 L 10 5 L 0 10 z" fill="context-stroke" />
        </marker>
      </defs>
      <rect width="800" height="490" fill="url(#grid)" />
      {s.edges.map((e) => {
        const enabled = snapshot?.edges[e.id]?.enabled ?? e.enabled;
        const active = route.includes(e.id);
        return (
          <g key={e.id}>
            <line
              {...segment(e)}
              className={
                !enabled
                  ? "edge closed"
                  : active
                    ? "edge route"
                    : (snapshot?.edges[e.id]?.occupancy ??
                        e.background_occupancy_units)
                      ? "edge loaded"
                      : "edge"
              }
              markerEnd="url(#arrow)"
              onClick={() => !disabled && onEdge(e.id)}
            >
              <title>
                {e.id}: {e.from} → {e.to} · {enabled ? "abierto" : "cerrado"}
              </title>
            </line>
          </g>
        );
      })}
      {snapshot?.movements.map((m, i) => {
        const e = s.edges.find((e) => e.id === m.edge_id)!;
        const a = position(e.from),
          b = position(e.to),
          p = 1 - m.remaining_seconds / m.duration_seconds;
        return (
          <g
            key={i}
            transform={`translate(${a.x + (b.x - a.x) * p},${a.y + (b.y - a.y) * p})`}
          >
            <rect x="-9" y="-9" width="18" height="18" rx="4" fill="#b64a2b" />
            <text className="particle" textAnchor="middle" y="4">
              {m.units}
            </text>
            <title>
              {m.units} unidades agregadas en {e.id}
            </title>
          </g>
        );
      })}
      {s.nodes.map((n) => {
        const p = position(n.id);
        return (
          <g
            key={n.id}
            role="button"
            tabIndex={disabled ? -1 : 0}
            aria-label={`Seleccionar nodo ${n.id}`}
            onClick={() => !disabled && onNode(n.id)}
            onKeyDown={(e) => {
              if (!disabled && (e.key === "Enter" || e.key === " ")) {
                e.preventDefault();
                onNode(n.id);
              }
            }}
            transform={`translate(${p.x},${p.y})`}
            className="node"
          >
            <circle
              r="21"
              className={
                n.id === current
                  ? "current"
                  : n.id === start
                    ? "origin"
                    : n.id === end
                      ? "destination"
                      : frontier.includes(n.id)
                        ? "frontier"
                        : visited.includes(n.id)
                          ? "visited"
                          : ""
              }
            />
            <text textAnchor="middle" y="5">
              {n.id}
            </text>
            <text textAnchor="middle" y="37" className="node-caption">
              {n.id === start
                ? "ORIGEN"
                : n.id === end
                  ? "DESTINO"
                  : snapshot?.node_waiting[n.id]
                    ? `${snapshot.node_waiting[n.id]} en espera`
                    : ""}
            </text>
            <title>
              {n.label} · ({n.x_m}, {n.y_m}) m ficticios
            </title>
          </g>
        );
      })}
      <text x="25" y="475" className="axis">
        PLANO CARTESIANO · METROS FICTICIOS · SIN GEORREFERENCIACIÓN
      </text>
    </svg>
  );
}
