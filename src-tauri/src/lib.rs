mod backend;

use backend::{BackendInfo, BackendManager};
use tauri::Manager;

#[tauri::command]
fn get_backend_info(state: tauri::State<'_, BackendManager>) -> BackendInfo {
    state.info()
}

#[tauri::command]
fn restart_backend(state: tauri::State<'_, BackendManager>) -> BackendInfo {
    state.start();
    state.info()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }

            let manager = BackendManager::new(app.handle());
            manager.start();
            app.manage(manager);

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![get_backend_info, restart_backend])
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    app.run(|app_handle, event| {
        if matches!(
            event,
            tauri::RunEvent::ExitRequested { .. } | tauri::RunEvent::Exit
        ) {
            if let Some(manager) = app_handle.try_state::<BackendManager>() {
                manager.stop();
            }
        }
    });
}
