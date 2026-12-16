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

#[tauri::command]
fn list_local_songs(state: tauri::State<'_, BackendManager>) -> Vec<serde_json::Value> {
    state.list_local_songs()
}

#[tauri::command]
fn get_local_song(
    song_id: String,
    state: tauri::State<'_, BackendManager>,
) -> Result<serde_json::Value, String> {
    state.get_local_song(&song_id)
}

fn content_type_for_name(filename: &str) -> &'static str {
    let lower = filename.to_ascii_lowercase();
    if lower.ends_with(".wav") {
        "audio/wav"
    } else if lower.ends_with(".mp3") {
        "audio/mpeg"
    } else if lower.ends_with(".jpg") || lower.ends_with(".jpeg") {
        "image/jpeg"
    } else if lower.ends_with(".png") {
        "image/png"
    } else if lower.ends_with(".webp") {
        "image/webp"
    } else if lower.ends_with(".gif") {
        "image/gif"
    } else {
        "application/octet-stream"
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_process::init())
        .register_uri_scheme_protocol("kashi-media", |ctx, request| {
            let uri_path = request.uri().path();
            let segments: Vec<&str> = uri_path.trim_start_matches('/').split('/').collect();
            if segments.len() == 2 {
                if let Some(manager) = ctx.app_handle().try_state::<BackendManager>() {
                    if let Some(file_path) = manager.resolve_local_file(segments[0], segments[1]) {
                        if let Ok(bytes) = std::fs::read(&file_path) {
                            return tauri::http::Response::builder()
                                .status(200)
                                .header("Content-Type", content_type_for_name(segments[1]))
                                .header("Access-Control-Allow-Origin", "*")
                                .header("Cache-Control", "public, max-age=3600")
                                .body(bytes)
                                .unwrap();
                        }
                    }
                }
            }
            tauri::http::Response::builder()
                .status(404)
                .header("Access-Control-Allow-Origin", "*")
                .body(Vec::new())
                .unwrap()
        })
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }

            #[cfg(desktop)]
            app.handle()
                .plugin(tauri_plugin_updater::Builder::new().build())?;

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
            list_local_songs,
            get_local_song,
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
