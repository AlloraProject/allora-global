import { expect, test } from "./fixtures";

test.describe("public pages", () => {
  test("the landing page states the execution mode and that this is an Allora Labs product", async ({ page }) => {
    const response = await page.goto("/");
    expect(response?.headers()["content-security-policy"]).toContain("connect-src 'self' https://*.allora.network");
    await expect(page.getByText("Sandbox", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("a product of Allora Labs", { exact: false }).first()).toBeVisible();
  });

  test("the evidence page shows the benchmark with every artifact hash verified", async ({ page }) => {
    await page.goto("/research");
    await expect(page.getByRole("heading", { name: "Does context-aware weighting predict turnout better?" })).toBeVisible();
    await expect(page.getByText("n = 360 evaluation events", { exact: false })).toBeVisible();
    await expect(page.getByRole("img", { name: "Hash verified" })).toHaveCount(3);
    await expect(page.getByRole("img", { name: "Hash mismatch" })).toHaveCount(0);
  });

  test("the network page shows chain data only when the chain answers", async ({ page }) => {
    await page.goto("/network");
    await expect(page.getByRole("heading", { name: "Chain status" })).toBeVisible();
    // Either live values with their source, or an explicit unreachable notice; never stand-in numbers.
    const live = page.getByText("Latest block", { exact: true });
    const unreachable = page.getByText("Unreachable", { exact: true });
    await expect(live.or(unreachable)).toBeVisible({ timeout: 30_000 });
    const reachable = await live.isVisible();
    test.info().annotations.push({ type: "chain", description: reachable ? "live data shown" : "unreachable notice shown" });
    if (reachable) await expect(page.getByText("REST endpoint", { exact: true })).toBeVisible();
  });

  test("signed-out visitors are sent to sign in and keep their destination", async ({ page }) => {
    await page.goto("/app/wallet");
    await expect(page).toHaveURL(/\/login\?next=%2Fapp%2Fwallet$/);
    await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  });
});
