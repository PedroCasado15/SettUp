pub mod commands;
pub mod storage;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            if let Some(window) = app.get_webview_window("main") {
                #[cfg(target_os = "windows")]
                {
                    let _ = window_vibrancy::apply_mica(&window, Some(true))
                        .or_else(|_| window_vibrancy::apply_acrylic(&window, Some((13, 13, 18, 210))));
                }
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::system::get_system_overview,
            commands::system::relaunch_as_admin,
            commands::cleaner::scan_cleanup_targets,
            commands::cleaner::run_cleanup,
            commands::cleaner::scan_old_files,
            commands::cleaner::move_files_to_trash,
            commands::cleaner::reveal_in_explorer,
            commands::cleaner::scan_disk_xray,
            commands::cleaner::open_path_in_explorer,
            commands::startup::list_startup_items,
            commands::startup::toggle_startup_item,
            commands::startup::remove_orphan_startup_item,
            commands::tweaks::list_tweaks,
            commands::tweaks::apply_tweak,
            commands::tweaks::restore_all_tweaks,
            commands::tweaks::apply_recommended_profile,
            commands::tweaks::list_power_plans,
            commands::tweaks::set_power_plan,
            commands::safety::create_restore_point,
            commands::safety::get_history,
            commands::safety::revert_history_entry,
            commands::safety::clear_history,
            commands::health::get_battery_health,
            commands::health::open_battery_report,
            commands::health::flush_dns,
            commands::health::test_dns_latency,
            commands::health::run_system_integrity_check,
            commands::apps::list_winget_upgrades,
            commands::apps::upgrade_winget_app,
            commands::apps::upgrade_all_winget_apps,
            commands::automation::get_automation_status,
            commands::automation::save_automation_config,
            commands::automation::run_automation_now,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
