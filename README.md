# AI Playwright Recorder

A desktop automation tool that records manual browser flows and replays them with AI goal-driven recovery.

## Tech Stack

- **Desktop Shell**: Tauri (Rust)
- **Frontend**: React + TypeScript + Vite
- **Test Engine**: Playwright (MCP first, native fallback)
- **AI**: Cloud LLM API for replanning and judgment
- **Storage**: SQLite (rusqlite) + file artifacts

## Features

- Create test cases from any URL + goal description
- Manual recording of browser actions
- AI-driven replay with self-healing capabilities
- Engine fallback: MCP → Native Playwright → AI replan
- Local import/export of test case bundles
- Run history with AI verdict and evidence

## Getting Started

### Prerequisites

- Node.js 20+
- pnpm 9+
- Rust stable (for Tauri build)

### Installation

```bash
# Install dependencies
pnpm install

# Run dev server (frontend only)
pnpm dev

# Run tests
pnpm test

# Run MVP verification
bash scripts/verify-mvp.sh
```

## Project Structure

```
apps/
  desktop/           # Tauri + React desktop app
packages/
  core/              # Shared types and utilities
  runner/            # Playwright execution engine
tests/
  e2e/               # End-to-end tests
```

## Architecture

### Step Graph

Test cases are stored as a Step Graph:

```json
{
  "case_id": "case_001",
  "version": 1,
  "start_url": "https://example.com",
  "goal": "Login and reach dashboard",
  "nodes": [
    {
      "node_id": "n_001",
      "action": "click",
      "target": { "candidates": [...] },
      "next": ["n_002"]
    }
  ]
}
```

### Replay Flow

1. Execute steps using Playwright MCP
2. On failure, fallback to native Playwright
3. If both fail, request AI replan
4. Continue execution with detour steps
5. AI judge evaluates goal completion

## MVP Acceptance Criteria

- [x] Create case from URL + goal
- [x] Manual recording creates valid Step Graph
- [x] Replay with MCP engine
- [x] Engine fallback (MCP → Native)
- [x] AI replanning after dual-engine failure
- [x] AI goal-based judgment
- [x] Local run history
- [x] Import/export case bundles
- [x] Secrets excluded from exports

## Phase 2 Features (Completed)

- [x] Native Playwright Engine with full browser automation
- [x] Minimax LLM Provider integration
- [x] AI Planner for step recovery
- [x] AI Judge for goal-based verdicts
- [x] Tauri SQLite backend
- [x] 41 passing tests (Node.js + Rust)

## Configuration

### Minimax API Key

Create a `.env` file in the runner package:

```
MINIMAX_API_KEY=sk-your-api-key-here
MINIMAX_BASE_URL=https://api.minimaxi.chat/v1
MINIMAX_MODEL=abab6.5s-chat
```

## License

MIT
