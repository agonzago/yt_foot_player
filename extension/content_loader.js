/**
 * Thin MV3 content script loader that dynamically imports our ES module app
 * inside YouTube's isolated world without needing any bundler.
 */
(async () => {
  if (window.__ytFootPlayerExtLoaded) return;
  window.__ytFootPlayerExtLoaded = true;
  try {
    const appUrl = chrome.runtime.getURL('src/content_app.js');
    await import(appUrl);
  } catch (err) {
    console.error('[YT Foot Player] Failed to initialize extension:', err);
  }
})();
