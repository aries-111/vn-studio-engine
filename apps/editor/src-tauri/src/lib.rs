use serde::Serialize;
use serde_json::{Map, Value};
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ImportedAsset {
    relative_path: String,
    absolute_path: String,
    label: String,
}

fn write_pretty_json(path: &Path, value: &Value) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create directory {}: {}", parent.display(), e))?;
    }
    let text = serde_json::to_string_pretty(value)
        .map_err(|e| format!("Failed to serialize JSON: {}", e))?;
    fs::write(path, text).map_err(|e| format!("Failed to write {}: {}", path.display(), e))
}

fn read_json_file(path: &Path) -> Result<Value, String> {
    let text = fs::read_to_string(path)
        .map_err(|e| format!("Failed to read {}: {}", path.display(), e))?;
    serde_json::from_str(&text)
        .map_err(|e| format!("Invalid JSON in {}: {}", path.display(), e))
}

/// Save a VN project bundle as a clean, Git-friendly directory structure:
///   project.json, characters.json, backgrounds.json, ui/*.json, story/scenes/*.json
#[tauri::command]
fn save_project_dir(dir_path: String, bundle_json: String) -> Result<(), String> {
    let root = PathBuf::from(&dir_path);
    fs::create_dir_all(&root).map_err(|e| format!("Failed to create project root: {}", e))?;

    let bundle: Value = serde_json::from_str(&bundle_json)
        .map_err(|e| format!("Invalid project bundle JSON: {}", e))?;

    let obj = bundle
        .as_object()
        .ok_or_else(|| "Project bundle must be a JSON object".to_string())?;

    if let Some(project) = obj.get("project") {
        write_pretty_json(&root.join("project.json"), project)?;
    }
    if let Some(characters) = obj.get("characters") {
        write_pretty_json(&root.join("characters.json"), characters)?;
    }
    if let Some(backgrounds) = obj.get("backgrounds") {
        write_pretty_json(&root.join("backgrounds.json"), backgrounds)?;
    }
    if let Some(audio_assets) = obj.get("audioAssets") {
        write_pretty_json(&root.join("audio.json"), audio_assets)?;
    }
    if let Some(fonts) = obj.get("fonts") {
        write_pretty_json(&root.join("fonts.json"), fonts)?;
    }
    if let Some(ui_theme) = obj.get("uiTheme") {
        write_pretty_json(&root.join("ui").join("theme.json"), ui_theme)?;
    }
    if let Some(ui_screens) = obj.get("uiScreens").and_then(|v| v.as_object()) {
        for (screen_id, screen_val) in ui_screens {
            write_pretty_json(&root.join("ui").join(format!("{}.json", screen_id)), screen_val)?;
        }
    }
    if let Some(scenes) = obj.get("scenes").and_then(|v| v.as_object()) {
        for (scene_id, scene_val) in scenes {
            write_pretty_json(
                &root.join("story").join("scenes").join(format!("{}.json", scene_id)),
                scene_val,
            )?;
        }
    }
    if let Some(graph_pos) = obj.get("graphPositions") {
        write_pretty_json(&root.join("story").join("graph.json"), graph_pos)?;
    }

    // Ensure standard asset folders exist
    for sub in ["bg", "char", "ui", "audio/bgm", "audio/voice", "audio/se", "fonts"] {
        let _ = fs::create_dir_all(root.join("assets").join(sub));
    }

    Ok(())
}

/// Load a VN project directory back into a unified JSON bundle string.
#[tauri::command]
fn load_project_dir(dir_path: String) -> Result<String, String> {
    let root = PathBuf::from(&dir_path);
    let project = read_json_file(&root.join("project.json"))?;
    let characters = read_json_file(&root.join("characters.json")).unwrap_or(Value::Array(vec![]));
    let backgrounds = read_json_file(&root.join("backgrounds.json")).unwrap_or(Value::Array(vec![]));
    let audio_assets = read_json_file(&root.join("audio.json")).unwrap_or(Value::Array(vec![]));
    let fonts = read_json_file(&root.join("fonts.json")).unwrap_or(Value::Array(vec![]));
    let graph_positions =
        read_json_file(&root.join("story").join("graph.json")).unwrap_or(Value::Object(Map::new()));
    let ui_theme = read_json_file(&root.join("ui").join("theme.json"))?;

    let mut ui_screens = Map::new();
    let ui_dir = root.join("ui");
    if ui_dir.is_dir() {
        for entry in fs::read_dir(&ui_dir).map_err(|e| e.to_string())? {
            let path = entry.map_err(|e| e.to_string())?.path();
            if path.extension().and_then(|s| s.to_str()) == Some("json") {
                if let Some(stem) = path.file_stem().and_then(|s| s.to_str()) {
                    if stem != "theme" {
                        ui_screens.insert(stem.to_string(), read_json_file(&path)?);
                    }
                }
            }
        }
    }

    let mut scenes = Map::new();
    let scenes_dir = root.join("story").join("scenes");
    if scenes_dir.is_dir() {
        for entry in fs::read_dir(&scenes_dir).map_err(|e| e.to_string())? {
            let path = entry.map_err(|e| e.to_string())?.path();
            if path.extension().and_then(|s| s.to_str()) == Some("json") {
                if let Some(stem) = path.file_stem().and_then(|s| s.to_str()) {
                    scenes.insert(stem.to_string(), read_json_file(&path)?);
                }
            }
        }
    }

    let mut out = Map::new();
    out.insert("project".to_string(), project);
    out.insert("characters".to_string(), characters);
    out.insert("backgrounds".to_string(), backgrounds);
    out.insert("audioAssets".to_string(), audio_assets);
    out.insert("fonts".to_string(), fonts);
    out.insert("graphPositions".to_string(), graph_positions);
    out.insert("uiTheme".to_string(), ui_theme);
    out.insert("uiScreens".to_string(), Value::Object(ui_screens));
    out.insert("scenes".to_string(), Value::Object(scenes));

    serde_json::to_string(&Value::Object(out)).map_err(|e| e.to_string())
}

/// Copy an external image file into `<project_dir>/assets/<category>/` and return its relative & absolute paths.
#[tauri::command]
fn import_image_asset(
    project_dir: String,
    category: String,
    source_path: String,
) -> Result<ImportedAsset, String> {
    let safe_cat = match category.as_str() {
        "bg" | "char" | "ui" => category.as_str(),
        _ => return Err(format!("Unsupported asset category: {}", category)),
    };
    copy_asset_file(&project_dir, &format!("assets/{}", safe_cat), &source_path)
}

/// Copy an external audio file into `<project_dir>/assets/audio/<channel>/`.
#[tauri::command]
fn import_audio_asset(
    project_dir: String,
    channel: String,
    source_path: String,
) -> Result<ImportedAsset, String> {
    let safe_channel = match channel.as_str() {
        "bgm" | "voice" | "se" => channel.as_str(),
        _ => return Err(format!("Unsupported audio channel: {}", channel)),
    };
    copy_asset_file(&project_dir, &format!("assets/audio/{}", safe_channel), &source_path)
}

/// Copy an external font file (.ttf / .otf / .woff / .woff2) into `<project_dir>/assets/fonts/`.
#[tauri::command]
fn import_font_asset(project_dir: String, source_path: String) -> Result<ImportedAsset, String> {
    copy_asset_file(&project_dir, "assets/fonts", &source_path)
}

fn copy_asset_file(
    project_dir: &str,
    rel_dir: &str,
    source_path: &str,
) -> Result<ImportedAsset, String> {
    let src = PathBuf::from(source_path);
    if !src.is_file() {
        return Err(format!("Source file not found: {}", source_path));
    }

    let file_name = src
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or_else(|| "Invalid source file name".to_string())?;
    let stem = src
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("asset")
        .to_string();
    let ext = src.extension().and_then(|e| e.to_str()).unwrap_or("bin");

    let dest_dir = PathBuf::from(project_dir).join(rel_dir);
    fs::create_dir_all(&dest_dir)
        .map_err(|e| format!("Failed to create asset directory: {}", e))?;

    let mut dest_name = file_name.to_string();
    let mut dest_path = dest_dir.join(&dest_name);
    let mut counter = 1u32;
    while dest_path.exists() && dest_path != src {
        dest_name = format!("{}_{}.{}", stem, counter, ext);
        dest_path = dest_dir.join(&dest_name);
        counter += 1;
    }

    if dest_path != src {
        fs::copy(&src, &dest_path)
            .map_err(|e| format!("Failed to copy asset to {}: {}", dest_path.display(), e))?;
    }

    let relative_path = format!("{}/{}", rel_dir, dest_name);
    let absolute_path = dest_path.to_string_lossy().to_string();

    Ok(ImportedAsset {
        relative_path,
        absolute_path,
        label: stem,
    })
}

/// Stream raw file bytes directly over Tauri 2 binary IPC so the WebView can create
/// same-origin blob: URLs (immune to WebView2 WebGL CORS & Windows path encoding issues).
#[tauri::command]
fn read_local_file_bytes(file_path: String) -> Result<tauri::ipc::Response, String> {
    let bytes =
        fs::read(&file_path).map_err(|e| format!("Failed to read file {}: {}", file_path, e))?;
    Ok(tauri::ipc::Response::new(bytes))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            save_project_dir,
            load_project_dir,
            import_image_asset,
            import_audio_asset,
            import_font_asset,
            read_local_file_bytes
        ])
        .run(tauri::generate_context!())
        .expect("error while running VN Studio Tauri application");
}
