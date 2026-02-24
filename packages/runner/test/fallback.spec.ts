import { describe, expect, it, vi } from "vitest";
import { executeNodeWithFallback } from "../src/orchestrator/executeNode";
import type { Engines } from "../src/orchestrator/executeNode";
import type { Node } from "@pkg/core";

describe("engine fallback", () => {
  const mockNode: Node = {
    node_id: "n1",
    action: "click",
    next: [],
  };

  it("falls back to native when mcp fails", async () => {
    const mcp = { run: vi.fn().mockRejectedValue(new Error("mcp down")) };
    const native = { run: vi.fn().mockResolvedValue({ success: true }) };
    const result = await executeNodeWithFallback({ mcp, native } as Engines, mockNode);
    expect(result.engine).toBe("native");
    expect(native.run).toHaveBeenCalled();
  });

  it("uses mcp when it succeeds", async () => {
    const mcp = { run: vi.fn().mockResolvedValue({ success: true }) };
    const native = { run: vi.fn().mockResolvedValue({ success: true }) };
    const result = await executeNodeWithFallback({ mcp, native } as Engines, mockNode);
    expect(result.engine).toBe("mcp");
    expect(mcp.run).toHaveBeenCalled();
    expect(native.run).not.toHaveBeenCalled();
  });

  it("returns failure when both engines fail", async () => {
    const mcp = { run: vi.fn().mockRejectedValue(new Error("mcp down")) };
    const native = { run: vi.fn().mockRejectedValue(new Error("native down")) };
    const result = await executeNodeWithFallback({ mcp, native } as Engines, mockNode);
    expect(result.engine).toBe("none");
    expect(result.success).toBe(false);
    expect(result.error).toBeDefined();
  });
});
