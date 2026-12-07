/**
 * YouTube URL/ID parser, IFrame Player API wrapper, and loop poller.
 * Pure helpers (parseYouTubeId, parseYouTubeInput, parseTimestamp,
 * snapSpeedToAvailable, describeYouTubeError) have no DOM dependencies.
 */

export const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;

const VALID_YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
  'youtu.be',
  'www.youtu.be',
]);

export const PLAYER_STATES = Object.freeze({
  UNSTARTED: -1,
  ENDED: 0,
  PLAYING: 1,
  PAUSED: 2,
  BUFFERING: 3,
  CUED: 5,
});

/**
 * Parse a YouTube timestamp query parameter like "90", "90s", "1m30s", "1h2m3s".
 * Returns non-negative integer seconds or null if invalid.
 */
export function parseTimestamp(raw) {
  if (raw === null || raw === undefined) return null;
  const str = String(raw).trim().toLowerCase();
  if (!str) return null;

  if (/^\d+$/.test(str)) {
    return Number.parseInt(str, 10);
  }

  const match = str.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
  if (!match || (!match[1] && !match[2] && !match[3])) {
    return null;
  }

  const hours = match[1] ? Number.parseInt(match[1], 10) : 0;
  const minutes = match[2] ? Number.parseInt(match[2], 10) : 0;
  const seconds = match[3] ? Number.parseInt(match[3], 10) : 0;
  return hours * 3600 + minutes * 60 + seconds;
}

/**
 * Parse a YouTube URL or bare 11-character video ID.
 * Returns { videoId: string, startSeconds: number | null } or null if invalid.
 */
export function parseYouTubeInput(input) {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Bare 11-char video ID (no slashes, spaces, dots, or query delimiters)
  if (YOUTUBE_ID_RE.test(trimmed)) {
    return { videoId: trimmed, startSeconds: null };
  }

  // Normalize scheme-less YouTube URLs such as "youtu.be/..." or "youtube.com/watch?v=..."
  let candidate = trimmed;
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(candidate)) {
    if (/^(?:www\.|m\.|music\.)?(?:youtube\.com|youtube-nocookie\.com|youtu\.be)\//i.test(candidate)) {
      candidate = `https://${candidate}`;
    } else {
      return null;
    }
  }

  let url;
  try {
    url = new URL(candidate);
  } catch {
    return null;
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return null;
  }

  const host = url.hostname.toLowerCase();
  if (!VALID_YOUTUBE_HOSTS.has(host)) {
    return null;
  }

  let videoId = null;
  const segments = url.pathname.split('/').filter(Boolean);

  if (host === 'youtu.be' || host === 'www.youtu.be') {
    videoId = segments[0] || null;
  } else {
    const first = segments[0] || '';
    if (first === 'watch') {
      videoId = url.searchParams.get('v');
    } else if (
      first === 'embed' ||
      first === 'shorts' ||
      first === 'live' ||
      first === 'v'
    ) {
      videoId = segments[1] || null;
    } else if (url.searchParams.has('v')) {
      videoId = url.searchParams.get('v');
    }
  }

  if (!videoId || !YOUTUBE_ID_RE.test(videoId)) {
    return null;
  }

  const rawTime = url.searchParams.get('t') ?? url.searchParams.get('start');
  const startSeconds = parseTimestamp(rawTime);

  return { videoId, startSeconds };
}

/**
 * Pure helper returning only the 11-character YouTube video ID, or null if invalid.
 */
export function parseYouTubeId(input) {
  const parsed = parseYouTubeInput(input);
  return parsed ? parsed.videoId : null;
}

/**
 * Return the standard medium-quality YouTube thumbnail URL for a valid video ID.
 */
export function getYouTubeThumbnailUrl(videoId) {
  if (!videoId || !YOUTUBE_ID_RE.test(videoId)) return '';
  return `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`;
}

/**
 * Best-effort title lookup via YouTube's public oEmbed endpoint (no API key required).
 * Returns trimmed title string or null on failure/offline.
 */
export async function fetchYouTubeTitle(videoId, fetchImpl = globalThis.fetch) {
  if (!videoId || !YOUTUBE_ID_RE.test(videoId) || typeof fetchImpl !== 'function') {
    return null;
  }
  try {
    const url = `https://www.youtube.com/oembed?url=${encodeURIComponent(
      `https://www.youtube.com/watch?v=${videoId}`,
    )}&format=json`;
    const resp = await fetchImpl(url);
    if (!resp || !resp.ok) return null;
    const data = await resp.json();
    return typeof data?.title === 'string' && data.title.trim() ? data.title.trim() : null;
  } catch {
    return null;
  }
}

/**
 * Clamp/snap a desired playback rate to the nearest available rate reported by YouTube.
 */
export function snapSpeedToAvailable(desired, availableRates) {
  const numeric = Number(desired);
  if (!Number.isFinite(numeric)) return 1;

  const rates = Array.isArray(availableRates) && availableRates.length > 0
    ? availableRates.filter((r) => typeof r === 'number' && Number.isFinite(r) && r > 0)
    : [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

  if (rates.length === 0) {
    return Math.min(2, Math.max(0.25, numeric));
  }

  let best = rates[0];
  let bestDiff = Math.abs(rates[0] - numeric);
  for (let i = 1; i < rates.length; i += 1) {
    const diff = Math.abs(rates[i] - numeric);
    if (diff < bestDiff) {
      best = rates[i];
      bestDiff = diff;
    }
  }
  return best;
}

/**
 * Return a clear user-facing error message for YouTube IFrame API error codes.
 */
export function describeYouTubeError(code) {
  switch (Number(code)) {
    case 2:
      return 'Invalid YouTube video ID. Check the URL and try again.';
    case 5:
      return 'HTML5 player error while playing this video. Try reloading or another browser.';
    case 100:
      return 'Video not found, removed, or marked private on YouTube.';
    case 101:
    case 150:
      return 'Embedding is disabled by the video owner (YouTube Error ' + code + '). Try another upload of this song or video.';
    case 153:
      return 'YouTube blocked playback due to origin/referrer restriction (Error 153). Make sure you launched the app via http://127.0.0.1:8765 (never file://).';
    default:
      return `YouTube playback error (code ${code}).`;
  }
}

let iframeApiPromise = null;

/**
 * Lazily load the YouTube IFrame Player API script once.
 */
export function loadYouTubeIframeAPI() {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('YouTube IFrame API requires a browser environment.'));
  }

  if (window.YT && typeof window.YT.Player === 'function') {
    return Promise.resolve(window.YT);
  }

  if (iframeApiPromise) {
    return iframeApiPromise;
  }

  iframeApiPromise = new Promise((resolve, reject) => {
    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof prevReady === 'function') {
        try {
          prevReady();
        } catch {
          // Ignore errors from any prior listener
        }
      }
      resolve(window.YT);
    };

    const existing = document.querySelector('script[src*="youtube.com/iframe_api"]');
    if (!existing) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        iframeApiPromise = null;
        reject(new Error('Failed to load YouTube IFrame API. Check your internet connection.'));
      };
      document.head.appendChild(script);
    }
  });

  return iframeApiPromise;
}

/**
 * Wrapper around YT.Player with A–B loop poller (~60ms) and seek cooldown (~300ms).
 */
export class YouTubeController {
  constructor(options = {}) {
    this.containerId = options.containerId || 'yt-player';
    this.onReady = options.onReady || (() => {});
    this.onStateChange = options.onStateChange || (() => {});
    this.onTimeUpdate = options.onTimeUpdate || (() => {});
    this.onError = options.onError || (() => {});
    this.onRatesChange = options.onRatesChange || (() => {});
    this.getLoopBounds = options.getLoopBounds || (() => ({ active: false, a: null, b: null }));

    this.pollIntervalMs = options.pollIntervalMs ?? 60;
    this.seekCooldownMs = options.seekCooldownMs ?? 300;

    this.player = null;
    this.ready = false;
    this.currentVideoId = null;
    this.pendingLoad = null;
    this.pollTimer = null;
    this.lastLoopSeekAt = 0;
    this.lastKnownTime = 0;
    this.lastKnownDuration = 0;
    this.lastKnownState = PLAYER_STATES.UNSTARTED;
  }

  async init(initialVideoId = null) {
    const YT = await loadYouTubeIframeAPI();
    return new Promise((resolve) => {
      const playerVars = {
        rel: 0,
        modestbranding: 1,
        enablejsapi: 1,
        playsinline: 1,
        fs: 1,
      };
      if (typeof window !== 'undefined' && window.location?.origin?.startsWith('http')) {
        playerVars.origin = window.location.origin;
      }

      const config = {
        width: '100%',
        height: '100%',
        playerVars,
        events: {
          onReady: () => {
            this.ready = true;
            this._startPoller();
            this.onRatesChange(this.getAvailableRates());
            this.onReady();
            if (this.pendingLoad) {
              const { videoId, autoplay, startSeconds } = this.pendingLoad;
              this.pendingLoad = null;
              this.loadVideo(videoId, { autoplay, startSeconds });
            }
            resolve(this);
          },
          onStateChange: (event) => {
            this.lastKnownState = event.data;
            const rates = this.getAvailableRates();
            if (rates.length > 0) {
              this.onRatesChange(rates);
            }
            this.onStateChange({
              state: event.data,
              title: this.getVideoTitle(),
              duration: this.getDuration(),
              currentTime: this.getCurrentTime(),
            });
          },
          onError: (event) => {
            const code = event?.data;
            this.onError({
              code,
              message: describeYouTubeError(code),
            });
          },
          onPlaybackRateChange: (event) => {
            this.onTimeUpdate({
              currentTime: this.getCurrentTime(),
              duration: this.getDuration(),
              state: this.getState(),
              playbackRate: event?.data ?? this.getPlaybackRate(),
            });
          },
        },
      };

      if (initialVideoId) {
        config.videoId = initialVideoId;
        this.currentVideoId = initialVideoId;
      }

      this.player = new YT.Player(this.containerId, config);
    });
  }

  loadVideo(videoId, { autoplay = false, startSeconds = 0 } = {}) {
    if (!videoId || !YOUTUBE_ID_RE.test(videoId)) return false;
    this.currentVideoId = videoId;
    this.lastLoopSeekAt = 0;

    if (!this.ready || !this.player) {
      this.pendingLoad = { videoId, autoplay, startSeconds };
      return true;
    }

    const opts = { videoId };
    if (typeof startSeconds === 'number' && startSeconds > 0) {
      opts.startSeconds = startSeconds;
    }

    if (autoplay) {
      this.player.loadVideoById(opts);
    } else {
      this.player.cueVideoById(opts);
    }
    return true;
  }

  play() {
    if (!this.ready || !this.player) return;
    this.player.playVideo();
  }

  pause() {
    if (!this.ready || !this.player) return;
    this.player.pauseVideo();
  }

  togglePlay() {
    if (!this.ready || !this.player) return;
    const state = this.getState();
    if (state === PLAYER_STATES.PLAYING || state === PLAYER_STATES.BUFFERING) {
      this.pause();
    } else {
      this.play();
    }
  }

  seekTo(seconds, allowSeekAhead = true) {
    if (!this.ready || !this.player) return;
    const duration = this.getDuration();
    const clamped = duration > 0
      ? Math.max(0, Math.min(seconds, duration))
      : Math.max(0, seconds);
    this.player.seekTo(clamped, allowSeekAhead);
    this.lastKnownTime = clamped;
    this.onTimeUpdate({
      currentTime: clamped,
      duration,
      state: this.getState(),
    });
  }

  seekBy(deltaSeconds) {
    const current = this.getCurrentTime();
    this.seekTo(current + deltaSeconds, true);
  }

  setSpeed(rate) {
    if (!this.ready || !this.player) return snapSpeedToAvailable(rate, null);
    const snapped = snapSpeedToAvailable(rate, this.getAvailableRates());
    this.player.setPlaybackRate(snapped);
    return snapped;
  }

  getPlaybackRate() {
    if (!this.ready || !this.player || typeof this.player.getPlaybackRate !== 'function') {
      return 1;
    }
    const r = this.player.getPlaybackRate();
    return Number.isFinite(r) && r > 0 ? r : 1;
  }

  getAvailableRates() {
    if (!this.ready || !this.player || typeof this.player.getAvailablePlaybackRates !== 'function') {
      return [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
    }
    const rates = this.player.getAvailablePlaybackRates();
    return Array.isArray(rates) && rates.length > 0
      ? rates
      : [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
  }

  getCurrentTime() {
    if (!this.ready || !this.player || typeof this.player.getCurrentTime !== 'function') {
      return this.lastKnownTime;
    }
    const t = this.player.getCurrentTime();
    if (Number.isFinite(t) && t >= 0) {
      this.lastKnownTime = t;
      return t;
    }
    return this.lastKnownTime;
  }

  getDuration() {
    if (!this.ready || !this.player || typeof this.player.getDuration !== 'function') {
      return this.lastKnownDuration;
    }
    const d = this.player.getDuration();
    if (Number.isFinite(d) && d > 0) {
      this.lastKnownDuration = d;
      return d;
    }
    return this.lastKnownDuration;
  }

  getState() {
    if (!this.ready || !this.player || typeof this.player.getPlayerState !== 'function') {
      return this.lastKnownState;
    }
    const s = this.player.getPlayerState();
    if (Number.isFinite(s)) {
      this.lastKnownState = s;
      return s;
    }
    return this.lastKnownState;
  }

  getVideoTitle() {
    if (!this.ready || !this.player || typeof this.player.getVideoData !== 'function') {
      return '';
    }
    const data = this.player.getVideoData();
    return data && typeof data.title === 'string' ? data.title : '';
  }

  getIframe() {
    if (!this.ready || !this.player || typeof this.player.getIframe !== 'function') {
      return null;
    }
    return this.player.getIframe();
  }

  _startPoller() {
    this._stopPoller();
    this.pollTimer = setInterval(() => {
      this._tick();
    }, this.pollIntervalMs);
  }

  _stopPoller() {
    if (this.pollTimer !== null) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  _tick() {
    if (!this.ready || !this.player) return;
    const state = this.getState();
    const currentTime = this.getCurrentTime();
    const duration = this.getDuration();

    if (state === PLAYER_STATES.PLAYING) {
      const loop = this.getLoopBounds();
      if (
        loop &&
        loop.active &&
        typeof loop.a === 'number' &&
        typeof loop.b === 'number' &&
        loop.b > loop.a
      ) {
        const now = Date.now();
        if (currentTime >= loop.b - 0.04 && now - this.lastLoopSeekAt >= this.seekCooldownMs) {
          this.lastLoopSeekAt = now;
          this.player.seekTo(loop.a, true);
          this.lastKnownTime = loop.a;
        }
      }
    }

    this.onTimeUpdate({
      currentTime: this.lastKnownTime,
      duration,
      state,
    });
  }

  destroy() {
    this._stopPoller();
    if (this.player && typeof this.player.destroy === 'function') {
      try {
        this.player.destroy();
      } catch {
        // Ignore teardown errors
      }
    }
    this.player = null;
    this.ready = false;
  }
}
