use crate::db::Repository;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::process::Command;

#[derive(Debug, Serialize, Deserialize)]
pub struct CreateCaseOutput {
    pub case_id: String,
    pub start_url: String,
    pub goal: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct GetCaseOutput {
    pub case_id: String,
    pub start_url: String,
    pub goal: String,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct CaseListItem {
    pub case_id: String,
    pub start_url: String,
    pub goal: String,
    pub created_at: String,
    pub updated_at: String,
    pub latest_version: i64,
    pub tags: Vec<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct TagListItem {
    pub id: i64,
    pub name: String,
    pub is_system: bool,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct SaveStepsInput {
    #[serde(alias = "caseId")]
    pub case_id: String,
    #[serde(alias = "startUrl")]
    pub start_url: String,
    pub goal: String,
    #[serde(alias = "stepsJson")]
    pub steps_json: String,
    #[serde(alias = "playwrightCode", default)]
    pub playwright_code: Option<String>,
    #[serde(default)]
    pub tags: Vec<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct SaveStepsOutput {
    pub success: bool,
    pub case_id: String,
    pub version: i64,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct GenerateReportOutput {
    pub success: bool,
    pub message: String,
    pub report_path: Option<String>,
    pub logs: Vec<String>,
    pub case_results: Vec<CaseReportResult>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct CaseReportResult {
    pub case_id: String,
    pub status: String,
    pub reason: String,
}

const REPORT_OUTPUT_DIR_KEY: &str = "report_output_dir";
const CASE_OUTPUT_DIR_KEY: &str = "case_output_dir";

#[derive(Debug, Serialize, Deserialize)]
pub struct ExportCaseVersionItem {
    pub version: i64,
    pub step_graph_json: String,
    pub playwright_code: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct ExportCaseItem {
    pub case_id: String,
    pub start_url: String,
    pub goal: String,
    pub created_at: String,
    pub updated_at: String,
    pub tags: Vec<String>,
    pub versions: Vec<ExportCaseVersionItem>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct ExportCasesOutput {
    pub success: bool,
    pub export_path: String,
    pub exported_count: usize,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct ImportCasesOutput {
    pub success: bool,
    pub imported_count: usize,
    pub imported_case_ids: Vec<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct ImportCasesPreviewOutput {
    pub case_count: usize,
    pub total_versions: usize,
    pub case_ids: Vec<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct CasesExportBundle {
    pub exported_at: String,
    pub cases: Vec<ExportCaseItem>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct ReplayStep {
    pub node_id: String,
    pub action: String,
    pub selector: Option<String>,
    pub input: Option<String>,
    pub next: Vec<String>,
}

fn get_db_path() -> PathBuf {
    let home = std::env::var("HOME").unwrap_or_else(|_| ".".to_string());
    PathBuf::from(home).join(".rice").join("rice.db")
}

fn get_repo() -> Result<Repository, String> {
    let db_path = get_db_path();
    if let Some(parent) = db_path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    Repository::new(&db_path).map_err(|e| e.to_string())
}

fn get_runtime_dir() -> PathBuf {
    let home = std::env::var("HOME").unwrap_or_else(|_| ".".to_string());
    PathBuf::from(home).join(".rice").join("runtime")
}

fn ensure_runtime_workspace() -> Result<PathBuf, String> {
    let runtime_dir = get_runtime_dir();
    std::fs::create_dir_all(&runtime_dir)
        .map_err(|e| format!("create runtime dir failed: {}", e))?;

    let package_json = runtime_dir.join("package.json");
    if !package_json.exists() {
        let content = r#"{
  "name": "rice-runtime",
  "private": true,
  "version": "0.0.1"
}"#;
        std::fs::write(&package_json, content)
            .map_err(|e| format!("init runtime package.json failed: {}", e))?;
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

fn normalize_date_folder(created_at: Option<String>) -> String {
    let date_from_db = created_at
        .as_deref()
        .and_then(|value| value.get(0..10))
        .map(|value| value.to_string())
        .unwrap_or_default();

    if !date_from_db.is_empty() {
        return date_from_db;
    }

    let secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duration| duration.as_secs())
        .unwrap_or(0);
    format!("day-{}", secs / 86_400)
}

fn write_case_snapshot_file(
    repo: &Repository,
    case_id: &str,
    start_url: &str,
    goal: &str,
    steps_json: &str,
    playwright_code: Option<&str>,
    tags: &[String],
    version: i64,
) -> Result<(), String> {
    let storage_root = repo
        .get_setting(CASE_OUTPUT_DIR_KEY)
        .map_err(|e| e.to_string())?
        .unwrap_or_default();

    let trimmed = storage_root.trim();
    if trimmed.is_empty() {
        return Ok(());
    }

    let created_at = repo
        .get_case_version_created_at(case_id, version)
        .map_err(|e| e.to_string())?;
    let day_folder = normalize_date_folder(created_at);

    let safe_case_id = case_id
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '_' || c == '-' { c } else { '_' })
        .collect::<String>();

    let output_dir = PathBuf::from(trimmed).join(day_folder);
    std::fs::create_dir_all(&output_dir)
        .map_err(|e| format!("create case storage dir failed: {}", e))?;

    let snapshot_path = output_dir.join(format!("{}_v{}.json", safe_case_id, version));
    let payload = serde_json::json!({
        "case_id": case_id,
        "version": version,
        "start_url": start_url,
        "goal": goal,
        "tags": tags,
        "steps_json": serde_json::from_str::<serde_json::Value>(steps_json).unwrap_or(serde_json::Value::Null),
        "playwright_code": playwright_code.unwrap_or(""),
    });

    let serialized = serde_json::to_string_pretty(&payload)
        .map_err(|e| format!("serialize case snapshot failed: {}", e))?;
    std::fs::write(snapshot_path, serialized)
        .map_err(|e| format!("write case snapshot failed: {}", e))?;
    Ok(())
}

fn parse_replay_steps(step_graph_json: &str) -> Result<Vec<ReplayStep>, String> {
    let graph: serde_json::Value = serde_json::from_str(step_graph_json)
        .map_err(|e| format!("Invalid step graph json: {}", e))?;

    let mut steps = Vec::new();
    if let Some(start_url) = graph.get("start_url").and_then(|v| v.as_str()) {
        if !start_url.trim().is_empty() {
            steps.push(ReplayStep {
                node_id: "navigate_start".to_string(),
                action: "navigate".to_string(),
                selector: Some(start_url.to_string()),
                input: None,
                next: Vec::new(),
            });
        }
    }

    if let Some(nodes) = graph.get("nodes").and_then(|v| v.as_array()) {
        for (index, node) in nodes.iter().enumerate() {
            let selector = node
                .get("target")
                .and_then(|v| v.get("candidates"))
                .and_then(|v| v.as_array())
                .and_then(|candidates| candidates.first())
                .and_then(|first| first.get("value"))
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());

            let next = node
                .get("next")
                .and_then(|v| v.as_array())
                .map(|values| {
                    values
                        .iter()
                        .filter_map(|value| value.as_str().map(|s| s.to_string()))
                        .collect::<Vec<_>>()
                })
                .unwrap_or_default();

            steps.push(ReplayStep {
                node_id: node
                    .get("node_id")
                    .and_then(|v| v.as_str())
                    .map(|v| v.to_string())
                    .unwrap_or_else(|| format!("node_{}", index + 1)),
                action: node
                    .get("action")
                    .and_then(|v| v.as_str())
                    .unwrap_or("click")
                    .to_string(),
                selector,
                input: node
                    .get("input")
                    .and_then(|v| v.as_str())
                    .map(|v| v.to_string()),
                next,
            });
        }
    }

    Ok(steps)
}

fn merge_case_status(current: &str, next: &str) -> String {
    match (current, next) {
        ("fail", _) | ("failed", _) | (_, "fail") | (_, "failed") => "fail".to_string(),
        ("passed", _) | (_, "passed") => "passed".to_string(),
        ("skipped", _) | (_, "skipped") => "skipped".to_string(),
        _ => "unknown".to_string(),
    }
}

fn collect_suite_case_status(
    suite: &serde_json::Value,
    file_to_case: &std::collections::HashMap<String, String>,
    status_map: &mut std::collections::HashMap<String, String>,
) {
    if let Some(file) = suite.get("file").and_then(|v| v.as_str()) {
        let base = std::path::Path::new(file)
            .file_name()
            .and_then(|v| v.to_str())
            .unwrap_or(file)
            .to_string();
        if let Some(case_id) = file_to_case.get(&base) {
            if let Some(specs) = suite.get("specs").and_then(|v| v.as_array()) {
                for spec in specs {
                    if let Some(tests) = spec.get("tests").and_then(|v| v.as_array()) {
                        for test in tests {
                            if let Some(results) = test.get("results").and_then(|v| v.as_array()) {
                                for result in results {
                                    let next_status = result
                                        .get("status")
                                        .and_then(|v| v.as_str())
                                        .unwrap_or("unknown");
                                    let existing = status_map
                                        .get(case_id)
                                        .cloned()
                                        .unwrap_or_else(|| "unknown".to_string());
                                    status_map.insert(case_id.clone(), merge_case_status(&existing, next_status));
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if let Some(children) = suite.get("suites").and_then(|v| v.as_array()) {
        for child in children {
            collect_suite_case_status(child, file_to_case, status_map);
        }
    }
}

#[tauri::command]
pub fn create_case(start_url: String, goal: String) -> Result<CreateCaseOutput, String> {
    let case_id = format!("case_{}", uuid::Uuid::new_v4().simple());
    let repo = get_repo()?;
    repo.insert_case(&case_id, &start_url, &goal)
        .map_err(|e| e.to_string())?;

    Ok(CreateCaseOutput {
        case_id,
        start_url,
        goal,
    })
}

#[tauri::command]
pub fn get_case(case_id: String) -> Result<GetCaseOutput, String> {
    let repo = get_repo()?;
    let case = repo
        .get_case(&case_id)
        .map_err(|e| e.to_string())?
        .ok_or_else(|| format!("Case {} not found", case_id))?;

    Ok(GetCaseOutput {
        case_id: case.id,
        start_url: case.start_url,
        goal: case.goal,
        created_at: case.created_at,
        updated_at: case.updated_at,
    })
}

#[tauri::command]
pub fn list_cases(keyword: Option<String>, tags: Option<Vec<String>>) -> Result<Vec<CaseListItem>, String> {
    let keyword = keyword.unwrap_or_default().trim().to_lowercase();
    let tag_filters = tags
        .unwrap_or_default()
        .into_iter()
        .map(|tag| tag.trim().to_lowercase())
        .filter(|tag| !tag.is_empty())
        .collect::<Vec<_>>();

    let repo = get_repo()?;
    let cases = repo.list_cases().map_err(|e| e.to_string())?;

    let result = cases
        .into_iter()
        .filter(|item| {
            if keyword.is_empty() {
                return true;
            }

            let haystack = format!("{} {} {}", item.id, item.start_url, item.goal).to_lowercase();
            haystack.contains(&keyword)
        })
        .filter(|item| {
            if tag_filters.is_empty() {
                return true;
            }

            let item_tags = item
                .tags
                .iter()
                .map(|tag| tag.to_lowercase())
                .collect::<Vec<_>>();
            tag_filters.iter().any(|tag| item_tags.contains(tag))
        })
        .map(|item| CaseListItem {
            case_id: item.id,
            start_url: item.start_url,
            goal: item.goal,
            created_at: item.created_at,
            updated_at: item.updated_at,
            latest_version: item.latest_version,
            tags: item.tags,
        })
        .collect::<Vec<_>>();

    Ok(result)
}

#[tauri::command]
pub fn list_tags() -> Result<Vec<TagListItem>, String> {
    let repo = get_repo()?;
    let tags = repo.list_tags().map_err(|e| e.to_string())?;
    Ok(tags
        .into_iter()
        .map(|tag| TagListItem {
            id: tag.id,
            name: tag.name,
            is_system: tag.is_system,
        })
        .collect())
}

#[tauri::command]
pub fn create_tag(name: String) -> Result<TagListItem, String> {
    let normalized = name.trim().to_lowercase();
    if normalized.is_empty() {
        return Err("Tag name cannot be empty".to_string());
    }

    let repo = get_repo()?;
    let tag = repo.create_tag(&normalized).map_err(|e| e.to_string())?;
    Ok(TagListItem {
        id: tag.id,
        name: tag.name,
        is_system: tag.is_system,
    })
}

#[tauri::command]
pub fn delete_tag(name: String) -> Result<(), String> {
    let normalized = name.trim().to_lowercase();
    if normalized.is_empty() {
        return Err("Tag name cannot be empty".to_string());
    }

    let repo = get_repo()?;
    let deleted = repo.delete_custom_tag(&normalized).map_err(|e| e.to_string())?;
    if deleted == 0 {
        return Err(format!("Tag '{}' does not exist or is a system tag", normalized));
    }

    Ok(())
}

#[tauri::command]
pub fn update_case_tags(case_id: String, tag_names: Vec<String>) -> Result<(), String> {
    let repo = get_repo()?;
    if repo
        .get_case(&case_id)
        .map_err(|e| e.to_string())?
        .is_none()
    {
        return Err(format!("Case {} not found", case_id));
    }

    repo.replace_case_tags(&case_id, &tag_names)
        .map_err(|e| e.to_string())?;
    repo.touch_case(&case_id).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn delete_case(case_id: String) -> Result<(), String> {
    let repo = get_repo()?;
    let deleted = repo.delete_case(&case_id).map_err(|e| e.to_string())?;
    if deleted == 0 {
        return Err(format!("Case {} not found", case_id));
    }
    Ok(())
}

#[tauri::command]
pub fn save_steps(input: SaveStepsInput) -> Result<SaveStepsOutput, String> {
    let repo = get_repo()?;

    if repo
        .get_case(&input.case_id)
        .map_err(|e| e.to_string())?
        .is_none()
    {
        repo.insert_case(&input.case_id, &input.start_url, &input.goal)
            .map_err(|e| e.to_string())?;
    }

    let version = repo
        .get_latest_case_version(&input.case_id)
        .map_err(|e| e.to_string())?
        + 1;

    repo.insert_case_version(
        &input.case_id,
        version,
        &input.steps_json,
        input.playwright_code.as_deref(),
    )
        .map_err(|e| e.to_string())?;

    if !input.tags.is_empty() {
        repo.replace_case_tags(&input.case_id, &input.tags)
            .map_err(|e| e.to_string())?;
    }

    repo.touch_case(&input.case_id).map_err(|e| e.to_string())?;
    write_case_snapshot_file(
        &repo,
        &input.case_id,
        &input.start_url,
        &input.goal,
        &input.steps_json,
        input.playwright_code.as_deref(),
        &input.tags,
        version,
    )?;

    Ok(SaveStepsOutput {
        success: true,
        case_id: input.case_id,
        version,
    })
}

#[tauri::command]
pub fn get_case_playwright_code(case_id: String, version: Option<i64>) -> Result<Option<String>, String> {
    let repo = get_repo()?;
    repo.get_case_version_playwright_code(&case_id, version)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn export_cases(case_ids: Vec<String>, export_path: String) -> Result<ExportCasesOutput, String> {
    if case_ids.is_empty() {
        return Err("case_ids cannot be empty".to_string());
    }

    let path = export_path.trim();
    if path.is_empty() {
        return Err("export_path cannot be empty".to_string());
    }

    let repo = get_repo()?;
    let all_cases = repo.list_cases().map_err(|e| e.to_string())?;
    let mut cases = Vec::new();
    for case_id in &case_ids {
        let Some(case_row) = repo.get_case(case_id).map_err(|e| e.to_string())? else {
            continue;
        };

        let tags = all_cases
            .iter()
            .find(|item| item.id == *case_id)
            .map(|item| item.tags.clone())
            .unwrap_or_default();

        let versions = repo
            .list_case_versions(case_id)
            .map_err(|e| e.to_string())?
            .into_iter()
            .map(|version| ExportCaseVersionItem {
                version: version.version,
                step_graph_json: version.step_graph_json,
                playwright_code: version.playwright_code,
                created_at: version.created_at,
            })
            .collect::<Vec<_>>();

        cases.push(ExportCaseItem {
            case_id: case_row.id,
            start_url: case_row.start_url,
            goal: case_row.goal,
            created_at: case_row.created_at,
            updated_at: case_row.updated_at,
            tags,
            versions,
        });
    }

    let bundle = CasesExportBundle {
        exported_at: format!("{:?}", std::time::SystemTime::now()),
        cases,
    };

    let serialized =
        serde_json::to_string_pretty(&bundle).map_err(|e| format!("serialize export bundle failed: {}", e))?;
    let export_file = PathBuf::from(path);
    if let Some(parent) = export_file.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("create export dir failed: {}", e))?;
    }
    std::fs::write(&export_file, serialized).map_err(|e| format!("write export file failed: {}", e))?;

    Ok(ExportCasesOutput {
        success: true,
        export_path: export_file.to_string_lossy().to_string(),
        exported_count: bundle.cases.len(),
    })
}

#[tauri::command]
pub fn import_cases(import_path: String) -> Result<ImportCasesOutput, String> {
    let path = import_path.trim();
    if path.is_empty() {
        return Err("import_path cannot be empty".to_string());
    }

    let content = std::fs::read_to_string(path).map_err(|e| format!("read import file failed: {}", e))?;
    let bundle: CasesExportBundle =
        serde_json::from_str(&content).map_err(|e| format!("invalid import json: {}", e))?;
    let repo = get_repo()?;

    let mut imported_case_ids = Vec::new();
    for case in bundle.cases {
        repo.upsert_case(&case.case_id, &case.start_url, &case.goal)
            .map_err(|e| e.to_string())?;

        let mut latest = repo
            .get_latest_case_version(&case.case_id)
            .map_err(|e| e.to_string())?;

        for version in case.versions {
            latest += 1;
            repo.insert_case_version(
                &case.case_id,
                latest,
                &version.step_graph_json,
                version.playwright_code.as_deref(),
            )
            .map_err(|e| e.to_string())?;
        }

        repo.replace_case_tags(&case.case_id, &case.tags)
            .map_err(|e| e.to_string())?;
        repo.touch_case(&case.case_id).map_err(|e| e.to_string())?;
        imported_case_ids.push(case.case_id);
    }

    Ok(ImportCasesOutput {
        success: true,
        imported_count: imported_case_ids.len(),
        imported_case_ids,
    })
}

#[tauri::command]
pub fn preview_import_cases(import_path: String) -> Result<ImportCasesPreviewOutput, String> {
    let path = import_path.trim();
    if path.is_empty() {
        return Err("import_path cannot be empty".to_string());
    }

    let content = std::fs::read_to_string(path).map_err(|e| format!("read import file failed: {}", e))?;
    let bundle: CasesExportBundle =
        serde_json::from_str(&content).map_err(|e| format!("invalid import json: {}", e))?;

    let total_versions = bundle
        .cases
        .iter()
        .map(|case| case.versions.len())
        .sum::<usize>();

    let case_ids = bundle
        .cases
        .iter()
        .map(|case| case.case_id.clone())
        .collect::<Vec<_>>();

    Ok(ImportCasesPreviewOutput {
        case_count: case_ids.len(),
        total_versions,
        case_ids,
    })
}

fn generate_playwright_report_inner(case_ids: Vec<String>) -> Result<GenerateReportOutput, String> {
    if case_ids.is_empty() {
        return Err("case_ids cannot be empty".to_string());
    }

    let repo = get_repo()?;
    let runtime_dir = ensure_runtime_workspace()?;
    ensure_playwright_installed(&runtime_dir)?;
    let run_id = uuid::Uuid::new_v4().simple().to_string();
    let tests_root = std::env::temp_dir().join(format!("rice_pw_report_workspace_{}", run_id));
    let tests_dir = tests_root.join("tests");
    let report_dir = match repo.get_setting(REPORT_OUTPUT_DIR_KEY).map_err(|e| e.to_string())? {
        Some(custom_dir) if !custom_dir.trim().is_empty() => {
            PathBuf::from(custom_dir.trim()).join(format!("report_{}", run_id))
        }
        _ => std::env::temp_dir().join(format!("rice_pw_report_{}", run_id)),
    };

    std::fs::create_dir_all(&tests_dir).map_err(|e| format!("create tests dir failed: {}", e))?;
    std::fs::create_dir_all(&report_dir).map_err(|e| format!("create report dir failed: {}", e))?;

    let mut logs = Vec::new();
    let mut generated = 0usize;
    let mut case_results = Vec::<CaseReportResult>::new();
    let mut file_to_case = std::collections::HashMap::<String, String>::new();

    for (index, case_id) in case_ids.iter().enumerate() {
        let code = repo
            .get_case_version_playwright_code(case_id, None)
            .map_err(|e| e.to_string())?
            .unwrap_or_default();

        if code.trim().is_empty() {
            logs.push(format!("skip {}: no playwright code", case_id));
            case_results.push(CaseReportResult {
                case_id: case_id.clone(),
                status: "skipped".to_string(),
                reason: "未保存 Playwright 代码".to_string(),
            });
            continue;
        }

        let safe_case_id = case_id
            .chars()
            .map(|c| if c.is_ascii_alphanumeric() || c == '_' || c == '-' { c } else { '_' })
            .collect::<String>();
        let file_name = format!("{}_{}.spec.ts", index + 1, safe_case_id);
        let test_path = tests_dir.join(&file_name);
        std::fs::write(&test_path, code).map_err(|e| format!("write test file failed: {}", e))?;
        file_to_case.insert(file_name, case_id.clone());
        generated += 1;
    }

    if generated == 0 {
        return Ok(GenerateReportOutput {
            success: false,
            message: "没有可生成报告的 Playwright 用例代码".to_string(),
            report_path: None,
            logs,
            case_results,
        });
    }

    let config_path = tests_root.join("playwright.config.cjs");
    let json_report_path = tests_root.join("results.json");
    let config_content = format!(
        "module.exports = {{\n\
  testDir: '{}',\n\
  reporter: [\n\
    ['html', {{ outputFolder: '{}', open: 'never' }}],\n\
    ['json', {{ outputFile: '{}' }}],\n\
  ],\n\
  use: {{\n\
    headless: true,\n\
    actionTimeout: 10000,\n\
    navigationTimeout: 30000,\n\
    viewport: {{ width: 1280, height: 720 }},\n\
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36',\n\
    launchOptions: {{\n\
      args: [\n\
        '--disable-blink-features=AutomationControlled',\n\
        '--no-sandbox',\n\
      ],\n\
    }},\n\
  }},\n\
  timeout: 120000,\n\
  globalTimeout: 600000,\n\
  retries: 0,\n\
  workers: 1,\n\
}};\n",
        tests_dir.to_string_lossy(),
        report_dir.to_string_lossy(),
        json_report_path.to_string_lossy()
    );
    std::fs::write(&config_path, config_content).map_err(|e| format!("write config failed: {}", e))?;

    let runtime_node_modules = runtime_dir.join("node_modules");
    let existing_node_path = std::env::var("NODE_PATH").unwrap_or_default();
    let merged_node_path = if existing_node_path.trim().is_empty() {
        runtime_node_modules.to_string_lossy().to_string()
    } else {
        format!(
            "{}:{}",
            runtime_node_modules.to_string_lossy(),
            existing_node_path
        )
    };

    let output = Command::new("npx")
        .arg("playwright")
        .arg("test")
        .arg("--config")
        .arg(config_path.to_string_lossy().to_string())
        .current_dir(runtime_dir)
        .env("NODE_PATH", merged_node_path)
        .output()
        .map_err(|e| format!("run playwright test failed: {}", e))?;

    let stdout = String::from_utf8_lossy(&output.stdout);
    let stderr = String::from_utf8_lossy(&output.stderr);
    logs.extend(stdout.lines().map(|line| line.to_string()));
    logs.extend(stderr.lines().map(|line| line.to_string()));

    if json_report_path.exists() {
        if let Ok(raw) = std::fs::read_to_string(&json_report_path) {
            if let Ok(json) = serde_json::from_str::<serde_json::Value>(&raw) {
                let mut status_map = std::collections::HashMap::<String, String>::new();
                if let Some(suites) = json.get("suites").and_then(|v| v.as_array()) {
                    for suite in suites {
                        collect_suite_case_status(suite, &file_to_case, &mut status_map);
                    }
                }

                for case_id in &case_ids {
                    if case_results.iter().any(|item| item.case_id == *case_id) {
                        continue;
                    }

                    let status = status_map
                        .get(case_id)
                        .cloned()
                        .unwrap_or_else(|| "unknown".to_string());
                    let (normalized, reason) = match status.as_str() {
                        "passed" => ("pass".to_string(), "执行成功".to_string()),
                        "skipped" => ("skipped".to_string(), "被 Playwright 跳过".to_string()),
                        "fail" | "failed" => ("fail".to_string(), "Playwright 执行失败".to_string()),
                        _ => (
                            if output.status.success() {
                                "pass".to_string()
                            } else {
                                "fail".to_string()
                            },
                            "请查看测试报告详情".to_string(),
                        ),
                    };
                    case_results.push(CaseReportResult {
                        case_id: case_id.clone(),
                        status: normalized,
                        reason,
                    });
                }
            }
        }
    }

    if case_results.is_empty() {
        for case_id in &case_ids {
            case_results.push(CaseReportResult {
                case_id: case_id.clone(),
                status: if output.status.success() {
                    "pass".to_string()
                } else {
                    "fail".to_string()
                },
                reason: "请查看测试报告详情".to_string(),
            });
        }
    }

    let report_index = report_dir.join("index.html");
    let report_path = if report_index.exists() {
        Some(report_index.to_string_lossy().to_string())
    } else {
        None
    };

    Ok(GenerateReportOutput {
        success: output.status.success(),
        message: if output.status.success() {
            "回放完成，已生成 Playwright 报告".to_string()
        } else {
            "回放完成，但存在失败用例，请查看 Playwright 报告".to_string()
        },
        report_path,
        logs,
        case_results,
    })
}

#[tauri::command]
pub async fn generate_playwright_report(case_ids: Vec<String>) -> Result<GenerateReportOutput, String> {
    tokio::task::spawn_blocking(move || generate_playwright_report_inner(case_ids))
        .await
        .map_err(|e| format!("执行回放任务异常: {}", e))?
}

#[tauri::command]
pub fn get_report_output_dir() -> Result<String, String> {
    let repo = get_repo()?;
    let value = repo
        .get_setting(REPORT_OUTPUT_DIR_KEY)
        .map_err(|e| e.to_string())?
        .unwrap_or_default();
    Ok(value)
}

#[tauri::command]
pub fn set_report_output_dir(path: String) -> Result<(), String> {
    let normalized = path.trim().to_string();
    let repo = get_repo()?;
    repo.set_setting(REPORT_OUTPUT_DIR_KEY, &normalized)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_case_output_dir() -> Result<String, String> {
    let repo = get_repo()?;
    let value = repo
        .get_setting(CASE_OUTPUT_DIR_KEY)
        .map_err(|e| e.to_string())?
        .unwrap_or_default();
    Ok(value)
}

#[tauri::command]
pub fn set_case_output_dir(path: String) -> Result<(), String> {
    let normalized = path.trim().to_string();
    let repo = get_repo()?;
    repo.set_setting(CASE_OUTPUT_DIR_KEY, &normalized)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_case_replay_steps(case_id: String, version: Option<i64>) -> Result<Vec<ReplayStep>, String> {
    let repo = get_repo()?;
    let raw = repo
        .get_case_version_json(&case_id, version)
        .map_err(|e| e.to_string())?;

    match raw {
        Some(step_graph_json) => parse_replay_steps(&step_graph_json),
        None => Ok(Vec::new()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn create_case_command_returns_id() {
        let out = create_case("https://m.f6car.com/".into(), "login flow".into()).unwrap();
        assert!(out.case_id.starts_with("case_"));
        assert_eq!(out.start_url, "https://m.f6car.com/");
        assert_eq!(out.goal, "login flow");
    }

    #[test]
    fn parse_replay_steps_includes_navigate() {
        let json = r##"{
          "case_id":"case_1",
          "start_url":"https://example.com",
          "nodes":[{"node_id":"n1","action":"click","target":{"candidates":[{"type":"css","value":"#submit"}]},"next":[]}]
        }"##;
        let steps = parse_replay_steps(json).unwrap();
        assert_eq!(steps.len(), 2);
        assert_eq!(steps[0].action, "navigate");
        assert_eq!(steps[1].action, "click");
    }
}
