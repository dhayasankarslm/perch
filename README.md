# Perch

Your Android phone on your desktop, with one small dock under it. Tuck it away and only a button is left.

Perch is its own app (Tauri, Rust, React). For the mirroring it runs scrcpy's small helper on the phone, and does everything else itself: finding and pairing the phone, showing the picture, playing the sound, sending your input.

## Work on it
Needs [Bun](https://bun.sh), [Rust](https://rustup.rs) and, on Windows, the [C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) with "Desktop development with C++".

    bun install
    bun run dev            # the app, with live reload
    bun run dev:web        # only the look, with a pretend phone: http://localhost:5173/?state=here
    bun run tauri build    # makes the installer

The first run downloads adb and the phone helper from the official scrcpy 5.2 release and checks them.

- `src/` is the look. `src/components/phone.tsx` is the open phone and its dock, `finder.tsx` the card before that. Colours are in `src/styles.css`.
- `src-tauri/src/adb.rs` finds and pairs phones, `mirror.rs` runs a session, `wire.rs` is the input format.

## Credits
- [scrcpy](https://github.com/Genymobile/scrcpy) by Genymobile and Romain Vimont, Apache 2.0
- 21st.dev: [Toolbar Dock](https://21st.dev/@ruixen.ui/components/toolbar-dock) by Ruixen UI, [Iphone Mockup](https://21st.dev/@lovesickfromthe6ix/components/iphone-mockup) by lovesickfromthe6ix, [Segmented Control](https://21st.dev/@halaska-studio/components/segmented-control) by Halaska UI, [QR Code](https://21st.dev/@starc007/components/beui-qr-code) by Saurabh, [OTP Input](https://21st.dev/@ddoemonn/components/otp-input) and [Loading Button](https://21st.dev/@ddoemonn/components/loading-button) by ddoemonn
- Icons: Lucide. Font: Gabarito.
