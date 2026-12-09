/**
 * Main content script application running directly on youtube.com.
 * Controls YouTube's native HTML5 <video> element directly — 0 embed restrictions!
 */

import { createStore, LOOP_STATES } from './state.js';
import { parseYouTubeId, fetchYouTubeTitle } from './youtube.js';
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
  loadExtStorage,
  saveExtStorage,
  saveExtUiPrefs,
  validateImportData,
  downloadJsonFile,
} from './ext_storage.js';
import {
  CountInEngine,
  createTapTempoCalculator,
  tappedToBaseBpm,
} from './count_in.js';
import { ExtensionUI } from './content_ui.js';

const NATIVE_RATES = [0.25, 0.5, 0.75, 0.85, 1.0, 1.25, 1.5, 2.0];

function getYouTubeVideoElement() {
  return (
    document.querySelector('video.html5-main-video') ||
    document.querySelector('ytd-player video') ||
    document.querySelector('video')
  );
}

function isAdPlaying() {
  return Boolean(document.querySelector('.ad-showing, .ad-interrupting'));
}

function getPageVideoTitle(videoId) {
  const h1 =
    document.querySelector('h1.ytd-watch-metadata yt-formatted-string') ||
    document.querySelector('ytd-watch-metadata h1') ||
    document.querySelector('#title h1');
  const heading = h1?.textContent?.trim();
  if (heading) return heading;

  const docTitle = document.title
    .replace(/^\(\d+\)\s*/, '')
    .replace(/\s*-\s*YouTube$/i, '')
    .trim();
  if (docTitle && docTitle.toLowerCase() !== 'youtube') {
    return docTitle;
  }
  return videoId || '';
}

async function initExtensionApp() {
  const { data: persisted, uiPrefs } = await loadExtStorage();
  const store = createStore();
  store.dispatch({ type: 'HYDRATE', payload: persisted });
  store.dispatch({
    type: 'UPDATE_PLAYBACK',
    payload: { availableRates: NATIVE_RATES },
  });

  const debouncer = createMidiDebouncer(store.getState().settings.midiDebounceMs);
  const countIn = new CountInEngine();
  const tapTempo = createTapTempoCalculator();
  let lastLoopSeekAt = 0;
  let lastMidiLabel = 'MIDI Ready';
  let activeUrlVideoId = null;
  let pendingSpeed = null;
  let saveDebounceTimer = null;

  // Unlock Web Audio API on first user gesture so MIDI-triggered count-in clicks always sound
  const unlockAudioOnce = () => {
    countIn.unlock();
  };
  window.addEventListener('pointerdown', unlockAudioOnce, { capture: true, passive: true, once: true });
  window.addEventListener('keydown', unlockAudioOnce, { capture: true, passive: true, once: true });

  function scheduleSave(state) {
    if (saveDebounceTimer) clearTimeout(saveDebounceTimer);
    saveDebounceTimer = setTimeout(() => {
      saveExtStorage(state);
    }, 150);
  }

  function startCountInAndPlay(video) {
    if (!video || isAdPlaying()) return false;
    const state = store.getState();
    const { settings, playback } = state;

    video.pause();

    const playbackSpeed =
      Number.isFinite(video.playbackRate) && video.playbackRate > 0
        ? video.playbackRate
        : playback.speed || 1.0;

    countIn.start({
      beats: settings.countInBeats,
      bpm: settings.countInBpm,
      playbackSpeed,
      scaleWithSpeed: settings.countInScaleSpeed,
      volume: settings.countInVolume,
      onBeat: (beatInfo) => {
        const curVideo = getYouTubeVideoElement();
        const rect = curVideo ? curVideo.getBoundingClientRect() : null;
        ui.renderCountInBeat(beatInfo, rect);
      },
      onComplete: () => {
        ui.clearCountInVisual(store.getState());
        const curVideo = getYouTubeVideoElement();
        if (curVideo && !isAdPlaying()) {
          curVideo.play().catch(() => {});
        }
      },
      onCancel: () => {
        ui.clearCountInVisual(store.getState());
      },
    });
    return true;
  }

  function handleTapTempo() {
    ui.flashTapTempo();
    const tapped = tapTempo.tap(Date.now());
    if (tapped === null) {
      ui.showToast('Tap again to set BPM…');
      return;
    }

    const state = store.getState();
    const video = getYouTubeVideoElement();
    const speed =
      (video && Number.isFinite(video.playbackRate) && video.playbackRate > 0
        ? video.playbackRate
        : state.playback.speed) || 1.0;
    const scaleWithSpeed = Boolean(state.settings.countInScaleSpeed);
    const baseBpm = tappedToBaseBpm(tapped, speed, scaleWithSpeed);

    dispatchAction('SET_COUNT_IN_BPM', { bpm: baseBpm });

    if (scaleWithSpeed && Math.abs(speed - 1) > 0.01) {
      ui.showToast(`Tempo: ${baseBpm} BPM (${tapped} BPM @ ${Math.round(speed * 100)}%)`);
    } else {
      ui.showToast(`Tempo: ${baseBpm} BPM`);
    }
  }

  function applyEffects(effects) {
    const video = getYouTubeVideoElement();
    const state = store.getState();

    for (const effect of effects) {
      switch (effect.type) {
        case 'TOGGLE_PLAY':
          if (countIn.isActive()) {
            countIn.cancel();
            ui.showToast('Count-in cancelled');
            break;
          }
          if (video) {
            if (video.paused) {
              if (state.settings.countInEnabled && !isAdPlaying()) {
                startCountInAndPlay(video);
              } else {
                video.play().catch(() => {});
              }
            } else {
              video.pause();
            }
          }
          break;

        case 'SEEK': {
          const wasRunning = Boolean((video && !video.paused) || countIn.isActive());
          if (countIn.isActive()) {
            countIn.cancel();
          }
          if (video && Number.isFinite(effect.time)) {
            const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : Infinity;
            video.currentTime = Math.max(0, Math.min(effect.time, dur));

            const shouldCountInOnSeek =
              wasRunning &&
              state.settings.countInEnabled &&
              !isAdPlaying() &&
              (effect.reason === 'restart' ||
                effect.reason === 'jump_to_a' ||
                ((effect.reason === 'loop_start' || effect.reason === 'bookmark') &&
                  state.settings.countInOnLoop));

            if (shouldCountInOnSeek) {
              startCountInAndPlay(video);
            }
          }
          break;
        }

        case 'SET_SPEED':
          if (video && Number.isFinite(effect.rate) && effect.rate > 0) {
            video.playbackRate = effect.rate;
          }
          pendingSpeed = effect.rate;
          break;

        case 'TAP_TEMPO':
          handleTapTempo();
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

  const midi = new MidiManager({
    getDefaultCcTrigger: () => store.getState().settings.midiDefaultCcTrigger,
    onStatusChange: (status) => {
      lastMidiLabel = ui.renderMidiStatus(status, store.getState().settings);
    },
    onMonitorUpdate: (entries) => {
      ui.renderMidiMonitor(entries);
    },
    onMessage: (parsedMsg) => {
      // Only handle MIDI in the visible active YouTube watch tab
      if (document.visibilityState !== 'visible') return;
      if (!activeUrlVideoId) return;
      const state = store.getState();
      if (state.settings.inputMode === 'keyboard') return;
      const matched = matchSwitchWithDebounce(parsedMsg, state.switches, debouncer, Date.now());
      if (matched) {
        triggerSwitch(matched);
      }
    },
  });

  const keyboard = new KeyboardManager({
    onKeyEvent: (event) => {
      if (document.visibilityState !== 'visible') return false;
      if (!activeUrlVideoId) return false;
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

  function syncInputModes(settings) {
    debouncer.setDebounceMs(settings.midiDebounceMs);
    midi.setEnabled(settings.inputMode !== 'keyboard');
    keyboard.setEnabled(settings.inputMode !== 'midi');
    midi.setSelectedDevice(settings.midiDeviceId);
    lastMidiLabel = ui.renderMidiStatus(midi.getStatus(), settings);
  }

  const ui = new ExtensionUI({
    onAction: (actionId) => dispatchAction(actionId),
    onTriggerSwitch: (switchId) => {
      const sw = store.getState().switches.find((s) => s.id === switchId);
      if (sw) triggerSwitch(sw);
    },
    onSetSpeed: (rate) => dispatchAction('SPEED_SET', { rate }),
    onToggleCountIn: () => {
      countIn.unlock();
      if (countIn.isActive()) {
        countIn.cancel();
      }
      dispatchAction('TOGGLE_COUNT_IN');
    },
    onSetCountInBpm: (bpm) => {
      dispatchAction('SET_COUNT_IN_BPM', { bpm });
    },
    onTapTempo: () => {
      countIn.unlock();
      handleTapTempo();
    },
    onTestClick: () => {
      countIn.unlock();
      countIn.playClick(true, store.getState().settings.countInVolume);
    },
    onCancelCountIn: () => {
      if (countIn.cancel()) {
        ui.showToast('Count-in cancelled');
      }
    },
    onSeekRatio: (ratio) => {
      if (countIn.isActive()) countIn.cancel();
      const video = getYouTubeVideoElement();
      if (!video || !Number.isFinite(video.duration) || video.duration <= 0) return;
      const t = ratio * video.duration;
      video.currentTime = t;
      store.dispatch({ type: 'UPDATE_PLAYBACK', payload: { currentTime: t } });
    },
    onSelectLoopRange: (r1, r2) => {
      const dur = store.getState().playback.duration;
      if (dur <= 0) return;
      dispatchAction('SET_LOOP_BOUNDS', {
        a: r1 * dur,
        b: r2 * dur,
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
    onLayoutPresetChange: (layoutId) => dispatchAction('SET_LAYOUT_PRESET', { layoutId }),
    onApplyHardwarePreset: (presetId) => dispatchAction('APPLY_HARDWARE_PRESET', { presetId }),
    onUpdateSettings: (partial) => {
      dispatchAction('UPDATE_SETTINGS', partial);
      syncInputModes(store.getState().settings);
    },
    onSelectMidiDevice: (deviceId) => {
      dispatchAction('UPDATE_SETTINGS', { midiDeviceId: deviceId });
      midi.setSelectedDevice(deviceId);
    },
    onReconnectMidi: () => {
      midi.connect().then((ok) => {
        ui.showToast(ok ? 'MIDI devices refreshed.' : 'Web MIDI unavailable or blocked.');
      });
    },
    onClearMidiMonitor: () => midi.clearMonitor(),
    onSetSwitchAction: (switchId, actionId) => {
      dispatchAction('SET_SWITCH_ACTION', { switchId, actionId });
    },
    onSetSwitchCcTrigger: (switchId, trigger) => {
      const sw = store.getState().switches.find((s) => s.id === switchId);
      if (!sw?.midi || sw.midi.type !== 'cc') return;
      dispatchAction('SET_SWITCH_MIDI', { switchId, binding: { ...sw.midi, trigger } });
    },
    onStartLearnMidi: (switchId) => {
      cancelAllLearn();
      const sw = store.getState().switches.find((s) => s.id === switchId);
      if (!sw) return;
      ui.setLearnState({ switchId, mode: 'midi' }, `MIDI Learn [${sw.label}]: Tap your foot pedal now…`);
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
      ui.setLearnState({ switchId, mode: 'key' }, `Key Learn [${sw.label}]: Press any key or HID pedal now…`);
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
    onCancelLearn: () => cancelAllLearn(),
    onSaveBookmark: (label) => dispatchAction('SAVE_BOOKMARK', { label }),
    onSelectBookmark: (bookmarkId) => dispatchAction('SELECT_BOOKMARK', { bookmarkId }),
    onDeleteBookmark: (bookmarkId) => dispatchAction('DELETE_BOOKMARK', { bookmarkId }),
    onDeleteVideo: (videoId) => dispatchAction('DELETE_VIDEO', { videoId }),
    onNavigateVideo: (videoId) => {
      if (!videoId) return;
      window.location.href = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
    },
    onCollapseChange: (collapsed) => {
      saveExtUiPrefs({ collapsed });
    },
    onExportJson: () => {
      downloadJsonFile(store.getState(), 'yt-foot-player-backup.json');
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
        countIn.cancel();
        store.dispatch({ type: 'HYDRATE', payload: validated.data });
        store.dispatch({ type: 'UPDATE_PLAYBACK', payload: { availableRates: NATIVE_RATES } });
        saveExtStorage(store.getState());
        syncInputModes(store.getState().settings);
        syncCurrentVideoFromUrl(true);
        ui.showToast('Backup imported successfully.');
      } catch (err) {
        ui.showToast(`Import failed: ${err?.message || 'Unable to read file.'}`);
      }
    },
  });

  ui.setCollapsed(Boolean(uiPrefs.collapsed));

  store.subscribe((state, _effects, action) => {
    if (action?.type === 'UPDATE_PLAYBACK') {
      ui.renderTick(state);
      return;
    }
    ui.renderFull(state);
    scheduleSave(state);
  });

  function syncCurrentVideoFromUrl(force = false) {
    const vid = parseYouTubeId(window.location.href);
    if (!vid) {
      activeUrlVideoId = null;
      countIn.cancel();
      tapTempo.reset();
      ui.unmount();
      return;
    }

    ui.mountInYouTube();

    if (vid !== activeUrlVideoId || force) {
      activeUrlVideoId = vid;
      countIn.cancel();
      tapTempo.reset();
      const title = getPageVideoTitle(vid);
      const result = store.dispatch({
        type: 'LOAD_VIDEO',
        payload: { videoId: vid, title, autoplay: false },
      });
      const restoredSpeed = store.getState().playback.speed;
      pendingSpeed = restoredSpeed;
      const video = getYouTubeVideoElement();
      if (video && Number.isFinite(restoredSpeed) && restoredSpeed > 0) {
        video.playbackRate = restoredSpeed;
      }

      if (!title || title === vid) {
        fetchYouTubeTitle(vid).then((fetched) => {
          if (fetched && activeUrlVideoId === vid) {
            store.dispatch({
              type: 'UPDATE_VIDEO_META',
              payload: { videoId: vid, title: fetched, preserveOrder: true },
            });
          }
        });
      }
      void result;
    } else {
      // Refresh title once YouTube finishes populating the heading after SPA navigation
      const domTitle = getPageVideoTitle(vid);
      const curTitle = store.getState().video.title;
      if (domTitle && domTitle !== vid && domTitle !== curTitle) {
        store.dispatch({
          type: 'UPDATE_VIDEO_META',
          payload: { videoId: vid, title: domTitle, preserveOrder: true },
        });
      }
    }
  }

  // Tight 50ms playback & A-B loop poller directly on YouTube's HTML5 <video>
  setInterval(() => {
    if (!activeUrlVideoId) return;
    if (!ui.host.isConnected) {
      ui.mountInYouTube();
    }

    const video = getYouTubeVideoElement();
    if (!video || isAdPlaying()) {
      if (countIn.isActive()) countIn.cancel();
      return;
    }

    if (pendingSpeed !== null && Math.abs(video.playbackRate - pendingSpeed) > 0.01) {
      video.playbackRate = pendingSpeed;
      pendingSpeed = null;
    }

    const currentTime = Number.isFinite(video.currentTime) ? video.currentTime : 0;
    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
    const isPlaying = !video.paused && !video.ended;

    // If user manually starts YouTube playback while a count-in is running, cancel the count-in
    if (countIn.isActive() && isPlaying) {
      countIn.cancel();
    }

    const { loop, settings } = store.getState();
    if (
      !countIn.isActive() &&
      isPlaying &&
      loop.state === LOOP_STATES.LOOPING &&
      typeof loop.a === 'number' &&
      typeof loop.b === 'number' &&
      loop.b > loop.a
    ) {
      const now = Date.now();
      if (currentTime >= loop.b - 0.03 && now - lastLoopSeekAt >= 180) {
        lastLoopSeekAt = now;
        video.currentTime = loop.a;
        if (settings.countInEnabled && settings.countInOnLoop) {
          startCountInAndPlay(video);
        }
      }
    }

    store.dispatch({
      type: 'UPDATE_PLAYBACK',
      payload: {
        currentTime: video.currentTime || 0,
        duration,
        isPlaying,
        speed: video.playbackRate || 1,
      },
    });
  }, 50);

  // Watch YouTube SPA navigation
  window.addEventListener('yt-navigate-finish', () => {
    setTimeout(() => syncCurrentVideoFromUrl(false), 150);
  });
  window.addEventListener('popstate', () => {
    setTimeout(() => syncCurrentVideoFromUrl(false), 150);
  });
  setInterval(() => syncCurrentVideoFromUrl(false), 800);

  // Handle popup messages
  if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      if (msg?.type === 'YTFP_GET_STATUS') {
        sendResponse({
          videoId: activeUrlVideoId,
          collapsed: ui.collapsed,
          midiLabel: lastMidiLabel,
        });
        return true;
      }
      if (msg?.type === 'YTFP_TOGGLE_COLLAPSE') {
        ui.setCollapsed(!ui.collapsed);
        saveExtUiPrefs({ collapsed: ui.collapsed });
        sendResponse({ collapsed: ui.collapsed });
        return true;
      }
      if (msg?.type === 'YTFP_OPEN_PEDAL_SETUP') {
        ui.mountInYouTube();
        ui.setCollapsed(false);
        ui.togglePanel('pedal');
        sendResponse({ ok: true });
        return true;
      }
      return false;
    });
  }

  // Bootstrap UI + Hardware
  ui.renderFull(store.getState());
  syncInputModes(store.getState().settings);
  keyboard.start();
  midi.connect();
  syncCurrentVideoFromUrl(true);

  window.__ytFootPlayerExt = { store, midi, keyboard, countIn, ui };
}

initExtensionApp();
