import { describe, expect, it } from "vitest";
import { buildPlannerPrompt, parsePlannerResponse, AIPlanner } from "../src/ai/plannerImpl";
import type { Node } from "@pkg/core";
import type { LLMProvider } from "../src/llm";

describe("AIPlanner", () => {
  const mockFailedNode: Node = {
    node_id: "n1",
    action: "click",
    target: {
      candidates: [{ type: "css", value: "button.submit" }],
    },
    next: [],
  };

  describe("buildPlannerPrompt", () => {
    it("creates prompt with goal and failed step info", () => {
      const prompt = buildPlannerPrompt({
        goal: "Login to the application",
        failedNode: mockFailedNode,
        completedTrace: [],
        currentPageState: {
          url: "https://example.com/login",
          title: "Login Page",
        },
      });

      expect(prompt).toContain("Login to the application");
      expect(prompt).toContain("button.submit");
      expect(prompt).toContain("https://example.com/login");
    });

    it("includes completed trace count", () => {
      const prompt = buildPlannerPrompt({
        goal: "Checkout",
        failedNode: mockFailedNode,
        completedTrace: [{ node_id: "n0", action: "navigate", next: [] } as Node],
        currentPageState: { url: "https://example.com", title: "Home" },
      });

      expect(prompt).toContain("Completed Steps:");
    });
  });

  describe("parsePlannerResponse", () => {
    it("parses valid JSON response", () => {
      const content = '{"steps": [{"action": "click", "target": "#submit", "input": null}]}';
      const steps = parsePlannerResponse(content);
      expect(steps).toHaveLength(1);
      expect(steps[0].action).toBe("click");
      expect(steps[0].target).toBe("#submit");
    });

    it("extracts JSON from text response", () => {
      const content = `Here are the steps:
      \`\`\`json
      {"steps": [{"action": "type", "target": "#username", "input": "test"}]}
      \`\`\`
      `;
      const steps = parsePlannerResponse(content);
      expect(steps).toHaveLength(1);
      expect(steps[0].action).toBe("type");
    });

    it("throws on invalid JSON", () => {
      const content = "not valid json";
      expect(() => parsePlannerResponse(content)).toThrow("Failed to parse planner response");
    });
  });

  describe("AIPlanner class", () => {
    it("creates planner with LLM provider", () => {
      const mockLLM: LLMProvider = {
        name: "test",
        chatCompletion: async () => ({ content: '{"steps": []}' }),
      };
      const planner = new AIPlanner(mockLLM);
      expect(planner).toBeDefined();
    });

    it("generates replan steps from LLM", async () => {
      const mockLLM: LLMProvider = {
        name: "test",
        chatCompletion: async () => ({
          content: '{"steps": [{"action": "click", "target": "#retry", "input": null}]}',
        }),
      };
      const planner = new AIPlanner(mockLLM);

      const steps = await planner.replan({
        goal: "Complete checkout",
        failedNode: mockFailedNode,
        completedTrace: [],
        currentPageState: { url: "https://example.com", title: "Checkout" },
      });

      expect(steps).toHaveLength(1);
      expect(steps[0].action).toBe("click");
      expect(steps[0].node_id).toBe("replan_0");
    });
  });
});
