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
            commands::cases::save_steps,
            commands::runs::create_run,
            runner::start_recording,
            runner::start_replay,
            runner::stop_runner,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
