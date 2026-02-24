use serde::{Deserialize, Serialize};

#[derive(Debug, Serialize, Deserialize)]
pub struct CreateRunOutput {
    pub run_id: String,
    pub case_id: String,
    pub case_version: i64,
    pub status: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct RunVerdict {
    pub verdict: String,
    pub reason: String,
    pub confidence: f64,
}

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
    // Placeholder - will be implemented when Tauri state management is set up
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn create_run_command_returns_id() {
        let out = create_run("case_1".into(), 1).unwrap();
        assert!(out.run_id.starts_with("run_"));
        assert_eq!(out.case_id, "case_1");
        assert_eq!(out.case_version, 1);
        assert_eq!(out.status, "running");
    }
}
