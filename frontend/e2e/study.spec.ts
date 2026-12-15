import { test, expect } from "@playwright/test";
test("El ensayo guiado coincide con la evaluación del jirón Puno", async ({
  page,
}) => {
  await page.route("https://tile.openstreetmap.org/**", (r) => r.abort());
  await page.goto("/");
  const decision = page.getByRole("button", {
    name: "Comparar antes y después",
  });
  await expect(decision).toBeEnabled();
  await page
    .getByRole("button", { name: "Costo inicial", exact: true })
    .click();
  await expect(page.locator(".reading-bar.dijkstra")).toContainText("1,070.4");
  await decision.click();
  const table = page.locator(".compare-table");
  await expect(table).toContainText("1,075.1");
  await expect(table).toContainText("+4.7");
  await expect(table).toContainText("+8.7");
  await expect(page.locator(".comparison-takeaway")).toContainText("30 de 30");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
});
