use crate::db::Repository;
use serde::{Deserialize, Serialize};
use std::path::PathBuf;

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
