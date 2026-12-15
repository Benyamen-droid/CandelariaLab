import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "../src/views/AcademicLab";
import { csv, report, WARNING } from "../src/services/export";
import type { Comparison, Scenario, Simulation } from "../src/model/types";
import raw from "../../data/scenarios/congestion_norte.json";
const scenario = raw as Scenario;
const route = {
  reachable: true,
  node_ids: ["S0", "S4", "S5", "S6", "S7", "S11"],
  edge_ids: ["E02", "E14", "E18", "E22", "E26"],
  hops: 5,
  cost_seconds: 400,
  expanded_count: 12,
  discovered_count: 12,
  elapsed_ms: 0.1,
  heuristic_warning: null,
  search_trace: [
    { type: "expand", node_id: "S0", edge_id: null },
    { type: "finish", node_id: "S11", edge_id: null },
  ],
};
const comparison: Comparison = {
  warning: WARNING,
  results: {
    bfs: { ...route, algorithm: "bfs", cost_seconds: 566.666 },
    dijkstra: { ...route, algorithm: "dijkstra" },
    astar: { ...route, algorithm: "astar" },
  },
};
const metrics = {
  pending: 0,
  waiting: 5,
  in_transit: 1,
  arrived: 0,
  unreachable: 0,
  scheduled: 6,
  spawned: 6,
  max_queue: 5,
  arrival_rate: 0,
  mean_travel_seconds: null,
  simulated_seconds: 0,
};
const simulation: Simulation = {
  warning: WARNING,
  algorithm: "dijkstra",
  seed: 42,
  final_metrics: metrics,
  snapshots: [
    { tick: 0, metrics, node_waiting: {}, edges: {}, movements: [] },
    {
      tick: 1,
      metrics: { ...metrics, simulated_seconds: 10 },
      node_waiting: {},
      edges: {},
      movements: [],
    },
  ],
};
const fetchMock = vi.fn();
beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (url: string) => ({
    ok: true,
    json: async () =>
      url.endsWith("/scenarios")
        ? [
            { id: "congestion_norte", title: scenario.title },
            { id: "normal", title: "Normal" },
          ]
        : url.includes("compare")
          ? comparison
          : url.includes("/run")
            ? simulation
            : scenario,
  }));
});
async function ready() {
  render(<App />);
  await screen.findByRole("button", { name: /Comparar los tres/ });
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: /Comparar los tres/ }),
    ).toBeEnabled(),
  );
}
describe("Experimento académico", () => {
  it("carga la red, mantiene el aviso y expone controles por teclado", async () => {
    await ready();
    expect(screen.getByRole("note")).toHaveTextContent(WARNING);
    expect(
      screen.getByRole("img", { name: /Red dirigida/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Seleccionar nodo S0" }),
    ).toHaveAttribute("tabindex", "0");
  });
  it("compara, cambia el origen desde SVG e invalida resultados", async () => {
    await ready();
    await userEvent.click(
      screen.getByRole("button", { name: /Comparar los tres/ }),
    );
    await screen.findByText("566.666");
    await userEvent.click(
      screen.getByRole("button", { name: "Seleccionar nodo S4" }),
    );
    expect(screen.queryByText("566.666")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Origen")).toHaveValue("S4");
  });
  it("envía cambios de cierre y carga en un snapshot nuevo", async () => {
    await ready();
    await userEvent.click(screen.getByText("Editar 34 aristas dirigidas"));
    await userEvent.click(
      screen.getByRole("button", { name: "Cambiar cierre E02" }),
    );
    fireEvent.change(screen.getByLabelText("Carga E00"), {
      target: { value: "4" },
    });
    await userEvent.click(
      screen.getByRole("button", { name: /Comparar los tres/ }),
    );
    await screen.findByText("566.666");
    const request = fetchMock.mock.calls.find((c) =>
      String(c[0]).includes("compare"),
    )!;
    const body = JSON.parse(request[1].body);
    expect(body.enabled_overrides.E02).toBe(false);
    expect(body.occupancy_overrides.E00).toBe(4);
  });
  it("avanza trazas y ticks de manera independiente", async () => {
    await ready();
    await userEvent.click(
      screen.getByRole("button", { name: /Comparar los tres/ }),
    );
    await screen.findByText("566.666");
    await userEvent.click(
      screen.getByRole("button", { name: "Paso de búsqueda" }),
    );
    expect(screen.getByLabelText("Paso de exploración")).toHaveValue("1");
    await userEvent.click(
      screen.getByRole("button", { name: /Ejecutar simulación/ }),
    );
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Avanzar 1 tick" }),
      ).toBeEnabled(),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Avanzar 1 tick" }),
    );
    expect(screen.getByLabelText("Tick de simulación")).toHaveValue("1");
    expect(screen.getByLabelText("Paso de exploración")).toHaveValue("1");
    await userEvent.click(
      screen.getByRole("button", { name: "Reiniciar reloj" }),
    );
    expect(screen.getByLabelText("Tick de simulación")).toHaveValue("0");
  });
  it("exporta JSON local con parámetros, aviso y metadatos", async () => {
    await ready();
    await userEvent.click(
      screen.getByRole("button", { name: /Comparar los tres/ }),
    );
    await screen.findByText("566.666");
    const create = vi.fn(() => "blob:test");
    vi.stubGlobal(
      "URL",
      Object.assign(URL, { createObjectURL: create, revokeObjectURL: vi.fn() }),
    );
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});
    await userEvent.click(screen.getByRole("button", { name: "↓ JSON" }));
    expect(create).toHaveBeenCalled();
    expect(click).toHaveBeenCalled();
    click.mockRestore();
    const data = report(scenario, comparison, simulation, 42, "dijkstra");
    expect(data.warning).toBe(WARNING);
    expect(data.seed).toBe(42);
    expect(csv(data)).toContain("timestamp_export_utc");
    expect(csv(data)).toContain(WARNING);
    expect(csv(data)).toContain("cost_seconds");
  });
  it("presenta la API no disponible sin ocultar el aviso", async () => {
    fetchMock.mockRejectedValue(new Error("sin conexión"));
    render(<App />);
    await screen.findByRole("alert");
    expect(screen.getByRole("note")).toHaveTextContent(WARNING);
  });
  it("muestra sin camino e impide valores inválidos", async () => {
    await ready();
    fetchMock.mockImplementationOnce(async () => ({
      ok: true,
      json: async () => ({
        ...comparison,
        results: Object.fromEntries(
          Object.entries(comparison.results).map(([a, r]) => [
            a,
            {
              ...r,
              reachable: false,
              node_ids: [],
              edge_ids: [],
              cost_seconds: null,
              hops: null,
            },
          ]),
        ),
      }),
    }));
    await userEvent.click(
      screen.getByRole("button", { name: /Comparar los tres/ }),
    );
    expect(await screen.findAllByText("Sin camino disponible")).toHaveLength(3);
    fireEvent.change(screen.getByLabelText("Duración (ticks)"), {
      target: { value: "0" },
    });
    expect(screen.getByLabelText("Duración (ticks)")).toBeInvalid();
  });
  it("restaura el fixture original después de editarlo", async () => {
    await ready();
    await userEvent.click(screen.getByText("Editar 34 aristas dirigidas"));
    await userEvent.click(
      screen.getByRole("button", { name: "Cambiar cierre E02" }),
    );
    expect(
      screen.getByRole("button", { name: "Cambiar cierre E02" }),
    ).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(
      screen.getByRole("button", { name: /Restaurar escenario/ }),
    );
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Cambiar cierre E02" }),
      ).toHaveAttribute("aria-pressed", "false"),
    );
  });
});
