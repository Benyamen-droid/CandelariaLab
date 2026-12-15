"""Reconstruye la lectura interactiva sin dependencias de red."""
import json
from pathlib import Path

root = Path(__file__).resolve().parents[1]
doc = json.loads((root / "docs/evidence/puno-evaluation.json").read_text("utf8"))
g = json.loads((root / "data/geographic/puno_centro.json").read_text("utf8"))
nodes = {node["id"]: i for i, node in enumerate(g["nodes"])}
edges = {}
south, west, north, east = g["provenance"]["bounds"]


def xy(lat, lon):
    return [
        round(31 + 661 * (lon - west) / (east - west), 2),
        round(31 + 600 * (north - lat) / (north - south), 2),
    ]


lines = []
for edge in g["edges"]:
    key = edge["id"][:-1]
    if key not in edges:
        edges[key] = len(lines)
        lines.append(
            "M" + " ".join("%s,%s" % tuple(xy(*pt)) for pt in edge["geometry"])
        )


def indices(items):
    return list(dict.fromkeys(edges[x[:-1]] for x in items))


data = {
    "lines": lines,
    "nodes": [xy(n["lat"], n["lon"]) for n in g["nodes"]],
    "A": nodes[doc["start"]],
    "B": nodes[doc["end"]],
    "cases": [],
}
assert [cs["case"] for cs in doc["cases"]] == [
    "original",
    "tramo_cerrado",
    "cierre_tacna",
    "doble_demanda",
    "destino_aislado",
]
for case in doc["cases"]:
    rec = {
        "closed": indices(case["closed_edge_ids"]),
        "blocked": [nodes[n] for n in case["closed_node_ids"]],
        "runs": [],
    }
    for a in ("bfs", "dijkstra", "astar"):
        route = case["routes"][a]
        run = case["simulations"][a]
        metrics = run["final_metrics"]
        assert run["series"][-1] == [metrics[k] for k in doc["series_fields"]]
        rec["runs"].append(
            {
                "path": indices(route["edge_ids"]),
                "hops": route["hops"],
                "cost": route["cost_seconds"],
                "n": route["expanded_count"],
                "count": metrics["scheduled"],
                "mean": metrics["mean_travel_seconds"],
                "detours": run["outside_initial_route"],
                "ticks": run["series"],
                "visited": [
                    nodes[t["node_id"]]
                    for t in route["search_trace"]
                    if t["type"] == "expand"
                ],
            }
        )
    data["cases"].append(rec)
html = (root / "scripts/estudio.html.in").read_text("utf8")
html = html.replace("__WARNING__", doc["warning"]).replace(
    "__DATA__", json.dumps(data, separators=(",", ":"))
)
(root / "frontend/public/experimento.html").write_text(html, encoding="utf8")
print("Estudio generado con 5 escenarios y 3 algoritmos.")
