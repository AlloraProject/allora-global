import { expect, test, uniqueEmail } from "./fixtures";

test("a member registers, builds a profile, calls a plan, asks for a match and uses wallet-gated operations", async ({ page }) => {
  const email = uniqueEmail("e2e-player");
  const password = "e2e-Passw0rd-2026";

  await test.step("register an account", async () => {
    await page.goto("/register");
    await page.getByLabel("Name").fill("E2E Player");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByLabel("Confirm password").fill(password);
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page).toHaveURL(/\/app\/onboarding$/);
  });

  await test.step("onboard with a profile, interests and a real location", async () => {
    await expect(page.getByRole("heading", { name: "Welcome. Who are you?" })).toBeVisible();
    await page.getByLabel("One-line intro").fill("Doubles on Saturdays");
    await page.getByLabel("I'm 18 or older.").check();
    await page.getByRole("button", { name: "Continue" }).click();
    for (const name of ["Board games", "Chess", "Hiking"]) await page.getByRole("button", { name, exact: true }).click();
    await page.getByRole("button", { name: "Save and continue" }).click();
    await expect(page.getByRole("heading", { name: "Where are you?" })).toBeVisible();

    // Type a few letters, then pick from the list: first the state, then a city in it.
    await page.getByRole("combobox", { name: "State" }).fill("tex");
    await page.getByRole("option", { name: /Texas/ }).click();
    await page.getByRole("combobox", { name: "City" }).fill("aus");
    await page.getByRole("option", { name: /^Austin/ }).click();
    await expect(page.getByRole("combobox", { name: "City" })).toHaveValue("Austin");
    await page.getByRole("button", { name: "Save location" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Location saved" })).toBeVisible();

    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("button", { name: "Go to my home" }).click();
    await expect(page).toHaveURL(/\/app$/);
  });

  await test.step("call whether a plan will happen", async () => {
    await page.goto("/app/predict");
    await page.locator('main a[href^="/app/meetups/"]').first().click();
    await expect(page.getByRole("heading", { name: "Will it happen?" })).toBeVisible();
    await page.getByRole("button", { name: "Lock in my call" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Call locked in" })).toBeVisible();
  });

  await test.step("set up AI matching", async () => {
    await page.goto("/app/settings?tab=matching");
    await expect(page.getByText("Austin, Texas", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Player", exact: true }).click();
    await page.getByRole("button", { name: "Host", exact: true }).click();
    await page.getByRole("button", { name: "Save matching preferences" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Matching preferences saved" })).toBeVisible();
  });

  await test.step("ask for a match and see groups forecast before anyone is invited", async () => {
    await page.goto("/app/intents?new=1");
    // The ask starts at the member's saved location.
    await expect(page.getByRole("combobox", { name: "State" })).toHaveValue("Texas");
    await expect(page.getByRole("combobox", { name: "City" })).toHaveValue("Austin");
    await page.getByRole("button", { name: "Player", exact: true }).click();
    await page.getByRole("button", { name: "Post my ask and find matches" }).click();
    await expect(page.getByText("mixes of time, place and people", { exact: false })).toBeVisible();
    const candidates = page.locator('main a[href^="/app/guilds/"]');
    await expect(candidates.first()).toBeVisible();
    await expect(candidates.first()).toContainText("in Austin");
    await candidates.first().click();
    await expect(page).toHaveURL(/\/app\/guilds\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { name: "Will it come together?" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Who's in" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Timeline" })).toBeVisible();
    // The matching topic runs on the local simulated runtime, and the UI must say so.
    await expect(page.getByText("Simulated forecasts", { exact: true })).toBeVisible();
  });

  await test.step("link a wallet by signing a single-use challenge", async () => {
    await page.getByRole("button", { name: "Your account" }).click();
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

  await test.step("see the activity trail", async () => {
    await page.goto("/app/activity");
    await expect(page.getByText("You linked your Allora wallet").first()).toBeVisible();
    await expect(page.getByText("You asked for a match").first()).toBeVisible();
    await expect(page.getByText("You made a call").first()).toBeVisible();
  });

  await test.step("sign out, then sign back in", async () => {
    await page.getByRole("button", { name: "Your account" }).click();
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
