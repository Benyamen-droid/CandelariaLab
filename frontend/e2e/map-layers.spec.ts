import { test, expect } from "@playwright/test";
import { mkdirSync } from "node:fs";

test("la cartografía etiquetada queda sobre edificios locales y el modo offline conserva la geometría", async ({
  page,
}, info) => {
  // Deterministic labelled tiles, not fictional business data shipped in the app.
  const tile =
    '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#f4f1e9"/><path d="M0 128H256M128 0V256" stroke="#ddd3bd" stroke-width="18"/><text x="20" y="85" font-size="14" fill="#292d39">ETIQUETA DE PRUEBA</text></svg>';
  await page.route("https://tile.openstreetmap.org/**", (route) =>
    route.fulfill({ status: 200, contentType: "image/svg+xml", body: tile }),
  );
  await page.goto("/");
  const map = page.getByRole("region", {
    name: "Mapa interactivo de calles de Puno",
  });
  await expect(map.locator(".local-context-feature").first()).toBeAttached();
  await expect(map.locator(".leaflet-tile-loaded").first()).toBeVisible();
  const order = await map.evaluate((root) => {
    const z = (selector: string) =>
      Number(getComputedStyle(root.querySelector(selector)!).zIndex);
    return {
      context: z(".leaflet-localContext-pane"),
      tiles: z(".leaflet-tile-pane"),
      routes: z(".leaflet-overlay-pane"),
      nonInteractive: getComputedStyle(
        root.querySelector(".leaflet-localContext-pane")!,
      ).pointerEvents,
    };
  });
  expect(order.context).toBeLessThan(order.tiles);
  expect(order.tiles).toBeLessThan(order.routes);
  expect(order.nonInteractive).toBe("none");
  const count = await map.locator(".local-context-feature").count();
  expect(count).toBeGreaterThan(0);
  await expect(
    map.locator(".leaflet-localContext-pane .local-context-feature"),
  ).toHaveCount(count);
  await expect(
    map.locator(".leaflet-overlay-pane .local-context-feature"),
  ).toHaveCount(0);
  mkdirSync("../docs/evidence/map-layers", { recursive: true });
  await page.locator(".city-map-shell").screenshot({
    path: `../docs/evidence/map-layers/labelled-fixture-${info.project.name}.png`,
  });
  await page.getByRole("checkbox", { name: "Fondo OSM en línea" }).uncheck();
  await expect(map.locator(".leaflet-tile-pane img")).toHaveCount(0);
  await expect(map.locator(".local-context-feature")).toHaveCount(count);
  await expect(map.locator("[data-edge-id]").first()).toBeAttached();
  await page.getByRole("checkbox", { name: "Fondo OSM en línea" }).check();
  await expect(map.locator(".leaflet-tile-loaded").first()).toBeVisible();
  await expect(map.locator(".local-context-feature")).toHaveCount(count);
  await expect(
    page.getByRole("button", {
      name: "Cerrar un tramo de mi ruta",
      exact: true,
    }),
  ).toBeEnabled();
  await page
    .getByRole("button", { name: "Cerrar un tramo de mi ruta", exact: true })
    .click();
  await expect(
    page
      .getByRole("region", { name: "Tramos cerrados" })
      .locator(".closure-list li"),
  ).toHaveCount(1);
});
