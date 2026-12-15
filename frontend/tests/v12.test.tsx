import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { explorationState } from "../src/utils/exploration";
import { flowLayout } from "../src/utils/flowLayout";
import { compareRows, configDifferences } from "../src/components/CompareView";
import type { CompareSide } from "../src/components/CompareView";
import { AlgorithmExplorer } from "../src/components/AlgorithmExplorer";
import { PresentationHud } from "../src/components/PresentationHud";
import type { Edge, Route, Scenario, Simulation, Snapshot } from "../src/model/types";
import { useState } from "react";

// Traza con la forma real de trace_schema_version 1.1.0 (A → B → C).
const route: Route = {
  algorithm: "astar",
  reachable: true,
  node_ids: ["A", "B", "C"],
  edge_ids: ["AB", "BC"],
  hops: 2,
  cost_seconds: 20,
  expanded_count: 3,
  discovered_count: 3,
  elapsed_ms: 0.4,
  heuristic_warning: null,
  search_trace: [
    {
      type: "expand",
      node_id: "A",
      edge_id: null,
      g: 0,
      h: 16,
      f: 16,
      depth: 0,
      frontier_size: 0,
      expanded_count: 1,
    },
    {
      type: "relax",
      node_id: "B",
      edge_id: "AB",
      g: 10,
      h: 8,
      f: 18,
      depth: 1,
      frontier_size: 1,
      expanded_count: 1,
    },
    {
      type: "relax",
      node_id: "D",
      edge_id: "AD",
      g: 30,
      h: 9,
      f: 39,
      depth: 1,
      frontier_size: 2,
      expanded_count: 1,
    },
    {
      type: "expand",
      node_id: "B",
      edge_id: null,
      g: 10,
      h: 8,
      f: 18,
      depth: 1,
      frontier_size: 1,
      expanded_count: 2,
    },
    {
      type: "relax",
      node_id: "C",
      edge_id: "BC",
      g: 20,
      h: 0,
      f: 20,
      depth: 2,
      frontier_size: 2,
      expanded_count: 2,
    },
    {
      type: "expand",
      node_id: "C",
      edge_id: null,
      g: 20,
      h: 0,
      f: 20,
      depth: 2,
      frontier_size: 1,
      expanded_count: 3,
    },
    { type: "finish", node_id: "C", edge_id: null },
  ],
};

describe("explorationState", () => {
  it("reconstruye frontera, expandidos y valores reales en cada paso", () => {
    const s3 = explorationState(route, 3);
    expect([...s3.expanded]).toEqual(["A"]);
    expect([...s3.frontier].sort()).toEqual(["B", "D"]);
    expect([...s3.considered].sort()).toEqual(["AB", "AD"]);
    expect(s3.current).toBe("A");
    expect(s3.f).toBe(39);
    expect(s3.frontierSize).toBe(2);
    const s4 = explorationState(route, 4);
    expect(s4.current).toBe("B");
    expect([...s4.frontier]).toEqual(["D"]);
  });
  it("retroceder equivale a recomputar el prefijo de la traza", () => {
    const forward = explorationState(route, 5);
    const back = explorationState(route, 4);
    expect(back).toEqual(explorationState(route, 4));
    expect(back.step).toBe(forward.step - 1);
    expect(back.frontier.has("C")).toBe(false);
  });
  it("marca el final y acota los pasos", () => {
    const end = explorationState(route, 99);
    expect(end.step).toBe(7);
    expect(end.done).toBe(true);
    expect(end.current).toBeUndefined();
    expect(explorationState(route, -3).step).toBe(0);
    expect(explorationState(undefined, 3).total).toBe(0);
  });
  it("no inventa métricas si la traza antigua no las trae", () => {
    const legacy = {
      ...route,
      search_trace: route.search_trace.map(({ type, node_id, edge_id }) => ({
        type,
        node_id,
        edge_id,
      })),
    };
    const s = explorationState(legacy, 2);
    expect(s.g).toBeUndefined();
    expect(s.frontierSize).toBeUndefined();
    expect(s.expandedCount).toBe(1);
  });
});

const edge = (id: string): Edge => ({
  id,
  from: "A",
  to: "B",
  length_m: 100,
  enabled: true,
  occupancy_capacity_units: 10,
  throughput_units_per_tick: 2,
  background_occupancy_units: 0,
  geometry: [
    [-15.84, -70.02],
    [-15.841, -70.021],
  ],
});
const snapshot = (movements: Snapshot["movements"]): Snapshot => ({
  tick: 3,
  metrics: {
    pending: 0,
    waiting: 4,
    in_transit: movements.reduce((n, m) => n + m.units, 0),
    arrived: 2,
    unreachable: 0,
    scheduled: 0,
    spawned: 0,
    max_queue: 4,
    arrival_rate: 0,
    mean_travel_seconds: null,
    simulated_seconds: 30,
  },
  node_waiting: {},
  edges: {
    e1: { enabled: true, occupancy: 1, queue: 3 },
    e2: { enabled: true, occupancy: 0, queue: 1 },
  },
  movements,
  arrivals: [{ node_id: "B", units: 2 }],
});

describe("flowLayout", () => {
  const edges = new Map(["e1", "e2"].map((id) => [id, edge(id)]));
  it("conserva unidades en tránsito y en cola del snapshot", () => {
    const snap = snapshot([
      { edge_id: "e1", remaining_seconds: 20, duration_seconds: 40, units: 3 },
      { edge_id: "e2", remaining_seconds: 10, duration_seconds: 40, units: 5 },
    ]);
    const layout = flowLayout(snap, edges, 0.5);
    expect(layout.inTransit).toBe(snap.metrics.in_transit);
    expect(layout.queued).toBe(snap.metrics.waiting);
    expect(layout.arrivals).toEqual([{ nodeId: "B", units: 2 }]);
    // La interpolación solo mueve: 1 − (20 − 5)/40.
    expect(layout.groups[0].progress).toBeCloseTo(0.625);
  });
  it("con movimiento reducido no interpola y al agrupar no pierde unidades", () => {
    const many = Array.from({ length: 30 }, (_, i) => ({
      edge_id: i % 2 ? "e1" : "e2",
      remaining_seconds: 10 + i,
      duration_seconds: 60,
      units: 1 + (i % 3),
    }));
    const snap = snapshot(many);
    const still = flowLayout(snap, edges, 0);
    expect(still.groups[0].progress).toBeCloseTo(1 - 10 / 60);
    const grouped = flowLayout(snap, edges, 0.3, 10, 5);
    expect(grouped.aggregated).toBe(true);
    expect(grouped.groups).toHaveLength(2);
    expect(grouped.inTransit).toBe(snap.metrics.in_transit);
  });
});

const scenario = {
  id: "puno_centro",
  nodes: [],
  edges: [],
} as unknown as Scenario;
const sim = (over: Partial<Simulation>): Simulation =>
  ({
    snapshots: [],
    final_metrics: { arrived: 10, max_queue: 4 },
    algorithm: "dijkstra",
    seed: 42,
    warning: "",
    duration_ticks: 120,
    demand_waves: [{ tick: 0, origin: "A", destination: "B", units: 10 }],
    parameters: { tick_seconds: 10 },
    ...over,
  }) as unknown as Simulation;
const side = (over: Partial<CompareSide>): CompareSide => ({
  scenario,
  algorithm: "dijkstra",
  start: "A",
  end: "B",
  blockedNodes: new Set(),
  comparison: {
    warning: "",
    results: {
      bfs: route,
      dijkstra: { ...route, cost_seconds: 100, hops: 5, expanded_count: 20 },
      astar: route,
    },
  },
  simulation: sim({}),
  ...over,
});

describe("comparación de escenarios", () => {
  it("calcula B − A solo con valores reales", () => {
    const b = side({
      comparison: {
        warning: "",
        results: {
          bfs: route,
          dijkstra: {
            ...route,
            cost_seconds: 130,
            hops: 6,
            expanded_count: 18,
          },
          astar: route,
        },
      },
      simulation: sim({
        final_metrics: {
          arrived: 7,
          max_queue: 9,
        } as Simulation["final_metrics"],
      }),
    });
    const rows = compareRows(side({}), b);
    expect(rows.map((r) => r.delta)).toEqual([
      "+30",
      "+1",
      "−2",
      "−3",
      "+5",
      "—",
    ]);
    const missing = compareRows(side({}), side({ simulation: undefined }));
    expect(missing[3]).toMatchObject({ b: "—", delta: "—" });
  });
  it("advierte configuraciones no equivalentes", () => {
    expect(configDifferences(side({}), side({}))).toEqual([]);
    const diff = configDifferences(
      side({}),
      side({
        algorithm: "bfs",
        simulation: sim({ duration_ticks: 60, seed: 7 }),
      }),
    );
    expect(diff.join(" ")).toMatch(/Algoritmo distinto/);
    expect(diff.join(" ")).toMatch(/Horizonte distinto/);
    expect(diff.join(" ")).toMatch(/Semilla distinta/);
  });
});

function ExplorerHarness() {
  const [step, setStep] = useState(0);
  const [algorithm, setAlgorithm] = useState<"bfs" | "dijkstra" | "astar">(
    "astar",
  );
  return (
    <AlgorithmExplorer
      algorithm={algorithm}
      onAlgorithm={setAlgorithm}
      route={route}
      state={explorationState(route, step)}
      onStep={setStep}
    />
  );
}

describe("AlgorithmExplorer", () => {
  it("avanza, retrocede, reinicia y muestra f(n) = g(n) + h(n)", () => {
    render(<ExplorerHarness />);
    expect(screen.getByText("f(n) = g(n) + h(n)")).toBeInTheDocument();
    const next = screen.getByRole("button", { name: "Avanzar un paso" });
    fireEvent.click(next);
    fireEvent.click(next);
    expect(screen.getByLabelText("Línea temporal de exploración")).toHaveValue(
      "2",
    );
    expect(screen.getByText("18 s")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retroceder un paso" }));
    expect(screen.getByLabelText("Línea temporal de exploración")).toHaveValue(
      "1",
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Reiniciar exploración" }),
    );
    expect(screen.getByLabelText("Línea temporal de exploración")).toHaveValue(
      "0",
    );
    fireEvent.click(screen.getByRole("button", { name: "BFS" }));
    expect(
      screen.getByText("Exploración por niveles mediante FIFO"),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Leyenda de exploración")).toBeInTheDocument();
  });
  it("informa traza vacía y destino inalcanzable", () => {
    const closed = {
      ...route,
      reachable: false,
      hops: null,
      cost_seconds: null,
      search_trace: [],
    };
    render(
      <AlgorithmExplorer
        algorithm="dijkstra"
        onAlgorithm={() => {}}
        route={closed}
        state={explorationState(closed, 0)}
        onStep={() => {}}
      />,
    );
    expect(screen.getByText(/traza está vacía/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Iniciar exploración" }),
    ).toBeDisabled();
  });
});

describe("PresentationHud", () => {
  it("muestra solo métricas disponibles y permite salir", () => {
    let exited = false;
    const props = {
      algorithm: "astar" as const,
      onAlgorithm: () => {},
      route,
      tick: 0,
      lastTick: 0,
      hasSimulation: false,
      playing: false,
      busy: false,
      originLabel: "Plaza",
      destinationLabel: "Parque",
      onPlay: () => {},
      onStep: () => {},
      onRestart: () => {},
      onRun: () => {},
      onCompare: () => {},
      onExit: () => {
        exited = true;
      },
    };
    const { rerender } = render(<PresentationHud {...props} />);
    expect(screen.queryByText("Llegaron")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Simular con A\*/ }),
    ).toBeInTheDocument();
    rerender(
      <PresentationHud
        {...props}
        hasSimulation
        snapshot={snapshot([])}
        tick={3}
        lastTick={10}
      />,
    );
    expect(screen.getByText("2 u.")).toBeInTheDocument();
    expect(screen.getByText("3 / 10")).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Salir del modo exposición" }),
    );
    expect(exited).toBe(true);
  });
});

describe("mapa de calor de ocupación simulada", () => {
  it("clasifica la ocupación en cinco escalones y deja 0 % sin color", async () => {
    const { heatLevel, HEAT_STEPS } = await import("../src/utils/heat");
    expect(heatLevel(0)).toBe(0);
    expect(heatLevel(0.05)).toBe(1);
    expect(heatLevel(0.2)).toBe(1);
    expect(heatLevel(0.21)).toBe(2);
    expect(heatLevel(0.6)).toBe(3);
    expect(heatLevel(0.8)).toBe(4);
    expect(heatLevel(1)).toBe(5);
    expect(HEAT_STEPS).toHaveLength(5);
  });
  it("usa el snapshot y el sentido más cargado del tramo", async () => {
    const { edgeHeat } = await import("../src/utils/heat");
    const a = { ...edge("e1"), background_occupancy_units: 1 };
    const b = { ...edge("e2"), from: "B", to: "A" };
    expect(edgeHeat(a, undefined, undefined)).toEqual({
      occupied: 1,
      capacity: 10,
      ratio: 0.1,
    });
    const snap = snapshot([]);
    snap.edges.e2 = { enabled: true, occupancy: 7, queue: 0 };
    expect(edgeHeat(a, b, snap).ratio).toBeCloseTo(0.7);
  });
});

it("el HUD alterna el mapa de calor", () => {
  let heat = false;
  render(
    <PresentationHud
      algorithm="dijkstra"
      onAlgorithm={() => {}}
      tick={0}
      lastTick={0}
      hasSimulation={false}
      playing={false}
      busy={false}
      originLabel="A"
      destinationLabel="B"
      onPlay={() => {}}
      onStep={() => {}}
      onRestart={() => {}}
      onRun={() => {}}
      onCompare={() => {}}
      onExit={() => {}}
      heat={heat}
      onHeatChange={(v) => {
        heat = v;
      }}
    />,
  );
  const toggle = screen.getByRole("button", { name: "Mapa de calor" });
  expect(toggle).toHaveAttribute("aria-pressed", "false");
  fireEvent.click(toggle);
  expect(heat).toBe(true);
});
