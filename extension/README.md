# YT Foot Player — Chrome / Edge / Brave Extension

Control **any video directly on `youtube.com`** hands-free with your **USB MIDI, Bluetooth MIDI, or Bluetooth HID foot pedal** (built for **M-VAVE Chocolate / Chocolate Plus**, compatible with any pedal via MIDI-Learn / Key-Learn).

Because this runs directly inside `youtube.com`, **100% of YouTube videos work** — including official music videos and VEVO tracks that block external embedding.

---

## 1. Install in 30 Seconds (Windows, macOS & Linux)

1. Unzip **`yt-foot-player-extension.zip`** into a **permanent folder on your local drive** (for example `Documents/yt-foot-player-extension` on Windows/macOS, or `~/.local/share/yt-foot-player-extension` on Linux).
   > **Important:** Do **not** load the extension from a network/NAS drive, temporary folder, or a `Downloads` folder you might delete later. If the folder is unreachable when Chrome starts, Chrome will automatically remove the unpacked extension.
2. Open your browser's Extensions page:
   - **Chrome**: `chrome://extensions`
   - **Brave**: `brave://extensions`
   - **Edge**: `edge://extensions`
3. Turn **Developer mode** ON (top-right toggle — keep it ON so the extension stays active).
4. Click **Load unpacked** and select that permanent local folder.
5. Open any video on **https://www.youtube.com** (refresh once if a YouTube tab was already open) — the **YT Foot Player** practice bar appears right underneath the video!

---

## 2. Connect Your M-VAVE Chocolate / Chocolate Plus

- **USB MIDI (Windows, macOS & Linux)**: Plug in via USB and slide the 3-way switch on the back of the Chocolate Plus to **`U`** (USB Device mode; `O` = Off, `H` = USB Host). Default **`PC 0–3`** on Channel 1 works out of the box!
- **Bluetooth MIDI (macOS)**: Pair via **Audio MIDI Setup → Window → Show MIDI Studio → Bluetooth** → Connect `FootCtrl` / `M-VAVE`.
- **Any other pedal**: Click **Pedal Setup** in the YouTube practice bar and use **MIDI Learn** or **Key Learn**.
- **Want YouTube's native keyboard keys untouched?** Set **Input Mode** to **Web MIDI Only** inside **Pedal Setup**.

---

## 3. How to Use Your Pedals

Use the **Layout** dropdown in the practice bar to switch between presets:

- **Layout: Transport (Default)**
  - **A** = Rewind (`-5s`)
  - **B** = Play / Pause
  - **C** = Forward (`+5s`)
  - **D** = Restart (`0:00`, or jump to Loop A)

- **Layout: Riff Looper** *(best for learning a solo/riff)*
  - **A** = Rewind (`-5s`)
  - **B** = Play / Pause
  - **C** = **A–B Loop**:
    1. Tap **C** at the start of the riff → sets **A**
    2. Tap **C** at the end of the riff → sets **B** and starts looping immediately
    3. Tap **C** a third time → clears the loop
  - **D** = Cycle playback speed (`50% → 75% → 85% → 100%`)

### Handy Extras
- **Count-In Click**: Toggle **`Count-in: ON`** to get an audible metronome click (`2`, `3`, `4`, `6`, or `8` beats) with a big visual beat countdown before playback starts or restarts. Use **`Tap`** to match any song's tempo (automatically saved per video), **`Match speed`** to scale the click tempo when practicing slowed down (e.g., `75%`), and **`On loop`** if you also want a count-in before each A–B loop repeat. You can also map **Toggle Count-In Click** or **Tap Count-In Tempo** to a footswitch in **Pedal Setup**.
- **Mouse loop selection**: Click **`✂ Select Loop`** (or hold `Shift` + drag across the timeline bar), then drag the **A** and **B** handles to fine-tune.
- **Saved riffs & recent videos**: Click **`Riffs & Recent`** to save named loops (`"Intro"`, `"Solo"`) or switch between recently practiced YouTube videos.
- **Hide when just watching**: Click **`▾ Hide`** in the bar or click the **YT Foot Player** icon in your browser toolbar.
