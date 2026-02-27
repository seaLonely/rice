#![cfg_attr(
    all(not(debug_assertions), target_os = "windows"),
    windows_subsystem = "windows"
)]

mod db;
mod commands;
mod runner;

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            commands::cases::create_case,
            commands::cases::get_case,
            commands::cases::list_cases,
            commands::cases::list_tags,
            commands::cases::create_tag,
            commands::cases::delete_tag,
            commands::cases::update_case_tags,
            commands::cases::save_steps,
            commands::cases::get_case_replay_steps,
            commands::cases::get_case_playwright_code,
            commands::runs::create_run,
            runner::start_recording,
            runner::start_replay,
            runner::stop_runner,
            runner::get_recorded_steps,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
