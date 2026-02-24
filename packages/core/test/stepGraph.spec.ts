import { describe, expect, it } from "vitest";
import { parseStepGraph } from "../src/types/stepGraph";

describe("StepGraph parser", () => {
  it("accepts a valid graph", () => {
    const parsed = parseStepGraph({
      case_id: "case_1",
      version: 1,
      start_url: "https://m.f6car.com/",
      goal: "login and open dashboard",
      nodes: [{ node_id: "n1", action: "navigate", next: [] }],
      metadata: { browser: "chrome", tags: [] },
    });
    expect(parsed.case_id).toBe("case_1");
  });

  it("rejects invalid graph", () => {
    expect(() =>
      parseStepGraph({
        case_id: "case_1",
        version: -1,
        start_url: "not-a-url",
        goal: "",
        nodes: [],
        metadata: { browser: "firefox", tags: [] },
      })
    ).toThrow();
  });
});
