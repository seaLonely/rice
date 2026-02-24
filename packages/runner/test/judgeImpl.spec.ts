import { describe, expect, it } from "vitest";
import { buildJudgePrompt, parseJudgeResponse, AIJudge } from "../src/ai/judgeImpl";
import type { LLMProvider } from "../src/llm";

describe("AIJudge", () => {
  describe("buildJudgePrompt", () => {
    it("creates prompt with goal and final state", () => {
      const prompt = buildJudgePrompt({
        goal: "Login and reach dashboard",
        finalUrl: "https://example.com/dashboard",
        signals: ["text:Welcome", "url:/dashboard"],
      });

      expect(prompt).toContain("Login and reach dashboard");
      expect(prompt).toContain("https://example.com/dashboard");
      expect(prompt).toContain("text:Welcome");
    });

    it("includes trace when provided", () => {
      const prompt = buildJudgePrompt({
        goal: "Checkout",
        finalUrl: "https://example.com/success",
        signals: ["text:Thank you"],
        trace: {
          steps: ["navigate", "click", "type"],
          errors: ["timeout on step 2"],
        },
      });

      expect(prompt).toContain("Execution Trace");
      expect(prompt).toContain("timeout on step 2");
    });
  });

  describe("parseJudgeResponse", () => {
    it("parses valid pass verdict", () => {
      const content = '{"verdict": "pass", "reason": "Goal achieved", "confidence": 0.95}';
      const verdict = parseJudgeResponse(content);
      expect(verdict.verdict).toBe("pass");
      expect(verdict.reason).toBe("Goal achieved");
      expect(verdict.confidence).toBe(0.95);
    });

    it("parses valid fail verdict", () => {
      const content = '{"verdict": "fail", "reason": "Wrong page", "confidence": 0.8}';
      const verdict = parseJudgeResponse(content);
      expect(verdict.verdict).toBe("fail");
      expect(verdict.reason).toBe("Wrong page");
      expect(verdict.confidence).toBe(0.8);
    });

    it("extracts JSON from text response", () => {
      const content = `The judgment is:
      \`\`\`json
      {"verdict": "pass", "reason": "Success", "confidence": 0.9}
      \`\`\`
      `;
      const verdict = parseJudgeResponse(content);
      expect(verdict.verdict).toBe("pass");
      expect(verdict.reason).toBe("Success");
    });

    it("defaults to fail on invalid JSON", () => {
      const content = "not valid json";
      const verdict = parseJudgeResponse(content);
      expect(verdict.verdict).toBe("fail");
      expect(verdict.reason).toContain("Failed to parse");
      expect(verdict.confidence).toBe(0);
    });

    it("handles missing fields gracefully", () => {
      const content = '{"verdict": "pass"}';
      const verdict = parseJudgeResponse(content);
      expect(verdict.verdict).toBe("pass");
      expect(verdict.reason).toBe("No reason provided");
      expect(verdict.confidence).toBe(0.5);
    });
  });

  describe("AIJudge class", () => {
    it("creates judge with LLM provider", () => {
      const mockLLM: LLMProvider = {
        name: "test",
        chatCompletion: async () => ({ content: '{"verdict": "pass", "reason": "OK", "confidence": 1}' }),
      };
      const judge = new AIJudge(mockLLM);
      expect(judge).toBeDefined();
    });

    it("generates verdict from LLM", async () => {
      const mockLLM: LLMProvider = {
        name: "test",
        chatCompletion: async () => ({
          content: '{"verdict": "pass", "reason": "Goal completed successfully", "confidence": 0.95}',
        }),
      };
      const judge = new AIJudge(mockLLM);

      const verdict = await judge.judge({
        goal: "Login to application",
        finalUrl: "https://example.com/dashboard",
        signals: ["text:Welcome"],
      });

      expect(verdict.verdict).toBe("pass");
      expect(verdict.reason).toBe("Goal completed successfully");
      expect(verdict.confidence).toBe(0.95);
    });
  });
});
