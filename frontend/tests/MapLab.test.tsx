import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import type { Scenario } from "../src/model/types";
import raw from "../../data/geographic/puno_centro.json";
vi.mock("../src/components/CityMap", () => ({
  CityMap: (p: {
    onNode: (id: string) => void;
    onEdge: (id: string) => void;
    tool: string;
    scenario: Scenario;
  }) => (
    <div aria-label="Mapa de prueba">
      <button onClick={() => p.onNode(p.scenario.nodes[10].id)}>
        Intersección real
      </button>
      <button onClick={() => p.onEdge(p.scenario.edges[10].id)}>
        Tramo real
      </button>
      <span>{p.tool}</span>
    </div>
  ),
}));
import MapLab from "../src/views/MapLab";
const scenario = raw as Scenario;
const fetchMock = vi.fn();
const result = {
  reachable: true,
  node_ids: [scenario.default_origin, scenario.default_destination],
  edge_ids: [scenario.edges[10].id],
  hops: 1,
  cost_seconds: 100,
  expanded_count: 2,
  search_trace: [],
  elapsed_ms: 0.2,
};
const comparison = {
  results: { bfs: result, dijkstra: result, astar: result },
};
const metrics = {
  pending: 0,
  waiting: 10,
  in_transit: 20,
  arrived: 0,
  unreachable: 0,
  scheduled: 30,
  spawned: 30,
  max_queue: 10,
  arrival_rate: 0,
  mean_travel_seconds: null,
  simulated_seconds: 0,
};
const sim = {
  algorithm: "dijkstra",
  seed: 42,
  final_metrics: metrics,
  snapshots: [
    { tick: 0, metrics, node_waiting: {}, edges: {}, movements: [] },
    { tick: 1, metrics, node_waiting: {}, edges: {}, movements: [] },
  ],
};
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockImplementation(async (url: string) => ({
    ok: true,
    json: async () =>
      url.includes("compare")
        ? comparison
        : url.includes("/run")
          ? sim
          : structuredClone(scenario),
  }));
});
async function ready() {
  render(<MapLab />);
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: /Ver grupos en movimiento/ }),
    ).toBeEnabled(),
  );
  await screen.findByText("Comparación automática");
  await waitFor(() => expect(screen.getAllByText("100")).toHaveLength(3));
}
it("abre Puno con rutas automáticas y herramientas directas", async () => {
  await ready();
  expect(
    screen.getByRole("heading", { name: /Puno, en movimiento/ }),
  ).toBeInTheDocument();
  expect(screen.getByRole("note")).toHaveTextContent("datos ficticios");
  expect(screen.getByLabelText("Mapa de prueba")).toBeInTheDocument();
});
it("selecciona origen desde el mapa y sincroniza la oleada", async () => {
  await ready();
  await userEvent.click(screen.getByRole("button", { name: "Elegir origen" }));
  await userEvent.click(
    screen.getByRole("button", { name: "Intersección real" }),
  );
  await userEvent.click(
    screen.getByRole("button", { name: /Ver grupos en movimiento/ }),
  );
  await waitFor(() =>
    expect(
      fetchMock.mock.calls.some((c) => String(c[0]).includes("/run")),
    ).toBe(true),
  );
  const call = fetchMock.mock.calls.find((c) => String(c[0]).includes("/run"))!;
  expect(JSON.parse(call[1].body).demand_waves[0].origin).toBe(
    scenario.nodes[10].id,
  );
});
it("cierra ambos sentidos de un tramo en un snapshot nuevo", async () => {
  await ready();
  await userEvent.click(screen.getByRole("button", { name: "Cerrar tramo" }));
  await userEvent.click(screen.getByRole("button", { name: "Tramo real" }));
  await waitFor(() =>
    expect(screen.getByRole("status")).toHaveTextContent("tramo cerrado"),
  );
  await waitFor(() =>
    expect(
      fetchMock.mock.calls.filter((c) => String(c[0]).includes("compare"))
        .length,
    ).toBeGreaterThan(1),
  );
  const call = fetchMock.mock.calls
    .filter((c) => String(c[0]).includes("compare"))
    .at(-1)!;
  const edits = JSON.parse(call[1].body).enabled_overrides;
  const edge = scenario.edges[10];
  expect(edits[edge.id]).toBe(false);
  scenario.edges
    .filter(
      (e) =>
        e.from === edge.to &&
        e.to === edge.from &&
        e.osm_way_id === edge.osm_way_id,
    )
    .forEach((e) => expect(edits[e.id]).toBe(false));
});
it("añade grupos por clic y conserva los límites", async () => {
  await ready();
  await userEvent.click(screen.getByRole("button", { name: "Añadir grupos" }));
  await userEvent.click(
    screen.getByRole("button", { name: "Intersección real" }),
  );
  await userEvent.click(
    screen.getByRole("button", { name: /Ver grupos en movimiento/ }),
  );
  await waitFor(() =>
    expect(
      fetchMock.mock.calls.some((c) => String(c[0]).includes("/run")),
    ).toBe(true),
  );
  const call = fetchMock.mock.calls.find((c) => String(c[0]).includes("/run"))!;
  expect(JSON.parse(call[1].body).demand_waves).toHaveLength(2);
});
it("guarda referencia, cambia parámetros y vuelve a calcular", async () => {
  await ready();
  await userEvent.click(
    screen.getByRole("button", { name: /Ver grupos en movimiento/ }),
  );
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "Guardar corrida como referencia" }),
    ).toBeEnabled(),
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Guardar corrida como referencia" }),
  );
  expect(screen.getByText(/Referencia: Dijkstra/)).toBeInTheDocument();
  await userEvent.click(screen.getByText("Ajustes y oleadas"));
  fireEvent.change(screen.getByLabelText("Duración de experimento"), {
    target: { value: "120" },
  });
  await waitFor(() => expect(screen.getAllByText("100")).toHaveLength(3));
  expect(screen.getByText(/Actual: Dijkstra, 120 ticks/)).toBeInTheDocument();
});
it("informa fallo de conexión y ofrece reintento", async () => {
  fetchMock.mockRejectedValue(new Error("offline"));
  render(<MapLab />);
  expect(await screen.findByRole("alert")).toHaveTextContent("backend");
  expect(
    screen.getByRole("button", { name: "Reintentar" }),
  ).toBeInTheDocument();
});

it("muestra el cierre y permite reabrirlo y deshacer la reapertura", async () => {
  await ready();
  await userEvent.click(screen.getByRole("button", { name: "Cerrar tramo" }));
  await userEvent.click(screen.getByRole("button", { name: "Tramo real" }));
  const edge = scenario.edges[10];
  await userEvent.click(
    screen.getByRole("button", { name: `Reabrir ${edge.name} ${edge.id}` }),
  );
  expect(screen.getByText("No hay tramos cerrados")).toBeInTheDocument();
  await userEvent.click(
    within(screen.getByRole("region", { name: "Tramos cerrados" })).getByRole(
      "button",
      { name: "Deshacer" },
    ),
  );
  expect(
    screen.getByRole("button", { name: `Reabrir ${edge.name} ${edge.id}` }),
  ).toBeInTheDocument();
  await userEvent.click(
    screen.getByRole("button", { name: "Deshacer último cambio" }),
  );
  expect(screen.getByText("No hay tramos cerrados")).toBeInTheDocument();
});

it("reabre todos los accesos sin perder los grupos elegidos", async () => {
  await ready();
  fireEvent.change(screen.getByLabelText("Unidades iniciales"), {
    target: { value: "42" },
  });
  await userEvent.click(
    screen.getByRole("button", { name: "Aislar el destino" }),
  );
  await userEvent.click(screen.getByRole("button", { name: "Reabrir todos" }));
  expect(screen.getByLabelText("Unidades iniciales")).toHaveValue("42");
  expect(screen.getByText("No hay tramos cerrados")).toBeInTheDocument();
  await userEvent.click(
    screen.getByRole("button", { name: /Ver grupos en movimiento/ }),
  );
  await waitFor(() =>
    expect(
      fetchMock.mock.calls.some((c) => String(c[0]).includes("/run")),
    ).toBe(true),
  );
  const call = fetchMock.mock.calls.find((c) => String(c[0]).includes("/run"))!;
  const body = JSON.parse(call[1].body);
  expect(body.demand_waves[0].units).toBe(42);
  expect(Object.values(body.enabled_overrides).every((v) => v === true)).toBe(
    true,
  );
});

it("busca una calle y presenta su acción explícita de cierre", async () => {
  await ready();
  fireEvent.change(screen.getByLabelText("Buscar calle"), {
    target: { value: "Lambayeque" },
  });
  await userEvent.click(
    screen.getAllByRole("button", { name: /Jirón Lambayeque/ })[0],
  );
  expect(
    screen.getByRole("button", { name: "Cerrar este tramo" }),
  ).toBeInTheDocument();
  await userEvent.click(
    screen.getByRole("button", { name: "Cerrar este tramo" }),
  );
  expect(
    screen.getByRole("region", { name: "Tramos cerrados" }),
  ).toHaveTextContent("Jirón Lambayeque");
});

it("deshace cambios de duración y semilla sin alterar el escenario", async () => {
  await ready();
  await userEvent.click(screen.getByText("Ajustes y oleadas"));
  fireEvent.change(screen.getByLabelText("Duración de experimento"), {
    target: { value: "120" },
  });
  fireEvent.change(screen.getByLabelText("Semilla de experimento"), {
    target: { value: "123" },
  });
  await userEvent.click(
    screen.getByRole("button", { name: "Deshacer último cambio" }),
  );
  expect(screen.getByLabelText("Semilla de experimento")).toHaveValue(42);
  expect(screen.getByLabelText("Duración de experimento")).toHaveValue(120);
  await userEvent.click(
    screen.getByRole("button", { name: "Deshacer último cambio" }),
  );
  expect(screen.getByLabelText("Duración de experimento")).toHaveValue(180);
  await userEvent.click(screen.getByRole("tab", { name: /Cierres/ }));
  expect(screen.getByText("No hay tramos cerrados")).toBeInTheDocument();
});
it("cierra y reabre un cruce enviando closed_node_ids", async () => {
  await ready();
  const node = scenario.nodes[10];
  await userEvent.click(screen.getByRole("button", { name: "Cerrar cruce" }));
  await userEvent.click(
    screen.getByRole("button", { name: "Intersección real" }),
  );
  await waitFor(() =>
    expect(screen.getByRole("status")).toHaveTextContent("1 cruce bloqueado"),
  );
  await waitFor(() => {
    const last = fetchMock.mock.calls
      .filter((c) => String(c[0]).includes("compare"))
      .at(-1)!;
    expect(JSON.parse(last[1].body).closed_node_ids).toEqual([node.id]);
  });
  expect(screen.getByText("CRUCE CERRADO EN EL MODELO")).toBeInTheDocument();
  await userEvent.click(
    screen.getByRole("button", {
      name: `Reabrir cruce ${node.label} ${node.id}`,
    }),
  );
  expect(screen.getByText("No hay tramos cerrados")).toBeInTheDocument();
  await waitFor(() => {
    const last = fetchMock.mock.calls
      .filter((c) => String(c[0]).includes("compare"))
      .at(-1)!;
    expect(JSON.parse(last[1].body).closed_node_ids).toEqual([]);
  });
});
it("cerrar un tramo bloquea también sus cruces salvo A y B", async () => {
  await ready();
  const street = scenario.edges[10];
  await userEvent.click(screen.getByRole("button", { name: "Cerrar tramo" }));
  await userEvent.click(screen.getByRole("button", { name: "Tramo real" }));
  const expected = [street.from, street.to]
    .filter(
      (id) =>
        id !== scenario.default_origin && id !== scenario.default_destination,
    )
    .sort();
  await waitFor(() => {
    const last = fetchMock.mock.calls
      .filter((c) => String(c[0]).includes("compare"))
      .at(-1)!;
    expect([...JSON.parse(last[1].body).closed_node_ids].sort()).toEqual(
      expected,
    );
  });
  expect(screen.getByRole("status")).toHaveTextContent(
    `${expected.length} cruces bloqueados`,
  );
  await userEvent.click(screen.getByRole("button", { name: "Reabrir todos" }));
  await waitFor(() => {
    const last = fetchMock.mock.calls
      .filter((c) => String(c[0]).includes("compare"))
      .at(-1)!;
    expect(JSON.parse(last[1].body).closed_node_ids).toEqual([]);
  });
});

it("abre el explorador paso a paso desde la comparación de rutas", async () => {
  await ready();
  await userEvent.click(
    screen.getByRole("button", {
      name: /Ver cómo piensa Dijkstra paso a paso/,
    }),
  );
  const explorer = screen.getByRole("region", { name: "Explorar algoritmo" });
  expect(
    within(explorer).getByText("prioridad = distancia acumulada g(n)"),
  ).toBeInTheDocument();
  await userEvent.click(within(explorer).getByRole("button", { name: "A*" }));
  expect(within(explorer).getByText("f(n) = g(n) + h(n)")).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: /^A\* ?Menor costo/ }),
  ).toHaveAttribute("aria-pressed", "true");
});
it("entra y sale del modo exposición con Escape sin perder la corrida", async () => {
  await ready();
  await userEvent.click(
    screen.getByRole("button", { name: /Ver grupos en movimiento/ }),
  );
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "Avanzar un tick" }),
    ).toBeEnabled(),
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Avanzar un tick" }),
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Modo exposición" }),
  );
  const hud = screen.getByRole("region", { name: "Modo exposición" });
  expect(within(hud).getByRole("button", { name: "Dijkstra" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(within(hud).getByText("1 / 1")).toBeInTheDocument();
  expect(screen.getByRole("note")).toHaveTextContent("datos ficticios");
  fireEvent.keyDown(window, { key: "Escape" });
  await waitFor(() =>
    expect(
      screen.queryByRole("region", { name: "Modo exposición" }),
    ).not.toBeInTheDocument(),
  );
  expect(screen.getByLabelText("Reloj del mapa")).toHaveValue("1");
  expect(
    fetchMock.mock.calls.filter((c) => String(c[0]).includes("/run")),
  ).toHaveLength(1);
});
it("comparación visual: sin referencia guía al usuario y con ella conserva A", async () => {
  await ready();
  await userEvent.click(
    screen.getByRole("button", { name: "Comparación visual" }),
  );
  expect(
    screen.getByText(/Aún no hay referencia guardada/),
  ).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: /Volver al mapa/ }));
  await userEvent.click(
    screen.getByRole("button", { name: /Ver grupos en movimiento/ }),
  );
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: /Guardar corrida como referencia/ }),
    ).toBeEnabled(),
  );
  await userEvent.click(
    screen.getByRole("button", { name: /Guardar corrida como referencia/ }),
  );
  await userEvent.click(screen.getByRole("button", { name: "Cerrar tramo" }));
  await userEvent.click(screen.getByRole("button", { name: "Tramo real" }));
  await userEvent.click(
    screen.getByRole("button", { name: "Comparación visual" }),
  );
  const a = screen.getByRole("article", { name: "Escenario A, referencia" });
  const b = screen.getByRole("article", { name: "Escenario B, actual" });
  expect(a).toHaveTextContent("0 tramos cerrados");
  expect(b).toHaveTextContent("1 tramos cerrados");
  expect(a).toHaveTextContent("Tick 0");
  expect(b).toHaveTextContent("Sin corrida");
  const table = screen.getByRole("table");
  expect(within(table).getByText("Llegadas al final")).toBeInTheDocument();
  expect(
    screen.getByLabelText("Sincronizar zoom y desplazamiento"),
  ).toBeChecked();
  await userEvent.click(
    screen.getByRole("button", { name: "Volver al mapa principal" }),
  );
  expect(screen.getByRole("status")).toHaveTextContent("1 tramo cerrado");
});
it("en exposición cierra y reabre calles sin salir del modo", async () => {
  await ready();
  await userEvent.click(
    screen.getByRole("button", { name: "Modo exposición" }),
  );
  const hud = screen.getByRole("region", { name: "Modo exposición" });
  const group = within(hud).getByRole("group", { name: "Calles cerradas" });
  expect(group).toHaveTextContent("0 calles cerradas");
  await userEvent.click(
    within(group).getByRole("button", { name: /Cerrar o abrir calles/ }),
  );
  expect(screen.getByText("close")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Tramo real" }));
  await waitFor(() => expect(group).toHaveTextContent("1 calle cerrada"));
  await waitFor(() => {
    const last = fetchMock.mock.calls
      .filter((c) => String(c[0]).includes("compare"))
      .at(-1)!;
    const body = JSON.parse(last[1].body);
    expect(
      Object.values(body.enabled_overrides as Record<string, boolean>).filter(
        (v) => !v,
      ).length,
    ).toBeGreaterThan(0);
  });
  await userEvent.click(
    within(group).getByRole("button", { name: "Reabrir todas" }),
  );
  await waitFor(() => expect(group).toHaveTextContent("0 calles cerradas"));
  await userEvent.click(
    within(group).getByRole("button", {
      name: /Deshacer último cambio de cierres/,
    }),
  );
  await waitFor(() => expect(group).toHaveTextContent("1 calle cerrada"));
  expect(
    screen.getByRole("region", { name: "Modo exposición" }),
  ).toBeInTheDocument();
});
