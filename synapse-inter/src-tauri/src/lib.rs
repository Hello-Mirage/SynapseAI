mod skills;
mod state;

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use state::{AppState, InterRuntime, PublicStatus};
use std::time::Duration;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{
    AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindowBuilder, WindowEvent,
};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PollCommand {
    id: String,
    skill: String,
    args: Value,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PollResponse {
    connected: bool,
    commands: Vec<PollCommand>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct VoiceTranscribeResponse {
    session_id: String,
    chunk_transcript: String,
    provider_used: String,
    full_transcript: String,
    status: String,
    agent_reply: Option<String>,
}

fn register_user_hotkey(app: &AppHandle, shortcut_str: &str) -> Result<(), String> {
    let shortcut: Shortcut = shortcut_str
        .parse()
        .map_err(|e| format!("Invalid shortcut '{}': {:?}", shortcut_str, e))?;

    app.global_shortcut()
        .register(shortcut)
        .map_err(|e| format!("Failed to register shortcut '{}': {}", shortcut_str, e))?;
    Ok(())
}

fn sync_shortcuts(app: &AppHandle, hotkey: &str, listening: bool) -> Result<(), String> {
    let _ = app.global_shortcut().unregister_all();
    register_user_hotkey(app, hotkey)?;
    if listening {
        if let Ok(enter_key) = "Enter".parse::<Shortcut>() {
            let _ = app.global_shortcut().register(enter_key);
        }
    }
    Ok(())
}

#[tauri::command]
fn get_status(state: State<'_, AppState>) -> PublicStatus {
    let guard = state.0.lock().unwrap();
    guard.public_status()
}

#[tauri::command]
async fn pair_with_online(
    app: AppHandle,
    state: State<'_, AppState>,
    server_url: String,
    pairing_code: String,
    device_name: String,
) -> Result<PublicStatus, String> {
    let base = server_url.trim().trim_end_matches('/').to_string();
    let enabled_skills = {
        let guard = state.0.lock().unwrap();
        guard.config.enabled_skills.clone()
    };

    let client = reqwest::Client::new();
    let resp = client
        .post(format!("{}/api/inter/pair", base))
        .json(&json!({
            "pairingCode": pairing_code.trim(),
            "deviceName": device_name.trim(),
            "platform": std::env::consts::OS,
            "enabledSkills": enabled_skills,
        }))
        .send()
        .await
        .map_err(|e| format!("Connection error: {}", e))?;

    if !resp.status().is_success() {
        let err_body = resp.text().await.unwrap_or_default();
        return Err(format!("Pairing failed: {}", err_body));
    }

    let body: Value = resp
        .json()
        .await
        .map_err(|e| format!("Invalid server response: {}", e))?;

    let token = body
        .get("deviceToken")
        .and_then(|v| v.as_str())
        .ok_or_else(|| "Server did not return deviceToken".to_string())?
        .to_string();

    let mut guard = state.0.lock().unwrap();
    guard.config.server_url = base;
    guard.config.device_name = device_name.trim().to_string();
    guard.config.device_token = Some(token);
    guard.connected = true;
    guard.push_log("connect", "Paired and connected to Online Synapse App.");
    guard.save();
    let status = guard.public_status();
    drop(guard);

    let _ = app.emit("inter://status-changed", &status);
    Ok(status)
}

#[tauri::command]
async fn disconnect_online(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<PublicStatus, String> {
    let (base, token) = {
        let mut guard = state.0.lock().unwrap();
        let b = guard.config.server_url.clone();
        let t = guard.config.device_token.take();
        guard.connected = false;
        guard.listening = false;
        guard.push_log("disconnect", "Disconnected from Online Synapse App. Skills locked.");
        guard.save();
        (b, t)
    };

    if token.is_some() {
        let client = reqwest::Client::new();
        let _ = client
            .post(format!("{}/api/inter/status", base))
            .json(&json!({ "action": "disconnect" }))
            .send()
            .await;
    }

    let guard = state.0.lock().unwrap();
    let status = guard.public_status();
    let hotkey = guard.config.hotkey.clone();
    drop(guard);

    let _ = sync_shortcuts(&app, &hotkey, false);
    let _ = app.emit("inter://status-changed", &status);
    Ok(status)
}

#[tauri::command]
fn set_hotkey(
    app: AppHandle,
    state: State<'_, AppState>,
    hotkey: String,
) -> Result<PublicStatus, String> {
    let clean = hotkey.trim().to_string();
    if clean.is_empty() {
        return Err("Hotkey cannot be empty.".to_string());
    }

    let listening = {
        let guard = state.0.lock().unwrap();
        guard.listening
    };

    sync_shortcuts(&app, &clean, listening)?;

    let mut guard = state.0.lock().unwrap();
    guard.config.hotkey = clean.clone();
    guard.push_log("hotkey", format!("Listener hotkey updated to {}", clean));
    guard.save();
    Ok(guard.public_status())
}

#[tauri::command]
fn set_enabled_skills(
    state: State<'_, AppState>,
    skills: Vec<String>,
) -> PublicStatus {
    let mut guard = state.0.lock().unwrap();
    guard.config.enabled_skills = skills;
    guard.push_log("skills", "Updated local Computer Use skill permissions.");
    guard.save();
    guard.public_status()
}

fn sync_listening_overlay(app: &AppHandle, show: bool) {
    if !show {
        if let Some(win) = app.get_webview_window("overlay") {
            let _ = win.hide();
        }
        return;
    }

    if let Some(win) = app.get_webview_window("overlay") {
        let _ = win.show();
        return;
    }

    if let Ok(builder) = WebviewWindowBuilder::new(
        app,
        "overlay",
        WebviewUrl::App("overlay.html".into()),
    )
    .title("Synapse Listening")
    .inner_size(264.0, 56.0)
    .position(24.0, 24.0)
    .decorations(false)
    .always_on_top(true)
    .skip_taskbar(true)
    .resizable(false)
    .focused(false)
    .build()
    {
        let _ = builder.show();
    }
}

#[tauri::command]
fn stop_from_overlay(app: AppHandle) {
    sync_listening_overlay(&app, false);
    let _ = app.emit("inter://stop-listener", ());
}

#[tauri::command]
fn set_listening_state(
    app: AppHandle,
    state: State<'_, AppState>,
    listening: bool,
) -> Result<PublicStatus, String> {
    let hotkey = {
        let mut guard = state.0.lock().unwrap();
        guard.listening = listening;
        guard.config.hotkey.clone()
    };

    let _ = sync_shortcuts(&app, &hotkey, listening);
    sync_listening_overlay(&app, listening);
    let guard = state.0.lock().unwrap();
    Ok(guard.public_status())
}

#[tauri::command]
async fn send_voice_chunk(
    state: State<'_, AppState>,
    session_id: String,
    chunk_index: u32,
    audio_base64: String,
    mime_type: String,
    duration_ms: u64,
    is_final: bool,
    client_transcript: Option<String>,
) -> Result<VoiceTranscribeResponse, String> {
    let (base, token) = {
        let guard = state.0.lock().unwrap();
        if !guard.connected || guard.config.device_token.is_none() {
            return Err("Connect Synapse Inter to the Online App before transcribing.".to_string());
        }
        (
            guard.config.server_url.clone(),
            guard.config.device_token.clone().unwrap(),
        )
    };

    let client = reqwest::Client::new();
    let resp = client
        .post(format!("{}/api/inter/transcribe", base))
        .bearer_auth(token)
        .json(&json!({
            "sessionId": session_id,
            "chunkIndex": chunk_index,
            "audioBase64": audio_base64,
            "mimeType": mime_type,
            "durationMs": duration_ms,
            "isFinal": is_final,
            "clientTranscript": client_transcript,
        }))
        .send()
        .await
        .map_err(|e| format!("Transcribe upload failed: {}", e))?;

    if !resp.status().is_success() {
        let text = resp.text().await.unwrap_or_default();
        return Err(format!("Transcribe error: {}", text));
    }

    let parsed: VoiceTranscribeResponse = resp
        .json()
        .await
        .map_err(|e| format!("Invalid transcribe response: {}", e))?;

    if !parsed.chunk_transcript.is_empty() || is_final {
        let mut guard = state.0.lock().unwrap();
        if !parsed.chunk_transcript.is_empty() {
            guard.push_log(
                "voice",
                format!("Chunk {}: {}", chunk_index, parsed.chunk_transcript),
            );
        }
        if is_final {
            guard.push_log("voice", "Voice session finalized (Enter).");
        }
    }

    Ok(parsed)
}

#[tauri::command]
fn add_watched_folder(
    app: AppHandle,
    state: State<'_, AppState>,
    path: String,
) -> Result<PublicStatus, String> {
    let clean = path.trim().to_string();
    if clean.is_empty() {
        return Err("Folder path cannot be empty.".to_string());
    }
    let meta = std::fs::metadata(&clean)
        .map_err(|e| format!("Cannot access folder '{}': {}", clean, e))?;
    if !meta.is_dir() {
        return Err(format!("'{}' is not a directory.", clean));
    }

    let mut guard = state.0.lock().unwrap();
    if !guard.config.watched_folders.iter().any(|f| f.eq_ignore_ascii_case(&clean)) {
        guard.config.watched_folders.push(clean.clone());
        guard.push_log("folder", format!("Watching folder: {}", clean));
        guard.save();
    }
    let status = guard.public_status();
    drop(guard);

    let _ = app.emit("inter://status-changed", &status);
    Ok(status)
}

#[tauri::command]
fn remove_watched_folder(
    app: AppHandle,
    state: State<'_, AppState>,
    path: String,
) -> PublicStatus {
    let clean = path.trim().to_string();
    let mut guard = state.0.lock().unwrap();
    guard.config.watched_folders.retain(|f| f != &clean);
    guard.push_log("folder", format!("Stopped watching folder: {}", clean));
    guard.save();
    let status = guard.public_status();
    drop(guard);

    let _ = app.emit("inter://status-changed", &status);
    status
}

fn is_supported_watched_file(path: &std::path::Path) -> bool {
    let Some(ext) = path.extension().and_then(|e| e.to_str()) else {
        return false;
    };
    matches!(
        ext.to_ascii_lowercase().as_str(),
        "txt" | "md" | "csv" | "json" | "eml" | "html" | "htm" | "log" | "ts" | "tsx" | "js" | "py" | "rs"
    )
}

fn collect_folder_files_recursive(
    root: &str,
    dir: &std::path::Path,
    depth: usize,
    seen: &mut std::collections::HashMap<String, u64>,
    out: &mut Vec<Value>,
) {
    if depth > 4 || out.len() >= 25 {
        return;
    }
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        if out.len() >= 25 {
            break;
        }
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with('.')
            || matches!(name.as_str(), "node_modules" | "target" | "dist" | "build")
        {
            continue;
        }
        if path.is_dir() {
            collect_folder_files_recursive(root, &path, depth + 1, seen, out);
            continue;
        }
        if !path.is_file() || !is_supported_watched_file(&path) {
            continue;
        }
        let Ok(meta) = entry.metadata() else {
            continue;
        };
        if meta.len() == 0 || meta.len() > 65_536 {
            continue;
        }
        let mod_secs = meta
            .modified()
            .ok()
            .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|d| d.as_secs())
            .unwrap_or(0);
        let key = path.to_string_lossy().to_string();
        if seen.get(&key).copied() == Some(mod_secs) {
            continue;
        }
        let Ok(bytes) = std::fs::read(&path) else {
            continue;
        };
        let content = String::from_utf8_lossy(&bytes).to_string();
        if content.trim().is_empty() {
            continue;
        }
        seen.insert(key.clone(), mod_secs);
        out.push(json!({
            "folder": root,
            "fileName": name,
            "filePath": key,
            "content": content,
            "hash": mod_secs.to_string(),
        }));
    }
}

async fn scan_watched_folders_inner(app: &AppHandle) -> Result<usize, String> {
    let (base, token, folders, mut seen_snapshot) = {
        let state = app.state::<AppState>();
        let guard = state.0.lock().unwrap();
        if !guard.connected || guard.config.device_token.is_none() {
            return Ok(0);
        }
        (
            guard.config.server_url.clone(),
            guard.config.device_token.clone().unwrap_or_default(),
            guard.config.watched_folders.clone(),
            guard.seen_files.clone(),
        )
    };

    if folders.is_empty() {
        return Ok(0);
    }

    let payload_files = tokio::task::spawn_blocking(move || {
        let mut files = Vec::new();
        for folder in &folders {
            collect_folder_files_recursive(
                folder,
                std::path::Path::new(folder),
                0,
                &mut seen_snapshot,
                &mut files,
            );
        }
        (files, seen_snapshot)
    })
    .await
    .map_err(|e| format!("Scan panic: {}", e))?;

    let (files, next_seen) = payload_files;
    if files.is_empty() {
        return Ok(0);
    }

    let client = reqwest::Client::new();
    let resp = client
        .post(format!("{}/api/inter/files", base))
        .bearer_auth(&token)
        .json(&json!({ "files": files }))
        .send()
        .await
        .map_err(|e| format!("Folder sync failed: {}", e))?;

    if !resp.status().is_success() {
        let err = resp.text().await.unwrap_or_default();
        return Err(format!("Folder sync error: {}", err));
    }

    let res_json: Value = resp.json().await.unwrap_or_default();
    let ingested = res_json.get("ingested").and_then(|v| v.as_u64()).unwrap_or(0) as usize;

    {
        let state = app.state::<AppState>();
        let mut guard = state.0.lock().unwrap();
        guard.seen_files = next_seen;
        if ingested > 0 {
            guard.push_log(
                "folder",
                format!("Synced {} new/updated file(s) into MemRooms.", ingested),
            );
            let status = guard.public_status();
            drop(guard);
            let _ = app.emit("inter://status-changed", &status);
        }
    }

    Ok(ingested)
}

#[tauri::command]
async fn scan_watched_folders(app: AppHandle) -> Result<usize, String> {
    scan_watched_folders_inner(&app).await
}

fn spawn_command_poller(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        let client = reqwest::Client::new();
        let mut tick_count: u64 = 0;
        loop {
            tokio::time::sleep(Duration::from_millis(1600)).await;
            tick_count += 1;
            if tick_count % 12 == 1 {
                let _ = scan_watched_folders_inner(&app).await;
            }

            let maybe_conn = {
                let state = app.state::<AppState>();
                let guard = state.0.lock().unwrap();
                if guard.connected {
                    guard.config.device_token.clone().map(|tok| {
                        (
                            guard.config.server_url.clone(),
                            tok,
                            guard.config.enabled_skills.clone(),
                            guard.config.device_name.clone(),
                        )
                    })
                } else {
                    None
                }
            };

            let Some((base, token, enabled_skills, device_name)) = maybe_conn else {
                continue;
            };

            let poll_res = client
                .post(format!("{}/api/inter/poll", base))
                .bearer_auth(&token)
                .json(&json!({
                    "enabledSkills": enabled_skills,
                    "deviceName": device_name,
                }))
                .send()
                .await;

            let Ok(resp) = poll_res else {
                continue;
            };

            if resp.status().as_u16() == 401 {
                let state = app.state::<AppState>();
                let mut guard = state.0.lock().unwrap();
                guard.connected = false;
                guard.config.device_token = None;
                guard.push_log("disconnect", "Online Synapse App revoked device session.");
                guard.save();
                let status = guard.public_status();
                drop(guard);
                let _ = app.emit("inter://status-changed", &status);
                continue;
            }

            let Ok(body) = resp.json::<PollResponse>().await else {
                continue;
            };
            if !body.connected {
                continue;
            }

            for cmd in body.commands {
                // Strictly enforce connection + local skill permission before running
                let allowed = {
                    let state = app.state::<AppState>();
                    let guard = state.0.lock().unwrap();
                    guard.connected
                        && guard.config.device_token.is_some()
                        && guard.config.enabled_skills.contains(&cmd.skill)
                };

                let result = if allowed {
                    let skill_name = cmd.skill.clone();
                    let args_val = cmd.args.clone();
                    tokio::task::spawn_blocking(move || skills::execute_skill(&skill_name, &args_val))
                        .await
                        .unwrap_or_else(|e| skills::SkillExecutionResult {
                            status: "failed".to_string(),
                            output: None,
                            screenshot_base64: None,
                            error: Some(format!("Task panic: {}", e)),
                        })
                } else {
                    skills::SkillExecutionResult {
                        status: "rejected".to_string(),
                        output: None,
                        screenshot_base64: None,
                        error: Some(format!(
                            "Rejected '{}': device disconnected or skill disabled.",
                            cmd.skill
                        )),
                    }
                };

                {
                    let state = app.state::<AppState>();
                    let mut guard = state.0.lock().unwrap();
                    guard.push_log(
                        "skill",
                        format!("{} -> {}", cmd.skill, result.status),
                    );
                    let status = guard.public_status();
                    drop(guard);
                    let _ = app.emit("inter://status-changed", &status);
                }

                let _ = client
                    .post(format!("{}/api/inter/result", base))
                    .bearer_auth(&token)
                    .json(&json!({
                        "commandId": cmd.id,
                        "status": result.status,
                        "output": result.output,
                        "screenshotBase64": result.screenshot_base64,
                        "error": result.error,
                    }))
                    .send()
                    .await;
            }
        }
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.show();
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, shortcut, event| {
                    if event.state() != ShortcutState::Pressed {
                        return;
                    }

                    let enter_shortcut = "Enter".parse::<Shortcut>().ok();
                    let is_enter = enter_shortcut
                        .as_ref()
                        .map(|e| e == shortcut)
                        .unwrap_or(false);

                    let listening = {
                        let state = app.state::<AppState>();
                        let guard = state.0.lock().unwrap();
                        guard.listening
                    };

                    if is_enter && listening {
                        let _ = app.emit("inter://stop-listener", ());
                        return;
                    }

                    if let Some(window) = app.get_webview_window("main") {
                        let _ = window.show();
                        let _ = window.unminimize();
                        let _ = window.set_focus();
                    }
                    let _ = app.emit("inter://toggle-listener", ());
                })
                .build(),
        )
        .setup(|app| {
            let cfg_dir = app
                .path()
                .app_config_dir()
                .unwrap_or_else(|_| std::env::temp_dir().join("synapse-inter"));
            let runtime = InterRuntime::load(cfg_dir.join("inter-config.json"));
            let initial_hotkey = runtime.config.hotkey.clone();
            app.manage(AppState(std::sync::Mutex::new(runtime)));

            if let Err(err) = register_user_hotkey(app.handle(), &initial_hotkey) {
                eprintln!("Warning registering initial hotkey: {}", err);
            }

            let show_item =
                MenuItem::with_id(app, "show", "Open Synapse Inter", true, None::<&str>)?;
            let toggle_voice_item = MenuItem::with_id(
                app,
                "toggle_voice",
                "Toggle Voice Listener",
                true,
                None::<&str>,
            )?;
            let quit_item = MenuItem::with_id(
                app,
                "quit",
                "Turn Off / Quit Synapse Inter",
                true,
                None::<&str>,
            )?;
            let tray_menu =
                Menu::with_items(app, &[&show_item, &toggle_voice_item, &quit_item])?;

            let mut tray_builder = TrayIconBuilder::new()
                .menu(&tray_menu)
                .tooltip("Synapse Inter")
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => {
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.show();
                            let _ = window.unminimize();
                            let _ = window.set_focus();
                        }
                    }
                    "toggle_voice" => {
                        let _ = app.emit("inter://toggle-listener", ());
                    }
                    "quit" => {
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
                        let app = tray.app_handle();
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.show();
                            let _ = window.unminimize();
                            let _ = window.set_focus();
                        }
                    }
                });

            if let Some(icon) = app.default_window_icon().cloned() {
                tray_builder = tray_builder.icon(icon);
            }
            let _tray = tray_builder.build(app)?;

            spawn_command_poller(app.handle().clone());
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let _ = window.hide();
                api.prevent_close();
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_status,
            pair_with_online,
            disconnect_online,
            set_hotkey,
            set_enabled_skills,
            set_listening_state,
            stop_from_overlay,
            send_voice_chunk,
            add_watched_folder,
            remove_watched_folder,
            scan_watched_folders,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Synapse Inter");
}
