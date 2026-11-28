//! Engine sidecar supervision.
//!
//! Spawns `livery-engine.exe engine.cjs` (official node.exe, renamed), reads its port from the
//! `LIVERY_READY port=… token=… media=…` line, health-checks `/api/health` every 10 s and restarts
//! it with backoff (1 s, 2 s, 5 s, 10 s, then every 30 s) when it dies. The child is placed in a
//! Job Object with KILL_ON_JOB_CLOSE so it can never outlive the shell.

use serde::Serialize;
use std::io::{BufRead, BufReader};
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};

#[derive(Clone, Serialize, Default, Debug)]
pub struct EngineInfo {
    pub port: u16,
    pub token: String,
    pub media: String,
    pub status: String,
    pub restarts: u32,
    pub pid: u32,
    pub error: String,
}

pub struct Engine {
    pub info: Mutex<EngineInfo>,
    child: Mutex<Option<Child>>,
    stopping: AtomicBool,
    #[cfg(windows)]
    job: Mutex<isize>,
}

pub type SharedEngine = Arc<Engine>;

const BACKOFF: [u64; 4] = [1, 2, 5, 10];

impl Engine {
    pub fn new() -> SharedEngine {
        Arc::new(Engine {
            info: Mutex::new(EngineInfo { status: "starting".into(), ..Default::default() }),
            child: Mutex::new(None),
            stopping: AtomicBool::new(false),
            #[cfg(windows)]
            job: Mutex::new(create_job()),
        })
    }

    pub fn snapshot(&self) -> EngineInfo {
        self.info.lock().unwrap().clone()
    }

    pub fn base(&self) -> Option<(String, String)> {
        let i = self.info.lock().unwrap();
        if i.port == 0 || i.status != "ready" {
            return None;
        }
        Some((format!("http://127.0.0.1:{}", i.port), i.token.clone()))
    }

    /// Authenticated JSON request to the engine. Never blocks longer than `timeout`.
    pub fn call(&self, method: &str, path: &str, body: Option<serde_json::Value>, timeout: Duration) -> Result<serde_json::Value, String> {
        let (base, token) = self.base().ok_or("engine offline")?;
        let agent = ureq::AgentBuilder::new().timeout(timeout).build();
        let req = agent.request(method, &format!("{base}{path}")).set("Authorization", &format!("Bearer {token}"));
        let res = match body {
            Some(b) => req.send_json(b),
            None => req.call(),
        }
        .map_err(|e| e.to_string())?;
        res.into_json::<serde_json::Value>().map_err(|e| e.to_string())
    }

    fn set_status(&self, app: &AppHandle, status: &str, error: &str) {
        let snap = {
            let mut i = self.info.lock().unwrap();
            i.status = status.into();
            i.error = error.into();
            i.clone()
        };
        let _ = app.emit("engine", snap);
    }

    /// Asks the engine to remove its styles everywhere and exit, then makes sure it is gone.
    pub fn shutdown(&self, remove_injected: bool) {
        self.stopping.store(true, Ordering::SeqCst);
        let _ = self.call("POST", "/api/shutdown", Some(serde_json::json!({ "removeInjected": remove_injected })), Duration::from_secs(3));
        let deadline = Instant::now() + Duration::from_secs(4);
        loop {
            let done = {
                let mut c = self.child.lock().unwrap();
                match c.as_mut() {
                    Some(ch) => matches!(ch.try_wait(), Ok(Some(_))),
                    None => true,
                }
            };
            if done || Instant::now() > deadline {
                break;
            }
            thread::sleep(Duration::from_millis(100));
        }
        if let Some(mut ch) = self.child.lock().unwrap().take() {
            let _ = ch.kill();
            let _ = ch.wait();
        }
    }

    fn spawn(&self, app: &AppHandle, token: &str) -> Result<(), String> {
        let (exe, script, res) = paths(app)?;
        let mut cmd = Command::new(&exe);
        cmd.arg(&script)
            .env("LIVERY_TOKEN", token)
            .env("LIVERY_PARENT_PID", std::process::id().to_string())
            .env("LIVERY_RESOURCES", &res)
            .env("LIVERY_FFMPEG", res.join("bin").join("ffmpeg.exe"))
            .env("LIVERY_ENGINE_MAIN", "1")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x0800_0000;
            cmd.creation_flags(CREATE_NO_WINDOW);
        }
        let mut child = cmd.spawn().map_err(|e| format!("spawn {}: {e}", exe.display()))?;
        if let Some(stderr) = child.stderr.take() {
            thread::spawn(move || {
                for line in BufReader::new(stderr).lines().map_while(Result::ok) {
                    log::warn!("engine stderr: {}", line);
                }
            });
        }
        #[cfg(windows)]
        assign_to_job(*self.job.lock().unwrap(), &child);
        let stdout = child.stdout.take().ok_or("no stdout")?;
        let pid = child.id();
        *self.child.lock().unwrap() = Some(child);

        // Wait for the ready line (max 20 s).
        let (tx, rx) = std::sync::mpsc::channel::<String>();
        let shell_app = app.clone();
        thread::spawn(move || {
            let mut reader = BufReader::new(stdout);
            let mut line = String::new();
            loop {
                line.clear();
                match reader.read_line(&mut line) {
                    Ok(0) | Err(_) => break,
                    Ok(_) => {
                        if line.starts_with("LIVERY_READY") {
                            let _ = tx.send(line.trim().to_string());
                        } else if line.trim() == "LIVERY_OPEN_STUDIO" {
                            crate::show_main(&shell_app);
                        }
                    }
                }
            }
        });
        let ready = rx.recv_timeout(Duration::from_secs(20)).map_err(|_| "engine did not report ready".to_string())?;
        let field = |k: &str| ready.split_whitespace().find_map(|p| p.strip_prefix(&format!("{k}="))).unwrap_or("").to_string();
        let port: u16 = field("port").parse().map_err(|_| "bad port")?;
        {
            let mut i = self.info.lock().unwrap();
            i.port = port;
            i.token = token.to_string();
            i.media = field("media");
            i.pid = pid;
        }
        Ok(())
    }

    fn alive(&self) -> bool {
        let mut c = self.child.lock().unwrap();
        match c.as_mut() {
            Some(ch) => matches!(ch.try_wait(), Ok(None)),
            None => false,
        }
    }

    fn healthy(&self) -> bool {
        let port = self.info.lock().unwrap().port;
        if port == 0 {
            return false;
        }
        let agent = ureq::AgentBuilder::new().timeout(Duration::from_secs(3)).build();
        agent.get(&format!("http://127.0.0.1:{port}/api/health")).call().map(|r| r.status() == 200).unwrap_or(false)
    }
}

fn paths(app: &AppHandle) -> Result<(PathBuf, PathBuf, PathBuf), String> {
    let res_dir = app.path().resource_dir().map_err(|e| e.to_string())?;
    let mut res = res_dir.join("engine");
    // Dev builds run from target/debug; fall back to the source resources folder.
    if !res.join("engine.cjs").exists() {
        res = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("resources").join("engine");
    }
    let exe_dir = std::env::current_exe().map_err(|e| e.to_string())?.parent().map(|p| p.to_path_buf()).ok_or("no exe dir")?;
    let mut exe = exe_dir.join("livery-engine.exe");
    if !exe.exists() {
        exe = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("binaries").join("livery-engine-x86_64-pc-windows-msvc.exe");
    }
    // Node resolves verbatim Win32 paths incorrectly (lstat 'D:'). Tauri returns these for
    // resource_dir; pass ordinary absolute paths and a stable working directory to the sidecar.
    let normal = |p: PathBuf| PathBuf::from(p.to_string_lossy().trim_start_matches(r"\\?\").to_string());
    Ok((normal(exe), normal(res.join("engine.cjs")), normal(res)))
}

/// Runs forever on its own thread: spawn, watch, restart with backoff.
pub fn supervise(app: AppHandle, engine: SharedEngine) {
    thread::spawn(move || {
        let mut failures: usize = 0;
        loop {
            if engine.stopping.load(Ordering::SeqCst) {
                return;
            }
            let token = random_token();
            engine.set_status(&app, "starting", "");
            match engine.spawn(&app, &token) {
                Ok(()) => {
                    failures = 0;
                    engine.set_status(&app, "ready", "");
                    log::info!("engine ready on port {}", engine.snapshot().port);
                    let mut last_health = Instant::now();
                    let mut bad_health = 0;
                    loop {
                        thread::sleep(Duration::from_millis(250));
                        if engine.stopping.load(Ordering::SeqCst) {
                            return;
                        }
                        if !engine.alive() {
                            log::warn!("engine exited");
                            break;
                        }
                        if last_health.elapsed() >= Duration::from_secs(10) {
                            last_health = Instant::now();
                            if engine.healthy() {
                                bad_health = 0;
                            } else {
                                bad_health += 1;
                                if bad_health >= 3 {
                                    log::warn!("engine unhealthy, restarting");
                                    if let Some(mut ch) = engine.child.lock().unwrap().take() {
                                        let _ = ch.kill();
                                        let _ = ch.wait();
                                    }
                                    break;
                                }
                            }
                        }
                    }
                }
                Err(e) => {
                    log::error!("engine failed to start: {e}");
                    if let Some(mut ch) = engine.child.lock().unwrap().take() {
                        let _ = ch.kill();
                        let _ = ch.wait();
                    }
                    engine.set_status(&app, "error", &e);
                }
            }
            if engine.stopping.load(Ordering::SeqCst) {
                return;
            }
            engine.info.lock().unwrap().restarts += 1;
            engine.set_status(&app, "restarting", "");
            let wait = BACKOFF.get(failures).copied().unwrap_or(30);
            failures += 1;
            thread::sleep(Duration::from_secs(wait));
        }
    });
}

fn random_token() -> String {
    use rand::RngCore;
    let mut b = [0u8; 24];
    rand::thread_rng().fill_bytes(&mut b);
    b.iter().map(|x| format!("{x:02x}")).collect()
}

#[cfg(windows)]
fn create_job() -> isize {
    use windows_sys::Win32::System::JobObjects::*;
    unsafe {
        let job = CreateJobObjectW(std::ptr::null(), std::ptr::null());
        if job.is_null() {
            return 0;
        }
        let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
        // Only the engine belongs to Livery's lifetime. AI apps launched by the engine must
        // survive Quit/updates; otherwise closing Livery kills the user's entire dashboard.
        info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE | JOB_OBJECT_LIMIT_SILENT_BREAKAWAY_OK;
        SetInformationJobObject(
            job,
            JobObjectExtendedLimitInformation,
            &info as *const _ as *const core::ffi::c_void,
            std::mem::size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
        );
        job as isize
    }
}

#[cfg(windows)]
fn assign_to_job(job: isize, child: &Child) {
    use std::os::windows::io::AsRawHandle;
    use windows_sys::Win32::System::JobObjects::AssignProcessToJobObject;
    if job == 0 {
        return;
    }
    unsafe {
        AssignProcessToJobObject(job as _, child.as_raw_handle() as _);
    }
}
