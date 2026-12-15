import { test, expect } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";
test("experimenta sobre las calles OSM de Puno sin teselas externas", async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("https://tile.openstreetmap.org/**", (route) =>
    route.abort(),
  );
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: /Puno, en movimiento/ }),
  ).toBeVisible();
  await expect(page.locator(".algorithm-card.dijkstra strong")).not.toHaveText(
    "…",
  );
  await expect(page.locator("[data-node-id]")).toHaveCount(198);
  await expect(
    page.getByRole("checkbox", { name: "Fondo OSM en línea" }),
  ).toBeChecked();
  const capture = async (name: string) => {
    mkdirSync("../docs/evidence/puno", { recursive: true });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      path: `../docs/evidence/puno/${name}-${info.project.name}.png`,
      fullPage: true,
    });
  };
  await expect(
    page.getByText(
      "El fondo en línea no respondió. La red local sigue disponible.",
    ),
  ).toBeVisible();
  await page.getByRole("checkbox", { name: "Fondo OSM en línea" }).uncheck();
  await expect(
    page.getByText(
      "El fondo en línea no respondió. La red local sigue disponible.",
    ),
  ).not.toBeVisible();
  await capture("mapa");
  await page.getByRole("button", { name: "Cerrar tramo", exact: true }).click();
  const edge = page.locator("[data-edge-id]").nth(25);
  await edge.scrollIntoViewIfNeeded();
  const point = await edge.evaluate((el) => {
    const path = el as SVGPathElement;
    const local = path.getPointAtLength(path.getTotalLength() / 2);
    const screen = new DOMPoint(local.x, local.y).matrixTransform(
      path.getScreenCTM()!,
    );
    return { x: screen.x, y: screen.y };
  });
  if (info.project.name === "mobile")
    await page.touchscreen.tap(point.x, point.y);
  else await page.mouse.click(point.x, point.y);
  await expect(page.getByRole("status")).toContainText("tramo cerrado");
  await page
    .getByRole("button", { name: "Añadir grupos", exact: true })
    .click();
  const source = await page.request.get("/api/scenarios/puno_centro");
  const sourceData = await source.json();
  const origin = page.locator(`[data-node-id="${sourceData.default_origin}"]`);
  if (info.project.name === "mobile") await origin.tap();
  else await origin.click();
  await expect(page.getByRole("status")).toContainText("Añadidas");
  await page.getByText("Ajustes y oleadas", { exact: true }).click();
  await page.getByLabel("Duración de experimento").fill("120");
  await page.getByRole("button", { name: /Ver grupos en movimiento/ }).click();
  await expect(
    page.getByRole("button", { name: "Pausar movimiento" }),
  ).toBeEnabled({ timeout: 20000 });
  await page.getByRole("button", { name: "Pausar movimiento" }).click();
  await page.getByLabel("Reloj del mapa").fill("60");
  await capture("movimiento");
  await page
    .getByRole("button", { name: "Guardar corrida como referencia" })
    .click();
  await expect(page.getByText(/Referencia: Dijkstra/)).toBeVisible();
  const download = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "↓ Descargar experimento JSON" })
    .click();
  const file = await download;
  const data = JSON.parse(readFileSync((await file.path())!, "utf-8"));
  expect(data.source_type).toBe("osm");
  expect(data.provenance.license).toBe("ODbL-1.0");
  expect(data.scenario.demand_waves.length).toBe(2);
  expect(data.baseline.simulation.final_metrics.scheduled).toBe(60);
  expect(data.warning).toContain("ficticios");
  await page.getByRole("button", { name: "Aislar el destino" }).click();
  await expect(
    page.locator(".algorithm-card strong").filter({ hasText: "Sin camino" }),
  ).toHaveCount(3);
  await capture("sin-camino");
  await page.getByRole("button", { name: "↺ Reiniciar", exact: true }).click();
  await expect(page.locator(".algorithm-card.dijkstra strong")).not.toHaveText(
    "Sin camino",
  );
  await expect(page.getByRole("note")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  expect(errors).toEqual([]);
});
