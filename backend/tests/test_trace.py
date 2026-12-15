"""Consistencia de la traza instrumentada que consume el explorador paso a paso."""

import pytest

from candelarialab.api.scenarios import catalog
from candelarialab.core.graph import Graph
from candelarialab.core.routing import route

SCENARIOS = catalog()
CASES = [
    ("normal", "S0", "S11"),
    ("congestion_norte", "S0", "S11"),
    ("cierre_critico", "S0", "S11"),
    (
        "puno_centro",
        SCENARIOS["puno_centro"].default_origin,
        SCENARIOS["puno_centro"].default_destination,
    ),
]
ALGORITHMS = ("bfs", "dijkstra", "astar")


def strip(result):
    return {k: v for k, v in result.items() if k not in ("search_trace", "elapsed_ms")}


@pytest.mark.parametrize("name,start,end", CASES)
@pytest.mark.parametrize("algorithm", ALGORITHMS)
def test_trace_matches_result(name, start, end, algorithm):
    graph = Graph(SCENARIOS[name])
    r = route(graph, start, end, algorithm)
    trace = r["search_trace"]
    expands = [t for t in trace if t["type"] == "expand"]
    # La instrumentación no cambia el resultado.
    assert strip(route(graph, start, end, algorithm, trace=False)) == strip(r)
    # Determinismo: misma entrada, misma traza.
    assert route(graph, start, end, algorithm)["search_trace"] == trace
    assert len(expands) == r["expanded_count"]
    assert trace[-1]["type"] == "finish"
    assert [t["expanded_count"] for t in expands] == list(range(1, len(expands) + 1))
    for t in trace[:-1]:
        assert t["f"] == pytest.approx(t["g"] + t["h"])
        assert t["frontier_size"] >= 0 and t["g"] >= 0 and t["h"] >= 0
    if r["reachable"]:
        assert expands[-1]["node_id"] == end
        relaxed = {t["edge_id"] for t in trace if t["type"] == "relax"}
        assert set(r["edge_ids"]) <= relaxed
        assert expands[-1]["depth"] == r["hops"]
    else:
        assert all(t["node_id"] != end for t in expands)
    if algorithm == "bfs":
        depths = [t["depth"] for t in expands]
        assert depths == sorted(depths)
    else:
        if r["reachable"]:
            assert expands[-1]["g"] == pytest.approx(r["cost_seconds"])
        fs = [t["f"] for t in expands]
        assert all(b >= a - 1e-9 for a, b in zip(fs, fs[1:]))
    if algorithm != "astar":
        assert all(t["h"] == 0 for t in trace[:-1])


def test_trace_respects_closed_crossing():
    s = SCENARIOS["puno_centro"]
    graph = Graph(s)
    base = route(graph, s.default_origin, s.default_destination, "astar")
    crossing = base["node_ids"][len(base["node_ids"]) // 2]
    data = s.model_dump(by_alias=True, exclude_none=True)
    for n in data["nodes"]:
        if n["id"] == crossing:
            n["enabled"] = False
    closed = Graph(type(s).model_validate(data))
    for algorithm in ALGORITHMS:
        r = route(closed, s.default_origin, s.default_destination, algorithm)
        assert all(t["node_id"] != crossing for t in r["search_trace"])


def test_snapshot_arrivals_match_metrics():
    from candelarialab.core.simulation import simulate

    for name in ("normal", "demanda_intensa", "puno_centro"):
        result = simulate(SCENARIOS[name], "dijkstra", 42, 120)
        previous = 0
        for snap in result["snapshots"]:
            arrived = snap["metrics"]["arrived"]
            assert sum(a["units"] for a in snap["arrivals"]) == arrived - previous
            previous = arrived
