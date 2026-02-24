import { describe, expect, it, vi } from "vitest";
import { runWithRecovery } from "../src/ai/planner";
import type { Planner } from "../src/ai/planner";
import type { Node } from "@pkg/core";

describe("ai replan", () => {
  const mockNode: Node = {
    node_id: "n1",
    action: "click",
    next: [],
  };

  it("requests replan after both engines fail", async () => {
    const planner: Planner = {
      replan: vi.fn().mockResolvedValue([{ node_id: "n_fix", action: "click", next: [] }]),
    };
    const engines = {
      mcp: { run: vi.fn().mockRejectedValue(new Error("fail")) },
      native: { run: vi.fn().mockRejectedValue(new Error("fail")) },
    };
    const out = await runWithRecovery({ engines, planner, goal: "finish checkout", node: mockNode });
    expect(planner.replan).toHaveBeenCalled();
    expect(out.detour[0].node_id).toBe("n_fix");
  });

  it("uses mcp when it succeeds", async () => {
    const planner: Planner = { replan: vi.fn() };
    const engines = {
      mcp: { run: vi.fn().mockResolvedValue({ success: true }) },
      native: { run: vi.fn().mockRejectedValue(new Error("fail")) },
    };
    const out = await runWithRecovery({ engines, planner, goal: "test", node: mockNode });
    expect(out.engine).toBe("mcp");
    expect(out.detour).toEqual([]);
    expect(planner.replan).not.toHaveBeenCalled();
  });

  it("falls back to native when mcp fails", async () => {
    const planner: Planner = { replan: vi.fn() };
    const engines = {
      mcp: { run: vi.fn().mockRejectedValue(new Error("mcp fail")) },
      native: { run: vi.fn().mockResolvedValue({ success: true }) },
    };
    const out = await runWithRecovery({ engines, planner, goal: "test", node: mockNode });
    expect(out.engine).toBe("native");
    expect(out.detour).toEqual([]);
    expect(planner.replan).not.toHaveBeenCalled();
  });
});
