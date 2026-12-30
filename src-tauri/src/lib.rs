pub mod commands;
pub mod storage;

use std::sync::atomic::{AtomicBool, Ordering};
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Manager, WindowEvent};

static FORCE_QUIT: AtomicBool = AtomicBool::new(false);

fn show_main_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            if let Some(window) = app.get_webview_window("main") {
                #[cfg(target_os = "windows")]
                {
                    let _ = window_vibrancy::apply_mica(&window, Some(true)).or_else(|_| {
                        window_vibrancy::apply_acrylic(&window, Some((13, 13, 18, 210)))
                    });
                }
            }

            // System Tray (Bandeja do Sistema)
            let open_item = MenuItem::with_id(app, "tray_open", "Abrir SettUp", true, None::<&str>)?;
            let toggle_pause_item = MenuItem::with_id(
                app,
                "tray_toggle_pause",
                "Pausar / Retomar Papel de Parede",
                true,
                None::<&str>,
            )?;
            let stop_wall_item = MenuItem::with_id(
                app,
                "tray_stop_wallpaper",
                "Desativar Papel de Parede",
                true,
                None::<&str>,
            )?;
            let sep = PredefinedMenuItem::separator(app)?;
            let quit_item =
                MenuItem::with_id(app, "tray_quit", "Sair completamente", true, None::<&str>)?;
            let menu = Menu::with_items(
                app,
                &[
                    &open_item,
                    &toggle_pause_item,
                    &stop_wall_item,
                    &sep,
                    &quit_item,
                ],
            )?;

            let mut tray_builder = TrayIconBuilder::new()
                .menu(&menu)
                .tooltip("SettUp — Otimizador & Wallpaper")
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "tray_open" => show_main_window(app),
                    "tray_toggle_pause" => {
                        let handle = app.clone();
                        tauri::async_runtime::spawn(async move {
                            let _ = commands::wallpaper::toggle_wallpaper_pause(handle).await;
                        });
                    }
                    "tray_stop_wallpaper" => {
                        let handle = app.clone();
                        tauri::async_runtime::spawn(async move {
                            let _ = commands::wallpaper::stop_wallpaper(handle).await;
                        });
                    }
                    "tray_quit" => {
                        FORCE_QUIT.store(true, Ordering::SeqCst);
                        if let Some(wall) = app.get_webview_window("wallpaper") {
                            let _ = wall.close();
                        }
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show_main_window(tray.app_handle());
                    }
                });

            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }
            let _ = tray_builder.build(app)?;

            let wall_cfg = commands::wallpaper::load_wallpaper_config();
            if wall_cfg.enabled && wall_cfg.launch_with_app {
                let handle = app.handle().clone();
                tauri::async_runtime::spawn(async move {
                    let _ = commands::wallpaper::sync_wallpaper_window(&handle, &wall_cfg);
                });
            }

            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() == "main" {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    if !FORCE_QUIT.load(Ordering::Relaxed)
                        && commands::wallpaper::is_wallpaper_running_in_tray()
                    {
                        api.prevent_close();
                        let _ = window.hide();
                    } else if let Some(wall) = window.app_handle().get_webview_window("wallpaper") {
                        let _ = wall.close();
                    }
                }
            }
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
            commands::personalization::get_personalization_state,
            commands::personalization::apply_personalization_item,
            commands::personalization::restore_all_personalization,
            commands::personalization::set_windows_accent_color,
            commands::personalization::restart_explorer,
            commands::personalization::list_customization_hub,
            commands::personalization::install_hub_tool,
            commands::personalization::uninstall_hub_tool,
            commands::personalization::list_rainmeter_skins,
            commands::personalization::install_rainmeter_skin,
            commands::personalization::translate_mond_ptbr,
            commands::personalization::launch_rainmeter,
            commands::personalization::get_rainmeter_control_state,
            commands::personalization::toggle_rainmeter_skin_config,
            commands::personalization::save_mond_settings,
            commands::personalization::run_rainmeter_bang,
            commands::personalization::list_windhawk_mods,
            commands::personalization::open_windhawk_mod,
            commands::personalization::launch_windhawk,
            commands::interlink::get_windhawk_control_state,
            commands::interlink::toggle_windhawk_mod,
            commands::interlink::save_windhawk_mod_settings,
            commands::interlink::run_windhawk_action,
            commands::interlink::get_active_rainmeter_pack_vars,
            commands::interlink::save_rainmeter_pack_vars,
            commands::interlink::get_hub_live_controls,
            commands::interlink::apply_translucent_tb_style,
            commands::interlink::apply_nilesoft_theme,
            commands::interlink::apply_seelen_ui_toggles,
            commands::interlink::run_hub_app_action,
            commands::wallpaper::get_wallpaper_status,
            commands::wallpaper::save_wallpaper_config,
            commands::wallpaper::toggle_wallpaper_pause,
            commands::wallpaper::stop_wallpaper,
            commands::wallpaper::pick_wallpaper_file,
            commands::wallpaper::search_wallpaper_gallery,
            commands::wallpaper::download_gallery_wallpaper,
            commands::wallpaper::open_wallpapers_folder,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod integration_tests {
    use super::commands;

    #[test]
    fn real_system_readonly_smoke_tests() {
        let overview = commands::system::get_system_overview_blocking().expect("overview");
        assert!(overview.cpu_cores >= 1);
        assert!(overview.ram_total_bytes > 0);
        assert!(!overview.disks.is_empty());

        let cleanup = commands::cleaner::scan_cleanup_targets_blocking().expect("cleanup scan");
        assert_eq!(cleanup.len(), 6);

        let startup = commands::startup::list_startup_items().expect("startup list");
        let _ = startup.len();

        let tweaks = commands::tweaks::list_tweaks().expect("tweaks list");
        assert_eq!(tweaks.len(), 8);

        let plans = commands::tweaks::list_power_plans_blocking().expect("power plans");
        assert!(!plans.is_empty());

        let pers = commands::personalization::get_personalization_state().expect("personalization");
        assert_eq!(pers.items.len(), 14);
        assert_eq!(pers.presets.len(), 5);

        let auto = commands::automation::get_automation_status().expect("automation");
        assert!(commands::automation::is_valid_frequency(&auto.config.frequency));

        let rm = commands::personalization::list_rainmeter_skins_blocking().expect("rainmeter skins");
        assert_eq!(rm.skins.len(), 8);

        let wh = commands::personalization::list_windhawk_mods_blocking().expect("windhawk mods");
        assert_eq!(wh.mods.len(), 8);

        let wp = commands::wallpaper::get_wallpaper_status().expect("wallpaper status");
        assert!(wp.config.volume <= 100);
        assert!(wp.config.playback_rate >= 0.5 && wp.config.playback_rate <= 1.5);

        let rm_ctrl = commands::personalization::get_rainmeter_control_state_blocking()
            .expect("rainmeter control");
        let _ = rm_ctrl.configs.len();

        let wh_ctrl = commands::interlink::get_windhawk_control_state_blocking()
            .expect("windhawk control");
        let _ = wh_ctrl.installed_mods.len();

        let hub_live = commands::interlink::get_hub_live_controls_blocking()
            .expect("hub live controls");
        let _ = hub_live.running_ids.len();

        let rm_vars = commands::interlink::get_active_rainmeter_pack_vars_blocking()
            .expect("rainmeter pack vars");
        let _ = rm_vars.len();
    }
}
