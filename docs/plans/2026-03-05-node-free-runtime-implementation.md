# Node-Free Runtime Bundling Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Deliver a packaged runtime for macOS + Windows so end users can run record/replay without preinstalled Node, with first-run progress UI and retry.

**Architecture:** Add a Rust `RuntimeManager` that installs/verifies bundled runtime assets and emits progress events; rewire existing runtime/tool commands and runner execution to use managed runtime paths; expose progress/status in React settings UI.

**Tech Stack:** Tauri v2 (Rust), React + TypeScript, Playwright runtime assets, SQLite settings.

---

### Task 1: Introduce runtime manager module and state model

**Files:**
- Create: `/Users/cherish/Documents/up/rice/apps/desktop/src-tauri/src/runtime_manager.rs`
- Modify: `/Users/cherish/Documents/up/rice/apps/desktop/src-tauri/src/main.rs`

**Step 1: Write failing Rust tests for manifest/state helpers**
- Add tests for:
  - manifest parse and platform validation
  - weighted progress aggregation
  - install state transitions (`NotReady -> Installing -> Ready`, failure path)

**Step 2: Run test to verify it fails**
Run: `cargo test runtime_manager --manifest-path apps/desktop/src-tauri/Cargo.toml`
Expected: FAIL due to missing module/types.

**Step 3: Write minimal runtime manager implementation**
- Implement:
  - `RuntimeManifest`
  - `RuntimeInstallPhase`
  - `RuntimeInstallState`
  - `RuntimeManager::check_status()`
  - `RuntimeManager::ensure_ready_with_progress()`
  - helper for weighted percent calculation.

**Step 4: Register module in main**
- Add `mod runtime_manager;` and wire shared access pattern if needed.

**Step 5: Run tests to verify pass**
Run: `cargo test runtime_manager --manifest-path apps/desktop/src-tauri/Cargo.toml`
Expected: PASS.

**Step 6: Commit**
```bash
git add apps/desktop/src-tauri/src/runtime_manager.rs apps/desktop/src-tauri/src/main.rs
git commit -m "feat(runtime): add runtime manager core model and phase state"
```

### Task 2: Rewire tools commands to managed runtime lifecycle

**Files:**
- Modify: `/Users/cherish/Documents/up/rice/apps/desktop/src-tauri/src/commands/tools.rs`
- Modify: `/Users/cherish/Documents/up/rice/apps/desktop/src-tauri/src/main.rs`

**Step 1: Write failing command-layer tests for runtime status/install flow**
- Cover:
  - `check_runtime_dependencies` returns managed runtime status.
  - `install_runtime_dependencies` emits progress and final success.
  - failure returns retryable metadata.

**Step 2: Run test to verify it fails**
Run: `cargo test commands::tools --manifest-path apps/desktop/src-tauri/Cargo.toml`
Expected: FAIL due to legacy npm-based behavior.

**Step 3: Replace npm installation logic**
- Remove direct `npm/npx` install path as primary flow.
- Delegate to `RuntimeManager::ensure_ready_with_progress()`.
- Keep fallback online repair path but through runtime manager abstraction.

**Step 4: Add/adjust Tauri commands/events contract**
- Ensure frontend can consume:
  - status payload
  - progress events
  - complete/failure events.

**Step 5: Run tests to verify pass**
Run: `cargo test commands::tools --manifest-path apps/desktop/src-tauri/Cargo.toml`
Expected: PASS.

**Step 6: Commit**
```bash
git add apps/desktop/src-tauri/src/commands/tools.rs apps/desktop/src-tauri/src/main.rs
git commit -m "feat(runtime): migrate tools commands to managed runtime lifecycle"
```

### Task 3: Rewire runner to use bundled runtime node path

**Files:**
- Modify: `/Users/cherish/Documents/up/rice/apps/desktop/src-tauri/src/runner.rs`
- Modify: `/Users/cherish/Documents/up/rice/apps/desktop/src-tauri/src/runtime_manager.rs`

**Step 1: Write failing tests for node binary resolution and guard checks**
- Validate platform-specific node path generation.
- Validate start_recording/start_replay blocks when runtime not ready.

**Step 2: Run test to verify it fails**
Run: `cargo test runner --manifest-path apps/desktop/src-tauri/Cargo.toml`
Expected: FAIL due to legacy PATH-based node checks.

**Step 3: Implement runtime-bound execution**
- Replace system `node` compatibility checks with runtime-manager checks.
- Resolve bundled node binary path and use it in spawned commands.
- Keep log emission behavior unchanged for UI compatibility.

**Step 4: Run tests to verify pass**
Run: `cargo test runner --manifest-path apps/desktop/src-tauri/Cargo.toml`
Expected: PASS.

**Step 5: Commit**
```bash
git add apps/desktop/src-tauri/src/runner.rs apps/desktop/src-tauri/src/runtime_manager.rs
git commit -m "feat(runtime): run recorder and replay via bundled node runtime"
```

### Task 4: Add frontend runtime progress UI and retry flow

**Files:**
- Modify: `/Users/cherish/Documents/up/rice/apps/desktop/src/App.tsx`
- Modify: `/Users/cherish/Documents/up/rice/apps/desktop/src/styles.css`
- Optionally create: `/Users/cherish/Documents/up/rice/apps/desktop/src/features/settings/RuntimePanel.tsx`

**Step 1: Write failing frontend tests for progress rendering**
- Add tests for:
  - install in progress shows percentage + phase
  - failure state shows retry
  - success state shows ready.

**Step 2: Run test to verify it fails**
Run: `pnpm --filter @app/desktop test -- --run`
Expected: FAIL because UI state/event wiring does not exist.

**Step 3: Implement progress event subscription and state model**
- Listen for:
  - `runtime-install-progress`
  - `runtime-install-complete`
  - `runtime-install-failed`
- Show progress bar and stage message in settings tab.
- Add retry button that triggers install command.

**Step 4: Implement persistent status refresh behavior**
- On mount and after retry, call status command.
- Keep UX stable across tab switches.

**Step 5: Run tests to verify pass**
Run: `pnpm --filter @app/desktop test -- --run`
Expected: PASS.

**Step 6: Commit**
```bash
git add apps/desktop/src/App.tsx apps/desktop/src/styles.css apps/desktop/src/features/settings/RuntimePanel.tsx apps/desktop/src/**/*.test.tsx
git commit -m "feat(ui): add runtime install progress and retry UX"
```

### Task 5: Package bundled runtime assets for macOS and Windows

**Files:**
- Modify: `/Users/cherish/Documents/up/rice/apps/desktop/src-tauri/tauri.conf.json`
- Modify: `/Users/cherish/Documents/up/rice/apps/desktop/src-tauri/Cargo.toml`
- Create: `/Users/cherish/Documents/up/rice/apps/desktop/src-tauri/resources/runtime/manifest.json`
- Create: `/Users/cherish/Documents/up/rice/apps/desktop/src-tauri/resources/runtime/<platform-assets>`
- Optionally create build helper scripts under `/Users/cherish/Documents/up/rice/scripts/`

**Step 1: Add failing packaging verification script/test**
- Validate required runtime resources exist per platform build.

**Step 2: Run verification to fail**
Run: `bash scripts/verify-runtime-assets.sh`
Expected: FAIL because resources not yet present.

**Step 3: Add resources and include in Tauri bundle**
- Configure Tauri resources mapping.
- Include platform-specific archives only in corresponding CI/build job.
- Ensure manifest + hashes are packaged.

**Step 4: Run verification to pass**
Run: `bash scripts/verify-runtime-assets.sh`
Expected: PASS.

**Step 5: Commit**
```bash
git add apps/desktop/src-tauri/tauri.conf.json apps/desktop/src-tauri/Cargo.toml apps/desktop/src-tauri/resources/runtime scripts/verify-runtime-assets.sh
git commit -m "build(runtime): bundle platform runtime assets for mac and windows"
```

### Task 6: Cross-platform file dialog parity and runtime UX polish

**Files:**
- Modify: `/Users/cherish/Documents/up/rice/apps/desktop/src-tauri/src/commands/tools.rs`
- Modify: `/Users/cherish/Documents/up/rice/apps/desktop/src/App.tsx`

**Step 1: Write failing tests for Windows-compatible file picker paths**
- Add tests for import/export picker commands on both platforms.

**Step 2: Run test to verify fail**
Run: `cargo test tools::pick_ --manifest-path apps/desktop/src-tauri/Cargo.toml`
Expected: FAIL due to macOS-only behavior.

**Step 3: Replace mac-only osascript picker with Tauri dialog abstraction**
- Use cross-platform dialog API to support macOS and Windows.

**Step 4: Verify tests pass**
Run: `cargo test tools::pick_ --manifest-path apps/desktop/src-tauri/Cargo.toml`
Expected: PASS.

**Step 5: Commit**
```bash
git add apps/desktop/src-tauri/src/commands/tools.rs apps/desktop/src/App.tsx
git commit -m "feat(platform): make import/export file picker cross-platform"
```

### Task 7: End-to-end verification and release checklist

**Files:**
- Modify: `/Users/cherish/Documents/up/rice/scripts/verify-mvp.sh`
- Create: `/Users/cherish/Documents/up/rice/scripts/verify-runtime-e2e.sh`
- Modify: `/Users/cherish/Documents/up/rice/docs/manual.md`
- Modify: `/Users/cherish/Documents/up/rice/README.md`

**Step 1: Add verification scripts for clean-machine runtime bootstrap**
- Script must validate no system Node assumption for end-user runtime path.

**Step 2: Execute verification suite**
Run:
- `pnpm -r test`
- `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml`
- `bash scripts/verify-runtime-e2e.sh`
Expected: all PASS.

**Step 3: Update user docs**
- Document first-run initialization behavior and progress UI.
- Document retry/fallback behavior.

**Step 4: Commit**
```bash
git add scripts/verify-mvp.sh scripts/verify-runtime-e2e.sh README.md docs/manual.md
git commit -m "docs(release): add node-free runtime verification and user guidance"
```

### Task 8: Build and smoke test installers on both platforms

**Files:**
- No code changes expected (artifacts and CI pipeline outputs)

**Step 1: Build macOS installer**
Run: `npm run tauri -w @app/desktop`
Expected: dmg/app generated with runtime assets.

**Step 2: Build Windows installer**
Run on Windows runner: `npm run tauri -w @app/desktop`
Expected: msi/exe generated with runtime assets.

**Step 3: Perform clean-machine smoke tests**
- macOS and Windows VMs with no Node installed.
- Verify first launch setup progress, completion, record/replay success.

**Step 4: Final release commit/tag (if required by workflow)**
```bash
git add .
git commit -m "release: node-free bundled runtime for macos and windows"
```

