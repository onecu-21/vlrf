#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

#[tauri::command]
async fn load_replay(path: String) -> Result<replay_core::Replay, String> {
    tauri::async_runtime::spawn_blocking(move || replay_core::load(path))
        .await
        .map_err(|error| format!("파서가 비정상 종료했습니다: {error}"))?
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![load_replay])
        .run(tauri::generate_context!())
        .expect("failed to run the application");
}
