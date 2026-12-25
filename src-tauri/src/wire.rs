//! Messages to the phone, in the format of scrcpy-server 5.2.
use serde::Deserialize;

pub const GENERIC_FINGER: u64 = u64::MAX - 1;
const TEXT_MAX: usize = 300;
const CLIPBOARD_MAX: usize = (1 << 18) - 14;

#[derive(Debug, Deserialize)]
#[serde(tag = "t", rename_all = "camelCase")]
pub enum Msg {
    Key { action: u8, code: u32, #[serde(default)] repeat: u32, #[serde(default)] meta: u32 },
    Text { text: String },
    /// `finger` is absent for a mouse, which acts as a single finger.
    Touch { action: u8, #[serde(default)] finger: Option<u32>, x: i32, y: i32, w: u16, h: u16, pressure: f32 },
    Scroll { x: i32, y: i32, w: u16, h: u16, dx: f32, dy: f32 },
    BackOrWake { action: u8 },
    Copy { cut: bool },
    SetClipboard { text: String, paste: bool },
    ResetVideo,
    ScanFile { path: String },
}

fn cut_at(s: &str, max: usize) -> &str {
    let mut n = s.len().min(max);
    while !s.is_char_boundary(n) {
        n -= 1;
    }
    &s[..n]
}

fn put_str(b: &mut Vec<u8>, s: &str, max: usize) {
    let s = cut_at(s, max);
    b.extend((s.len() as u32).to_be_bytes());
    b.extend(s.as_bytes());
}

fn put_pos(b: &mut Vec<u8>, x: i32, y: i32, w: u16, h: u16) {
    b.extend(x.to_be_bytes());
    b.extend(y.to_be_bytes());
    b.extend(w.to_be_bytes());
    b.extend(h.to_be_bytes());
}

fn i16fp(v: f32) -> i16 {
    ((v / 16.0).clamp(-1.0, 1.0) * 32768.0).min(32767.0) as i16
}

impl Msg {
    pub fn encode(&self) -> Vec<u8> {
        let mut b = Vec::with_capacity(32);
        match self {
            Msg::Key { action, code, repeat, meta } => {
                b.extend([0, *action]);
                b.extend(code.to_be_bytes());
                b.extend(repeat.to_be_bytes());
                b.extend(meta.to_be_bytes());
            }
            Msg::Text { text } => {
                b.push(1);
                put_str(&mut b, text, TEXT_MAX);
            }
            Msg::Touch { action, finger, x, y, w, h, pressure } => {
                b.extend([2, *action]);
                b.extend(finger.map(u64::from).unwrap_or(GENERIC_FINGER).to_be_bytes());
                put_pos(&mut b, *x, *y, *w, *h);
                b.extend(((pressure.clamp(0.0, 1.0) * 65536.0).min(65535.0) as u16).to_be_bytes());
                b.extend([0; 8]); // mouse buttons, unused for a finger
            }
            Msg::Scroll { x, y, w, h, dx, dy } => {
                b.push(3);
                put_pos(&mut b, *x, *y, *w, *h);
                b.extend(i16fp(*dx).to_be_bytes());
                b.extend(i16fp(*dy).to_be_bytes());
                b.extend([0; 4]);
            }
            Msg::BackOrWake { action } => b.extend([4, *action]),
            Msg::Copy { cut } => b.extend([8, if *cut { 2 } else { 1 }]),
            Msg::SetClipboard { text, paste } => {
                b.push(9);
                b.extend([0; 8]); // sequence 0: no answer wanted
                b.push(*paste as u8);
                put_str(&mut b, text, CLIPBOARD_MAX);
            }
            Msg::ResetVideo => b.push(17),
            Msg::ScanFile { path } => {
                b.push(22);
                put_str(&mut b, path, 4096);
            }
        }
        b
    }
}

/// The phone's own text input can produce plain and accented Latin letters. Anything else is pasted.
pub fn typed(text: String) -> Msg {
    let direct = text.chars().all(|c| {
        (' '..='~').contains(&c) || ('À'..='ÿ').contains(&c) && !"ÅÆÇÐ×ØÞßåæçð÷øþ".contains(c)
    });
    if direct && text.len() <= TEXT_MAX {
        Msg::Text { text }
    } else {
        Msg::SetClipboard { text, paste: true }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    // Expected bytes follow scrcpy's own app/tests/test_control_msg_serialize.c
    #[test]
    fn touch() {
        let m = Msg::Touch { action: 0, finger: Some(7), x: 100, y: 200, w: 1080, h: 1920, pressure: 1.0 };
        assert_eq!(
            m.encode(),
            [2, 0, 0, 0, 0, 0, 0, 0, 0, 7, 0, 0, 0, 0x64, 0, 0, 0, 0xc8, 4, 0x38, 7, 0x80, 0xff, 0xff, 0, 0, 0, 0, 0, 0, 0, 0]
        );
        let m = Msg::Touch { action: 1, finger: None, x: 0, y: 0, w: 1, h: 1, pressure: 0.0 };
        assert_eq!(m.encode()[2..10], [0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xfe]);
    }

    #[test]
    fn scroll() {
        let m = Msg::Scroll { x: 260, y: 1026, w: 1080, h: 1920, dx: 16.0, dy: -16.0 };
        assert_eq!(
            m.encode(),
            [3, 0, 0, 1, 4, 0, 0, 4, 2, 4, 0x38, 7, 0x80, 0x7f, 0xff, 0x80, 0, 0, 0, 0, 0]
        );
    }

    #[test]
    fn key_and_clipboard() {
        let m = Msg::Key { action: 1, code: 66, repeat: 5, meta: 0x41 };
        assert_eq!(m.encode(), [0, 1, 0, 0, 0, 66, 0, 0, 0, 5, 0, 0, 0, 0x41]);
        let m = Msg::SetClipboard { text: "hi".into(), paste: true };
        assert_eq!(m.encode(), [9, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 2, b'h', b'i']);
    }

    #[test]
    fn typing_picks_the_right_way() {
        assert!(matches!(typed("hällo".into()), Msg::Text { .. }));
        assert!(matches!(typed("ß".into()), Msg::SetClipboard { .. }));
        assert!(matches!(typed("🙂".into()), Msg::SetClipboard { .. }));
        assert_eq!(cut_at("aä", 2), "a");
    }

    #[test]
    fn reads_json_from_the_window() {
        let m: Msg = serde_json::from_str(r#"{"t":"touch","action":2,"x":1,"y":2,"w":3,"h":4,"pressure":1}"#).unwrap();
        assert!(matches!(m, Msg::Touch { finger: None, .. }));
        let m: Msg = serde_json::from_str(r#"{"t":"backOrWake","action":0}"#).unwrap();
        assert_eq!(m.encode(), [4, 0]);
    }
}
