/**
 * Web MIDI API manager, pure MIDI message parser/matcher, per-binding debouncer,
 * MIDI-Learn workflow, and live MIDI monitor (last 10 messages).
 */

export const MAX_MONITOR_ENTRIES = 10;

/**
 * Parse raw MIDI byte array/Uint8Array into a normalized message object.
 * Returns null for unsupported or system/realtime messages (e.g. clock 0xF8).
 */
export function parseMidiMessage(data, timestamp = Date.now(), deviceName = '') {
  if (!data || data.length < 2) return null;
  const status = data[0];
  // Ignore system common / realtime messages (>= 0xF0) and non-status bytes
  if (status < 0x80 || status >= 0xf0) return null;

  const command = status & 0xf0;
  const channel = (status & 0x0f) + 1; // 1..16
  const data1 = data[1] & 0x7f;
  const data2 = data.length >= 3 ? (data[2] & 0x7f) : 0;
  const raw = Array.from(data).map((b) => b & 0xff);

  if (command === 0xc0) {
    return {
      type: 'pc',
      channel,
      number: data1,
      value: null,
      raw,
      timestamp,
      deviceName,
    };
  }

  if (command === 0xb0) {
    if (data.length < 3) return null;
    return {
      type: 'cc',
      channel,
      number: data1,
      value: data2,
      raw,
      timestamp,
      deviceName,
    };
  }

  if (command === 0x90) {
    if (data.length < 3) return null;
    if (data2 === 0) {
      return {
        type: 'noteoff',
        channel,
        number: data1,
        value: 0,
        raw,
        timestamp,
        deviceName,
      };
    }
    return {
      type: 'note',
      channel,
      number: data1,
      value: data2,
      raw,
      timestamp,
      deviceName,
    };
  }

  if (command === 0x80) {
    return {
      type: 'noteoff',
      channel,
      number: data1,
      value: data2,
      raw,
      timestamp,
      deviceName,
    };
  }

  return null;
}

/**
 * Check whether a parsed MIDI message satisfies a switch MIDI binding.
 */
export function matchesMidiBinding(msg, binding) {
  if (!msg || !binding) return false;
  if (msg.type === 'noteoff') return false;
  if (msg.type !== binding.type) return false;

  if (binding.channel !== 'any' && binding.channel !== msg.channel) {
    return false;
  }

  if (msg.number !== binding.number) {
    return false;
  }

  if (binding.type === 'pc') {
    return true;
  }

  if (binding.type === 'note') {
    return typeof msg.value === 'number' && msg.value > 0;
  }

  if (binding.type === 'cc') {
    const trigger = binding.trigger || 'any-value';
    if (trigger === 'high-only') {
      return typeof msg.value === 'number' && msg.value >= 64;
    }
    if (trigger === 'low-only') {
      return typeof msg.value === 'number' && msg.value < 64;
    }
    // 'any-value' — supports toggling M-VAVE Chocolate CC pedals (0 / 127 alternating)
    return true;
  }

  return false;
}

/**
 * Convert a parsed incoming MIDI message into a binding object for MIDI-Learn.
 * Returns null if the message is not learnable (e.g. Note Off).
 */
export function bindingFromMidiMessage(msg, defaultCcTrigger = 'any-value') {
  if (!msg || msg.type === 'noteoff') return null;

  if (msg.type === 'pc') {
    return { type: 'pc', channel: msg.channel, number: msg.number };
  }
  if (msg.type === 'note') {
    return { type: 'note', channel: msg.channel, number: msg.number };
  }
  if (msg.type === 'cc') {
    return {
      type: 'cc',
      channel: msg.channel,
      number: msg.number,
      trigger: defaultCcTrigger === 'high-only' ? 'high-only' : 'any-value',
    };
  }
  return null;
}

/**
 * Per-key debouncer to filter mechanical switch bounce and momentary double-triggers.
 */
export function createMidiDebouncer(defaultDebounceMs = 120) {
  const lastSeen = new Map();
  let debounceMs = Math.max(0, Number(defaultDebounceMs) || 0);

  return {
    setDebounceMs(ms) {
      debounceMs = Math.max(0, Number(ms) || 0);
    },
    getDebounceMs() {
      return debounceMs;
    },
    shouldTrigger(key, now = Date.now(), overrideMs) {
      const windowMs = overrideMs !== undefined ? Math.max(0, Number(overrideMs) || 0) : debounceMs;
      const prev = lastSeen.get(key);
      if (prev !== undefined && now - prev < windowMs) {
        return false;
      }
      lastSeen.set(key, now);
      return true;
    },
    reset() {
      lastSeen.clear();
    },
  };
}

/**
 * Match a MIDI message against a list of switches with per-switch debouncing.
 * Returns the matched switch object or null.
 */
export function matchSwitchWithDebounce(msg, switches, debouncer, now = Date.now()) {
  if (!msg || !Array.isArray(switches)) return null;
  for (const sw of switches) {
    if (!sw.midi) continue;
    if (matchesMidiBinding(msg, sw.midi)) {
      const key = `${sw.id}:${sw.midi.type}:${sw.midi.channel}:${sw.midi.number}`;
      if (!debouncer || debouncer.shouldTrigger(key, now)) {
        return sw;
      }
      return null;
    }
  }
  return null;
}

export function formatMidiBinding(binding) {
  if (!binding) return 'Unbound';
  const ch = binding.channel === 'any' ? 'Any Ch' : `Ch ${binding.channel}`;
  if (binding.type === 'pc') {
    return `PC ${binding.number} (${ch})`;
  }
  if (binding.type === 'note') {
    return `Note ${binding.number} (${ch})`;
  }
  if (binding.type === 'cc') {
    const mode = binding.trigger === 'high-only' ? 'Momentary ≥64' : 'Toggle Any';
    return `CC ${binding.number} (${ch}, ${mode})`;
  }
  return 'Unbound';
}

export function formatMidiMessage(msg) {
  if (!msg) return '';
  const hex = Array.isArray(msg.raw)
    ? msg.raw.map((b) => b.toString(16).toUpperCase().padStart(2, '0')).join(' ')
    : '';
  let summary = '';
  if (msg.type === 'pc') summary = `PC ${msg.number}`;
  else if (msg.type === 'cc') summary = `CC ${msg.number} = ${msg.value}`;
  else if (msg.type === 'note') summary = `Note ${msg.number} vel ${msg.value}`;
  else if (msg.type === 'noteoff') summary = `NoteOff ${msg.number}`;
  return `Ch ${msg.channel} · ${summary} [${hex}]${msg.deviceName ? ` · ${msg.deviceName}` : ''}`;
}

export function isWebMidiSupported() {
  return typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function';
}

/**
 * Browser Web MIDI controller with hot-plug support, device filtering,
 * live monitor log, and interactive MIDI-Learn.
 */
export class MidiManager {
  constructor(options = {}) {
    this.onMessage = options.onMessage || (() => {});
    this.onStatusChange = options.onStatusChange || (() => {});
    this.onMonitorUpdate = options.onMonitorUpdate || (() => {});
    this.getDefaultCcTrigger = options.getDefaultCcTrigger || (() => 'any-value');

    this.midiAccess = null;
    this.selectedDeviceId = 'all';
    this.enabled = true;
    this.status = {
      supported: isWebMidiSupported(),
      connected: false,
      permissionDenied: false,
      error: null,
      devices: [],
    };
    this.monitorLog = [];
    this.learnCallback = null;
    this._boundInputs = new Map();
  }

  async connect() {
    if (!isWebMidiSupported()) {
      this.status = {
        supported: false,
        connected: false,
        permissionDenied: false,
        error: 'Web MIDI is not supported in this browser. Use Chrome, Brave, Edge, or Arc for MIDI, or use Keyboard / HID mode.',
        devices: [],
      };
      this.onStatusChange(this.getStatus());
      return false;
    }

    try {
      this.midiAccess = await navigator.requestMIDIAccess({ sysex: false });
      this.midiAccess.onstatechange = () => {
        this._syncInputs();
      };
      this._syncInputs();
      return true;
    } catch (err) {
      this.status = {
        supported: true,
        connected: false,
        permissionDenied: err?.name === 'SecurityError' || err?.name === 'NotAllowedError',
        error: err?.message || 'Unable to access MIDI devices.',
        devices: [],
      };
      this.onStatusChange(this.getStatus());
      return false;
    }
  }

  setSelectedDevice(deviceId) {
    this.selectedDeviceId = deviceId || 'all';
    this._syncInputs();
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
  }

  startLearn(callback) {
    this.learnCallback = typeof callback === 'function' ? callback : null;
  }

  cancelLearn() {
    this.learnCallback = null;
  }

  isLearning() {
    return this.learnCallback !== null;
  }

  clearMonitor() {
    this.monitorLog = [];
    this.onMonitorUpdate(this.getMonitorLog());
  }

  getMonitorLog() {
    return [...this.monitorLog];
  }

  getStatus() {
    return {
      ...this.status,
      devices: this.status.devices.map((d) => ({ ...d })),
    };
  }

  _syncInputs() {
    // Detach previous listeners
    for (const input of this._boundInputs.values()) {
      input.onmidimessage = null;
    }
    this._boundInputs.clear();

    const devices = [];
    if (this.midiAccess) {
      for (const input of this.midiAccess.inputs.values()) {
        if (input.state !== 'connected') continue;
        const info = {
          id: input.id,
          name: input.name || 'MIDI Input',
          manufacturer: input.manufacturer || '',
        };
        devices.push(info);

        if (this.selectedDeviceId === 'all' || this.selectedDeviceId === input.id) {
          input.onmidimessage = (event) => this._handleMidiEvent(event, info.name);
          this._boundInputs.set(input.id, input);
        }
      }
    }

    this.status = {
      supported: true,
      connected: devices.length > 0,
      permissionDenied: false,
      error: null,
      devices,
    };
    this.onStatusChange(this.getStatus());
  }

  _handleMidiEvent(event, deviceName) {
    const parsed = parseMidiMessage(event.data, Date.now(), deviceName);
    if (!parsed) return;

    this.monitorLog.unshift(parsed);
    if (this.monitorLog.length > MAX_MONITOR_ENTRIES) {
      this.monitorLog.length = MAX_MONITOR_ENTRIES;
    }
    this.onMonitorUpdate(this.getMonitorLog());

    if (this.learnCallback) {
      const binding = bindingFromMidiMessage(parsed, this.getDefaultCcTrigger());
      if (binding) {
        const cb = this.learnCallback;
        this.learnCallback = null;
        cb(binding, parsed);
      }
      return;
    }

    if (!this.enabled) return;
    this.onMessage(parsed);
  }

  destroy() {
    for (const input of this._boundInputs.values()) {
      input.onmidimessage = null;
    }
    this._boundInputs.clear();
    if (this.midiAccess) {
      this.midiAccess.onstatechange = null;
    }
  }
}
