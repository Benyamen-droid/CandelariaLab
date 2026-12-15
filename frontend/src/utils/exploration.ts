import type { Algorithm, Route, TraceEvent } from "../model/types";

/** Estado visual de la búsqueda tras aplicar los primeros `step` eventos de la
 * traza real del backend. Retroceder = recalcular desde la traza (nunca se
 * ejecuta el algoritmo al revés ni se inventan pasos). */
export type ExplorationState = {
  step: number;
  total: number;
  event?: TraceEvent;
  current?: string;
  expanded: Set<string>;
  frontier: Set<string>;
  considered: Set<string>;
  done: boolean;
  /** Últimos valores registrados por el backend; `undefined` = no disponible. */
  g?: number;
  h?: number;
  f?: number;
  depth?: number;
  frontierSize?: number;
  expandedCount: number;
};

export function explorationState(
  route: Route | undefined,
  rawStep: number,
): ExplorationState {
  const trace = route?.search_trace ?? [];
  const step = Math.max(0, Math.min(trace.length, Math.floor(rawStep)));
  const expanded = new Set<string>(),
    discovered = new Set<string>(),
    considered = new Set<string>();
  let current: string | undefined;
  let last: TraceEvent | undefined;
  for (let i = 0; i < step; i++) {
    const e = trace[i];
    if (e.type === "expand") {
      expanded.add(e.node_id);
      discovered.add(e.node_id);
      current = e.node_id;
    } else if (e.type === "relax") {
      discovered.add(e.node_id);
      if (e.edge_id) considered.add(e.edge_id);
    }
    if (e.type !== "finish") last = e;
  }
  const frontier = new Set([...discovered].filter((n) => !expanded.has(n)));
  const done = trace.length > 0 && step === trace.length;
  return {
    step,
    total: trace.length,
    event: step ? trace[step - 1] : undefined,
    current: done ? undefined : current,
    expanded,
    frontier,
    considered,
    done,
    g: last?.g,
    h: last?.h,
    f: last?.f,
    depth: last?.depth,
    frontierSize: last?.frontier_size,
    expandedCount: expanded.size,
  };
}

export const priorityRule: Record<Algorithm, string> = {
  bfs: "Exploración por niveles mediante FIFO",
  dijkstra: "prioridad = distancia acumulada g(n)",
  astar: "f(n) = g(n) + h(n)",
};

export const algorithmExplanation: Record<Algorithm, string> = {
  bfs: "BFS saca de una cola FIFO el nodo descubierto hace más tiempo. Avanza por niveles y encuentra el camino con menos tramos, sin mirar el costo ponderado.",
  dijkstra:
    "Dijkstra saca del heap mínimo el nodo con menor costo acumulado g(n). Con pesos no negativos, cuando expande un nodo su costo ya es el mínimo.",
  astar:
    "A* ordena el heap por f(n) = g(n) + h(n). h(n) estima el costo restante con la distancia en línea recta a la velocidad máxima; al no sobrestimar, obtiene el mismo costo que Dijkstra explorando, en general, menos nodos.",
};

export function describeTraceEvent(
  event: TraceEvent | undefined,
  label: (id: string) => string = (id) => id,
) {
  if (!event) return "Aún no se ha procesado ningún evento de la traza.";
  if (event.type === "expand")
    return `Expande ${label(event.node_id)}: sale de la frontera y se revisan sus tramos de salida.`;
  if (event.type === "relax")
    return `Mejora el camino hacia ${label(event.node_id)} por el tramo ${event.edge_id}; entra o se actualiza en la frontera.`;
  return `Fin de la búsqueda hacia ${label(event.node_id)}.`;
}
