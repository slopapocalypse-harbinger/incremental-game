import { mkdirSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import { createInitialState, tick } from "../src/game/engine";
import { finishIntro, skipAllTips } from "../src/game/guide";
import { encodeSave } from "../src/game/save";
import type { GameState } from "../src/game/types";
import { step } from "../tests/policy";

const PHONES = [
  { name: "390", width: 390, height: 844 },
  { name: "412", width: 412, height: 915 },
] as const;

const SHOT_DIR = process.env.SCREENSHOT_DIR ?? "test-results/walkthrough";

test("scripted campaign walkthrough stays playable on phones", async ({ page }) => {
  test.setTimeout(120_000);
  mkdirSync(SHOT_DIR, { recursive: true });
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));

  await page.addInitScript(() => {
    const raw = sessionStorage.getItem("boot-save");
    if (raw) {
      localStorage.setItem("bve.campaign", raw);
      localStorage.removeItem("bve.campaign.backup");
      sessionStorage.removeItem("boot-save");
    }
    const mode = sessionStorage.getItem("boot-mode");
    if (mode === "fresh") {
      localStorage.removeItem("bve.campaign");
      localStorage.removeItem("bve.campaign.backup");
      sessionStorage.removeItem("boot-mode");
    }
  });

  const milestones = campaignSaves();

  for (const phone of PHONES) {
    await page.setViewportSize({ width: phone.width, height: phone.height });
    await page.goto("/");
    await page.evaluate(() => sessionStorage.setItem("boot-mode", "fresh"));
    await page.reload();
    await expect(page.getByTestId("intro")).toBeVisible();
    await page.getByTestId("skip-intro").click();
    await expect(page.getByTestId("project-seed-cache")).toBeVisible();
    await assertHealthy(page, `${phone.name} fresh`);
    await shot(page, phone.name, "fresh-plans");

    await page.getByTestId("tab-flock").click();
    await expect(page.getByTestId("role-foragers")).toBeVisible();
    await assertHealthy(page, `${phone.name} fresh flock`);
    await shot(page, phone.name, "fresh-flock");

    for (const [name, state] of milestones) {
      await boot(page, state);
      await expect(page.getByTestId("objective")).toBeVisible();
      if (await page.getByTestId("event-sheet").count()) {
        const options = page.locator("[data-testid=event-sheet] button.btn:not(:disabled)");
        if (await options.count()) await options.first().click();
      }
      await page.getByTestId("tab-plans").click();
      await assertHealthy(page, `${phone.name} ${name} plans`);
      await expectForecastsVisible(page, `${phone.name} ${name}`);
      await shot(page, phone.name, `${name}-plans`);

      if (name === "roost") {
        await expect(page.getByTestId("plan-chip-brood")).toHaveText("Timed · 30s");
        await page.getByTestId("tab-study").click();
        await expect(page.getByText("Stewardship")).toBeVisible();
        await assertHealthy(page, `${phone.name} roost study`);
        await shot(page, phone.name, "roost-study");
        await page.getByTestId("tab-plans").click();
        await page.getByRole("button", { name: "Migrate" }).click();
        await expect(page.getByTestId("migrate-payout")).toContainText("Leave now for 1 mark");
        await expect(page.getByTestId("migrate-payout")).toContainText("a win pays 8+");
        await shot(page, phone.name, "roost-migrate");
        await page.getByTestId("migrate-sheet").getByRole("button", { name: "Close" }).click();
      }

      if (name === "win") {
        await expect(page.getByTestId("objective")).toContainText("You can migrate");
        await shot(page, phone.name, "win-plans");
      }

      for (const tab of ["flock", "study", "world", "log"] as const) {
        const button = page.getByTestId(`tab-${tab}`);
        if ((await button.count()) === 0) continue;
        await button.click();
        await assertHealthy(page, `${phone.name} ${name} ${tab}`);
      }
    }
  }

  await page.setViewportSize({ width: 1280, height: 800 });
  await boot(page, milestones.find(([name]) => name === "roost")?.[1] ?? createInitialState(Date.now()));
  await assertHealthy(page, "desktop roost");
  await expectBirdsInsideStrip(page);
  await shot(page, "1280", "roost-desktop");

  expect(errors, errors.join("\n")).toEqual([]);
});

function campaignSaves(): Array<[string, GameState]> {
  const marks: Array<[string, (state: GameState) => boolean]> = [
    ["cache", (state) => state.flags.includes("seed-cache")],
    ["survey", (state) => state.flags.includes("survey")],
    ["roost", (state) => state.flags.includes("roost")],
    ["council", (state) => state.flags.includes("council")],
    ["accord", (state) => state.flags.includes("accord")],
    ["win", (state) => state.won],
  ];
  const found = new Map<string, GameState>();
  let state = skipAllTips(finishIntro(createInitialState(0)));
  let steps = 0;
  while (!state.won && steps < 40_000) {
    steps += 1;
    const acted = step(state, "attentive", "ingenuity");
    state = acted !== state ? acted : tick(state, 20);
    for (const [name, ready] of marks) {
      if (!found.has(name) && ready(state)) found.set(name, freeze(state));
    }
  }
  return marks.map(([name]) => {
    const saved = found.get(name);
    if (!saved) throw new Error(`milestone ${name} was not reached`);
    return [name, saved];
  });
}

function freeze(state: GameState): GameState {
  const now = Date.now();
  return { ...skipAllTips(finishIntro(state)), lastTickAt: now, paused: true };
}

async function boot(page: Page, state: GameState): Promise<void> {
  const payload = encodeSave(state, Date.now());
  await page.goto("/");
  await page.evaluate((value) => sessionStorage.setItem("boot-save", value), payload);
  await page.reload();
  await expect(page.locator(".app")).toBeVisible();
}

async function assertHealthy(page: Page, label: string): Promise<void> {
  const overflow = await page.evaluate(() => {
    const root = document.documentElement;
    return {
      x: root.scrollWidth - root.clientWidth,
      y: root.scrollHeight - root.clientHeight,
    };
  });
  expect(overflow.x, `${label} horizontal overflow`).toBeLessThanOrEqual(1);
  expect(overflow.y, `${label} document scroll`).toBeLessThanOrEqual(1);
}

async function expectForecastsVisible(page: Page, label: string): Promise<void> {
  const clipped = await page.evaluate(() => {
    return [...document.querySelectorAll(".panel-plans .card .summary")]
      .filter((node) => node instanceof HTMLElement && node.scrollHeight > node.clientHeight + 1)
      .map((node) => (node.textContent ?? "").slice(0, 80));
  });
  expect(clipped, `${label} clipped forecasts`).toEqual([]);
}

async function expectBirdsInsideStrip(page: Page): Promise<void> {
  const result = await page.evaluate(() => {
    const svg = document.querySelector("[data-testid=canopy] svg");
    if (!(svg instanceof SVGSVGElement)) return "missing canopy";
    const box = svg.getBoundingClientRect();
    const birds = [...svg.querySelectorAll(".goldfinch, [data-bird], g")];
    const heads = [...svg.querySelectorAll("ellipse, circle")];
    void birds;
    void heads;
    const canopy = svg.getBoundingClientRect();
    if (canopy.height < 70) return "strip too short";
    // Birds are drawn around y=98 in a 168-tall viewBox. With meet, that band stays inside the strip.
    const sample = document.elementFromPoint(canopy.left + canopy.width / 2, canopy.top + 8);
    if (!sample) return "no sample";
    return box.top >= 0 ? "ok" : "offscreen";
  });
  expect(result).toBe("ok");

  const cropped = await page.locator("[data-testid=canopy] svg").evaluate((svg) => {
    const box = svg.getBoundingClientRect();
    return [...svg.querySelectorAll(".goldfinch")].filter((node) => {
      const rect = node.getBoundingClientRect();
      return rect.top < box.top - 1 || rect.bottom > box.bottom + 1;
    }).length;
  });
  expect(cropped, "desktop canopy crops birds").toBe(0);
}

async function shot(page: Page, viewport: string, name: string): Promise<void> {
  await page.screenshot({ path: `${SHOT_DIR}/${viewport}-${name}.png`, fullPage: false });
}
