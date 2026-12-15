from pydantic import Field

from ..core.domain import Algorithm, Identifier, Model, Wave


class Edits(Model):
    scenario_id: Identifier
    closed_edge_ids: list[Identifier] = Field(default_factory=list, max_length=2000)
    closed_node_ids: list[Identifier] = Field(default_factory=list, max_length=500)
    enabled_overrides: dict[str, bool] = Field(default_factory=dict, max_length=2000)
    occupancy_overrides: dict[str, int] = Field(default_factory=dict, max_length=2000)


class CompareRequest(Edits):
    start_node_id: Identifier
    end_node_id: Identifier


class SimulationRequest(Edits):
    algorithm: Algorithm = "dijkstra"
    seed: int = Field(default=42, ge=0, le=4294967295)
    duration_ticks: int = Field(default=120, ge=1, le=1200)
    demand_waves: list[Wave] | None = Field(default=None, max_length=2000)
