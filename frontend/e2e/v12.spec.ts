import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";

type RouteResult = {
  reachable: boolean;
  node_ids: string[];
  edge_ids: string[];
  hops: number | null;
  search_trace: { type: string; node_id: string }[];
};
type CompareResponse = {
  end_node_id: string;
  results: Record<string, RouteResult>;
};

async function open(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  // Sin teselas externas: la geometría local basta para todos los módulos.
  await page.route("https://tile.openstreetmap.org/**", (route) =>
    route.abort(),
  );
  await page.goto("/");
  await expect(page.locator(".algorithm-card.dijkstra strong")).not.toHaveText(
    "…",
  );
  return errors;
}
async function shot(page: Page, name: string, project: string) {
  mkdirSync("../docs/evidence/v1.2", { recursive: true });
  await page.screenshot({
    path: `../docs/evidence/v1.2/${name}-${project}.png`,
  });
}
async function simulate(page: Page) {
  await page.getByRole("button", { name: /Ver grupos en movimiento/ }).click();
  await expect(
    page.getByRole("button", { name: /Guardar corrida como referencia/ }),
  ).toBeEnabled();
}

test("A · explora A* paso a paso y la ruta final coincide con el backend", async ({
  page,
}, info) => {
  const errors = await open(page);
  let latest: CompareResponse | undefined;
  page.on("response", async (r) => {
    if (r.url().includes("/api/routes/compare") && r.ok())
      latest = (await r.json()) as CompareResponse;
  });
  // Recalcula la comparación para capturar la respuesta usada por la vista.
  await page
    .getByRole("button", { name: "Cerrar un tramo de mi ruta" })
    .click();
  await page.getByRole("button", { name: "Deshacer último cambio" }).click();
  await expect.poll(() => latest !== undefined).toBe(true);
  await page.getByRole("button", { name: "Explorar algoritmo" }).click();
  const explorer = page.getByRole("region", { name: "Explorar algoritmo" });
  await explorer.getByRole("button", { name: "A*", exact: true }).click();
  await expect(
    explorer.getByText("f(n) = g(n) + h(n)", { exact: true }),
  ).toBeVisible();
  await expect(page.locator(".algorithm-card.astar strong")).not.toHaveText(
    "…",
  );
  const astar = latest!.results.astar;
  const timeline = explorer.getByLabel("Línea temporal de exploración");
  await explorer.getByRole("button", { name: "Avanzar un paso" }).click();
  await explorer.getByRole("button", { name: "Avanzar un paso" }).click();
  await expect(timeline).toHaveValue("2");
  await explorer.getByRole("button", { name: "Retroceder un paso" }).click();
  await expect(timeline).toHaveValue("1");
  await expect(page.locator(".explore-label")).toHaveText("Expandiendo");
  await timeline.fill(String(Math.floor(astar.search_trace.length / 2)));
  await shot(page, "explorer-astar", info.project.name);
  await timeline.fill(String(astar.search_trace.length));
  await expect(explorer.getByText(/Fin de la búsqueda/)).toBeVisible();
  const lastExpand = astar.search_trace
    .filter((e) => e.type === "expand")
    .at(-1)!;
  expect(lastExpand.node_id).toBe(latest!.end_node_id);
  expect(astar.node_ids.at(-1)).toBe(latest!.end_node_id);
  await expect(
    explorer.locator(".explorer-stats div", { hasText: "Tramos de la ruta" }),
  ).toContainText(String(astar.hops));
  await expect(page.locator(".algorithm-card.astar p")).toContainText(
    `${astar.hops} tramos`,
  );
  await explorer.getByRole("button", { name: "Reiniciar exploración" }).click();
  await expect(timeline).toHaveValue("0");
  expect(errors).toEqual([]);
});

test("B · compara referencia y cierre en dos mapas sincronizados", async ({
  page,
}, info) => {
  const errors = await open(page);
  await simulate(page);
  await page
    .getByRole("button", { name: /Guardar corrida como referencia/ })
    .click();
  await page
    .getByRole("button", { name: "Cerrar un tramo de mi ruta" })
    .click();
  await expect(page.locator(".algorithm-card.dijkstra strong")).not.toHaveText(
    "…",
  );
  await simulate(page);
  await page
    .getByRole("button", { name: "Comparación visual", exact: true })
    .click();
  const view = page.getByRole("region", { name: "Comparación visual" });
  const a = view.locator(".compare-side.side-A");
  const b = view.locator(".compare-side.side-B");
  await expect(a).toContainText("0 tramos cerrados");
  await expect(b).toContainText("1 tramo cerrado");
  const rows = view.locator(".compare-table tbody tr");
  await expect(rows).toHaveCount(6);
  await expect(rows.last()).toContainText("Viaje medio de las llegadas");
  await expect(rows.first().locator("td").nth(2)).not.toHaveText("—");
  const mobile = info.project.name === "mobile";
  if (mobile) {
    await expect(view.getByRole("tab", { name: "B · Actual" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await view.getByRole("tab", { name: "A · Referencia" }).click();
    await expect(a).toBeVisible();
    await expect(b).toBeHidden();
  } else {
    await expect(a).toBeVisible();
    await expect(b).toBeVisible();
    // Zoom en B con sincronía: A sigue. Sin sincronía: A no cambia.
    const zoomA = () => a.locator(".city-map-shell").getAttribute("data-zoom");
    const zoomB = () => b.locator(".city-map-shell").getAttribute("data-zoom");
    await expect.poll(zoomA).not.toBeNull();
    const before = await zoomA();
    await b.locator(".leaflet-control-zoom-in").click();
    await expect.poll(zoomA).toBe(String(Number(before) + 1));
    await view.getByLabel("Sincronizar zoom y desplazamiento").uncheck();
    await b.locator(".leaflet-control-zoom-in").click();
    await expect.poll(zoomB).toBe(String(Number(before) + 2));
    expect(await zoomA()).toBe(String(Number(before) + 1));
    await view.getByLabel("Sincronizar zoom y desplazamiento").check();
    await expect
      .poll(async () => (await zoomA()) === (await zoomB()))
      .toBe(true);
  }
  await view.getByRole("button", { name: "Reproducir ambos mapas" }).click();
  await page.waitForTimeout(1200);
  await view.getByRole("button", { name: "Pausar ambos mapas" }).click();
  await expect(view.locator(".compare-playback .clock")).not.toContainText(
    "Tick 0 ",
  );
  await shot(page, "compare", info.project.name);
  await view.getByRole("button", { name: "Volver al mapa principal" }).click();
  await expect(page.locator(".live-status")).toContainText("1 tramo cerrado");
  expect(errors).toEqual([]);
});

test("C · los grupos y colas del mapa coinciden con los snapshots", async ({
  page,
}) => {
  const errors = await open(page);
  await simulate(page);
  await page.getByRole("button", { name: "Pausar movimiento" }).click();
  const shell = page.locator(".map-viewport .city-map-shell");
  const counter = (name: string) =>
    page
      .locator(".city-counters div", { hasText: name })
      .locator("strong")
      .innerText();
  for (let i = 0; i < 4; i++) {
    await page.getByRole("button", { name: "Avanzar un tick" }).click();
    await expect
      .poll(async () => shell.getAttribute("data-transit-units"))
      .toBe(await counter("En movimiento"));
    expect(await shell.getAttribute("data-queued-units")).toBe(
      await counter("En espera"),
    );
    const dots = await page.locator(".map-viewport .flow-dot").allInnerTexts();
    expect(dots.reduce((n, t) => n + Number(t), 0)).toBe(
      Number(await counter("En movimiento")),
    );
  }
  await expect(
    page.locator(".map-viewport .queue-badge").first(),
  ).toBeAttached();
  expect(errors).toEqual([]);
});

test("D · el modo exposición conserva el estado al salir con Escape", async ({
  page,
}, info) => {
  const errors = await open(page);
  await simulate(page);
  await page.getByRole("button", { name: "Pausar movimiento" }).click();
  await page.getByRole("button", { name: "Avanzar un tick" }).click();
  const clock = await page.getByLabel("Reloj del mapa").inputValue();
  await page.getByRole("button", { name: "Modo exposición" }).click();
  const hud = page.getByRole("region", { name: "Modo exposición" });
  await expect(hud).toBeVisible();
  await expect(page.locator(".experiment-panel")).toBeHidden();
  await expect(page.locator(".urban-warning")).toBeVisible();
  await expect(hud.getByText("Costo de ruta")).toBeVisible();
  await shot(page, "presentation", info.project.name);
  await hud.getByRole("button", { name: "Avanzar un tick" }).click();
  await hud.getByRole("button", { name: "Reproducir movimiento" }).click();
  await hud.getByRole("button", { name: "Pausar movimiento" }).click();
  const during = await page.getByLabel("Reloj del mapa").inputValue();
  expect(Number(during)).toBeGreaterThan(Number(clock));
  await page.keyboard.press("Escape");
  if (await hud.isVisible()) await page.keyboard.press("Escape");
  await expect(hud).toBeHidden();
  await expect(page.locator(".experiment-panel")).toBeVisible();
  await expect(page.getByLabel("Reloj del mapa")).toHaveValue(during);
  expect(errors).toEqual([]);
});

test("E · regresión: cierres de cruce, capas y exportación siguen funcionando", async ({
  page,
}) => {
  const errors = await open(page);
  const map = page.getByRole("region", {
    name: "Mapa interactivo de calles de Puno",
  });
  const z = await map.evaluate((root) => {
    const q = (s: string) =>
      Number(getComputedStyle(root.querySelector(s)!).zIndex);
    return {
      context: q(".leaflet-localContext-pane"),
      tiles: q(".leaflet-tile-pane"),
      streets: q(".leaflet-overlay-pane"),
      routes: q(".leaflet-routes-pane"),
      explore: q(".leaflet-explore-pane"),
    };
  });
  expect(z.context).toBeLessThan(z.tiles);
  expect(z.tiles).toBeLessThan(z.streets);
  expect(z.streets).toBeLessThan(z.routes);
  expect(z.routes).toBeLessThan(z.explore);
  await page.getByRole("button", { name: "Cerrar cruce" }).click();
  const node = page.locator("[data-node-id]").nth(60);
  await node.click({ force: true });
  await expect(page.locator(".live-status")).toContainText("1 cruce bloqueado");
  await expect(page.locator('[data-closed="true"]')).toHaveCount(1);
  await page.getByRole("button", { name: "Deshacer último cambio" }).click();
  await expect(page.locator('[data-closed="true"]')).toHaveCount(0);
  await simulate(page);
  await page.getByRole("tab", { name: "Comparar" }).click();
  const download = page.waitForEvent("download");
  await page
    .getByRole("button", { name: /Descargar experimento JSON/ })
    .click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("puno-experimento.json");
  expect(errors).toEqual([]);
});

test("F · mapa de calor de ocupación simulada en mapa, comparación y exposición", async ({
  page,
}) => {
  const errors = await open(page);
  const main = page.locator(".map-viewport");
  await main.getByRole("checkbox", { name: "Mapa de calor" }).check();
  await expect(
    main.getByRole("group", { name: /Leyenda del mapa de calor/ }),
  ).toBeVisible();
  await page.getByLabel("Unidades iniciales").fill("120");
  await simulate(page);
  await page.getByRole("button", { name: "Pausar movimiento" }).click();
  for (let i = 0; i < 5; i++)
    await page.getByRole("button", { name: "Avanzar un tick" }).click();
  // Hay tramos ocupados en la corrida y se pintan con un escalón 1–5.
  await expect
    .poll(() => main.locator("[data-heat-level]").count())
    .toBeGreaterThan(0);
  const levels = await main
    .locator("[data-heat-level]")
    .evaluateAll((els) =>
      els.map((e) => Number(e.getAttribute("data-heat-level"))),
    );
  expect(levels.every((l) => l >= 1 && l <= 5)).toBe(true);
  // Encuadra la zona cargada: zoom con la rueda sobre un tramo coloreado.
  const box = await main.locator("[data-heat-level]").last().boundingBox();
  if (box) {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, -400);
    await page.waitForTimeout(500);
    await page.mouse.wheel(0, -400);
    await page.waitForTimeout(600);
  }
  await shot(page, "heat", test.info().project.name);
  // Un tramo cerrado conserva el rojo discontinuo, sin escalón de calor.
  await page
    .getByRole("button", { name: "Cerrar un tramo de mi ruta" })
    .click();
  const closed = main.locator('[data-edge-id][stroke-dasharray="7 5"]');
  await expect(closed.first()).toBeAttached();
  expect(await closed.first().getAttribute("data-heat-level")).toBeNull();
  await main.getByRole("checkbox", { name: "Mapa de calor" }).uncheck();
  await expect(main.locator("[data-heat-level]")).toHaveCount(0);
  await page.getByRole("button", { name: "Modo exposición" }).click();
  const hud = page.getByRole("region", { name: "Modo exposición" });
  await hud.getByRole("button", { name: "Mapa de calor" }).click();
  await expect(
    page.getByRole("group", { name: /Leyenda del mapa de calor/ }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  if (await hud.isVisible()) await page.keyboard.press("Escape");
  await expect(
    main.getByRole("checkbox", { name: "Mapa de calor" }),
  ).toBeChecked();
  expect(errors).toEqual([]);
});

test("G · en exposición se cierran y reabren calles y la ruta se recalcula", async ({
  page,
}) => {
  const errors = await open(page);
  await page.getByRole("button", { name: "Modo exposición" }).click();
  const hud = page.getByRole("region", { name: "Modo exposición" });
  const group = hud.getByRole("group", { name: "Calles cerradas" });
  await expect(group).toContainText("0 calles cerradas");
  const cost = hud.locator(".hud-metrics div", { hasText: "Costo de ruta" });
  await expect(cost).not.toContainText("—");
  const before = await cost.locator("dd").innerText();
  await group.getByRole("button", { name: "Cerrar o abrir calles" }).click();
  // Cierra un tramo que usa la ruta actual (el del centro de la ruta Dijkstra).
  const routeEdge = await page.evaluate(async () => {
    const r = await fetch("/api/scenarios/puno_centro").then((x) => x.json());
    const c = await fetch("/api/routes/compare", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        scenario_id: "puno_centro",
        start_node_id: r.default_origin,
        end_node_id: r.default_destination,
      }),
    }).then((x) => x.json());
    const ids = c.results.dijkstra.edge_ids as string[];
    return ids[Math.floor(ids.length / 2)];
  });
  await page
    .locator(`.map-viewport [data-edge-id="${routeEdge}"]`)
    .dispatchEvent("click");
  await expect(group).toContainText("1 calle cerrada");
  await expect(group).toContainText("cruces bloqueados");
  // Espera el recálculo real (no el «—» transitorio) y exige otro costo.
  await expect(cost.locator("dd")).toHaveText(/\d s$|Sin camino/);
  await expect(cost.locator("dd")).not.toHaveText(before);
  await shot(page, "presentation-closures", test.info().project.name);
  await expect(
    page.locator(".map-viewport [stroke-dasharray='7 5']"),
  ).not.toHaveCount(0);
  // Pulsar de nuevo la calle roja la reabre.
  await page
    .locator(`.map-viewport [data-edge-id="${routeEdge}"]`)
    .dispatchEvent("click");
  await expect(group).toContainText("0 calles cerradas");
  await expect(cost.locator("dd")).toHaveText(before);
  await group
    .getByRole("button", { name: /Deshacer último cambio de cierres/ })
    .click();
  await expect(group).toContainText("1 calle cerrada");
  await group.getByRole("button", { name: "Reabrir todas" }).click();
  await expect(group).toContainText("0 calles cerradas");
  await expect(hud).toBeVisible();
  expect(errors).toEqual([]);
});
