/**
 * MV3 background service worker for YT Foot Player extension.
 * Keeps extension lightweight; relays quick state queries if needed.
 */

chrome.runtime.onInstalled.addListener(() => {
  // Nothing required on install; storage initializes lazily on first YouTube visit.
});
