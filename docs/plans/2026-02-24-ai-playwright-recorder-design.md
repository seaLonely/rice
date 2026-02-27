# AI Playwright Recorder (Tauri + React) Design

## 1. Context

This document defines the MVP design for a generic frontend automation desktop tool.

Business direction confirmed:
- Product form: standalone desktop app (`Tauri + React`)
- Test driver: `Playwright`
- Preferred protocol: `Playwright MCP`
- Fallback: native `Playwright API`
- Scope baseline: manual recording first, then AI replay
- Replay behavior: AI is allowed to deviate from recorded path if needed, as long as the final goal is achieved

Primary target example:
- URL: `https://m.f6car.com/`
- Browser: Chrome only (MVP)

This design is intentionally generic and should support arbitrary URLs, not a single hardcoded website.

## 2. Product Goals

### 2.1 Primary Goals
- Allow users to input any `URL + goal description`.
- Support human-driven recording of browser actions.
- Persist recordings as structured internal JSON (`Step Graph`).
- Enable one-click AI replay that can self-heal and re-plan.
- Keep execution history and AI decision traces locally.
- Support local import/export of test cases.

### 2.2 Non-Goals (MVP)
- Team cloud collaboration and shared remote case library.
- Multi-browser support beyond Chrome.
- Auto-generation of Playwright TypeScript test files.
- Full visual flowchart editor for complex branching graphs.

## 3. High-Level Architecture

## 3.1 Runtime Topology
- `Tauri Shell` hosts the desktop app and secure OS integrations.
- `React UI` handles project/case/run management and recording/replay controls.
- `Playwright Runner` executes browser actions with two engines:
  - Engine A: `Playwright MCP` (default)
  - Engine B: native `Playwright API` (automatic fallback)
- `AI Service Adapter` calls cloud LLM for:
  - step recovery planning
  - run-level pass/fail judgment from goal
- `Local Data Layer` stores metadata and artifacts:
  - SQLite for entities and indexes
  - filesystem for JSON graphs, screenshots, and run logs

## 3.2 Key Design Rule
Execution success is defined by **goal completion**, not strict replay of the exact original path.

## 4. Module Boundaries

## 4.1 Tauri Desktop Shell
Responsibilities:
- secure credential storage (API key, account secrets)
- file operations and export/import packaging
- process lifecycle for Playwright runner
- bridge commands between React UI and backend runtime

## 4.2 React UI
Core screens:
- Projects and cases list
- New case wizard (`URL + goal`)
- Recorder view (manual recording controls)
- Replay console (live steps, fallback events, AI planning events)
- History view (runs and evidence)

## 4.3 Recorder Service
Responsibilities:
- collect user actions (`navigate`, `click`, `type`, `select`, `wait`)
- normalize events into `Step Graph` nodes
- attach step context (URL/title/DOM summary/screenshot reference)

## 4.4 Execution Orchestrator
Responsibilities:
- replay graph nodes in sequence
- manage retry and timeout policy
- switch engine (`MCP -> native`) on failure
- call AI planner when failure remains unresolved
- continue execution with temporary planned path
- assemble final evidence for AI judge

## 4.5 Engine Adapters
`MCP Adapter`:
- connection health checks
- action invocation
- error mapping for retry/fallback decisions

`Native Playwright Adapter`:
- direct Playwright action execution
- same action contract as MCP adapter for seamless orchestration

## 4.6 AI Planner and AI Judge
Planner:
- input: goal, failed step context, current page state, completed trace
- output: next executable steps to regain goal trajectory

Judge:
- input: goal + final evidence (URL/content/state/trace)
- output: `pass/fail` + reason summary + confidence

## 4.7 Local Storage Layer
- SQLite tables: project, case, case_version, run, run_event
- files:
  - `recordings/<case>/<version>.json`
  - `artifacts/<run>/screenshots/*`
  - `artifacts/<run>/events.jsonl`

## 5. Data Model: Step Graph

## 5.1 Root Shape
```json
{
  "case_id": "case_001",
  "version": 1,
  "created_at": "2026-02-24T03:00:00Z",
  "start_url": "https://example.com",
  "goal": "Login and reach account dashboard",
  "nodes": [],
  "metadata": {
    "browser": "chrome",
    "author": "local-user",
    "tags": []
  }
}
```

## 5.2 Node Shape
```json
{
  "node_id": "n_001",
  "action": "click",
  "target": {
    "candidates": [
      {"type": "role", "value": "button[name='Login']"},
      {"type": "text", "value": "Login"},
      {"type": "css", "value": "button.login"}
    ]
  },
  "input": null,
  "expected_state_hint": {
    "url_contains": "/account",
    "text_contains": "Welcome"
  },
  "context": {
    "url": "https://example.com/home",
    "title": "Home",
    "dom_digest": "sha256:...",
    "screenshot_ref": "artifacts/ref.png"
  },
  "next": ["n_002"]
}
```

## 5.3 MVP Simplification
- Persist as graph schema from day one.
- Execute in linear mode initially (`next[0]`) unless AI injects detour steps.

## 6. Replay Flow

1. User starts replay for a selected case version.
2. Orchestrator executes each step with MCP adapter.
3. On failure:
   - retry with alternate selectors
   - if still failing, fallback to native Playwright adapter
4. If still failing, call AI planner and receive detour steps.
5. Continue until goal is achieved or termination limits are exceeded.
6. AI judge evaluates final state against goal and emits pass/fail.
7. Persist run record, events, and evidence for history browsing.

## 7. Failure Handling and Safety

## 7.1 Recovery Ladder
1. selector-level self-heal
2. engine fallback (`MCP -> native`)
3. AI re-plan from current state
4. run termination

## 7.2 Runtime Limits
- per-step timeout: configurable (default 15s)
- per-step retries: configurable (default 2)
- max AI replans per run: configurable (default 3)
- total run timeout: configurable (default 15m)

## 7.3 Error Classes
- Recoverable:
  - stale/missing selector
  - transient slow load
  - minor path divergence
- Non-recoverable:
  - repeated auth failure
  - persistent 5xx on critical pages
  - permission/blocked access

## 8. Security and Privacy

- Credentials and model keys are stored in OS credential storage, never in case JSON.
- Export package excludes secrets by default.
- Logs and run traces apply masking for sensitive patterns (password, token, phone).
- Provide one-click local cleanup for run artifacts and temp browser data.

## 9. Testing Strategy

## 9.1 Unit Tests
- graph schema validation
- selector fallback strategy
- error classification
- planner/judge response contract parsing

## 9.2 Integration Tests
- orchestrator fallback path (`MCP -> native`)
- planner insertion and continued replay
- persistence consistency (SQLite + file artifacts)
- import/export compatibility checks

## 9.3 End-to-End Tests
- create case from arbitrary URL + goal
- manual recording success
- AI replay with fallback and potential replan
- AI goal-based pass/fail output
- history run can be reviewed with evidence

## 10. MVP Acceptance Criteria

- User can create a case by entering any URL and a goal.
- Manual recording creates a valid Step Graph JSON.
- Replay starts with Playwright MCP by default.
- Engine fallback to native Playwright works automatically.
- AI replanning can continue execution after unrecoverable step failure.
- Final verdict is generated by AI against goal description.
- Local run history includes failure points and replan events.
- Import/export of case bundles works locally.
- Secrets never appear in exported case bundles.
- Chrome execution is stable for repeated core-flow runs.

## 11. Open Risks

- MCP behavior differences across versions may affect fallback timing.
- AI planner quality depends on prompt design and evidence completeness.
- Highly dynamic SPAs may require richer state capture than MVP provides.

## 12. Delivery Guidance

Implementation should proceed in small TDD tasks and keep strict separation between:
- recording model
- execution orchestration
- AI planning/judging
- persistence layer

The next artifact after this design is an execution-ready implementation plan.
