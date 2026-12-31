import { describe, expect, it } from "vitest";

import { TECHS, UPGRADES } from "../src/game/content";
import {
  calculateRates,
  createInitialState,
  expeditionSpeed,
  getStorage,
  planChip,
} from "../src/game/engine";
import type { GameState } from "../src/game/types";

function staffed(): GameState {
  return {
    ...createInitialState(0),
    act: 4,
    flags: ["seed-cache", "first-nest", "survey", "roost", "council", "accord"],
    counts: { nest: 2, archive: 1, beacon: 2, eyrie: 1 },
    doctrine: "ingenuity",
    flock: 24,
    morale: 1,
    systems: 2,
    routes: 4,
    roles: {
      foragers: 6,
      weavers: 3,
      scouts: 2,
      broodkeepers: 2,
      scholars: 3,
      envoys: 2,
      navigators: 2,
    },
    resources: { seeds: 800, twigs: 400, knowledge: 200, influence: 40, starlight: 40 },
  };
}

function pct(after: number, before: number): number {
  return Math.round((after / before - 1) * 100);
}

describe("research and upgrade copy", () => {
  it("states each tech's measured effect and that it is permanent", () => {
    const base = staffed();
    for (const tech of TECHS) {
      expect(tech.summary, tech.id).toMatch(/Permanent/);
      const on = { ...base, techs: [tech.id] };
      if (tech.id === "woven-baskets") {
        const before = calculateRates({ ...base, counts: { ...base.counts, nest: 0 } });
        const after = calculateRates({ ...on, counts: { ...on.counts, nest: 0 } });
        expect(tech.summary).toContain(`${pct(after.twigs, before.twigs)}%`);
      }
      if (tech.id === "seed-ledgers") {
        expect(tech.summary).toContain("18%");
        expect(getStorage(on).seeds / getStorage(base).seeds).toBeCloseTo(1.1, 5);
        expect(tech.summary).toContain("10%");
      }
      if (tech.id === "collective-memory") {
        expect(pct(calculateRates(on).knowledge, calculateRates(base).knowledge)).toBe(30);
        expect(tech.summary).toContain("30%");
        const scouts = {
          ...base,
          roles: { ...base.roles, scholars: 0, scouts: 2 },
          counts: { ...base.counts, archive: 0 },
        };
        expect(pct(calculateRates({ ...scouts, techs: [tech.id] }).knowledge, calculateRates(scouts).knowledge)).toBe(30);
      }
      if (tech.id === "roost-logistics" || tech.id === "range-equation") {
        expect(pct(expeditionSpeed(on), expeditionSpeed(base))).toBe(12);
        expect(tech.summary).toMatch(/12% faster/);
        expect(tech.summary).not.toMatch(/less time/);
      }
      if (tech.id === "communal-hatcheries") {
        expect(pct(calculateRates(on).population, calculateRates(base).population)).toBe(40);
        expect(tech.summary).toContain("40%");
      }
      if (tech.id === "civic-murmuration") {
        expect(pct(calculateRates(on).influence, calculateRates(base).influence)).toBe(35);
        expect(tech.summary).toContain("35%");
      }
      if (tech.id === "reserve-granaries") {
        expect(getStorage(on).seeds / getStorage(base).seeds).toBeCloseTo(1.35, 5);
        expect(tech.summary).toContain("35%");
      }
      if (tech.id === "heliography") {
        const navOnly = {
          ...base,
          systems: 0,
          counts: { ...base.counts, solar: 0 },
          roles: { ...base.roles, navigators: 4 },
        };
        expect(
          pct(
            calculateRates({ ...navOnly, techs: [tech.id] }).starlight,
            calculateRates(navOnly).starlight,
          ),
        ).toBe(50);
        expect(tech.summary).toContain("50%");
      }
      if (tech.id === "fat-stores") {
        expect(calculateRates(on).upkeep / calculateRates(base).upkeep).toBeCloseTo(0.85, 5);
        expect(tech.summary).toContain("15%");
      }
    }
  });

  it("marks every flyway rank as permanent", () => {
    for (const upgrade of UPGRADES) {
      expect(upgrade.summary, upgrade.id).toMatch(/Permanent/);
    }
  });

  it("labels Welcome a brood as a timed plan, matching its duration", () => {
    expect(planChip(staffed(), "brood")).toBe("Timed · 30s");
  });
});
