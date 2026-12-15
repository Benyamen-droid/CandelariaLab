"""Directed adjacency graph and frozen cost snapshots, including parallel edges."""

from math import hypot, isfinite

from .domain import Scenario


class Graph:
    def __init__(self, scenario: Scenario):
        self.scenario = scenario
        self.nodes = {n.id: n for n in scenario.nodes}
        self.edges = {e.id: e for e in sorted(scenario.edges, key=lambda e: e.id)}
        self.adjacency: dict[str, list[str]] = {n: [] for n in self.nodes}
        for e in self.edges.values():
            self.adjacency[e.from_node].append(e.id)
        p = scenario.simulation_params
        self.heuristic_valid = p.maximum_speed_m_s >= p.walking_speed_m_s and all(
            e.length_m >= self.distance(e.from_node, e.to) for e in self.edges.values()
        )

    def usable(self, edge_id: str) -> bool:
        """A full permanent background leaves no slot for simulated units."""
        e = self.edges[edge_id]
        return (
            e.enabled
            and e.background_occupancy_units < e.occupancy_capacity_units
            and self.nodes[e.from_node].enabled
            and self.nodes[e.to].enabled
        )

    def distance(self, source: str, target: str) -> float:
        a, b = self.nodes[source], self.nodes[target]
        return hypot(a.x_m - b.x_m, a.y_m - b.y_m)

    def costs(self, occupancy=None, queues=None) -> dict[str, float]:
        occupancy, queues = occupancy or {}, queues or {}
        p = self.scenario.simulation_params
        costs = {}
        for e in self.edges.values():
            occupied = occupancy.get(e.id, e.background_occupancy_units)
            waiting = queues.get(e.id, 0)
            if not 0 <= occupied <= e.occupancy_capacity_units or waiting < 0:
                raise ValueError("Ocupación/cola fuera de límites")
            ratio = min(1, occupied / e.occupancy_capacity_units)
            cost = (
                e.length_m
                / p.walking_speed_m_s
                * (1 + p.congestion_alpha * ratio**p.congestion_beta)
            )
            cost += p.tick_seconds * waiting / e.throughput_units_per_tick
            if not isfinite(cost) or cost < 0:
                raise ValueError("Costo no finito o negativo")
            costs[e.id] = cost
        return costs
