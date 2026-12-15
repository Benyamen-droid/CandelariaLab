"""Reproducible experiments and real-wall-time benchmarks (run from project root)."""

import csv
import json
import platform
import statistics
import sys
from datetime import UTC, datetime
from pathlib import Path

from candelarialab import VERSION, WARNING
from candelarialab.api.scenarios import catalog
from candelarialab.core.domain import Scenario
from candelarialab.core.graph import Graph
from candelarialab.core.routing import compare, route
from candelarialab.core.simulation import simulate

OUT = Path("docs/evidence")


def generated(n):
    raw = catalog()["normal"].model_dump(by_alias=True)
    raw["nodes"] = [
        {"id": f"N{i:03}", "label": f"Ficticio {i}", "x_m": i * 10, "y_m": 0}
        for i in range(n)
    ]
    template = raw["edges"][0]
    raw["edges"] = [
        dict(
            template,
            id=f"E{i:03}_{j:03}",
            **{"from": f"N{i:03}", "to": f"N{j:03}", "length_m": abs(i - j) * 10 + 5},
        )
        for i in range(n)
        for j in (i + 1, i + 3)
        if j < n
    ]
    raw["demand_waves"] = []
    return Scenario.model_validate(raw)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    routes, flows, benchmarks = [], [], []
    pairs = [
        ("S0", "S11"),
        ("S0", "S3"),
        ("S4", "S7"),
        ("S8", "S3"),
        ("S11", "S0"),
        ("S2", "S9"),
    ]
    for name, s in catalog().items():
        if s.source_type != "synthetic":
            continue
        g = Graph(s)
        for start, end in pairs:
            results = compare(g, start, end)
            assert (
                results["astar"]["cost_seconds"] == results["dijkstra"]["cost_seconds"]
            )
            for a, r in results.items():
                routes.append({"scenario": name, "start": start, "end": end, **r})
        for a in ("bfs", "dijkstra", "astar"):
            for seed in (42, 123, 2026):
                r = simulate(s, a, seed, 120)
                flows.append(
                    {
                        "scenario": name,
                        "algorithm": a,
                        "seed": seed,
                        **r["final_metrics"],
                    }
                )
    for n in (12, 50, 100, 300):
        g = Graph(generated(n))
        for a in ("bfs", "dijkstra", "astar"):
            for _ in range(5):
                route(g, "N000", f"N{n - 1:03}", a)
            samples = [
                route(g, "N000", f"N{n - 1:03}", a)["elapsed_ms"] for _ in range(30)
            ]
            benchmarks.append(
                {
                    "nodes": n,
                    "edges": len(g.edges),
                    "density": len(g.edges) / (n * (n - 1)),
                    "algorithm": a,
                    "repetitions": 30,
                    "warmup": 5,
                    "median_ms": statistics.median(samples),
                    "p95_ms": sorted(samples)[28],
                }
            )
    evidence = {
        "warning": WARNING,
        "timestamp_export_utc": datetime.now(UTC).isoformat(),
        "schema_version": "1.0.0",
        "source_type": "synthetic",
        "source_url": None,
        "modified_edges": {},
        "engine_version": VERSION,
        "runtime": sys.version,
        "platform": platform.platform(),
        "processor": platform.processor(),
        "pairs": pairs,
        "routes": routes,
        "flows": flows,
        "benchmarks": benchmarks,
    }
    (OUT / "evaluation.json").write_text(
        json.dumps(evidence, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    for name, rows in [
        (
            "routes",
            [
                {k: v for k, v in r.items() if k not in ("search_trace", "node_ids")}
                for r in routes
            ],
        ),
        ("flows", flows),
        ("benchmarks", benchmarks),
    ]:
        with (OUT / f"{name}.csv").open("w", newline="", encoding="utf-8-sig") as f:
            f.write(f'"warning","{WARNING}"\n')
            writer = csv.DictWriter(f, fieldnames=list(rows[0]))
            writer.writeheader()
            writer.writerows(rows)
    print(
        f"{len(routes)} rutas, {len(flows)} corridas, {len(benchmarks)} benchmarks. Evidencia: {OUT}"
    )


if __name__ == "__main__":
    main()
