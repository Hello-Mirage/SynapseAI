use serde::{Deserialize, Serialize};
use std::collections::VecDeque;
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
    pub listening: bool,
    pub logs: Vec<ActivityLog>,
}

pub struct InterRuntime {
    pub config: PersistedConfig,
    pub connected: bool,
    pub listening: bool,
    pub config_path: PathBuf,
    pub logs: VecDeque<ActivityLog>,
}

impl InterRuntime {
    pub fn load(config_path: PathBuf) -> Self {
        let config = fs::read_to_string(&config_path)
            .ok()
            .and_then(|raw| serde_json::from_str::<PersistedConfig>(&raw).ok())
            .unwrap_or_default();

        let connected = config.device_token.is_some();
        Self {
            config,
            connected,
            listening: false,
            config_path,
            logs: VecDeque::with_capacity(60),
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
