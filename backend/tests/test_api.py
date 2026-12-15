import pytest
from fastapi.testclient import TestClient

from candelarialab.api.app import app

client = TestClient(app)
BASE = {"scenario_id": "normal", "start_node_id": "S0", "end_node_id": "S11"}


def test_catalog_health():
    assert client.get("/api/health").json()["status"] == "ok"
    assert len(client.get("/api/scenarios").json()) == 6
    assert client.get("/api/scenarios/missing").status_code == 404
    assert client.get("/api/scenarios/normal").json()["source_type"] == "synthetic"


@pytest.mark.parametrize(
    "change,code",
    [
        ({"scenario_id": "missing"}, 404),
        ({"start_node_id": "missing"}, 422),
        ({"closed_edge_ids": ["missing"]}, 422),
        ({"closed_node_ids": ["missing"]}, 422),
        ({"closed_node_ids": ["bad id"]}, 422),
        ({"occupancy_overrides": {"E00": 7}}, 422),
        ({"occupancy_overrides": {"E00": -1}}, 422),
        ({"unexpected": True}, 422),
    ],
)
def test_invalid_route(change, code):
    assert client.post("/api/routes/compare", json=BASE | change).status_code == code


def test_modified_snapshot_no_fixture_mutation():
    original = client.get("/api/scenarios/normal").json()
    response = client.post(
        "/api/routes/compare",
        json=BASE | {"occupancy_overrides": {"E00": 5}, "closed_edge_ids": ["E02"]},
    )
    assert response.status_code == 200
    data = response.json()
    assert "ficticios" in data["warning"]
    assert data["results"]["bfs"]["cost_seconds"] > 400
    assert all("E02" not in r["edge_ids"] for r in data["results"].values())
    assert client.get("/api/scenarios/normal").json() == original


def test_reopen_and_unreachable():
    body = BASE | {"scenario_id": "cierre_critico"}
    assert not client.post("/api/routes/compare", json=body).json()["results"]["bfs"][
        "reachable"
    ]
    assert client.post(
        "/api/routes/compare", json=body | {"enabled_overrides": {"E26": True}}
    ).json()["results"]["bfs"]["reachable"]


def test_simulation_contract_and_limits():
    body = {"scenario_id": "normal", "duration_ticks": 10}
    response = client.post("/api/simulations/run", json=body)
    assert response.status_code == 200
    result = response.json()
    assert len(result["snapshots"]) == 10
    assert result["seed"] == 42 and result["warning"]
    assert (
        client.post(
            "/api/simulations/run", json=body | {"duration_ticks": 1201}
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/simulations/run", json=body | {"algorithm": "bad"}
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/simulations/run",
            json=body
            | {
                "demand_waves": [
                    {"tick": 0, "origin": "S0", "destination": "S11", "units": 10000}
                ],
                "duration_ticks": 1200,
            },
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/simulations/run",
            json=body
            | {
                "demand_waves": [
                    {"tick": 0, "origin": "bad", "destination": "S11", "units": 1}
                ]
            },
        ).status_code
        == 422
    )


def test_body_limit_and_cors():
    assert client.post("/api/routes/compare", content=b" " * 2000001).status_code == 413
    r = client.options(
        "/api/routes/compare",
        headers={
            "Origin": "https://example.com",
            "Access-Control-Request-Method": "POST",
        },
    )
    assert "access-control-allow-origin" not in r.headers


def test_closed_intersection_reroutes_and_reports():
    base = client.post("/api/routes/compare", json=BASE).json()["results"]
    crossing = base["dijkstra"]["node_ids"][1]
    data = client.post(
        "/api/routes/compare", json=BASE | {"closed_node_ids": [crossing]}
    ).json()
    assert data["modified_edges"]["closed_node_ids"] == [crossing]
    for r in data["results"].values():
        assert crossing not in r["node_ids"]
    closed_end = client.post(
        "/api/routes/compare", json=BASE | {"closed_node_ids": ["S11"]}
    ).json()
    assert not any(r["reachable"] for r in closed_end["results"].values())
