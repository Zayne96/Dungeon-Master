import { describe, expect, it } from "vitest";
import { Joiner, split } from "./p2p";
import { packStore, rulesFor } from "./stores";

/** PeerJS refuses JSON messages of this many bytes or more. */
const LIMIT = 16300;
const bytes = (m: unknown) => new TextEncoder().encode(JSON.stringify(m)).byteLength;
const send = (msg: object) => {
  const joiner = new Joiner();
  const got = split(msg)
    .map((m) => joiner.take(JSON.parse(JSON.stringify(m))))
    .filter(Boolean);
  expect(got).toHaveLength(1);
  return got[0];
};

describe("messages between the phones and the TV", () => {
  it("leaves small ones as they are, so older pages still understand them", () => {
    const m = { t: "req", id: 1, path: "info" };
    expect(split(m)).toEqual([m]);
  });

  it("carries a long story whole, whatever it is written in", () => {
    for (const text of ['"quoted" \\ words\n', "龍と地下牢", "🐉🗡️", "é—“”"]) {
      const m = { t: "push", msg: { events: Array.from({ length: 4000 }, () => text) } };
      expect(bytes(m)).toBeGreaterThan(LIMIT);
      for (const part of split(m)) expect(bytes(part)).toBeLessThan(LIMIT);
      expect(send(m)).toEqual(m);
    }
  });

  it("never sends a whole message that is too big in bytes", () => {
    for (const n of [4900, 5000, 5100])
      for (const part of split({ t: "push", msg: "龍".repeat(n) }))
        expect(bytes(part)).toBeLessThan(LIMIT);
  });
});

it("every screen shares one rule set, so a table keeps one host", () => {
  const packs = packStore.get();
  expect(rulesFor(packs)).toBe(rulesFor(packs));
  expect(rulesFor([...packs])).not.toBe(rulesFor([]));
});
