"""Strict domain models. Coordinates and lengths are fictional metres."""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

Identifier = Annotated[
    str, Field(min_length=1, max_length=80, pattern=r"^[A-Za-z0-9_-]+$")
]
Positive = Annotated[float, Field(gt=0, le=1e7)]
Count = Annotated[int, Field(ge=1, le=10000)]
Algorithm = Literal["bfs", "dijkstra", "astar"]


class Model(BaseModel):
    model_config = ConfigDict(
        extra="forbid", allow_inf_nan=False, populate_by_name=True, strict=True
    )


class Node(Model):
    id: Identifier
    label: str = Field(min_length=1, max_length=200)
    x_m: float = Field(ge=-1e7, le=1e7)
    y_m: float = Field(ge=-1e7, le=1e7)
    lat: float | None = Field(default=None, ge=-90, le=90)
    lon: float | None = Field(default=None, ge=-180, le=180)
    osm_id: int | None = Field(default=None, gt=0)
    # A closed intersection cannot be entered, crossed or left by any route.
    enabled: bool = True


class Edge(Model):
    id: Identifier
    from_node: Identifier = Field(alias="from")
    to: Identifier
    length_m: Positive
    enabled: bool
    occupancy_capacity_units: Count
    throughput_units_per_tick: Count
    background_occupancy_units: int = Field(ge=0, le=10000)
    name: str | None = Field(default=None, max_length=200)
    osm_way_id: int | None = Field(default=None, gt=0)
    geometry: list[list[float]] | None = Field(
        default=None, min_length=2, max_length=1000
    )

    @model_validator(mode="after")
    def capacity(self):
        if self.background_occupancy_units > self.occupancy_capacity_units:
            raise ValueError("La carga de fondo supera la capacidad ocupacional")
        if self.geometry and any(
            len(p) != 2 or not -90 <= p[0] <= 90 or not -180 <= p[1] <= 180
            for p in self.geometry
        ):
            raise ValueError("Geometría lat/lon inválida")
        return self


class Parameters(Model):
    tick_seconds: Literal[10] = 10
    walking_speed_m_s: float = Field(ge=0.01, le=5)
    maximum_speed_m_s: float = Field(ge=0.01, le=6)
    congestion_alpha: float = Field(ge=0, le=10)
    congestion_beta: float = Field(ge=1, le=5)
    default_duration_ticks: int = Field(ge=1, le=1200)
    default_seed: int = Field(ge=0, le=4294967295)


class Wave(Model):
    tick: int = Field(ge=0, le=1200)
    origin: Identifier
    destination: Identifier
    units: Count


class Event(Model):
    tick: int = Field(ge=0, le=1200)
    edge_id: Identifier
    enabled: bool


class Provenance(Model):
    attribution: str = Field(max_length=300)
    license: Literal["ODbL-1.0"]
    license_url: Literal["https://www.openstreetmap.org/copyright"]
    retrieved_at_utc: str = Field(max_length=40)
    source_sha256: str = Field(pattern=r"^[a-f0-9]{64}$")
    crs: Literal["EPSG:32719"]
    bounds: list[float] = Field(min_length=4, max_length=4)
    method: str = Field(max_length=2000)
    limitations: str = Field(max_length=2000)


class Scenario(Model):
    schema_version: Literal["1.0.0", "1.1.0"]
    id: str = Field(pattern=r"^[a-z][a-z0-9_]*$", max_length=80)
    title: str = Field(min_length=3, max_length=200)
    description: str = Field(min_length=10, max_length=4000)
    source_type: Literal["synthetic", "osm"]
    source_url: str | None = Field(default=None, max_length=500)
    provenance: Provenance | None = None
    default_origin: Identifier | None = None
    default_destination: Identifier | None = None
    warning: str = Field(min_length=20, max_length=2000)
    units_per_group: int = Field(ge=1, le=100)
    simulation_params: Parameters
    nodes: list[Node] = Field(min_length=1, max_length=500)
    edges: list[Edge] = Field(max_length=2000)
    demand_waves: list[Wave] = Field(max_length=2000)
    events: list[Event] = Field(default_factory=list, max_length=2000)

    @model_validator(mode="after")
    def references(self):
        nodes = {n.id for n in self.nodes}
        edges = {e.id for e in self.edges}
        if len(nodes) != len(self.nodes) or len(edges) != len(self.edges):
            raise ValueError("IDs duplicados")
        if any(e.from_node not in nodes or e.to not in nodes for e in self.edges):
            raise ValueError("Arista referencia nodo inexistente")
        if any(
            w.origin not in nodes or w.destination not in nodes
            for w in self.demand_waves
        ):
            raise ValueError("Oleada referencia nodo inexistente")
        if any(e.edge_id not in edges for e in self.events):
            raise ValueError("Evento referencia arista inexistente")
        if sum(w.units for w in self.demand_waves) > 10000:
            raise ValueError("Máximo 10000 unidades programadas")
        if any(
            n is not None and n not in nodes
            for n in (self.default_origin, self.default_destination)
        ):
            raise ValueError("Puntos iniciales desconocidos")
        if self.source_type == "osm":
            if (
                self.schema_version != "1.1.0"
                or not self.provenance
                or not self.source_url
                or not self.source_url.startswith("https://api.openstreetmap.org/")
            ):
                raise ValueError("Escenario OSM sin procedencia válida")
            if any(
                n.lat is None or n.lon is None or n.osm_id is None for n in self.nodes
            ) or any(e.geometry is None or e.osm_way_id is None for e in self.edges):
                raise ValueError("Escenario OSM sin geometría trazable")
        return self
