import { expect, test } from "@playwright/test";

test.describe("Relay.Room 6-Act 3D Architectural Simulator E2E", () => {
  test.beforeEach(async ({ request }) => {
    const res = await request.post("/api/simulation/reset");
    expect(res.ok()).toBe(true);
  });

  test("renders full-bleed 3D studio, choreographs all 6 scroll acts, toggles theme/inspector/menu, and keeps mobile 390px overflow-free", async ({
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

    // Confirm fixed full-bleed 3D canvas mounts cleanly
    const canvasOrFallback = page.locator(
      '[data-testid="relay-3d-canvas-wrap"] canvas, [data-testid="scene-fallback-schematic"]'
    );
    await expect(canvasOrFallback.first()).toBeVisible({ timeout: 15_000 });

    // Anti-slop Hero check: zero permanent floating hover reticle when idle
    await expect(page.getByTestId("hero-hover-reticle")).toHaveCount(0);

    // Light <-> Obsidian theme persistence
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await page.getByTestId("btn-theme-toggle").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "obsidian");
    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator("html")).toHaveAttribute("data-theme", "obsidian");
    await page.getByTestId("btn-theme-toggle").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");

    // Menu overlay open + Escape close
    await page.getByTestId("btn-open-menu").click();
    await expect(page.getByTestId("navigation-overlay")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("navigation-overlay")).toHaveCount(0);

    // Scroll through Act 2 -> Act 3 -> Act 4 -> Act 5 -> Act 6
    await page.locator("#act-2").scrollIntoViewIfNeeded();
    await page.waitForTimeout(250);
    await expect(page.getByTestId("act-2-explosion")).toContainText("something reliable.");

    await page.locator("#act-3").scrollIntoViewIfNeeded();
    await page.waitForTimeout(250);
    await expect(page.getByTestId("act-3-approach")).toContainText("Into durability.");

    // Open Slide-Over Architecture Inspector from Act 3 CTA, inspect tabs, close via Escape
    await page.getByTestId("btn-inspect-architecture").click();
    const inspector = page.getByTestId("module-inspector");
    await expect(inspector).toHaveAttribute("aria-hidden", "false");
    await page.getByTestId("inspector-tab-outbox").click();
    await expect(inspector).toContainText("pg_advisory_xact_lock");
    await page.keyboard.press("Escape");
    await expect(inspector).toHaveAttribute("aria-hidden", "true");

    // Act 4 System Modules (04) Cobalt Wipe Cards
    await page.locator("#act-4").scrollIntoViewIfNeeded();
    await page.waitForTimeout(450);
    for (const id of ["gateway", "limiter", "outbox", "worker"]) {
      await expect(page.getByTestId(`module-card-${id}`)).toBeVisible();
    }

    // Act 5 Obsidian Climax + Act 6 Obsidian Finale
    await page.locator("#act-5").scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    await expect(page.getByTestId("act-5-vortex")).toContainText("From request");

    await page.locator("#act-6").scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    await expect(page.getByTestId("act-6-finale")).toContainText("the system.");

    // Verify zero horizontal overflow on mobile 390x844
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(250);
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(hasOverflow).toBe(false);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("executes Idempotency Replay, 409 Conflict, and 20x Parallel Burst through Floating Command Dock & Act 4 cards", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.goto("/", { waitUntil: "networkidle" });

    // Open Floating Command Dock via SIMULATE header pill
    await page.getByTestId("btn-open-simulator").click();
    await expect(page.getByTestId("floating-command-dock")).toHaveAttribute(
      "aria-hidden",
      "false"
    );

    // 1. Test Idempotency Replay (5x parallel same key -> exactly 1 unique tx + 4 replays)
    await page.getByTestId("btn-idempotency-replay").click();
    await expect(page.getByTestId("sim-feedback-banner")).toContainText(
      "Idempotency Verified"
    );
    await expect(page.getByTestId("hud-transactions")).toContainText("1 TX");
    await expect(page.getByTestId("hud-transactions")).toContainText("4 REPLAYS");

    // 2. Test 409 Payload Mismatch Conflict on same Idempotency-Key
    await page.getByTestId("btn-conflict-409").click();
    await expect(page.getByTestId("sim-feedback-banner")).toContainText("409 Conflict");
    await expect(page.getByTestId("hud-transactions")).toContainText("1 TX");

    // 3. Reset & fire Burst 20x Parallel -> triggers real 429 rate limiting
    await page.getByTestId("btn-reset-sim").click();
    await expect(page.getByTestId("hud-transactions")).toContainText("0 TX");

    await page.getByTestId("btn-burst-20x").click();
    await expect(page.getByTestId("sim-feedback-banner")).toContainText(
      "Rate Limited (429)"
    );
    await expect(page.getByTestId("hud-tokens")).toContainText("8X 429");
    await expect(page.getByTestId("hud-transactions")).toContainText("12 TX");

    // 4. Reset, close dock, and prove Act 4 direct module button fires real API
    await page.getByTestId("btn-reset-sim").click();
    await expect(page.getByTestId("hud-transactions")).toContainText("0 TX", { timeout: 10_000 });
    await page.getByTestId("btn-close-dock").click();
    await expect(page.getByTestId("floating-command-dock")).toHaveAttribute(
      "aria-hidden",
      "true"
    );
    await page.locator("#act-4").scrollIntoViewIfNeeded();
    await page.waitForTimeout(350);
    await page.getByTestId("card-btn-send-single").click();
    await expect(page.getByTestId("module-card-gateway")).toContainText("UNIQUE 1", {
      timeout: 10_000,
    });

    expect(pageErrors).toEqual([]);
  });

  test("runs full Chaos Mode -> Exponential Backoff -> Dead-Letter Queue -> Replay -> Delivered lifecycle", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.goto("/", { waitUntil: "networkidle" });

    // Open Command Dock via keyboard shortcut S
    await page.keyboard.press("s");
    await expect(page.getByTestId("floating-command-dock")).toHaveAttribute(
      "aria-hidden",
      "false"
    );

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

    await expect(page.getByTestId("hud-dlq")).toContainText("1 DLQ", { timeout: 10_000 });
    await expect(page.getByTestId("btn-replay-dlq")).toBeVisible();

    // 4. Disable Chaos Mode, Replay DLQ item, and confirm HMAC delivery
    await chaosBtn.click();
    await expect(chaosBtn).toHaveAttribute("aria-checked", "false");

    await page.getByTestId("btn-replay-dlq").click();
    await expect(page.getByTestId("sim-feedback-banner")).toContainText("Requeued", {
      timeout: 10_000,
    });
    await expect(page.getByTestId("hud-dlq")).toContainText("0 DLQ", { timeout: 10_000 });

    const tickBtn = page.getByTestId("btn-worker-tick");
    await expect(tickBtn).toBeEnabled({ timeout: 10_000 });
    await tickBtn.click();
    await expect(page.getByTestId("hud-outbox")).toContainText("1 SENT", { timeout: 10_000 });

    expect(pageErrors).toEqual([]);
  });
});
