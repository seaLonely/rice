# Rice

A macOS desktop automation tool that records manual browser flows and replays them with AI goal-driven recovery.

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

- Node.js 20+ (使用 fnm: `fnm use 20`)
- pnpm 9+ (用于安装依赖)
- npm 9+ (用于运行脚本，可选)

### 快速启动

```bash
# 1. 设置 Node.js 版本
fnm use 20

# 2. 安装依赖 (使用 pnpm)
pnpm install

# 3. 启动前端开发服务器 (使用 npm)
npm run dev
# 访问 http://localhost:1420
```

### 运行测试

```bash
# 运行所有测试
npm test
```

### 构建 Tauri 桌面应用

```bash
# 需要安装 Rust: curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
npm run tauri
```

### 使用启动脚本

```bash
bash scripts/start-npm.sh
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
