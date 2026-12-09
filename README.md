# YT Foot Player (`yt_foot_player`)

**Chrome / Edge / Brave Extension (Recommended — Works on 100% of YouTube Videos):**  
Download **`yt-foot-player-extension.zip`** from the **[Latest Release](https://github.com/agonzago/yt_foot_player/releases/latest)** to control any video directly on `youtube.com` with zero embed restrictions.

**Standalone Web App / Installable PWA (Windows, macOS & Linux):** https://agonzago.github.io/yt_foot_player/  
Open in **Chrome, Edge, Brave, or Arc** and click **`⬇ Install App`** to install it as a standalone desktop app — no login or downloads required.

A lightweight, zero-build practice player for controlling YouTube videos hands-free with a Bluetooth or USB foot controller — built with **M-VAVE Chocolate / Chocolate Plus** in mind, and compatible with any MIDI or Bluetooth HID keyboard pedal via interactive Learn mode.

---

## Chrome / Edge / Brave Extension (Recommended for Official / VEVO Videos)

Many official/VEVO YouTube videos block external embedding (Error 101/150). Use the included **Chrome / Edge / Brave Extension** (`extension/`) to control **100% of videos directly on `youtube.com`** with your USB MIDI, Bluetooth MIDI, or Bluetooth HID foot pedal:

1. Download **`yt-foot-player-extension.zip`** from the [Latest Release](https://github.com/agonzago/yt_foot_player/releases/latest) (or copy the `extension/` folder from this repo) and unzip it into a **permanent folder on your local drive** (for example `Documents/yt-foot-player-extension` or `~/.local/share/yt-foot-player-extension`).
   > **Important:** Do **not** load the extension from a network/NAS share, temporary folder, or a `Downloads` folder you might clean up. If the folder is temporarily unreachable when Chrome starts (for example before a NAS mounts), Chrome will remove the unpacked extension.
2. Open `chrome://extensions` (or `brave://extensions` / `edge://extensions`) and enable **Developer mode** (top-right toggle — leave it ON so unpacked extensions stay active).
3. Click **Load unpacked** and select that local unzipped folder.
4. Open any video on **https://www.youtube.com** (refresh once if a tab was already open) — the **YT Foot Player** practice bar appears right beneath the video!

---

## How to Use Your Pedals

Use the **Layout** dropdown in the practice bar to switch between presets:

- **Layout: Transport (Default)**
  - **A** = Rewind (`-5s`)
  - **B** = Play / Pause
  - **C** = Forward (`+5s`)
  - **D** = Restart (`0:00`, or jump to Loop A)
- **Layout: Riff Looper** *(best for learning a riff or solo)*
  - **A** = Rewind (`-5s`)
  - **B** = Play / Pause
  - **C** = **A–B Loop** — tap once to set **A**, tap again to set **B** and start looping, tap a third time to clear
  - **D** = Cycle playback speed (`50% → 75% → 85% → 100%`)
- **Count-In Click (Extension)**: Toggle **`Count-in: ON`** for an audible metronome click (`2`, `3`, `4`, `6`, or `8` beats) with a big visual countdown before playback starts, restarts, or repeats an A–B loop (**`On loop`**). Tap **`Tap`** to match any song's tempo (saved per video) and enable **`Match speed`** to scale the click when practicing slowed down.
- **Drag-to-Select Loop**: Click **`✂ Select Loop`** (or hold `Shift` and drag across the timeline), then drag the **A** and **B** handles to fine-tune.
- **Saved Riffs & Recent Videos**: Click **`Riffs & Recent`** (extension) or **`Recent` / `Library`** (web app) to save named loops per track and jump back to recently practiced videos.
- **Remap Any Pedal**: Open **`Pedal Setup`** and use **MIDI Learn** or **Key Learn**.

---

## Features

- **Hands-Free Transport & Practice Controls**: Play/Pause, Rewind/Forward (`2s`, `3s`, `5s`, `10s`, `15s`), Restart (`0:00` or Loop A with optional Pre-roll), and Speed cycling (`50%`, `75%`, `85%`, `100%`).
- **Count-In Click & Tap Tempo (Extension)**: Audible Web Audio metronome count-in (`2`, `3`, `4`, `6`, `8` beats) with visual beat countdown, per-video tap-tempo memory, automatic speed scaling, optional loop-repeat count-in, and pedal-mappable Toggle / Tap Tempo actions.
- **Single-Switch A–B Loop Engine**: One footswitch cycles cleanly through `Set A → Set B & Loop → Clear`, with `±0.25s` nudge buttons, draggable timeline markers, and named Riff Bookmarks per video.
- **Unified Web MIDI + Keyboard/HID Input**:
  - Supports **Program Change (PC)**, **Control Change (CC)** in both **Toggle (`any-value`)** and **Momentary (`high-only ≥ 64`)** modes, and **Note On**.
  - Per-switch debounce (`120 ms` default) prevents mechanical switch bounce and press/release double-triggers.
  - Built-in **MIDI-Learn**, **Key-Learn**, and **Live MIDI Monitor** (last 10 raw messages).
  - **Pedal Focus Lock** prevents YouTube's `<iframe>` from stealing keyboard/HID focus in the standalone web app.
- **Across-the-Room Studio UI**: Dark, high-contrast display with large timestamps, playback/loop status badges, and a live 4-switch Pedal HUD that flashes on every trigger.
- **Local Persistence & Portable Backup**: Saves settings, pedal bindings, recent videos, and named A–B riff bookmarks locally, plus one-click JSON export/import compatible between the extension and web app.

---

## Running the Standalone Web App Locally

### macOS (Double-Click)
1. Double-click **`start.command`** in Finder.
2. Your browser will open **`http://127.0.0.1:8765`**.
   > First-time macOS Gatekeeper note: If macOS prompts about opening `start.command`, right-click → **Open**, or run `./start.sh` from Terminal.

### macOS / Linux (Terminal)
```bash
./start.sh
```
Custom port (if `8765` is busy):
```bash
PORT=8766 ./start.sh
```
Start without auto-opening a browser tab:
```bash
./start.sh --no-open
```

> **Important:** Always run over `http://127.0.0.1:<port>` (never open `index.html` via `file://`). YouTube rejects `file://` embeds (Error 150/153) and browsers disable the Web MIDI API outside secure origins (`localhost` / `127.0.0.1`).

---

## Browser Compatibility

| Mode | Supported Browsers |
| :--- | :--- |
| **Chrome/Edge/Brave Extension (Direct on youtube.com)** | **Google Chrome, Brave, Edge, Arc** (Windows, macOS & Linux) |
| **Web MIDI Mode** (USB MIDI & Bluetooth LE MIDI) | **Google Chrome, Brave, Edge, Arc** (Chromium-based) |
| **Bluetooth HID / Keyboard Mode** | **All browsers** (including **Safari**, Chrome, Firefox, Edge) |

---

## Connecting M-VAVE Chocolate / Chocolate Plus

### USB MIDI (Plug & Play on Windows, macOS & Linux)
1. Plug the pedal in via USB. On the **Chocolate Plus**, set the 3-way switch on the back to **`U`** (USB Device mode; `O` = Off, `H` = USB Host for connecting directly to another hardware pedal).
2. Open YouTube (with the extension) or YT Foot Player in **Chrome, Edge, Brave, or Arc** and allow MIDI permission if prompted.
3. Default Program Change messages (`PC 0–3` on Channel 1 for switches A–D) work out of the box. *(If switches ever stop responding, tap `A+B` on the pedal to return to Bank `00`.)*

### Pairing Over Bluetooth on macOS

#### Option A: Bluetooth MIDI Mode (Recommended)
Works reliably with zero keyboard-focus conflicts.

1. Power on your M-VAVE Chocolate in a MIDI mode (Program Change or CC via CubeSuite).
2. On macOS, open **Audio MIDI Setup** (Spotlight → `Audio MIDI Setup`).
3. From the top menu bar, select **Window → Show MIDI Studio**.
4. Click the **Bluetooth** icon in the MIDI Studio toolbar, locate `FootCtrl` / `M-VAVE`, and click **Connect**.
5. Open YouTube (with the extension) or YT Foot Player in **Chrome, Brave, Edge, or Arc**.
6. Click **Pedal Setup**:
   - Choose a Chocolate preset (**PC 0–3**, **CC Toggle**, or **CC Momentary**), or
   - Click **MIDI Learn** on each switch (`A`, `B`, `C`, `D`) and tap the corresponding footswitch.

#### Option B: Bluetooth HID Keyboard Mode (Works in Safari)
1. Set your M-VAVE Chocolate to Keyboard mode in CubeSuite (e.g., `j`, `k`, `l`, `0` or Arrow/Space keys).
2. Pair it in **macOS System Settings → Bluetooth**.
3. Open YT Foot Player in any browser (including Safari).
4. Click **Pedal Setup** → apply a Keyboard/HID preset or use **Key Learn**.
5. In the standalone web app, toggle **🔒 Pedal Lock** ON in the top bar so clicking the video plays/pauses without trapping keyboard focus inside the YouTube iframe.

---

## Troubleshooting

- **Extension disappears after rebooting or restarting Chrome**: Make sure the unzipped extension folder is stored on your **local internal drive** (not on a NAS/network share, USB drive, or a cleaned-up `Downloads` folder) and that **Developer mode** remains turned ON in `chrome://extensions`.
- **YouTube Error 101 / 150 (Video cannot be embedded)**: Install the **[Chrome / Edge / Brave Extension](https://github.com/agonzago/yt_foot_player/releases/latest)** — it runs directly on `youtube.com` so 100% of videos work with no embed restrictions.
- **Pedal fires twice per tap (double-triggering)**:
  - Open **Pedal Setup → Live MIDI Monitor** and tap a switch once.
  - If you see `val = 127` on press and `val = 0` on release (momentary mode), change that switch's CC Trigger Mode to **Momentary (≥ 64)**.
  - If you see `val = 127` on the first tap and `val = 0` on the second tap (toggle mode), keep **Toggle (Any Value)** and adjust **MIDI Debounce** (default `120 ms`).
- **YouTube Error 153**: Make sure you are accessing the standalone app at `http://127.0.0.1:8765` (or the hosted HTTPS link), not via `file://`.
- **Keyboard/HID pedal stops responding after clicking the YouTube video**: Click **Return Focus (Esc)** in the amber banner or enable **🔒 Pedal Lock** in the top bar.

---

## Running Unit Tests

Requires Node.js 18+ (no `npm install` needed):
```bash
node --test tests/*.test.mjs
```
