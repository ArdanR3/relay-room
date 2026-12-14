import { expect, test } from "@playwright/test";

test.describe("RelayRoom 3D Backend Simulator E2E", () => {
  test.beforeEach(async ({ request }) => {
    const res = await request.post("/api/simulation/reset");
    expect(res.ok()).toBe(true);
  });

  test("renders 3D studio without console/page errors, switches Light/Obsidian themes, and toggles Explode Layers", async ({
    page,
    request,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    const healthRes = await request.get("/api/health");
    expect(healthRes.status()).toBe(200);
    const healthJson = await healthRes.json();
    expect(healthJson.status).toBe("ok");
    expect(typeof healthJson.dbLatencyMs).toBe("number");

    await page.goto("/", { waitUntil: "networkidle" });

    // Confirm 3D canvas container mounts (WebGL canvas or graceful fallback without errors)
    const canvasOrFallback = page.locator(
      '[data-testid="relay-3d-canvas-wrap"] canvas, [data-testid="scene-fallback-schematic"]'
    );
    await expect(canvasOrFallback.first()).toBeVisible({ timeout: 15_000 });

    // Confirm all 4 floating 3D module tags render visibly on desktop
    for (const modId of ["gateway", "limiter", "outbox", "worker"]) {
      await expect(page.getByTestId(`module-tag-${modId}`)).toBeVisible({ timeout: 10_000 });
    }

    // Toggle Light Studio -> Obsidian Studio and verify persistence
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await page.getByTestId("btn-theme-toggle").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "obsidian");

    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator("html")).toHaveAttribute("data-theme", "obsidian");

    // Toggle back to Light Studio
    await page.getByTestId("btn-theme-toggle").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");

    // Toggle Explode Layers button & verify slider updates to 100% then back to 0%
    const explodeBtn = page.getByTestId("btn-explode-layers");
    await explodeBtn.click();
    await expect(explodeBtn).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("slider-explode-layers")).toHaveValue("100");

    await explodeBtn.click();
    await expect(explodeBtn).toHaveAttribute("aria-pressed", "false");
    await expect(page.getByTestId("slider-explode-layers")).toHaveValue("0");

    // Verify zero horizontal overflow on mobile 390x844
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(250);
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(hasOverflow).toBe(false);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("executes Idempotency Replay, 409 Conflict, and 20x Parallel Burst updating real backend metrics", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.goto("/", { waitUntil: "networkidle" });

    // 1. Test Idempotency Replay (5x parallel same key -> exactly 1 unique tx)
    await page.getByTestId("btn-idempotency-replay").click();
    await expect(page.getByTestId("sim-feedback-banner")).toContainText("Idempotency Verified");
    await expect(page.getByTestId("hud-transactions")).toContainText("1");
    await expect(page.getByTestId("hud-transactions")).toContainText("4 replays");

    // 2. Test 409 Payload Mismatch Conflict on same Idempotency-Key
    await page.getByTestId("btn-conflict-409").click();
    await expect(page.getByTestId("sim-feedback-banner")).toContainText("409 Conflict");
    await expect(page.getByTestId("hud-transactions")).toContainText("1");

    // 3. Reset & fire Burst 20x Parallel -> triggers real 429 rate limiting
    await page.getByTestId("btn-reset-sim").click();
    await expect(page.getByTestId("hud-transactions")).toContainText("0");

    await page.getByTestId("btn-burst-20x").click();
    await expect(page.getByTestId("sim-feedback-banner")).toContainText("Rate Limited (429)");
    await expect(page.getByTestId("hud-tokens")).toContainText("8x 429");
    await expect(page.getByTestId("hud-transactions")).toContainText("12");

    expect(pageErrors).toEqual([]);
  });

  test("runs full Chaos Mode -> Exponential Backoff -> Dead-Letter Queue -> Replay -> Delivered lifecycle", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.goto("/", { waitUntil: "networkidle" });

    // 1. Enable Chaos Mode (webhook sink returns 503)
    const chaosBtn = page.getByTestId("btn-chaos-toggle");
    await chaosBtn.click();
    await expect(chaosBtn).toHaveAttribute("aria-checked", "true");

    // 2. Send 1 transaction -> creates PENDING outbox event
    await page.getByTestId("btn-send-single").click();
    await expect(page.getByTestId("sim-feedback-banner")).toContainText("201 Committed");

    // 3. Drive worker ticks (forceDue) until max_attempts (3) is exhausted -> DEAD_LETTER
    for (let i = 0; i < 4; i += 1) {
      if (await page.getByTestId("btn-replay-dlq").isVisible()) break;
      await page.getByTestId("btn-worker-tick").click();
      await page.waitForTimeout(300);
    }

    await expect(page.getByTestId("hud-dlq")).toContainText("1", { timeout: 10_000 });
    await expect(page.getByTestId("btn-replay-dlq")).toBeVisible();

    // 4. Disable Chaos Mode, Replay DLQ item, and confirm delivery
    await chaosBtn.click();
    await expect(chaosBtn).toHaveAttribute("aria-checked", "false");

    await page.getByTestId("btn-replay-dlq").click();
    await expect(page.getByTestId("sim-feedback-banner")).toContainText("Requeued");

    await page.getByTestId("btn-worker-tick").click();
    await expect(page.getByTestId("hud-dlq")).toContainText("0", { timeout: 10_000 });
    await expect(page.getByTestId("hud-outbox")).toContainText("1 sent", { timeout: 10_000 });

    expect(pageErrors).toEqual([]);
  });
});
