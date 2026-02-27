use serde::{Deserialize, Serialize};
use std::fs::OpenOptions;
use std::io::Write;
use std::process::Stdio;
use std::sync::{LazyLock, Mutex};
use std::sync::atomic::{AtomicU32, Ordering};
use tauri::{command, AppHandle, Emitter};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Command;

static RECORDING_PROCESS_ID: AtomicU32 = AtomicU32::new(0);
static RECORDED_STEPS: LazyLock<Mutex<Vec<RecordedStep>>> = LazyLock::new(|| Mutex::new(Vec::new()));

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
    goal: String
) -> Result<RunnerResult, String> {
    debug_log("[DEBUG] Starting recording command...");
    ensure_node_compatible()?;
    if let Ok(mut recorded_steps) = RECORDED_STEPS.lock() {
        recorded_steps.clear();
    }

    // Use hardcoded project root for development
    // In production, this should be configurable or relative to app location
    let project_root = "/Users/cherish/Documents/up/rice";

    debug_log(&format!("[DEBUG] Project root: {}", project_root));

    let cli_path = format!("{}/packages/runner/src/cli.ts", project_root);
    debug_log(&format!("[DEBUG] CLI path: {}", cli_path));

    let mut cmd = Command::new("npx");
    cmd.args(&[
        "tsx",
        &cli_path,
        "record",
        "--caseId", &case_id,
        "--url", &url,
        "--goal", &goal,
    ])
    .current_dir(project_root)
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

    // Clone app handle for the async task
    let app_clone = app.clone();

    // Read stdout in background and emit events
    if let Some(stdout) = child.stdout.take() {
        tokio::spawn(async move {
            let mut reader = BufReader::new(stdout).lines();
            while let Ok(Some(line)) = reader.next_line().await {
                debug_log(&format!("[Runner stdout]: {}", line));

                // Try to parse as JSON and emit event
                if let Ok(json_value) = serde_json::from_str::<serde_json::Value>(&line) {
                    if let Some(msg_type) = json_value.get("type").and_then(|v| v.as_str()) {
                        match msg_type {
                            "step" => {
                                // Emit step event to frontend
                                let step = RecordedStep {
                                    node_id: json_value.get("node_id")
                                        .and_then(|v| v.as_str())
                                        .unwrap_or(&format!("step_{}", chrono_lite_now()))
                                        .to_string(),
                                    action: json_value.get("action")
                                        .and_then(|v| v.as_str())
                                        .unwrap_or("unknown")
                                        .to_string(),
                                    selector: json_value.get("selector")
                                        .and_then(|v| v.as_str())
                                        .map(|s| s.to_string()),
                                    input: json_value.get("input")
                                        .and_then(|v| v.as_str())
                                        .map(|s| s.to_string()),
                                    timestamp: json_value.get("timestamp")
                                        .and_then(|v| v.as_str())
                                        .unwrap_or(&chrono_lite_now())
                                        .to_string(),
                                };

                                if let Ok(mut recorded_steps) = RECORDED_STEPS.lock() {
                                    recorded_steps.push(step.clone());
                                }

                                let _ = app_clone.emit("recording-step", &step);
                            }
                            "ready" | "log" => {
                                // Emit status event
                                let _ = app_clone.emit("recording-status", &json_value);
                            }
                            _ => {}
                        }
                    }
                }
            }
        });
    }

    // Also read stderr
    if let Some(stderr) = child.stderr.take() {
        tokio::spawn(async move {
            let mut reader = BufReader::new(stderr).lines();
            while let Ok(Some(line)) = reader.next_line().await {
                debug_log(&format!("[Runner stderr]: {}", line));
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

    let project_root = "/Users/cherish/Documents/up/rice";
    let cli_path = format!("{}/packages/runner/src/cli.ts", project_root);
    debug_log(&format!("[DEBUG] CLI path: {}", cli_path));

    let mut args = vec![
        "tsx".to_string(),
        cli_path,
        "replay".to_string(),
        "--caseId".to_string(),
        case_id.clone(),
        "--steps".to_string(),
        steps_json.clone(),
    ];

    // Add goal if provided
    if let Some(ref g) = goal {
        args.push("--goal".to_string());
        args.push(g.clone());
    }

    // Set up environment variables for AI Judge
    let mut cmd = Command::new("npx");
    cmd.args(&args)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    // Pass environment variables
    if let Ok(api_key) = std::env::var("MINIMAX_API_KEY") {
        cmd.env("MINIMAX_API_KEY", api_key);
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
