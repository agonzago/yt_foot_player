# yt_foot_player — Foot-Controlled YouTube Practice Player

A lightweight, general-purpose local web app for practicing music with YouTube videos hands-free using a Bluetooth or USB foot controller (designed with **M-VAVE Chocolate / Chocolate Plus** in mind, and extensible to any MIDI or HID keyboard pedal via Learn mode).

Primary target: **macOS** (Mac Mini, Apple Silicon or Intel), while staying 100% OS-agnostic so it also runs cleanly on Linux and Windows.

---

## 1. Environment & Runtime Constraints (Read First)

- **Zero-build static web app**: Pure HTML5, CSS3, and native ES Modules (`<script type="module">`). Do **not** introduce a heavy frontend build pipeline (no Webpack/Vite/React/Electron) unless explicitly requested.
- **Must run over `http://127.0.0.1:<port>` (never `file://`)**:
  - The YouTube IFrame Player API rejects or fails with Error 150/153 on `file://` origins.
  - The Web MIDI API requires a secure context (`http://localhost` / `http://127.0.0.1` or `https://`).
  - Always use a **fixed default port** (e.g., `8765`, configurable via env/arg) so `localStorage` persists across launches.
- **macOS launcher**: Provide a portable shell launcher (`start.sh`) and a double-clickable macOS launcher (`start.command`) backed by standard `python3 -m http.server` (no external Python packages required).
- **Browser compatibility**:
  - **Web MIDI mode**: Chromium-based browsers on macOS (Google Chrome, Brave, Edge, Arc). Safari does **not** support Web MIDI.
  - **Bluetooth HID Keyboard mode**: Works in all browsers (including Safari).
  - Show a clear, non-intrusive status pill indicating MIDI availability and offering Keyboard/HID fallback when Web MIDI is unavailable.

---

## 2. Target Hardware & Input Architecture

The app must be **hardware-general** first, with out-of-the-box presets for **M-VAVE Chocolate / Chocolate Plus** (4 footswitches: A, B, C, D).

### Supported Input Backends
1. **Web MIDI API** (`navigator.requestMIDIAccess`):
   - Works with USB MIDI pedals and Bluetooth LE MIDI pedals paired on macOS via **Audio MIDI Setup → Window → Show MIDI Studio → Bluetooth**.
   - **Critical M-VAVE Chocolate nuance**: Depending on firmware/CubeSuite mode, the Chocolate sends **Program Change (`0xC0`)**, **Control Change (`0xB0`, often toggling `0` and `127` on alternating taps, or momentary `127` down / `0` up)**, or **Note On (`0x90`)**.
   - Normalize incoming MIDI messages and support:
     - `PC` (channel + program number)
     - `CC` (channel + controller number + trigger mode: `any-value` for toggling pedals vs `high-only` (`>= 64`) for momentary press/release)
     - `Note` (channel + note number, velocity > 0)
   - Include per-input debounce (default `120 ms`, configurable) to prevent mechanical switch bounce or momentary press+release double-triggers.
   - Include an interactive **MIDI-Learn** workflow and a **live MIDI monitor** (last 5–10 raw messages) so any pedal can be mapped or debugged in seconds.
2. **Keyboard / Bluetooth HID Mode** (`keydown`):
   - Works with pedals configured as Bluetooth keyboards (e.g., CubeSuite Keyboard mode) and with a regular computer keyboard.
   - Include interactive **Key-Learn** so users can bind any key (`j`, `k`, `l`, `0`, arrows, `PageUp`/`PageDown`, `Space`, etc.).
   - Ignore keyboard shortcuts while typing inside `<input>` / `<textarea>` / `<select>` elements.
   - **Critical YouTube iframe focus trap**: Clicking inside the YouTube `<iframe>` steals keyboard focus so `window` stops receiving `keydown` events. Mitigate this by:
     - Keeping all primary playback controls (scrubber, play/pause, loop handles, speed) in the parent page UI.
     - Providing an optional **"Lock focus for foot pedal"** mode (click-shield over the iframe or automatic focus-return hint/banner whenever `document.activeElement` becomes the iframe).

---

## 3. Core Practice Features

### Playback & Transport
- Load any YouTube video via pasted URL (`youtube.com/watch?v=...`, `youtu.be/...`, `youtube.com/shorts/...`, `youtube.com/embed/...`) or raw 11-character video ID.
- **Play / Pause**
- **Rewind / Forward** by configurable step size (default `5 s`; quick options `2 s`, `3 s`, `5 s`, `10 s`, `15 s`).
- **Restart** (jump to `0:00`, or jump to **Loop A** when an A–B loop is active — configurable toggle).
- **Speed control**: Cycle through practice speeds (e.g., `50%`, `75%`, `85%`, `100%`, plus direct buttons; clamp/snap safely against `player.getAvailablePlaybackRates()`).

### Foot-Friendly A–B Loop State Machine
Must work cleanly with **a single footswitch** (plus UI buttons for fine-tuning):
1. `IDLE` → press **Loop** → sets `A = currentTime`, state becomes `A_SET`.
2. `A_SET` → press **Loop** → sets `B = currentTime` (if `B > A + 0.5 s`), state becomes `LOOPING`, and seeks immediately to `A`.
3. `LOOPING` → press **Loop** → clears loop, state returns to `IDLE`.
- Provide fine-tune nudge controls (`-0.25 s` / `+0.25 s` on A and B) and a clear button in the UI.
- Implement loop playback via a lightweight poller (`~50–80 ms` while playing) with a brief seek cooldown (`~300 ms`) so YouTube buffering never causes repeated re-seeks.
- Optional **pre-roll / lead-in** toggle (e.g., jump `1–2 s` before `A` on manual restart).

### Presets, Layouts & Persistence
- **Built-in 4-switch action presets** (selectable in one click, fully customizable):
  - **Transport (Default)**: `A = Rewind`, `B = Play / Pause`, `C = Forward`, `D = Restart (or Jump to A)`
  - **Riff Looper**: `A = Rewind`, `B = Play / Pause`, `C = A–B Loop (Set A / Set B / Clear)`, `D = Cycle Speed`
  - **Custom**: User-defined action per switch (and optional support for >4 switches / banks).
- **Saved Videos & Riff Bookmarks**:
  - Save videos (title, YouTube ID, last speed, named A–B loop sections like `"Intro"`, `"Solo"`) in `localStorage`.
  - Allow clicking or stepping through saved loop sections per video.
- **Portable Backup**: Export and import all settings, pedal mappings, and saved video/loop libraries as a single `.json` file.

---

## 4. UI & Ergonomics (Designed for Across-the-Room Visibility)

The user is holding an instrument and looking at a monitor from several feet away:
- **Dark, high-contrast stage/studio theme** with large typography for current time, playback state (`PLAYING` / `PAUSED`), speed (`75%`), and loop state (`IDLE` / `A SET` / `LOOPING A → B`).
- **Custom timeline bar** in the parent page showing current playhead, `A` and `B` markers, and highlighted loop region.
- **Live 4-pedal HUD strip** at the bottom of the screen displaying each switch’s assigned action (e.g., `[A] -5s`, `[B] PLAY/PAUSE`, `[C] LOOP`, `[D] 75%`) that briefly flashes/highlights whenever triggered by MIDI or Keyboard so the user gets immediate visual confirmation.
- **Collapsible drawers/modals** for Pedal Mapping (Learn + MIDI monitor), Saved Library, and macOS Setup Help — keeping the main practice screen uncluttered.
- Responsive layout that works well full-screen on a Mac desktop monitor or smaller window alongside a guitar tab/PDF.

---

## 5. Planned Repository Layout

```text
yt_foot_player/
  AGENTS.md             # This file (architecture, invariants, instructions)
  WORKPLAN.md           # Phased implementation checklist
  README.md             # Quick-start & macOS Bluetooth MIDI / HID setup guide
  start.sh              # Cross-platform localhost launcher (macOS/Linux)
  start.command         # Double-clickable macOS launcher (invokes start.sh)
  index.html            # Single-page entry point
  styles/
    main.css            # High-contrast studio UI, HUD, responsive layout
  src/
    main.js             # App bootstrap and module wiring
    state.js            # Pure state store, A-B loop state machine, actions
    youtube.js          # YouTube URL parser, IFrame API wrapper, loop poller
    midi.js             # Web MIDI manager, PC/CC/Note normalizer, debounce, Learn
    keyboard.js         # Keyboard/HID handler, focus-guard, Key-Learn
    presets.js          # Default layouts & M-VAVE Chocolate / Chocolate Plus presets
    storage.js          # localStorage persistence & JSON import/export
    ui.js               # DOM rendering, HUD, timeline, drawers, visual flashes
  tests/
    state.test.mjs      # Pure unit tests (run via `node --test`)
    midi.test.mjs       # MIDI message normalization, toggle/momentary, debounce tests
    youtube.test.mjs    # YouTube URL/ID parsing tests
```

---

## 6. Development & Verification Rules for Agents

- Keep pure logic (`state.js`, `midi.js` parsing/debounce, `youtube.js` URL parsing, `storage.js` schema validation) decoupled from DOM/browser globals so unit tests run cleanly with `node --test` (no npm install required).
- Never hardcode Linux-only paths, tools, or commands. Test scripts must work with standard macOS tools (`python3`, `node` if present, modern Chromium/Safari).
- Keep the UI clean and distraction-free; never auto-capture keys when the user is typing in a text input.
- Update `WORKPLAN.md` checkboxes as phases are completed.
- Before declaring a phase done, run the unit tests and verify the app served from `http://127.0.0.1:8765` with zero console errors.
