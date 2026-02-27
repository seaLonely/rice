# Playwright 集成实施计划

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 将 Playwright 完全集成到桌面应用中，实现浏览器录制和回放功能

**Architecture:** 使用 Tauri Commands 调用 Node.js Runner 进程，通过 child_process spawn 执行 npm 命令，stdout JSON 解析传输日志到前端

**Tech Stack:** Tauri (Rust), React, Node.js, Playwright, SQLite

---

## Task 1: 创建 Runner CLI 入口

**Files:**
- Create: `packages/runner/src/cli.ts`

**Step 1: 创建 CLI 入口文件**

```typescript
#!/usr/bin/env node

import { parseArgs } from "util";

const commands = {
  record: "启动录制模式",
  replay: "启动回放模式",
} as const;

async function main() {
  const { positionals, values } = parseArgs({
    options: {
      command: { type: "string", short: "c" },
      caseId: { type: "string" },
      url: { type: "string" },
      goal: { type: "string" },
      steps: { type: "string" },
    },
    allowPositionals: true,
    strict: true,
  });

  const [command] = positionals;

  switch (command) {
    case "record":
      console.log(JSON.stringify({ type: "started", mode: "record" }));
      break;
    case "replay":
      console.log(JSON.stringify({ type: "started", mode: "replay" }));
      break;
    default:
      console.error("Unknown command");
      process.exit(1);
  }
}

main();
```

**Step 2: 更新 package.json 添加 bin**

在 `packages/runner/package.json` 添加:

```json
"bin": {
  "ai-runner": "./src/cli.ts"
},
"type": "module",
```

**Step 3: 测试 CLI**

```bash
cd packages/runner
node src/cli.ts record --caseId test --url https://example.com
```

预期输出: `{"type":"started","mode":"record"}`

---

## Task 2: 实现 Rust Runner 进程管理

**Files:**
- Modify: `apps/desktop/src-tauri/src/commands/runner.rs` (新建)
- Modify: `apps/desktop/src-tauri/src/main.rs`
- Modify: `apps/desktop/src-tauri/Cargo.toml`

**Step 1: 添加依赖到 Cargo.toml**

```toml
[dependencies]
tauri = { version = "2", features = ["shell-open", "process"] }
serde = { version = "1", features = ["derive"] }
serde_json = "1"
tokio = { version = "1", features = ["process", "io-util", "rt-multi-thread"] }
```

**Step 2: 创建 runner.rs**

```rust
use serde::{Deserialize, Serialize};
use std::process::Stdio;
use tauri::command;
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Command;

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct RunnerLog {
    pub log_type: String,
    pub level: String,
    pub message: String,
    pub timestamp: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct RunnerResult {
    pub success: bool,
    pub message: String,
}

#[command]
pub async fn start_recording(case_id: String, url: String, goal: String) -> Result<RunnerResult, String> {
    let mut cmd = Command::new("node");
    cmd.args(&["packages/runner/src/cli.ts", "record"])
       .arg("--caseId")
       .arg(&case_id)
       .arg("--url")
       .arg(&url)
       .arg("--goal")
       .arg(&goal)
       .stdout(Stdio::piped())
       .stderr(Stdio::piped());

    let mut child = cmd.spawn().map_err(|e| e.to_string())?;

    // 读取输出
    if let Some(stdout) = child.stdout.take() {
        let mut reader = BufReader::new(stdout).lines();
        while let Ok(Some(line)) = reader.next_line().await {
            println!("Runner: {}", line);
        }
    }

    Ok(RunnerResult { success: true, message: "Recording started".to_string() })
}

#[command]
pub async fn start_replay(case_id: String, steps_json: String) -> Result<RunnerResult, String> {
    let mut cmd = Command::new("node");
    cmd.args(&["packages/runner/src/cli.ts", "replay"])
       .arg("--caseId")
       .arg(&case_id)
       .arg("--steps")
       .arg(&steps_json)
       .stdout(Stdio::piped());

    let mut child = cmd.spawn().map_err(|e| e.to_string())?;

    if let Some(stdout) = child.stdout.take() {
        let mut reader = BufReader::new(stdout).lines();
        while let Ok(Some(line)) = reader.next_line().await {
            println!("Runner: {}", line);
        }
    }

    Ok(RunnerResult { success: true, message: "Replay started".to_string() })
}

#[command]
pub fn stop_runner() -> Result<RunnerResult, String> {
    // 实现进程终止逻辑
    Ok(RunnerResult { success: true, message: "Runner stopped".to_string() })
}
```

**Step 3: 更新 main.rs**

```rust
mod db;
mod commands;
mod runner;

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            commands::cases::create_case,
            commands::runs::create_run,
            runner::start_recording,
            runner::start_replay,
            runner::stop_runner,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
```

---

## Task 3: 前端集成 Runner

**Files:**
- Modify: `apps/desktop/src/features/record/RecorderPanel.tsx`
- Modify: `apps/desktop/src/features/replay/ReplayPanel.tsx`
- Modify: `apps/desktop/src/features/console/ConsolePanel.tsx`

**Step 1: 更新 ReplayPanel.tsx 调用 Tauri 命令**

```typescript
import { invoke } from "@tauri-apps/api/tauri";

export function ReplayPanel({ caseId, goal }: ReplayPanelProps) {
  const [isRunning, setIsRunning] = useState(false);

  const handleStartReplay = async () => {
    setIsRunning(true);
    addLog("正在启动回放...", "info");

    try {
      const result = await invoke("start_replay", {
        caseId: currentCase?.caseId,
        stepsJson: JSON.stringify(steps),
      });

      if (result.success) {
        addLog("回放已启动", "success");
      }
    } catch (error) {
      addLog(`启动失败: ${error}`, "error");
    }

    setIsRunning(false);
  };
}
```

**Step 2: 添加日志监听**

在 `ConsolePanel.tsx` 中添加事件监听:

```typescript
// 监听 Tauri 事件
useEffect(() => {
  const unlisten = await listen("runner-log", (event) => {
    const log = event.payload as ConsoleLog;
    addLog(log.level, log.message, log.source);
  });

  return () => {
    unlisten();
  };
}, []);
```

---

## Task 4: 实现完整的 Playwright 录制

**Files:**
- Modify: `packages/runner/src/cli.ts`

**Step 1: 实现录制模式**

```typescript
async function recordMode(options: { caseId: string; url: string; goal: string }) {
  const { chromium } = await import("playwright");

  const browser = await chromium.launch({
    headless: false,
    args: ["--start-maximized"],
  });

  const page = await browser.newPage();
  await page.goto(options.url);

  // 监听 DOM 事件
  const steps: any[] = [];

  page.on("console", (msg) => {
    const log = {
      type: "log",
      level: msg.type(),
      message: msg.text(),
      timestamp: new Date().toISOString(),
    };
    console.log(JSON.stringify(log));
  });

  // 监听点击事件
  page.on("click", async (data) => {
    // 记录点击步骤
    const step = {
      action: "click",
      target: {
        candidates: [{ type: "css", value: data.target().selector }],
      },
    };
    steps.push(step);
    console.log(JSON.stringify({ type: "step", action: "click", step }));
  });

  console.log(JSON.stringify({ type: "ready", mode: "recording" }));

  // 等待用户操作
  await new Promise(() => setTimeout(() => {}, 999999));
}
```

**Step 2: 实现回放模式**

```typescript
async function replayMode(options: { caseId: string; steps: any[] }) {
  const { NativeEngine } = await import("./engines/nativeEngine");

  const engine = new NativeEngine();
  await engine.initialize();

  for (const step of options.steps) {
    const result = await engine.run(step);

    console.log(JSON.stringify({
      type: "step_result",
      success: result.success,
      error: result.error,
    }));

    if (!result.success) {
      console.log(JSON.stringify({
        type: "error",
        message: `步骤执行失败: ${result.error}`,
      }));
      break;
    }
  }

  await engine.close();
}
```

---

## Task 5: 测试完整流程

**Step 1: 构建并运行**

```bash
# 构建
npm run tauri build

# 运行应用
open apps/desktop/src-tauri/target/release/bundle/macos/AI\ Playwright\ Recorder.app
```

**Step 2: 测试流程**

1. 创建用例 (URL: https://example.com, 目标: 查看首页)
2. 点击"录制" → 应该启动浏览器
3. 在浏览器中操作
4. 停止录制
5. 点击"回放" → 应该重新执行步骤
6. 查看控制台日志

---

## 实施顺序

1. Task 1: 创建 Runner CLI 入口
2. Task 2: 实现 Rust Runner 进程管理
3. Task 3: 前端集成 Runner
4. Task 4: 实现完整 Playwright 录制/回放
5. Task 5: 测试完整流程

---

**Plan complete and saved to `docs/plans/2026-02-25-playwright-integration.md`. Two execution options:**

**1. Subagent-Driven (this session)** - I dispatch fresh subagent per task, review between tasks, fast iteration

**2. Parallel Session (separate)** - Open new session with executing-plans, batch execution with checkpoints

**Which approach?**
