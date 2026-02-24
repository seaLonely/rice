import type { Node } from "@pkg/core";
import type { LLMProvider } from "../llm";

export interface ReplanInput {
  goal: string;
  failedNode: Node;
  completedTrace: Node[];
  currentPageState: {
    url: string;
    title: string;
    content?: string;
  };
}

export interface PlannerStep {
  action: string;
  target?: string;
  input?: string;
}

export interface PlannerResponse {
  steps: PlannerStep[];
}

export function buildPlannerPrompt(input: ReplanInput): string {
  const failedAction = input.failedNode.action;
  const failedTarget =
    input.failedNode.target?.candidates?.map((c) => `${c.type}:${c.value}`).join(", ") || "unknown";

  return `You are an AI test planner. The user is trying to achieve a goal on a website.
A step has failed. Analyze the situation and suggest alternative steps.

**Goal:** ${input.goal}

**Failed Step:**
- Action: ${failedAction}
- Target: ${failedTarget}

**Current Page State:**
- URL: ${input.currentPageState.url}
- Title: ${input.currentPageState.title}

**Completed Steps:** ${input.completedTrace.length}

Suggest 1-3 alternative actions to progress toward the goal.
Return ONLY valid JSON in this format:
{
  "steps": [
    { "action": "click", "target": "button[type='submit']", "input": null },
    { "action": "type", "target": "input#username", "input": "test" }
  ]
}
`;
}

export function parsePlannerResponse(content: string): PlannerStep[] {
  try {
    // Try to extract JSON from the response
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error("No JSON found in response");
    }

    const parsed: PlannerResponse = JSON.parse(jsonMatch[0]);
    return parsed.steps || [];
  } catch (error) {
    throw new Error(
      `Failed to parse planner response: ${error instanceof Error ? error.message : "Unknown error"}`
    );
  }
}

export class AIPlanner {
  constructor(private llm: LLMProvider) {}

  async replan(input: ReplanInput): Promise<Node[]> {
    const prompt = buildPlannerPrompt(input);

    const messages = [
      {
        role: "system" as const,
        content: "You are an AI test planner. Help users recover from failed test steps by suggesting alternative actions.",
      },
      { role: "user" as const, content: prompt },
    ];

    const response = await this.llm.chatCompletion(messages);
    const steps = parsePlannerResponse(response.content);

    // Convert PlannerStep to Node
    return steps.map((step, index) => ({
      node_id: `replan_${index}`,
      action: step.action,
      target: step.target
        ? {
            candidates: [{ type: "css" as const, value: step.target }],
          }
        : undefined,
      input: step.input || null,
      next: [],
    }));
  }
}
