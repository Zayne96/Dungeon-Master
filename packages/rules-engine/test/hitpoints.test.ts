import { describe, expect, it } from "vitest";
import {
  freshHitPoints,
  applyDamage,
  heal,
  grantTempHp,
  deathSave,
  adjustDamage,
} from "../src/index.js";

describe("damage", () => {
  it("applies resistance, vulnerability and immunity", () => {
    expect(adjustDamage(9, "fire", { resistances: ["fire"] })).toBe(4);
    expect(adjustDamage(9, "fire", { vulnerabilities: ["fire"] })).toBe(18);
    expect(adjustDamage(9, "fire", { immunities: ["fire"], vulnerabilities: ["fire"] })).toBe(0);
  });
  it("burns temp HP first", () => {
    const hp = applyDamage(grantTempHp(freshHitPoints(20), 5), 8);
    expect(hp).toMatchObject({ temp: 0, current: 17 });
  });
  it("temp HP don't stack", () => {
    expect(grantTempHp(grantTempHp(freshHitPoints(10), 5), 3).temp).toBe(5);
  });
  it("drops to 0 without going negative", () => {
    expect(applyDamage(freshHitPoints(10), 15)).toMatchObject({ current: 0, dead: false });
  });
  it("massive damage kills outright", () => {
    expect(applyDamage(freshHitPoints(10), 20).dead).toBe(true);
  });
  it("damage at 0 HP adds death save failures, two on a crit", () => {
    const down = applyDamage(freshHitPoints(10), 10);
    expect(applyDamage(down, 1).deathSaves.failures).toBe(1);
    expect(applyDamage(down, 1, { critical: true }).deathSaves.failures).toBe(2);
  });
});

describe("death saves and healing", () => {
  const down = applyDamage(freshHitPoints(10), 10);
  it("three successes stabilise", () => {
    let hp = down;
    for (const n of [10, 15, 12]) hp = deathSave(hp, n);
    expect(hp).toMatchObject({ stable: true, dead: false });
  });
  it("a natural 1 counts double, three failures kill", () => {
    expect(deathSave(deathSave(down, 1), 5).dead).toBe(true);
  });
  it("a natural 20 restores 1 HP", () => {
    expect(deathSave(down, 20)).toMatchObject({
      current: 1,
      deathSaves: { successes: 0, failures: 0 },
    });
  });
  it("healing caps at max and resets saves", () => {
    expect(heal(deathSave(down, 3), 50)).toMatchObject({
      current: 10,
      deathSaves: { failures: 0 },
    });
  });
});
