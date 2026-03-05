# Runner Engine Specification

## Overview

The Runner package provides execution engines for running Step Graph test cases against browsers.

## Engine Interface

All engines implement the `Engine` interface:

```typescript
interface Engine {
  name: string;
  run(node: Node): Promise<EngineResult>;
  initialize?(): Promise<void>;
  close?(): Promise<void>;
}

interface EngineResult {
  success: boolean;
  error?: string;
  data?: unknown;
}
```

## MCP Engine

The MCP Engine uses the Playwright MCP (Model Context Protocol) server for browser automation.

### Implementation

```typescript
class MCPEngine implements Engine {
  name = 'mcp';

  async run(node: Node): Promise<EngineResult> {
    // Delegate to MCP server via stdio
    const response = await this.mcpClient.call('playwright', {
      method: node.action,
      params: this.toMcpParams(node),
    });
    return { success: true, data: response };
  }
}
```

### Limitations

- Requires MCP server to be running
- Limited error recovery capabilities
- No direct browser access

## Native Engine

The Native Engine directly uses Playwright's API for browser automation.

### Implementation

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

  async close(): Promise<void> {
    await this.browser.close();
  }
}
```

### Action Handlers

#### Navigate

```typescript
async function navigate(node: Node): Promise<EngineResult> {
  const url = node.input || node.target?.candidates?.[0]?.value;
  await this.page.goto(url, { waitUntil: 'networkidle' });
  return { success: true };
}
```

#### Click

```typescript
async function click(node: Node): Promise<EngineResult> {
  const selector = await this.findBestSelector(node.target?.candidates || []);
  await this.page.click(selector, { timeout: 5000 });
  return { success: true, data: { selector } };
}
```

#### Type

```typescript
async function type(node: Node): Promise<EngineResult> {
  const selector = await this.findBestSelector(node.target?.candidates || []);
  await this.page.fill(selector, node.input || '');
  return { success: true };
}
```

#### Wait

```typescript
async function wait(node: Node): Promise<EngineResult> {
  const timeout = parseInt(node.input || '1000', 10);
  await this.page.waitForTimeout(timeout);
  return { success: true };
}
```

## Selector Strategy

### Conversion Table

| Candidate Type | Playwright Selector |
|----------------|---------------------|
| `role` | `[role="..."]` or `getByRole(...)` |
| `text` | `:has-text("...")` or `getByText(...)` |
| `css` | Direct passthrough |
| `xpath` | `$xpath(selector)` |

### Best Selector Finding

```typescript
async function findBestSelector(candidates: SelectorCandidate[]): Promise<string> {
  for (const candidate of candidates) {
    try {
      const selector = toPlaywrightSelector(candidate);
      const exists = await this.page.$(selector);
      if (exists) return selector;
    } catch {
      continue;
    }
  }
  throw new Error('No matching selector found');
}
```

## Fallback Mechanism

The orchestrator implements automatic fallback:

```typescript
async function executeNodeWithFallback(engines: Engines, node: Node) {
  // Try MCP first
  try {
    const result = await engines.mcp.run(node);
    return { engine: 'mcp', success: result.success };
  } catch (error) {
    console.log(`MCP failed, falling back to native`);
  }

  // Fallback to Native
  try {
    const result = await engines.native.run(node);
    return { engine: 'native', success: result.success };
  } catch (error) {
    return { engine: 'none', success: false, error: error.message };
  }
}
```

### Fallback Chain

```
1. MCP Engine (primary)
   ↓ (failure)
2. Native Engine (fallback)
   ↓ (failure)
3. Return error (triggers AI replan)
```

## Page State Capture

```typescript
async function capturePageState(): Promise<PageState> {
  return {
    url: this.page.url(),
    title: await this.page.title(),
    content: await this.page.content(),
    screenshot: await this.page.screenshot({ type: 'png', encoding: 'base64' })
  };
}
```

## Error Recovery

| Error Type | Recovery Strategy |
|------------|-------------------|
| StaleElement | Retry with new selector |
| Timeout | Page reload, then retry |
| Navigation | Wait for load, then continue |
| Auth failure | Terminate (non-recoverable) |
| Network | Retry 2x, then escalate |

---

*Last updated: 2026-02-24*
