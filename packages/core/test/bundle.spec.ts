import { describe, expect, it } from "vitest";
import { packBundle, unpackBundle, validateBundle } from "../src/portability/bundle";

describe("bundle io", () => {
  it("round-trips without secrets", () => {
    const input = {
      case_id: "c1",
      version: 1,
      start_url: "https://example.com",
      goal: "login",
      nodes: [] as any[],
      metadata: { browser: "chrome" as const, tags: [] },
      secrets: ["token123"],
    };
    const packed = packBundle(input as any);
    expect(JSON.stringify(packed)).not.toContain("token123");
  });

  it("unpacks bundle correctly", () => {
    const input = {
      case_id: "c1",
      version: 1,
      start_url: "https://example.com",
      goal: "login",
      nodes: [] as any[],
      metadata: { browser: "chrome" as const, tags: [] },
    };
    const packed = packBundle(input as any);
    const unpacked = unpackBundle(JSON.stringify(packed));
    expect(unpacked.case_id).toBe("c1");
    expect(unpacked.goal).toBe("login");
  });

  it("validates bundle format", () => {
    const valid = { version: 1, payload: { case_id: "c1" } };
    const invalid = { version: 2, payload: {} };
    expect(validateBundle(JSON.stringify(valid))).toBe(true);
    expect(validateBundle(JSON.stringify(invalid))).toBe(false);
    expect(validateBundle("not json")).toBe(false);
  });
});
