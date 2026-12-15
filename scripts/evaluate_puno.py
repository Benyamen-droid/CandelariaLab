"""Evaluate the packaged OSM graph, preserving provenance and academic assumptions."""

import json
from datetime import datetime, timezone
from pathlib import Path

from candelarialab import VERSION, WARNING
from candelarialab.api.scenarios import catalog
from candelarialab.core.graph import Graph
from candelarialab.core.routing import compare
from candelarialab.core.simulation import simulate


def main():
    original = catalog()["puno_centro"]
    baseline = compare(
        Graph(original), original.default_origin, original.default_destination
    )
    route = baseline["dijkstra"]["edge_ids"]
    chosen = next(e for e in original.edges if e.id == route[len(route) // 2])

    def close(edge_id):
        result = original.model_copy(deep=True)
        endpoints = set()
        for edge in result.edges:
            if edge.id[:-1] == edge_id[:-1]:
                edge.enabled = False
                endpoints.update((edge.from_node, edge.to))
        assert endpoints
        for node in result.nodes:
            if node.id in endpoints - {result.default_origin, result.default_destination}:
                node.enabled = False
        return result

    closed = close(chosen.id)
    tacna = close("W366765522_1F")
    double = original.model_copy(deep=True)
    double.demand_waves[0].units *= 2
    isolated = original.model_copy(deep=True)
    for e in isolated.edges:
        if e.to == original.default_destination:
            e.enabled = False
            next(n for n in isolated.nodes if n.id == e.from_node).enabled = False
    fields = ["arrived", "waiting", "in_transit", "unreachable"]
    records = []
    for name, s in [
        ("original", original),
        ("tramo_cerrado", closed),
        ("cierre_tacna", tacna),
        ("doble_demanda", double),
        ("destino_aislado", isolated),
    ]:
        results = compare(Graph(s), s.default_origin, s.default_destination)
        assert results["dijkstra"]["cost_seconds"] == results["astar"]["cost_seconds"]
        if name == "destino_aislado":
            assert not any(r["reachable"] for r in results.values())
        simulations = {}
        for algorithm in ("bfs", "dijkstra", "astar"):
            run = simulate(s, algorithm, 42, 180)
            simulations[algorithm] = {
                "seed": 42,
                "duration_ticks": 180,
                "final_metrics": run["final_metrics"],
                "series": [
                    [snap["metrics"][k] for k in fields] for snap in run["snapshots"]
                ],
                "outside_initial_route": len(
                    {
                        a["unit_id"]
                        for snap in run["snapshots"]
                        for a in snap["admissions"]
                        if a["edge_id"] not in results[algorithm]["edge_ids"]
                    }
                ),
                "samples": [
                    {"tick": snap["tick"], "metrics": snap["metrics"]}
                    for snap in run["snapshots"]
                    if snap["tick"] in (0, 60, 119, 179)
                ],
            }
        records.append(
            {
                "case": name,
                "closed_edge_ids": [e.id for e in s.edges if not e.enabled],
                "closed_node_ids": [n.id for n in s.nodes if not n.enabled],
                "demand_waves": [w.model_dump() for w in s.demand_waves],
                "routes": results,
                "simulations": simulations,
            }
        )
    report = {
        "warning": WARNING,
        "timestamp_export_utc": datetime.now(timezone.utc).isoformat(),
        "engine_version": VERSION,
        "scenario_id": original.id,
        "source_type": original.source_type,
        "source_url": original.source_url,
        "provenance": original.provenance.model_dump(),
        "parameters": original.simulation_params.model_dump(),
        "start": original.default_origin,
        "end": original.default_destination,
        "demonstration_edge": chosen.model_dump(by_alias=True),
        "series_fields": fields,
        "cases": records,
        "source_audit": {
            "nodes": [n.model_dump() for n in original.nodes[:10]],
            "edges": [e.model_dump(by_alias=True) for e in original.edges[::2][:10]],
            "scope": "Trazabilidad a nodos, geometrías y nombres OSM. No hay validación de campo ni de aforo.",
        },
    }
    path = Path("docs/evidence/puno-evaluation.json")
    path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    for r in records:
        print(
            r["case"],
            [(a, v["hops"], v["cost_seconds"]) for a, v in r["routes"].items()],
        )
    print(path)


if __name__ == "__main__":
    main()
