/**
 * Shadow DOM practice dock injected directly beneath YouTube's video player.
 * Completely isolated from YouTube CSS and SPA DOM churn.
 */

import { ACTION_LIST, getSwitchDisplayAction } from './presets.js';
import { formatTime, LOOP_STATES, getRecentVideos } from './state.js';
import { formatMidiBinding, formatMidiMessage } from './midi.js';
import { formatKeyBinding } from './keyboard.js';
import { getYouTubeThumbnailUrl } from './youtube.js';
import {
  clampBpm,
  computeEffectiveBpm,
  getBeatInfo,
  MIN_COUNT_IN_BPM,
  MAX_COUNT_IN_BPM,
} from './count_in.js';

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

const DOCK_TEMPLATE = `
  <div id="dock" class="dock">
    <div class="dock-head">
      <div class="brand">
        <span class="brand-dot" aria-hidden="true"></span>
        <span>YT Foot Player</span>
      </div>

      <button id="midi-pill" type="button" class="status-pill" title="Open Pedal Setup & MIDI status">
        <span class="pill-dot"></span>
        <span id="midi-pill-text">Checking MIDI…</span>
      </button>

      <select id="layout-select" class="select-input" aria-label="Pedal Layout Preset">
        <option value="transport">Layout: Transport</option>
        <option value="looper">Layout: Riff Looper</option>
        <option value="custom">Layout: Custom</option>
      </select>

      <div class="head-right">
        <button id="btn-panel-pedal" type="button" class="btn btn-ghost">Pedal Setup</button>
        <button id="btn-panel-riffs" type="button" class="btn btn-ghost">Riffs &amp; Recent</button>
        <button id="btn-collapse" type="button" class="btn btn-ghost" title="Minimize or expand practice bar">▾ Hide</button>
      </div>
    </div>

    <div id="dock-body">
      <!-- Status, Speed & Loop Strip -->
      <div class="status-row">
        <button id="play-badge" type="button" class="play-badge" title="Play / Pause (or Cancel Count-In)">
          <span id="play-icon">▶</span>
          <span id="play-label">PAUSED</span>
        </button>

        <div class="time-readout">
          <span id="time-cur">00:00</span>
          <span class="time-sep">/</span>
          <span id="time-dur" class="time-dur">00:00</span>
        </div>

        <div id="speed-group" class="speed-group" role="group" aria-label="Playback Speed"></div>

        <button id="loop-readout" type="button" class="loop-readout" title="Click to step A–B Loop (Set A → Set B → Clear)">LOOP: IDLE</button>
      </div>

      <!-- Interactive Loop Timeline & Practice Controls -->
      <div class="timeline-wrap" style="margin-top: 8px;">
        <div id="timeline-track" class="timeline-track" title="Click to seek · Shift+drag (or ✂ Select Loop) to pick A–B loop">
          <div id="timeline-progress" class="timeline-progress"></div>
          <div id="timeline-loop-span" class="timeline-loop-span" hidden></div>
          <div id="timeline-drag-preview" class="timeline-drag-preview" hidden></div>
          <div id="timeline-marker-a" class="timeline-marker timeline-marker--a" hidden title="Drag to adjust Loop A">
            <span class="marker-tag">A</span>
          </div>
          <div id="timeline-marker-b" class="timeline-marker timeline-marker--b" hidden title="Drag to adjust Loop B">
            <span class="marker-tag">B</span>
          </div>
          <div id="timeline-playhead" class="timeline-playhead"></div>
        </div>
        <div id="select-hint" class="select-hint" hidden>
          Drag across the timeline to select Loop A → B (Esc to cancel) · Tip: Hold Shift + drag anytime.
        </div>

        <div class="controls-row">
          <button id="btn-rewind" type="button" class="btn btn-sm">-5s</button>
          <button id="btn-forward" type="button" class="btn btn-sm">+5s</button>
          <button id="btn-restart" type="button" class="btn btn-sm">Restart</button>
          <select id="step-select" class="select-input" aria-label="Seek step size">
            <option value="2">2s</option>
            <option value="3">3s</option>
            <option value="5" selected>5s</option>
            <option value="10">10s</option>
            <option value="15">15s</option>
          </select>

          <button id="btn-loop-step" type="button" class="btn btn-sm btn-loop-step">Set A</button>
          <button id="btn-select-loop" type="button" class="btn btn-sm btn-select-loop" aria-pressed="false">✂ Select Loop</button>
          <button id="btn-loop-clear" type="button" class="btn btn-sm" disabled>Clear</button>
          <button id="btn-nudge-a-back" type="button" class="btn btn-nudge" disabled>A -0.25</button>
          <button id="btn-nudge-a-fwd" type="button" class="btn btn-nudge" disabled>A +0.25</button>
          <button id="btn-nudge-b-back" type="button" class="btn btn-nudge" disabled>B -0.25</button>
          <button id="btn-nudge-b-fwd" type="button" class="btn btn-nudge" disabled>B +0.25</button>
          <button id="btn-quick-save-riff" type="button" class="btn btn-sm" disabled>★ Save Riff</button>

          <label class="checkbox-pill">
            <input id="toggle-restart-a" type="checkbox" checked>
            <span>Restart → A</span>
          </label>
          <label class="checkbox-pill">
            <input id="toggle-preroll" type="checkbox">
            <span>Pre-roll</span>
          </label>
        </div>
      </div>

      <!-- Count-In Click Strip -->
      <div id="countin-bar" class="countin-bar" style="margin-top: 8px;">
        <button id="btn-countin-toggle" type="button" class="btn-countin-toggle" aria-pressed="false" title="Play an audible metronome count-in click before playback starts">
          <span class="countin-led" aria-hidden="true"></span>
          <span id="countin-toggle-text">Count-in: OFF</span>
        </button>

        <div class="countin-controls">
          <select id="countin-beats-select" class="select-input" aria-label="Count-in beats">
            <option value="2">2 beats</option>
            <option value="3">3 beats (3/4)</option>
            <option value="4" selected>4 beats (1 bar)</option>
            <option value="6">6 beats (2×3/4)</option>
            <option value="8">8 beats (2 bars)</option>
          </select>

          <div class="bpm-group" title="Base tempo at 100% playback speed (saved per video)">
            <button id="btn-bpm-dec" type="button" class="btn btn-sm" aria-label="Decrease BPM">−</button>
            <input id="input-bpm" type="number" min="${MIN_COUNT_IN_BPM}" max="${MAX_COUNT_IN_BPM}" step="1" value="100" class="text-input bpm-input" aria-label="Count-in BPM">
            <button id="btn-bpm-inc" type="button" class="btn btn-sm" aria-label="Increase BPM">+</button>
            <span class="bpm-unit">BPM</span>
          </div>

          <button id="btn-tap-tempo" type="button" class="btn btn-sm btn-tap" title="Tap along with the video to set the count-in tempo">Tap</button>

          <span id="eff-bpm-pill" class="eff-bpm-pill" hidden></span>

          <label class="checkbox-pill" title="Automatically scale count-in BPM when practicing at slower playback speeds">
            <input id="toggle-countin-speed" type="checkbox" checked>
            <span>Match speed</span>
          </label>

          <label class="checkbox-pill" title="Pause at Loop A and play a count-in before each A–B loop repetition">
            <input id="toggle-countin-loop" type="checkbox">
            <span>On loop</span>
          </label>

          <label class="countin-vol-wrap" title="Count-in click volume">
            <span aria-hidden="true">🔊</span>
            <input id="input-countin-vol" type="range" min="0" max="100" step="5" value="75" class="countin-vol-slider" aria-label="Count-in click volume">
          </label>

          <button id="btn-test-click" type="button" class="btn btn-sm btn-ghost" title="Play a test click sound">♪ Test</button>
        </div>

        <div id="countin-dots-mini" class="countin-dots-mini" aria-hidden="true"></div>
      </div>

      <!-- Flashing 4-Switch Pedal HUD -->
      <div id="pedal-hud" class="pedal-hud" style="margin-top: 8px;"></div>

      <!-- Expandable Pedal Setup Panel -->
      <div id="panel-pedal" class="panel" hidden style="margin-top: 9px;">
        <div class="panel-head">
          <h3>Pedal &amp; MIDI Setup</h3>
          <button type="button" class="btn btn-ghost btn-sm" data-close-panels>✕ Close</button>
        </div>

        <div id="midi-note" class="info-banner"></div>

        <div class="panel-grid">
          <div class="field">
            <label for="input-mode-select">Input Mode</label>
            <select id="input-mode-select" class="select-input">
              <option value="both">Web MIDI + Keyboard / HID (Both)</option>
              <option value="midi">Web MIDI Only (Keep YouTube keys native)</option>
              <option value="keyboard">Keyboard / Bluetooth HID Only</option>
            </select>
          </div>

          <div class="field">
            <label for="midi-device-select">MIDI Input Device</label>
            <div class="inline-row">
              <select id="midi-device-select" class="select-input">
                <option value="all">All MIDI Inputs</option>
              </select>
              <button id="btn-midi-refresh" type="button" class="btn btn-sm">Refresh</button>
            </div>
          </div>

          <div class="field">
            <label for="midi-debounce">MIDI Debounce (ms)</label>
            <input id="midi-debounce" type="number" min="0" max="1000" step="10" value="120" class="text-input">
          </div>

          <div class="field">
            <label for="hw-preset-select">M-VAVE Chocolate / Hardware Preset</label>
            <div class="inline-row">
              <select id="hw-preset-select" class="select-input">
                <option value="chocolate_pc">Chocolate — MIDI PC 0–3 (Ch 1, USB/BLE)</option>
                <option value="chocolate_cc_toggle">Chocolate — MIDI CC Toggle (20–23)</option>
                <option value="chocolate_cc_momentary">Chocolate — MIDI CC Momentary (≥64)</option>
                <option value="hid_jkl0">Keyboard / HID (j, k, l, 0)</option>
                <option value="hid_arrows_space">Keyboard / HID (←, Space, →, Home)</option>
              </select>
              <button id="btn-apply-hw" type="button" class="btn btn-primary btn-sm">Apply</button>
            </div>
          </div>
        </div>

        <div id="learn-banner" class="learn-banner" hidden>
          <span id="learn-text">Waiting for input…</span>
          <button id="btn-cancel-learn" type="button" class="btn btn-sm">Cancel (Esc)</button>
        </div>

        <div id="switch-grid" class="switch-grid"></div>

        <div class="field">
          <div class="inline-row" style="justify-content: space-between;">
            <label>Live MIDI Monitor (Last 10 messages)</label>
            <button id="btn-clear-monitor" type="button" class="btn btn-ghost btn-sm">Clear</button>
          </div>
          <div id="midi-monitor" class="monitor-box">
            <span class="muted">Tap a MIDI footswitch to see raw messages here…</span>
          </div>
        </div>
      </div>

      <!-- Expandable Riffs & Recent Videos Panel -->
      <div id="panel-riffs" class="panel" hidden style="margin-top: 9px;">
        <div class="panel-head">
          <h3>Saved Riffs &amp; Recent Videos</h3>
          <div class="inline-row">
            <button id="btn-export-json" type="button" class="btn btn-sm">Export JSON</button>
            <label class="btn btn-ghost btn-sm" style="cursor:pointer;">
              Import JSON
              <input id="input-import-json" type="file" accept="application/json,.json" hidden>
            </label>
            <button type="button" class="btn btn-ghost btn-sm" data-close-panels>✕ Close</button>
          </div>
        </div>

        <form id="save-riff-form" class="inline-row">
          <input id="riff-label-input" type="text" class="text-input" placeholder="Save active A–B loop as riff (e.g. Intro, Solo)…">
          <button type="submit" class="btn btn-primary btn-sm">Save Riff</button>
          <button id="btn-prev-riff" type="button" class="btn btn-sm">◀</button>
          <button id="btn-next-riff" type="button" class="btn btn-sm">▶</button>
        </form>

        <div class="panel-grid">
          <div class="field">
            <label>Riffs for Current Video</label>
            <div id="riffs-list" class="item-list"></div>
          </div>
          <div class="field">
            <label>Recently Practiced Videos (Click to Open)</label>
            <div id="recent-list" class="item-list"></div>
          </div>
        </div>
      </div>
    </div>
  </div>

  <!-- Big Across-the-Room Visual Count-In Overlay -->
  <div id="countin-overlay" class="countin-overlay" hidden>
    <div id="countin-overlay-card" class="countin-overlay-card">
      <div id="countin-overlay-label" class="countin-overlay-label">COUNT-IN</div>
      <div id="countin-overlay-num" class="countin-overlay-num">1</div>
      <div id="countin-overlay-dots" class="countin-overlay-dots"></div>
      <div id="countin-overlay-sub" class="countin-overlay-sub">100 BPM</div>
    </div>
  </div>

  <div id="toast-slot" class="toast-slot"></div>
`;

export class ExtensionUI {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;
    this.host = null;
    this.shadow = null;
    this.el = {};

    this.collapsed = false;
    this.activePanel = null; // 'pedal' | 'riffs' | null
    this.learningTarget = null;
    this.selectLoopMode = false;
    this.timelineDragMode = null;
    this.dragStartRatio = 0;
    this.dragCurrentRatio = 0;
    this.flashTimers = new Map();
    this.activeCountInBeat = null;
    this._tapFlashTimer = null;
    this._lastSwitchKey = '';
    this._lastRiffsKey = '';
    this._lastMiniDotsCount = 0;

    this._createHost();
    this._bindEvents();
  }

  _createHost() {
    this.host = document.createElement('div');
    this.host.id = 'yt-foot-player-host';
    this.shadow = this.host.attachShadow({ mode: 'open' });

    if (typeof chrome !== 'undefined' && chrome.runtime?.getURL) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = chrome.runtime.getURL('src/content_styles.css');
      this.shadow.appendChild(link);
    }

    const wrapper = document.createElement('div');
    wrapper.innerHTML = DOCK_TEMPLATE;
    while (wrapper.firstChild) {
      this.shadow.appendChild(wrapper.firstChild);
    }

    const q = (id) => this.shadow.getElementById(id);
    this.el = {
      dock: q('dock'),
      dockBody: q('dock-body'),
      midiPill: q('midi-pill'),
      midiPillText: q('midi-pill-text'),
      layoutSelect: q('layout-select'),
      btnPanelPedal: q('btn-panel-pedal'),
      btnPanelRiffs: q('btn-panel-riffs'),
      btnCollapse: q('btn-collapse'),

      playBadge: q('play-badge'),
      playIcon: q('play-icon'),
      playLabel: q('play-label'),
      timeCur: q('time-cur'),
      timeDur: q('time-dur'),
      speedGroup: q('speed-group'),
      loopReadout: q('loop-readout'),

      timelineTrack: q('timeline-track'),
      timelineProgress: q('timeline-progress'),
      timelineLoopSpan: q('timeline-loop-span'),
      timelineDragPreview: q('timeline-drag-preview'),
      timelineMarkerA: q('timeline-marker-a'),
      timelineMarkerB: q('timeline-marker-b'),
      timelinePlayhead: q('timeline-playhead'),
      selectHint: q('select-hint'),

      btnRewind: q('btn-rewind'),
      btnForward: q('btn-forward'),
      btnRestart: q('btn-restart'),
      stepSelect: q('step-select'),
      btnLoopStep: q('btn-loop-step'),
      btnSelectLoop: q('btn-select-loop'),
      btnLoopClear: q('btn-loop-clear'),
      btnNudgeABack: q('btn-nudge-a-back'),
      btnNudgeAFwd: q('btn-nudge-a-fwd'),
      btnNudgeBBack: q('btn-nudge-b-back'),
      btnNudgeBFwd: q('btn-nudge-b-fwd'),
      btnQuickSaveRiff: q('btn-quick-save-riff'),
      toggleRestartA: q('toggle-restart-a'),
      togglePreroll: q('toggle-preroll'),

      countinBar: q('countin-bar'),
      btnCountinToggle: q('btn-countin-toggle'),
      countinToggleText: q('countin-toggle-text'),
      countinBeatsSelect: q('countin-beats-select'),
      btnBpmDec: q('btn-bpm-dec'),
      inputBpm: q('input-bpm'),
      btnBpmInc: q('btn-bpm-inc'),
      btnTapTempo: q('btn-tap-tempo'),
      effBpmPill: q('eff-bpm-pill'),
      toggleCountinSpeed: q('toggle-countin-speed'),
      toggleCountinLoop: q('toggle-countin-loop'),
      inputCountinVol: q('input-countin-vol'),
      btnTestClick: q('btn-test-click'),
      countinDotsMini: q('countin-dots-mini'),

      countinOverlay: q('countin-overlay'),
      countinOverlayCard: q('countin-overlay-card'),
      countinOverlayLabel: q('countin-overlay-label'),
      countinOverlayNum: q('countin-overlay-num'),
      countinOverlayDots: q('countin-overlay-dots'),
      countinOverlaySub: q('countin-overlay-sub'),

      pedalHud: q('pedal-hud'),
      panelPedal: q('panel-pedal'),
      panelRiffs: q('panel-riffs'),

      midiNote: q('midi-note'),
      inputModeSelect: q('input-mode-select'),
      midiDeviceSelect: q('midi-device-select'),
      btnMidiRefresh: q('btn-midi-refresh'),
      midiDebounce: q('midi-debounce'),
      hwPresetSelect: q('hw-preset-select'),
      btnApplyHw: q('btn-apply-hw'),
      learnBanner: q('learn-banner'),
      learnText: q('learn-text'),
      btnCancelLearn: q('btn-cancel-learn'),
      switchGrid: q('switch-grid'),
      btnClearMonitor: q('btn-clear-monitor'),
      midiMonitor: q('midi-monitor'),

      saveRiffForm: q('save-riff-form'),
      riffLabelInput: q('riff-label-input'),
      btnPrevRiff: q('btn-prev-riff'),
      btnNextRiff: q('btn-next-riff'),
      riffsList: q('riffs-list'),
      recentList: q('recent-list'),
      btnExportJson: q('btn-export-json'),
      inputImportJson: q('input-import-json'),
      toastSlot: q('toast-slot'),
    };
  }

  mountInYouTube() {
    if (this.host.isConnected) return true;
    // Preferred mount point on youtube.com/watch: directly under the video player above title/description
    const below = document.querySelector('#below');
    if (below && below.parentNode) {
      below.insertBefore(this.host, below.firstChild);
      return true;
    }
    const primaryInner = document.querySelector('#primary-inner');
    if (primaryInner) {
      const player = primaryInner.querySelector('#player');
      if (player && player.nextSibling) {
        primaryInner.insertBefore(this.host, player.nextSibling);
      } else {
        primaryInner.appendChild(this.host);
      }
      return true;
    }
    // Mobile youtube fallback
    const playerContainer = document.querySelector('#player-container-id, .player-container');
    if (playerContainer && playerContainer.parentNode) {
      playerContainer.parentNode.insertBefore(this.host, playerContainer.nextSibling);
      return true;
    }
    return false;
  }

  unmount() {
    if (this.host.isConnected) {
      this.host.remove();
    }
  }

  setCollapsed(collapsed) {
    this.collapsed = Boolean(collapsed);
    this.el.dock.classList.toggle('is-collapsed', this.collapsed);
    this.el.dockBody.hidden = this.collapsed;
    this.el.btnCollapse.textContent = this.collapsed ? '▸ Show' : '▾ Hide';
  }

  togglePanel(name) {
    if (this.collapsed && name) {
      this.setCollapsed(false);
    }
    const next = this.activePanel === name ? null : name;
    this.activePanel = next;
    this.el.panelPedal.hidden = next !== 'pedal';
    this.el.panelRiffs.hidden = next !== 'riffs';
    if (next !== 'pedal' && this.learningTarget) {
      this.callbacks.onCancelLearn?.();
    }
  }

  setSelectLoopMode(enabled) {
    this.selectLoopMode = Boolean(enabled);
    this.el.btnSelectLoop.setAttribute('aria-pressed', String(this.selectLoopMode));
    this.el.timelineTrack.classList.toggle('is-select-mode', this.selectLoopMode);
    this.el.selectHint.hidden = !this.selectLoopMode;
    if (!this.selectLoopMode) {
      this.el.timelineDragPreview.hidden = true;
    }
  }

  setLearnState(target, message = '') {
    this.learningTarget = target;
    this.el.learnBanner.hidden = !target;
    if (target) {
      this.el.learnText.textContent = message || 'Waiting for pedal or key input…';
    }
    this._lastSwitchKey = '';
  }

  flashSwitch(switchId) {
    const tile = this.el.pedalHud.querySelector(`[data-switch-id="${CSS.escape(switchId)}"]`);
    if (!tile) return;
    tile.classList.remove('is-flashing');
    void tile.offsetWidth;
    tile.classList.add('is-flashing');
    if (this.flashTimers.has(switchId)) clearTimeout(this.flashTimers.get(switchId));
    this.flashTimers.set(
      switchId,
      setTimeout(() => {
        tile.classList.remove('is-flashing');
        this.flashTimers.delete(switchId);
      }, 280),
    );
  }

  flashTapTempo() {
    const btn = this.el.btnTapTempo;
    if (!btn) return;
    btn.classList.remove('is-tapped');
    void btn.offsetWidth;
    btn.classList.add('is-tapped');
    if (this._tapFlashTimer) clearTimeout(this._tapFlashTimer);
    this._tapFlashTimer = setTimeout(() => {
      btn.classList.remove('is-tapped');
      this._tapFlashTimer = null;
    }, 180);
  }

  _ensureMiniDots(totalBeats) {
    if (this._lastMiniDotsCount === totalBeats) return;
    this._lastMiniDotsCount = totalBeats;
    const dots = [];
    for (let i = 0; i < totalBeats; i += 1) {
      const info = getBeatInfo(i, totalBeats);
      const barGap = info.totalBars > 1 && info.bar > 1 && info.beatInBar === 1 ? ' is-bar-gap' : '';
      const accent = info.accented ? ' is-accent' : '';
      dots.push(`<span class="beat-dot-mini${barGap}${accent}" data-beat-idx="${i}"></span>`);
    }
    this.el.countinDotsMini.innerHTML = dots.join('');
  }

  renderCountInBeat(beatInfo, videoRect = null) {
    this.activeCountInBeat = beatInfo;
    const { el } = this;

    // Position overlay centered over YouTube's <video> if visible in viewport
    if (
      videoRect &&
      videoRect.width > 120 &&
      videoRect.height > 80 &&
      videoRect.bottom > 40 &&
      videoRect.top < window.innerHeight - 40
    ) {
      const cx = Math.max(120, Math.min(window.innerWidth - 120, videoRect.left + videoRect.width / 2));
      const cy = Math.max(90, Math.min(window.innerHeight - 90, videoRect.top + videoRect.height / 2));
      el.countinOverlay.style.left = `${Math.round(cx)}px`;
      el.countinOverlay.style.top = `${Math.round(cy)}px`;
    } else {
      el.countinOverlay.style.left = '50%';
      el.countinOverlay.style.top = '38%';
    }

    el.countinOverlay.hidden = false;
    el.countinOverlayCard.classList.toggle('is-accent', Boolean(beatInfo.accented));
    el.countinOverlayLabel.textContent =
      beatInfo.totalBars > 1
        ? `COUNT-IN · BAR ${beatInfo.bar} / ${beatInfo.totalBars}`
        : 'COUNT-IN';
    el.countinOverlayNum.textContent = String(beatInfo.beatInBar);

    const effRounded = Math.round(beatInfo.effectiveBpm * 10) / 10;
    el.countinOverlaySub.textContent = `${effRounded} BPM`;

    const dotsHtml = [];
    for (let i = 0; i < beatInfo.totalBeats; i += 1) {
      const info = getBeatInfo(i, beatInfo.totalBeats);
      const classes = ['beat-dot-lg'];
      if (info.totalBars > 1 && info.bar > 1 && info.beatInBar === 1) classes.push('is-bar-gap');
      if (info.accented) classes.push('is-accent');
      if (i < beatInfo.index) classes.push('is-past');
      if (i === beatInfo.index) classes.push('is-current');
      dotsHtml.push(`<span class="${classes.join(' ')}"></span>`);
    }
    el.countinOverlayDots.innerHTML = dotsHtml.join('');

    // Highlight mini dots in the dock bar
    el.countinBar.classList.add('is-active');
    this._ensureMiniDots(beatInfo.totalBeats);
    el.countinDotsMini.querySelectorAll('.beat-dot-mini').forEach((dot) => {
      const idx = Number(dot.dataset.beatIdx);
      dot.classList.toggle('is-lit', idx === beatInfo.index);
    });

    // Update play badge immediately
    el.playBadge.classList.remove('play-badge--playing', 'play-badge--paused');
    el.playBadge.classList.add('play-badge--countin');
    el.playIcon.textContent = '●';
    el.playLabel.textContent = `COUNT ${beatInfo.beatNumber}/${beatInfo.totalBeats}`;
  }

  clearCountInVisual(state = null) {
    this.activeCountInBeat = null;
    this.el.countinOverlay.hidden = true;
    this.el.countinBar.classList.remove('is-active');
    this.el.countinDotsMini.querySelectorAll('.beat-dot-mini').forEach((dot) => {
      dot.classList.remove('is-lit');
    });
    if (state) {
      this.renderTick(state);
    }
  }

  showToast(message) {
    if (!message) return;
    const node = document.createElement('div');
    node.className = 'toast';
    node.textContent = message;
    this.el.toastSlot.appendChild(node);
    setTimeout(() => node.remove(), 2200);
  }

  _bindEvents() {
    const { el, callbacks } = this;

    // Prevent YouTube's global keydown shortcuts (numbers 0-9, j/k/l, space, etc.)
    // from firing when typing inside inputs inside our Shadow DOM.
    const stopKeyLeak = (e) => {
      const tag = (e.target?.tagName || '').toUpperCase();
      if ((tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') && e.key !== 'Escape') {
        e.stopPropagation();
      }
    };
    this.shadow.addEventListener('keydown', stopKeyLeak);
    this.shadow.addEventListener('keyup', stopKeyLeak);
    this.shadow.addEventListener('keypress', stopKeyLeak);

    el.midiPill.addEventListener('click', () => this.togglePanel('pedal'));
    el.btnPanelPedal.addEventListener('click', () => this.togglePanel('pedal'));
    el.btnPanelRiffs.addEventListener('click', () => this.togglePanel('riffs'));
    el.btnCollapse.addEventListener('click', () => {
      this.setCollapsed(!this.collapsed);
      callbacks.onCollapseChange?.(this.collapsed);
    });

    this.shadow.querySelectorAll('[data-close-panels]').forEach((btn) => {
      btn.addEventListener('click', () => this.togglePanel(null));
    });

    el.layoutSelect.addEventListener('change', () => {
      callbacks.onLayoutPresetChange?.(el.layoutSelect.value);
    });

    el.playBadge.addEventListener('click', () => callbacks.onAction?.('PLAY_PAUSE'));
    el.loopReadout.addEventListener('click', () => callbacks.onAction?.('LOOP_STEP'));
    el.btnRewind.addEventListener('click', () => callbacks.onAction?.('REWIND'));
    el.btnForward.addEventListener('click', () => callbacks.onAction?.('FORWARD'));
    el.btnRestart.addEventListener('click', () => callbacks.onAction?.('RESTART'));
    el.btnLoopStep.addEventListener('click', () => callbacks.onAction?.('LOOP_STEP'));
    el.btnSelectLoop.addEventListener('click', () => this.setSelectLoopMode(!this.selectLoopMode));
    el.btnLoopClear.addEventListener('click', () => callbacks.onAction?.('LOOP_CLEAR'));
    el.btnNudgeABack.addEventListener('click', () => callbacks.onAction?.('NUDGE_A_BACK'));
    el.btnNudgeAFwd.addEventListener('click', () => callbacks.onAction?.('NUDGE_A_FWD'));
    el.btnNudgeBBack.addEventListener('click', () => callbacks.onAction?.('NUDGE_B_BACK'));
    el.btnNudgeBFwd.addEventListener('click', () => callbacks.onAction?.('NUDGE_B_FWD'));
    el.btnQuickSaveRiff.addEventListener('click', () => {
      this.togglePanel('riffs');
      setTimeout(() => el.riffLabelInput?.focus(), 25);
    });

    el.stepSelect.addEventListener('change', () => {
      callbacks.onUpdateSettings?.({ stepSeconds: Number(el.stepSelect.value) });
    });
    el.toggleRestartA.addEventListener('change', () => {
      callbacks.onUpdateSettings?.({ restartToLoopA: el.toggleRestartA.checked });
    });
    el.togglePreroll.addEventListener('change', () => {
      callbacks.onUpdateSettings?.({ preRollEnabled: el.togglePreroll.checked });
    });

    // Count-In controls
    el.btnCountinToggle.addEventListener('click', () => {
      callbacks.onToggleCountIn?.();
    });
    el.countinBeatsSelect.addEventListener('change', () => {
      callbacks.onUpdateSettings?.({ countInBeats: Number(el.countinBeatsSelect.value) });
    });
    const commitBpm = (raw) => {
      const val = clampBpm(raw);
      el.inputBpm.value = String(val);
      callbacks.onSetCountInBpm?.(val);
    };
    el.inputBpm.addEventListener('change', () => commitBpm(el.inputBpm.value));
    el.btnBpmDec.addEventListener('click', () => commitBpm(Number(el.inputBpm.value) - 5));
    el.btnBpmInc.addEventListener('click', () => commitBpm(Number(el.inputBpm.value) + 5));
    el.btnTapTempo.addEventListener('click', () => callbacks.onTapTempo?.());
    el.toggleCountinSpeed.addEventListener('change', () => {
      callbacks.onUpdateSettings?.({ countInScaleSpeed: el.toggleCountinSpeed.checked });
    });
    el.toggleCountinLoop.addEventListener('change', () => {
      callbacks.onUpdateSettings?.({ countInOnLoop: el.toggleCountinLoop.checked });
    });
    el.inputCountinVol.addEventListener('input', () => {
      const vol = Math.max(0, Math.min(1, Number(el.inputCountinVol.value) / 100));
      callbacks.onUpdateSettings?.({ countInVolume: vol });
    });
    el.btnTestClick.addEventListener('click', () => callbacks.onTestClick?.());

    el.speedGroup.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-speed]');
      if (!btn) return;
      callbacks.onSetSpeed?.(Number(btn.dataset.speed));
    });

    // Timeline scrubber, drag-to-select loop, and draggable A/B markers
    const ratioFromX = (clientX) => {
      const rect = el.timelineTrack.getBoundingClientRect();
      if (rect.width <= 0) return 0;
      return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    };
    const updatePreview = (r1, r2) => {
      const left = Math.min(r1, r2) * 100;
      const width = Math.abs(r2 - r1) * 100;
      el.timelineDragPreview.hidden = false;
      el.timelineDragPreview.style.left = `${left}%`;
      el.timelineDragPreview.style.width = `${Math.max(0.4, width)}%`;
    };

    el.timelineMarkerA.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      e.preventDefault();
      this.timelineDragMode = 'marker-a';
    });
    el.timelineMarkerB.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      e.preventDefault();
      this.timelineDragMode = 'marker-b';
    });
    el.timelineTrack.addEventListener('pointerdown', (e) => {
      const ratio = ratioFromX(e.clientX);
      if (this.selectLoopMode || e.shiftKey) {
        this.timelineDragMode = 'select-loop';
        this.dragStartRatio = ratio;
        this.dragCurrentRatio = ratio;
        updatePreview(ratio, ratio);
      } else {
        this.timelineDragMode = 'scrub';
        callbacks.onSeekRatio?.(ratio);
      }
    });
    window.addEventListener('pointermove', (e) => {
      if (!this.timelineDragMode) return;
      const ratio = ratioFromX(e.clientX);
      if (this.timelineDragMode === 'scrub') callbacks.onSeekRatio?.(ratio);
      else if (this.timelineDragMode === 'select-loop') {
        this.dragCurrentRatio = ratio;
        updatePreview(this.dragStartRatio, ratio);
      } else if (this.timelineDragMode === 'marker-a') callbacks.onSetLoopARatio?.(ratio);
      else if (this.timelineDragMode === 'marker-b') callbacks.onSetLoopBRatio?.(ratio);
    });
    const endDrag = (cancelled) => {
      if (!this.timelineDragMode) return;
      const mode = this.timelineDragMode;
      this.timelineDragMode = null;
      el.timelineDragPreview.hidden = true;
      if (mode === 'select-loop') {
        this.setSelectLoopMode(false);
        if (!cancelled) {
          callbacks.onSelectLoopRange?.(this.dragStartRatio, this.dragCurrentRatio);
        }
      }
    };
    window.addEventListener('pointerup', () => endDrag(false));
    window.addEventListener('pointercancel', () => endDrag(true));
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.selectLoopMode) {
        this.setSelectLoopMode(false);
      } else if (e.key === 'Escape' && this.activeCountInBeat) {
        callbacks.onCancelCountIn?.();
      }
    });

    // Pedal HUD clicks
    el.pedalHud.addEventListener('click', (e) => {
      const tile = e.target.closest('[data-switch-id]');
      if (tile) callbacks.onTriggerSwitch?.(tile.dataset.switchId);
    });

    // Pedal setup controls
    el.inputModeSelect.addEventListener('change', () => {
      callbacks.onUpdateSettings?.({ inputMode: el.inputModeSelect.value });
    });
    el.midiDeviceSelect.addEventListener('change', () => {
      callbacks.onSelectMidiDevice?.(el.midiDeviceSelect.value);
    });
    el.btnMidiRefresh.addEventListener('click', () => callbacks.onReconnectMidi?.());
    el.midiDebounce.addEventListener('change', () => {
      const val = Math.max(0, Math.min(2000, Number(el.midiDebounce.value) || 0));
      el.midiDebounce.value = String(val);
      callbacks.onUpdateSettings?.({ midiDebounceMs: val });
    });
    el.btnApplyHw.addEventListener('click', () => {
      callbacks.onApplyHardwarePreset?.(el.hwPresetSelect.value);
    });
    el.btnCancelLearn.addEventListener('click', () => callbacks.onCancelLearn?.());
    el.btnClearMonitor.addEventListener('click', () => callbacks.onClearMidiMonitor?.());

    el.switchGrid.addEventListener('change', (e) => {
      const card = e.target.closest('[data-switch-id]');
      if (!card) return;
      const switchId = card.dataset.switchId;
      if (e.target.matches('[data-role="action-select"]')) {
        callbacks.onSetSwitchAction?.(switchId, e.target.value);
      } else if (e.target.matches('[data-role="cc-trigger"]')) {
        callbacks.onSetSwitchCcTrigger?.(switchId, e.target.value);
      }
    });
    el.switchGrid.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-role]');
      if (!btn) return;
      const card = btn.closest('[data-switch-id]');
      if (!card) return;
      const switchId = card.dataset.switchId;
      if (btn.dataset.role === 'learn-midi') callbacks.onStartLearnMidi?.(switchId);
      else if (btn.dataset.role === 'learn-key') callbacks.onStartLearnKey?.(switchId);
    });

    // Riffs & Recent Videos panel
    el.saveRiffForm.addEventListener('submit', (e) => {
      e.preventDefault();
      callbacks.onSaveBookmark?.(el.riffLabelInput.value);
      el.riffLabelInput.value = '';
    });
    el.btnPrevRiff.addEventListener('click', () => callbacks.onAction?.('PREV_BOOKMARK'));
    el.btnNextRiff.addEventListener('click', () => callbacks.onAction?.('NEXT_BOOKMARK'));

    el.riffsList.addEventListener('click', (e) => {
      const del = e.target.closest('[data-delete-bookmark]');
      if (del) {
        callbacks.onDeleteBookmark?.(del.dataset.deleteBookmark);
        return;
      }
      const sel = e.target.closest('[data-select-bookmark]');
      if (sel) callbacks.onSelectBookmark?.(sel.dataset.selectBookmark);
    });

    el.recentList.addEventListener('click', (e) => {
      const del = e.target.closest('[data-delete-video]');
      if (del) {
        callbacks.onDeleteVideo?.(del.dataset.deleteVideo);
        return;
      }
      const open = e.target.closest('[data-open-video]');
      if (open) callbacks.onNavigateVideo?.(open.dataset.openVideo);
    });

    el.btnExportJson.addEventListener('click', () => callbacks.onExportJson?.());
    el.inputImportJson.addEventListener('change', () => {
      const file = el.inputImportJson.files?.[0];
      if (file) {
        callbacks.onImportJsonFile?.(file);
        el.inputImportJson.value = '';
      }
    });
  }

  renderMidiStatus(status, settings) {
    const { el } = this;
    const devices = status?.devices || [];
    el.midiPill.classList.remove('status-pill--midi', 'status-pill--ready', 'status-pill--hid');

    let label = 'MIDI Ready';
    if (settings?.inputMode === 'keyboard') {
      el.midiPill.classList.add('status-pill--hid');
      label = 'Keyboard / HID';
    } else if (!status.supported) {
      el.midiPill.classList.add('status-pill--hid');
      label = 'HID Mode (No MIDI)';
    } else if (devices.length > 0) {
      el.midiPill.classList.add('status-pill--midi');
      label = devices.length === 1 ? `MIDI: ${devices[0].name}` : `${devices.length} MIDI Devices`;
    } else {
      el.midiPill.classList.add('status-pill--ready');
      label = 'MIDI Ready (No Pedal)';
    }
    el.midiPillText.textContent = label;

    el.midiNote.className = 'info-banner';
    if (!status.supported) {
      el.midiNote.classList.add('info-banner--warn');
      el.midiNote.textContent = 'Web MIDI is unavailable in this browser. Use Chrome, Edge, Brave, or Arc for MIDI, or use Keyboard / HID mode.';
    } else if (status.error) {
      el.midiNote.classList.add('info-banner--warn');
      el.midiNote.textContent = `${status.error} — Click Refresh to retry MIDI access.`;
    } else if (devices.length > 0) {
      el.midiNote.classList.add('info-banner--ok');
      el.midiNote.textContent = `Connected: ${devices.map((d) => d.name).join(', ')}`;
    } else {
      el.midiNote.textContent = 'Plug in your pedal via USB (Chocolate Plus switch on U) or pair Bluetooth MIDI, then click Refresh.';
    }

    const opts = [
      `<option value="all">All MIDI Inputs (${devices.length})</option>`,
      ...devices.map((d) => `<option value="${escapeHtml(d.id)}">${escapeHtml(d.name)}</option>`),
    ].join('');
    if (el.midiDeviceSelect.innerHTML !== opts) {
      el.midiDeviceSelect.innerHTML = opts;
    }
    const sel = settings?.midiDeviceId || 'all';
    el.midiDeviceSelect.value = devices.some((d) => d.id === sel) ? sel : 'all';
    return label;
  }

  renderMidiMonitor(entries) {
    if (!entries || entries.length === 0) {
      this.el.midiMonitor.innerHTML = '<span class="muted">Tap a MIDI footswitch to see raw messages here…</span>';
      return;
    }
    this.el.midiMonitor.innerHTML = entries
      .map((m) => `<div class="monitor-line">${escapeHtml(formatMidiMessage(m))}</div>`)
      .join('');
  }

  renderTick(state) {
    const { el } = this;
    const { playback, loop, settings, video } = state;

    el.playBadge.classList.remove('play-badge--playing', 'play-badge--paused', 'play-badge--countin');
    if (this.activeCountInBeat) {
      el.playBadge.classList.add('play-badge--countin');
      el.playIcon.textContent = '●';
      el.playLabel.textContent = `COUNT ${this.activeCountInBeat.beatNumber}/${this.activeCountInBeat.totalBeats}`;
    } else if (playback.isPlaying) {
      el.playBadge.classList.add('play-badge--playing');
      el.playIcon.textContent = '❚❚';
      el.playLabel.textContent = 'PLAYING';
    } else {
      el.playBadge.classList.add('play-badge--paused');
      el.playIcon.textContent = '▶';
      el.playLabel.textContent = 'PAUSED';
    }

    el.timeCur.textContent = formatTime(playback.currentTime);
    el.timeDur.textContent = formatTime(playback.duration);

    el.speedGroup.querySelectorAll('[data-speed]').forEach((btn) => {
      btn.classList.toggle('is-active', Math.abs(Number(btn.dataset.speed) - playback.speed) < 0.01);
    });

    // Effective BPM pill when speed-scaling changes the click tempo
    const showScaled =
      Boolean(settings.countInScaleSpeed) &&
      Math.abs((playback.speed || 1) - 1) > 0.01;
    if (showScaled) {
      const eff = computeEffectiveBpm(settings.countInBpm, playback.speed, true);
      const effLabel = `→ ${Math.round(eff)} BPM @ ${Math.round((playback.speed || 1) * 100)}%`;
      el.effBpmPill.hidden = false;
      if (el.effBpmPill.textContent !== effLabel) {
        el.effBpmPill.textContent = effLabel;
      }
    } else {
      el.effBpmPill.hidden = true;
    }

    el.loopReadout.classList.remove('loop-readout--a-set', 'loop-readout--looping');
    el.btnLoopStep.classList.remove('is-aset', 'is-looping');
    if (loop.state === LOOP_STATES.A_SET && typeof loop.a === 'number') {
      el.loopReadout.classList.add('loop-readout--a-set');
      el.loopReadout.textContent = `A SET ${formatTime(loop.a, { decimals: true })}`;
      el.btnLoopStep.textContent = 'Set B';
      el.btnLoopStep.classList.add('is-aset');
    } else if (loop.state === LOOP_STATES.LOOPING && typeof loop.a === 'number' && typeof loop.b === 'number') {
      el.loopReadout.classList.add('loop-readout--looping');
      el.loopReadout.textContent = `LOOP ${formatTime(loop.a, { decimals: true })} → ${formatTime(loop.b, { decimals: true })}`;
      el.btnLoopStep.textContent = 'Clear Loop';
      el.btnLoopStep.classList.add('is-looping');
    } else {
      el.loopReadout.textContent = 'LOOP: IDLE';
      el.btnLoopStep.textContent = 'Set A';
    }

    el.btnRewind.textContent = `-${settings.stepSeconds}s`;
    el.btnForward.textContent = `+${settings.stepSeconds}s`;
    el.btnRestart.textContent = settings.restartToLoopA && loop.a !== null ? 'Jump → A' : 'Restart';

    const hasA = typeof loop.a === 'number';
    const hasB = typeof loop.b === 'number';
    el.btnLoopClear.disabled = loop.state === LOOP_STATES.IDLE;
    el.btnNudgeABack.disabled = !hasA;
    el.btnNudgeAFwd.disabled = !hasA;
    el.btnNudgeBBack.disabled = !hasB;
    el.btnNudgeBFwd.disabled = !hasB;
    el.btnQuickSaveRiff.disabled = !(video.id && loop.state === LOOP_STATES.LOOPING);

    const dur = playback.duration;
    const pct = dur > 0 ? Math.max(0, Math.min(100, (playback.currentTime / dur) * 100)) : 0;
    el.timelineProgress.style.width = `${pct}%`;
    el.timelinePlayhead.style.left = `${pct}%`;

    if (dur > 0 && hasA) {
      const aPct = Math.max(0, Math.min(100, (loop.a / dur) * 100));
      el.timelineMarkerA.hidden = false;
      el.timelineMarkerA.style.left = `${aPct}%`;
      if (hasB) {
        const bPct = Math.max(aPct, Math.min(100, (loop.b / dur) * 100));
        el.timelineMarkerB.hidden = false;
        el.timelineMarkerB.style.left = `${bPct}%`;
        el.timelineLoopSpan.hidden = false;
        el.timelineLoopSpan.style.left = `${aPct}%`;
        el.timelineLoopSpan.style.width = `${Math.max(0.5, bPct - aPct)}%`;
      } else {
        el.timelineMarkerB.hidden = true;
        el.timelineLoopSpan.hidden = true;
      }
    } else {
      el.timelineMarkerA.hidden = true;
      el.timelineMarkerB.hidden = true;
      el.timelineLoopSpan.hidden = true;
    }

    for (const sw of state.switches) {
      const tile = el.pedalHud.querySelector(`[data-switch-id="${CSS.escape(sw.id)}"]`);
      const actEl = tile?.querySelector('[data-role="hud-action"]');
      if (actEl) {
        const txt = getSwitchDisplayAction(sw.action, state);
        if (actEl.textContent !== txt) actEl.textContent = txt;
      }
    }
  }

  renderFull(state) {
    const { el } = this;
    const { settings } = state;

    el.layoutSelect.value = settings.layoutPreset;
    el.stepSelect.value = String(settings.stepSeconds);
    el.toggleRestartA.checked = Boolean(settings.restartToLoopA);
    el.togglePreroll.checked = Boolean(settings.preRollEnabled);
    el.inputModeSelect.value = settings.inputMode;
    if (this.shadow.activeElement !== el.midiDebounce) {
      el.midiDebounce.value = String(settings.midiDebounceMs);
    }

    // Count-In controls sync
    const ciEnabled = Boolean(settings.countInEnabled);
    el.countinBar.classList.toggle('is-enabled', ciEnabled);
    el.btnCountinToggle.setAttribute('aria-pressed', String(ciEnabled));
    el.countinToggleText.textContent = ciEnabled ? 'Count-in: ON' : 'Count-in: OFF';
    el.countinBeatsSelect.value = String(settings.countInBeats ?? 4);
    if (this.shadow.activeElement !== el.inputBpm) {
      el.inputBpm.value = String(settings.countInBpm ?? 100);
    }
    el.toggleCountinSpeed.checked = Boolean(settings.countInScaleSpeed);
    el.toggleCountinLoop.checked = Boolean(settings.countInOnLoop);
    if (this.shadow.activeElement !== el.inputCountinVol) {
      el.inputCountinVol.value = String(Math.round((settings.countInVolume ?? 0.75) * 100));
    }
    this._ensureMiniDots(settings.countInBeats ?? 4);

    // Speed pills
    const cycleKey = settings.speedCycle.join(',');
    if (el.speedGroup.dataset.key !== cycleKey) {
      el.speedGroup.dataset.key = cycleKey;
      el.speedGroup.innerHTML = settings.speedCycle
        .map((r) => `<button type="button" class="speed-pill" data-speed="${r}">${Math.round(r * 100)}%</button>`)
        .join('');
    }

    // Pedal HUD tiles
    const hudKey = JSON.stringify(state.switches.map((s) => [s.id, s.label, s.midi, s.key]));
    if (el.pedalHud.dataset.key !== hudKey) {
      el.pedalHud.dataset.key = hudKey;
      el.pedalHud.innerHTML = state.switches
        .map((sw) => {
          const midiTxt = sw.midi ? formatMidiBinding(sw.midi) : 'No MIDI';
          const keyTxt = sw.key ? `Key ${formatKeyBinding(sw.key)}` : 'No Key';
          return `
            <button type="button" class="pedal-tile" data-switch-id="${escapeHtml(sw.id)}">
              <div class="pedal-tile-top">
                <span class="pedal-badge">${escapeHtml(sw.label)}</span>
                <span class="pedal-led"></span>
              </div>
              <div class="pedal-action" data-role="hud-action"></div>
              <div class="pedal-sub">${escapeHtml(midiTxt)} · ${escapeHtml(keyTxt)}</div>
            </button>
          `;
        })
        .join('');
    }

    // Switch editor grid
    const swKey = JSON.stringify([state.switches, this.learningTarget]);
    if (this._lastSwitchKey !== swKey) {
      this._lastSwitchKey = swKey;
      const opts = ACTION_LIST.map((a) => `<option value="${escapeHtml(a.id)}">${escapeHtml(a.label)}</option>`).join('');
      el.switchGrid.innerHTML = state.switches
        .map((sw) => {
          const lm = this.learningTarget?.switchId === sw.id && this.learningTarget?.mode === 'midi';
          const lk = this.learningTarget?.switchId === sw.id && this.learningTarget?.mode === 'key';
          return `
            <div class="switch-card" data-switch-id="${escapeHtml(sw.id)}">
              <div class="switch-card-head">
                <span class="pedal-badge">${escapeHtml(sw.label)}</span>
                <select class="select-input" data-role="action-select">
                  ${opts.replace(`value="${escapeHtml(sw.action)}"`, `value="${escapeHtml(sw.action)}" selected`)}
                </select>
              </div>
              <div class="binding-line">
                <span class="binding-val">${escapeHtml(formatMidiBinding(sw.midi))}</span>
                <button type="button" class="btn btn-sm btn-learn${lm ? ' is-learning' : ''}" data-role="learn-midi">${lm ? 'Tap…' : 'MIDI Learn'}</button>
              </div>
              ${
                sw.midi?.type === 'cc'
                  ? `<select class="select-input" data-role="cc-trigger">
                      <option value="any-value"${sw.midi.trigger !== 'high-only' ? ' selected' : ''}>CC Toggle (Any Value)</option>
                      <option value="high-only"${sw.midi.trigger === 'high-only' ? ' selected' : ''}>CC Momentary (≥ 64)</option>
                    </select>`
                  : ''
              }
              <div class="binding-line">
                <span class="binding-val">Key: ${escapeHtml(formatKeyBinding(sw.key))}</span>
                <button type="button" class="btn btn-sm btn-learn${lk ? ' is-learning' : ''}" data-role="learn-key">${lk ? 'Press…' : 'Key Learn'}</button>
              </div>
            </div>
          `;
        })
        .join('');
    }

    // Riffs & Recent Videos
    const riffsKey = JSON.stringify([state.video.id, state.loop.activeBookmarkId, state.library]);
    if (this._lastRiffsKey !== riffsKey) {
      this._lastRiffsKey = riffsKey;
      const bookmarks = (state.video.id && state.library[state.video.id]?.bookmarks) || [];
      el.riffsList.innerHTML =
        bookmarks.length === 0
          ? '<p class="muted">No saved riffs for this video yet. Set an A–B loop and save it above.</p>'
          : bookmarks
              .map((bm) => {
                const active = state.loop.activeBookmarkId === bm.id ? ' is-active' : '';
                return `
                  <div class="list-item${active}">
                    <div class="list-item-main" data-select-bookmark="${escapeHtml(bm.id)}">
                      <div class="list-item-title">${escapeHtml(bm.label)}</div>
                      <div class="list-item-meta">${formatTime(bm.a, { decimals: true })} → ${formatTime(bm.b, { decimals: true })} · ${Math.round((bm.speed || 1) * 100)}%</div>
                    </div>
                    <button type="button" class="btn btn-sm" data-select-bookmark="${escapeHtml(bm.id)}">Loop</button>
                    <button type="button" class="btn btn-danger btn-sm" data-delete-bookmark="${escapeHtml(bm.id)}">✕</button>
                  </div>
                `;
              })
              .join('');

      const recents = getRecentVideos(state.library, 15);
      el.recentList.innerHTML =
        recents.length === 0
          ? '<p class="muted">Videos you practice will appear here automatically.</p>'
          : recents
              .map((v) => {
                const isCur = v.id === state.video.id ? ' is-active' : '';
                const count = Array.isArray(v.bookmarks) ? v.bookmarks.length : 0;
                const thumb = getYouTubeThumbnailUrl(v.id);
                const bpmMeta = typeof v.lastBpm === 'number' ? ` · ${v.lastBpm} BPM` : '';
                return `
                  <div class="list-item${isCur}">
                    <img class="thumb-sm" src="${escapeHtml(thumb)}" alt="" loading="lazy" data-open-video="${escapeHtml(v.id)}">
                    <div class="list-item-main" data-open-video="${escapeHtml(v.id)}">
                      <div class="list-item-title">${escapeHtml(v.title || v.id)}</div>
                      <div class="list-item-meta">${Math.round((v.lastSpeed || 1) * 100)}%${escapeHtml(bpmMeta)} · ${count} riff${count === 1 ? '' : 's'}</div>
                    </div>
                    <button type="button" class="btn btn-danger btn-sm" data-delete-video="${escapeHtml(v.id)}">✕</button>
                  </div>
                `;
              })
              .join('');
    }

    this.renderTick(state);
  }
}
