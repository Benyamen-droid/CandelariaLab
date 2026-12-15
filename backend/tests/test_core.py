import json
import random

import pytest
from jsonschema import Draft202012Validator
from pydantic import ValidationError

from candelarialab.api.scenarios import DATA, SCHEMA, catalog
from candelarialab.core.domain import Scenario
from candelarialab.core.graph import Graph
from candelarialab.core.routing import compare, route
from candelarialab.core.simulation import simulate
from candelarialab.core.structures import FIFO, MinHeap


def small(edges=None, closed_nodes=()):
    raw = catalog()["normal"].model_dump(by_alias=True)
    raw["nodes"] = [
        {"id": n, "label": n, "x_m": x, "y_m": 0, "enabled": n not in closed_nodes}
        for n, x in [("A", 0), ("B", 1), ("C", 2)]
    ]
    raw["edges"] = [
        {
            "id": str(i),
            "from": a,
            "to": b,
            "length_m": length,
            "enabled": True,
            "occupancy_capacity_units": 2,
            "throughput_units_per_tick": 1,
            "background_occupancy_units": 0,
        }
        for i, (a, b, length) in enumerate(
            edges
            if edges is not None
            else [("A", "C", 100), ("A", "B", 1), ("B", "C", 1)]
        )
    ]
    raw["demand_waves"] = [{"tick": 0, "origin": "A", "destination": "C", "units": 6}]
    raw["events"] = []
    return Scenario.model_validate(raw)


def test_structures():
    q, h = FIFO(), MinHeap()
    values = list(range(350))
    random.Random(42).shuffle(values)
    for v in values:
        q.push(v)
        h.push(v)
    assert [q.pop() for _ in values] == values
    assert [h.pop() for _ in values] == sorted(values)
    for container in [q, h]:
        with pytest.raises(IndexError):
            container.pop()


@pytest.mark.parametrize(
    "name", sorted(n for n, s in catalog().items() if s.source_type == "synthetic")
)
def test_fixtures_schema_and_routes(name):
    raw = json.loads((DATA / f"scenarios/{name}.json").read_text(encoding="utf-8"))
    Draft202012Validator(SCHEMA).validate(raw)
    graph = Graph(Scenario.model_validate(raw))
    results = compare(graph, "S0", "S11")
    expected = results["dijkstra"]["cost_seconds"]
    if expected is None:
        assert results["astar"]["cost_seconds"] is None
    else:
        assert results["astar"]["cost_seconds"] == pytest.approx(
            expected, abs=1e-9, rel=0
        )
    for r in results.values():
        assert all(graph.edges[e].enabled for e in r["edge_ids"])
        assert r["reachable"] == (name != "cierre_critico")
    if name == "normal":
        assert {r["cost_seconds"] for r in results.values()} == {400}
    if name == "congestion_norte":
        assert results["bfs"]["cost_seconds"] > results["dijkstra"]["cost_seconds"]


@pytest.mark.parametrize("algorithm", ["bfs", "dijkstra", "astar"])
def test_identity_empty_graph_and_unknown(algorithm):
    g = Graph(small([]))
    r = route(g, "A", "A", algorithm)
    assert r["node_ids"] == ["A"] and r["hops"] == r["cost_seconds"] == 0
    assert route(g, "A", "C", algorithm)["cost_seconds"] is None
    with pytest.raises(ValueError):
        route(g, "missing", "C", algorithm)


def test_weighted_parallel_directed_and_ties():
    g = Graph(small())
    results = compare(g, "A", "C")
    assert results["bfs"]["edge_ids"] == ["0"]
    assert results["dijkstra"]["edge_ids"] == ["1", "2"]
    assert results["bfs"]["cost_seconds"] == 80
    assert results["astar"]["cost_seconds"] == 1.6
    assert not route(g, "C", "A", "bfs")["reachable"]
    g = Graph(small([("A", "C", 10), ("A", "C", 2), ("A", "C", 2)]))
    for a in ["dijkstra", "astar"]:
        assert route(g, "A", "C", a)["edge_ids"] == ["1"]


def test_fallback_and_cost_formula():
    s = small([("A", "C", 1)])
    g = Graph(s)
    assert not g.heuristic_valid
    assert compare(g, "A", "C")["astar"]["heuristic_warning"]
    assert g.costs({"0": 1}, {"0": 3})["0"] == 31
    s.simulation_params.maximum_speed_m_s = 0.5
    assert not Graph(s).heuristic_valid


@pytest.mark.parametrize(
    "mutation",
    [
        lambda s: s["nodes"].append(s["nodes"][0]),
        lambda s: s["edges"][0].update({"to": "missing"}),
        lambda s: s["edges"][0].update({"length_m": -1}),
        lambda s: s["edges"][0].update({"length_m": float("nan")}),
        lambda s: s["edges"][0].update({"occupancy_capacity_units": 0}),
        lambda s: s["edges"][0].update({"throughput_units_per_tick": 0}),
        lambda s: s["edges"][0].update({"background_occupancy_units": 3}),
        lambda s: s["demand_waves"][0].update({"origin": "missing"}),
        lambda s: s.update(
            {"events": [{"tick": 0, "edge_id": "missing", "enabled": False}]}
        ),
        lambda s: s["demand_waves"].append(
            {"tick": 0, "origin": "A", "destination": "C", "units": 10000}
        ),
    ],
)
def test_validation(mutation):
    raw = small().model_dump(by_alias=True)
    mutation(raw)
    with pytest.raises(ValidationError):
        Scenario.model_validate(raw)


@pytest.mark.parametrize("algorithm", ["bfs", "dijkstra", "astar"])
def test_determinism_capacity_conservation(algorithm):
    s = catalog()["demanda_intensa"]
    original = s.model_dump()
    first = simulate(s, algorithm, 42, 120)
    assert first == simulate(s, algorithm, 42, 120)
    assert s.model_dump() == original
    assert first["final_metrics"]["max_queue"] > 0
    previous_arrived = previous_unreachable = 0
    for snap in first["snapshots"]:
        m = snap["metrics"]
        assert (
            sum(
                m[k]
                for k in ["pending", "waiting", "in_transit", "arrived", "unreachable"]
            )
            == 80
        )
        assert (
            m["arrived"] >= previous_arrived
            and m["unreachable"] >= previous_unreachable
        )
        previous_arrived, previous_unreachable = m["arrived"], m["unreachable"]
        for e in s.edges:
            assert snap["edges"][e.id]["occupancy"] <= e.occupancy_capacity_units
            assert (
                sum(a["edge_id"] == e.id for a in snap["admissions"])
                <= e.throughput_units_per_tick
            )
        assert all(snap["edges"][a["edge_id"]]["enabled"] for a in snap["admissions"])


def test_closure_transit_completion_and_fifo():
    s = small([("A", "C", 20)])
    s.events = [
        __import__("candelarialab.core.domain", fromlist=["Event"]).Event(
            tick=1, edge_id="0", enabled=False
        )
    ]
    result = simulate(s, "bfs", 42, 10)
    assert result["snapshots"][0]["admissions"][0]["unit_id"] == 0
    assert result["snapshots"][1]["metrics"]["waiting"] == 5
    assert result["snapshots"][2]["metrics"]["arrived"] == 1
    assert result["final_metrics"]["unreachable"] == 5
    assert all(not snap["admissions"] for snap in result["snapshots"][1:])


def test_identity_wave_pending_and_no_double_queue_delay():
    s = small([("A", "C", 1)])
    s.simulation_params.congestion_alpha = 0
    s.demand_waves[0].destination = "A"
    s.demand_waves[0].tick = 3
    result = simulate(s, "bfs", 42, 4)
    assert result["snapshots"][0]["metrics"]["pending"] == 6
    assert result["final_metrics"]["arrived"] == 6
    assert result["final_metrics"]["mean_travel_seconds"] == 0
    s.demand_waves[0].destination = "C"
    result = simulate(s, "bfs", 42, 10)
    assert result["final_metrics"]["arrived"] == 6
    assert all(
        a["duration_seconds"] == 10
        for snap in result["snapshots"]
        for a in snap["admissions"]
    )


@pytest.mark.parametrize("seed", range(10))
def test_generated_graphs_against_bellman_ford(seed):
    rng = random.Random(seed)
    s = small()
    raw = s.model_dump(by_alias=True)
    raw["nodes"] = [
        {"id": str(i), "label": str(i), "x_m": i, "y_m": 0} for i in range(15)
    ]
    raw["demand_waves"] = []
    template = raw["edges"][0]
    raw["edges"] = [
        dict(
            template,
            id=f"e{i}_{j}",
            **{
                "from": str(i),
                "to": str(j),
                "length_m": abs(i - j) + rng.randint(1, 20),
            },
        )
        for i in range(15)
        for j in range(15)
        if i != j and rng.random() < 0.2
    ]
    g = Graph(Scenario.model_validate(raw))
    weights = g.costs()
    distances = {str(i): float("inf") for i in range(15)}
    distances["0"] = 0
    for _ in range(14):
        for e in g.edges.values():
            distances[e.to] = min(
                distances[e.to], distances[e.from_node] + weights[e.id]
            )
    for a in ["dijkstra", "astar"]:
        r = route(g, "0", "14", a)
        assert (
            r["cost_seconds"] == pytest.approx(distances["14"], abs=1e-9, rel=0)
            if r["reachable"]
            else distances["14"] == float("inf")
        )


def test_300_nodes():
    s = small().model_dump(by_alias=True)
    s["nodes"] = [
        {"id": str(i), "label": str(i), "x_m": i, "y_m": 0} for i in range(300)
    ]
    e = s["edges"][0]
    s["edges"] = [
        dict(e, id=str(i), **{"from": str(i), "to": str(i + 1), "length_m": 1})
        for i in range(299)
    ]
    s["demand_waves"] = []
    results = compare(Graph(Scenario.model_validate(s)), "0", "299")
    assert all(r["hops"] == 299 for r in results.values())


def test_strict_integer_and_bounds():
    for value in [True, 1.5, "2"]:
        raw = small().model_dump(by_alias=True)
        raw["edges"][0]["throughput_units_per_tick"] = value
        with pytest.raises(ValidationError):
            Scenario.model_validate(raw)
    with pytest.raises(ValueError):
        Graph(small()).costs({"0": 3})


def test_fifo_capacity_background_and_horizon():
    s = small([("A", "C", 100)])
    s.edges[0].background_occupancy_units = 1
    result = simulate(s, "bfs", 42, 3)
    assert result["final_metrics"]["arrived"] == 0
    assert result["final_metrics"]["in_transit"] == 1
    assert result["final_metrics"]["waiting"] == 5
    assert result["snapshots"][0]["admissions"][0]["unit_id"] == 0
    assert not result["snapshots"][1]["admissions"]


def test_closed_intersection_is_never_crossed():
    # The cheap detour A->B->C crosses intersection B; closing B forces A->C.
    assert compare(Graph(small()), "A", "C")["dijkstra"]["node_ids"] == ["A", "B", "C"]
    graph = Graph(small(closed_nodes={"B"}))
    results = compare(graph, "A", "C")
    for r in results.values():
        assert r["reachable"] and r["node_ids"] == ["A", "C"]
        assert all(t["node_id"] != "B" for t in r["search_trace"])
    assert results["dijkstra"]["cost_seconds"] == results["astar"]["cost_seconds"]


def test_closed_origin_or_destination_is_unreachable():
    for closed in ("A", "C"):
        for r in compare(Graph(small(closed_nodes={closed})), "A", "C").values():
            assert not r["reachable"] and r["edge_ids"] == [] and r["hops"] is None


def test_simulation_never_admits_into_closed_intersection():
    result = simulate(small(closed_nodes={"B"}), "dijkstra", 42, 40)
    admitted = {a["edge_id"] for s in result["snapshots"] for a in s["admissions"]}
    assert admitted == {"0"}
    assert result["final_metrics"]["arrived"] == 6
    blocked = simulate(small(closed_nodes={"C"}), "bfs", 42, 5)
    assert blocked["final_metrics"]["unreachable"] == 6


@pytest.mark.parametrize("algorithm", ["bfs", "dijkstra", "astar"])
def test_ignores_permanently_full_street(algorithm):
    s = small()
    s.edges[0].background_occupancy_units = 2
    assert route(Graph(s), "A", "C", algorithm)["edge_ids"] == ["1", "2"]
    assert simulate(s, algorithm, 42, 80)["final_metrics"]["arrived"] == 6


def test_same_closed_origin_and_destination():
    s = small()
    s.nodes[0].enabled = False
    s.demand_waves[0].destination = "A"
    assert simulate(s, "astar", 42, 2)["final_metrics"]["unreachable"] == 6
