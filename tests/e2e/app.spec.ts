import { expect, test } from "@playwright/test";

test.describe("PixelPilot AI E2E", () => {
  test("health endpoint reports ok", async ({ request }) => {
    const res = await request.get("/api/health");
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.status).toBe("ok");
    expect(body.ai.configured).toBe(true);
    expect(body.supabase.configured).toBe(true);
  });

  test("landing page renders proposition, prompt launcher, and interactive demo", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(/PixelPilot/i);
    await expect(page.getByRole("button", { name: /Generate design/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /Food delivery app/i })).toBeVisible();

    // Clicking a suggestion fills the prompt textarea
    await page.getByRole("button", { name: /Food delivery app/i }).click();
    const textarea = page.locator("textarea").first();
    await expect(textarea).toHaveValue(/food delivery/i);

    // Submitting a short/invalid prompt shows validation feedback
    await textarea.fill("hi");
    await page.getByRole("button", { name: /Generate design/i }).click();
    await expect(page.getByText(/at least/i)).toBeVisible();
  });

  test("unauthenticated access to /projects redirects to /login", async ({ page }) => {
    await page.goto("/projects");
    await page.waitForURL(/\/login/);
    await expect(page.getByRole("heading", { name: /Sign in to the studio/i })).toBeVisible();
  });

  test("login form validates credentials client-side", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill("not-an-email");
    await page.getByLabel("Password").fill("123");
    await page.getByRole("button", { name: /Sign in/i }).click();
    await expect(page.getByText(/valid email/i)).toBeVisible();
  });
});
