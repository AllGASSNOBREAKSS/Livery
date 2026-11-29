//! Livery's corner panel for Claude Desktop. Claude can't be entered (its theme comes through Claude Code's plugin
//! API), so Livery keeps a small transparent window of its own on Claude's bottom-right corner: the same orb and
//! panel as in ChatGPT or DeepSeek (ui/overlay.html runs the runtime in panel-only mode).
//!
//! The window is owned by Claude's main window, so it sits just above Claude, moves with it in the z-order and
//! hides when Claude is minimised. Clicks go through it to Claude everywhere except on the orb and the open panel.
//! Nothing in Claude's process or files is touched: this only reads the window's position.

use serde::Deserialize;
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindowBuilder};

pub const LABEL: &str = "claude-panel";
/// The panel's width (320) and edges (16 each), and the tallest it gets, in CSS px.
const W_LOG: f64 = 352.0;
const H_LOG: f64 = 660.0;

#[derive(Deserialize, Clone, Default, Debug)]
pub struct HitState {
    pub visible: bool,
    pub open: bool,
    pub orb: Option<[f64; 4]>,
    pub panel: Option<[f64; 4]>,
}

#[derive(Default)]
pub struct Overlay {
    pub hit: Mutex<HitState>,
}

/// The panel page reports what went wrong (it has no console in a release build).
#[tauri::command]
pub fn overlay_log(msg: String) {
    log::warn!("claude panel: {}", msg.chars().take(300).collect::<String>());
}

#[tauri::command]
pub fn overlay_hit(app: AppHandle, state: HitState) {
    if let Some(o) = app.try_state::<Overlay>() {
        *o.hit.lock().unwrap_or_else(|e| e.into_inner()) = state;
    }
}

/// The page is ready: load the runtime into it. (Its own policy runs only Livery's bundled scripts; the runtime ships
/// with the engine resources, so the shell evaluates it.)
#[tauri::command]
pub fn overlay_ready(app: AppHandle) -> Result<(), String> {
    let res = app.path().resource_dir().map_err(|e| e.to_string())?;
    let file = PathFix::normal(res.join("engine").join("runtime").join("livery-runtime.js"));
    let code = std::fs::read_to_string(&file).map_err(|e| format!("{}: {e}", file.display()))?;
    let w = app.get_webview_window(LABEL).ok_or("no panel window")?;
    w.eval(&code).map_err(|e| e.to_string())
}

struct PathFix;
impl PathFix {
    fn normal(p: std::path::PathBuf) -> std::path::PathBuf {
        std::path::PathBuf::from(p.to_string_lossy().trim_start_matches(r"\\?\").to_string())
    }
}

pub fn create(app: &AppHandle) -> tauri::Result<()> {
    let w = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("overlay.html".into()))
        .title("Livery panel")
        .transparent(true)
        .decorations(false)
        .shadow(false)
        .resizable(false)
        .skip_taskbar(true)
        .focused(false)
        .visible(false)
        .inner_size(W_LOG, 200.0)
        .build()?;
    let _ = w.set_ignore_cursor_events(true);
    #[cfg(windows)]
    track(app.clone());
    Ok(())
}

#[cfg(windows)]
mod claude {
    use windows_sys::Win32::Foundation::{CloseHandle, BOOL, HWND, LPARAM, RECT};
    use windows_sys::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_EXTENDED_FRAME_BOUNDS};
    use windows_sys::Win32::System::Threading::{OpenProcess, QueryFullProcessImageNameW, PROCESS_QUERY_LIMITED_INFORMATION};
    use windows_sys::Win32::UI::WindowsAndMessaging::*;

    fn exe_of(hwnd: HWND) -> String {
        unsafe {
            let mut pid = 0u32;
            GetWindowThreadProcessId(hwnd, &mut pid);
            if pid == 0 { return String::new(); }
            let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
            if h.is_null() { return String::new(); }
            let mut buf = [0u16; 1024];
            let mut len = buf.len() as u32;
            let ok = QueryFullProcessImageNameW(h, 0, buf.as_mut_ptr(), &mut len);
            CloseHandle(h);
            if ok == 0 { return String::new(); }
            String::from_utf16_lossy(&buf[..len as usize]).to_lowercase()
        }
    }

    struct Found { hwnd: HWND, area: i64 }

    unsafe extern "system" fn each(hwnd: HWND, lp: LPARAM) -> BOOL {
        let f = &mut *(lp as *mut Found);
        if IsWindowVisible(hwnd) == 0 || GetWindowTextLengthW(hwnd) == 0 { return 1; }
        if !GetWindow(hwnd, GW_OWNER).is_null() { return 1; }
        let mut cls = [0u16; 64];
        let n = GetClassNameW(hwnd, cls.as_mut_ptr(), cls.len() as i32);
        if String::from_utf16_lossy(&cls[..n.max(0) as usize]) != "Chrome_WidgetWin_1" { return 1; }
        let exe = exe_of(hwnd);
        // Claude Desktop's own window (the packaged app or a classic install), never the Claude Code CLI.
        if !exe.ends_with("\\claude.exe") || exe.contains("claude-code") { return 1; }
        let mut r: RECT = std::mem::zeroed();
        GetWindowRect(hwnd, &mut r);
        let area = (r.right - r.left) as i64 * (r.bottom - r.top) as i64;
        if area > f.area { f.hwnd = hwnd; f.area = area; }
        1
    }

    /// Claude's main window, its visible frame in physical px, and whether it is minimised.
    pub fn main_window() -> Option<(HWND, RECT, bool)> {
        unsafe {
            let mut f = Found { hwnd: std::ptr::null_mut(), area: 0 };
            EnumWindows(Some(each), &mut f as *mut Found as LPARAM);
            if f.hwnd.is_null() { return None; }
            let mut r: RECT = std::mem::zeroed();
            if DwmGetWindowAttribute(f.hwnd, DWMWA_EXTENDED_FRAME_BOUNDS as u32, &mut r as *mut RECT as *mut _, std::mem::size_of::<RECT>() as u32) != 0 {
                GetWindowRect(f.hwnd, &mut r);
            }
            Some((f.hwnd, r, IsIconic(f.hwnd) != 0))
        }
    }

    pub fn still_window(h: HWND) -> bool { unsafe { IsWindow(h) != 0 } }
    pub fn is_visible(h: HWND) -> bool { unsafe { IsWindowVisible(h) != 0 } }

    pub fn set_owner(overlay: HWND, owner: HWND) {
        unsafe { SetWindowLongPtrW(overlay, GWLP_HWNDPARENT, owner as isize); }
    }

    pub fn show_quietly(h: HWND, show: bool) {
        unsafe { ShowWindow(h, if show { SW_SHOWNOACTIVATE } else { SW_HIDE }); }
    }

    pub fn cursor() -> (i32, i32) {
        unsafe {
            let mut p = std::mem::zeroed();
            GetCursorPos(&mut p);
            (p.x, p.y)
        }
    }

    /// A click-through window is a layered one, and Windows draws a layered window only once its opacity is set.
    pub fn opaque_layer(h: HWND) {
        unsafe { SetLayeredWindowAttributes(h, 0, 255, LWA_ALPHA); }
    }

    pub fn foreground() -> HWND { unsafe { GetForegroundWindow() } }
    pub fn owner_of(h: HWND) -> HWND { unsafe { GetWindow(h, GW_OWNER) } }
}

/// Keeps the panel window on Claude's corner, shows it only while Claude's window is up, and passes clicks through
/// outside the orb and panel. About 30 checks a second while Claude is open (each a few microseconds), one a second
/// otherwise.
#[cfg(windows)]
fn track(app: AppHandle) {
    std::thread::spawn(move || loop {
        let a = app.clone();
        if let Err(e) = std::panic::catch_unwind(std::panic::AssertUnwindSafe(move || track_loop(a))) {
            log::warn!("claude panel tracker restarted after: {:?}", e.downcast_ref::<&str>().copied().or(e.downcast_ref::<String>().map(|s| s.as_str())));
        }
        std::thread::sleep(Duration::from_secs(1));
    });
}

#[cfg(windows)]
fn track_loop(app: AppHandle) {
    {
        let mut owner: isize = 0;
        let mut why = String::new();
        let mut passthrough = true;
        let mut layered = false;
        let mut last_geo = (0i32, 0i32, 0u32, 0u32);
        let mut scan_at = std::time::Instant::now();
        let mut found: Option<isize> = None;
        loop {
            let Some(w) = app.get_webview_window(LABEL) else { std::thread::sleep(Duration::from_secs(1)); continue };
            let Ok(hwnd) = w.hwnd() else { std::thread::sleep(Duration::from_secs(1)); continue };
            let me = hwnd.0 as windows_sys::Win32::Foundation::HWND;
            let hit = app.state::<Overlay>().hit.lock().unwrap_or_else(|e| e.into_inner()).clone();
            // what the window really shows (Windows also hides owned windows, e.g. while Claude is minimised)
            let shown = claude::is_visible(me);

            // Find Claude's window again every second, or at once when the one we had is gone.
            if found.map_or(true, |h| !claude::still_window(h as _)) || scan_at.elapsed() > Duration::from_secs(1) {
                found = claude::main_window().map(|(h, _, _)| h as isize);
                scan_at = std::time::Instant::now();
            }
            let target = found.and_then(|_| claude::main_window());
            let Some((ch, r, minimised)) = target.filter(|_| hit.visible) else {
                let now = if target.is_none() { "Claude window not found" } else { "panel not ready" };
                if why != now { log::info!("claude panel hidden: {now}"); why = now.into(); }
                if shown { claude::show_quietly(me, false); }
                std::thread::sleep(Duration::from_millis(if hit.visible { 1000 } else { 300 }));
                continue;
            };
            if ch as isize != owner {
                claude::set_owner(me, ch);
                owner = ch as isize;
            }
            if minimised {
                if why != "minimised" { why = "minimised".into(); }
                if shown { claude::show_quietly(me, false); }
                std::thread::sleep(Duration::from_millis(250));
                continue;
            }
            let scale = w.scale_factor().unwrap_or(1.0);
            let cw = (r.right - r.left).max(1) as f64;
            let ch_px = (r.bottom - r.top).max(1) as f64;
            let ww = (W_LOG * scale).min(cw).round() as u32;
            let hh = (H_LOG * scale).min(ch_px - 48.0 * scale).max(120.0 * scale).round() as u32;
            let x = r.right - ww as i32;
            let y = r.bottom - hh as i32;
            if (x, y, ww, hh) != last_geo {
                let _ = w.set_size(PhysicalSize::new(ww, hh));
                let _ = w.set_position(PhysicalPosition::new(x, y));
                last_geo = (x, y, ww, hh);
            }
            if !shown {
                claude::show_quietly(me, true);
                layered = false; // set the layer opacity again after a show
                if why != "shown" { log::info!("claude panel shown"); why = "shown".into(); }
            }

            // Clicks: the orb and the open panel take them; everything else goes to Claude.
            let (cx, cy) = claude::cursor();
            let lx = (cx - x) as f64 / scale;
            let ly = (cy - y) as f64 / scale;
            let inside = |b: Option<[f64; 4]>| b.map_or(false, |[bx, by, bw, bh]| lx >= bx && ly >= by && lx <= bx + bw && ly <= by + bh);
            let want = !(inside(hit.orb) || (hit.open && inside(hit.panel)));
            if want != passthrough || !layered {
                let _ = w.set_ignore_cursor_events(want);
                claude::opaque_layer(me);
                passthrough = want;
                layered = true;
            }
            let busy = claude::foreground() == ch || claude::foreground() == me || claude::owner_of(claude::foreground()) == ch;
            std::thread::sleep(Duration::from_millis(if busy { 33 } else { 120 }));
        }
    }
}
