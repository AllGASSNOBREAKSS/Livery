//! Livery shell: window, tray, single instance, close-to-tray, autostart, hotkey, updater and the
//! engine sidecar. Everything that themes apps lives in the engine; this process stays small.

mod engine;
mod overlay;
mod win;

use engine::{Engine, SharedEngine};
use serde::Serialize;
use std::sync::Mutex;
use std::time::Duration;
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, WindowEvent};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};
use tauri_plugin_updater::UpdaterExt;

const FAVOURITES: [(&str, &str); 8] = [
    ("clear", "Clear"),
    ("frost", "Frost"),
    ("midnight", "Midnight"),
    ("tokyo", "Tokyo Night"),
    ("aurora", "Aurora"),
    ("sunset-drive", "Sunset Drive"),
    ("paper", "Paper"),
    ("terminal", "Terminal Green"),
];

#[derive(Default)]
struct Shell {
    pending_update: Mutex<Option<(String, Vec<u8>)>>,
    perf: Mutex<Option<sysinfo::System>>,
    paused_item: Mutex<Option<CheckMenuItem<tauri::Wry>>>,
}

#[derive(Serialize, Clone)]
struct UpdateInfo {
    available: bool,
    version: String,
    notes: String,
    downloaded: bool,
    /// the running version
    current: String,
    /// plain-language problem, empty when the check worked
    error: String,
}

/// Turns updater errors into something a person can read. A missing release file (nothing published
/// yet, or the newest release has no update file) means there is nothing newer: "up to date".
fn update_error(e: &str) -> Option<String> {
    let l = e.to_lowercase();
    if l.contains("release json") || l.contains("status code") || l.contains("404") || l.contains("not found") {
        return None;
    }
    Some("Couldn't check for updates. Check your internet connection and try again.".into())
}

fn engine(app: &AppHandle) -> SharedEngine {
    app.state::<SharedEngine>().inner().clone()
}

pub fn show_main(app: &AppHandle) {
    let app = app.clone();
    // WebView2 creation must not block the Windows event loop or a synchronous IPC call.
    std::thread::spawn(move || show_main_worker(&app));
}

fn show_main_worker(app: &AppHandle) {
    if app.get_webview_window("main").is_none() {
        if let Some(config) = app.config().app.windows.iter().find(|w| w.label == "main") {
            if let Ok(builder) = tauri::WebviewWindowBuilder::from_config(app, config) {
                if let Ok(w) = builder.visible(true).build() {
                    #[cfg(windows)]
                    { let _ = window_vibrancy::apply_mica(&w, Some(true)); }
                }
            }
        }
    }
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

fn hide_main(app: &AppHandle) {
    use tauri_plugin_window_state::AppHandleExt;
    if let Some(w) = app.get_webview_window("main") {
        let _ = app.save_window_state(tauri_plugin_window_state::StateFlags::SIZE | tauri_plugin_window_state::StateFlags::POSITION | tauri_plugin_window_state::StateFlags::MAXIMIZED);
        let _ = w.hide();
        // A hidden WebView retained hundreds of MB after visiting every Studio page. Release
        // only the Studio renderer after a short grace period; tray and engine remain alive.
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_secs(15));
            if !w.is_visible().unwrap_or(true) { let _ = w.destroy(); }
        });
    }
}

fn close_main(app: &AppHandle) {
    hide_main(app);
    let a = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(200));
        let keep = engine(&a).call("GET", "/api/config", None, Duration::from_secs(2)).ok()
            .and_then(|c| c.pointer("/settings/keepRunning").and_then(|v| v.as_bool())).unwrap_or(true);
        if !keep { quit(&a); }
    });
}

#[tauri::command]
fn get_engine(app: AppHandle) -> engine::EngineInfo {
    engine(&app).snapshot()
}

#[tauri::command]
fn show_window(app: AppHandle) {
    show_main(&app);
}

#[tauri::command]
fn hide_window(app: AppHandle) {
    close_main(&app);
}

#[tauri::command]
async fn quit_app(app: AppHandle) {
    quit(&app);
}

#[tauri::command]
fn get_autostart(app: AppHandle) -> bool {
    app.autolaunch().is_enabled().unwrap_or(false)
}

#[tauri::command]
fn set_autostart(app: AppHandle, enabled: bool) -> Result<bool, String> {
    let al = app.autolaunch();
    if enabled { al.enable() } else { al.disable() }.map_err(|e| e.to_string())?;
    Ok(al.is_enabled().unwrap_or(false))
}

#[tauri::command]
async fn check_update(app: AppHandle) -> Result<UpdateInfo, String> {
    run_update_check(&app, true).await
}

#[tauri::command]
async fn install_update(app: AppHandle) -> Result<(), String> {
    let pending = app.state::<Shell>().pending_update.lock().unwrap().take();
    let updater = app.updater().map_err(|e| e.to_string())?;
    let update = updater.check().await.map_err(|e| e.to_string())?.ok_or("No update available")?;
    let bytes = match pending {
        Some((_, b)) => b,
        None => update.download(|_, _| {}, || {}).await.map_err(|e| e.to_string())?,
    };
    engine(&app).shutdown(true);
    update.install(bytes).map_err(|e| e.to_string())?;
    app.restart();
}

/// CPU % and memory for the shell, the engine and each running AI app. CPU is measured since the
/// previous call, so Studio polls it only while the Performance details panel is open.
#[tauri::command]
fn perf_snapshot(app: AppHandle) -> serde_json::Value {
    use sysinfo::{ProcessRefreshKind, ProcessesToUpdate, System};
    let shell = app.state::<Shell>();
    let mut guard = shell.perf.lock().unwrap();
    let sys = guard.get_or_insert_with(System::new);
    sys.refresh_processes_specifics(ProcessesToUpdate::All, true, ProcessRefreshKind::nothing().with_cpu().with_memory());
    let cpus = std::thread::available_parallelism().map(|n| n.get()).unwrap_or(1) as f32;
    let me = std::process::id();
    let engine_pid = engine(&app).snapshot().pid;
    let hosts = ["chatgpt", "codex", "claude", "deepseek", "antigravity", "opencode", "msedge", "cursor", "grok"];
    let mut out = serde_json::Map::new();
    let mut apps: std::collections::BTreeMap<String, (f32, u64)> = Default::default();
    let mut studio_pids = std::collections::HashSet::from([me]);
    loop {
        let before = studio_pids.len();
        for (pid, p) in sys.processes() {
            if p.name().to_string_lossy().to_lowercase().starts_with("msedgewebview2")
                && p.parent().map(|parent| studio_pids.contains(&parent.as_u32())).unwrap_or(false) {
                studio_pids.insert(pid.as_u32());
            }
        }
        if before == studio_pids.len() { break; }
    }
    let (mut shell_cpu, mut shell_mem, mut eng_cpu, mut eng_mem) = (0f32, 0u64, 0f32, 0u64);
    for (pid, p) in sys.processes() {
        let name = p.name().to_string_lossy().to_lowercase();
        let pid = pid.as_u32();
        let cpu = p.cpu_usage() / cpus;
        let mem = p.memory();
        if studio_pids.contains(&pid) {
            shell_cpu += cpu;
            shell_mem += mem;
        } else if pid == engine_pid {
            eng_cpu += cpu;
            eng_mem += mem;
        } else if let Some(h) = hosts.iter().find(|h| name.starts_with(*h)) {
            let e = apps.entry(h.to_string()).or_default();
            e.0 += cpu;
            e.1 += mem;
        }
    }
    out.insert("shell".into(), serde_json::json!({ "cpu": shell_cpu, "rssMB": shell_mem / 1_048_576 }));
    out.insert("engine".into(), serde_json::json!({ "cpu": eng_cpu, "rssMB": eng_mem / 1_048_576 }));
    out.insert("apps".into(), serde_json::json!(apps.into_iter().map(|(k, (c, m))| serde_json::json!({ "name": k, "cpu": c, "rssMB": m / 1_048_576 })).collect::<Vec<_>>()));
    serde_json::Value::Object(out)
}

async fn run_update_check(app: &AppHandle, manual: bool) -> Result<UpdateInfo, String> {
    let current = app.package_info().version.to_string();
    let none = |error: String| UpdateInfo { available: false, version: String::new(), notes: String::new(), downloaded: false, current: current.clone(), error };
    let updater = app.updater().map_err(|e| e.to_string())?;
    let update = match updater.check().await {
        Ok(u) => u,
        Err(e) => {
            log::warn!("update check: {e}");
            let msg = update_error(&e.to_string()).unwrap_or_default();
            if manual { let _ = app.emit("update", none(msg.clone())); }
            return Ok(none(msg));
        }
    };
    let Some(update) = update else {
        return Ok(none(String::new()));
    };
    let auto = engine(app)
        .call("GET", "/api/config", None, Duration::from_secs(3))
        .ok()
        .and_then(|c| c.pointer("/settings/autoUpdate").and_then(|v| v.as_bool()))
        .unwrap_or(true);
    let mut info = UpdateInfo { available: true, version: update.version.clone(), notes: update.body.clone().unwrap_or_default(), downloaded: false, current: current.clone(), error: String::new() };
    if auto {
        // Download silently; it installs on the next quit.
        if let Ok(bytes) = update.download(|_, _| {}, || {}).await {
            *app.state::<Shell>().pending_update.lock().unwrap() = Some((update.version.clone(), bytes));
            info.downloaded = true;
        }
    }
    let _ = app.emit("update", info.clone());
    Ok(info)
}

fn quit(app: &AppHandle) {
    log::info!("quit requested");
    engine(app).shutdown(true);
    let pending = app.state::<Shell>().pending_update.lock().unwrap().take();
    if let Some((version, bytes)) = pending {
        log::info!("installing update {version} on quit");
        let app2 = app.clone();
        tauri::async_runtime::block_on(async move {
            if let Ok(updater) = app2.updater() {
                if let Ok(Some(update)) = updater.check().await {
                    let _ = update.install(bytes);
                }
            }
        });
    }
    app.exit(0);
}

fn set_theme(app: &AppHandle, id: &str) {
    let _ = engine(app).call("PATCH", "/api/config", Some(serde_json::json!({ "themeId": id })), Duration::from_secs(3));
}

fn toggle_pause(app: &AppHandle) {
    let e = engine(app);
    let enabled = e
        .call("GET", "/api/config", None, Duration::from_secs(3))
        .ok()
        .and_then(|c| c.get("enabled").and_then(|v| v.as_bool()))
        .unwrap_or(true);
    let _ = e.call("PATCH", "/api/config", Some(serde_json::json!({ "enabled": !enabled })), Duration::from_secs(3));
    if let Some(item) = app.state::<Shell>().paused_item.lock().unwrap().as_ref() {
        let _ = item.set_checked(enabled);
    }
}

fn build_tray(app: &AppHandle) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "Open Livery", true, None::<&str>)?;
    let pause = CheckMenuItem::with_id(app, "pause", "Pause all", true, false, None::<&str>)?;
    let mut themes = Vec::new();
    for (id, name) in FAVOURITES {
        themes.push(MenuItem::with_id(app, format!("theme:{id}"), name, true, None::<&str>)?);
    }
    let theme_refs: Vec<&dyn tauri::menu::IsMenuItem<tauri::Wry>> = themes.iter().map(|m| m as &dyn tauri::menu::IsMenuItem<tauri::Wry>).collect();
    let theme_menu = Submenu::with_items(app, "Theme", true, &theme_refs)?;
    let updates = MenuItem::with_id(app, "updates", "Check for updates", true, None::<&str>)?;
    let quit_i = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let sep2 = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(app, &[&open, &pause, &theme_menu, &sep, &updates, &sep2, &quit_i])?;
    *app.state::<Shell>().paused_item.lock().unwrap() = Some(pause.clone());

    let icon_bytes: &[u8] = if win::light_taskbar() { include_bytes!("../icons/tray-black.png") } else { include_bytes!("../icons/tray-white.png") };
    let icon = tauri::image::Image::from_bytes(icon_bytes)?;
    TrayIconBuilder::with_id("livery")
        .icon(icon)
        .tooltip("Livery")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, ev| {
            let id = ev.id().as_ref().to_string();
            match id.as_str() {
                "open" => show_main(app),
                "pause" => {
                    let a = app.clone();
                    std::thread::spawn(move || toggle_pause(&a));
                }
                "updates" => {
                    let a = app.clone();
                    tauri::async_runtime::spawn(async move {
                        match run_update_check(&a, true).await {
                            Ok(i) if !i.available && i.error.is_empty() => {
                                let _ = a.emit("toast", format!("Livery is up to date ({})", i.current));
                            }
                            Ok(i) if !i.available => {
                                let _ = a.emit("toast", i.error);
                            }
                            Err(_) => {
                                let _ = a.emit("toast", "Couldn't check for updates. Check your internet connection and try again.");
                            }
                            _ => {}
                        }
                        show_main(&a);
                    });
                }
                "quit" => {
                    let a = app.clone();
                    std::thread::spawn(move || quit(&a));
                }
                t if t.starts_with("theme:") => {
                    let a = app.clone();
                    let id = t[6..].to_string();
                    std::thread::spawn(move || set_theme(&a, &id));
                }
                _ => {}
            }
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                show_main(tray.app_handle());
            }
        })
        .build(app)?;
    Ok(())
}

fn on_hotkey(app: &AppHandle) {
    let a = app.clone();
    std::thread::spawn(move || {
        let exe = win::foreground_exe().unwrap_or_default();
        if exe.to_lowercase().ends_with("livery.exe") {
            show_main(&a);
            return;
        }
        let handled = engine(&a)
            .call("POST", "/api/panel/toggle", Some(serde_json::json!({ "exe": exe })), Duration::from_secs(4))
            .ok()
            .and_then(|v| v.get("handled").and_then(|h| h.as_bool()))
            .unwrap_or(false);
        if !handled {
            show_main(&a);
        }
    });
}

/// Tells the engine when Windows switches between AC and battery (battery saver).
fn watch_power(app: AppHandle) {
    std::thread::spawn(move || {
        let mut last: Option<bool> = None;
        loop {
            let now = win::on_battery();
            if last != Some(now) {
                if engine(&app).call("POST", "/api/power", Some(serde_json::json!({ "onBattery": now })), Duration::from_secs(3)).is_ok() {
                    last = Some(now);
                }
            }
            std::thread::sleep(Duration::from_secs(30));
        }
    });
}

fn schedule_updates(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_secs(8)).await;
        loop {
            if let Ok(info) = run_update_check(&app, false).await {
                if info.available && info.downloaded {
                    log::info!("installing required update {}", info.version);
                    let pending = app.state::<Shell>().pending_update.lock().unwrap().take();
                    if let (Some((_, bytes)), Ok(updater)) = (pending, app.updater()) {
                        if let Ok(Some(update)) = updater.check().await {
                            engine(&app).shutdown(false);
                            if update.install(bytes).is_ok() {
                                app.restart();
                            }
                        }
                    }
                }
            }
            tokio::time::sleep(Duration::from_secs(6 * 3600)).await;
        }
    });
}

/// Writes every panic, with its location and a backtrace, to logs/shell-panic.log (and the log
/// plugin once it is up), so a crash on a user's PC always leaves a trace.
fn install_panic_hook(log_dir: std::path::PathBuf) {
    let default = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        let bt = std::backtrace::Backtrace::force_capture();
        let line = format!("[{}] panic: {info}
{bt}
", chrono_now());
        log::error!("panic: {info}");
        let _ = std::fs::create_dir_all(&log_dir);
        if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(log_dir.join("shell-panic.log")) {
            use std::io::Write;
            let _ = f.write_all(line.as_bytes());
        }
        default(info);
    }));
}

fn chrono_now() -> String {
    let secs = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    format!("unix {secs}")
}

pub fn run() {
    let hidden = std::env::args().any(|a| a == "--hidden");
    let eng = Engine::new();
    let log_dir = std::env::var("APPDATA").map(|a| std::path::PathBuf::from(a).join("Livery").join("logs")).unwrap_or_default();
    install_panic_hook(log_dir.clone());

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            if args.iter().any(|a| a == "--quit") {
                let a = app.clone();
                std::thread::spawn(move || quit(&a));
            } else { show_main(app); }
        }))
        .plugin(
            tauri_plugin_log::Builder::new()
                .clear_targets()
                .target(tauri_plugin_log::Target::new(tauri_plugin_log::TargetKind::Folder { path: log_dir, file_name: Some("shell".into()) }))
                .max_file_size(2_000_000)
                .rotation_strategy(tauri_plugin_log::RotationStrategy::KeepSome(5))
                .level(log::LevelFilter::Info)
                .build(),
        )
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, Some(vec!["--hidden"])))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _shortcut, event| {
                    if event.state() == ShortcutState::Pressed {
                        on_hotkey(app);
                    }
                })
                .build(),
        )
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_window_state::Builder::new().with_denylist(&[overlay::LABEL]).with_state_flags(tauri_plugin_window_state::StateFlags::SIZE | tauri_plugin_window_state::StateFlags::POSITION | tauri_plugin_window_state::StateFlags::MAXIMIZED).build())
        .plugin(tauri_plugin_opener::init())
        .manage(eng.clone())
        .manage(Shell::default())
        .manage(overlay::Overlay::default())
        .invoke_handler(tauri::generate_handler![get_engine, show_window, hide_window, quit_app, get_autostart, set_autostart, check_update, install_update, perf_snapshot, overlay::overlay_hit, overlay::overlay_ready, overlay::overlay_log])
        .setup(move |app| {
            let handle = app.handle().clone();
            if std::env::args().any(|a| a == "--quit") { handle.exit(0); return Ok(()); }
            engine::supervise(handle.clone(), eng.clone());
            build_tray(&handle)?;
            if let Err(e) = handle.global_shortcut().register(Shortcut::new(Some(Modifiers::CONTROL | Modifiers::ALT), Code::Space)) {
                log::warn!("hotkey Ctrl+Alt+Space unavailable: {e}");
            }
            if let Some(w) = app.get_webview_window("main") {
                #[cfg(windows)]
                {
                    if window_vibrancy::apply_mica(&w, Some(true)).is_err() {
                        let _ = window_vibrancy::apply_acrylic(&w, Some((0, 0, 0, 160)));
                    }
                }
                if !hidden {
                    let w2 = w.clone();
                    // The UI shows the window on first paint; this is the fallback.
                    std::thread::spawn(move || {
                        std::thread::sleep(Duration::from_millis(1500));
                        if !w2.is_visible().unwrap_or(true) {
                            let _ = w2.show();
                            let _ = w2.set_focus();
                        }
                    });
                }
            }
            // Livery's corner panel over Claude Desktop (Claude itself is themed through its plugin API).
            if let Err(e) = overlay::create(&handle) { log::warn!("claude panel window: {e}"); }
            watch_power(handle.clone());
            if hidden { hide_main(&handle); }
            schedule_updates(handle.clone());
            log::info!("Livery {} started (hidden={hidden})", handle.package_info().version);
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                if window.label() == overlay::LABEL { api.prevent_close(); return; }
                // Closing hides to the tray; the engine keeps apps themed.
                api.prevent_close();
                close_main(window.app_handle());
            }
        })
        .build(tauri::generate_context!())
        .expect("error while building Livery")
        .run(|app, event| {
            if let tauri::RunEvent::ExitRequested { api, code, .. } = &event {
                if code.is_none() {
                    api.prevent_exit();
                }
                let _ = app;
            }
        });
}
