/**
 * Pure application state store, A–B loop state machine, transport/speed/bookmark reducer.
 * No DOM or browser globals required; fully unit-testable in Node.
 */

import {
  createDefaultSwitches,
  applyLayoutPreset,
  applyHardwarePreset,
} from './presets.js';
import { snapSpeedToAvailable } from './youtube.js';
import {
  DEFAULT_COUNT_IN_BPM,
  DEFAULT_COUNT_IN_BEATS,
  DEFAULT_COUNT_IN_VOLUME,
  clampBpm,
  clampCountInBeats,
  clampVolume,
} from './count_in.js';

export const LOOP_STATES = Object.freeze({
  IDLE: 'IDLE',
  A_SET: 'A_SET',
  LOOPING: 'LOOPING',
});

export const MIN_LOOP_DURATION = 0.5;
export const DEFAULT_NUDGE_STEP = 0.25;
export const DEFAULT_SPEED_CYCLE = Object.freeze([0.5, 0.75, 0.85, 1.0]);
export const STEP_OPTIONS = Object.freeze([2, 3, 5, 10, 15]);

export function clamp(value, min, max) {
  if (!Number.isFinite(value)) return min;
  if (Number.isFinite(max) && max >= min) {
    return Math.min(max, Math.max(min, value));
  }
  return Math.max(min, value);
}

export function roundTime(seconds) {
  return Math.round(seconds * 100) / 100;
}

export function formatTime(seconds, { decimals = false } = {}) {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return decimals ? '00:00.0' : '00:00';
  }
  const totalSec = Math.floor(seconds);
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n) => String(n).padStart(2, '0');

  let base = hours > 0
    ? `${hours}:${pad(mins)}:${pad(secs)}`
    : `${pad(mins)}:${pad(secs)}`;

  if (decimals) {
    const tenth = Math.floor((seconds - totalSec) * 10);
    base += `.${tenth}`;
  }
  return base;
}

export function createDefaultSettings() {
  return {
    stepSeconds: 5,
    restartToLoopA: true,
    preRollEnabled: false,
    preRollSeconds: 1.5,
    countInEnabled: false,
    countInBeats: DEFAULT_COUNT_IN_BEATS,
    countInBpm: DEFAULT_COUNT_IN_BPM,
    countInScaleSpeed: true,
    countInOnLoop: false,
    countInVolume: DEFAULT_COUNT_IN_VOLUME,
    speedCycle: [...DEFAULT_SPEED_CYCLE],
    layoutPreset: 'transport',
    inputMode: 'both', // 'both' | 'midi' | 'keyboard'
    midiDeviceId: 'all',
    midiDebounceMs: 120,
    midiDefaultCcTrigger: 'any-value', // 'any-value' | 'high-only'
    focusLock: false,
  };
}

export function createInitialState(overrides = {}) {
  const settings = {
    ...createDefaultSettings(),
    ...(overrides.settings || {}),
  };
  return {
    video: {
      id: overrides.lastVideoId || null,
      title: '',
      error: null,
    },
    playback: {
      currentTime: 0,
      duration: 0,
      isPlaying: false,
      playerState: -1,
      speed: 1.0,
      availableRates: [0.25, 0.5, 0.75, 0.85, 1.0, 1.25, 1.5, 2.0],
    },
    loop: {
      state: LOOP_STATES.IDLE,
      a: null,
      b: null,
      activeBookmarkId: null,
    },
    settings,
    switches: Array.isArray(overrides.switches) && overrides.switches.length > 0
      ? overrides.switches.map((s) => ({ ...s }))
      : createDefaultSwitches(settings.layoutPreset),
    library: {
      // keyed by videoId: { id, title, lastSpeed, lastBpm, updatedAt, bookmarks: [{ id, label, a, b, speed }] }
      ...(overrides.library || {}),
    },
  };
}

function getEffectiveSpeedCycle(speedCycle, availableRates) {
  const base = Array.isArray(speedCycle) && speedCycle.length > 0
    ? speedCycle
    : DEFAULT_SPEED_CYCLE;

  const unique = [];
  for (const raw of base) {
    const snapped = snapSpeedToAvailable(raw, availableRates);
    if (!unique.some((r) => Math.abs(r - snapped) < 0.001)) {
      unique.push(snapped);
    }
  }
  return unique.length > 0 ? unique : [1.0];
}

function getPreRollTarget(a, settings) {
  if (settings.preRollEnabled && settings.preRollSeconds > 0) {
    return roundTime(Math.max(0, a - settings.preRollSeconds));
  }
  return roundTime(a);
}

function ensureLibraryEntry(library, videoId, fallbackTitle = '', fallbackSpeed = 1.0) {
  const existing = library[videoId];
  if (existing) {
    return {
      ...existing,
      bookmarks: Array.isArray(existing.bookmarks) ? [...existing.bookmarks] : [],
    };
  }
  return {
    id: videoId,
    title: fallbackTitle || videoId,
    lastSpeed: fallbackSpeed,
    updatedAt: Date.now(),
    bookmarks: [],
  };
}

function makeBookmarkId(now = Date.now()) {
  return `bm-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Pure reducer: (state, action) => { state, effects }
 * Effects describe side effects for the player/UI (SEEK, TOGGLE_PLAY, SET_SPEED, LOAD_VIDEO, TAP_TEMPO, TOAST).
 */
export function reduceState(state, action) {
  const effects = [];
  if (!action || typeof action.type !== 'string') {
    return { state, effects };
  }

  const { type, payload = {} } = action;
  const duration = state.playback.duration;
  const maxTime = duration > 0 ? duration : Infinity;

  switch (type) {
    case 'PLAY_PAUSE': {
      effects.push({ type: 'TOGGLE_PLAY' });
      return { state, effects };
    }

    case 'REWIND': {
      const step = Number.isFinite(payload.step) ? payload.step : state.settings.stepSeconds;
      const target = roundTime(Math.max(0, state.playback.currentTime - step));
      effects.push({ type: 'SEEK', time: target, reason: 'rewind' });
      return {
        state: {
          ...state,
          playback: { ...state.playback, currentTime: target },
        },
        effects,
      };
    }

    case 'FORWARD': {
      const step = Number.isFinite(payload.step) ? payload.step : state.settings.stepSeconds;
      const target = roundTime(clamp(state.playback.currentTime + step, 0, maxTime));
      effects.push({ type: 'SEEK', time: target, reason: 'forward' });
      return {
        state: {
          ...state,
          playback: { ...state.playback, currentTime: target },
        },
        effects,
      };
    }

    case 'RESTART': {
      const shouldJumpToA =
        state.settings.restartToLoopA &&
        state.loop.state !== LOOP_STATES.IDLE &&
        typeof state.loop.a === 'number';
      const target = shouldJumpToA
        ? getPreRollTarget(state.loop.a, state.settings)
        : 0;
      effects.push({ type: 'SEEK', time: target, reason: 'restart' });
      return {
        state: {
          ...state,
          playback: { ...state.playback, currentTime: target },
        },
        effects,
      };
    }

    case 'JUMP_TO_A': {
      if (typeof state.loop.a !== 'number') {
        effects.push({ type: 'TOAST', message: 'Loop A is not set yet.' });
        return { state, effects };
      }
      const target = getPreRollTarget(state.loop.a, state.settings);
      effects.push({ type: 'SEEK', time: target, reason: 'jump_to_a' });
      return {
        state: {
          ...state,
          playback: { ...state.playback, currentTime: target },
        },
        effects,
      };
    }

    case 'TOGGLE_COUNT_IN': {
      const nextEnabled =
        typeof payload.enabled === 'boolean'
          ? payload.enabled
          : !state.settings.countInEnabled;
      const nextSettings = {
        ...state.settings,
        countInEnabled: nextEnabled,
      };
      effects.push({
        type: 'TOAST',
        message: nextEnabled
          ? `Count-in ON (${nextSettings.countInBeats} beats · ${nextSettings.countInBpm} BPM)`
          : 'Count-in OFF',
      });
      return {
        state: {
          ...state,
          settings: nextSettings,
        },
        effects,
      };
    }

    case 'SET_COUNT_IN_BPM': {
      const nextBpm = clampBpm(payload.bpm, state.settings.countInBpm);
      const nextLibrary = { ...state.library };
      if (state.video.id) {
        const entry = ensureLibraryEntry(
          nextLibrary,
          state.video.id,
          state.video.title,
          state.playback.speed,
        );
        entry.lastBpm = nextBpm;
        entry.updatedAt = Date.now();
        nextLibrary[state.video.id] = entry;
      }
      return {
        state: {
          ...state,
          settings: {
            ...state.settings,
            countInBpm: nextBpm,
          },
          library: nextLibrary,
        },
        effects,
      };
    }

    case 'TAP_TEMPO': {
      effects.push({ type: 'TAP_TEMPO' });
      return { state, effects };
    }

    case 'LOOP_STEP': {
      const nowTime = Number.isFinite(payload.time)
        ? payload.time
        : state.playback.currentTime;
      const clampedNow = roundTime(clamp(nowTime, 0, maxTime));

      if (state.loop.state === LOOP_STATES.IDLE) {
        return {
          state: {
            ...state,
            loop: {
              state: LOOP_STATES.A_SET,
              a: clampedNow,
              b: null,
              activeBookmarkId: null,
            },
          },
          effects: [
            { type: 'TOAST', message: `Loop A set at ${formatTime(clampedNow, { decimals: true })}` },
          ],
        };
      }

      if (state.loop.state === LOOP_STATES.A_SET) {
        const a = state.loop.a ?? 0;
        if (clampedNow < a + MIN_LOOP_DURATION) {
          return {
            state,
            effects: [
              {
                type: 'TOAST',
                message: `Loop B must be at least ${MIN_LOOP_DURATION}s after A (${formatTime(a, { decimals: true })}).`,
              },
            ],
          };
        }
        const b = roundTime(clamp(clampedNow, a + MIN_LOOP_DURATION, maxTime));
        effects.push({ type: 'SEEK', time: a, reason: 'loop_start' });
        effects.push({
          type: 'TOAST',
          message: `Looping ${formatTime(a, { decimals: true })} → ${formatTime(b, { decimals: true })}`,
        });
        return {
          state: {
            ...state,
            playback: { ...state.playback, currentTime: a },
            loop: {
              state: LOOP_STATES.LOOPING,
              a,
              b,
              activeBookmarkId: null,
            },
          },
          effects,
        };
      }

      // LOOPING -> IDLE
      return {
        state: {
          ...state,
          loop: {
            state: LOOP_STATES.IDLE,
            a: null,
            b: null,
            activeBookmarkId: null,
          },
        },
        effects: [{ type: 'TOAST', message: 'Loop cleared' }],
      };
    }

    case 'LOOP_CLEAR': {
      if (state.loop.state === LOOP_STATES.IDLE) {
        return { state, effects };
      }
      return {
        state: {
          ...state,
          loop: {
            state: LOOP_STATES.IDLE,
            a: null,
            b: null,
            activeBookmarkId: null,
          },
        },
        effects: [{ type: 'TOAST', message: 'Loop cleared' }],
      };
    }

    case 'NUDGE_A':
    case 'NUDGE_A_BACK':
    case 'NUDGE_A_FWD': {
      if (typeof state.loop.a !== 'number') {
        return { state, effects };
      }
      const delta =
        type === 'NUDGE_A_BACK'
          ? -DEFAULT_NUDGE_STEP
          : type === 'NUDGE_A_FWD'
            ? DEFAULT_NUDGE_STEP
            : Number(payload.delta ?? 0);

      const upperBound =
        typeof state.loop.b === 'number'
          ? Math.max(0, state.loop.b - MIN_LOOP_DURATION)
          : maxTime;
      const nextA = roundTime(clamp(state.loop.a + delta, 0, upperBound));

      return {
        state: {
          ...state,
          loop: {
            ...state.loop,
            a: nextA,
          },
        },
        effects,
      };
    }

    case 'NUDGE_B':
    case 'NUDGE_B_BACK':
    case 'NUDGE_B_FWD': {
      if (typeof state.loop.a !== 'number' || typeof state.loop.b !== 'number') {
        return { state, effects };
      }
      const delta =
        type === 'NUDGE_B_BACK'
          ? -DEFAULT_NUDGE_STEP
          : type === 'NUDGE_B_FWD'
            ? DEFAULT_NUDGE_STEP
            : Number(payload.delta ?? 0);

      const lowerBound = state.loop.a + MIN_LOOP_DURATION;
      const nextB = roundTime(clamp(state.loop.b + delta, lowerBound, maxTime));

      return {
        state: {
          ...state,
          loop: {
            ...state.loop,
            b: nextB,
          },
        },
        effects,
      };
    }

    case 'SET_LOOP_A': {
      const raw = Number(payload.time);
      if (!Number.isFinite(raw)) return { state, effects };
      const upperBound =
        typeof state.loop.b === 'number'
          ? Math.max(0, state.loop.b - MIN_LOOP_DURATION)
          : maxTime;
      const nextA = roundTime(clamp(raw, 0, upperBound));
      const nextState =
        typeof state.loop.b === 'number' ? LOOP_STATES.LOOPING : LOOP_STATES.A_SET;
      return {
        state: {
          ...state,
          loop: {
            ...state.loop,
            state: nextState,
            a: nextA,
          },
        },
        effects,
      };
    }

    case 'SET_LOOP_B': {
      if (typeof state.loop.a !== 'number') return { state, effects };
      const raw = Number(payload.time);
      if (!Number.isFinite(raw)) return { state, effects };
      const lowerBound = state.loop.a + MIN_LOOP_DURATION;
      const nextB = roundTime(clamp(raw, lowerBound, maxTime));
      return {
        state: {
          ...state,
          loop: {
            ...state.loop,
            state: LOOP_STATES.LOOPING,
            b: nextB,
          },
        },
        effects,
      };
    }

    case 'SET_LOOP_BOUNDS': {
      let rawA = Number(payload.a);
      let rawB = Number(payload.b);
      if (!Number.isFinite(rawA) || !Number.isFinite(rawB)) {
        return { state, effects };
      }
      if (payload.normalizeOrder && rawA > rawB) {
        [rawA, rawB] = [rawB, rawA];
      }
      const a = roundTime(clamp(rawA, 0, maxTime));
      const b = roundTime(clamp(rawB, 0, maxTime));
      if (b < a + MIN_LOOP_DURATION) {
        return {
          state,
          effects: [{ type: 'TOAST', message: `Loop must be at least ${MIN_LOOP_DURATION}s long.` }],
        };
      }
      const shouldSeek = payload.seek !== false;
      if (shouldSeek) {
        effects.push({ type: 'SEEK', time: a, reason: 'loop_start' });
      }
      if (payload.toast) {
        effects.push({
          type: 'TOAST',
          message: `Looping ${formatTime(a, { decimals: true })} → ${formatTime(b, { decimals: true })}`,
        });
      }
      return {
        state: {
          ...state,
          playback: shouldSeek ? { ...state.playback, currentTime: a } : state.playback,
          loop: {
            state: LOOP_STATES.LOOPING,
            a,
            b,
            activeBookmarkId: payload.bookmarkId ?? null,
          },
        },
        effects,
      };
    }

    case 'SPEED_CYCLE': {
      const cycle = getEffectiveSpeedCycle(
        state.settings.speedCycle,
        state.playback.availableRates,
      );
      const current = state.playback.speed;
      const nextRate =
        cycle.find((r) => r > current + 0.001) ?? cycle[0];

      return reduceState(state, { type: 'SPEED_SET', payload: { rate: nextRate } });
    }

    case 'SPEED_DOWN': {
      const cycle = getEffectiveSpeedCycle(
        state.settings.speedCycle,
        state.playback.availableRates,
      );
      const current = state.playback.speed;
      let target = cycle[0];
      for (const r of cycle) {
        if (r < current - 0.001) target = r;
      }
      return reduceState(state, { type: 'SPEED_SET', payload: { rate: target } });
    }

    case 'SPEED_UP': {
      const cycle = getEffectiveSpeedCycle(
        state.settings.speedCycle,
        state.playback.availableRates,
      );
      const current = state.playback.speed;
      const target = cycle.find((r) => r > current + 0.001) ?? cycle[cycle.length - 1];
      return reduceState(state, { type: 'SPEED_SET', payload: { rate: target } });
    }

    case 'SPEED_SET': {
      const snapped = snapSpeedToAvailable(
        payload.rate,
        state.playback.availableRates,
      );
      const nextLibrary = { ...state.library };
      if (state.video.id) {
        const entry = ensureLibraryEntry(
          nextLibrary,
          state.video.id,
          state.video.title,
          snapped,
        );
        entry.lastSpeed = snapped;
        entry.updatedAt = Date.now();
        nextLibrary[state.video.id] = entry;
      }

      effects.push({ type: 'SET_SPEED', rate: snapped });
      return {
        state: {
          ...state,
          playback: {
            ...state.playback,
            speed: snapped,
          },
          library: nextLibrary,
        },
        effects,
      };
    }

    case 'SAVE_BOOKMARK': {
      const videoId = state.video.id;
      if (!videoId) {
        effects.push({ type: 'TOAST', message: 'Load a YouTube video before saving a riff.' });
        return { state, effects };
      }
      if (
        state.loop.state !== LOOP_STATES.LOOPING ||
        typeof state.loop.a !== 'number' ||
        typeof state.loop.b !== 'number'
      ) {
        effects.push({ type: 'TOAST', message: 'Set both Loop A and Loop B first to save a riff.' });
        return { state, effects };
      }

      const nextLibrary = { ...state.library };
      const entry = ensureLibraryEntry(
        nextLibrary,
        videoId,
        state.video.title,
        state.playback.speed,
      );
      const rawLabel = typeof payload.label === 'string' ? payload.label.trim() : '';
      const label = rawLabel || `Riff ${entry.bookmarks.length + 1}`;
      const bookmark = {
        id: payload.id || makeBookmarkId(),
        label,
        a: state.loop.a,
        b: state.loop.b,
        speed: state.playback.speed,
      };
      entry.bookmarks.push(bookmark);
      entry.updatedAt = Date.now();
      nextLibrary[videoId] = entry;

      effects.push({ type: 'TOAST', message: `Saved riff "${label}"` });
      return {
        state: {
          ...state,
          loop: {
            ...state.loop,
            activeBookmarkId: bookmark.id,
          },
          library: nextLibrary,
        },
        effects,
      };
    }

    case 'DELETE_BOOKMARK': {
      const videoId = payload.videoId || state.video.id;
      const bookmarkId = payload.bookmarkId;
      if (!videoId || !bookmarkId || !state.library[videoId]) {
        return { state, effects };
      }
      const existing = state.library[videoId];
      const nextBookmarks = (existing.bookmarks || []).filter((bm) => bm.id !== bookmarkId);
      const nextLibrary = {
        ...state.library,
        [videoId]: {
          ...existing,
          bookmarks: nextBookmarks,
          updatedAt: Date.now(),
        },
      };
      const activeCleared = state.loop.activeBookmarkId === bookmarkId;
      return {
        state: {
          ...state,
          loop: activeCleared ? { ...state.loop, activeBookmarkId: null } : state.loop,
          library: nextLibrary,
        },
        effects,
      };
    }

    case 'SELECT_BOOKMARK': {
      const videoId = state.video.id;
      const bookmarks = (videoId && state.library[videoId]?.bookmarks) || [];
      const bm = bookmarks.find((item) => item.id === payload.bookmarkId);
      if (!bm) {
        return { state, effects };
      }
      const nextEffects = [];
      const a = roundTime(clamp(bm.a, 0, maxTime));
      const b = roundTime(clamp(bm.b, a + MIN_LOOP_DURATION, maxTime));
      nextEffects.push({ type: 'SEEK', time: a, reason: 'bookmark' });
      let nextSpeed = state.playback.speed;
      if (typeof bm.speed === 'number' && bm.speed > 0 && payload.applySpeed !== false) {
        nextSpeed = snapSpeedToAvailable(bm.speed, state.playback.availableRates);
        nextEffects.push({ type: 'SET_SPEED', rate: nextSpeed });
      }
      nextEffects.push({ type: 'TOAST', message: `Riff: ${bm.label}` });

      return {
        state: {
          ...state,
          playback: {
            ...state.playback,
            currentTime: a,
            speed: nextSpeed,
          },
          loop: {
            state: LOOP_STATES.LOOPING,
            a,
            b,
            activeBookmarkId: bm.id,
          },
        },
        effects: nextEffects,
      };
    }

    case 'NEXT_BOOKMARK':
    case 'PREV_BOOKMARK': {
      const videoId = state.video.id;
      const bookmarks = (videoId && state.library[videoId]?.bookmarks) || [];
      if (bookmarks.length === 0) {
        effects.push({ type: 'TOAST', message: 'No saved riffs for this video yet.' });
        return { state, effects };
      }
      const currentIdx = bookmarks.findIndex((bm) => bm.id === state.loop.activeBookmarkId);
      let nextIdx;
      if (type === 'NEXT_BOOKMARK') {
        nextIdx = currentIdx === -1 ? 0 : (currentIdx + 1) % bookmarks.length;
      } else {
        nextIdx = currentIdx === -1
          ? bookmarks.length - 1
          : (currentIdx - 1 + bookmarks.length) % bookmarks.length;
      }
      return reduceState(state, {
        type: 'SELECT_BOOKMARK',
        payload: { bookmarkId: bookmarks[nextIdx].id },
      });
    }

    case 'LOAD_VIDEO': {
      const { videoId, startSeconds = 0, autoplay = false, title = '' } = payload;
      if (!videoId) return { state, effects };

      const existing = state.library[videoId];
      const restoredSpeed = existing?.lastSpeed ?? state.playback.speed ?? 1.0;
      const restoredBpm =
        typeof existing?.lastBpm === 'number' && Number.isFinite(existing.lastBpm)
          ? clampBpm(existing.lastBpm)
          : state.settings.countInBpm;

      const nextLibrary = { ...state.library };
      const entry = ensureLibraryEntry(
        nextLibrary,
        videoId,
        title || existing?.title || videoId,
        restoredSpeed,
      );
      if (title) entry.title = title;
      entry.updatedAt = Date.now();
      nextLibrary[videoId] = entry;

      effects.push({
        type: 'LOAD_VIDEO',
        videoId,
        startSeconds: startSeconds || 0,
        autoplay,
        speed: restoredSpeed,
      });

      return {
        state: {
          ...state,
          video: {
            id: videoId,
            title: entry.title,
            error: null,
          },
          playback: {
            ...state.playback,
            currentTime: startSeconds || 0,
            duration: 0,
            isPlaying: false,
            speed: restoredSpeed,
          },
          loop: {
            state: LOOP_STATES.IDLE,
            a: null,
            b: null,
            activeBookmarkId: null,
          },
          settings: {
            ...state.settings,
            countInBpm: restoredBpm,
          },
          library: nextLibrary,
        },
        effects,
      };
    }

    case 'UPDATE_VIDEO_META': {
      const videoId = payload.videoId || state.video.id;
      if (!videoId) return { state, effects };
      const existingEntry = state.library[videoId];
      const nextTitle = typeof payload.title === 'string' && payload.title.trim()
        ? payload.title.trim()
        : (existingEntry?.title || state.video.title);
      const nextLibrary = { ...state.library };
      const entry = ensureLibraryEntry(
        nextLibrary,
        videoId,
        nextTitle,
        existingEntry?.lastSpeed ?? state.playback.speed,
      );
      if (nextTitle) entry.title = nextTitle;
      if (!payload.preserveOrder || !existingEntry?.updatedAt) {
        entry.updatedAt = Date.now();
      }
      nextLibrary[videoId] = entry;

      return {
        state: {
          ...state,
          video: videoId === state.video.id
            ? { ...state.video, title: entry.title }
            : state.video,
          library: nextLibrary,
        },
        effects,
      };
    }

    case 'DELETE_VIDEO': {
      const videoId = payload.videoId;
      if (!videoId || !state.library[videoId]) return { state, effects };
      const nextLibrary = { ...state.library };
      delete nextLibrary[videoId];
      return {
        state: {
          ...state,
          library: nextLibrary,
        },
        effects,
      };
    }

    case 'SET_VIDEO_ERROR': {
      return {
        state: {
          ...state,
          video: {
            ...state.video,
            error: payload.message || null,
          },
        },
        effects,
      };
    }

    case 'UPDATE_PLAYBACK': {
      const nextPlayback = { ...state.playback };
      if (Number.isFinite(payload.currentTime) && payload.currentTime >= 0) {
        nextPlayback.currentTime = payload.currentTime;
      }
      if (Number.isFinite(payload.duration) && payload.duration > 0) {
        nextPlayback.duration = payload.duration;
      }
      if (typeof payload.isPlaying === 'boolean') {
        nextPlayback.isPlaying = payload.isPlaying;
      }
      if (Number.isFinite(payload.playerState)) {
        nextPlayback.playerState = payload.playerState;
        nextPlayback.isPlaying = payload.playerState === 1;
      }
      if (Array.isArray(payload.availableRates) && payload.availableRates.length > 0) {
        nextPlayback.availableRates = payload.availableRates;
      }
      if (Number.isFinite(payload.speed) && payload.speed > 0) {
        nextPlayback.speed = payload.speed;
      }
      return {
        state: {
          ...state,
          playback: nextPlayback,
        },
        effects,
      };
    }

    case 'UPDATE_SETTINGS': {
      const patch = { ...payload };
      if (patch.countInBpm !== undefined) {
        patch.countInBpm = clampBpm(patch.countInBpm, state.settings.countInBpm);
      }
      if (patch.countInBeats !== undefined) {
        patch.countInBeats = clampCountInBeats(patch.countInBeats, state.settings.countInBeats);
      }
      if (patch.countInVolume !== undefined) {
        patch.countInVolume = clampVolume(patch.countInVolume, state.settings.countInVolume);
      }

      let nextLibrary = state.library;
      if (patch.countInBpm !== undefined && state.video.id) {
        nextLibrary = { ...state.library };
        const entry = ensureLibraryEntry(
          nextLibrary,
          state.video.id,
          state.video.title,
          state.playback.speed,
        );
        entry.lastBpm = patch.countInBpm;
        entry.updatedAt = Date.now();
        nextLibrary[state.video.id] = entry;
      }

      return {
        state: {
          ...state,
          settings: {
            ...state.settings,
            ...patch,
          },
          library: nextLibrary,
        },
        effects,
      };
    }

    case 'SET_LAYOUT_PRESET': {
      const layoutId = payload.layoutId || 'transport';
      return {
        state: {
          ...state,
          settings: {
            ...state.settings,
            layoutPreset: layoutId,
          },
          switches: applyLayoutPreset(state.switches, layoutId),
        },
        effects,
      };
    }

    case 'APPLY_HARDWARE_PRESET': {
      const presetId = payload.presetId;
      return {
        state: {
          ...state,
          switches: applyHardwarePreset(state.switches, presetId),
        },
        effects: [{ type: 'TOAST', message: 'Hardware preset applied.' }],
      };
    }

    case 'SET_SWITCH_ACTION': {
      const { switchId, actionId } = payload;
      const switches = state.switches.map((sw) =>
        sw.id === switchId ? { ...sw, action: actionId } : sw,
      );
      return {
        state: {
          ...state,
          settings: {
            ...state.settings,
            layoutPreset: 'custom',
          },
          switches,
        },
        effects,
      };
    }

    case 'SET_SWITCH_MIDI': {
      const { switchId, binding } = payload;
      const switches = state.switches.map((sw) =>
        sw.id === switchId ? { ...sw, midi: binding ? { ...binding } : null } : sw,
      );
      return {
        state: { ...state, switches },
        effects,
      };
    }

    case 'SET_SWITCH_KEY': {
      const { switchId, binding } = payload;
      const switches = state.switches.map((sw) =>
        sw.id === switchId ? { ...sw, key: binding ? { ...binding } : null } : sw,
      );
      return {
        state: { ...state, switches },
        effects,
      };
    }

    case 'ADD_SWITCH': {
      const idx = state.switches.length;
      const letter = idx < 26 ? String.fromCharCode(65 + idx) : String(idx + 1);
      const nextSwitch = {
        id: `sw-${Date.now().toString(36)}`,
        label: letter,
        action: 'LOOP_STEP',
        midi: null,
        key: null,
      };
      return {
        state: {
          ...state,
          settings: { ...state.settings, layoutPreset: 'custom' },
          switches: [...state.switches, nextSwitch],
        },
        effects,
      };
    }

    case 'REMOVE_SWITCH': {
      if (state.switches.length <= 1) return { state, effects };
      return {
        state: {
          ...state,
          settings: { ...state.settings, layoutPreset: 'custom' },
          switches: state.switches.filter((sw) => sw.id !== payload.switchId),
        },
        effects,
      };
    }

    case 'HYDRATE': {
      const hydrated = createInitialState({
        settings: payload.settings,
        switches: payload.switches,
        library: payload.library,
        lastVideoId: payload.lastVideoId,
      });
      if (hydrated.video.id && hydrated.library[hydrated.video.id]) {
        const entry = hydrated.library[hydrated.video.id];
        hydrated.video.title = entry.title || '';
        hydrated.playback.speed = entry.lastSpeed ?? 1.0;
        if (typeof entry.lastBpm === 'number' && Number.isFinite(entry.lastBpm)) {
          hydrated.settings.countInBpm = clampBpm(entry.lastBpm);
        }
      }
      return { state: hydrated, effects };
    }

    default:
      return { state, effects };
  }
}


/**
 * Return recently played videos sorted most-recent-first.
 */
export function getRecentVideos(library, limit = 12) {
  if (!library || typeof library !== 'object') return [];
  const list = Object.values(library)
    .filter((v) => v && typeof v.id === 'string')
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  return Number.isFinite(limit) && limit > 0 ? list.slice(0, limit) : list;
}

export function createStore(initialState = createInitialState()) {
  let state = initialState;
  const listeners = new Set();

  return {
    getState() {
      return state;
    },
    dispatch(action) {
      const result = reduceState(state, action);
      const prevState = state;
      state = result.state;
      if (state !== prevState || result.effects.length > 0) {
        for (const listener of listeners) {
          listener(state, result.effects, action);
        }
      }
      return result;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
