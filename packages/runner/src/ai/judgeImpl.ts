import type { LLMProvider } from "../llm";

export interface JudgeInput {
  goal: string;
  finalUrl: string;
  signals: string[];
  trace?: RunTrace;
}

export interface RunTrace {
  steps: string[];
  errors: string[];
}

export interface JudgeVerdict {
  verdict: "pass" | "fail";
  reason: string;
  confidence: number;
}

export function buildJudgePrompt(input: JudgeInput): string {
  const traceInfo = input.trace
    ? `
**Execution Trace:**
- Steps completed: ${input.trace.steps.length}
- Errors: ${input.trace.errors.join(", ") || "none"}
`
    : "";

  return `You are a test run judge. Evaluate whether the goal was achieved.

**Goal:** ${input.goal}

**Final State:**
- URL: ${input.finalUrl}
- Signals: ${input.signals.join(", ")}
${traceInfo}
Return ONLY valid JSON in this format:
{
  "verdict": "pass" | "fail",
  "reason": "Brief explanation of why the goal was or was not achieved",
  "confidence": 0.95
}
`;
}

export function parseJudgeResponse(content: string): JudgeVerdict {
  try {
    // Try to extract JSON from the response
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error("No JSON found in response");
    }

    const parsed = JSON.parse(jsonMatch[0]);
    return {
      verdict: parsed.verdict === "fail" ? "fail" : "pass",
      reason: parsed.reason || "No reason provided",
      confidence: typeof parsed.confidence === "number" ? parsed.confidence : 0.5,
    };
  } catch (error) {
    return {
      verdict: "fail",
      reason: `Failed to parse judge response: ${error instanceof Error ? error.message : "Unknown error"}`,
      confidence: 0,
    };
  }
}

export class AIJudge {
  constructor(private llm: LLMProvider) {}

  async judge(input: JudgeInput): Promise<JudgeVerdict> {
    const prompt = buildJudgePrompt(input);

    const messages = [
      {
        role: "system" as const,
        content:
          "You are a test run judge. Evaluate whether the user's goal was achieved based on the final page state and execution trace.",
      },
      { role: "user" as const, content: prompt },
    ];

    const response = await this.llm.chatCompletion(messages);
    return parseJudgeResponse(response.content);
  }
}
