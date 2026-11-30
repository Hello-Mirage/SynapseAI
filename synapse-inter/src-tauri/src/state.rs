use serde::{Deserialize, Serialize};
use std::collections::{HashMap, VecDeque};
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ActivityLog {
    pub timestamp: String,
    pub kind: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PersistedConfig {
    pub server_url: String,
    pub device_token: Option<String>,
    pub device_name: String,
    pub hotkey: String,
    pub enabled_skills: Vec<String>,
    #[serde(default)]
    pub watched_folders: Vec<String>,
}

impl Default for PersistedConfig {
    fn default() -> Self {
        Self {
            server_url: "http://localhost:3000".to_string(),
            device_token: None,
            device_name: std::env::var("COMPUTERNAME").unwrap_or_else(|_| "Synapse-PC".to_string()),
            hotkey: "CommandOrControl+Shift+Space".to_string(),
            enabled_skills: vec![
                "system_info".to_string(),
                "screenshot".to_string(),
                "open_url".to_string(),
                "open_app".to_string(),
                "mouse_action".to_string(),
                "keyboard_action".to_string(),
                "clipboard_read".to_string(),
                "clipboard_write".to_string(),
                "run_shell".to_string(),
            ],
            watched_folders: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PublicStatus {
    pub connected: bool,
    pub server_url: String,
    pub device_name: String,
    pub hotkey: String,
    pub enabled_skills: Vec<String>,
    pub watched_folders: Vec<String>,
    pub listening: bool,
    pub logs: Vec<ActivityLog>,
}

pub struct InterRuntime {
    pub config: PersistedConfig,
    pub connected: bool,
    pub listening: bool,
    pub config_path: PathBuf,
    pub logs: VecDeque<ActivityLog>,
    pub seen_files: HashMap<String, u64>,
}

impl InterRuntime {
    pub fn load(config_path: PathBuf) -> Self {
        let mut config = fs::read_to_string(&config_path)
            .ok()
            .and_then(|raw| serde_json::from_str::<PersistedConfig>(&raw).ok())
            .unwrap_or_default();

        if config.server_url.trim().is_empty() {
            config.server_url = "http://localhost:3000".to_string();
        }

        let connected = config.device_token.is_some();
        Self {
            config,
            connected,
            listening: false,
            config_path,
            logs: VecDeque::with_capacity(60),
            seen_files: HashMap::new(),
        }
    }

    pub fn save(&self) {
        if let Some(parent) = self.config_path.parent() {
            let _ = fs::create_dir_all(parent);
        }
        if let Ok(json) = serde_json::to_string_pretty(&self.config) {
            let _ = fs::write(&self.config_path, json);
        }
    }

    pub fn push_log(&mut self, kind: &str, message: impl Into<String>) {
        if self.logs.len() >= 60 {
            self.logs.pop_back();
        }
        let ts = chrono_like_timestamp();
        self.logs.push_front(ActivityLog {
            timestamp: ts,
            kind: kind.to_string(),
            message: message.into(),
        });
    }

    pub fn public_status(&self) -> PublicStatus {
        PublicStatus {
            connected: self.connected && self.config.device_token.is_some(),
            server_url: self.config.server_url.clone(),
            device_name: self.config.device_name.clone(),
            hotkey: self.config.hotkey.clone(),
            enabled_skills: self.config.enabled_skills.clone(),
            watched_folders: self.config.watched_folders.clone(),
            listening: self.listening,
            logs: self.logs.iter().cloned().collect(),
        }
    }
}

pub struct AppState(pub Mutex<InterRuntime>);

fn chrono_like_timestamp() -> String {
    use std::time::{SystemTime, UNIX_EPOCH};
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    format!("{}", secs)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_config_enables_all_skills_and_starts_disconnected() {
        let tmp = std::env::temp_dir().join("synapse_inter_test_default.json");
        let _ = fs::remove_file(&tmp);
        let runtime = InterRuntime::load(tmp);
        assert!(!runtime.connected);
        assert!(!runtime.public_status().connected);
        assert_eq!(runtime.config.enabled_skills.len(), 9);
    }

    #[test]
    fn push_log_caps_at_sixty_entries_newest_first() {
        let tmp = std::env::temp_dir().join("synapse_inter_test_logs.json");
        let mut runtime = InterRuntime::load(tmp);
        for i in 0..75 {
            runtime.push_log("info", format!("entry {}", i));
        }
        assert_eq!(runtime.logs.len(), 60);
        assert_eq!(runtime.logs.front().unwrap().message, "entry 74");
    }

    #[test]
    fn save_and_load_preserves_device_pairing() {
        let tmp = std::env::temp_dir().join("synapse_inter_test_roundtrip.json");
        let _ = fs::remove_file(&tmp);
        let mut runtime = InterRuntime::load(tmp.clone());
        runtime.config.device_name = "Hackathon-PC".to_string();
        runtime.config.device_token = Some("tok-abc".to_string());
        runtime.save();

        let reloaded = InterRuntime::load(tmp.clone());
        let _ = fs::remove_file(&tmp);
        assert!(reloaded.connected);
        assert_eq!(reloaded.config.device_name, "Hackathon-PC");
        assert!(reloaded.public_status().connected);
    }

    #[test]
    fn watched_folders_persist_across_reload() {
        let tmp = std::env::temp_dir().join("synapse_inter_test_folders.json");
        let _ = fs::remove_file(&tmp);
        let mut runtime = InterRuntime::load(tmp.clone());
        runtime.config.watched_folders.push("C:\\Users\\Test\\Notes".to_string());
        runtime.save();

        let reloaded = InterRuntime::load(tmp.clone());
        let _ = fs::remove_file(&tmp);
        assert_eq!(reloaded.config.watched_folders, vec!["C:\\Users\\Test\\Notes"]);
        assert_eq!(reloaded.public_status().watched_folders, vec!["C:\\Users\\Test\\Notes"]);
    }
}
