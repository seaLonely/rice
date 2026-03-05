use serde::{Deserialize, Serialize};
use std::fs::OpenOptions;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::{LazyLock, Mutex};
use std::sync::atomic::{AtomicU32, Ordering};
use tauri::{command, AppHandle, Emitter};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Command;

static RECORDING_PROCESS_ID: AtomicU32 = AtomicU32::new(0);
static RECORDED_STEPS: LazyLock<Mutex<Vec<RecordedStep>>> = LazyLock::new(|| Mutex::new(Vec::new()));
static RECORDED_CODE_FILE: LazyLock<Mutex<Option<PathBuf>>> = LazyLock::new(|| Mutex::new(None));

fn debug_log(message: &str) {
    if let Ok(mut file) = OpenOptions::new()
        .create(true)
        .append(true)
        .open("/tmp/runner_debug.log")
    {
        let _ = writeln!(file, "[{}] {}", chrono_lite_now(), message);
    }
    eprintln!("{}", message);
}

fn chrono_lite_now() -> String {
    use std::time::{SystemTime, UNIX_EPOCH};
    let duration = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default();
    let secs = duration.as_secs();
    let hours = (secs / 3600) % 24;
    let mins = (secs / 60) % 60;
    let secs = secs % 60;
    format!("{:02}:{:02}:{:02}", hours, mins, secs)
}

fn parse_node_major(version_output: &str) -> Option<u32> {
    let trimmed = version_output.trim();
    let normalized = trimmed.strip_prefix('v').unwrap_or(trimmed);
    normalized.split('.').next()?.parse::<u32>().ok()
}

fn get_runtime_dir() -> PathBuf {
    let home = std::env::var("HOME").unwrap_or_else(|_| ".".to_string());
    PathBuf::from(home).join(".rice").join("runtime")
}

fn ensure_runtime_workspace() -> Result<PathBuf, String> {
    let runtime_dir = get_runtime_dir();
    std::fs::create_dir_all(&runtime_dir)
        .map_err(|e| format!("创建运行时目录失败: {}", e))?;

    let package_json = runtime_dir.join("package.json");
    if !package_json.exists() {
        let content = r#"{
  "name": "rice-runtime",
  "private": true,
  "version": "0.0.1",
  "description": "runtime dependencies for rice"
}"#;
        std::fs::write(&package_json, content)
            .map_err(|e| format!("初始化运行时 package.json 失败: {}", e))?;
    }

    Ok(runtime_dir)
}

fn ensure_playwright_installed(runtime_dir: &Path) -> Result<(), String> {
    let playwright_dir = runtime_dir.join("node_modules").join("playwright");
    let pw_test_dir = runtime_dir
        .join("node_modules")
        .join("@playwright")
        .join("test");
    if !playwright_dir.exists() || !pw_test_dir.exists() {
        return Err("未检测到 Playwright 运行依赖，请先到设置页点击“一键安装依赖”。".to_string());
    }
    Ok(())
}

fn ensure_node_compatible() -> Result<(), String> {
    use std::process::Command as StdCommand;

    let output = StdCommand::new("node")
        .arg("--version")
        .output()
        .map_err(|e| format!("无法执行 node --version: {}", e))?;

    if !output.status.success() {
        return Err("Node.js 不可用，无法启动 Playwright 录制。".to_string());
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    let version_major = parse_node_major(&stdout).ok_or_else(|| {
        format!("无法解析 Node.js 版本: {}", stdout.trim())
    })?;

    if version_major < 18 {
        return Err(format!(
            "当前 Node.js 版本为 {}（{}），Playwright 录制要求 Node.js >= 18。请升级 Node.js 后重试。",
            version_major,
            stdout.trim()
        ));
    }

    Ok(())
}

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

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct RecordedStep {
    pub node_id: String,
    pub action: String,
    pub selector: Option<String>,
    pub input: Option<String>,
    #[serde(default)]
    pub timestamp: String,
}

#[command]
pub async fn start_recording(
    app: AppHandle,
    case_id: String,
    url: String,
    _goal: String
) -> Result<RunnerResult, String> {
    debug_log("[DEBUG] Starting recording command...");
    ensure_node_compatible()?;
    let runtime_dir = ensure_runtime_workspace()?;
    ensure_playwright_installed(&runtime_dir)?;
    if let Ok(mut recorded_steps) = RECORDED_STEPS.lock() {
        recorded_steps.clear();
    }
    if let Ok(mut code_file) = RECORDED_CODE_FILE.lock() {
        *code_file = None;
    }

    let code_path = std::env::temp_dir().join(format!("rice_codegen_{}.spec.ts", case_id));
    let _ = std::fs::remove_file(&code_path);
    if let Ok(mut code_file) = RECORDED_CODE_FILE.lock() {
        *code_file = Some(code_path.clone());
    }

    let mut cmd = Command::new("npx");
    cmd.args(&[
        "playwright",
        "codegen",
        "--target",
        "playwright-test",
        "--output",
        &code_path.to_string_lossy(),
        &url,
    ])
    .current_dir(&runtime_dir)
    .stdout(Stdio::piped())
    .stderr(Stdio::piped());

    debug_log("[DEBUG] Spawning process...");

    let mut child = match cmd.spawn() {
        Ok(c) => {
            debug_log("[DEBUG] Process spawned successfully");
            // Store process ID for later termination
            RECORDING_PROCESS_ID.store(c.id().unwrap_or(0), Ordering::SeqCst);
            c
        }
        Err(e) => {
            debug_log(&format!("[DEBUG] Failed to spawn: {}", e));
            return Err(format!("Failed to spawn process: {}", e));
        }
    };

    let _ = app.emit(
        "recording-status",
        serde_json::json!({
            "type": "log",
            "level": "info",
            "message": "Playwright codegen 已启动，请在浏览器中操作，停止后将保存原始录制代码。"
        }),
    );

    // Clone app handle for the async task
    let app_clone = app.clone();

    // Read stdout in background and emit status logs
    if let Some(stdout) = child.stdout.take() {
        tokio::spawn(async move {
            let mut reader = BufReader::new(stdout).lines();
            while let Ok(Some(line)) = reader.next_line().await {
                debug_log(&format!("[Runner stdout]: {}", line));
                if !line.trim().is_empty() {
                    let _ = app_clone.emit(
                        "recording-status",
                        serde_json::json!({
                            "type": "log",
                            "level": "info",
                            "message": line
                        }),
                    );
                }
            }
        });
    }

    // Also read stderr
    if let Some(stderr) = child.stderr.take() {
        let app_clone = app.clone();
        tokio::spawn(async move {
            let mut reader = BufReader::new(stderr).lines();
            while let Ok(Some(line)) = reader.next_line().await {
                debug_log(&format!("[Runner stderr]: {}", line));
                if !line.trim().is_empty() {
                    let _ = app_clone.emit(
                        "recording-status",
                        serde_json::json!({
                            "type": "log",
                            "level": "info",
                            "message": line
                        }),
                    );
                }
            }
        });
    }

    debug_log("[DEBUG] Command completed");

    Ok(RunnerResult { success: true, message: "Recording started".to_string() })
}

#[command]
pub async fn start_replay(
    app: AppHandle,
    case_id: String,
    steps_json: String,
    goal: Option<String>,
) -> Result<RunnerResult, String> {
    debug_log("[DEBUG] Starting replay command...");
    ensure_node_compatible()?;
    let runtime_dir = ensure_runtime_workspace()?;
    ensure_playwright_installed(&runtime_dir)?;

    let script_path = runtime_dir.join(format!("rice_replay_{}.cjs", case_id));
    let script_content = r#"
const { chromium } = require('playwright');

function emit(payload) {
  console.log(JSON.stringify(payload));
}

async function run() {
  const steps = JSON.parse(process.env.RICE_STEPS_JSON || "[]");
  emit({ type: "log", level: "info", message: "正在启动浏览器..." });

  const browser = await chromium.launch({ headless: false });
  const page = await browser.newPage();
  let errors = 0;

  for (let i = 0; i < steps.length; i++) {
    const step = steps[i] || {};
    emit({ type: "step_executing", stepIndex: i + 1, action: step.action || "unknown" });
    try {
      const selector = step.selector;
      switch (step.action) {
        case "navigate":
          await page.goto(selector || step.input || "", { waitUntil: "domcontentloaded" });
          break;
        case "click":
          if (selector) await page.click(selector, { timeout: 5000 });
          break;
        case "type":
          if (selector) await page.fill(selector, step.input || "");
          break;
        case "press_enter":
          if (selector) {
            await page.focus(selector);
            await page.keyboard.press("Enter");
          }
          break;
        default:
          throw new Error(`unsupported action: ${step.action}`);
      }
      emit({ type: "step_success", stepIndex: i + 1, action: step.action || "unknown" });
    } catch (error) {
      errors += 1;
      emit({
        type: "step_error",
        stepIndex: i + 1,
        action: step.action || "unknown",
        error: error?.message || String(error),
      });
      break;
    }
  }

  if (process.env.RICE_GOAL) {
    emit({
      type: "log",
      level: "info",
      message: `目标: ${process.env.RICE_GOAL}`,
    });
  }

  emit({ type: "complete", errors });
  await browser.close();
}

run().catch((error) => {
  emit({
    type: "log",
    level: "error",
    message: `回放异常: ${error?.message || String(error)}`,
  });
  emit({ type: "complete", errors: 1 });
  process.exit(1);
});
"#;

    std::fs::write(&script_path, script_content)
        .map_err(|e| format!("write replay script failed: {}", e))?;

    let mut cmd = Command::new("node");
    cmd.arg(script_path.to_string_lossy().to_string())
        .current_dir(&runtime_dir)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    cmd.env("RICE_CASE_ID", case_id.clone());
    cmd.env("RICE_STEPS_JSON", steps_json.clone());
    if let Some(g) = goal {
        cmd.env("RICE_GOAL", g);
    }

    let mut child = match cmd.spawn() {
        Ok(c) => {
            RECORDING_PROCESS_ID.store(c.id().unwrap_or(0), Ordering::SeqCst);
            c
        }
        Err(e) => {
            debug_log(&format!("[DEBUG] Failed to spawn: {}", e));
            return Err(format!("Failed to spawn process: {}", e));
        }
    };

    // Clone app handle for the async task
    let app_clone = app.clone();

    // Read stdout and emit events
    if let Some(stdout) = child.stdout.take() {
        tokio::spawn(async move {
            let mut reader = BufReader::new(stdout).lines();
            while let Ok(Some(line)) = reader.next_line().await {
                debug_log(&format!("[Runner stdout]: {}", line));

                // Try to parse as JSON and emit event
                if let Ok(json_value) = serde_json::from_str::<serde_json::Value>(&line) {
                    if let Some(msg_type) = json_value.get("type").and_then(|v| v.as_str()) {
                        match msg_type {
                            "step_executing" | "step_success" | "step_error" => {
                                let _ = app_clone.emit("replay-step", &json_value);
                            }
                            "ai_verdict" => {
                                let _ = app_clone.emit("replay-verdict", &json_value);
                            }
                            "complete" => {
                                let _ = app_clone.emit("replay-complete", &json_value);
                            }
                            "log" => {
                                let _ = app_clone.emit("replay-log", &json_value);
                            }
                            _ => {}
                        }
                    }
                }
            }
        });
    }

    // Read stderr
    if let Some(stderr) = child.stderr.take() {
        tokio::spawn(async move {
            let mut reader = BufReader::new(stderr).lines();
            while let Ok(Some(line)) = reader.next_line().await {
                debug_log(&format!("[Runner stderr]: {}", line));
            }
        });
    }

    Ok(RunnerResult { success: true, message: "Replay started".to_string() })
}

#[command]
pub fn stop_runner() -> Result<RunnerResult, String> {
    // Kill the recording process if running
    let pid = RECORDING_PROCESS_ID.load(Ordering::SeqCst);
    if pid > 0 {
        #[cfg(unix)]
        {
            use std::process::Command as StdCommand;
            let _ = StdCommand::new("kill")
                .arg("-15")  // SIGTERM
                .arg(pid.to_string())
                .output();
        }
        RECORDING_PROCESS_ID.store(0, Ordering::SeqCst);
        debug_log(&format!("[DEBUG] Terminated process {}", pid));
    }
    Ok(RunnerResult { success: true, message: "Runner stopped".to_string() })
}

#[command]
pub fn get_recorded_steps() -> Result<Vec<RecordedStep>, String> {
    RECORDED_STEPS
        .lock()
        .map(|steps| steps.clone())
        .map_err(|_| "Failed to read recorded steps".to_string())
}

#[command]
pub fn get_recorded_playwright_code() -> Result<Option<String>, String> {
    let path_opt = RECORDED_CODE_FILE
        .lock()
        .map_err(|_| "Failed to read recorded code path".to_string())?
        .clone();

    let Some(path) = path_opt else {
        return Ok(None);
    };

    if !path.exists() {
        return Ok(None);
    }

    let content = std::fs::read_to_string(path)
        .map_err(|e| format!("Failed to read recorded code file: {}", e))?;
    let trimmed = content.trim();
    if trimmed.is_empty() {
        Ok(None)
    } else {
        Ok(Some(content))
    }
}

#[cfg(test)]
mod tests {
    use super::parse_node_major;

    #[test]
    fn parse_node_major_from_version_string() {
        assert_eq!(parse_node_major("v20.10.0"), Some(20));
        assert_eq!(parse_node_major("v18.0.0\n"), Some(18));
        assert_eq!(parse_node_major("16.20.2"), Some(16));
        assert_eq!(parse_node_major("not-a-version"), None);
    }
}
