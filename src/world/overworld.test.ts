// Loading the overworld module runs its town layout, which looks NPCs up by name. A renamed
// NPC once left a gate pointing at a name that no longer existed and crashed the game on load.
import { describe, it, expect } from "vitest";

describe("overworld module", () => {
  it("loads without a dangling NPC reference", async () => {
    await expect(import("./overworld")).resolves.toBeDefined();
  });
});
