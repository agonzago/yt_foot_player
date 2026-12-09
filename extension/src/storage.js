/**
 * Versioned localStorage persistence and portable JSON export/import with schema validation.
 * Pure helpers work cleanly in Node without DOM/browser globals.
 */

import { createDefaultSettings } from './state.js';
import { createDefaultSwitches, ACTIONS } from './presets.js';
import { YOUTUBE_ID_RE } from './youtube.js';
import {
  clampBpm,
  clampCountInBeats,
  clampVolume,
} from './count_in.js';

export const STORAGE_KEY = 'yt_foot_player_v1';
export const SCHEMA_VERSION = 1;

export function createDefaultPersistedData() {
  return {
    version: SCHEMA_VERSION,
    lastVideoId: null,
    settings: createDefaultSettings(),
    switches: createDefaultSwitches('transport'),
    library: {},
  };
}

export function extractPersistedData(state) {
  return {
    version: SCHEMA_VERSION,
    lastVideoId: state?.video?.id || null,
    settings: { ...state.settings },
    switches: Array.isArray(state.switches)
      ? state.switches.map((sw) => ({
          id: sw.id,
          label: sw.label,
          action: sw.action,
          midi: sw.midi ? { ...sw.midi } : null,
          key: sw.key ? { ...sw.key } : null,
        }))
      : createDefaultSwitches(),
    library: state.library ? JSON.parse(JSON.stringify(state.library)) : {},
  };
}

function sanitizeMidiBinding(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const type = raw.type;
  if (type !== 'pc' && type !== 'cc' && type !== 'note') return null;
  const number = Number(raw.number);
  if (!Number.isInteger(number) || number < 0 || number > 127) return null;

  const channel = raw.channel === 'any'
    ? 'any'
    : Number.isInteger(Number(raw.channel)) && Number(raw.channel) >= 1 && Number(raw.channel) <= 16
      ? Number(raw.channel)
      : 1;

  const binding = { type, channel, number };
  if (type === 'cc') {
    const trig = raw.trigger;
    binding.trigger =
      trig === 'high-only' || trig === 'low-only' || trig === 'any-value'
        ? trig
        : 'any-value';
  }
  return binding;
}

function sanitizeKeyBinding(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const code = typeof raw.code === 'string' && raw.code.trim() ? raw.code.trim() : '';
  const key = typeof raw.key === 'string' && raw.key.length > 0 ? raw.key : '';
  if (!code && !key) return null;
  const label = typeof raw.label === 'string' && raw.label.trim()
    ? raw.label.trim()
    : key || code;
  return { code, key, label };
}

function sanitizeSwitches(rawSwitches) {
  if (!Array.isArray(rawSwitches) || rawSwitches.length === 0) {
    return createDefaultSwitches('transport');
  }
  const result = [];
  rawSwitches.forEach((sw, idx) => {
    if (!sw || typeof sw !== 'object') return;
    const id = typeof sw.id === 'string' && sw.id.trim() ? sw.id.trim() : `sw-${idx}`;
    const label = typeof sw.label === 'string' && sw.label.trim()
      ? sw.label.trim().slice(0, 6)
      : String.fromCharCode(65 + (idx % 26));
    const action = typeof sw.action === 'string' && ACTIONS[sw.action]
      ? sw.action
      : 'PLAY_PAUSE';
    result.push({
      id,
      label,
      action,
      midi: sanitizeMidiBinding(sw.midi),
      key: sanitizeKeyBinding(sw.key),
    });
  });
  return result.length > 0 ? result : createDefaultSwitches('transport');
}

function sanitizeSettings(rawSettings) {
  const defaults = createDefaultSettings();
  if (!rawSettings || typeof rawSettings !== 'object') {
    return defaults;
  }

  const next = { ...defaults };

  if (Number.isFinite(Number(rawSettings.stepSeconds)) && Number(rawSettings.stepSeconds) >= 1 && Number(rawSettings.stepSeconds) <= 60) {
    next.stepSeconds = Number(rawSettings.stepSeconds);
  }
  if (typeof rawSettings.restartToLoopA === 'boolean') {
    next.restartToLoopA = rawSettings.restartToLoopA;
  }
  if (typeof rawSettings.preRollEnabled === 'boolean') {
    next.preRollEnabled = rawSettings.preRollEnabled;
  }
  if (Number.isFinite(Number(rawSettings.preRollSeconds)) && Number(rawSettings.preRollSeconds) >= 0 && Number(rawSettings.preRollSeconds) <= 10) {
    next.preRollSeconds = Number(rawSettings.preRollSeconds);
  }
  if (typeof rawSettings.countInEnabled === 'boolean') {
    next.countInEnabled = rawSettings.countInEnabled;
  }
  if (rawSettings.countInBeats !== undefined) {
    next.countInBeats = clampCountInBeats(rawSettings.countInBeats, defaults.countInBeats);
  }
  if (rawSettings.countInBpm !== undefined) {
    next.countInBpm = clampBpm(rawSettings.countInBpm, defaults.countInBpm);
  }
  if (typeof rawSettings.countInScaleSpeed === 'boolean') {
    next.countInScaleSpeed = rawSettings.countInScaleSpeed;
  }
  if (typeof rawSettings.countInOnLoop === 'boolean') {
    next.countInOnLoop = rawSettings.countInOnLoop;
  }
  if (rawSettings.countInVolume !== undefined) {
    next.countInVolume = clampVolume(rawSettings.countInVolume, defaults.countInVolume);
  }
  if (Array.isArray(rawSettings.speedCycle)) {
    const cleaned = rawSettings.speedCycle
      .map(Number)
      .filter((n) => Number.isFinite(n) && n >= 0.25 && n <= 2.0);
    if (cleaned.length > 0) {
      next.speedCycle = cleaned;
    }
  }
  if (['transport', 'looper', 'custom'].includes(rawSettings.layoutPreset)) {
    next.layoutPreset = rawSettings.layoutPreset;
  }
  if (['both', 'midi', 'keyboard'].includes(rawSettings.inputMode)) {
    next.inputMode = rawSettings.inputMode;
  }
  if (typeof rawSettings.midiDeviceId === 'string' && rawSettings.midiDeviceId.trim()) {
    next.midiDeviceId = rawSettings.midiDeviceId;
  }
  if (Number.isFinite(Number(rawSettings.midiDebounceMs)) && Number(rawSettings.midiDebounceMs) >= 0 && Number(rawSettings.midiDebounceMs) <= 2000) {
    next.midiDebounceMs = Math.round(Number(rawSettings.midiDebounceMs));
  }
  if (rawSettings.midiDefaultCcTrigger === 'any-value' || rawSettings.midiDefaultCcTrigger === 'high-only') {
    next.midiDefaultCcTrigger = rawSettings.midiDefaultCcTrigger;
  }
  if (typeof rawSettings.focusLock === 'boolean') {
    next.focusLock = rawSettings.focusLock;
  }

  return next;
}

function sanitizeLibrary(rawLibrary) {
  if (!rawLibrary || typeof rawLibrary !== 'object' || Array.isArray(rawLibrary)) {
    return {};
  }
  const clean = {};
  for (const [videoId, entry] of Object.entries(rawLibrary)) {
    if (!YOUTUBE_ID_RE.test(videoId) || !entry || typeof entry !== 'object') {
      continue;
    }
    const bookmarks = Array.isArray(entry.bookmarks)
      ? entry.bookmarks
          .filter(
            (bm) =>
              bm &&
              typeof bm === 'object' &&
              Number.isFinite(Number(bm.a)) &&
              Number.isFinite(Number(bm.b)) &&
              Number(bm.a) >= 0 &&
              Number(bm.b) > Number(bm.a),
          )
          .map((bm, idx) => ({
            id: typeof bm.id === 'string' && bm.id.trim() ? bm.id : `bm-${videoId}-${idx}`,
            label: typeof bm.label === 'string' && bm.label.trim() ? bm.label.trim().slice(0, 80) : `Riff ${idx + 1}`,
            a: Number(bm.a),
            b: Number(bm.b),
            speed: Number.isFinite(Number(bm.speed)) && Number(bm.speed) > 0 ? Number(bm.speed) : 1.0,
          }))
      : [];

    const sanitizedEntry = {
      id: videoId,
      title: typeof entry.title === 'string' && entry.title.trim() ? entry.title.trim().slice(0, 140) : videoId,
      lastSpeed: Number.isFinite(Number(entry.lastSpeed)) && Number(entry.lastSpeed) >= 0.25 && Number(entry.lastSpeed) <= 2.0
        ? Number(entry.lastSpeed)
        : 1.0,
      updatedAt: Number.isFinite(Number(entry.updatedAt)) ? Number(entry.updatedAt) : Date.now(),
      bookmarks,
    };

    if (entry.lastBpm !== undefined && Number.isFinite(Number(entry.lastBpm))) {
      sanitizedEntry.lastBpm = clampBpm(entry.lastBpm);
    }

    clean[videoId] = sanitizedEntry;
  }
  return clean;
}

/**
 * Validate and sanitize imported JSON (string or parsed object).
 * Returns { ok: true, data } or { ok: false, error }.
 */
export function validateImportData(raw) {
  let parsed = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      return { ok: false, error: `Invalid JSON: ${err.message}` };
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Backup file must contain a JSON object.' };
  }

  if (parsed.version !== undefined && parsed.version !== SCHEMA_VERSION) {
    if (!Number.isInteger(parsed.version) || parsed.version < 1 || parsed.version > SCHEMA_VERSION) {
      return {
        ok: false,
        error: `Unsupported backup schema version (${parsed.version}). Expected version ${SCHEMA_VERSION}.`,
      };
    }
  }

  const hasKnownSection =
    parsed.settings !== undefined ||
    parsed.switches !== undefined ||
    parsed.library !== undefined ||
    parsed.lastVideoId !== undefined;

  if (!hasKnownSection) {
    return {
      ok: false,
      error: 'Backup JSON does not look like a YT Foot Player export.',
    };
  }

  const lastVideoId =
    typeof parsed.lastVideoId === 'string' && YOUTUBE_ID_RE.test(parsed.lastVideoId)
      ? parsed.lastVideoId
      : null;

  return {
    ok: true,
    data: {
      version: SCHEMA_VERSION,
      lastVideoId,
      settings: sanitizeSettings(parsed.settings),
      switches: sanitizeSwitches(parsed.switches),
      library: sanitizeLibrary(parsed.library),
    },
  };
}

export function loadFromStorage(storageImpl = globalThis.localStorage) {
  if (!storageImpl) {
    return createDefaultPersistedData();
  }
  try {
    const raw = storageImpl.getItem(STORAGE_KEY);
    if (!raw) return createDefaultPersistedData();
    const validated = validateImportData(raw);
    return validated.ok ? validated.data : createDefaultPersistedData();
  } catch {
    return createDefaultPersistedData();
  }
}

export function saveToStorage(stateOrData, storageImpl = globalThis.localStorage) {
  if (!storageImpl) return false;
  try {
    const payload = stateOrData.version === SCHEMA_VERSION
      ? stateOrData
      : extractPersistedData(stateOrData);
    storageImpl.setItem(STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function exportDataToJson(stateOrData) {
  const payload = stateOrData.version === SCHEMA_VERSION
    ? stateOrData
    : extractPersistedData(stateOrData);
  return JSON.stringify(payload, null, 2);
}

export function downloadJsonFile(stateOrData, filename = 'yt-foot-player-backup.json') {
  if (typeof document === 'undefined' || typeof Blob === 'undefined') return false;
  const json = exportDataToJson(stateOrData);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}
