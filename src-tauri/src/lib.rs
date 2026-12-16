mod backend;

use backend::{BackendInfo, BackendManager, StorageInfo};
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

#[tauri::command]
fn delete_song(song_id: String, state: tauri::State<'_, BackendManager>) -> Result<(), String> {
    state.delete_song(&song_id)
}

#[tauri::command]
fn get_storage_info(state: tauri::State<'_, BackendManager>) -> StorageInfo {
    state.storage_info()
}

#[tauri::command]
fn open_data_dir(state: tauri::State<'_, BackendManager>) -> Result<(), String> {
    state.open_data_dir()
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
        .invoke_handler(tauri::generate_handler![
            get_backend_info,
            restart_backend,
            delete_song,
            get_storage_info,
            open_data_dir,
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    app.run(|app_handle, event| {
        if matches!(
            event,
            tauri::RunEvent::ExitRequested { .. }
                | tauri::RunEvent::Exit
                | tauri::RunEvent::WindowEvent {
                    event: tauri::WindowEvent::Destroyed,
                    ..
                }
        ) {
            if let Some(manager) = app_handle.try_state::<BackendManager>() {
                manager.stop();
            }
        }
    });
}
