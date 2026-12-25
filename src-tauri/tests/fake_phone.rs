//! Runs a whole session against a stand-in phone. Needs PERCH_FAKE_ADB, skipped otherwise.
use perch_lib::adb::Adb;
use perch_lib::mirror::{Mirror, Sinks, CONFIG, FRAME, KEY_FRAME, SIZE};
use perch_lib::wire::Msg;
use std::sync::mpsc::channel;
use std::time::Duration;

#[test]
fn whole_session() {
    let Ok(exe) = std::env::var("PERCH_FAKE_ADB") else { return };
    let adb = Adb { exe: exe.into() };
    let (v, video) = channel();
    let (a, audio) = channel();
    let (c, clip) = channel();
    let m = Mirror::start(&adb, "x", "server".as_ref(), Sinks {
        video: Box::new(move |b| drop(v.send(b))),
        audio: Box::new(move |b| drop(a.send(b))),
        clipboard: Box::new(move |t| drop(c.send(t))),
    })
    .unwrap();
    assert_eq!(m.name, "Fake Pixel");
    let t = Duration::from_secs(3);
    let size = video.recv_timeout(t).unwrap();
    assert_eq!(size, [SIZE, 0, 0, 2, 0xd0, 0, 0, 6, 0x40]);
    assert_eq!(video.recv_timeout(t).unwrap()[0], CONFIG);
    assert_eq!(video.recv_timeout(t).unwrap()[0], KEY_FRAME);
    let f = video.recv_timeout(t).unwrap();
    assert_eq!((f[0], u64::from_be_bytes(f[1..9].try_into().unwrap())), (FRAME, 33333));
    assert_eq!(audio.recv_timeout(t).unwrap().len(), 3840);
    assert_eq!(clip.recv_timeout(t).unwrap(), "hello");
    m.send(&Msg::ResetVideo).unwrap();
    m.send(&Msg::Text { text: "ok".into() }).unwrap();
    std::thread::sleep(Duration::from_millis(200));
    assert_eq!(std::fs::read("/tmp/fake/control.bin").unwrap(), [17, 1, 0, 0, 0, 2, b'o', b'k']);
    m.stop();
    let last = video.iter().last().unwrap();
    assert_eq!(last, [9], "the window is told when the session is over");
}
