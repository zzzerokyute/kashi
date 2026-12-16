use serde::Serialize;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::Manager;

const UTAKIT_GIT_SPEC: &str = "utakit[server] @ git+https://github.com/zzzerokyute/utakit.git";
const UTAKIT_PYTHON_VERSION: &str = "3.14";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackendInfo {
    pub base_url: String,
    pub status: String,
    pub error: Option<String>,
    pub data_dir: String,
    pub launch_mode: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageInfo {
    pub songs_dir: String,
    pub models_dir: String,
    pub songs_bytes: u64,
    pub models_bytes: u64,
    pub song_count: usize,
}

#[derive(Debug)]
struct BackendInner {
    info: BackendInfo,
    child: Option<Child>,
    data_dir: PathBuf,
    cache_dir: PathBuf,
    resource_dir: Option<PathBuf>,
}

#[derive(Clone)]
pub struct BackendManager {
    inner: Arc<Mutex<BackendInner>>,
}

impl BackendManager {
    pub fn new(app: &tauri::AppHandle) -> Self {
        let data_dir = app
            .path()
            .app_data_dir()
            .unwrap_or_else(|_| PathBuf::from(".kashi-data"))
            .join("songs");
        let cache_dir = app
            .path()
            .app_cache_dir()
            .unwrap_or_else(|_| PathBuf::from(".kashi-cache"))
            .join("models");
        let resource_dir = app.path().resource_dir().ok();

        let _ = std::fs::create_dir_all(&data_dir);
        let _ = std::fs::create_dir_all(&cache_dir);

        let info = BackendInfo {
            base_url: String::new(),
            status: "stopped".to_string(),
            error: None,
            data_dir: data_dir.to_string_lossy().to_string(),
            launch_mode: String::new(),
        };

        Self {
            inner: Arc::new(Mutex::new(BackendInner {
                info,
                child: None,
                data_dir,
                cache_dir,
                resource_dir,
            })),
        }
    }

    pub fn info(&self) -> BackendInfo {
        self.inner
            .lock()
            .map(|guard| guard.info.clone())
            .unwrap_or_else(|_| BackendInfo {
                base_url: String::new(),
                status: "error".to_string(),
                error: Some("Backend state lock poisoned".to_string()),
                data_dir: String::new(),
                launch_mode: String::new(),
            })
    }

    pub fn start(&self) {
        self.stop();

        let (data_dir, cache_dir, resource_dir) = {
            let mut guard = match self.inner.lock() {
                Ok(g) => g,
                Err(_) => return,
            };
            guard.info.status = "starting".to_string();
            guard.info.error = None;
            (
                guard.data_dir.clone(),
                guard.cache_dir.clone(),
                guard.resource_dir.clone(),
            )
        };

        let port = match allocate_free_port() {
            Ok(p) => p,
            Err(err) => {
                self.set_error(format!("Failed to allocate local port: {err}"));
                return;
            }
        };

        let base_url = format!("http://127.0.0.1:{port}");
        let (mut cmd, launch_mode) =
            build_utakit_command(port, &data_dir, &cache_dir, resource_dir.as_deref());

        cmd.stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());

        #[cfg(unix)]
        {
            use std::os::unix::process::CommandExt;
            cmd.process_group(0);
        }
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x08000000;
            cmd.creation_flags(CREATE_NO_WINDOW);
        }

        let child = match cmd.spawn() {
            Ok(c) => c,
            Err(err) => {
                self.set_error(format!(
                    "Failed to spawn utakit ({launch_mode}): {err}. Ensure `uv` is installed."
                ));
                return;
            }
        };

        {
            let mut guard = match self.inner.lock() {
                Ok(g) => g,
                Err(_) => return,
            };
            guard.child = Some(child);
            guard.info.base_url = base_url;
            guard.info.launch_mode = launch_mode;
            guard.info.status = "starting".to_string();
            guard.info.error = None;
        }

        let manager = self.clone();
        std::thread::spawn(move || {
            manager.probe_readiness(port);
        });
    }

    pub fn stop(&self) {
        if let Ok(mut guard) = self.inner.lock() {
            if let Some(mut child) = guard.child.take() {
                terminate_process_tree(&mut child);
            }
            guard.info.status = "stopped".to_string();
        }
    }

    pub fn delete_song(&self, song_id: &str) -> Result<(), String> {
        let trimmed = song_id.trim();
        if trimmed.is_empty()
            || trimmed == "."
            || trimmed == ".."
            || trimmed.contains('/')
            || trimmed.contains('\\')
        {
            return Err("Invalid song id".to_string());
        }

        let data_dir = self
            .inner
            .lock()
            .map(|g| g.data_dir.clone())
            .map_err(|_| "Backend state lock poisoned".to_string())?;

        let target = data_dir.join(trimmed);
        if target.is_dir() {
            std::fs::remove_dir_all(&target)
                .map_err(|e| format!("Failed to delete song directory: {e}"))?;
        }
        Ok(())
    }

    pub fn storage_info(&self) -> StorageInfo {
        let (data_dir, cache_dir) = self
            .inner
            .lock()
            .map(|g| (g.data_dir.clone(), g.cache_dir.clone()))
            .unwrap_or_else(|_| (PathBuf::new(), PathBuf::new()));

        let song_count = std::fs::read_dir(&data_dir)
            .ok()
            .map(|entries| {
                entries
                    .filter_map(|e| e.ok())
                    .filter(|e| e.path().join("song.json").is_file())
                    .count()
            })
            .unwrap_or(0);

        StorageInfo {
            songs_dir: data_dir.to_string_lossy().to_string(),
            models_dir: cache_dir.to_string_lossy().to_string(),
            songs_bytes: dir_size_bytes(&data_dir),
            models_bytes: dir_size_bytes(&cache_dir),
            song_count,
        }
    }

    pub fn open_data_dir(&self) -> Result<(), String> {
        let data_dir = self
            .inner
            .lock()
            .map(|g| g.data_dir.clone())
            .map_err(|_| "Backend state lock poisoned".to_string())?;

        let _ = std::fs::create_dir_all(&data_dir);

        #[cfg(target_os = "macos")]
        let mut cmd = {
            let mut c = Command::new("open");
            c.arg(&data_dir);
            c
        };
        #[cfg(target_os = "linux")]
        let mut cmd = {
            let mut c = Command::new("xdg-open");
            c.arg(&data_dir);
            c
        };
        #[cfg(target_os = "windows")]
        let mut cmd = {
            let mut c = Command::new("explorer");
            c.arg(&data_dir);
            c
        };

        cmd.spawn()
            .map_err(|e| format!("Failed to open songs folder: {e}"))?;
        Ok(())
    }

    pub fn list_local_songs(&self) -> Vec<serde_json::Value> {
        let Ok(data_dir) = self.inner.lock().map(|g| g.data_dir.clone()) else {
            return Vec::new();
        };
        let Ok(entries) = std::fs::read_dir(&data_dir) else {
            return Vec::new();
        };

        let mut dirs: Vec<PathBuf> = entries
            .filter_map(|e| e.ok())
            .map(|e| e.path())
            .filter(|p| p.is_dir())
            .collect();
        dirs.sort();

        let mut summaries = Vec::new();
        for dir in dirs {
            let record = dir.join("song.json");
            let Ok(raw) = std::fs::read_to_string(&record) else {
                continue;
            };
            let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw) else {
                continue;
            };
            if val.get("schema_version").and_then(|v| v.as_i64()) != Some(2) {
                continue;
            }
            let Some(id) = val.get("id").and_then(|v| v.as_str()) else {
                continue;
            };
            let Some(title) = val.get("title").and_then(|v| v.as_str()) else {
                continue;
            };
            let Some(files) = val.get("files") else {
                continue;
            };
            summaries.push(serde_json::json!({
                "id": id,
                "title": title,
                "artist": val.get("artist").cloned().unwrap_or(serde_json::Value::Null),
                "album": val.get("album").cloned().unwrap_or(serde_json::Value::Null),
                "duration": val.get("duration").cloned().unwrap_or(serde_json::Value::Null),
                "language": val.get("language").cloned().unwrap_or(serde_json::Value::Null),
                "files": files,
            }));
        }
        summaries
    }

    pub fn get_local_song(&self, song_id: &str) -> Result<serde_json::Value, String> {
        let trimmed = song_id.trim();
        if !is_safe_segment(trimmed) {
            return Err("Invalid song id".to_string());
        }
        let data_dir = self
            .inner
            .lock()
            .map(|g| g.data_dir.clone())
            .map_err(|_| "Backend state lock poisoned".to_string())?;
        let record = data_dir.join(trimmed).join("song.json");
        let raw = std::fs::read_to_string(&record)
            .map_err(|e| format!("Failed to read song.json: {e}"))?;
        serde_json::from_str(&raw).map_err(|e| format!("Invalid song.json: {e}"))
    }

    pub fn resolve_local_file(&self, song_id: &str, filename: &str) -> Option<PathBuf> {
        let id = song_id.trim();
        let name = filename.trim();
        if !is_safe_segment(id) || !is_safe_segment(name) {
            return None;
        }
        let data_dir = self.inner.lock().ok().map(|g| g.data_dir.clone())?;
        let target = data_dir.join(id).join(name);
        if target.is_file() {
            Some(target)
        } else {
            None
        }
    }

    fn set_error(&self, message: String) {
        if let Ok(mut guard) = self.inner.lock() {
            guard.info.status = "error".to_string();
            guard.info.error = Some(message);
        }
    }

    fn probe_readiness(&self, port: u16) {
        let deadline = Instant::now() + Duration::from_secs(300);

        while Instant::now() < deadline {
            {
                let mut guard = match self.inner.lock() {
                    Ok(g) => g,
                    Err(_) => return,
                };
                if guard.info.status == "stopped" {
                    return;
                }
                if let Some(child) = guard.child.as_mut() {
                    if let Ok(Some(exit_status)) = child.try_wait() {
                        let stderr_output = child
                            .stderr
                            .take()
                            .and_then(|mut s| {
                                let mut buf = String::new();
                                s.read_to_string(&mut buf).ok().map(|_| buf)
                            })
                            .unwrap_or_default();
                        let tail = stderr_output
                            .lines()
                            .rev()
                            .take(12)
                            .collect::<Vec<_>>()
                            .into_iter()
                            .rev()
                            .collect::<Vec<_>>()
                            .join("\n");
                        let detail = if tail.is_empty() {
                            format!("utakit exited early with status {exit_status}")
                        } else {
                            format!("utakit exited ({exit_status}): {tail}")
                        };
                        guard.child = None;
                        guard.info.status = "error".to_string();
                        guard.info.error = Some(detail);
                        return;
                    }
                } else {
                    return;
                }
            }

            if check_http_health(port) {
                if let Ok(mut guard) = self.inner.lock() {
                    if guard.info.status == "starting" {
                        guard.info.status = "ready".to_string();
                        guard.info.error = None;
                    }
                }
                return;
            }

            std::thread::sleep(Duration::from_millis(300));
        }

        self.set_error("Timed out waiting for utakit server to become ready".to_string());
    }
}

impl Drop for BackendInner {
    fn drop(&mut self) {
        if let Some(mut child) = self.child.take() {
            terminate_process_tree(&mut child);
        }
    }
}

fn terminate_process_tree(child: &mut Child) {
    #[cfg(unix)]
    {
        let pgid = format!("-{}", child.id());
        let _ = Command::new("kill").args(["-TERM", &pgid]).status();
        let deadline = Instant::now() + Duration::from_millis(250);
        while Instant::now() < deadline {
            if let Ok(Some(_)) = child.try_wait() {
                return;
            }
            std::thread::sleep(Duration::from_millis(25));
        }
        let _ = Command::new("kill").args(["-KILL", &pgid]).status();
    }

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        let pid = child.id().to_string();
        let _ = Command::new("taskkill")
            .args(["/F", "/T", "/PID", &pid])
            .creation_flags(CREATE_NO_WINDOW)
            .status();
    }

    let _ = child.kill();
    let _ = child.wait();
}

fn is_safe_segment(value: &str) -> bool {
    !value.is_empty()
        && value != "."
        && value != ".."
        && !value.contains('/')
        && !value.contains('\\')
}

fn allocate_free_port() -> std::io::Result<u16> {
    let listener = TcpListener::bind("127.0.0.1:0")?;
    Ok(listener.local_addr()?.port())
}

fn dir_size_bytes(path: &Path) -> u64 {
    let Ok(entries) = std::fs::read_dir(path) else {
        return 0;
    };
    let mut total: u64 = 0;
    for entry in entries.filter_map(|e| e.ok()) {
        let Ok(meta) = entry.metadata() else {
            continue;
        };
        if meta.is_file() {
            total = total.saturating_add(meta.len());
        } else if meta.is_dir() {
            total = total.saturating_add(dir_size_bytes(&entry.path()));
        }
    }
    total
}

fn check_http_health(port: u16) -> bool {
    let Ok(mut stream) = TcpStream::connect(("127.0.0.1", port)) else {
        return false;
    };
    let _ = stream.set_read_timeout(Some(Duration::from_millis(500)));
    let _ = stream.set_write_timeout(Some(Duration::from_millis(500)));

    let request = format!("GET /health HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\r\n");
    if stream.write_all(request.as_bytes()).is_err() {
        return false;
    }
    let mut buf = [0u8; 256];
    let Ok(n) = stream.read(&mut buf) else {
        return false;
    };
    if n == 0 {
        return false;
    }
    let head = String::from_utf8_lossy(&buf[..n]);
    head.starts_with("HTTP/1.1 200") || head.starts_with("HTTP/1.0 200")
}

fn join_paths_os(dirs: &[PathBuf]) -> std::ffi::OsString {
    std::env::join_paths(dirs).unwrap_or_else(|_| {
        let sep = if cfg!(windows) { ";" } else { ":" };
        dirs.iter()
            .map(|p| p.to_string_lossy().into_owned())
            .collect::<Vec<_>>()
            .join(sep)
            .into()
    })
}

fn augmented_path() -> String {
    let mut dirs: Vec<PathBuf> = Vec::new();

    #[cfg(unix)]
    {
        if let Ok(home) = std::env::var("HOME") {
            if !home.is_empty() {
                let h = PathBuf::from(&home);
                dirs.push(h.join(".local/share/mise/shims"));
                dirs.push(h.join(".local/bin"));
                dirs.push(h.join(".cargo/bin"));
            }
        }
        dirs.push(PathBuf::from("/opt/homebrew/bin"));
        dirs.push(PathBuf::from("/usr/local/bin"));
    }

    #[cfg(windows)]
    {
        if let Ok(profile) = std::env::var("USERPROFILE") {
            if !profile.is_empty() {
                let p = PathBuf::from(&profile);
                dirs.push(p.join(".local").join("bin"));
                dirs.push(p.join(".cargo").join("bin"));
            }
        }
        if let Ok(local_app) = std::env::var("LOCALAPPDATA") {
            if !local_app.is_empty() {
                let l = PathBuf::from(&local_app);
                dirs.push(l.join("mise").join("shims"));
                dirs.push(l.join("Programs"));
            }
        }
    }

    if let Some(current) = std::env::var_os("PATH") {
        dirs.extend(std::env::split_paths(&current));
    }

    join_paths_os(&dirs).to_string_lossy().into_owned()
}

fn resolve_executable(name: &str, path_env: &str) -> PathBuf {
    #[cfg(windows)]
    let candidates: Vec<String> = vec![
        format!("{name}.exe"),
        format!("{name}.cmd"),
        name.to_string(),
    ];
    #[cfg(not(windows))]
    let candidates: Vec<String> = vec![name.to_string()];

    for dir in std::env::split_paths(path_env) {
        for cand_name in &candidates {
            let candidate = dir.join(cand_name);
            if candidate.is_file() {
                return candidate;
            }
        }
    }
    PathBuf::from(name)
}

fn bundled_bin_dirs(resource_dir: Option<&Path>) -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    if let Some(res_dir) = resource_dir {
        for candidate in [res_dir.join("resources").join("bin"), res_dir.join("bin")] {
            if candidate.is_dir() {
                dirs.push(candidate);
            }
        }
    }
    dirs
}

fn resolve_bundled_or_path(name: &str, resource_dir: Option<&Path>, path_env: &str) -> PathBuf {
    #[cfg(windows)]
    let exe_name = format!("{name}.exe");
    #[cfg(not(windows))]
    let exe_name = name.to_string();

    for bin_dir in bundled_bin_dirs(resource_dir) {
        let bundled = bin_dir.join(&exe_name);
        if bundled.is_file() {
            return bundled;
        }
    }

    resolve_executable(name, path_env)
}

fn build_utakit_command(
    port: u16,
    data_dir: &Path,
    cache_dir: &Path,
    resource_dir: Option<&Path>,
) -> (Command, String) {
    let path_env = augmented_path();
    let port_str = port.to_string();
    let data_dir_str = data_dir.to_string_lossy().to_string();

    // 1. Bundled utakit binary / venv inside Tauri resource_dir (production bundle)
    if let Some(res_dir) = resource_dir {
        #[cfg(windows)]
        let bundled_candidates = [
            res_dir.join("utakit").join("Scripts").join("utakit.exe"),
            res_dir.join("utakit").join("utakit.exe"),
            res_dir.join("bin").join("utakit.exe"),
        ];
        #[cfg(not(windows))]
        let bundled_candidates = [
            res_dir.join("utakit").join("bin").join("utakit"),
            res_dir.join("utakit").join("utakit"),
            res_dir.join("bin").join("utakit"),
        ];
        for candidate in bundled_candidates {
            if candidate.is_file() {
                let mut cmd = Command::new(&candidate);
                cmd.args([
                    "serve",
                    "--host",
                    "127.0.0.1",
                    "--port",
                    &port_str,
                    "--data-dir",
                    &data_dir_str,
                ]);
                configure_env(&mut cmd, &path_env, data_dir, cache_dir, resource_dir);
                return (cmd, "bundled".to_string());
            }
        }
    }

    let uv_bin = resolve_bundled_or_path("uv", resource_dir, &path_env);

    // 2. Explicit local checkout override (for hacking on both utakit & kashi)
    if let Ok(local_dir) = std::env::var("KASHI_UTAKIT_DIR") {
        let trimmed = local_dir.trim();
        if !trimmed.is_empty() && Path::new(trimmed).is_dir() {
            let mut cmd = Command::new(&uv_bin);
            cmd.args([
                "run",
                "--project",
                trimmed,
                "--extra",
                "server",
                "utakit",
                "serve",
                "--host",
                "127.0.0.1",
                "--port",
                &port_str,
                "--data-dir",
                &data_dir_str,
            ]);
            configure_env(&mut cmd, &path_env, data_dir, cache_dir, resource_dir);
            return (cmd, "local-project".to_string());
        }
    }

    // 3. Direct uvx from GitHub git+https
    let uvx_bin = resolve_bundled_or_path("uvx", resource_dir, &path_env);
    let mut cmd = Command::new(&uvx_bin);
    cmd.args([
        "--python",
        UTAKIT_PYTHON_VERSION,
        "--from",
        UTAKIT_GIT_SPEC,
        "utakit",
        "serve",
        "--host",
        "127.0.0.1",
        "--port",
        &port_str,
        "--data-dir",
        &data_dir_str,
    ]);
    configure_env(&mut cmd, &path_env, data_dir, cache_dir, resource_dir);
    (cmd, "uvx-git".to_string())
}

fn mise_installs_roots() -> Vec<PathBuf> {
    let mut roots = Vec::new();
    #[cfg(unix)]
    if let Ok(home) = std::env::var("HOME") {
        if !home.is_empty() {
            roots.push(PathBuf::from(home).join(".local/share/mise/installs"));
        }
    }
    #[cfg(windows)]
    if let Ok(local_app) = std::env::var("LOCALAPPDATA") {
        if !local_app.is_empty() {
            roots.push(PathBuf::from(local_app).join("mise").join("installs"));
        }
    }
    roots
}

fn resolve_tool_binary(
    tool_name: &str,
    mise_dir_name: &str,
    sub_path: &str,
    resource_dir: Option<&Path>,
    path_env: &str,
) -> Option<PathBuf> {
    #[cfg(windows)]
    let exe_name = format!("{tool_name}.exe");
    #[cfg(not(windows))]
    let exe_name = tool_name.to_string();

    #[cfg(windows)]
    let sub_rel = format!("{sub_path}.exe");
    #[cfg(not(windows))]
    let sub_rel = sub_path.to_string();

    for bin_dir in bundled_bin_dirs(resource_dir) {
        let bundled = bin_dir.join(&exe_name);
        if bundled.is_file() {
            return Some(bundled);
        }
    }

    for installs_base in mise_installs_roots() {
        let installs_root = installs_base.join(mise_dir_name);
        if installs_root.is_dir() {
            let latest_candidate = installs_root.join("latest").join(&sub_rel);
            if latest_candidate.is_file() {
                return Some(latest_candidate);
            }
            if let Ok(entries) = std::fs::read_dir(&installs_root) {
                let mut candidates: Vec<PathBuf> = entries
                    .filter_map(|e| e.ok())
                    .map(|e| e.path().join(&sub_rel))
                    .filter(|p| p.is_file())
                    .collect();
                candidates.sort();
                if let Some(best) = candidates.pop() {
                    return Some(best);
                }
            }
        }
    }

    for dir in std::env::split_paths(path_env) {
        let dir_str = dir.to_string_lossy().to_ascii_lowercase();
        if dir_str.contains("mise/shims") || dir_str.contains("mise\\shims") {
            continue;
        }
        let candidate = dir.join(&exe_name);
        if candidate.is_file() {
            return Some(candidate);
        }
    }

    None
}

fn configure_env(
    cmd: &mut Command,
    path_env: &str,
    data_dir: &Path,
    cache_dir: &Path,
    resource_dir: Option<&Path>,
) {
    let crispasr_bin = resolve_tool_binary(
        "crispasr",
        "github-crisp-strobe-crisp-asr",
        "crispasr",
        resource_dir,
        path_env,
    );
    let ffmpeg_bin = resolve_tool_binary(
        "ffmpeg",
        "ffmpeg",
        "bin/ffmpeg",
        resource_dir,
        path_env,
    );

    let mut effective_dirs: Vec<PathBuf> = bundled_bin_dirs(resource_dir);
    if let Some(ref bin) = ffmpeg_bin {
        if let Some(parent) = bin.parent() {
            effective_dirs.push(parent.to_path_buf());
        }
        cmd.env("UTAKIT_FFMPEG", bin);
    }
    if let Some(ref bin) = crispasr_bin {
        if let Some(parent) = bin.parent() {
            effective_dirs.push(parent.to_path_buf());
        }
        cmd.env("UTAKIT_CRISPASR", bin);
    }
    for dir in std::env::split_paths(path_env) {
        let dir_str = dir.to_string_lossy().to_ascii_lowercase();
        if dir_str.contains("mise/shims") || dir_str.contains("mise\\shims") {
            continue;
        }
        effective_dirs.push(dir);
    }

    let uv_cache_root = cache_dir.join("uv");
    cmd.env("PATH", join_paths_os(&effective_dirs))
        .env("UTAKIT_DATA_DIR", data_dir)
        .env("HF_HOME", cache_dir.join("huggingface"))
        .env("TORCH_HOME", cache_dir.join("torch"))
        .env("XDG_CACHE_HOME", cache_dir)
        .env("UV_CACHE_DIR", uv_cache_root.join("cache"))
        .env("UV_TOOL_DIR", uv_cache_root.join("tools"))
        .env("UV_PYTHON_INSTALL_DIR", uv_cache_root.join("python"))
        .env("UV_PYTHON_PREFERENCE", "only-managed");
}
