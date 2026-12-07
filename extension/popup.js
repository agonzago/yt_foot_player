(async () => {
  const dot = document.getElementById('status-dot');
  const text = document.getElementById('status-text');
  const detail = document.getElementById('status-detail');
  const btnToggle = document.getElementById('btn-toggle-bar');
  const btnPedal = document.getElementById('btn-open-pedal');
  const btnYT = document.getElementById('btn-open-youtube');

  if (typeof chrome === 'undefined' || !chrome.tabs) {
    dot.className = 'dot warn';
    text.textContent = 'Extension context required';
    detail.textContent = 'Install YT Foot Player in Chrome, Edge, or Brave and click its toolbar icon on youtube.com.';
    return;
  }

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const isYouTube = Boolean(tab?.url && /^https:\/\/(www|m)\.youtube\.com\//.test(tab.url));

  if (!isYouTube) {
    dot.className = 'dot warn';
    text.textContent = 'Not on a YouTube tab';
    detail.textContent = 'Open any video on youtube.com to use your foot pedal directly on YouTube (no embed restrictions).';
    btnYT.hidden = false;
    btnYT.addEventListener('click', () => {
      chrome.tabs.create({ url: 'https://www.youtube.com/' });
      window.close();
    });
    return;
  }

  try {
    const info = await chrome.tabs.sendMessage(tab.id, { type: 'YTFP_GET_STATUS' });
    dot.className = 'dot ok';
    text.textContent = info?.midiLabel || 'Active on YouTube';
    detail.textContent = info?.videoId
      ? `Video loaded · Panel ${info.collapsed ? 'minimized' : 'expanded'}`
      : 'Open any YouTube video to show the practice bar.';

    btnToggle.hidden = false;
    btnToggle.textContent = info?.collapsed ? 'Expand Practice Bar' : 'Minimize Practice Bar';
    btnPedal.hidden = false;

    btnToggle.addEventListener('click', async () => {
      await chrome.tabs.sendMessage(tab.id, { type: 'YTFP_TOGGLE_COLLAPSE' });
      window.close();
    });
    btnPedal.addEventListener('click', async () => {
      await chrome.tabs.sendMessage(tab.id, { type: 'YTFP_OPEN_PEDAL_SETUP' });
      window.close();
    });
  } catch {
    dot.className = 'dot warn';
    text.textContent = 'Reload YouTube tab';
    detail.textContent = 'Refresh this YouTube tab once after installing the extension so YT Foot Player can attach.';
    btnToggle.hidden = false;
    btnToggle.textContent = 'Reload Tab Now';
    btnToggle.addEventListener('click', () => {
      chrome.tabs.reload(tab.id);
      window.close();
    });
  }
})();
