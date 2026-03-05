# AI Components Specification

## Overview

The Runner package includes AI components for step recovery (Planner) and goal evaluation (Judge). Both components use LLM providers via a unified adapter interface.

## LLM Provider Interface

### Interface Definition

```typescript
interface LLMProvider {
  name: string;
  chatCompletion(messages: Message[]): Promise<ChatResponse>;
}

interface Message {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

interface ChatResponse {
  content: string;
  usage?: { tokens: number };
}
```

## Minimax Provider

The primary LLM provider is Minimax:

```typescript
class MinimaxProvider implements LLMProvider {
  name = 'minimax';

  constructor(
    private apiKey: string,
    private baseUrl = 'https://api.minimaxi.chat/v1',
    private model = 'abab6.5s-chat'
  ) {}

  async chatCompletion(messages: Message[]): Promise<ChatResponse> {
    const response = await fetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.apiKey}`
      },
      body: JSON.stringify({
        model: this.model,
        messages,
        temperature: 0.1
      })
    });

    const data = await response.json();
    return {
      content: data.choices[0].message.content,
      usage: { tokens: data.usage?.total_tokens }
    };
  }
}
```

### Configuration

```typescript
// .env file
MINIMAX_API_KEY=sk-your-api-key-here
MINIMAX_BASE_URL=https://api.minimaxi.chat/v1
MINIMAX_MODEL=abab6.5s-chat
```

## AI Planner

The Planner suggests alternative steps when execution fails.

### Input

```typescript
interface ReplanInput {
  goal: string;
  failedNode: Node;
  completedTrace: Node[];
  currentPageState: {
    url: string;
    title: string;
    content?: string;
  };
}
```

### Prompt Template

```
You are an AI test planner. The user is trying to achieve a goal on a website.
A step has failed. Analyze the situation and suggest alternative steps.

**Goal:** {goal}

**Failed Step:**
- Action: {failedAction}
- Target: {failedTarget}

**Current Page State:**
- URL: {currentUrl}
- Title: {currentTitle}

**Completed Steps:** {completedCount}

Suggest 1-3 alternative actions to progress toward the goal.
Return ONLY valid JSON in this format:
{
  "steps": [
    { "action": "click", "target": "button[type='submit']", "input": null },
    { "action": "type", "target": "input#username", "input": "test" }
  ]
}
```

### Implementation

```typescript
class AIPlanner {
  constructor(private llm: LLMProvider) {}

  async replan(input: ReplanInput): Promise<Node[]> {
    const prompt = buildPlannerPrompt(input);

    const messages = [
      { role: 'system', content: 'You are an AI test planner...' },
      { role: 'user', content: prompt }
    ];

    const response = await this.llm.chatCompletion(messages);
    const steps = parsePlannerResponse(response.content);

    return steps.map((step, index) => ({
      node_id: `replan_${index}`,
      action: step.action,
      target: step.target
        ? { candidates: [{ type: 'css', value: step.target }] }
        : undefined,
      input: step.input || null,
      next: []
    }));
  }
}
```

## AI Judge

The Judge evaluates whether a test run achieved its goal.

### Input

```typescript
interface JudgeInput {
  goal: string;
  finalUrl: string;
  signals: string[];
  trace?: RunTrace;
}

interface RunTrace {
  steps: string[];
  errors: string[];
}
```

### Output

```typescript
interface JudgeVerdict {
  verdict: 'pass' | 'fail';
  reason: string;
  confidence: number;
}
```

### Prompt Template

```
You are a test run judge. Evaluate whether the goal was achieved.

**Goal:** {goal}

**Final State:**
- URL: {finalUrl}
- Signals: {signals}

**Execution Trace:**
- Steps completed: {stepCount}
- Errors: {errors}

Return ONLY valid JSON in this format:
{
  "verdict": "pass" | "fail",
  "reason": "Brief explanation...",
  "confidence": 0.95
}
```

### Implementation

```typescript
class AIJudge {
  constructor(private llm: LLMProvider) {}

  async judge(input: JudgeInput): Promise<JudgeVerdict> {
    const prompt = buildJudgePrompt(input);

    const messages = [
      { role: 'system', content: 'You are a test run judge...' },
      { role: 'user', content: prompt }
    ];

    const response = await this.llm.chatCompletion(messages);
    return parseJudgeResponse(response.content);
  }
}
```

## Response Parsing

Both Planner and Judge use the same parsing strategy:

```typescript
function parseJSONResponse<T>(content: string): T {
  const jsonMatch = content.match(/\{[\s\S]*\}/);
  if (!jsonMatch) {
    throw new Error('No JSON found in response');
  }
  return JSON.parse(jsonMatch[0]);
}
```

## Usage Example

```typescript
// Initialize LLM provider
const llm = new MinimaxProvider(process.env.MINIMAX_API_KEY!);

// Create AI components
const planner = new AIPlanner(llm);
const judge = new AIJudge(llm);

// Plan recovery after failure
const recoverySteps = await planner.replan({
  goal: 'Login and view dashboard',
  failedNode: failedNode,
  completedTrace: completedNodes,
  currentPageState: { url, title, content }
});

// Judge test result
const verdict = await judge.judge({
  goal: 'Login and view dashboard',
  finalUrl: page.url(),
  signals: ['login-success', 'dashboard-visible'],
  trace: { steps: ['navigate', 'type', 'click'], errors: [] }
});
```

---

*Last updated: 2026-02-24*
