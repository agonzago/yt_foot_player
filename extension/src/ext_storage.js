/**
 * Chrome Extension storage adapter backed by chrome.storage.local,
 * sharing the exact same validated schema as the web app's storage.js
 * so JSON backups are 100% interchangeable.
 */

import {
  STORAGE_KEY,
  SCHEMA_VERSION,
  createDefaultPersistedData,
  extractPersistedData,
  validateImportData,
  downloadJsonFile,
} from './storage.js';

const UI_PREFS_KEY = 'yt_foot_player_ext_ui_v1';

export { validateImportData, downloadJsonFile };

export async function loadExtStorage() {
  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    try {
      const result = await chrome.storage.local.get([STORAGE_KEY, UI_PREFS_KEY]);
      const raw = result[STORAGE_KEY];
      const uiPrefs = result[UI_PREFS_KEY] || { collapsed: false };
      if (!raw) {
        return { data: createDefaultPersistedData(), uiPrefs };
      }
      const validated = validateImportData(raw);
      return {
        data: validated.ok ? validated.data : createDefaultPersistedData(),
        uiPrefs,
      };
    } catch {
      return { data: createDefaultPersistedData(), uiPrefs: { collapsed: false } };
    }
  }
  return { data: createDefaultPersistedData(), uiPrefs: { collapsed: false } };
}

export async function saveExtStorage(stateOrData) {
  if (typeof chrome === 'undefined' || !chrome.storage?.local) return false;
  try {
    const payload =
      stateOrData.version === SCHEMA_VERSION
        ? stateOrData
        : extractPersistedData(stateOrData);
    await chrome.storage.local.set({ [STORAGE_KEY]: payload });
    return true;
  } catch {
    return false;
  }
}

export async function saveExtUiPrefs(uiPrefs) {
  if (typeof chrome === 'undefined' || !chrome.storage?.local) return false;
  try {
    await chrome.storage.local.set({ [UI_PREFS_KEY]: uiPrefs });
    return true;
  } catch {
    return false;
  }
}
