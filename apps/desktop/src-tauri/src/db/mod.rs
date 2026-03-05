use rusqlite::{Connection, OptionalExtension, Result};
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
        self.ensure_case_versions_playwright_column()?;
        // migrate legacy seeded tags to user-managed tags
        self.conn.execute("UPDATE tags SET is_system = 0 WHERE is_system = 1", [])?;
        Ok(())
    }

    fn ensure_case_versions_playwright_column(&self) -> Result<()> {
        let mut stmt = self.conn.prepare("PRAGMA table_info(case_versions)")?;
        let rows = stmt.query_map([], |row| row.get::<_, String>(1))?;
        let mut has_column = false;

        for row in rows {
            if row?.eq_ignore_ascii_case("playwright_code") {
                has_column = true;
                break;
            }
        }

        if !has_column {
            self.conn.execute(
                "ALTER TABLE case_versions ADD COLUMN playwright_code TEXT",
                [],
            )?;
        }

        Ok(())
    }

    pub fn insert_case(&self, id: &str, url: &str, goal: &str) -> Result<()> {
        self.conn.execute(
            "INSERT INTO cases(id, start_url, goal) VALUES (?1, ?2, ?3)",
            (id, url, goal),
        )?;
        Ok(())
    }

    pub fn upsert_case(&self, id: &str, url: &str, goal: &str) -> Result<()> {
        self.conn.execute(
            "INSERT INTO cases(id, start_url, goal) VALUES (?1, ?2, ?3)
             ON CONFLICT(id) DO UPDATE SET
               start_url = excluded.start_url,
               goal = excluded.goal,
               updated_at = datetime('now')",
            (id, url, goal),
        )?;
        Ok(())
    }

    pub fn touch_case(&self, case_id: &str) -> Result<()> {
        self.conn.execute(
            "UPDATE cases SET updated_at = datetime('now') WHERE id = ?1",
            (case_id,),
        )?;
        Ok(())
    }

    pub fn delete_case(&self, case_id: &str) -> Result<usize> {
        self.conn
            .execute("DELETE FROM cases WHERE id = ?1", (case_id,))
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

    pub fn list_cases(&self) -> Result<Vec<CaseListRow>> {
        let mut stmt = self.conn.prepare(
            "SELECT c.id,
                    c.start_url,
                    c.goal,
                    c.created_at,
                    c.updated_at,
                    COALESCE((SELECT MAX(cv.version) FROM case_versions cv WHERE cv.case_id = c.id), 0) AS latest_version,
                    COALESCE(GROUP_CONCAT(DISTINCT t.name), '') AS tags_csv
             FROM cases c
             LEFT JOIN case_tags ct ON ct.case_id = c.id
             LEFT JOIN tags t ON t.id = ct.tag_id
             GROUP BY c.id
             ORDER BY c.updated_at DESC"
        )?;

        let rows = stmt.query_map([], |row| {
            let tags_csv: String = row.get(6)?;
            let tags = tags_csv
                .split(',')
                .filter(|tag| !tag.trim().is_empty())
                .map(|tag| tag.trim().to_string())
                .collect::<Vec<_>>();

            Ok(CaseListRow {
                id: row.get(0)?,
                start_url: row.get(1)?,
                goal: row.get(2)?,
                created_at: row.get(3)?,
                updated_at: row.get(4)?,
                latest_version: row.get(5)?,
                tags,
            })
        })?;

        rows.collect()
    }

    pub fn list_tags(&self) -> Result<Vec<TagRow>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, name, is_system
             FROM tags
             ORDER BY is_system DESC, name ASC"
        )?;

        let rows = stmt.query_map([], |row| {
            let is_system: i64 = row.get(2)?;
            Ok(TagRow {
                id: row.get(0)?,
                name: row.get(1)?,
                is_system: is_system == 1,
            })
        })?;

        rows.collect()
    }

    pub fn create_tag(&self, name: &str) -> Result<TagRow> {
        self.conn.execute(
            "INSERT OR IGNORE INTO tags(name, is_system) VALUES (?1, 0)",
            (name,),
        )?;
        self.conn.query_row(
            "SELECT id, name, is_system FROM tags WHERE name = ?1",
            (name,),
            |row| {
                let is_system: i64 = row.get(2)?;
                Ok(TagRow {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    is_system: is_system == 1,
                })
            },
        )
    }

    pub fn delete_custom_tag(&self, name: &str) -> Result<usize> {
        self.conn.execute(
            "DELETE FROM tags WHERE name = ?1 AND is_system = 0",
            (name,),
        )
    }

    pub fn get_setting(&self, key: &str) -> Result<Option<String>> {
        self.conn
            .query_row(
                "SELECT value FROM app_settings WHERE key = ?1",
                (key,),
                |row| row.get(0),
            )
            .optional()
    }

    pub fn set_setting(&self, key: &str, value: &str) -> Result<()> {
        self.conn.execute(
            "INSERT INTO app_settings(key, value) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            (key, value),
        )?;
        Ok(())
    }

    pub fn insert_case_version(
        &self,
        case_id: &str,
        version: i64,
        step_graph_json: &str,
        playwright_code: Option<&str>,
    ) -> Result<()> {
        self.conn.execute(
            "INSERT INTO case_versions(case_id, version, step_graph_json, playwright_code) VALUES (?1, ?2, ?3, ?4)",
            (case_id, version, step_graph_json, playwright_code.unwrap_or("")),
        )?;
        Ok(())
    }

    pub fn list_case_versions(&self, case_id: &str) -> Result<Vec<CaseVersionRow>> {
        let mut stmt = self.conn.prepare(
            "SELECT version, step_graph_json, playwright_code, created_at
             FROM case_versions
             WHERE case_id = ?1
             ORDER BY version ASC",
        )?;

        let rows = stmt.query_map((case_id,), |row| {
            Ok(CaseVersionRow {
                version: row.get(0)?,
                step_graph_json: row.get(1)?,
                playwright_code: row.get::<_, Option<String>>(2)?,
                created_at: row.get(3)?,
            })
        })?;

        rows.collect()
    }

    pub fn get_case_version_created_at(&self, case_id: &str, version: i64) -> Result<Option<String>> {
        self.conn
            .query_row(
                "SELECT created_at FROM case_versions WHERE case_id = ?1 AND version = ?2",
                (case_id, version),
                |row| row.get(0),
            )
            .optional()
    }

    pub fn get_latest_case_version(&self, case_id: &str) -> Result<i64> {
        self.conn.query_row(
            "SELECT COALESCE(MAX(version), 0) FROM case_versions WHERE case_id = ?1",
            (case_id,),
            |row| row.get(0),
        )
    }

    pub fn get_case_version_json(&self, case_id: &str, version: Option<i64>) -> Result<Option<String>> {
        match version {
            Some(v) => {
                self.conn.query_row(
                    "SELECT step_graph_json FROM case_versions WHERE case_id = ?1 AND version = ?2",
                    (case_id, v),
                    |row| row.get(0),
                ).optional()
            }
            None => {
                self.conn.query_row(
                    "SELECT step_graph_json
                     FROM case_versions
                     WHERE case_id = ?1
                     ORDER BY version DESC
                     LIMIT 1",
                    (case_id,),
                    |row| row.get(0),
                ).optional()
            }
        }
    }

    pub fn get_case_version_playwright_code(
        &self,
        case_id: &str,
        version: Option<i64>,
    ) -> Result<Option<String>> {
        let code = match version {
            Some(v) => self
                .conn
                .query_row(
                    "SELECT playwright_code FROM case_versions WHERE case_id = ?1 AND version = ?2",
                    (case_id, v),
                    |row| row.get::<_, Option<String>>(0),
                )
                .optional()?
                .flatten(),
            None => self
                .conn
                .query_row(
                    "SELECT playwright_code
                     FROM case_versions
                     WHERE case_id = ?1
                     ORDER BY version DESC
                     LIMIT 1",
                    (case_id,),
                    |row| row.get::<_, Option<String>>(0),
                )
                .optional()?
                .flatten(),
        };

        Ok(code.and_then(|raw| {
            let trimmed = raw.trim();
            if trimmed.is_empty() {
                None
            } else {
                Some(raw)
            }
        }))
    }

    pub fn replace_case_tags(&self, case_id: &str, tag_names: &[String]) -> Result<()> {
        self.conn.execute("DELETE FROM case_tags WHERE case_id = ?1", (case_id,))?;

        let mut seen = std::collections::HashSet::new();
        for raw_name in tag_names {
            let normalized = raw_name.trim().to_lowercase();
            if normalized.is_empty() || !seen.insert(normalized.clone()) {
                continue;
            }

            self.conn.execute(
                "INSERT OR IGNORE INTO tags(name, is_system) VALUES (?1, 0)",
                (normalized.as_str(),),
            )?;

            let tag_id: i64 = self.conn.query_row(
                "SELECT id FROM tags WHERE name = ?1",
                (normalized.as_str(),),
                |row| row.get(0),
            )?;

            self.conn.execute(
                "INSERT OR IGNORE INTO case_tags(case_id, tag_id) VALUES (?1, ?2)",
                (case_id, tag_id),
            )?;
        }

        Ok(())
    }

    pub fn insert_run(&self, id: &str, case_id: &str, case_version: i64, status: &str) -> Result<()> {
        self.conn.execute(
            "INSERT INTO runs(id, batch_id, case_id, case_version, status) VALUES (?1, NULL, ?2, ?3, ?4)",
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

pub struct CaseListRow {
    pub id: String,
    pub start_url: String,
    pub goal: String,
    pub created_at: String,
    pub updated_at: String,
    pub latest_version: i64,
    pub tags: Vec<String>,
}

pub struct TagRow {
    pub id: i64,
    pub name: String,
    pub is_system: bool,
}

pub struct CaseVersionRow {
    pub version: i64,
    pub step_graph_json: String,
    pub playwright_code: Option<String>,
    pub created_at: String,
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_repo() -> Repository {
        let temp_path = std::env::temp_dir().join(format!("test_{}.db", uuid::Uuid::new_v4()));
        Repository::new(&temp_path).unwrap()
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

    #[test]
    fn persists_case_tags_and_lists_tags() {
        let repo = test_repo();
        repo.insert_case("case_1", "https://example.com", "login").unwrap();
        repo.replace_case_tags("case_1", &vec!["smoke".into(), "critical-path".into()]).unwrap();

        let cases = repo.list_cases().unwrap();
        assert_eq!(cases.len(), 1);
        assert!(cases[0].tags.contains(&"smoke".to_string()));
        assert!(cases[0].tags.contains(&"critical-path".to_string()));

        let tags = repo.list_tags().unwrap();
        assert!(tags.iter().any(|t| t.name == "smoke" && !t.is_system));
        assert!(tags.iter().any(|t| t.name == "critical-path" && !t.is_system));
    }
}
