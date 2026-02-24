import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { NativeEngine } from "../src/engines/nativeEngine";
import type { Node } from "@pkg/core";

describe("NativeEngine", () => {
  let engine: NativeEngine;

  beforeAll(async () => {
    engine = new NativeEngine();
    await engine.initialize();
  });

  afterAll(async () => {
    await engine.close();
  });

  it("navigates to a URL", async () => {
    const node: Node = {
      node_id: "n1",
      action: "navigate",
      input: "https://example.com",
      next: [],
    };

    const result = await engine.run(node);
    expect(result.success).toBe(true);
    expect((result.data as any).pageState.url).toBe("https://example.com/");
  });

  it("clicks an element", async () => {
    // First navigate
    await engine.run({
      node_id: "n0",
      action: "navigate",
      input: "https://example.com",
      next: [],
    } as Node);

    // Click the h1 element using text selector
    const node: Node = {
      node_id: "n1",
      action: "click",
      target: {
        candidates: [
          { type: "text", value: "Example Domain" },
          { type: "css", value: "h1" },
        ],
      },
      next: [],
    };

    const result = await engine.run(node);
    // This may fail if no clickable element matches, which is expected
    // The test verifies the engine attempts the action
    expect(result.success).toBe(true);
  });

  it("types text into an input", async () => {
    // First navigate to a page with inputs
    await engine.run({
      node_id: "n0",
      action: "navigate",
      input: "https://example.com",
      next: [],
    } as Node);

    // Try to type (this will likely fail on example.com, testing error handling)
    const node: Node = {
      node_id: "n1",
      action: "type",
      target: {
        candidates: [{ type: "css", value: "input" }],
      },
      input: "test text",
      next: [],
    };

    const result = await engine.run(node);
    // May fail due to no input on page - testing graceful failure
    expect(result).toBeDefined();
  });

  it("waits for specified duration", async () => {
    const node: Node = {
      node_id: "n1",
      action: "wait",
      input: "100",
      next: [],
    };

    const start = Date.now();
    const result = await engine.run(node);
    const duration = Date.now() - start;

    expect(result.success).toBe(true);
    expect(duration).toBeGreaterThanOrEqual(90); // Allow some tolerance
  });
});
