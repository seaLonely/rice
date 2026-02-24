use rusqlite::{Connection, Result, OptionalExtension};
use std::path::Path;

pub struct Repository {
    conn: Connection,
}

impl Repository {
    pub fn new(db_path: &Path) -> Result<Self> {
        let conn = Connection::open(db_path)?;
        let repo = Repository { conn };
        repo.init_schema()?;
        Ok(repo)
    }

    fn init_schema(&self) -> Result<()> {
        let schema = include_str!("schema.sql");
        self.conn.execute_batch(schema)?;
        Ok(())
    }

    pub fn insert_case(&self, id: &str, url: &str, goal: &str) -> Result<()> {
        self.conn.execute(
            "INSERT INTO cases(id, start_url, goal) VALUES (?1, ?2, ?3)",
            (id, url, goal),
        )?;
        Ok(())
    }

    pub fn get_case(&self, id: &str) -> Result<Option<CaseRow>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, start_url, goal, created_at, updated_at FROM cases WHERE id = ?1"
        )?;
        let case = stmt.query_row((id,), |row| {
            Ok(CaseRow {
                id: row.get(0)?,
                start_url: row.get(1)?,
                goal: row.get(2)?,
                created_at: row.get(3)?,
                updated_at: row.get(4)?,
            })
        }).optional()?;
        Ok(case)
    }

    pub fn insert_case_version(&self, case_id: &str, version: i64, step_graph_json: &str) -> Result<()> {
        self.conn.execute(
            "INSERT INTO case_versions(case_id, version, step_graph_json) VALUES (?1, ?2, ?3)",
            (case_id, version, step_graph_json),
        )?;
        Ok(())
    }

    pub fn insert_run(&self, id: &str, case_id: &str, case_version: i64, status: &str) -> Result<()> {
        self.conn.execute(
            "INSERT INTO runs(id, case_id, case_version, status) VALUES (?1, ?2, ?3, ?4)",
            (id, case_id, case_version, status),
        )?;
        Ok(())
    }

    pub fn update_run_verdict(&self, id: &str, verdict: &str, reason: &str, completed_at: &str) -> Result<()> {
        self.conn.execute(
            "UPDATE runs SET verdict = ?1, reason = ?2, completed_at = ?3 WHERE id = ?4",
            (verdict, reason, completed_at, id),
        )?;
        Ok(())
    }

    pub fn insert_run_event(&self, run_id: &str, event_type: &str, event_data: &str) -> Result<()> {
        self.conn.execute(
            "INSERT INTO run_events(run_id, event_type, event_data) VALUES (?1, ?2, ?3)",
            (run_id, event_type, event_data),
        )?;
        Ok(())
    }
}

pub struct CaseRow {
    pub id: String,
    pub start_url: String,
    pub goal: String,
    pub created_at: String,
    pub updated_at: String,
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn test_repo() -> Repository {
        let temp_path = std::env::temp_dir().join(format!("test_{}.db", uuid::Uuid::new_v4()));
        let repo = Repository::new(&temp_path).unwrap();
        repo
    }

    #[test]
    fn inserts_and_reads_case_metadata() {
        let repo = test_repo();
        repo.insert_case("case_1", "https://m.f6car.com/", "login").unwrap();
        let row = repo.get_case("case_1").unwrap().unwrap();
        assert_eq!(row.goal, "login");
        assert_eq!(row.start_url, "https://m.f6car.com/");
    }

    #[test]
    fn returns_none_for_missing_case() {
        let repo = test_repo();
        let row = repo.get_case("nonexistent").unwrap();
        assert!(row.is_none());
    }
}
