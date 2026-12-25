# Perch

Your Android phone on your desktop, in a coloured case.

Perch is its own app (Tauri, Rust, React). For the mirroring it runs scrcpy's small helper on the phone, and does everything else itself: finding and pairing the phone, showing the picture, playing the sound, sending your input.

## Work on it
Needs [Bun](https://bun.sh), [Rust](https://rustup.rs) and, on Windows, the [C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) with "Desktop development with C++".

    bun install
    bun run dev            # the app, with live reload
    bun run dev:web        # only the look, with a pretend phone: http://localhost:5173/?state=here
    bun run tauri build    # makes the installer

The first run downloads adb and the phone helper from the official scrcpy 5.2 release and checks them.

- `src/` is the look. Case colours are in `src/styles.css` and `src/components/case-color.tsx`.
- `src-tauri/src/adb.rs` finds and pairs phones, `mirror.rs` runs a session, `wire.rs` is the input format.

## Credits
- [scrcpy](https://github.com/Genymobile/scrcpy) by Genymobile and Romain Vimont, Apache 2.0
- 21st.dev: [QR Code](https://21st.dev/@tom_ui/components/qr-code) by tom_ui, [Morph Island](https://21st.dev/@sajad/components/morph-island) by sajad
- Icons: Lucide. Font: Gabarito.
