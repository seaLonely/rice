# AI Playwright Recorder - Phase 2 Design

## Overview

This document extends the MVP design (2026-02-24-ai-playwright-recorder-design.md) with:
1. **Generic LLM API Adapter** - Minimax first, extensible to other providers
2. **Native Playwright Engine** - Direct browser automation via Playwright API
3. **Tauri Integration** - Full desktop app build with Rust backend

## 1. LLM API Adapter Design

### 1.1 Architecture

```
┌─────────────────────────────────────────────────────────┐
│                    React UI                             │
│         (Case/Run Management, Replay Console)           │
└─────────────────────────────────────────────────────────┘
                           │
                           ▼
┌─────────────────────────────────────────────────────────┐
│              Tauri Commands (Rust Backend)              │
│  - create_case, get_case, create_run, update_verdict    │
└─────────────────────────────────────────────────────────┘
                           │
                           ▼
┌─────────────────────────────────────────────────────────┐
│               Node.js Runner Process                    │
│  ┌────────────────────────────────────────────────────┐ │
│  │  Orchestrator                                      │ │
│  │     │                                              │ │
│  │     ├─► Native Playwright Engine ──► Chrome       │ │
│  │     │                                              │ │
│  │     └─► LLM Adapter                                │ │
│  │            ├─► Minimax (primary)                   │ │
│  │            └─► Claude/OpenAI (future)              │ │
│  └────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────┘
```

### 1.2 LLM Adapter Interface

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

### 1.3 Minimax Implementation

```typescript
class MinimaxProvider implements LLMProvider {
  name = 'minimax';

  async chatCompletion(messages: Message[]): Promise<ChatResponse> {
    const response = await fetch('https://api.minimaxi.chat/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${API_KEY}`
      },
      body: JSON.stringify({
        model: 'abab6.5s-chat',
        messages,
        temperature: 0.1
      })
    });
    return parseResponse(response);
  }
}
```

### 1.4 AI Planner and Judge Integration

**Planner Prompt:**
```
You are an AI test planner. The user is trying to achieve a goal on a website.
A step has failed. Analyze the situation and suggest alternative steps.

Goal: {goal}
Failed Step: {failedNode}
Current Page State: {currentPageState}
Completed Steps: {completedTrace}

Suggest 1-3 alternative actions to progress toward the goal.
Return JSON: { steps: [{ action, target, input }] }
```

**Judge Prompt:**
```
You are a test run judge. Evaluate whether the goal was achieved.

Goal: {goal}
Final URL: {finalUrl}
Page Content Summary: {contentSummary}
Execution Trace: {trace}

Return JSON: { verdict: 'pass'|'fail', reason: string, confidence: 0-1 }
```

## 2. Native Playwright Engine Design

### 2.1 Engine Implementation

```typescript
class NativeEngine implements Engine {
  name = 'native';
  private browser: Browser;
  private page: Page;

  async initialize(): Promise<void> {
    const chromium = playwright.chromium;
    this.browser = await chromium.launch({
      headless: false,
      args: ['--start-maximized']
    });
    this.page = await this.browser.newPage();
  }

  async run(node: Node): Promise<EngineResult> {
    switch (node.action) {
      case 'navigate':
        return await this.navigate(node);
      case 'click':
        return await this.click(node);
      case 'type':
        return await this.type(node);
      case 'select':
        return await this.select(node);
      case 'wait':
        return await this.wait(node);
      default:
        return { success: false, error: `Unknown action: ${node.action}` };
    }
  }

  private async click(node: Node): Promise<EngineResult> {
    const selector = await this.findBestSelector(node.target?.candidates || []);
    await this.page.click(selector, { timeout: 5000 });
    return { success: true, data: { selector } };
  }

  private async findBestSelector(candidates: SelectorCandidate[]): Promise<string> {
    for (const candidate of candidates) {
      try {
        const selector = this.toPlaywrightSelector(candidate);
        const exists = await this.page.$(selector);
        if (exists) return selector;
      } catch {
        continue;
      }
    }
    throw new Error('No matching selector found');
  }
}
```

### 2.2 Selector Strategy

| Type | Playwright Conversion |
|------|----------------------|
| role | `[role="..."]` or `getByRole(...)` |
| text | `:has-text("...")` |
| css | Direct passthrough |
| xpath | `$xpath(selector)` |

### 2.3 Page State Capture

```typescript
async capturePageState(): Promise<PageState> {
  return {
    url: this.page.url(),
    title: await this.page.title(),
    content: await this.page.content(),
    screenshot: await this.page.screenshot({ type: 'png', encoding: 'base64' })
  };
}
```

## 3. Tauri Integration Design

### 3.1 Process Architecture

```
┌──────────────────────────────────────┐
│         Tauri Main Process           │
│         (Rust + Command Handling)    │
└──────────────────────────────────────┘
              │
              │ spawn
              ▼
┌──────────────────────────────────────┐
│      Node.js Runner (child_process)  │
│      - Stdio IPC communication       │
│      - Playwright execution          │
└──────────────────────────────────────┘
```

### 3.2 IPC Protocol

**React → Tauri Command:**
```rust
#[tauri::command]
async fn start_replay(case_id: String, case_version: i64) -> Result<RunId, String>
```

**Tauri → Node.js (stdin):**
```json
{
  "type": "start_run",
  "payload": {
    "run_id": "run_xxx",
    "step_graph": {...}
  }
}
```

**Node.js → Tauri (stdout):**
```json
{
  "type": "step_completed",
  "payload": {
    "node_id": "n1",
    "success": true,
    "page_state": {...}
  }
}
```

## 4. Error Handling

### 4.1 Recovery Ladder

```
1. Selector retry (alternate candidates)
2. Page reload + retry
3. Engine fallback (if MCP was primary)
4. AI replan (request detour steps)
5. Run termination (after max replans)
```

### 4.2 Error Classification

| Error Type | Recovery |
|------------|----------|
| StaleElement | Retry with new selector |
| Timeout | Page reload, then retry |
| Navigation | Wait for load, then continue |
| Auth failure | Terminate (non-recoverable) |
| Network | Retry 2x, then escalate |

## 5. Testing Strategy

### 5.1 Unit Tests
- LLM adapter response parsing
- Selector conversion utilities
- Step Graph validation

### 5.2 Integration Tests
- Native Engine → actual browser
- Minimax API → mock server
- IPC message round-trip

### 5.3 E2E Tests
- Create case → Record → Replay → Verdict
- Fallback path: MCP fails → Native succeeds
- AI replan: Inject failure → Verify recovery

## 6. Security Considerations

- API keys stored in Tauri secure storage (keychain)
- Never export secrets in case bundles
- Mask sensitive patterns in logs (password, token, cookie)

## 7. Success Criteria

- [ ] Tauri app builds and launches on macOS
- [ ] Native Engine can navigate and interact with real websites
- [ ] Minimax API integration working for replanning
- [ ] AI Judge produces pass/fail verdicts
- [ ] Full end-to-end flow: Create → Record → Replay → Judge

---

*Next: Implementation plan to be created via writing-plans skill*
