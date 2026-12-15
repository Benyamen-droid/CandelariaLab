import { test, expect } from "@playwright/test";
import { mkdirSync } from "node:fs";
test("cierra, reabre y deshace desde controles visibles", async ({
  page,
}, info) => {
  if (info.project.name === "desktop")
    await page.setViewportSize({ width: 1600, height: 1000 });
  await page.route("https://tile.openstreetmap.org/**", (route) =>
    route.abort(),
  );
  await page.goto("/");
  const tiles = page.getByRole("checkbox", { name: "Fondo OSM en línea" });
  await tiles.uncheck();
  const close = page.getByRole("button", {
    name: "Cerrar un tramo de mi ruta",
    exact: true,
  });
  await expect(close).toBeEnabled();
  await close.click();
  const panel = page.getByRole("region", { name: "Tramos cerrados" });
  await expect(panel.locator(".closure-list li")).toHaveCount(1);
  await expect(page.locator(".algorithm-card.dijkstra strong")).not.toHaveText(
    "…",
  );
  await expect(
    panel.getByRole("button", { name: /^Reabrir .* W/ }),
  ).toBeVisible();
  mkdirSync("../docs/evidence/redesign", { recursive: true });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: `../docs/evidence/redesign/closed-${info.project.name}.png`,
    fullPage: true,
  });
  await panel.getByRole("button", { name: /^Reabrir .* W/ }).click();
  await expect(panel.getByText("No hay tramos cerrados")).toBeVisible();
  await page.getByRole("button", { name: "Deshacer último cambio" }).click();
  await expect(panel.locator(".closure-list li")).toHaveCount(1);
  await panel.getByRole("button", { name: "Deshacer", exact: true }).click();
  await expect(panel.getByText("No hay tramos cerrados")).toBeVisible();
  await page
    .getByRole("button", { name: "Aislar el destino", exact: true })
    .click();
  await expect(
    page.locator(".algorithm-card strong").filter({ hasText: "Sin camino" }),
  ).toHaveCount(3);
  await panel
    .getByRole("button", { name: "Reabrir todos", exact: true })
    .click();
  await expect(panel.getByText("No hay tramos cerrados")).toBeVisible();
  await expect(page.locator(".algorithm-card.dijkstra strong")).not.toHaveText(
    "Sin camino",
  );
  await page.getByLabel("Buscar calle").fill("Lambayeque");
  await page.locator(".street-search-results button").first().click();
  await expect(
    page.getByRole("button", { name: "Cerrar este tramo", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Cerrar este tramo", exact: true })
    .click();
  await expect(
    panel.getByRole("button", { name: /^Reabrir Jirón Lambayeque/ }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});
