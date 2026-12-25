//! One live connection to a phone: starts the helper on the phone, then carries
//! picture, sound and input. No scrcpy window or program is involved.
use crate::adb::Adb;
use crate::wire::Msg;
use std::io::{Read, Write};
use std::net::{Shutdown, TcpStream};
use std::path::Path;
use std::process::Child;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

const SERVER_VERSION: &str = "5.2";
const REMOTE_JAR: &str = "/data/local/tmp/perch-server.jar";

pub const CONFIG: u8 = 1;
pub const KEY_FRAME: u8 = 2;
pub const FRAME: u8 = 3;
pub const SIZE: u8 = 4;
pub const ENDED: u8 = 9;

pub struct Sinks {
    /// First byte is one of the kinds above. Frames carry an 8-byte timestamp, then H.264.
    pub video: Box<dyn Fn(Vec<u8>) + Send>,
    /// 48 kHz stereo, 16-bit little endian.
    pub audio: Box<dyn Fn(Vec<u8>) + Send>,
    pub clipboard: Box<dyn Fn(String) + Send>,
}

pub struct Mirror {
    pub name: String,
    pub serial: String,
    control: Mutex<TcpStream>,
    sockets: Vec<TcpStream>,
    child: Mutex<Child>,
    stopping: Arc<AtomicBool>,
}

pub fn random_hex(bytes: usize) -> String {
    let mut b = vec![0u8; bytes];
    getrandom::fill(&mut b).expect("system random source");
    b.iter().map(|x| format!("{x:02x}")).collect()
}

fn read_n(s: &mut TcpStream, n: usize) -> std::io::Result<Vec<u8>> {
    let mut b = vec![0; n];
    s.read_exact(&mut b)?;
    Ok(b)
}

fn child_error(child: &mut Child) -> String {
    let mut t = String::new();
    if let Some(mut o) = child.stdout.take() {
        let _ = o.read_to_string(&mut t);
    }
    if let Some(mut o) = child.stderr.take() {
        let _ = o.read_to_string(&mut t);
    }
    let line = t.lines().rev().find(|l| !l.trim().is_empty()).unwrap_or("").trim();
    format!("The phone refused to start sharing. {line}")
}

impl Mirror {
    pub fn start(adb: &Adb, serial: &str, jar: &Path, sinks: Sinks) -> Result<Mirror, String> {
        let jar = jar.to_string_lossy();
        adb.run(&["-s", serial, "push", &jar, REMOTE_JAR], 30)?;

        let scid = u32::from_str_radix(&random_hex(4), 16).unwrap() & 0x7fff_ffff;
        let target = format!("localabstract:scrcpy_{scid:08x}");
        let port = adb.run(&["-s", serial, "forward", "tcp:0", &target], 5)?;
        let port: u16 = port.trim().parse().map_err(|_| "Could not open a tunnel to the phone.".to_string())?;
        let local = format!("tcp:{port}");

        let classpath = format!("CLASSPATH={REMOTE_JAR}");
        let id = format!("scid={scid:08x}");
        let child = adb.spawn(&[
            "-s", serial, "shell", &classpath, "app_process", "/", "com.genymobile.scrcpy.Server",
            SERVER_VERSION, &id, "log_level=warn", "tunnel_forward=true", "audio_codec=raw",
            "max_size=1920", "max_fps=60", "video_bit_rate=8000000", "keep_active=true",
        ]);
        let sockets = child.and_then(|mut c| match connect_all(port, &mut c) {
            Ok(s) => Ok((c, s)),
            Err(e) => {
                let _ = c.kill();
                let _ = c.wait();
                Err(e)
            }
        });
        // The tunnel is only needed while connecting. Open connections stay alive.
        let _ = adb.run(&["-s", serial, "forward", "--remove", &local], 5);
        let (mut child, [mut video, mut audio, control]) = sockets?;

        // Keep the helper's output flowing so it can never block.
        for out in [
            child.stdout.take().map(|o| Box::new(o) as Box<dyn Read + Send>),
            child.stderr.take().map(|o| Box::new(o) as Box<dyn Read + Send>),
        ]
        .into_iter()
        .flatten()
        {
            std::thread::spawn(move || {
                let mut out = out;
                let _ = std::io::copy(&mut out, &mut std::io::sink());
            });
        }

        let io = |e: std::io::Error| format!("The connection dropped. {e}");
        let name = read_n(&mut video, 64).map_err(io)?;
        let name = String::from_utf8_lossy(&name).trim_end_matches('\0').to_string();
        video.set_read_timeout(None).map_err(io)?;

        let mut dev_msgs = control.try_clone().map_err(io)?;
        let keep = vec![
            video.try_clone().map_err(io)?,
            audio.try_clone().map_err(io)?,
            control.try_clone().map_err(io)?,
        ];
        let stopping = Arc::new(AtomicBool::new(false));

        std::thread::spawn(move || {
            let _ = pump_video(&mut video, &sinks.video);
            (sinks.video)(vec![ENDED]);
        });
        let on_audio = sinks.audio;
        std::thread::spawn(move || {
            let _ = pump_audio(&mut audio, &on_audio);
        });
        let on_clip = sinks.clipboard;
        std::thread::spawn(move || {
            let _ = pump_messages(&mut dev_msgs, &on_clip);
        });

        Ok(Mirror {
            name,
            serial: serial.into(),
            control: Mutex::new(control),
            sockets: keep,
            child: Mutex::new(child),
            stopping,
        })
    }

    pub fn send(&self, msg: &Msg) -> Result<(), String> {
        self.control.lock().unwrap().write_all(&msg.encode()).map_err(|e| e.to_string())
    }

    pub fn stop(&self) {
        if self.stopping.swap(true, Ordering::SeqCst) {
            return;
        }
        for s in &self.sockets {
            let _ = s.shutdown(Shutdown::Both);
        }
        let mut child = self.child.lock().unwrap();
        let until = Instant::now() + Duration::from_secs(1);
        while Instant::now() < until {
            if let Ok(Some(_)) = child.try_wait() {
                return;
            }
            std::thread::sleep(Duration::from_millis(30));
        }
        let _ = child.kill();
        let _ = child.wait();
    }
}

impl Drop for Mirror {
    fn drop(&mut self) {
        self.stop();
    }
}

/// adb accepts a connection even when nothing listens on the phone yet, so the first
/// connection only counts once the phone has sent its hello byte.
fn connect_all(port: u16, child: &mut Child) -> Result<[TcpStream; 3], String> {
    let open = || -> std::io::Result<TcpStream> {
        let s = TcpStream::connect(("127.0.0.1", port))?;
        s.set_nodelay(true)?;
        Ok(s)
    };
    let until = Instant::now() + Duration::from_secs(15);
    let video = loop {
        if let Ok(mut s) = open() {
            let _ = s.set_read_timeout(Some(Duration::from_secs(5)));
            if read_n(&mut s, 1).is_ok() {
                break s;
            }
        }
        if let Ok(Some(_)) = child.try_wait() {
            return Err(child_error(child));
        }
        if Instant::now() > until {
            return Err("The phone did not start sharing in time.".into());
        }
        std::thread::sleep(Duration::from_millis(100));
    };
    let e = |e: std::io::Error| e.to_string();
    Ok([video, open().map_err(e)?, open().map_err(e)?])
}

fn u32_at(b: &[u8], i: usize) -> u32 {
    u32::from_be_bytes(b[i..i + 4].try_into().unwrap())
}

fn packet(s: &mut TcpStream, h: &[u8]) -> std::io::Result<Vec<u8>> {
    let len = u32_at(h, 8) as usize;
    if len > 64 << 20 {
        return Err(std::io::ErrorKind::InvalidData.into());
    }
    read_n(s, len)
}

fn pump_video(s: &mut TcpStream, out: &dyn Fn(Vec<u8>)) -> std::io::Result<()> {
    if read_n(s, 4)? != b"h264" {
        return Ok(());
    }
    loop {
        let h = read_n(s, 12)?;
        if h[0] & 0x80 != 0 {
            let mut m = vec![SIZE];
            m.extend(&h[4..12]);
            out(m);
            continue;
        }
        let kind = if h[0] & 0x40 != 0 { CONFIG } else if h[0] & 0x20 != 0 { KEY_FRAME } else { FRAME };
        let data = packet(s, &h)?;
        let mut m = Vec::with_capacity(9 + data.len());
        m.push(kind);
        m.push(h[0] & 0x1f);
        m.extend(&h[1..8]);
        m.extend(data);
        out(m);
    }
}

fn pump_audio(s: &mut TcpStream, out: &dyn Fn(Vec<u8>)) -> std::io::Result<()> {
    if read_n(s, 4)? != b"\0raw" {
        return Ok(()); // older Android cannot share sound, the picture still works
    }
    loop {
        let h = read_n(s, 12)?;
        let data = packet(s, &h)?;
        if h[0] & 0x40 == 0 {
            out(data);
        }
    }
}

fn pump_messages(s: &mut TcpStream, on_clip: &dyn Fn(String)) -> std::io::Result<()> {
    loop {
        match read_n(s, 1)?[0] {
            0 => {
                let n = u32_at(&read_n(s, 4)?, 0) as usize;
                if n > 1 << 18 {
                    return Ok(());
                }
                on_clip(String::from_utf8_lossy(&read_n(s, n)?).into_owned());
            }
            1 => {
                read_n(s, 8)?;
            }
            2 => {
                let h = read_n(s, 4)?;
                read_n(s, u16::from_be_bytes([h[2], h[3]]) as usize)?;
            }
            _ => return Ok(()),
        }
    }
}
