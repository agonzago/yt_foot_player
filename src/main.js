/**
 * App bootstrap & module wiring for YT Foot Player.
 */

import { createStore, LOOP_STATES } from './state.js';
import {
  YouTubeController,
  parseYouTubeInput,
  fetchYouTubeTitle,
  PLAYER_STATES,
} from './youtube.js';
import {
  MidiManager,
  createMidiDebouncer,
  matchSwitchWithDebounce,
  formatMidiBinding,
} from './midi.js';
import {
  KeyboardManager,
  matchesKeyBinding,
  formatKeyBinding,
} from './keyboard.js';
import {
  loadFromStorage,
  saveToStorage,
  validateImportData,
  downloadJsonFile,
} from './storage.js';
import { UIController } from './ui.js';

function bootstrap() {
  const persisted = loadFromStorage();
  const store = createStore();
  store.dispatch({ type: 'HYDRATE', payload: persisted });

  const debouncer = createMidiDebouncer(store.getState().settings.midiDebounceMs);
  let pendingSpeedForVideo = null;

  // Warn clearly if opened directly via file://
  const isFileProtocol = window.location.protocol === 'file:';

  const yt = new YouTubeController({
    containerId: 'yt-player',
    pollIntervalMs: 60,
    seekCooldownMs: 300,
    getLoopBounds: () => {
      const { loop } = store.getState();
      return {
        active: loop.state === LOOP_STATES.LOOPING,
        a: loop.a,
        b: loop.b,
      };
    },
    onReady: () => {
      const state = store.getState();
      if (state.video.id) {
        pendingSpeedForVideo = state.playback.speed;
        yt.loadVideo(state.video.id, { autoplay: false });
      }
    },
    onStateChange: ({ state: playerState, title, duration, currentTime }) => {
      store.dispatch({
        type: 'UPDATE_PLAYBACK',
        payload: { playerState, duration, currentTime },
      });

      const current = store.getState();
      if (title && current.video.id && (!current.video.title || current.video.title === current.video.id)) {
        store.dispatch({
          type: 'UPDATE_VIDEO_META',
          payload: { videoId: current.video.id, title },
        });
      }

      if (
        pendingSpeedForVideo !== null &&
        (playerState === PLAYER_STATES.PLAYING || playerState === PLAYER_STATES.CUED || playerState === PLAYER_STATES.PAUSED)
      ) {
        yt.setSpeed(pendingSpeedForVideo);
        pendingSpeedForVideo = null;
      }
    },
    onTimeUpdate: ({ currentTime, duration, state: playerState, playbackRate }) => {
      const payload = { currentTime, duration, playerState };
      if (typeof playbackRate === 'number' && playbackRate > 0) {
        payload.speed = playbackRate;
      }
      store.dispatch({ type: 'UPDATE_PLAYBACK', payload });
    },
    onRatesChange: (availableRates) => {
      store.dispatch({ type: 'UPDATE_PLAYBACK', payload: { availableRates } });
    },
    onError: ({ message }) => {
      store.dispatch({ type: 'SET_VIDEO_ERROR', payload: { message } });
      ui.showToast('YouTube playback error — see message overlay.');
    },
  });

  const midi = new MidiManager({
    getDefaultCcTrigger: () => store.getState().settings.midiDefaultCcTrigger,
    onStatusChange: (status) => {
      ui.renderMidiStatus(status, store.getState().settings);
    },
    onMonitorUpdate: (entries) => {
      ui.renderMidiMonitor(entries);
    },
    onMessage: (parsedMsg) => {
      const state = store.getState();
      if (state.settings.inputMode === 'keyboard') return;
      const matched = matchSwitchWithDebounce(parsedMsg, state.switches, debouncer, Date.now());
      if (matched) {
        triggerSwitch(matched);
      }
    },
  });

  const keyboard = new KeyboardManager({
    onFocusTrapped: (trapped) => {
      ui.setFocusTrapped(trapped);
    },
    onKeyEvent: (event) => {
      const state = store.getState();
      if (state.settings.inputMode === 'midi') return false;
      const matched = state.switches.find((sw) => sw.key && matchesKeyBinding(event, sw.key));
      if (!matched) return false;
      triggerSwitch(matched);
      return true;
    },
  });

  function cancelAllLearn() {
    midi.cancelLearn();
    keyboard.cancelLearn();
    ui.setLearnState(null);
    ui.renderFull(store.getState());
  }

  const titleLookupsInFlight = new Set();

  function ensureVideoTitle(videoId) {
    if (!videoId || titleLookupsInFlight.has(videoId)) return;
    const entry = store.getState().library[videoId];
    const hasRealTitle = Boolean(entry?.title && entry.title !== videoId);
    if (hasRealTitle) return;

    titleLookupsInFlight.add(videoId);
    fetchYouTubeTitle(videoId)
      .then((title) => {
        if (!title) return;
        const latest = store.getState().library[videoId];
        if (latest && latest.title && latest.title !== videoId) return;
        store.dispatch({
          type: 'UPDATE_VIDEO_META',
          payload: { videoId, title, preserveOrder: true },
        });
      })
      .finally(() => {
        titleLookupsInFlight.delete(videoId);
      });
  }

  function applyEffects(effects) {
    for (const effect of effects) {
      switch (effect.type) {
        case 'TOGGLE_PLAY':
          yt.togglePlay();
          break;
        case 'SEEK':
          yt.seekTo(effect.time, true);
          break;
        case 'SET_SPEED':
          yt.setSpeed(effect.rate);
          break;
        case 'LOAD_VIDEO':
          pendingSpeedForVideo = effect.speed ?? 1.0;
          yt.loadVideo(effect.videoId, {
            autoplay: Boolean(effect.autoplay),
            startSeconds: effect.startSeconds || 0,
          });
          ensureVideoTitle(effect.videoId);
          break;
        case 'TOAST':
          ui.showToast(effect.message);
          break;
        default:
          break;
      }
    }
  }

  function dispatchAction(type, payload = {}) {
    const result = store.dispatch({ type, payload });
    applyEffects(result.effects);
    return result;
  }

  function triggerSwitch(sw) {
    if (!sw) return;
    ui.flashSwitch(sw.id);
    dispatchAction(sw.action);
  }

  function syncInputModes(settings) {
    debouncer.setDebounceMs(settings.midiDebounceMs);
    midi.setEnabled(settings.inputMode !== 'keyboard');
    keyboard.setEnabled(settings.inputMode !== 'midi');
    midi.setSelectedDevice(settings.midiDeviceId);
    ui.renderMidiStatus(midi.getStatus(), settings);
  }

  const ui = new UIController({
    onLoadUrl: (rawInput) => {
      const parsed = parseYouTubeInput(rawInput);
      if (!parsed) {
        ui.showToast('Invalid YouTube URL or 11-character video ID.');
        return;
      }
      dispatchAction('LOAD_VIDEO', {
        videoId: parsed.videoId,
        startSeconds: parsed.startSeconds || 0,
        autoplay: true,
      });
      ui.el.urlInput.blur();
    },
    onAction: (actionId) => {
      dispatchAction(actionId);
    },
    onTriggerSwitch: (switchId) => {
      const sw = store.getState().switches.find((s) => s.id === switchId);
      if (sw) triggerSwitch(sw);
    },
    onSetSpeed: (rate) => {
      dispatchAction('SPEED_SET', { rate });
    },
    onSeekRatio: (ratio) => {
      const dur = store.getState().playback.duration;
      if (dur <= 0) return;
      const target = ratio * dur;
      yt.seekTo(target, true);
      store.dispatch({ type: 'UPDATE_PLAYBACK', payload: { currentTime: target } });
    },
    onSelectLoopRange: (startRatio, endRatio) => {
      const dur = store.getState().playback.duration;
      if (dur <= 0) {
        ui.showToast('Load and start a video first so its duration is known.');
        return;
      }
      dispatchAction('SET_LOOP_BOUNDS', {
        a: startRatio * dur,
        b: endRatio * dur,
        normalizeOrder: true,
        seek: true,
        toast: true,
      });
    },
    onSetLoopARatio: (ratio) => {
      const dur = store.getState().playback.duration;
      if (dur <= 0) return;
      dispatchAction('SET_LOOP_A', { time: ratio * dur });
    },
    onSetLoopBRatio: (ratio) => {
      const dur = store.getState().playback.duration;
      if (dur <= 0) return;
      dispatchAction('SET_LOOP_B', { time: ratio * dur });
    },
    onLayoutPresetChange: (layoutId) => {
      dispatchAction('SET_LAYOUT_PRESET', { layoutId });
    },
    onApplyHardwarePreset: (presetId) => {
      dispatchAction('APPLY_HARDWARE_PRESET', { presetId });
    },
    onUpdateSettings: (partial) => {
      dispatchAction('UPDATE_SETTINGS', partial);
      syncInputModes(store.getState().settings);
    },
    onToggleFocusLock: () => {
      const next = !store.getState().settings.focusLock;
      dispatchAction('UPDATE_SETTINGS', { focusLock: next });
      if (next) {
        keyboard.returnFocusToPage();
        ui.showToast('Pedal Focus Lock enabled.');
      } else {
        ui.showToast('Pedal Focus Lock disabled.');
      }
    },
    onEnableFocusLock: () => {
      dispatchAction('UPDATE_SETTINGS', { focusLock: true });
      keyboard.returnFocusToPage();
      ui.showToast('Pedal Focus Lock enabled.');
    },
    onReturnFocus: () => {
      keyboard.returnFocusToPage();
    },
    onDismissError: () => {
      dispatchAction('SET_VIDEO_ERROR', { message: null });
    },
    onSelectMidiDevice: (deviceId) => {
      dispatchAction('UPDATE_SETTINGS', { midiDeviceId: deviceId });
      midi.setSelectedDevice(deviceId);
    },
    onReconnectMidi: () => {
      midi.connect().then((ok) => {
        ui.showToast(ok ? 'MIDI devices refreshed.' : 'Web MIDI unavailable.');
      });
    },
    onClearMidiMonitor: () => {
      midi.clearMonitor();
    },
    onAddSwitch: () => {
      dispatchAction('ADD_SWITCH');
    },
    onRemoveSwitch: (switchId) => {
      cancelAllLearn();
      dispatchAction('REMOVE_SWITCH', { switchId });
    },
    onSetSwitchAction: (switchId, actionId) => {
      dispatchAction('SET_SWITCH_ACTION', { switchId, actionId });
    },
    onSetSwitchCcTrigger: (switchId, trigger) => {
      const sw = store.getState().switches.find((s) => s.id === switchId);
      if (!sw?.midi || sw.midi.type !== 'cc') return;
      dispatchAction('SET_SWITCH_MIDI', {
        switchId,
        binding: { ...sw.midi, trigger },
      });
    },
    onClearSwitchMidi: (switchId) => {
      dispatchAction('SET_SWITCH_MIDI', { switchId, binding: null });
    },
    onClearSwitchKey: (switchId) => {
      dispatchAction('SET_SWITCH_KEY', { switchId, binding: null });
    },
    onStartLearnMidi: (switchId) => {
      cancelAllLearn();
      const sw = store.getState().switches.find((s) => s.id === switchId);
      if (!sw) return;
      if (!midi.getStatus().supported) {
        ui.showToast('Web MIDI is not supported in this browser. Use Chrome/Brave/Edge/Arc or Key Learn.');
        return;
      }
      ui.setLearnState(
        { switchId, mode: 'midi' },
        `MIDI Learn [${sw.label}]: Tap your foot pedal switch now…`,
      );
      ui.renderFull(store.getState());
      midi.startLearn((binding) => {
        ui.setLearnState(null);
        dispatchAction('SET_SWITCH_MIDI', { switchId, binding });
        ui.showToast(`Bound [${sw.label}] → ${formatMidiBinding(binding)}`);
      });
    },
    onStartLearnKey: (switchId) => {
      cancelAllLearn();
      const sw = store.getState().switches.find((s) => s.id === switchId);
      if (!sw) return;
      ui.setLearnState(
        { switchId, mode: 'key' },
        `Key Learn [${sw.label}]: Press any key or Bluetooth HID pedal now…`,
      );
      ui.renderFull(store.getState());
      keyboard.startLearn((binding, meta) => {
        ui.setLearnState(null);
        if (meta?.cancelled || !binding) {
          ui.renderFull(store.getState());
          return;
        }
        dispatchAction('SET_SWITCH_KEY', { switchId, binding });
        ui.showToast(`Bound [${sw.label}] → Key ${formatKeyBinding(binding)}`);
      });
    },
    onCancelLearn: () => {
      cancelAllLearn();
    },
    onSaveVideoTitle: (title) => {
      dispatchAction('UPDATE_VIDEO_META', { title });
      ui.showToast('Video label updated.');
    },
    onSaveBookmark: (label) => {
      dispatchAction('SAVE_BOOKMARK', { label });
    },
    onSelectBookmark: (bookmarkId) => {
      dispatchAction('SELECT_BOOKMARK', { bookmarkId });
    },
    onDeleteBookmark: (bookmarkId) => {
      dispatchAction('DELETE_BOOKMARK', { bookmarkId });
    },
    onLoadSavedVideo: (videoId) => {
      dispatchAction('LOAD_VIDEO', { videoId, autoplay: true });
    },
    onDeleteVideo: (videoId) => {
      dispatchAction('DELETE_VIDEO', { videoId });
    },
    onExportJson: () => {
      downloadJsonFile(store.getState());
      ui.showToast('Backup JSON exported.');
    },
    onImportJsonFile: async (file) => {
      try {
        const text = await file.text();
        const validated = validateImportData(text);
        if (!validated.ok) {
          ui.showToast(`Import failed: ${validated.error}`);
          return;
        }
        cancelAllLearn();
        store.dispatch({ type: 'HYDRATE', payload: validated.data });
        saveToStorage(store.getState());
        syncInputModes(store.getState().settings);
        const loadedId = store.getState().video.id;
        if (loadedId) {
          pendingSpeedForVideo = store.getState().playback.speed;
          yt.loadVideo(loadedId, { autoplay: false });
        }
        ui.showToast('Backup imported successfully.');
      } catch (err) {
        ui.showToast(`Import failed: ${err?.message || 'Unable to read file.'}`);
      }
    },
  });

  // Subscribe UI + persistence to store changes
  store.subscribe((state, _effects, action) => {
    if (action?.type === 'UPDATE_PLAYBACK') {
      ui.renderPlaybackTick(state);
      return;
    }
    ui.renderFull(state);
    saveToStorage(state);
  });

  // Initial render and hardware init
  const initialState = store.getState();
  ui.renderFull(initialState);
  for (const entry of Object.values(initialState.library)) {
    if (entry && (!entry.title || entry.title === entry.id)) {
      ensureVideoTitle(entry.id);
    }
  }
  syncInputModes(initialState.settings);
  keyboard.start();
  midi.connect();

  if (isFileProtocol) {
    store.dispatch({
      type: 'SET_VIDEO_ERROR',
      payload: {
        message:
          'This page was opened via file://. Please launch via ./start.sh or start.command so it runs at http://127.0.0.1:8765 (required for YouTube embeds and Web MIDI).',
      },
    });
  } else {
    yt.init(initialState.video.id).catch((err) => {
      store.dispatch({
        type: 'SET_VIDEO_ERROR',
        payload: { message: err?.message || 'Failed to initialize YouTube player.' },
      });
    });
  }

  setupPwaInstall((msg) => ui.showToast(msg));

  // Expose minimal debugging hook on window (handy in DevTools)
  window.__ytFootPlayer = {
    store,
    yt,
    midi,
    keyboard,
    ui,
  };
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap);
} else {
  bootstrap();
}


function setupPwaInstall(showToast) {
  const isSecureContextForSw =
    window.location.protocol === 'https:' ||
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1';

  if (isSecureContextForSw && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // Non-fatal: app works normally without service worker
    });
  }

  const installBtn = document.getElementById('btn-install-pwa');
  if (!installBtn) return;

  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)')?.matches ||
    window.navigator.standalone === true;
  if (isStandalone) {
    installBtn.hidden = true;
    return;
  }

  let deferredPrompt = null;

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event;
    installBtn.hidden = false;
  });

  installBtn.addEventListener('click', async () => {
    if (!deferredPrompt) return;
    installBtn.disabled = true;
    try {
      deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice?.outcome === 'accepted') {
        showToast('Installing YT Foot Player…');
        installBtn.hidden = true;
      }
    } finally {
      deferredPrompt = null;
      installBtn.disabled = false;
    }
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    installBtn.hidden = true;
    showToast('YT Foot Player installed!');
  });
}
