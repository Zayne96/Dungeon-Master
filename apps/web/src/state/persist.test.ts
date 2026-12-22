import { describe, expect, it } from "vitest";
import { createPersistedStore, hydrateStores } from "./persist";

describe("saved stores", () => {
  it("includes the tables among what is read before the first screen", async () => {
    // main.tsx loads stores.ts up front; tables.ts only loads with a screen
    expect((await import("./stores")).tableStore.get()).toEqual([]);
  });

  it("refuses a store that turns up too late to be read", async () => {
    createPersistedStore("test.early", 1);
    await hydrateStores();
    expect(() => createPersistedStore("test.late", 1)).toThrow(/after the saves were read/);
  });
});
