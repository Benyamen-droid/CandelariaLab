r"""Comprobaciones adicionales para CandelariaLab 1.3, sin modificar el proyecto.

Ejecutar desde la carpeta que contiene backend y data, con las dependencias instaladas.

    .\.venv\Scripts\python.exe .\scripts\verificar.py
También se puede pasar como argumento la carpeta raíz del proyecto.
Se puede omitir el barrido completo con --rapido.
"""

import argparse
import math
import sys
from collections import Counter
from pathlib import Path


def reference(s):
    """Floyd-Warshall independiente para costos iniciales y número de tramos."""
    index = {n.id: i for i, n in enumerate(s.nodes)}
    opened = {n.id for n in s.nodes if n.enabled}
    n = len(index)
    cost = [[math.inf] * n for _ in range(n)]
    hops = [[math.inf] * n for _ in range(n)]
    for node in opened:
        i = index[node]
        cost[i][i] = hops[i][i] = 0
    p = s.simulation_params
    for e in s.edges:
        if (
            not e.enabled
            or e.from_node not in opened
            or e.to not in opened
            or e.background_occupancy_units == e.occupancy_capacity_units
        ):
            continue
        i, j = index[e.from_node], index[e.to]
        ratio = e.background_occupancy_units / e.occupancy_capacity_units
        weight = (e.length_m / p.walking_speed_m_s) * (
            1 + p.congestion_alpha * ratio**p.congestion_beta
        )
        cost[i][j] = min(cost[i][j], weight)
        hops[i][j] = min(hops[i][j], 1)
    for d in (cost, hops):
        for k, via in enumerate(d):
            for row in d:
                lead = row[k]
                if math.isinf(lead):
                    continue
                for j, tail in enumerate(via):
                    if lead + tail < row[j]:
                        row[j] = lead + tail
    return index, cost, hops


def sweep(s, graph, route):
    index, cost, hops = reference(s)
    weights = graph.costs()
    stats = Counter()
    for x, i in index.items():
        if len(index) > 60 and i % 50 == 0:
            print(f"  {s.id} · {i} de {len(index)} orígenes", flush=True)
        for y, j in index.items():
            if i == j:
                continue
            stats["pares"] += 1
            results = [
                route(graph, x, y, algo, costs=weights, trace=False)
                for algo in ("bfs", "dijkstra", "astar")
            ]
            expected = math.isfinite(cost[i][j])
            if any(r["reachable"] != expected for r in results):
                stats["errores"] += 1
                continue
            if not expected:
                stats["sin_camino"] += 1
                continue
            bfs, dij, astar = results
            if bfs["hops"] != hops[i][j] or any(
                not math.isclose(
                    r["cost_seconds"], cost[i][j], rel_tol=1e-10, abs_tol=1e-9
                )
                for r in (dij, astar)
            ):
                stats["errores"] += 1
                continue
            stats["BFS_mayor_costo"] += int(bfs["cost_seconds"] > cost[i][j] + 1e-8)
            stats["A*_expande_menos"] += int(
                astar["expanded_count"] < dij["expanded_count"]
            )
            stats["expansiones_Dijkstra"] += dij["expanded_count"]
            stats["expansiones_A*"] += astar["expanded_count"]
    print(s.id, dict(stats), "· discrepancias =", stats["errores"])
    return stats


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("proyecto", nargs="?", type=Path, default=Path.cwd())
    parser.add_argument(
        "--rapido", action="store_true", help="Omitir los pares de nodos"
    )
    args = parser.parse_args()
    root = args.proyecto.resolve()
    if not (root / "backend/candelarialab/core/graph.py").is_file():
        parser.error("Indica la carpeta que contiene backend y data.")
    sys.dont_write_bytecode = True
    sys.path.insert(0, str(root / "backend"))
    from candelarialab import VERSION
    from candelarialab.api.scenarios import catalog
    from candelarialab.core.domain import Wave
    from candelarialab.core.graph import Graph
    from candelarialab.core.routing import compare, route
    from candelarialab.core.simulation import simulate

    print("CandelariaLab", VERSION, "· Simulación académica con parámetros ficticios.")
    print(
        "No es una herramienta oficial de evacuación, seguridad pública ni gestión de emergencias."
    )
    cases = catalog()
    s = cases["puno_centro"]
    a, b = s.default_origin, s.default_destination
    graph = Graph(s)
    print(f"\nPuno · {len(s.nodes)} nodos, {len(s.edges)} aristas · {a} a {b}")
    for algo, r in compare(graph, a, b).items():
        run = simulate(s, algo, 42, 180)
        m = run["final_metrics"]
        base = set(r["edge_ids"])
        extra = {
            adm["unit_id"]
            for snap in run["snapshots"]
            for adm in snap["admissions"]
            if adm["edge_id"] not in base
        }
        print(
            f"{algo} · {r['hops']} tramos · costo {r['cost_seconds']:.3f} s · "
            f"{r['expanded_count']} expansiones · llegadas {m['arrived']}/{m['scheduled']} · "
            f"media de llegadas {m['mean_travel_seconds']:.2f} s · "
            f"unidades que usaron algún tramo fuera de la ruta inicial {len(extra)}"
        )

    print("\nPrueba 1. Carga fija de 12/12 en el sentido directo de Jirón Puno.")
    eid = "W1195990995_1F"
    e = graph.edges[eid]
    demo = s.model_copy(deep=True)
    demo.default_origin, demo.default_destination = e.from_node, e.to
    demo.demand_waves = [Wave(tick=0, origin=e.from_node, destination=e.to, units=1)]
    direct = next(edge for edge in demo.edges if edge.id == eid)
    direct.background_occupancy_units = direct.occupancy_capacity_units
    for close in (False, True):
        for edge in demo.edges:
            if edge.id in (eid, "W1195990995_1R"):
                edge.enabled = not close
        for algo, r in compare(Graph(demo), e.from_node, e.to).items():
            m = simulate(demo, algo, 42, 180)["final_metrics"]
            label = "cerrado" if close else "saturado"
            print(
                label,
                algo,
                "· costo",
                r["cost_seconds"],
                "· espera",
                m["waiting"],
                "· llegadas",
                m["arrived"],
                "· media",
                m["mean_travel_seconds"],
            )

    print("\nPrueba 2. Cierre de ambos sentidos con y sin el bloqueo de los cruces.")
    for eid in ("W1195990995_1F", "W189172549_2R"):
        edge = graph.edges[eid]
        ends = {edge.from_node, edge.to}
        for block in (False, True):
            demo = s.model_copy(deep=True)
            for link in demo.edges:
                if (
                    link.osm_way_id == edge.osm_way_id
                    and {link.from_node, link.to} == ends
                ):
                    link.enabled = False
            if block:
                for node in demo.nodes:
                    if node.id in ends - {a, b}:
                        node.enabled = False
            r = route(Graph(demo), a, b, "dijkstra")
            print(
                edge.name, eid, "· bloquea cruces", block, "· costo", r["cost_seconds"]
            )

    print("\nPrueba 3. Colisiones al agrupar sentidos por vía y extremos.")
    groups = {}
    for link in s.edges:
        key = (link.osm_way_id, tuple(sorted([link.from_node, link.to])))
        groups.setdefault(key, []).append(link)
    for links in groups.values():
        if len(links) > 2:
            print(links[0].name, [(link.id, round(link.length_m, 2)) for link in links])

    if not args.rapido:
        print(
            "\nVerificación de todos los pares ordenados distintos. Puede tardar unos minutos."
        )
        total = Counter()
        for case in cases.values():
            stats = sweep(case, Graph(case), route)
            total.update(stats)
            if case.id == "puno_centro" and stats["expansiones_Dijkstra"]:
                saved = 1 - stats["expansiones_A*"] / stats["expansiones_Dijkstra"]
                print(
                    f"Puno · reducción de expansiones de A* frente a Dijkstra {saved:.2%}"
                )
        print("Total de pares", total["pares"], "· discrepancias", total["errores"])
        if total["errores"]:
            return 1
    print(
        "\nEl barrido contrasta rutas estáticas. Los casos de simulación son diagnósticos."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
