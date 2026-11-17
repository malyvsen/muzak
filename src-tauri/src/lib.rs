mod logging;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(logging::plugin())
        .run(tauri::generate_context!())
        .expect("error while building tauri application");
}
