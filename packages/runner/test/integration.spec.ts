import { describe, expect, it } from "vitest";
import { NativeEngine } from "../src/engines/nativeEngine";
import { AIPlanner } from "../src/ai/plannerImpl";
import { AIJudge } from "../src/ai/judgeImpl";
import { MinimaxProvider } from "../src/llm/minimaxProvider";
import type { Node } from "@pkg/core";

/**
 * Integration test for the full AI Playwright Recorder flow:
 * 1. Native Engine navigates and interacts with browser
 * 2. AI Planner generates recovery steps (mocked)
 * 3. AI Judge evaluates goal completion (mocked)
 */
describe("Phase 2 Integration", () => {
  it("full flow: navigate, interact, and judge", async () => {
    // Initialize engine
    const engine = new NativeEngine();
    await engine.initialize();

    try {
      // Step 1: Navigate to a page
      const navigateNode: Node = {
        node_id: "n1",
        action: "navigate",
        input: "https://example.com",
        next: [],
      };

      const navResult = await engine.run(navigateNode);
      expect(navResult.success).toBe(true);

      // Step 2: Verify page state
      const assertNode: Node = {
        node_id: "n2",
        action: "assert_hint",
        expected_state_hint: {
          url_contains: "example.com",
          text_contains: "Example Domain",
        },
        next: [],
      };

      const assertResult = await engine.run(assertNode);
      expect(assertResult.success).toBe(true);

      // Step 3: Mock AI Judge evaluation
      const mockLLM = {
        name: "mock",
        chatCompletion: async () => ({
          content: '{"verdict": "pass", "reason": "Goal achieved", "confidence": 0.95}',
        }),
      };

      const judge = new AIJudge(mockLLM as any);
      const verdict = await judge.judge({
        goal: "Visit example.com",
        finalUrl: "https://example.com",
        signals: ["text:Example Domain"],
      });

      expect(verdict.verdict).toBe("pass");
      expect(verdict.confidence).toBeGreaterThan(0.9);
    } finally {
      await engine.close();
    }
  });

  it("AI Planner generates recovery steps", async () => {
    const mockLLM = {
      name: "mock",
      chatCompletion: async () => ({
        content: '{"steps": [{"action": "click", "target": "#retry-button", "input": null}]}',
      }),
    };

    const planner = new AIPlanner(mockLLM as any);
    const failedNode: Node = {
      node_id: "n1",
      action: "click",
      target: { candidates: [{ type: "css", value: "button.old" }] },
      next: [],
    };

    const steps = await planner.replan({
      goal: "Submit form",
      failedNode,
      completedTrace: [],
      currentPageState: {
        url: "https://example.com/form",
        title: "Form Page",
      },
    });

    expect(steps).toHaveLength(1);
    expect(steps[0].action).toBe("click");
    expect(steps[0].node_id).toBe("replan_0");
  });

  it("Minimax Provider configuration", () => {
    const apiKey = process.env.MINIMAX_API_KEY || "test-key";
    const provider = new MinimaxProvider({
      apiKey,
      model: "abab6.5s-chat",
      temperature: 0.1,
    });

    expect(provider.name).toBe("minimax");
  });
});
