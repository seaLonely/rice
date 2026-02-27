# AI Playwright Recorder MVP Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Build a generic desktop automation tool that records manual browser flows and replays them with AI goal-driven recovery using Playwright MCP first, then native Playwright fallback.

**Architecture:** Use `Tauri + React` for desktop UI and local OS integration. Run a Node-based Playwright runner process behind Tauri commands, with an orchestrator that executes Step Graph nodes, applies engine fallback, and requests AI replans/judgment via cloud model APIs.

**Tech Stack:** Tauri (Rust), React + TypeScript + Vite, Playwright, Playwright MCP, Vitest, SQLite (`rusqlite` or `sqlx`), Zod, cloud LLM API.

---

**Skill references:** `@test-driven-development`, `@systematic-debugging`, `@verification-before-completion`.

## Prerequisites

- Initialize git for this workspace before execution (`git init`) so commit steps can run.
- Install toolchain:
  - Node.js 20+
  - pnpm 9+
  - Rust stable
  - Tauri prerequisites for macOS
- Use a dedicated worktree if repository workflow is already established.

### Task 1: Bootstrap Desktop Workspace and Test Harness

**Files:**
- Create: `package.json`
- Create: `pnpm-workspace.yaml`
- Create: `apps/desktop/package.json`
- Create: `apps/desktop/vite.config.ts`
- Create: `apps/desktop/src/main.tsx`
- Create: `apps/desktop/src/App.tsx`
- Create: `apps/desktop/src-tauri/Cargo.toml`
- Create: `apps/desktop/src-tauri/src/main.rs`
- Test: `apps/desktop/src/App.test.tsx`

**Step 1: Write the failing test**

```tsx
import { render, screen } from "@testing-library/react";
import App from "./App";

test("renders app shell title", () => {
  render(<App />);
  expect(screen.getByText("AI Playwright Recorder")).toBeInTheDocument();
});
```

**Step 2: Run test to verify it fails**

Run: `pnpm --filter @app/desktop test -- App.test.tsx`  
Expected: FAIL with missing app setup and/or missing test config.

**Step 3: Write minimal implementation**

```tsx
export default function App() {
  return <h1>AI Playwright Recorder</h1>;
}
```

**Step 4: Run test to verify it passes**

Run: `pnpm --filter @app/desktop test -- App.test.tsx`  
Expected: PASS (1 test).

**Step 5: Commit**

```bash
git add package.json pnpm-workspace.yaml apps/desktop
git commit -m "chore: scaffold tauri-react desktop workspace"
```

### Task 2: Define Step Graph Schema and Validation

**Files:**
- Create: `packages/core/package.json`
- Create: `packages/core/src/types/stepGraph.ts`
- Create: `packages/core/src/types/index.ts`
- Test: `packages/core/test/stepGraph.spec.ts`

**Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { parseStepGraph } from "../src/types/stepGraph";

describe("StepGraph parser", () => {
  it("accepts a valid graph", () => {
    const parsed = parseStepGraph({
      case_id: "case_1",
      version: 1,
      start_url: "https://m.f6car.com/",
      goal: "login and open dashboard",
      nodes: [{ node_id: "n1", action: "navigate", next: [] }],
      metadata: { browser: "chrome", tags: [] },
    });
    expect(parsed.case_id).toBe("case_1");
  });
});
```

**Step 2: Run test to verify it fails**

Run: `pnpm --filter @pkg/core test -- stepGraph.spec.ts`  
Expected: FAIL with `parseStepGraph` not found.

**Step 3: Write minimal implementation**

```ts
import { z } from "zod";

const NodeSchema = z.object({
  node_id: z.string(),
  action: z.enum(["navigate", "click", "type", "select", "wait", "assert_hint"]),
  next: z.array(z.string()),
});

const StepGraphSchema = z.object({
  case_id: z.string(),
  version: z.number().int().positive(),
  start_url: z.string().url(),
  goal: z.string().min(1),
  nodes: z.array(NodeSchema),
  metadata: z.object({
    browser: z.literal("chrome"),
    tags: z.array(z.string()),
  }),
});

export function parseStepGraph(input: unknown) {
  return StepGraphSchema.parse(input);
}
```

**Step 4: Run test to verify it passes**

Run: `pnpm --filter @pkg/core test -- stepGraph.spec.ts`  
Expected: PASS.

**Step 5: Commit**

```bash
git add packages/core
git commit -m "feat(core): add step graph schema and parser"
```

### Task 3: Implement Engine Contract and MCP-to-Native Fallback

**Files:**
- Create: `packages/runner/package.json`
- Create: `packages/runner/src/engines/types.ts`
- Create: `packages/runner/src/engines/mcpEngine.ts`
- Create: `packages/runner/src/engines/nativeEngine.ts`
- Create: `packages/runner/src/orchestrator/executeNode.ts`
- Test: `packages/runner/test/fallback.spec.ts`

**Step 1: Write the failing test**

```ts
import { describe, expect, it, vi } from "vitest";
import { executeNodeWithFallback } from "../src/orchestrator/executeNode";

describe("engine fallback", () => {
  it("falls back to native when mcp fails", async () => {
    const mcp = { run: vi.fn().mockRejectedValue(new Error("mcp down")) };
    const native = { run: vi.fn().mockResolvedValue({ ok: true }) };
    const result = await executeNodeWithFallback({ mcp, native }, { node_id: "n1" });
    expect(result.engine).toBe("native");
    expect(native.run).toHaveBeenCalled();
  });
});
```

**Step 2: Run test to verify it fails**

Run: `pnpm --filter @pkg/runner test -- fallback.spec.ts`  
Expected: FAIL with missing orchestrator function.

**Step 3: Write minimal implementation**

```ts
export async function executeNodeWithFallback(
  engines: { mcp: { run: (n: any) => Promise<any> }; native: { run: (n: any) => Promise<any> } },
  node: any
) {
  try {
    const res = await engines.mcp.run(node);
    return { engine: "mcp", ...res };
  } catch {
    const res = await engines.native.run(node);
    return { engine: "native", ...res };
  }
}
```

**Step 4: Run test to verify it passes**

Run: `pnpm --filter @pkg/runner test -- fallback.spec.ts`  
Expected: PASS.

**Step 5: Commit**

```bash
git add packages/runner
git commit -m "feat(runner): add mcp-native fallback execution"
```

### Task 4: Add AI Replan Hook for Step Failure Recovery

**Files:**
- Create: `packages/runner/src/ai/planner.ts`
- Modify: `packages/runner/src/orchestrator/executeNode.ts`
- Test: `packages/runner/test/replan.spec.ts`

**Step 1: Write the failing test**

```ts
import { describe, expect, it, vi } from "vitest";
import { runWithRecovery } from "../src/orchestrator/executeNode";

describe("ai replan", () => {
  it("requests replan after both engines fail", async () => {
    const planner = { replan: vi.fn().mockResolvedValue([{ node_id: "n_fix" }]) };
    const engines = {
      mcp: { run: vi.fn().mockRejectedValue(new Error("fail")) },
      native: { run: vi.fn().mockRejectedValue(new Error("fail")) },
    };
    const out = await runWithRecovery({ engines, planner, goal: "finish checkout", node: { node_id: "n1" } });
    expect(planner.replan).toHaveBeenCalled();
    expect(out.detour[0].node_id).toBe("n_fix");
  });
});
```

**Step 2: Run test to verify it fails**

Run: `pnpm --filter @pkg/runner test -- replan.spec.ts`  
Expected: FAIL with missing `runWithRecovery`.

**Step 3: Write minimal implementation**

```ts
export async function runWithRecovery({ engines, planner, goal, node }: any) {
  try {
    const first = await engines.mcp.run(node);
    return { engine: "mcp", result: first, detour: [] };
  } catch {}
  try {
    const second = await engines.native.run(node);
    return { engine: "native", result: second, detour: [] };
  } catch {}
  const detour = await planner.replan({ goal, failedNode: node });
  return { engine: "ai", result: null, detour };
}
```

**Step 4: Run test to verify it passes**

Run: `pnpm --filter @pkg/runner test -- replan.spec.ts`  
Expected: PASS.

**Step 5: Commit**

```bash
git add packages/runner
git commit -m "feat(runner): trigger ai replanning after dual-engine failure"
```

### Task 5: Implement AI Goal-Based Final Judge

**Files:**
- Create: `packages/runner/src/ai/judge.ts`
- Test: `packages/runner/test/judge.spec.ts`

**Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { buildJudgePrompt } from "../src/ai/judge";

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
});
```

**Step 2: Run test to verify it fails**

Run: `pnpm --filter @pkg/runner test -- judge.spec.ts`  
Expected: FAIL with missing function.

**Step 3: Write minimal implementation**

```ts
export function buildJudgePrompt(input: { goal: string; finalUrl: string; signals: string[] }) {
  return [
    "You are a test run judge.",
    `Goal: ${input.goal}`,
    `Final URL: ${input.finalUrl}`,
    `Signals: ${input.signals.join(", ")}`,
    "Return JSON: { verdict: 'pass'|'fail', reason: string, confidence: number }",
  ].join("\n");
}
```

**Step 4: Run test to verify it passes**

Run: `pnpm --filter @pkg/runner test -- judge.spec.ts`  
Expected: PASS.

**Step 5: Commit**

```bash
git add packages/runner
git commit -m "feat(runner): add goal-based ai judge prompt builder"
```

### Task 6: Build Local Persistence (SQLite + Artifact Files)

**Files:**
- Create: `apps/desktop/src-tauri/src/db/schema.sql`
- Create: `apps/desktop/src-tauri/src/db/repository.rs`
- Create: `apps/desktop/src-tauri/src/db/mod.rs`
- Test: `apps/desktop/src-tauri/src/db/repository_tests.rs`

**Step 1: Write the failing test**

```rust
#[test]
fn inserts_and_reads_case_metadata() {
    let repo = TestRepo::new();
    repo.insert_case("case_1", "https://m.f6car.com/", "login").unwrap();
    let row = repo.get_case("case_1").unwrap();
    assert_eq!(row.goal, "login");
}
```

**Step 2: Run test to verify it fails**

Run: `cd apps/desktop/src-tauri && cargo test db::repository_tests -- --nocapture`  
Expected: FAIL with missing repo API.

**Step 3: Write minimal implementation**

```rust
pub fn insert_case(&self, id: &str, url: &str, goal: &str) -> Result<()> {
    self.conn.execute(
        "INSERT INTO cases(id, start_url, goal) VALUES (?1, ?2, ?3)",
        (id, url, goal),
    )?;
    Ok(())
}
```

**Step 4: Run test to verify it passes**

Run: `cd apps/desktop/src-tauri && cargo test db::repository_tests -- --nocapture`  
Expected: PASS.

**Step 5: Commit**

```bash
git add apps/desktop/src-tauri/src/db
git commit -m "feat(tauri): add local sqlite repository for cases"
```

### Task 7: Expose Tauri Commands for Case and Run Management

**Files:**
- Create: `apps/desktop/src-tauri/src/commands/cases.rs`
- Create: `apps/desktop/src-tauri/src/commands/runs.rs`
- Modify: `apps/desktop/src-tauri/src/main.rs`
- Test: `apps/desktop/src-tauri/src/commands/commands_tests.rs`

**Step 1: Write the failing test**

```rust
#[test]
fn create_case_command_returns_id() {
    let out = create_case("https://m.f6car.com/".into(), "login flow".into()).unwrap();
    assert!(out.case_id.starts_with("case_"));
}
```

**Step 2: Run test to verify it fails**

Run: `cd apps/desktop/src-tauri && cargo test commands::commands_tests -- --nocapture`  
Expected: FAIL with unresolved command symbol.

**Step 3: Write minimal implementation**

```rust
#[tauri::command]
pub fn create_case(start_url: String, goal: String) -> Result<CreateCaseOutput, String> {
    let case_id = format!("case_{}", uuid::Uuid::new_v4().simple());
    Ok(CreateCaseOutput { case_id, start_url, goal })
}
```

**Step 4: Run test to verify it passes**

Run: `cd apps/desktop/src-tauri && cargo test commands::commands_tests -- --nocapture`  
Expected: PASS.

**Step 5: Commit**

```bash
git add apps/desktop/src-tauri/src/commands apps/desktop/src-tauri/src/main.rs
git commit -m "feat(tauri): add case/run command surface"
```

### Task 8: Implement React Screens for URL+Goal, Manual Record, One-Click Replay

**Files:**
- Create: `apps/desktop/src/features/cases/NewCaseForm.tsx`
- Create: `apps/desktop/src/features/record/RecorderPanel.tsx`
- Create: `apps/desktop/src/features/replay/ReplayPanel.tsx`
- Modify: `apps/desktop/src/App.tsx`
- Test: `apps/desktop/src/features/cases/NewCaseForm.test.tsx`

**Step 1: Write the failing test**

```tsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NewCaseForm } from "./NewCaseForm";

test("submits url and goal", async () => {
  const onSubmit = vi.fn();
  render(<NewCaseForm onSubmit={onSubmit} />);
  await userEvent.type(screen.getByLabelText("URL"), "https://m.f6car.com/");
  await userEvent.type(screen.getByLabelText("Goal"), "login and open dashboard");
  await userEvent.click(screen.getByRole("button", { name: "Create Case" }));
  expect(onSubmit).toHaveBeenCalled();
});
```

**Step 2: Run test to verify it fails**

Run: `pnpm --filter @app/desktop test -- NewCaseForm.test.tsx`  
Expected: FAIL with missing component.

**Step 3: Write minimal implementation**

```tsx
export function NewCaseForm({ onSubmit }: { onSubmit: (v: { url: string; goal: string }) => void }) {
  const [url, setUrl] = useState("");
  const [goal, setGoal] = useState("");
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSubmit({ url, goal }); }}>
      <label>URL<input value={url} onChange={(e) => setUrl(e.target.value)} /></label>
      <label>Goal<input value={goal} onChange={(e) => setGoal(e.target.value)} /></label>
      <button type="submit">Create Case</button>
    </form>
  );
}
```

**Step 4: Run test to verify it passes**

Run: `pnpm --filter @app/desktop test -- NewCaseForm.test.tsx`  
Expected: PASS.

**Step 5: Commit**

```bash
git add apps/desktop/src
git commit -m "feat(ui): add url-goal case creation and replay controls"
```

### Task 9: Add Import/Export Case Bundle Capability

**Files:**
- Create: `apps/desktop/src-tauri/src/commands/portability.rs`
- Create: `packages/core/src/portability/bundle.ts`
- Test: `packages/core/test/bundle.spec.ts`

**Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { packBundle, unpackBundle } from "../src/portability/bundle";

describe("bundle io", () => {
  it("round-trips without secrets", () => {
    const packed = packBundle({ case_id: "c1", goal: "login", secrets: ["token"] } as any);
    const out = unpackBundle(packed);
    expect(JSON.stringify(out)).not.toContain("token");
  });
});
```

**Step 2: Run test to verify it fails**

Run: `pnpm --filter @pkg/core test -- bundle.spec.ts`  
Expected: FAIL with missing portability functions.

**Step 3: Write minimal implementation**

```ts
export function packBundle(input: any) {
  const clone = { ...input };
  delete clone.secrets;
  return JSON.stringify({ version: 1, payload: clone });
}

export function unpackBundle(raw: string) {
  return JSON.parse(raw).payload;
}
```

**Step 4: Run test to verify it passes**

Run: `pnpm --filter @pkg/core test -- bundle.spec.ts`  
Expected: PASS.

**Step 5: Commit**

```bash
git add packages/core apps/desktop/src-tauri/src/commands/portability.rs
git commit -m "feat(portability): add local import-export case bundles"
```

### Task 10: End-to-End MVP Verification and Release Checklist

**Files:**
- Create: `tests/e2e/mvp-replay.spec.ts`
- Create: `scripts/verify-mvp.sh`
- Modify: `README.md`

**Step 1: Write the failing test**

```ts
import { test, expect } from "@playwright/test";

test("mvp flow: create case, replay, store run history", async ({ page }) => {
  await page.goto("http://localhost:1420");
  await page.getByLabel("URL").fill("https://m.f6car.com/");
  await page.getByLabel("Goal").fill("login and open dashboard");
  await page.getByRole("button", { name: "Create Case" }).click();
  await expect(page.getByText("Run History")).toBeVisible();
});
```

**Step 2: Run test to verify it fails**

Run: `pnpm playwright test tests/e2e/mvp-replay.spec.ts`  
Expected: FAIL until UI and command wiring is complete.

**Step 3: Write minimal implementation**

```bash
# scripts/verify-mvp.sh
pnpm -r test
cd apps/desktop/src-tauri && cargo test
pnpm playwright test tests/e2e/mvp-replay.spec.ts
```

**Step 4: Run test to verify it passes**

Run: `bash scripts/verify-mvp.sh`  
Expected: All unit/integration/e2e checks PASS.

**Step 5: Commit**

```bash
git add tests/e2e scripts/verify-mvp.sh README.md
git commit -m "test: add mvp e2e verification checklist"
```

## Final Verification Gate

Run all checks before any completion claim:

```bash
pnpm -r test
cd apps/desktop/src-tauri && cargo test
pnpm playwright test
```

Expected:
- zero failing tests
- fallback path covered by test logs
- AI judge output contains verdict + reason

## Handoff Notes

- Keep model provider config (`API key`, `base URL`, `model`) in local secure store only.
- Do not export secrets in case bundles.
- Track every AI replan event in run history for debugging and trust.
