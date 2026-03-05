# Node-Free Runtime Bundling Design (macOS + Windows)

## Background

Current runtime setup depends on system-level `node/npm/npx` to install and run Playwright at first use. This blocks true out-of-box experience and introduces environment drift across user machines.

Product goal for this iteration:
- Support macOS and Windows simultaneously.
- End users must not preinstall Node.
- First launch can perform setup, but must provide visible progress.
- Package size can increase to reduce first-run downloads.

## Scope

In scope:
- Bundle runtime assets with app package for each platform.
- Replace system Node dependency with app-managed runtime.
- Add visible setup progress and retry.
- Keep existing record/replay workflows compatible.

Out of scope:
- Linux support.
- Full MCP runtime completion.
- New replay strategy changes unrelated to runtime provisioning.

## Requirements

Functional requirements:
1. App can run record/replay on clean machine without preinstalled Node.
2. First-run runtime initialization emits progress events.
3. Initialization supports retry and resumable phases.
4. If bundled assets are corrupted/missing, fallback to online repair path.
5. Same UX and behavior across macOS and Windows.

Non-functional requirements:
1. Deterministic runtime versioning and integrity checks.
2. Safe updates and idempotent setup.
3. No blocking UI while initialization runs.
4. Minimal disruption to existing command interfaces.

## Proposed Architecture

### High-level model

Introduce a Rust-side `RuntimeManager` as single owner of runtime lifecycle:
- Locate runtime home under app data directory.
- Compare bundled manifest version against local installed manifest.
- Initialize runtime from bundled archives.
- Verify hash/permissions/executability.
- Emit progress and status events.

All record/replay entry points call `ensure_ready()` before launching automation.

### Runtime assets strategy

Per-platform package includes:
- Embedded Node runtime archive.
- Embedded Playwright package archive.
- Embedded Chromium archive.
- Manifest file (`version`, `asset list`, `sha256`, `platform`, `arch`).

Packaging rules:
- macOS artifact includes only mac assets.
- Windows artifact includes only windows assets.
- Do not mix both platforms in one installer.

### Runtime install phases and progress

Phases with weights:
- `prepare` (5%)
- `extract_node` (20%)
- `extract_playwright` (25%)
- `extract_browser` (35%)
- `verify` (10%)
- `finalize` (5%)

Progress event shape:
```json
{
  "phase": "extract_browser",
  "percent": 67,
  "message": "Preparing browser runtime",
  "detail": "chromium-win64.zip"
}
```

Completion event:
- `runtime-install-complete`

Failure event:
- `runtime-install-failed` with retryable metadata.

### Failure handling and retry

- Persist `last_phase`, `last_error`, and partial marker.
- Retry resumes at failed phase when possible.
- If integrity check fails on bundled assets, switch to online repair mode.
- Online repair mode uses same progress channel and phases.

### Command behavior changes

Current commands in `tools.rs` and `runner.rs` call system `node/npm/npx`.

Target behavior:
- `install_runtime_dependencies` => `ensure_ready` orchestration.
- `check_runtime_dependencies` => check managed runtime state.
- runner execution resolves bundled `node` path explicitly.
- no hard dependency on global PATH Node tools.

## Data Flow

1. Frontend boot calls runtime status command.
2. If not ready, frontend starts install command and subscribes to progress events.
3. Backend performs phase-based setup and emits progress.
4. Frontend renders progress bar and phase text.
5. On success, frontend unlocks record/replay actions.
6. On failure, frontend shows retry action and last error.

## UX Design

Settings page runtime panel includes:
- Current runtime status (ready/not ready/installing/error).
- Progress bar (0-100%).
- Current phase + detail text.
- Last error summary if failed.
- Retry button.

Optional:
- Show local runtime version and bundled target version.

## Security and Integrity

- Verify all bundled assets with manifest hashes.
- Use atomic marker for successful install (`runtime.lock` / installed manifest file).
- Enforce executable permissions for Node binaries (mac).
- Reject mismatched platform assets.

## Testing Strategy

Unit tests:
- Manifest parser and hash verification.
- Phase progression and weighted percent calculation.
- Resume logic from `last_phase`.

Integration tests:
- Fresh machine initialization success path.
- Corrupted bundled asset => online repair fallback.
- Interrupted install => retry resumes and completes.

Manual smoke tests:
- macOS clean machine with no Node: install + record + replay.
- Windows clean machine with no Node: install + record + replay.

Regression:
- Existing case CRUD/import/export/report generation remains functional.

## Rollout Plan

Phase 1:
- Implement RuntimeManager and wire command layer.
- Add frontend progress UI.
- Validate in dev builds.

Phase 2:
- Integrate platform-specific bundled runtime assets in packaging.
- Produce macOS and Windows installers.
- Run clean-machine smoke validation.

Phase 3:
- Enable online repair fallback.
- Add telemetry/logging for runtime setup failures.

## Risks and Mitigations

Risk: installer size growth.
- Mitigation: platform-specific assets only; optional compressed archives.

Risk: Windows path/permission edge cases.
- Mitigation: canonical path handling + integration tests on target OS.

Risk: runtime asset corruption during distribution.
- Mitigation: strict hash checks + online repair fallback.

## Success Criteria

1. On machines without Node, app can complete setup and run record/replay.
2. User sees accurate progress and actionable retry on failure.
3. No manual CLI dependency setup is required for end users.
4. macOS and Windows installers both pass smoke tests.
