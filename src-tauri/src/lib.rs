pub mod adb;
pub mod mirror;
pub mod wire;

use adb::Adb;
use mirror::{random_hex, Mirror, Sinks};
use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::ipc::{Channel, InvokeBody, InvokeResponseBody, Request};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, State, WindowEvent};
use wire::Msg;

#[derive(Clone, Default, Serialize, Deserialize)]
struct Phone {
    id: String,
    name: String,
}

struct Qr {
    name: String,
    password: String,
}

impl Qr {
    fn new() -> Self {
        Qr { name: format!("perch-{}", random_hex(4)), password: random_hex(6) }
    }
    fn text(&self) -> String {
        format!("WIFI:T:ADB;S:{};P:{};;", self.name, self.password)
    }
}

struct App {
    adb: Adb,
    jar: PathBuf,
    phones_file: PathBuf,
    qr: Mutex<Qr>,
    phones: Mutex<Vec<Phone>>,
    /// Only one search at a time, so slow answers never pile up.
    scanning: Mutex<()>,
    mirror: Mutex<Option<Arc<Mirror>>>,
    recording: Mutex<Option<(File, PathBuf)>>,
    last_saved: Mutex<Option<PathBuf>>,
}

type Shared<'a> = State<'a, Arc<App>>;

impl App {
    fn live(&self) -> Result<Arc<Mirror>, String> {
        self.mirror.lock().unwrap().clone().ok_or("No phone is open.".into())
    }

    fn remember(&self, id: &str, name: Option<&str>) {
        let mut all = self.phones.lock().unwrap();
        let mut p = match all.iter().position(|p| p.id == id) {
            Some(0) if name.is_none() || name == Some(all[0].name.as_str()) => return,
            Some(i) => all.remove(i),
            None => Phone { id: id.into(), name: "your phone".into() },
        };
        if let Some(n) = name {
            p.name = n.into();
        }
        all.insert(0, p);
        all.truncate(5);
        if let Ok(t) = serde_json::to_string_pretty(&*all) {
            let _ = fs::write(&self.phones_file, t);
        }
    }

    fn close(&self) {
        let old = self.mirror.lock().unwrap().take();
        if let Some(m) = old {
            m.stop();
        }
        self.recording.lock().unwrap().take();
    }
}

/// Runs slow work away from the window so it never freezes.
async fn away<T: Send + 'static>(
    f: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|e| e.to_string())?
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase", tag = "state")]
enum Found {
    /// Never paired: show the QR code.
    New { qr: String },
    /// Paired before, not reachable right now.
    Away { name: String },
    /// Plugged in, waiting for "Allow" on the phone.
    Ask,
    /// Reachable.
    Here { serial: String, name: String },
}

fn guid_of(serial: &str) -> Option<&str> {
    serial.split_once("._adb-tls-connect").map(|(g, _)| g)
}

/// The reachable phone used most recently, or the one asked for.
fn ready(app: &App, only: Option<&str>) -> Result<Option<Found>, String> {
    let phones = app.phones.lock().unwrap().clone();
    let id = |d: &adb::Device| guid_of(&d.serial).unwrap_or(&d.serial).to_string();
    let mut all = app.adb.devices()?;
    all.retain(|d| d.state == "device" && only.is_none_or(|o| id(d) == o || d.serial.contains(':')));
    all.sort_by_key(|d| phones.iter().position(|p| p.id == id(d)).unwrap_or(usize::MAX));
    Ok(all.first().map(|d| {
        let known = phones.iter().find(|p| p.id == id(d) && p.name != "your phone");
        let name = known.map(|p| p.name.clone()).unwrap_or_else(|| app.adb.device_name(d));
        Found::Here { serial: d.serial.clone(), name }
    }))
}

fn connect_known(app: &App, services: &[adb::Service], ids: &[String]) {
    for s in services.iter().filter(|s| s.kind == "_adb-tls-connect._tcp" && ids.contains(&s.name)) {
        let _ = app.adb.run(&["connect", &s.addr], 6);
    }
}

/// Remembers a phone that was just paired and waits for it to connect.
fn meet(app: &App, id: &str) -> Result<Found, String> {
    app.remember(id, None);
    // The phone needs a moment to announce itself after pairing
    for _ in 0..8 {
        connect_known(app, &app.adb.services(), &[id.to_string()]);
        if let Some(here) = ready(app, Some(id))? {
            return Ok(here);
        }
        std::thread::sleep(Duration::from_millis(500));
    }
    let name = app.phones.lock().unwrap()[0].name.clone();
    Ok(Found::Away { name })
}

/// Pairs with the six digits from "Pair device with pairing code" on the phone.
fn pair_with_code(app: &App, code: &str) -> Result<Found, String> {
    if code.len() != 6 || !code.bytes().all(|b| b.is_ascii_digit()) {
        return Err("The code has 6 digits.".into());
    }
    let _one = app.scanning.lock().unwrap();
    let qr_name = app.qr.lock().unwrap().name.clone();
    // The phone only announces itself while the code is on its screen
    for _ in 0..8 {
        let mut waiting = app.adb.services();
        waiting.retain(|s| s.kind == "_adb-tls-pairing._tcp" && s.name != qr_name);
        waiting.dedup_by(|a, b| a.name == b.name);
        match waiting.as_slice() {
            [] => std::thread::sleep(Duration::from_millis(500)),
            [phone] => {
                let id = app
                    .adb
                    .pair(&phone.addr, code)
                    .map_err(|_| "That code did not work. Close it on your phone, open it again and type the new one.")?;
                return meet(app, &id);
            }
            _ => return Err("More than one phone is showing a code. Close it on the others.".into()),
        }
    }
    Err("No phone found. Keep the code open on your phone, on the same Wi-Fi as this PC.".into())
}

fn look(app: &App, pairing: bool) -> Result<Found, String> {
    let _one = app.scanning.lock().unwrap();
    if !pairing {
        if let Some(here) = ready(app, None)? {
            return Ok(here);
        }
        let devices = app.adb.devices()?;
        if devices.iter().any(|d| d.state == "unauthorized" || d.state == "authorizing") {
            return Ok(Found::Ask);
        }
        for d in devices.iter().filter(|d| d.state == "offline") {
            let _ = app.adb.run(&["disconnect", &d.serial], 3);
        }
    }

    let services = app.adb.services();
    let (qr_name, password) = {
        let q = app.qr.lock().unwrap();
        (q.name.clone(), q.password.clone())
    };
    if let Some(s) = services.iter().find(|s| s.kind == "_adb-tls-pairing._tcp" && s.name == qr_name) {
        let done = app.adb.pair(&s.addr, &password);
        *app.qr.lock().unwrap() = Qr::new(); // a code is only good once
        let id = done.map_err(|_| "Pairing did not work. Scan the new code.".to_string())?;
        return meet(app, &id);
    }
    if pairing {
        return Ok(Found::New { qr: app.qr.lock().unwrap().text() });
    }

    let ids: Vec<String> = app.phones.lock().unwrap().iter().map(|p| p.id.clone()).collect();
    connect_known(app, &services, &ids);
    if let Some(here) = ready(app, None)? {
        return Ok(here);
    }
    let last = app.phones.lock().unwrap().first().cloned();
    Ok(match last {
        Some(p) => Found::Away { name: p.name },
        None => Found::New { qr: app.qr.lock().unwrap().text() },
    })
}

#[tauri::command]
async fn scan(app: Shared<'_>, pairing: bool) -> Result<Found, String> {
    let app = app.inner().clone();
    away(move || look(&app, pairing)).await
}

#[tauri::command]
async fn pair_code(app: Shared<'_>, code: String) -> Result<Found, String> {
    let app = app.inner().clone();
    away(move || pair_with_code(&app, &code)).await
}

fn set_clipboard(text: String) {
    if let Ok(mut c) = arboard::Clipboard::new() {
        let _ = c.set_text(text);
    }
}

#[tauri::command]
async fn open_phone(
    app: Shared<'_>,
    serial: String,
    name: String,
    video: Channel<InvokeResponseBody>,
    audio: Channel<InvokeResponseBody>,
) -> Result<(), String> {
    let app = app.inner().clone();
    away(move || {
        app.close();
        let sinks = Sinks {
            video: Box::new(move |b| {
                let _ = video.send(InvokeResponseBody::Raw(b));
            }),
            audio: Box::new(move |b| {
                let _ = audio.send(InvokeResponseBody::Raw(b));
            }),
            clipboard: Box::new(set_clipboard),
        };
        let m = Mirror::start(&app.adb, &serial, &app.jar, sinks)?;
        app.remember_opened(&serial, &name);
        *app.mirror.lock().unwrap() = Some(Arc::new(m));
        Ok(())
    })
    .await
}

impl App {
    /// A wireless address changes every time, so keep the permanent id where there is one.
    fn remember_opened(&self, serial: &str, name: &str) {
        if let Some(g) = guid_of(serial) {
            self.remember(g, Some(name));
        } else if serial.contains(':') {
            let first = self.phones.lock().unwrap().first().map(|p| p.id.clone());
            if let Some(id) = first {
                self.remember(&id, Some(name));
            }
        }
    }
}

#[tauri::command]
async fn close_phone(app: Shared<'_>) -> Result<(), String> {
    let app = app.inner().clone();
    away(move || {
        app.close();
        Ok(())
    })
    .await
}

#[tauri::command]
fn send(app: Shared<'_>, msg: Msg) -> Result<(), String> {
    app.live()?.send(&msg)
}

#[tauri::command]
fn type_text(app: Shared<'_>, text: String) -> Result<(), String> {
    app.live()?.send(&wire::typed(text))
}

#[tauri::command]
fn paste(app: Shared<'_>) -> Result<(), String> {
    let text = arboard::Clipboard::new()
        .and_then(|mut c| c.get_text())
        .map_err(|_| "There is no text to paste.".to_string())?;
    app.live()?.send(&Msg::SetClipboard { text, paste: true })
}

/// Puts dropped files in the phone's Download folder.
#[tauri::command]
async fn send_files(app: Shared<'_>, paths: Vec<PathBuf>) -> Result<usize, String> {
    let app = app.inner().clone();
    away(move || {
        let m = app.live()?;
        for p in &paths {
            let name = p.file_name().ok_or("That cannot be sent.")?.to_string_lossy().to_string();
            let remote = format!("/sdcard/Download/{name}");
            app.adb
                .run(&["-s", &m.serial, "push", &p.to_string_lossy(), &remote], 600)
                .map_err(|_| format!("Could not send {name}."))?;
            let _ = m.send(&Msg::ScanFile { path: remote });
        }
        Ok(paths.len())
    })
    .await
}

fn new_file(folder: Result<PathBuf, tauri::Error>, ext: &str) -> Result<PathBuf, String> {
    let dir = folder.map_err(|e| e.to_string())?.join("Perch");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let t = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_millis();
    Ok(dir.join(format!("phone-{t}.{ext}")))
}

fn raw<'a>(r: &'a Request<'_>) -> Result<&'a [u8], String> {
    match r.body() {
        InvokeBody::Raw(b) => Ok(b),
        _ => Err("Nothing to save.".into()),
    }
}

#[tauri::command]
fn save_shot(handle: AppHandle, app: Shared<'_>, request: Request<'_>) -> Result<(), String> {
    let path = new_file(handle.path().picture_dir(), "png")?;
    fs::write(&path, raw(&request)?).map_err(|e| e.to_string())?;
    *app.last_saved.lock().unwrap() = Some(path);
    Ok(())
}

#[tauri::command]
fn record_start(handle: AppHandle, app: Shared<'_>, mp4: bool) -> Result<(), String> {
    let path = new_file(handle.path().video_dir(), if mp4 { "mp4" } else { "webm" })?;
    let file = File::create(&path).map_err(|e| e.to_string())?;
    *app.recording.lock().unwrap() = Some((file, path));
    Ok(())
}

#[tauri::command]
fn record_chunk(app: Shared<'_>, request: Request<'_>) -> Result<(), String> {
    match app.recording.lock().unwrap().as_mut() {
        Some((f, _)) => f.write_all(raw(&request)?).map_err(|e| e.to_string()),
        None => Err("Not recording.".into()),
    }
}

#[tauri::command]
fn record_stop(app: Shared<'_>) -> Result<(), String> {
    let (file, path) = app.recording.lock().unwrap().take().ok_or("Not recording.")?;
    file.sync_all().map_err(|e| e.to_string())?;
    *app.last_saved.lock().unwrap() = Some(path);
    Ok(())
}

/// Shows the newest screenshot or recording in its folder.
#[tauri::command]
fn show_saved(app: Shared<'_>) -> Result<(), String> {
    let path = app.last_saved.lock().unwrap().clone().ok_or("Nothing saved yet.")?;
    reveal(&path)
}

#[cfg(windows)]
fn reveal(path: &Path) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    std::process::Command::new("explorer")
        .raw_arg(format!("/select,\"{}\"", path.display()))
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

#[cfg(not(windows))]
fn reveal(path: &Path) -> Result<(), String> {
    std::process::Command::new("xdg-open")
        .arg(path.parent().unwrap_or(path))
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

fn show(handle: &AppHandle) {
    if let Some(w) = handle.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
        let _ = w.emit("shown", ());
    }
}

/// Windows paths from the resource folder can start with \\?\, which adb does not accept.
fn plain(p: PathBuf) -> PathBuf {
    match p.to_string_lossy().strip_prefix(r"\\?\") {
        Some(s) => PathBuf::from(s),
        None => p,
    }
}

fn setup(handle: &AppHandle) -> Result<Arc<App>, Box<dyn std::error::Error>> {
    let engine = plain(handle.path().resource_dir()?.join("engine"));
    let exe = if cfg!(windows) { engine.join("adb.exe") } else { PathBuf::from("adb") };
    let config = handle.path().app_config_dir()?;
    fs::create_dir_all(&config)?;
    let phones_file = config.join("phones.json");
    let phones = fs::read_to_string(&phones_file)
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_default();
    Ok(Arc::new(App {
        adb: Adb { exe },
        jar: engine.join("scrcpy-server"),
        phones_file,
        qr: Mutex::new(Qr::new()),
        phones: Mutex::new(phones),
        scanning: Mutex::new(()),
        mirror: Mutex::new(None),
        recording: Mutex::new(None),
        last_saved: Mutex::new(None),
    }))
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|handle, _, _| show(handle)))
        .invoke_handler(tauri::generate_handler![
            scan, pair_code, open_phone, close_phone, send, type_text, paste, send_files, save_shot,
            record_start, record_chunk, record_stop, show_saved
        ])
        .setup(|tauri_app| {
            let handle = tauri_app.handle();
            let app = setup(handle)?;
            let adb = app.adb.clone();
            // Hold the search until adb is up, so the first look does not race it.
            let first = app.clone();
            std::thread::spawn(move || {
                let _one = first.scanning.lock().unwrap();
                let _ = adb.start_server();
            });
            tauri_app.manage(app);

            let open = MenuItem::with_id(tauri_app, "open", "Open Perch", true, None::<&str>)?;
            let quit = MenuItem::with_id(tauri_app, "quit", "Quit", true, None::<&str>)?;
            TrayIconBuilder::new()
                .icon(tauri_app.default_window_icon().unwrap().clone())
                .tooltip("Perch")
                .menu(&Menu::with_items(tauri_app, &[&open, &quit])?)
                .show_menu_on_left_click(false)
                .on_menu_event(|handle, e| match e.id.as_ref() {
                    "open" => show(handle),
                    "quit" => handle.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, e| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left, button_state: MouseButtonState::Up, ..
                    } = e
                    {
                        show(tray.app_handle());
                    }
                })
                .build(tauri_app)?;
            Ok(())
        })
        .on_window_event(|w, e| {
            // Closing tucks Perch into the tray. Quit is in the tray menu.
            if let WindowEvent::CloseRequested { api, .. } = e {
                api.prevent_close();
                w.state::<Arc<App>>().close();
                let _ = w.hide();
                let _ = w.emit("hidden", ());
            }
        })
        .build(tauri::generate_context!())
        .expect("Perch could not start")
        .run(|handle, e| {
            if let tauri::RunEvent::Exit = e {
                let app = handle.state::<Arc<App>>();
                app.close();
                app.adb.kill_server();
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn app(adb: &str, dir: &Path) -> App {
        App {
            adb: Adb { exe: adb.into() },
            jar: "server".into(),
            phones_file: dir.join("phones.json"),
            qr: Mutex::new(Qr::new()),
            phones: Mutex::new(vec![]),
            scanning: Mutex::new(()),
            mirror: Mutex::new(None),
            recording: Mutex::new(None),
            last_saved: Mutex::new(None),
        }
    }

    /// Scan the code, get paired, get connected, be remembered, go missing.
    #[test]
    fn pairs_and_remembers() {
        let Ok(adb) = std::env::var("PERCH_FAKE_ADB") else { return };
        let fake = Path::new("/tmp/fake");
        for f in ["paired", "connected", "scan", "phones.json"] {
            let _ = fs::remove_file(fake.join(f));
        }
        let app = app(&adb, fake);
        let Found::New { qr } = look(&app, false).unwrap() else { panic!("should show a code") };
        assert!(qr.starts_with("WIFI:T:ADB;S:perch-"));

        // The phone scans the code
        let part = |k: &str| qr.split(k).nth(1).unwrap().split(';').next().unwrap().to_string();
        fs::write(fake.join("pass"), part("P:")).unwrap();
        fs::write(fake.join("scan"), part(";S:")).unwrap();
        let Found::Here { serial, name } = look(&app, false).unwrap() else { panic!("should be here") };
        assert_eq!(name, "Fake Pixel");
        app.remember_opened(&serial, &name);
        assert!(fs::read_to_string(&app.phones_file).unwrap().contains("Fake Pixel"));
        assert_eq!(app.phones.lock().unwrap().len(), 1);

        // Out of reach, then back: no new pairing needed
        fs::remove_file(fake.join("connected")).unwrap();
        fs::remove_file(fake.join("paired")).unwrap();
        assert!(matches!(look(&app, false).unwrap(), Found::Away { name } if name == "Fake Pixel"));
        fs::write(fake.join("paired"), "").unwrap();
        assert!(matches!(look(&app, false).unwrap(), Found::Here { .. }));

        // Pair again, this time by typing the code from the phone
        for f in ["paired", "connected", "scan"] {
            let _ = fs::remove_file(fake.join(f));
        }
        assert!(pair_with_code(&app, "12345").is_err());
        assert!(pair_with_code(&app, "123456").err().unwrap().starts_with("No phone found"));
        fs::write(fake.join("scan"), "adb-FAKE-code").unwrap();
        fs::write(fake.join("pass"), "123456").unwrap();
        assert!(pair_with_code(&app, "654321").err().unwrap().starts_with("That code did not work"));
        assert!(matches!(pair_with_code(&app, "123456").unwrap(), Found::Here { name, .. } if name == "Fake Pixel"));

        // "Pair a different phone" shows a code even though one is connected
        assert!(matches!(look(&app, true).unwrap(), Found::New { .. }));
    }
}
