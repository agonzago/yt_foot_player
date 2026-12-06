# WORKPLAN — yt_foot_player

Execution roadmap for building the Foot-Controlled YouTube Practice Player.
Read [`AGENTS.md`](./AGENTS.md) first for architecture invariants, hardware nuances, and macOS constraints.

---

## Phase 1: Project Skeleton, macOS Launcher & YouTube IFrame Player

**Goal:** Serve the app cleanly over `http://127.0.0.1:8765`, load any YouTube URL/ID, and control basic playback from the parent page.

- [x] Create directory structure (`styles/`, `src/`, `tests/`).
- [x] Create `start.sh` (starts `python3 -m http.server 8765 --bind 127.0.0.1`, avoids port conflict or reports clearly, opens browser on macOS via `open` / Linux via `xdg-open`).
- [x] Create executable `start.command` for double-click launch on macOS Finder (invokes `start.sh` from its own directory).
- [x] Create `index.html` and baseline `styles/main.css` (dark high-contrast layout).
- [x] Implement `src/youtube.js`:
  - [x] Pure `parseYouTubeId(input)` supporting `youtube.com/watch?v=`, `youtu.be/`, `youtube.com/shorts/`, `youtube.com/embed/`, URLs with timestamps/playlists, and bare 11-char IDs.
  - [x] YouTube IFrame Player API loader + wrapper (`loadVideo`, `play`, `pause`, `togglePlay`, `seekTo`, `seekBy`, `setSpeed`, `getAvailableRates`, `getCurrentTime`, `getDuration`, `getState`).
  - [x] Graceful error surface for embed-restricted videos (YouTube errors 101 / 150 / 153) with clear user message.
- [x] Add `tests/youtube.test.mjs` covering `parseYouTubeId` edge cases.

**Phase 1 Done When:**
- Running `./start.sh` opens `http://127.0.0.1:8765` with zero console errors.
- Pasting a YouTube URL loads and plays the video via parent-page controls.
- `node --test tests/youtube.test.mjs` passes.

---

## Phase 2: Transport, A–B Loop Engine, Speed & Saved Library

**Goal:** Build the core musical practice logic as pure, testable state + persistence.

- [x] Implement `src/state.js`:
  - [x] Core actions: `PLAY_PAUSE`, `REWIND`, `FORWARD`, `RESTART`, `JUMP_TO_A`, `LOOP_STEP`, `LOOP_CLEAR`, `NUDGE_A`, `NUDGE_B`, `SPEED_CYCLE`, `SPEED_SET`, `NEXT_BOOKMARK`, `PREV_BOOKMARK`.
  - [x] Single-switch A–B loop state machine (`IDLE → A_SET → LOOPING → IDLE`) enforcing minimum loop duration (`>= 0.5 s`) and safe clamping to `[0, duration]`.
  - [x] Configurable rewind/forward step (`2 s`, `3 s`, `5 s`, `10 s`, `15 s`), restart behavior (`0:00` vs `Loop A`), and speed cycle list (default `[0.5, 0.75, 0.85, 1.0]`).
- [x] Wire loop poller in `src/youtube.js` (`~60 ms` interval while playing, `~300 ms` seek cooldown to prevent double-seeks during buffering).
- [x] Implement `src/storage.js`:
  - [x] Versioned `localStorage` persistence for settings, pedal mappings, recent videos, and named A–B loop bookmarks per video ID.
  - [x] JSON export (download file) and JSON import (file picker with schema validation).
- [x] Add `tests/state.test.mjs` testing A–B loop transitions, clamping, speed cycling, restart behavior, and bookmark management.

**Phase 2 Done When:**
- Single button/action reliably sets A, sets B and loops seamlessly, and clears loop.
- Reloading the page restores the last video, speed, saved loops, and settings.
- `node --test tests/state.test.mjs` passes.

---

## Phase 3: Unified Input Engine (Web MIDI + Keyboard/HID + Learn Mode)

**Goal:** Make any MIDI or Bluetooth HID foot controller work out of the box, with first-class M-VAVE Chocolate / Chocolate Plus presets.

- [x] Implement `src/presets.js`:
  - [x] Action layout presets: **Transport** (`Rewind`, `Play/Pause`, `Forward`, `Restart`), **Riff Looper** (`Rewind`, `Play/Pause`, `A–B Loop`, `Cycle Speed`), and **Custom**.
  - [x] Hardware binding presets:
    - M-VAVE Chocolate — BLE MIDI Program Change (`PC 0–3`, ch 1)
    - M-VAVE Chocolate — BLE MIDI CC Toggle (`CC 20–23` / `any-value`)
    - M-VAVE Chocolate — Keyboard / HID (`j`, `k`, `l`, `0` and Arrow/Space alternative)
- [x] Implement `src/midi.js`:
  - [x] Web MIDI capability check + device hot-plug (`onstatechange`) + selectable input device (or "All MIDI inputs").
  - [x] Pure message parser & matcher supporting `PC`, `CC` (`any-value` toggle mode and `high-only >= 64` momentary mode), and `Note On` (`velocity > 0`).
  - [x] Configurable debounce (default `120 ms`) per binding/message key.
  - [x] Interactive **MIDI-Learn** mode (captures next incoming MIDI event, auto-detects type) and live raw MIDI monitor log (last 10 messages).
- [x] Implement `src/keyboard.js`:
  - [x] Global `keydown` listener ignoring editable elements (`INPUT`, `TEXTAREA`, `SELECT`, `contenteditable`).
  - [x] Interactive **Key-Learn** mode.
  - [x] **YouTube iframe focus protection**: detect when focus moves into the YouTube `<iframe>`, show an instant "Click anywhere or press Esc to return pedal focus" banner, and offer a **"Pedal Focus Lock"** toggle (transparent overlay over iframe so clicks toggle play/pause instead of losing focus).
- [x] Add `tests/midi.test.mjs` testing PC/CC/Note parsing, toggling CC (`0`/`127`), momentary CC (`127` then `0`), and debounce timing.

**Phase 3 Done When:**
- Both Keyboard/HID and Web MIDI trigger the same unified action dispatcher.
- MIDI-Learn and Key-Learn bind any switch in one tap and persist across reloads.
- `node --test` passes all test suites.

---

## Phase 4: Room-Readable Practice UI & macOS Setup Guide

**Goal:** Make the interface effortless to read from across the room while holding an instrument.

- [x] Build the main practice layout in `index.html`, `styles/main.css`, and `src/ui.js`:
  - [x] Top bar: YouTube URL/ID input + Load button, layout preset selector, MIDI/HID connection badge, drawer buttons (Pedal Setup, Library, Help).
  - [x] Large status strip: big play/pause badge, large timestamp (`01:24 / 04:12`), playback speed readout (`75%`), and A–B loop readout (`LOOP 01:12 → 01:28`).
  - [x] Custom interactive timeline scrubber with draggable/clickable playhead, visual `A` and `B` markers, shaded loop span, and `±0.25 s` A/B nudge buttons.
  - [x] Bottom **4-Switch Pedal HUD** showing `[A]`, `[B]`, `[C]`, `[D]` labels, current bound action, and active trigger indicator (short high-contrast glow/flash on every pedal press).
- [x] Build collapsible drawers/modals:
  - [x] **Pedal Setup drawer**: choose input mode (MIDI / Keyboard / Both), pick MIDI device, select preset, run Learn per switch, adjust debounce & CC trigger mode, view live MIDI monitor.
  - [x] **Library drawer**: saved videos, named A–B loop bookmarks per video (save current loop with a label, click to load & activate), JSON export/import.
  - [x] **macOS Setup Help modal**: concise instructions for pairing M-VAVE Chocolate via **Audio MIDI Setup → Show MIDI Studio → Bluetooth** (MIDI mode) vs macOS Bluetooth Settings (HID Keyboard mode), plus browser note (Chrome/Brave/Edge/Arc for Web MIDI; Safari for HID).
- [x] Write `README.md` with quick-start commands, macOS pairing steps, and troubleshooting tips.

**Phase 4 Done When:**
- All core statuses (Playing/Paused, Time, Speed, Loop A–B, active pedal press) are clearly readable from ~6–8 feet away.
- All controls work cleanly by mouse, keyboard, and MIDI without layout overflow on typical Mac window sizes.

---

## Phase 5: Verification & Polish

**Goal:** Confirm everything works end-to-end on macOS with a real browser and foot controller.

- [x] Run full automated test suite: `node --test tests/*.test.mjs`.
- [ ] Verify clean start via `./start.sh` and double-clicking `start.command` on macOS. *(Verified `start.sh` and `start.command` on Linux; note: run `chmod +x start.sh start.command` on macOS if files were created over SMB.)*
- [ ] Verify **Keyboard / HID mode** in Chrome and Safari: *(Verified in headless Chrome; Safari check pending on macOS.)*
  - [x] Load a YouTube video, play/pause, rewind, forward, restart, and run full `IDLE → A → B (loop) → Clear` cycle.
  - [x] Confirm Pedal Focus Lock prevents iframe focus loss.
- [ ] Verify **Web MIDI mode** in Chrome/Brave on macOS: *(MIDI parsing, monitor, and MIDI-Learn verified in headless Chrome via simulated events; physical Bluetooth MIDI hardware check pending on macOS.)*
  - [ ] Pair M-VAVE Chocolate via Audio MIDI Setup Bluetooth MIDI.
  - [ ] Confirm live MIDI monitor receives events and MIDI-Learn binds all 4 switches without double-triggering.
- [x] Verify `localStorage` persistence across browser refresh and JSON export/import round-trip.
- [x] Check browser DevTools console for zero uncaught errors or warnings.
