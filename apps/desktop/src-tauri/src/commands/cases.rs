use crate::db::{Repository, CaseRow};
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
pub struct SaveStepsInput {
    pub case_id: String,
    pub start_url: String,
    pub goal: String,
    pub steps_json: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct SaveStepsOutput {
    pub success: bool,
    pub case_id: String,
    pub version: i64,
}

fn get_db_path() -> PathBuf {
    // Get the app data directory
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

#[tauri::command]
pub fn create_case(start_url: String, goal: String) -> Result<CreateCaseOutput, String> {
    let case_id = format!("case_{}", uuid::Uuid::new_v4().simple());

    // Actually save to database
    let repo = get_repo()?;
    repo.insert_case(&case_id, &start_url, &goal)
        .map_err(|e| e.to_string())?;

    Ok(CreateCaseOutput { case_id, start_url, goal })
}

#[tauri::command]
pub fn get_case(case_id: String) -> Result<GetCaseOutput, String> {
    let repo = get_repo()?;
    let case = repo.get_case(&case_id)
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
pub fn save_steps(input: SaveStepsInput) -> Result<SaveStepsOutput, String> {
    let repo = get_repo()?;

    // Ensure case exists
    if repo.get_case(&input.case_id).map_err(|e| e.to_string())?.is_none() {
        repo.insert_case(&input.case_id, &input.start_url, &input.goal)
            .map_err(|e| e.to_string())?;
    }

    // Save step graph as version 1
    let version = 1;
    repo.insert_case_version(&input.case_id, version, &input.steps_json)
        .map_err(|e| e.to_string())?;

    Ok(SaveStepsOutput {
        success: true,
        case_id: input.case_id,
        version,
    })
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
}
