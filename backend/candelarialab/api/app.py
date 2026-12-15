import logging
import os

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import ValidationError

from .. import VERSION, WARNING
from ..core.domain import Scenario
from ..core.graph import Graph
from ..core.routing import compare
from ..core.simulation import simulate
from .models import CompareRequest, Edits, SimulationRequest
from .scenarios import catalog

app = FastAPI(title="CandelariaLab", version=VERSION)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)
SCENARIOS = catalog()
MAX_BODY = int(os.getenv("CANDELARIA_MAX_BODY_BYTES", "2000000"))
MAX_UNIT_TICKS = int(os.getenv("CANDELARIA_MAX_UNIT_TICKS", "2000000"))
MAX_EDGE_TICKS = int(os.getenv("CANDELARIA_MAX_EDGE_TICKS", "1000000"))


@app.middleware("http")
async def bound_body(request: Request, call_next):
    if request.method == "POST":
        size = 0
        chunks = []
        async for chunk in request.stream():
            size += len(chunk)
            if size > MAX_BODY:
                return JSONResponse(
                    status_code=413, content={"detail": "Petición demasiado grande"}
                )
            chunks.append(chunk)
        request._body = b"".join(chunks)
    return await call_next(request)


@app.exception_handler(RequestValidationError)
async def invalid_request(request, exc):
    return JSONResponse(
        status_code=422,
        content={
            "detail": [{"loc": list(e["loc"]), "msg": e["msg"]} for e in exc.errors()]
        },
    )


@app.exception_handler(Exception)
async def unexpected(request, exc):
    logging.exception("Error no esperado", exc_info=exc)
    return JSONResponse(
        status_code=500, content={"detail": "Error interno del servidor"}
    )


def edited(req: Edits) -> Scenario:
    if req.scenario_id not in SCENARIOS:
        raise HTTPException(404, "Escenario inexistente")
    data = SCENARIOS[req.scenario_id].model_dump(by_alias=True, exclude_none=True)
    ids = {e["id"] for e in data["edges"]}
    if (
        not (
            set(req.closed_edge_ids)
            | set(req.enabled_overrides)
            | set(req.occupancy_overrides)
        )
        <= ids
    ):
        raise HTTPException(422, "Arista desconocida")
    if not set(req.closed_node_ids) <= {n["id"] for n in data["nodes"]}:
        raise HTTPException(422, "Intersección desconocida")
    for n in data["nodes"]:
        if n["id"] in req.closed_node_ids:
            n["enabled"] = False
    for e in data["edges"]:
        if e["id"] in req.enabled_overrides:
            e["enabled"] = req.enabled_overrides[e["id"]]
        if e["id"] in req.closed_edge_ids:
            e["enabled"] = False
        if e["id"] in req.occupancy_overrides:
            e["background_occupancy_units"] = req.occupancy_overrides[e["id"]]
    if isinstance(req, SimulationRequest) and req.demand_waves is not None:
        data["demand_waves"] = [w.model_dump() for w in req.demand_waves]
    try:
        return Scenario.model_validate(data)
    except ValidationError as exc:
        raise HTTPException(
            422, [{"loc": list(e["loc"]), "msg": e["msg"]} for e in exc.errors()]
        ) from exc


def metadata(scenario, req):
    return {
        "scenario_id": scenario.id,
        "schema_version": scenario.schema_version,
        "source_type": scenario.source_type,
        "source_url": scenario.source_url,
        "provenance": scenario.provenance.model_dump() if scenario.provenance else None,
        "engine_version": VERSION,
        "trace_schema_version": "1.1.0",
        "warning": WARNING,
        "parameters": scenario.simulation_params.model_dump(),
        "units_per_group": scenario.units_per_group,
        "modified_edges": req.model_dump(
            exclude={
                "scenario_id",
                "start_node_id",
                "end_node_id",
                "algorithm",
                "seed",
                "duration_ticks",
                "demand_waves",
            }
        ),
    }


@app.get("/api/health")
def health():
    return {"status": "ok", "engine_version": VERSION, "warning": WARNING}


@app.get("/api/scenarios")
def scenarios():
    return [
        {"id": s.id, "title": s.title, "source_type": s.source_type}
        for s in SCENARIOS.values()
    ]


@app.get("/api/scenarios/{scenario_id}")
def scenario(scenario_id: str):
    if scenario_id not in SCENARIOS:
        raise HTTPException(404, "Escenario inexistente")
    return SCENARIOS[scenario_id].model_dump(by_alias=True, exclude_none=True)


@app.post("/api/routes/compare")
def routes(req: CompareRequest):
    s = edited(req)
    try:
        results = compare(Graph(s), req.start_node_id, req.end_node_id)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    return {
        **metadata(s, req),
        "start_node_id": req.start_node_id,
        "end_node_id": req.end_node_id,
        "cost_model": "weighted_time_v1",
        "results": results,
    }


@app.post("/api/simulations/run")
def run(req: SimulationRequest):
    s = edited(req)
    if (
        req.duration_ticks * sum(w.units for w in s.demand_waves) > MAX_UNIT_TICKS
        or req.duration_ticks * len(s.edges) > MAX_EDGE_TICKS
    ):
        raise HTTPException(
            422, "Presupuesto de simulación excedido; reduzca duración o demanda"
        )
    return {
        **metadata(s, req),
        "demand_waves": [w.model_dump() for w in s.demand_waves],
        "events": [e.model_dump() for e in s.events],
        **simulate(s, req.algorithm, req.seed, req.duration_ticks),
    }
