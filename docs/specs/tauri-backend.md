# Tauri Backend Specification

## Overview

The Tauri backend provides the desktop shell with SQLite database storage and IPC communication with the Node.js runner.

## Architecture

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

## Database Schema

### Tables

#### cases

```sql
CREATE TABLE cases (
  id TEXT PRIMARY KEY,
  start_url TEXT NOT NULL,
  goal TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
```

#### case_versions

```sql
CREATE TABLE case_versions (
  case_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  step_graph_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (case_id, version),
  FOREIGN KEY (case_id) REFERENCES cases(id)
);
```

#### runs

```sql
CREATE TABLE runs (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL,
  case_version INTEGER NOT NULL,
  status TEXT NOT NULL,
  verdict TEXT,
  reason TEXT,
  started_at TEXT NOT NULL,
  completed_at TEXT,
  FOREIGN KEY (case_id) REFERENCES cases(id)
);
```

#### run_events

```sql
CREATE TABLE run_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  event_data TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (run_id) REFERENCES runs(id)
);
```

## Repository Interface

```rust
pub struct Repository {
    conn: Connection,
}

impl Repository {
    pub fn new(db_path: &Path) -> Result<Self>;

    pub fn insert_case(&self, id: &str, url: &str, goal: &str) -> Result<()>;
    pub fn get_case(&self, id: &str) -> Result<Option<CaseRow>>;

    pub fn insert_case_version(&self, case_id: &str, version: i64, step_graph_json: &str) -> Result<()>;
    pub fn get_case_version(&self, case_id: &str, version: i64) -> Result<Option<String>>;

    pub fn insert_run(&self, id: &str, case_id: &str, case_version: i64, status: &str) -> Result<()>;
    pub fn update_run_verdict(&self, id: &str, verdict: &str, reason: &str, completed_at: &str) -> Result<()>;

    pub fn insert_run_event(&self, run_id: &str, event_type: &str, event_data: &str) -> Result<()>;
}
```

## Tauri Commands

### Case Commands

```rust
#[tauri::command]
pub fn create_case(start_url: String, goal: String) -> Result<CreateCaseOutput, String> {
    let case_id = format!("case_{}", uuid::Uuid::new_v4().simple());
    Ok(CreateCaseOutput { case_id, start_url, goal })
}

#[tauri::command]
pub fn get_case(case_id: String) -> Result<GetCaseOutput, String> {
    // Implementation
}
```

### Run Commands

```rust
#[tauri::command]
pub fn create_run(case_id: String, case_version: i64) -> Result<CreateRunOutput, String> {
    let run_id = format!("run_{}", uuid::Uuid::new_v4().simple());
    Ok(CreateRunOutput {
        run_id,
        case_id,
        case_version,
        status: "running".to_string(),
    })
}

#[tauri::command]
pub fn update_run_verdict(run_id: String, verdict: String, reason: String) -> Result<(), String> {
    // Implementation
}
```

## IPC Protocol

### Tauri → Node.js (stdin)

```json
{
  "type": "start_run",
  "payload": {
    "run_id": "run_xxx",
    "step_graph": {
      "case_id": "case_001",
      "version": 1,
      "start_url": "https://example.com",
      "goal": "Login and reach dashboard",
      "nodes": [...]
    }
  }
}
```

### Node.js → Tauri (stdout)

```json
{
  "type": "step_completed",
  "payload": {
    "run_id": "run_xxx",
    "node_id": "n_001",
    "success": true,
    "engine": "native",
    "page_state": {
      "url": "https://example.com/login",
      "title": "Login"
    }
  }
}
```

### Event Types

| Event | Direction | Description |
|-------|-----------|-------------|
| `start_run` | Tauri → Runner | Start test execution |
| `step_completed` | Runner → Tauri | Step finished |
| `step_failed` | Runner → Tauri | Step failed |
| `run_completed` | Runner → Tauri | Run finished with verdict |
| `run_error` | Runner → Tauri | Run encountered error |

## React Frontend Integration

### Frontend → Tauri

```typescript
import { invoke } from '@tauri-apps/api/tauri';

// Create case
const newCase = await invoke<CreateCaseOutput>('create_case', {
  startUrl: 'https://example.com',
  goal: 'Login flow'
});

// Start run
const run = await invoke<CreateRunOutput>('create_run', {
  caseId: newCase.case_id,
  caseVersion: 1
});
```

---

*Last updated: 2026-02-24*
