import { test, expect } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";
test("recorre escenarios, edita, compara, reproduce y exporta", async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("https://tile.openstreetmap.org/**", (route) =>
    route.abort(),
  );
  await page.goto("/");
  await page
    .getByRole("button", { name: "Grafos sintéticos", exact: true })
    .click();
  const compare = page.getByRole("button", { name: /Comparar los tres/ });
  await expect(compare).toBeEnabled();
  await expect(page.getByRole("note")).toContainText("datos ficticios");
  await compare.click();
  await expect(
    page.getByRole("cell", { name: "566.667", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("cell", { name: "400", exact: true }),
  ).toHaveCount(2);
  await page
    .getByRole("button", { name: "Paso de búsqueda", exact: true })
    .click();
  await expect(page.getByLabel("Paso de exploración")).toHaveValue("1");
  mkdirSync("../docs/evidence/screenshots", { recursive: true });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: `../docs/evidence/screenshots/congestion-${info.project.name}.png`,
    fullPage: true,
  });
  await page.getByText("Editar 34 aristas dirigidas").click();
  await page
    .getByRole("button", { name: "Cambiar cierre E02", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Cambiar cierre E02", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await compare.click();
  await page
    .getByRole("button", { name: "↓ JSON" })
    .waitFor({ state: "visible" });
  const jsonPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "↓ JSON" }).click();
  const json = await jsonPromise;
  const data = JSON.parse(readFileSync((await json.path())!, "utf-8"));
  expect(data.warning).toContain("ficticios");
  expect(data.seed).toBe(42);
  expect(data.modified_edges.enabled_overrides.E02).toBe(false);
  await page
    .getByRole("combobox", { name: "Escenario", exact: true })
    .selectOption("cierre_critico");
  await expect(compare).toBeEnabled();
  await compare.click();
  await expect(
    page.getByText("Sin camino disponible", { exact: true }),
  ).toHaveCount(3);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: `../docs/evidence/screenshots/bloqueo-${info.project.name}.png`,
    fullPage: true,
  });
  await page
    .getByRole("combobox", { name: "Escenario", exact: true })
    .selectOption("demanda_intensa");
  await expect(compare).toBeEnabled();
  await page.getByLabel("Duración (ticks)").fill("120");
  await page.getByRole("button", { name: /Ejecutar simulación/ }).click();
  await expect(
    page.getByRole("button", { name: "Avanzar 1 tick", exact: true }),
  ).toBeEnabled();
  await page
    .getByRole("button", { name: "Avanzar 1 tick", exact: true })
    .click();
  await expect(page.getByLabel("Tick de simulación")).toHaveValue("1");
  await page
    .getByRole("button", { name: "Reproducir simulación", exact: true })
    .click();
  await expect(page.getByLabel("Tick de simulación")).not.toHaveValue("1");
  await page
    .getByRole("button", { name: "Pausar simulación", exact: true })
    .click();
  await page.getByLabel("Tick de simulación").fill("60");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: `../docs/evidence/screenshots/demanda-${info.project.name}.png`,
    fullPage: true,
  });
  const csvPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "↓ CSV" }).click();
  const csv = await csvPromise;
  expect(readFileSync((await csv.path())!, "utf-8")).toContain('"seed","42"');
  await page
    .getByRole("button", { name: "Reiniciar reloj", exact: true })
    .click();
  await expect(page.getByLabel("Tick de simulación")).toHaveValue("0");
  await page
    .getByRole("button", { name: /Restaurar escenario original/ })
    .click();
  await expect(
    page.getByRole("button", { name: /Ejecutar simulación/ }),
  ).toBeEnabled();
  await expect(page.getByLabel("Duración (ticks)")).toHaveValue("180");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  expect(errors).toEqual([]);
});
