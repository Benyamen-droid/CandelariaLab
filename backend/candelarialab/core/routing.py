"""BFS, Dijkstra and A*: stable edge ordering and lazy candidate deletion."""

from time import perf_counter

from .domain import Algorithm
from .graph import Graph
from .structures import FIFO, MinHeap


def route(
    graph: Graph, start: str, end: str, algorithm: Algorithm, costs=None, trace=True
):
    if start not in graph.nodes or end not in graph.nodes:
        raise ValueError("Origen/destino desconocido")
    if algorithm not in ("bfs", "dijkstra", "astar"):
        raise ValueError("Algoritmo desconocido")
    started = perf_counter()
    weights = graph.costs() if costs is None else costs
    distances = {start: 0.0}
    depth = {start: 0}  # tramos desde el origen en el árbol de búsqueda (solo traza)
    previous: dict[str, str] = {}
    expanded: set[str] = set()
    events = []

    def record(kind, node, edge=None):
        # Instrumentación de solo lectura: no altera el orden ni las decisiones.
        if not trace:
            return
        event = {"type": kind, "node_id": node, "edge_id": edge}
        if kind != "finish" and node in distances:
            g, h = distances[node], heuristic(node)
            event |= {
                "g": g,
                "h": h,
                "f": g + h,
                "depth": depth[node],
                # Descubiertos aún no expandidos: frontera real, sin entradas
                # obsoletas del heap perezoso.
                "frontier_size": len(distances) - len(expanded),
                "expanded_count": len(expanded),
            }
        events.append(event)

    def heuristic(node):
        if algorithm == "astar" and graph.heuristic_valid:
            return (
                graph.distance(node, end)
                / graph.scenario.simulation_params.maximum_speed_m_s
            )
        return 0.0

    fifo: FIFO[str] = FIFO()
    heap: MinHeap[tuple[float, str, float]] = MinHeap()
    # A closed origin or destination is unreachable; closed nodes are never crossed.
    if graph.nodes[start].enabled and graph.nodes[end].enabled:
        fifo.push(start)
        heap.push((heuristic(start), start, 0.0))
    while fifo if algorithm == "bfs" else heap:
        if algorithm == "bfs":
            node = fifo.pop()
        else:
            _, node, candidate = heap.pop()
            if candidate != distances[node] or node in expanded:
                continue
        expanded.add(node)
        record("expand", node)
        if node == end:
            break
        for edge_id in graph.adjacency[node]:
            edge = graph.edges[edge_id]
            if not graph.usable(edge_id):
                continue
            candidate = distances[node] + weights[edge_id]
            improve = (
                edge.to not in distances
                if algorithm == "bfs"
                else candidate < distances.get(edge.to, float("inf"))
            )
            if improve:
                distances[edge.to] = candidate
                depth[edge.to] = depth[node] + 1
                previous[edge.to] = edge_id
                record("relax", edge.to, edge_id)
                if algorithm == "bfs":
                    fifo.push(edge.to)
                else:
                    heap.push((candidate + heuristic(edge.to), edge.to, candidate))
    reachable = end in expanded
    edges: list[str] = []
    nodes = [end] if reachable else []
    if reachable:
        while nodes[-1] != start:
            edge_id = previous[nodes[-1]]
            edges.append(edge_id)
            nodes.append(graph.edges[edge_id].from_node)
        nodes.reverse()
        edges.reverse()
    record("finish", end)
    return {
        "algorithm": algorithm,
        "reachable": reachable,
        "node_ids": nodes,
        "edge_ids": edges,
        "hops": len(edges) if reachable else None,
        "cost_seconds": sum(weights[e] for e in edges) if reachable else None,
        "expanded_count": len(expanded),
        "discovered_count": len(distances),
        "search_trace": events,
        "heuristic_warning": "A*: h=0 por geometría/velocidad incompatible"
        if algorithm == "astar" and not graph.heuristic_valid
        else None,
        "elapsed_ms": (perf_counter() - started) * 1000,
    }


def compare(graph: Graph, start: str, end: str):
    costs = graph.costs()
    return {a: route(graph, start, end, a, costs) for a in ("bfs", "dijkstra", "astar")}
