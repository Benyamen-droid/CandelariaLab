"""Discrete aggregate flow: events, completion, routing, FIFO admission, accounting."""

from collections import Counter
from dataclasses import asdict, dataclass
from math import ceil

from .domain import Algorithm, Scenario
from .graph import Graph
from .routing import route
from .structures import FIFO


@dataclass
class Unit:
    id: int
    spawn_tick: int
    node: str
    destination: str
    state: str = "pending"
    edge_id: str | None = None
    remaining_seconds: int = 0
    duration_seconds: int = 0
    arrival_tick: int | None = None


def simulate(scenario: Scenario, algorithm: Algorithm, seed: int, duration_ticks: int):
    # No stochastic process is used in V1. Seed is preserved for reproducibility metadata.
    if algorithm not in ("bfs", "dijkstra", "astar"):
        raise ValueError("Algoritmo desconocido")
    if not 1 <= duration_ticks <= 1200 or not 0 <= seed <= 4294967295:
        raise ValueError("Duración/semilla fuera de límites")
    graph = Graph(scenario.model_copy(deep=True))
    p = scenario.simulation_params
    units = []
    for w in scenario.demand_waves:
        for _ in range(w.units):
            units.append(Unit(len(units), w.tick, w.origin, w.destination))
    queues: dict[str, FIFO[int]] = {e: FIFO() for e in graph.edges}
    occupied = {e.id: e.background_occupancy_units for e in graph.edges.values()}
    closed_at = {e.id: -1 for e in graph.edges.values() if not e.enabled}
    snapshots = []
    peak_queue = 0
    for tick in range(duration_ticks):
        admissions = []
        completions = []
        arrivals: Counter[str] = Counter()  # solo informativo para la vista
        for event in scenario.events:
            if event.tick == tick:
                graph.edges[event.edge_id].enabled = event.enabled
                if not event.enabled:
                    closed_at[event.edge_id] = tick
        for u in units:
            if u.state == "pending" and u.spawn_tick == tick:
                u.state = "waiting"
            elif u.state == "in_transit":
                u.remaining_seconds -= p.tick_seconds
                if u.remaining_seconds <= 0:
                    edge = graph.edges[u.edge_id]
                    occupied[edge.id] -= 1
                    u.node, u.edge_id, u.state = edge.to, None, "waiting"
                    completions.append({"unit_id": u.id, "edge_id": edge.id})
        # A closed queue is retained for its closure tick and rerouted next tick.
        for edge_id, queue in queues.items():
            if not graph.edges[edge_id].enabled and closed_at[edge_id] < tick:
                while queue:
                    units[queue.pop()].edge_id = None
        costs = graph.costs(occupied, {e: len(q) for e, q in queues.items()})
        routes = {}
        for u in units:  # Stable unit IDs break simultaneous arrival ties.
            if u.state != "waiting" or u.edge_id is not None:
                continue
            if u.node == u.destination and graph.nodes[u.node].enabled:
                u.state, u.arrival_tick = "arrived", tick
                arrivals[u.node] += 1
                continue
            key = (u.node, u.destination)
            if key not in routes:
                routes[key] = route(graph, *key, algorithm, costs, trace=False)
            result = routes[key]
            if not result["reachable"]:
                u.state = "unreachable"
            else:
                u.edge_id = result["edge_ids"][0]
                queues[u.edge_id].push(u.id)
        for edge_id, queue in queues.items():
            edge = graph.edges[edge_id]
            if not edge.enabled:
                continue
            available = min(
                edge.throughput_units_per_tick,
                edge.occupancy_capacity_units - occupied[edge_id],
            )
            for _ in range(min(available, len(queue))):
                u = units[queue.pop()]
                ratio = occupied[edge_id] / edge.occupancy_capacity_units
                moving = (
                    edge.length_m
                    / p.walking_speed_m_s
                    * (1 + p.congestion_alpha * ratio**p.congestion_beta)
                )
                duration = max(
                    p.tick_seconds, ceil(moving / p.tick_seconds) * p.tick_seconds
                )
                u.state = "in_transit"
                u.remaining_seconds = u.duration_seconds = duration
                occupied[edge_id] += 1
                admissions.append(
                    {"unit_id": u.id, "edge_id": edge_id, "duration_seconds": duration}
                )
        counts = {
            s: 0 for s in ("pending", "waiting", "in_transit", "arrived", "unreachable")
        }
        node_waiting = {n: 0 for n in graph.nodes}
        travel_times = []
        moving_groups: dict[tuple, int] = {}
        for u in units:
            counts[u.state] += 1
            if u.state == "waiting":
                node_waiting[u.node] += 1
            if u.state == "arrived":
                travel_times.append((u.arrival_tick - u.spawn_tick) * p.tick_seconds)
            if u.state == "in_transit":
                key = (u.edge_id, u.remaining_seconds, u.duration_seconds)
                moving_groups[key] = moving_groups.get(key, 0) + 1
        peak_queue = max(peak_queue, counts["waiting"])
        spawned = len(units) - counts["pending"]
        metrics = {
            **counts,
            "scheduled": len(units),
            "spawned": spawned,
            "max_queue": peak_queue,
            "arrival_rate": counts["arrived"] / spawned if spawned else 0,
            "mean_travel_seconds": sum(travel_times) / len(travel_times)
            if travel_times
            else None,
            "simulated_seconds": tick * p.tick_seconds,
        }
        # Invariants are executed in every run, not just the test suite.
        assert sum(counts.values()) == len(units)
        queued = [uid for q in queues.values() for uid in q]
        assert len(queued) == len(set(queued)) == counts["waiting"]
        assert set(queued) == {u.id for u in units if u.state == "waiting"}
        transit_counts = Counter(u.edge_id for u in units if u.state == "in_transit")
        for edge in graph.edges.values():
            assert (
                occupied[edge.id]
                == edge.background_occupancy_units + transit_counts[edge.id]
            )
            assert 0 <= occupied[edge.id] <= edge.occupancy_capacity_units
        assert all(u.remaining_seconds > 0 for u in units if u.state == "in_transit")
        assert all(graph.usable(a["edge_id"]) for a in admissions)
        snapshots.append(
            {
                "tick": tick,
                "metrics": metrics,
                "node_waiting": node_waiting,
                "edges": {
                    e.id: {
                        "enabled": e.enabled,
                        "occupancy": occupied[e.id],
                        "queue": len(queues[e.id]),
                    }
                    for e in graph.edges.values()
                },
                "movements": [
                    {
                        "edge_id": k[0],
                        "remaining_seconds": k[1],
                        "duration_seconds": k[2],
                        "units": v,
                    }
                    for k, v in moving_groups.items()
                ],
                "admissions": admissions,
                "completions": completions,
                "arrivals": [
                    {"node_id": n, "units": arrivals[n]} for n in sorted(arrivals)
                ],
            }
        )
    return {
        "algorithm": algorithm,
        "seed": seed,
        "tick_seconds": p.tick_seconds,
        "duration_ticks": duration_ticks,
        "final_metrics": snapshots[-1]["metrics"],
        "snapshots": snapshots,
        "final_units": [asdict(u) for u in units],
    }
