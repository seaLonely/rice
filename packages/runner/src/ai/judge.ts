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
  return [
    "You are a test run judge.",
    `Goal: ${input.goal}`,
    `Final URL: ${input.finalUrl}`,
    `Signals: ${input.signals.join(", ")}`,
    "Return JSON: { verdict: 'pass'|'fail', reason: string, confidence: number }",
  ].join("\n");
}

export function parseJudgeResponse(response: string): JudgeVerdict {
  try {
    const json = JSON.parse(response);
    return {
      verdict: json.verdict === "pass" ? "pass" : "fail",
      reason: json.reason || "Unknown",
      confidence: json.confidence || 0.5,
    };
  } catch {
    return {
      verdict: "fail",
      reason: "Failed to parse judge response",
      confidence: 0,
    };
  }
}
