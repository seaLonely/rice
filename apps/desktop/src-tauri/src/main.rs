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
            commands::cases::delete_case,
            commands::cases::update_case_tags,
            commands::cases::save_steps,
            commands::cases::get_case_replay_steps,
            commands::cases::get_case_playwright_code,
            commands::cases::export_cases,
            commands::cases::import_cases,
            commands::cases::preview_import_cases,
            commands::cases::generate_playwright_report,
            commands::cases::get_report_output_dir,
            commands::cases::set_report_output_dir,
            commands::cases::get_case_output_dir,
            commands::cases::set_case_output_dir,
            commands::tools::install_runtime_dependencies,
            commands::tools::update_runtime_dependencies,
            commands::tools::check_runtime_dependencies,
            commands::tools::pick_import_file_path,
            commands::tools::pick_export_file_path,
            commands::runs::create_run,
            runner::start_recording,
            runner::start_replay,
            runner::stop_runner,
            runner::get_recorded_steps,
            runner::get_recorded_playwright_code,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
