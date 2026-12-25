//! Talks to the bundled adb. Everything runs hidden, on a private port, so it never
//! fights with another adb on the same computer.
use std::io::Read;
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::mpsc;
use std::time::{Duration, Instant};

const PORT: &str = "15837";

#[derive(Clone)]
pub struct Adb {
    pub exe: PathBuf,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Device {
    pub serial: String,
    pub state: String,
    pub model: String,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Service {
    pub name: String,
    pub kind: String,
    pub addr: String,
}

impl Adb {
    fn command(&self, args: &[&str]) -> Command {
        let mut c = Command::new(&self.exe);
        c.arg("-P").arg(PORT).args(args).stdin(Stdio::null());
        c.env("ADB_MDNS_OPENSCREEN", "1");
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            c.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
        }
        c
    }

    pub fn start_server(&self) -> Result<(), String> {
        self.command(&["start-server"])
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status()
            .map(|_| ())
            .map_err(|e| format!("Could not start adb: {e}"))
    }

    pub fn kill_server(&self) {
        let _ = self.run(&["kill-server"], 3);
    }

    pub fn spawn(&self, args: &[&str]) -> Result<Child, String> {
        self.command(args)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|e| format!("Could not start adb: {e}"))
    }

    /// Runs adb and returns stdout and stderr together. Gives up after `secs`.
    pub fn run(&self, args: &[&str], secs: u64) -> Result<String, String> {
        let mut child = self.spawn(args)?;
        let (tx, rx) = mpsc::channel();
        let mut out = child.stdout.take().unwrap();
        let mut err = child.stderr.take().unwrap();
        let tx2 = tx.clone();
        std::thread::spawn(move || {
            let mut b = Vec::new();
            let _ = out.read_to_end(&mut b);
            let _ = tx.send(b);
        });
        std::thread::spawn(move || {
            let mut b = Vec::new();
            let _ = err.read_to_end(&mut b);
            let _ = tx2.send(b);
        });
        let deadline = Instant::now() + Duration::from_secs(secs);
        let status = loop {
            match child.try_wait() {
                Ok(Some(s)) => break s,
                Ok(None) if Instant::now() > deadline => {
                    let _ = child.kill();
                    let _ = child.wait();
                    return Err("The phone took too long to answer.".into());
                }
                Ok(None) => std::thread::sleep(Duration::from_millis(15)),
                Err(e) => return Err(e.to_string()),
            }
        };
        let mut text = String::new();
        for _ in 0..2 {
            if let Ok(b) = rx.recv_timeout(Duration::from_secs(1)) {
                text.push_str(&String::from_utf8_lossy(&b));
            }
        }
        if status.success() {
            Ok(text)
        } else {
            Err(text.trim().to_string())
        }
    }

    pub fn devices(&self) -> Result<Vec<Device>, String> {
        Ok(parse_devices(&self.run(&["devices", "-l"], 5)?))
    }

    pub fn services(&self) -> Vec<Service> {
        self.run(&["mdns", "services"], 5)
            .map(|t| parse_services(&t))
            .unwrap_or_default()
    }

    /// Returns the phone's permanent id when pairing worked.
    pub fn pair(&self, addr: &str, password: &str) -> Result<String, String> {
        let out = self.run(&["pair", addr, password], 15)?;
        parse_guid(&out).ok_or(out)
    }

    pub fn device_name(&self, d: &Device) -> String {
        let named = self
            .run(&["-s", &d.serial, "shell", "settings", "get", "global", "device_name"], 4)
            .unwrap_or_default();
        let named = named.trim();
        if !named.is_empty() && named != "null" && !named.contains('\n') && named.len() < 60 {
            return named.to_string();
        }
        if d.model.is_empty() { "Your phone".into() } else { d.model.clone() }
    }
}

pub fn parse_devices(text: &str) -> Vec<Device> {
    const STATES: [&str; 7] =
        ["device", "offline", "unauthorized", "authorizing", "connecting", "recovery", "sideload"];
    text.lines()
        .skip_while(|l| !l.starts_with("List of devices"))
        .skip(1)
        .filter_map(|l| {
            let parts: Vec<&str> = l.split_whitespace().collect();
            // Wireless names can hold a space, such as "adb-1234 (2)._adb-tls-connect._tcp"
            let i = parts.iter().skip(1).position(|p| STATES.contains(p))? + 1;
            let model = parts[i + 1..]
                .iter()
                .find_map(|p| p.strip_prefix("model:"))
                .unwrap_or("")
                .replace('_', " ");
            Some(Device { serial: parts[..i].join(" "), state: parts[i].into(), model })
        })
        .collect()
}

pub fn parse_services(text: &str) -> Vec<Service> {
    text.lines()
        .filter_map(|l| {
            let parts: Vec<&str> = l.split_whitespace().collect();
            let i = parts.iter().position(|p| p.starts_with("_adb"))?;
            Some(Service {
                name: parts[..i].join(" "),
                kind: parts[i].trim_end_matches('.').into(),
                addr: parts.get(i + 1)?.to_string(),
            })
        })
        .collect()
}

pub fn parse_guid(text: &str) -> Option<String> {
    let rest = &text[text.find("guid=")? + 5..];
    let end = rest.find(']').unwrap_or(rest.len());
    Some(rest[..end].trim().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_device_list() {
        let t = "* daemon started successfully\nList of devices attached\n\
            R5CT1234  device product:x model:Pixel_8 device:shiba transport_id:1\n\
            adb-99 (2)._adb-tls-connect._tcp offline transport_id:2\n\
            ZY22      unauthorized usb:1-1 transport_id:3\n\n";
        let d = parse_devices(t);
        assert_eq!(d.len(), 3);
        assert_eq!(d[0], Device { serial: "R5CT1234".into(), state: "device".into(), model: "Pixel 8".into() });
        assert_eq!(d[1].serial, "adb-99 (2)._adb-tls-connect._tcp");
        assert_eq!(d[2].state, "unauthorized");
    }

    #[test]
    fn reads_services_and_guid() {
        let t = "List of discovered mdns services\nperch-ab12\t_adb-tls-pairing._tcp\t192.168.1.5:37123\n\
            adb-R5-x\t_adb-tls-connect._tcp.\t192.168.1.5:40001\n";
        let s = parse_services(t);
        assert_eq!(s.len(), 2);
        assert_eq!((s[0].name.as_str(), s[0].addr.as_str()), ("perch-ab12", "192.168.1.5:37123"));
        assert_eq!(s[1].kind, "_adb-tls-connect._tcp");
        assert_eq!(
            parse_guid("Successfully paired to 192.168.1.5:37123 [guid=adb-R5-x]\n").as_deref(),
            Some("adb-R5-x")
        );
        assert_eq!(parse_guid("Failed: Wrong password"), None);
    }
}
