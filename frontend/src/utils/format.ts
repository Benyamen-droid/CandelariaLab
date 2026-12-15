import type { Algorithm } from "../model/types";
export const algorithms: Algorithm[] = ["bfs", "dijkstra", "astar"];
export const names = { bfs: "BFS", dijkstra: "Dijkstra", astar: "A*" };
export const number = (n: number | null | undefined, d = 1) =>
  n == null ? "—" : n.toLocaleString("es-PE", { maximumFractionDigits: d });
