import hashlib
import json
import math
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError
from pyproj import Transformer

from candelarialab.api.app import app
from candelarialab.api.scenarios import catalog
from candelarialab.core.domain import Scenario
from candelarialab.core.graph import Graph
from candelarialab.core.routing import compare
from candelarialab.core.simulation import simulate

ROOT = Path(__file__).resolve().parents[2]


def test_osm_provenance_projection_and_source():
    scenario = catalog()["puno_centro"]
    source_file = ROOT / "data/osm/puno-centro.source.json"
    assert (
        scenario.provenance.source_sha256
        == hashlib.sha256(source_file.read_bytes()).hexdigest()
    )
    source = json.loads(source_file.read_text(encoding="utf-8"))
    raw_nodes = {n["id"]: n for n in source["nodes"]}
    raw_ways = {w["id"]: w for w in source["ways"]}
    transformer = Transformer.from_crs("EPSG:4326", "EPSG:32719", always_xy=True)
    nodes = {n.id: n for n in scenario.nodes}
    for n in scenario.nodes:
        raw = raw_nodes[n.osm_id]
        assert [n.lat, n.lon] == [raw["lat"], raw["lon"]]
        assert [n.x_m, n.y_m] == pytest.approx(
            transformer.transform(n.lon, n.lat), abs=1e-6
        )
    for e in scenario.edges:
        raw = raw_ways[e.osm_way_id]
        assert e.name == raw["tags"].get("name", "Vía OSM sin nombre")
        assert e.geometry[0] == [nodes[e.from_node].lat, nodes[e.from_node].lon]
        assert e.geometry[-1] == [nodes[e.to].lat, nodes[e.to].lon]
        xy = [transformer.transform(lon, lat) for lat, lon in e.geometry]
        assert e.length_m == pytest.approx(
            sum(math.dist(a, b) for a, b in zip(xy, xy[1:])), abs=1e-6
        )
    assert Graph(scenario).heuristic_valid
    assert 10 < len(nodes) <= 500 and len(scenario.edges) <= 2000


def test_real_routes_closure_and_determinism():
    s = catalog()["puno_centro"]
    g = Graph(s)
    result = compare(g, s.default_origin, s.default_destination)
    assert result["dijkstra"]["cost_seconds"] == pytest.approx(
        result["astar"]["cost_seconds"], abs=1e-9, rel=0
    )
    assert result["bfs"]["hops"] < result["dijkstra"]["hops"]
    assert result["bfs"]["cost_seconds"] > result["dijkstra"]["cost_seconds"]
    for e in g.edges.values():
        if e.to == s.default_destination:
            e.enabled = False
    assert all(
        not r["reachable"]
        for r in compare(g, s.default_origin, s.default_destination).values()
    )
    first = simulate(s, "dijkstra", 42, 120)
    assert first == simulate(s, "dijkstra", 42, 120)
    assert first["final_metrics"]["scheduled"] == 30


@pytest.mark.parametrize(
    "mutation",
    [
        lambda s: s.update({"provenance": None}),
        lambda s: s["nodes"][0].update({"lat": None}),
        lambda s: s["edges"][0].update({"geometry": [[float("inf"), 0], [0, 0]]}),
        lambda s: s["edges"][0].update({"geometry": [[1], [0, 0]]}),
        lambda s: s.update({"default_origin": "unknown"}),
    ],
)
def test_geographic_validation(mutation):
    raw = catalog()["puno_centro"].model_dump(by_alias=True)
    mutation(raw)
    with pytest.raises(ValidationError):
        Scenario.model_validate(raw)


def test_api_preserves_geographic_metadata_and_edits():
    client = TestClient(app)
    s = client.get("/api/scenarios/puno_centro").json()
    result = client.post(
        "/api/routes/compare",
        json={
            "scenario_id": s["id"],
            "start_node_id": s["default_origin"],
            "end_node_id": s["default_destination"],
        },
    )
    assert result.status_code == 200
    data = result.json()
    assert data["source_type"] == "osm" and data["provenance"]["license"] == "ODbL-1.0"
    assert data["source_url"].startswith("https://api.openstreetmap.org/")
    edges = [e["id"] for e in s["edges"] if e["to"] == s["default_destination"]]
    blocked = client.post(
        "/api/routes/compare",
        json={
            "scenario_id": s["id"],
            "start_node_id": s["default_origin"],
            "end_node_id": s["default_destination"],
            "closed_edge_ids": edges,
        },
    ).json()
    assert not blocked["results"]["dijkstra"]["reachable"]
    assert client.get("/api/scenarios/puno_centro").json() == s
