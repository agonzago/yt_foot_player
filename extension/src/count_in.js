/**
 * Count-in click synthesizer (Web Audio API) + pure tempo/beat helpers.
 * Pure functions work in Node without browser globals for unit testing.
 */

export const DEFAULT_COUNT_IN_BPM = 100;
export const MIN_COUNT_IN_BPM = 30;
export const MAX_COUNT_IN_BPM = 260;
export const COUNT_IN_BEATS_OPTIONS = Object.freeze([2, 3, 4, 6, 8]);
export const DEFAULT_COUNT_IN_BEATS = 4;
export const DEFAULT_COUNT_IN_VOLUME = 0.75;

export function clampBpm(bpm, fallback = DEFAULT_COUNT_IN_BPM) {
  const n = Number(bpm);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.max(MIN_COUNT_IN_BPM, Math.min(MAX_COUNT_IN_BPM, n)));
}

export function clampCountInBeats(beats, fallback = DEFAULT_COUNT_IN_BEATS) {
  const n = Math.round(Number(beats));
  if (COUNT_IN_BEATS_OPTIONS.includes(n)) return n;
  return fallback;
}

export function clampVolume(vol, fallback = DEFAULT_COUNT_IN_VOLUME) {
  const n = Number(vol);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.max(0, Math.min(1, n)) * 100) / 100;
}

/**
 * Compute the effective count-in BPM taking playback speed into account when enabled.
 */
export function computeEffectiveBpm(bpm, playbackSpeed = 1.0, scaleWithSpeed = true) {
  const base = clampBpm(bpm);
  const speed = Number.isFinite(Number(playbackSpeed)) && Number(playbackSpeed) > 0
    ? Number(playbackSpeed)
    : 1.0;
  const raw = scaleWithSpeed ? base * speed : base;
  return Math.max(20, Math.min(320, Math.round(raw * 10) / 10));
}

export function computeBeatIntervalMs(bpm, playbackSpeed = 1.0, scaleWithSpeed = true) {
  const eff = computeEffectiveBpm(bpm, playbackSpeed, scaleWithSpeed);
  return 60000 / eff;
}

/**
 * Convert a tempo tapped along with the currently playing video back to base (100% speed) BPM
 * when scaleWithSpeed is enabled, so the effective count-in matches what the user tapped
 * AND scales accurately if they later change playback speed.
 */
export function tappedToBaseBpm(tappedBpm, playbackSpeed = 1.0, scaleWithSpeed = true) {
  const tapped = Number(tappedBpm);
  if (!Number.isFinite(tapped) || tapped <= 0) return DEFAULT_COUNT_IN_BPM;
  const speed = Number.isFinite(Number(playbackSpeed)) && Number(playbackSpeed) > 0
    ? Number(playbackSpeed)
    : 1.0;
  const base = scaleWithSpeed ? tapped / speed : tapped;
  return clampBpm(base);
}

/**
 * Determine beat accent and musical bar numbering for a 0-based beat index.
 * Supports 1-bar (2, 3, 4) and 2-bar (6 = 2x3, 8 = 2x4) count-ins.
 */
export function getBeatInfo(beatIndex, totalBeats) {
  const total = clampCountInBeats(totalBeats);
  const idx = Math.max(0, Math.min(total - 1, Math.floor(beatIndex)));

  let beatsPerBar = total;
  let totalBars = 1;
  if (total === 8) {
    beatsPerBar = 4;
    totalBars = 2;
  } else if (total === 6) {
    beatsPerBar = 3;
    totalBars = 2;
  }

  const bar = Math.floor(idx / beatsPerBar) + 1;
  const beatInBar = (idx % beatsPerBar) + 1;
  const accented = beatInBar === 1;

  return {
    index: idx,
    beatNumber: idx + 1,
    totalBeats: total,
    bar,
    totalBars,
    beatInBar,
    beatsPerBar,
    accented,
  };
}

/**
 * Tap-tempo rolling average calculator.
 * Resets automatically when the gap between taps exceeds resetAfterMs.
 */
export function createTapTempoCalculator({ maxTaps = 6, resetAfterMs = 2200 } = {}) {
  let taps = [];
  let lastBpm = null;

  return {
    tap(nowMs = Date.now()) {
      if (!Number.isFinite(nowMs)) return null;
      if (taps.length > 0 && nowMs - taps[taps.length - 1] > resetAfterMs) {
        taps = [];
      }
      if (taps.length > 0 && nowMs <= taps[taps.length - 1]) {
        return lastBpm;
      }
      taps.push(nowMs);
      if (taps.length > maxTaps) {
        taps = taps.slice(taps.length - maxTaps);
      }
      if (taps.length < 2) {
        return null;
      }

      let sum = 0;
      for (let i = 1; i < taps.length; i += 1) {
        sum += taps[i] - taps[i - 1];
      }
      const avgMs = sum / (taps.length - 1);
      if (avgMs <= 0) return null;
      lastBpm = clampBpm(60000 / avgMs);
      return lastBpm;
    },
    reset() {
      taps = [];
      lastBpm = null;
    },
    getTapCount() {
      return taps.length;
    },
    getBpm() {
      return lastBpm;
    },
  };
}

/**
 * Web Audio API click synthesizer and sample-accurate count-in scheduler.
 */
export class CountInEngine {
  constructor() {
    this.ctx = null;
    this._active = null;
  }

  _ensureContext() {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx || this.ctx.state === 'closed') {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  unlock() {
    this._ensureContext();
  }

  isActive() {
    return this._active !== null;
  }

  /**
   * Schedule a single percussive woodblock/metronome click on the given destination node.
   */
  _scheduleClick(ctx, dest, when, accented, volume) {
    const vol = clampVolume(volume);
    if (vol <= 0) return;

    const peakGain = accented ? vol * 0.9 : vol * 0.62;
    const startFreq = accented ? 1560 : 1040;
    const endFreq = accented ? 1140 : 760;

    // Main tonal click body (crisp pitch-swept triangle transient)
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(startFreq, when);
    osc.frequency.exponentialRampToValueAtTime(endFreq, when + 0.028);

    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.linearRampToValueAtTime(peakGain, when + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.042);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(when);
    osc.stop(when + 0.05);

    // Subtle high harmonic attack transient so click cuts clearly through instruments
    const tickOsc = ctx.createOscillator();
    const tickGain = ctx.createGain();
    tickOsc.type = 'sine';
    tickOsc.frequency.setValueAtTime(accented ? 3120 : 2100, when);

    tickGain.gain.setValueAtTime(0.0001, when);
    tickGain.gain.linearRampToValueAtTime(peakGain * 0.35, when + 0.0015);
    tickGain.gain.exponentialRampToValueAtTime(0.0001, when + 0.015);

    tickOsc.connect(tickGain);
    tickGain.connect(dest);
    tickOsc.start(when);
    tickOsc.stop(when + 0.02);
  }

  playClick(accented = true, volume = DEFAULT_COUNT_IN_VOLUME) {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + 0.01;
    this._scheduleClick(ctx, ctx.destination, now, accented, volume);
  }

  cancel() {
    const cur = this._active;
    if (!cur) return false;
    this._active = null;

    for (const id of cur.timers) {
      clearTimeout(id);
    }
    if (cur.masterGain && this.ctx) {
      try {
        cur.masterGain.gain.cancelScheduledValues(this.ctx.currentTime);
        cur.masterGain.gain.setValueAtTime(0, this.ctx.currentTime);
        cur.masterGain.disconnect();
      } catch {
        // Ignore disconnect errors if already torn down
      }
    }
    cur.onCancel?.();
    return true;
  }

  start({
    beats = DEFAULT_COUNT_IN_BEATS,
    bpm = DEFAULT_COUNT_IN_BPM,
    playbackSpeed = 1.0,
    scaleWithSpeed = true,
    volume = DEFAULT_COUNT_IN_VOLUME,
    onBeat,
    onComplete,
    onCancel,
  } = {}) {
    this.cancel();

    const totalBeats = clampCountInBeats(beats);
    const effectiveBpm = computeEffectiveBpm(bpm, playbackSpeed, scaleWithSpeed);
    const beatMs = 60000 / effectiveBpm;
    const beatSec = beatMs / 1000;
    const leadSec = 0.03;

    const ctx = this._ensureContext();
    let masterGain = null;

    if (ctx) {
      masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(1, ctx.currentTime);
      masterGain.connect(ctx.destination);

      const startAudioTime = ctx.currentTime + leadSec;
      for (let i = 0; i < totalBeats; i += 1) {
        const info = getBeatInfo(i, totalBeats);
        this._scheduleClick(ctx, masterGain, startAudioTime + i * beatSec, info.accented, volume);
      }
    }

    const session = {
      timers: [],
      masterGain,
      onCancel,
      effectiveBpm,
      totalBeats,
    };
    this._active = session;

    const leadMs = Math.round(leadSec * 1000);

    for (let i = 0; i < totalBeats; i += 1) {
      const info = getBeatInfo(i, totalBeats);
      const delayMs = Math.max(0, Math.round(leadMs + i * beatMs));
      const tid = setTimeout(() => {
        if (this._active !== session) return;
        onBeat?.({ ...info, effectiveBpm });
      }, delayMs);
      session.timers.push(tid);
    }

    // Fire onComplete right on the downbeat after the final count-in beat
    const totalMs = Math.max(0, Math.round(leadMs + totalBeats * beatMs));
    const completeTid = setTimeout(() => {
      if (this._active !== session) return;
      this._active = null;
      if (session.masterGain) {
        try {
          session.masterGain.disconnect();
        } catch {
          // Ignore
        }
      }
      onComplete?.();
    }, totalMs);
    session.timers.push(completeTid);

    return { effectiveBpm, totalBeats, beatMs };
  }
}
