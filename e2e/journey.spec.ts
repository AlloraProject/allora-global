import { expect, test, uniqueEmail } from "./fixtures";

test("a participant registers, onboards, posts an intent, reviews a candidate and uses wallet-gated operations", async ({ page }) => {
  const email = uniqueEmail("e2e-player");
  const password = "e2e-Passw0rd-2026";

  await test.step("register an account", async () => {
    await page.goto("/register");
    await page.getByLabel("Name").fill("E2E Player");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page).toHaveURL(/\/app\/onboarding$/);
  });

  await test.step("set boundaries and roles", async () => {
    await expect(page.getByRole("heading", { name: "Set your boundaries and roles" })).toBeVisible();
    await page.getByLabel("Home zone").selectOption({ label: "Library Quarter (LQ)" });
    await page.getByLabel("I confirm I am 18 or older.").check();
    await page.getByRole("button", { name: "Player", exact: true }).click();
    await page.getByRole("button", { name: "Host", exact: true }).click();
    await page.getByRole("button", { name: "Save and continue" }).click();
    await expect(page).toHaveURL(/\/app\/intents\?new=1$/);
  });

  await test.step("post an intent and see candidates evaluated before anyone is invited", async () => {
    await page.getByRole("button", { name: "Player", exact: true }).click();
    await page.getByRole("button", { name: "Post intent and find guilds" }).click();
    await expect(page.getByText("The formation engine considered", { exact: false })).toBeVisible();
    const candidates = page.locator('main a[href^="/app/guilds/"]');
    await expect(candidates.first()).toBeVisible();
    await candidates.first().click();
    await expect(page).toHaveURL(/\/app\/guilds\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { name: "Formation prediction" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Roles and commitments" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Timeline" })).toBeVisible();
    // The formation topic runs on the local simulated runtime, and the UI must say so.
    await expect(page.getByText("Simulated topic runtime", { exact: true })).toBeVisible();
  });

  await test.step("link a wallet by signing a single-use challenge", async () => {
    await page.getByRole("link", { name: "Connect wallet" }).click();
    await expect(page.getByRole("heading", { name: "Wallet and ALLO operations" })).toBeVisible();
    await page.getByRole("group", { name: "Development wallet" }).getByRole("button", { name: "Connect and verify" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Wallet verified" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Unlink wallet" })).toBeVisible();
  });

  await test.step("pay a simulated inference fee after explicit confirmation", async () => {
    await page.getByRole("button", { name: "Simulation faucet" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Simulated funds credited" })).toBeVisible();

    await page.getByRole("button", { name: "Pay inference fee" }).click();
    const dialog = page.getByRole("dialog", { name: "Pay an inference fee" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText("Simulation mode: no transaction will be created.")).toBeVisible();
    await dialog.getByRole("button", { name: "Record simulated fee" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Simulated inference fee recorded" })).toBeVisible();

    const row = page.getByRole("row").filter({ hasText: "Inference fee (FundTopic)" });
    await expect(row).toHaveCount(1);
    await expect(row.getByText("none (simulated)")).toBeVisible();
  });

  await test.step("see the audit trail", async () => {
    await page.getByRole("link", { name: "Activity" }).first().click();
    await expect(page.getByText("Wallet verified").first()).toBeVisible();
    await expect(page.getByText("Intent posted").first()).toBeVisible();
  });

  await test.step("sign out, then sign back in", async () => {
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/$/);
    await page.goto("/app/guilds");
    await expect(page).toHaveURL(/\/login\?next=%2Fapp%2Fguilds$/);
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/app\/guilds$/);
  });
});
