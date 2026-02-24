import { describe, expect, it } from "vitest";
import { buildJudgePrompt, parseJudgeResponse } from "../src/ai/judge";

describe("judge prompt", () => {
  it("contains goal and evidence", () => {
    const prompt = buildJudgePrompt({
      goal: "login and reach dashboard",
      finalUrl: "https://m.f6car.com/dashboard",
      signals: ["text:welcome"],
    });
    expect(prompt).toContain("login and reach dashboard");
    expect(prompt).toContain("https://m.f6car.com/dashboard");
  });

  it("includes all signals", () => {
    const prompt = buildJudgePrompt({
      goal: "checkout",
      finalUrl: "https://example.com/success",
      signals: ["text:thank you", "url:success"],
    });
    expect(prompt).toContain("text:thank you");
    expect(prompt).toContain("url:success");
  });

  it("parses judge response correctly", () => {
    const response = '{"verdict": "pass", "reason": "Goal achieved", "confidence": 0.95}';
    const verdict = parseJudgeResponse(response);
    expect(verdict.verdict).toBe("pass");
    expect(verdict.reason).toBe("Goal achieved");
    expect(verdict.confidence).toBe(0.95);
  });

  it("handles invalid judge response", () => {
    const response = 'not valid json';
    const verdict = parseJudgeResponse(response);
    expect(verdict.verdict).toBe("fail");
    expect(verdict.reason).toBe("Failed to parse judge response");
    expect(verdict.confidence).toBe(0);
  });
});
