import { describe, expect, it } from "vitest";
import { beforeSend } from "./analytics";

const pv = (url: string) => ({ type: "pageview" as const, url });

describe("analytics beforeSend", () => {
  it("drops critter share links", () => {
    expect(beforeSend(pv("https://x.test/c/abc123"))).toBeNull();
  });
  it("strips query and hash from other urls", () => {
    expect(beforeSend(pv("https://x.test/?a=1#b"))?.url).toBe("https://x.test/");
  });
});
