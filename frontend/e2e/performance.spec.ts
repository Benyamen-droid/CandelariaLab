import { test, expect, type Page } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

/* Mediciones reales en Chromium (Playwright). No son pruebas de rendimiento
 * certificadas: dependen del equipo. Se guardan como evidencia en
 * docs/evidence/v1.2/performance-<proyecto>.json. Los umbrales son amplios y
 * solo detectan degradaciones graves. */

async function fps(page: Page, ms: number) {
  return page.evaluate(
    (duration) =>
      new Promise<{ fps: number; worstFrameMs: number; frames: number }>(
        (resolve) => {
          const times: number[] = [];
          const start = performance.now();
          const tick = (now: number) => {
            times.push(now);
            if (now - start < duration) requestAnimationFrame(tick);
            else {
              const gaps = times.slice(1).map((t, i) => t - times[i]);
              resolve({
                frames: times.length,
                fps:
                  Math.round((times.length / (now - start)) * 1000 * 10) / 10,
                worstFrameMs: Math.round(Math.max(...gaps) * 10) / 10,
              });
            }
          };
          requestAnimationFrame(tick);
        },
      ),
    ms,
  );
}
const heap = (page: Page) =>
  page.evaluate(() => {
    const m = (
      performance as unknown as { memory?: { usedJSHeapSize: number } }
    ).memory;
    return m ? Math.round((m.usedJSHeapSize / 1048576) * 10) / 10 : null;
  });

test("rendimiento del escenario urbano (evidencia medida)", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop", "Medición solo en escritorio");
  test.setTimeout(120000);
  await page.route("https://tile.openstreetmap.org/**", (r) => r.abort());
  const t0 = Date.now();
  await page.goto("/");
  await expect(page.locator(".algorithm-card.dijkstra strong")).not.toHaveText(
    "…",
  );
  const readyMs = Date.now() - t0;
  const nav = await page.evaluate(() => {
    const n = performance.getEntriesByType(
      "navigation",
    )[0] as PerformanceNavigationTiming;
    return Math.round(n.domContentLoadedEventEnd);
  });
  const heapStart = await heap(page);
  const idle = await fps(page, 2000);
  // Simulación más larga para tener muchos grupos simultáneos.
  await page.getByRole("button", { name: /Ver grupos en movimiento/ }).click();
  await expect(
    page.getByRole("button", { name: "Pausar movimiento" }),
  ).toBeVisible();
  await page.getByLabel("Velocidad de reproducción").selectOption("4");
  const single = await fps(page, 5000);
  const maxGroups = await page
    .locator(".map-viewport .city-map-shell")
    .getAttribute("data-flow-groups");
  const markerNodes = await page.locator(".leaflet-marker-icon").count();
  // Explorador reproduciendo a velocidad rápida.
  await page.getByRole("button", { name: "Pausar movimiento" }).click();
  await page.getByRole("button", { name: "Explorar algoritmo" }).click();
  const explorer = page.getByRole("region", { name: "Explorar algoritmo" });
  await explorer.getByLabel("Velocidad de exploración").selectOption("2");
  await explorer
    .getByRole("button", { name: "Iniciar exploración", exact: true })
    .click();
  const exploring = await fps(page, 3000);
  await explorer.getByRole("button", { name: "Pausar exploración" }).click();
  // Doble mapa con reproducción común.
  await page
    .getByRole("button", { name: /Guardar corrida como referencia/ })
    .click();
  const t1 = Date.now();
  await page
    .getByRole("button", { name: "Comparación visual", exact: true })
    .click();
  await expect(
    page
      .getByRole("article", { name: "Escenario B, actual" })
      .locator("[data-edge-id]")
      .first(),
  ).toBeAttached();
  const compareOpenMs = Date.now() - t1;
  await page.getByRole("button", { name: "Reproducir ambos mapas" }).click();
  const dual = await fps(page, 5000);
  // Limpieza: abrir/cerrar la comparación y entrar/salir de exposición.
  for (let i = 0; i < 5; i++) {
    await page
      .getByRole("button", { name: "Volver al mapa principal" })
      .click();
    await page
      .getByRole("button", { name: "Comparación visual", exact: true })
      .click();
  }
  await page.getByRole("button", { name: "Volver al mapa principal" }).click();
  for (let i = 0; i < 3; i++) {
    await page.getByRole("button", { name: "Modo exposición" }).click();
    await page.keyboard.press("Escape");
    if (await page.locator(".presenting").count())
      await page.keyboard.press("Escape");
  }
  await page.evaluate(
    () => (window as unknown as { gc?: () => void }).gc?.() ?? undefined,
  );
  await page.waitForTimeout(500);
  const heapEnd = await heap(page);
  const leafletMaps = await page.locator(".leaflet-container").count();
  const result = {
    measured_at_utc: new Date().toISOString(),
    browser: "Chromium (Playwright, headless)",
    viewport: page.viewportSize(),
    page_ready_ms: readyMs,
    dom_content_loaded_ms: nav,
    idle: idle,
    playback_4x_single_map: single,
    visual_groups_last_tick: Number(maxGroups),
    marker_elements: markerNodes,
    explorer_fast_playback: exploring,
    compare_open_ms: compareOpenMs,
    playback_dual_map: dual,
    heap_mb_start: heapStart,
    heap_mb_after_cycles: heapEnd,
    leaflet_maps_after_cycles: leafletMaps,
  };
  mkdirSync("../docs/evidence/v1.2", { recursive: true });
  writeFileSync(
    `../docs/evidence/v1.2/performance-${info.project.name}.json`,
    JSON.stringify(result, null, 2),
  );
  console.log(JSON.stringify(result));
  expect(leafletMaps).toBe(1);
  expect(single.fps).toBeGreaterThan(15);
  expect(dual.fps).toBeGreaterThan(10);
});
