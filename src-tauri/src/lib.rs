use keyring::{Entry, Error as KeyringError};

const KEYRING_SERVICE: &str = "com.lingolive.app";

#[tauri::command]
fn get_secret(key: String) -> Result<Option<String>, String> {
    if key.trim().is_empty() {
        return Err("Key cannot be empty".to_string());
    }
    let entry = Entry::new(KEYRING_SERVICE, &key).map_err(|e| e.to_string())?;
    match entry.get_password() {
        Ok(val) => Ok(Some(val)),
        Err(KeyringError::NoEntry) => Ok(None),
        Err(err) => Err(err.to_string()),
    }
}

#[tauri::command]
fn set_secret(key: String, value: String) -> Result<(), String> {
    if key.trim().is_empty() {
        return Err("Key cannot be empty".to_string());
    }
    let entry = Entry::new(KEYRING_SERVICE, &key).map_err(|e| e.to_string())?;
    entry.set_password(&value).map_err(|e| e.to_string())
}

#[tauri::command]
fn delete_secret(key: String) -> Result<(), String> {
    if key.trim().is_empty() {
        return Err("Key cannot be empty".to_string());
    }
    let entry = Entry::new(KEYRING_SERVICE, &key).map_err(|e| e.to_string())?;
    match entry.delete_credential() {
        Ok(()) | Err(KeyringError::NoEntry) => Ok(()),
        Err(err) => Err(err.to_string()),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![get_secret, set_secret, delete_secret])
        .run(tauri::generate_context!())
        .expect("error while running LingoLive Tauri application");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_empty_keys_for_all_keyring_commands() {
        assert!(get_secret("".to_string()).is_err());
        assert!(get_secret("   ".to_string()).is_err());
        assert!(set_secret("".to_string(), "val".to_string()).is_err());
        assert!(delete_secret("\t".to_string()).is_err());
        assert_eq!(KEYRING_SERVICE, "com.lingolive.app");
    }
}
