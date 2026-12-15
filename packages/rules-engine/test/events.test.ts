import { describe, expect, it } from "vitest";
import { EventLog, roll, fixedFaces, type GameEvent } from "../src/index.js";

describe("EventLog", () => {
  it("appends, notifies and folds", () => {
    const log = new EventLog<GameEvent>();
    const seen: string[] = [];
    log.subscribe((e) => seen.push(e.type));
    log.append({
      type: "roll",
      actor: "pc-1",
      label: "Damage",
      result: { kind: "dice", roll: roll("2d6", fixedFaces(3, 4)) },
    });
    log.append({ type: "note", actor: "dm", text: "The door creaks." });
    expect(seen).toEqual(["roll", "note"]);
    const total = log.fold(0, (s, e) =>
      e.type === "roll" && e.result.kind === "dice" ? s + e.result.roll.total : s,
    );
    expect(total).toBe(7);
    expect(log.all()[0]!.id).toBeTruthy();
  });
});
