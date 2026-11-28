use arboard::Clipboard;
use base64::{engine::general_purpose::STANDARD as BASE64, Engine};
use enigo::{Button, Coordinate, Direction, Enigo, Key, Keyboard, Mouse, Settings};
use screenshots::Screen;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::io::Cursor;
#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;
use std::process::Command;
use sysinfo::System;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

fn hidden_command(program: &str) -> Command {
    let mut cmd = Command::new(program);
    #[cfg(target_os = "windows")]
    {
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SkillExecutionResult {
    pub status: String,
    pub output: Option<String>,
    pub screenshot_base64: Option<String>,
    pub error: Option<String>,
}

impl SkillExecutionResult {
    fn ok(output: impl Into<String>) -> Self {
        Self {
            status: "completed".to_string(),
            output: Some(output.into()),
            screenshot_base64: None,
            error: None,
        }
    }

    fn err(msg: impl Into<String>) -> Self {
        Self {
            status: "failed".to_string(),
            output: None,
            screenshot_base64: None,
            error: Some(msg.into()),
        }
    }
}

pub fn execute_skill(skill: &str, args: &Value) -> SkillExecutionResult {
    match skill {
        "system_info" => run_system_info(),
        "screenshot" => run_screenshot(),
        "open_url" => run_open_url(args),
        "open_app" => run_open_app(args),
        "mouse_action" => run_mouse_action(args),
        "keyboard_action" => run_keyboard_action(args),
        "clipboard_read" => run_clipboard_read(),
        "clipboard_write" => run_clipboard_write(args),
        "run_shell" => run_shell_command(args),
        other => SkillExecutionResult::err(format!("Unknown skill: {}", other)),
    }
}

fn run_system_info() -> SkillExecutionResult {
    let mut sys = System::new_all();
    sys.refresh_all();

    let os = System::long_os_version().unwrap_or_else(|| "Windows".to_string());
    let host = System::host_name().unwrap_or_else(|| "PC".to_string());
    let cpus = sys.cpus().len();
    let total_gb = sys.total_memory() as f64 / 1_073_741_824.0;
    let used_gb = sys.used_memory() as f64 / 1_073_741_824.0;

    SkillExecutionResult::ok(format!(
        "Host: {}\nOS: {}\nCPUs: {}\nMemory: {:.2} GB / {:.2} GB",
        host, os, cpus, used_gb, total_gb
    ))
}

fn run_screenshot() -> SkillExecutionResult {
    let screens = match Screen::all() {
        Ok(s) => s,
        Err(e) => return SkillExecutionResult::err(format!("Screen enumerate error: {}", e)),
    };
    let Some(screen) = screens.first() else {
        return SkillExecutionResult::err("No display found.");
    };

    let image = match screen.capture() {
        Ok(img) => img,
        Err(e) => return SkillExecutionResult::err(format!("Capture failed: {}", e)),
    };

    let mut png_bytes: Vec<u8> = Vec::new();
    let mut cursor = Cursor::new(&mut png_bytes);
    if let Err(e) = image.write_to(&mut cursor, screenshots::image::ImageFormat::Png) {
        return SkillExecutionResult::err(format!("PNG encode failed: {}", e));
    }

    let b64 = BASE64.encode(png_bytes);
    SkillExecutionResult {
        status: "completed".to_string(),
        output: Some(format!(
            "Captured {}x{} screen.",
            image.width(),
            image.height()
        )),
        screenshot_base64: Some(b64),
        error: None,
    }
}

fn run_open_url(args: &Value) -> SkillExecutionResult {
    let Some(url) = args.get("url").and_then(|v| v.as_str()) else {
        return SkillExecutionResult::err("Missing 'url' argument.");
    };
    let trimmed = url.trim();
    if !(trimmed.starts_with("http://") || trimmed.starts_with("https://")) {
        return SkillExecutionResult::err("Only http:// or https:// URLs are allowed.");
    }

    match hidden_command("cmd").args(["/C", "start", "", trimmed]).spawn() {
        Ok(_) => SkillExecutionResult::ok(format!("Opened URL: {}", trimmed)),
        Err(e) => SkillExecutionResult::err(format!("Failed to open URL: {}", e)),
    }
}

fn run_open_app(args: &Value) -> SkillExecutionResult {
    let Some(target) = args.get("target").and_then(|v| v.as_str()) else {
        return SkillExecutionResult::err("Missing 'target' argument.");
    };
    let clean = target.trim();
    if clean.is_empty() {
        return SkillExecutionResult::err("App target cannot be empty.");
    }

    match hidden_command("cmd").args(["/C", "start", "", clean]).spawn() {
        Ok(_) => SkillExecutionResult::ok(format!("Launched target: {}", clean)),
        Err(e) => SkillExecutionResult::err(format!("Failed to launch {}: {}", clean, e)),
    }
}

fn run_mouse_action(args: &Value) -> SkillExecutionResult {
    let action = args
        .get("action")
        .and_then(|v| v.as_str())
        .unwrap_or("left_click");
    let x = args.get("x").and_then(|v| v.as_i64()).unwrap_or(0) as i32;
    let y = args.get("y").and_then(|v| v.as_i64()).unwrap_or(0) as i32;

    let mut enigo = match Enigo::new(&Settings::default()) {
        Ok(e) => e,
        Err(e) => return SkillExecutionResult::err(format!("Enigo init failed: {}", e)),
    };

    if x > 0 || y > 0 {
        if let Err(e) = enigo.move_mouse(x, y, Coordinate::Abs) {
            return SkillExecutionResult::err(format!("Mouse move error: {}", e));
        }
    }

    let click_res = match action {
        "move" => Ok(()),
        "right_click" => enigo.button(Button::Right, Direction::Click),
        "double_click" => enigo
            .button(Button::Left, Direction::Click)
            .and_then(|_| enigo.button(Button::Left, Direction::Click)),
        _ => enigo.button(Button::Left, Direction::Click),
    };

    match click_res {
        Ok(_) => SkillExecutionResult::ok(format!("Mouse {} at ({}, {})", action, x, y)),
        Err(e) => SkillExecutionResult::err(format!("Mouse action error: {}", e)),
    }
}

fn run_keyboard_action(args: &Value) -> SkillExecutionResult {
    let mut enigo = match Enigo::new(&Settings::default()) {
        Ok(e) => e,
        Err(e) => return SkillExecutionResult::err(format!("Enigo init failed: {}", e)),
    };

    if let Some(text) = args.get("text").and_then(|v| v.as_str()) {
        if !text.is_empty() {
            return match enigo.text(text) {
                Ok(_) => SkillExecutionResult::ok(format!("Typed {} char(s).", text.len())),
                Err(e) => SkillExecutionResult::err(format!("Keyboard text error: {}", e)),
            };
        }
    }

    if let Some(key_name) = args.get("key").and_then(|v| v.as_str()) {
        let key = match key_name.to_lowercase().as_str() {
            "enter" | "return" => Key::Return,
            "tab" => Key::Tab,
            "escape" | "esc" => Key::Escape,
            "space" => Key::Space,
            "backspace" => Key::Backspace,
            "up" => Key::UpArrow,
            "down" => Key::DownArrow,
            "left" => Key::LeftArrow,
            "right" => Key::RightArrow,
            other => {
                if let Some(ch) = other.chars().next() {
                    Key::Unicode(ch)
                } else {
                    return SkillExecutionResult::err("Invalid key name.");
                }
            }
        };
        return match enigo.key(key, Direction::Click) {
            Ok(_) => SkillExecutionResult::ok(format!("Pressed key: {}", key_name)),
            Err(e) => SkillExecutionResult::err(format!("Key press error: {}", e)),
        };
    }

    SkillExecutionResult::err("Provide 'text' or 'key' for keyboard_action.")
}

fn run_clipboard_read() -> SkillExecutionResult {
    let mut clipboard = match Clipboard::new() {
        Ok(c) => c,
        Err(e) => return SkillExecutionResult::err(format!("Clipboard open failed: {}", e)),
    };

    match clipboard.get_text() {
        Ok(text) => SkillExecutionResult::ok(text),
        Err(e) => SkillExecutionResult::err(format!("Clipboard read failed: {}", e)),
    }
}

fn run_clipboard_write(args: &Value) -> SkillExecutionResult {
    let Some(text) = args.get("text").and_then(|v| v.as_str()) else {
        return SkillExecutionResult::err("Missing 'text' argument.");
    };

    let mut clipboard = match Clipboard::new() {
        Ok(c) => c,
        Err(e) => return SkillExecutionResult::err(format!("Clipboard open failed: {}", e)),
    };

    match clipboard.set_text(text.to_string()) {
        Ok(_) => SkillExecutionResult::ok("Copied text to PC clipboard."),
        Err(e) => SkillExecutionResult::err(format!("Clipboard write failed: {}", e)),
    }
}

fn run_shell_command(args: &Value) -> SkillExecutionResult {
    let Some(cmd) = args.get("command").and_then(|v| v.as_str()) else {
        return SkillExecutionResult::err("Missing 'command' argument.");
    };
    let clean = cmd.trim();
    if clean.is_empty() {
        return SkillExecutionResult::err("Command cannot be empty.");
    }

    match hidden_command("powershell")
        .args(["-NoProfile", "-Command", clean])
        .output()
    {
        Ok(out) => {
            let stdout = String::from_utf8_lossy(&out.stdout).trim().to_string();
            let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
            if out.status.success() {
                SkillExecutionResult::ok(if stdout.is_empty() {
                    "(command completed with no output)".to_string()
                } else {
                    stdout
                })
            } else {
                SkillExecutionResult::err(if stderr.is_empty() {
                    format!("Exit code {:?}", out.status.code())
                } else {
                    stderr
                })
            }
        }
        Err(e) => SkillExecutionResult::err(format!("Failed to run PowerShell: {}", e)),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn unknown_skill_returns_error() {
        let res = execute_skill("nonexistent_skill", &json!({}));
        assert_eq!(res.status, "failed");
        assert!(res.error.unwrap_or_default().contains("Unknown skill"));
    }

    #[test]
    fn open_url_rejects_non_http_schemes() {
        let res = execute_skill("open_url", &json!({ "url": "javascript:alert(1)" }));
        assert_eq!(res.status, "failed");
        assert!(res
            .error
            .unwrap_or_default()
            .contains("Only http:// or https://"));

        let file_res = execute_skill("open_url", &json!({ "url": "file:///C:/Windows/System32" }));
        assert_eq!(file_res.status, "failed");
    }

    #[test]
    fn missing_arguments_fail_cleanly() {
        let app_res = execute_skill("open_app", &json!({ "target": "   " }));
        assert_eq!(app_res.status, "failed");

        let clip_res = execute_skill("clipboard_write", &json!({}));
        assert_eq!(clip_res.status, "failed");

        let shell_res = execute_skill("run_shell", &json!({ "command": "" }));
        assert_eq!(shell_res.status, "failed");
    }
}
