// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    if std::env::args().any(|arg| arg == "--autorun") {
        settup_lib::commands::automation::run_autorun_headless();
        return;
    }
    settup_lib::run()
}
