use serde::{Deserialize, Serialize};
use std::path::PathBuf;

#[derive(Debug, Serialize, Deserialize)]
pub struct InstallDependenciesOutput {
    pub success: bool,
    pub message: String,
    pub logs: Vec<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct RuntimeDependencyStatusOutput {
    pub installed: bool,
    pub message: String,
    pub runtime_dir: String,
    pub node_version: Option<String>,
    pub playwright_version: Option<String>,
}

fn normalize_command_output(output: &std::process::Output) -> Vec<String> {
    let mut lines = Vec::new();

    let stdout = String::from_utf8_lossy(&output.stdout);
    for line in stdout.lines() {
        let trimmed = line.trim();
        if !trimmed.is_empty() {
            lines.push(trimmed.to_string());
        }
    }

    let stderr = String::from_utf8_lossy(&output.stderr);
    for line in stderr.lines() {
        let trimmed = line.trim();
        if !trimmed.is_empty() {
            lines.push(trimmed.to_string());
        }
    }

    lines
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

fn run_osascript(script: &str) -> Result<Option<String>, String> {
    let output = std::process::Command::new("osascript")
        .arg("-e")
        .arg(script)
        .output()
        .map_err(|e| format!("执行文件选择器失败: {}", e))?;

    if !output.status.success() {
        return Ok(None);
    }

    let text = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if text.is_empty() {
        Ok(None)
    } else {
        Ok(Some(text))
    }
}

fn install_runtime_dependencies_inner(update: bool) -> Result<InstallDependenciesOutput, String> {
    let mut logs = Vec::new();
    let runtime_dir = ensure_runtime_workspace()?;

    let node_version = std::process::Command::new("node")
        .arg("--version")
        .output()
        .map_err(|e| format!("无法执行 node --version: {}", e))?;

    if !node_version.status.success() {
        return Err("Node.js 不可用，请先安装 Node.js >= 18。".to_string());
    }

    logs.extend(normalize_command_output(&node_version));

    let npm_version = std::process::Command::new("npm")
        .arg("--version")
        .output()
        .map_err(|e| format!("无法执行 npm --version: {}", e))?;
    if !npm_version.status.success() {
        return Err("npm 不可用，请先安装 npm。".to_string());
    }
    logs.extend(normalize_command_output(&npm_version));

    let package_args = if update {
        vec![
            "install",
            "--no-audit",
            "--no-fund",
            "--save-dev",
            "playwright@latest",
            "@playwright/test@latest",
        ]
    } else {
        vec![
            "install",
            "--no-audit",
            "--no-fund",
            "--save-dev",
            "playwright",
            "@playwright/test",
        ]
    };

    let install_packages = std::process::Command::new("npm")
        .args(package_args)
        .current_dir(&runtime_dir)
        .output()
        .map_err(|e| format!("安装运行时 npm 包失败: {}", e))?;
    logs.extend(normalize_command_output(&install_packages));
    if !install_packages.status.success() {
        return Err(format!(
            "安装 Playwright npm 包失败（退出码 {:?}）",
            install_packages.status.code()
        ));
    }

    let install_output = std::process::Command::new("npx")
        .args(["--yes", "playwright", "install", "chromium"])
        .current_dir(&runtime_dir)
        .output()
        .map_err(|e| format!("执行 playwright 安装失败: {}", e))?;

    logs.extend(normalize_command_output(&install_output));

    if !install_output.status.success() {
        return Err(format!(
            "Playwright 依赖安装失败（退出码 {:?}）",
            install_output.status.code()
        ));
    }

    Ok(InstallDependenciesOutput {
        success: true,
        message: format!(
            "{}完成：Playwright Chromium 已准备就绪（运行目录: {}）",
            if update { "依赖更新" } else { "依赖安装" },
            runtime_dir.to_string_lossy()
        ),
        logs,
    })
}

#[tauri::command]
pub async fn install_runtime_dependencies() -> Result<InstallDependenciesOutput, String> {
    tokio::task::spawn_blocking(|| install_runtime_dependencies_inner(false))
        .await
        .map_err(|e| format!("依赖安装任务异常: {}", e))?
}

#[tauri::command]
pub async fn update_runtime_dependencies() -> Result<InstallDependenciesOutput, String> {
    tokio::task::spawn_blocking(|| install_runtime_dependencies_inner(true))
    .await
    .map_err(|e| format!("依赖安装任务异常: {}", e))?
}

#[tauri::command]
pub fn check_runtime_dependencies() -> Result<RuntimeDependencyStatusOutput, String> {
    let runtime_dir = ensure_runtime_workspace()?;
    let runtime_dir_str = runtime_dir.to_string_lossy().to_string();

    let node_version_output = std::process::Command::new("node").arg("--version").output();
    let node_version = node_version_output
        .ok()
        .filter(|output| output.status.success())
        .map(|output| String::from_utf8_lossy(&output.stdout).trim().to_string())
        .filter(|value| !value.is_empty());

    let pw_test_dir = runtime_dir.join("node_modules").join("@playwright").join("test");
    if !pw_test_dir.exists() {
        return Ok(RuntimeDependencyStatusOutput {
            installed: false,
            message: "未检测到 Playwright 依赖，请点击“安装依赖”完成初始化。".to_string(),
            runtime_dir: runtime_dir_str,
            node_version,
            playwright_version: None,
        });
    }

    let version_output = std::process::Command::new("npx")
        .args(["playwright", "--version"])
        .current_dir(&runtime_dir)
        .output()
        .ok();
    let playwright_version = version_output
        .filter(|output| output.status.success())
        .map(|output| String::from_utf8_lossy(&output.stdout).trim().to_string())
        .filter(|value| !value.is_empty());

    Ok(RuntimeDependencyStatusOutput {
        installed: true,
        message: "运行依赖已安装，可直接录制/回放。".to_string(),
        runtime_dir: runtime_dir_str,
        node_version,
        playwright_version,
    })
}

#[tauri::command]
pub fn pick_import_file_path() -> Result<Option<String>, String> {
    #[cfg(target_os = "macos")]
    {
        return run_osascript(
            r#"POSIX path of (choose file with prompt "选择要导入的用例 JSON 文件")"#,
        );
    }

    #[allow(unreachable_code)]
    Err("当前平台暂不支持原生文件选择器".to_string())
}

#[tauri::command]
pub fn pick_export_file_path() -> Result<Option<String>, String> {
    #[cfg(target_os = "macos")]
    {
        return run_osascript(
            r#"POSIX path of (choose file name with prompt "选择用例导出路径" default name "rice-cases-export.json")"#,
        );
    }

    #[allow(unreachable_code)]
    Err("当前平台暂不支持原生文件选择器".to_string())
}
