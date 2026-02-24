use crate::db::{Repository, CaseRow};
use serde::{Deserialize, Serialize};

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

#[tauri::command]
pub fn create_case(start_url: String, goal: String) -> Result<CreateCaseOutput, String> {
    let case_id = format!("case_{}", uuid::Uuid::new_v4().simple());
    // In production, we would get the repository from Tauri state
    // For now, we just return the structure
    Ok(CreateCaseOutput { case_id, start_url, goal })
}

#[tauri::command]
pub fn get_case(case_id: String) -> Result<GetCaseOutput, String> {
    // Placeholder - will be implemented when Tauri state management is set up
    Err(format!("Case {} not found", case_id))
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
