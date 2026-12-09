/**
 * Action definitions, default pedal layout presets, and M-VAVE Chocolate / HID hardware presets.
 */

export const ACTIONS = Object.freeze({
  PLAY_PAUSE: {
    id: 'PLAY_PAUSE',
    label: 'Play / Pause',
    shortLabel: 'PLAY / PAUSE',
    description: 'Toggle video playback',
  },
  REWIND: {
    id: 'REWIND',
    label: 'Rewind',
    shortLabel: 'REWIND',
    description: 'Jump backward by configured step',
  },
  FORWARD: {
    id: 'FORWARD',
    label: 'Forward',
    shortLabel: 'FORWARD',
    description: 'Jump forward by configured step',
  },
  RESTART: {
    id: 'RESTART',
    label: 'Restart',
    shortLabel: 'RESTART',
    description: 'Jump to 0:00 (or Loop A when enabled)',
  },
  JUMP_TO_A: {
    id: 'JUMP_TO_A',
    label: 'Jump to Loop A',
    shortLabel: 'JUMP → A',
    description: 'Jump directly to Loop A marker',
  },
  LOOP_STEP: {
    id: 'LOOP_STEP',
    label: 'A–B Loop (Set A / Set B / Clear)',
    shortLabel: 'A–B LOOP',
    description: 'Single-switch loop cycle: Set A → Set B & Loop → Clear',
  },
  LOOP_CLEAR: {
    id: 'LOOP_CLEAR',
    label: 'Clear Loop',
    shortLabel: 'CLEAR LOOP',
    description: 'Clear active A–B loop',
  },
  NUDGE_A_BACK: {
    id: 'NUDGE_A_BACK',
    label: 'Nudge A (-0.25s)',
    shortLabel: 'A -0.25s',
    description: 'Move Loop A earlier by 0.25s',
  },
  NUDGE_A_FWD: {
    id: 'NUDGE_A_FWD',
    label: 'Nudge A (+0.25s)',
    shortLabel: 'A +0.25s',
    description: 'Move Loop A later by 0.25s',
  },
  NUDGE_B_BACK: {
    id: 'NUDGE_B_BACK',
    label: 'Nudge B (-0.25s)',
    shortLabel: 'B -0.25s',
    description: 'Move Loop B earlier by 0.25s',
  },
  NUDGE_B_FWD: {
    id: 'NUDGE_B_FWD',
    label: 'Nudge B (+0.25s)',
    shortLabel: 'B +0.25s',
    description: 'Move Loop B later by 0.25s',
  },
  SPEED_CYCLE: {
    id: 'SPEED_CYCLE',
    label: 'Cycle Speed',
    shortLabel: 'SPEED',
    description: 'Cycle through practice playback speeds',
  },
  SPEED_DOWN: {
    id: 'SPEED_DOWN',
    label: 'Speed Slower',
    shortLabel: 'SLOWER',
    description: 'Step down to slower speed',
  },
  SPEED_UP: {
    id: 'SPEED_UP',
    label: 'Speed Faster',
    shortLabel: 'FASTER',
    description: 'Step up to faster speed',
  },
  TOGGLE_COUNT_IN: {
    id: 'TOGGLE_COUNT_IN',
    label: 'Toggle Count-In Click',
    shortLabel: 'COUNT-IN',
    description: 'Turn audible count-in click on or off',
  },
  TAP_TEMPO: {
    id: 'TAP_TEMPO',
    label: 'Tap Count-In Tempo',
    shortLabel: 'TAP TEMPO',
    description: 'Tap repeatedly to set the count-in BPM',
  },
  NEXT_BOOKMARK: {
    id: 'NEXT_BOOKMARK',
    label: 'Next Saved Riff',
    shortLabel: 'NEXT RIFF',
    description: 'Load & activate next saved loop bookmark',
  },
  PREV_BOOKMARK: {
    id: 'PREV_BOOKMARK',
    label: 'Previous Saved Riff',
    shortLabel: 'PREV RIFF',
    description: 'Load & activate previous saved loop bookmark',
  },
});

export const ACTION_LIST = Object.values(ACTIONS);

export const LAYOUT_PRESETS = Object.freeze({
  transport: {
    id: 'transport',
    name: 'Transport (Default)',
    description: 'A: Rewind · B: Play/Pause · C: Forward · D: Restart',
    actions: ['REWIND', 'PLAY_PAUSE', 'FORWARD', 'RESTART'],
  },
  looper: {
    id: 'looper',
    name: 'Riff Looper',
    description: 'A: Rewind · B: Play/Pause · C: A–B Loop · D: Cycle Speed',
    actions: ['REWIND', 'PLAY_PAUSE', 'LOOP_STEP', 'SPEED_CYCLE'],
  },
  custom: {
    id: 'custom',
    name: 'Custom',
    description: 'Custom action mapping per switch',
    actions: null,
  },
});

export const HARDWARE_PRESETS = Object.freeze({
  chocolate_pc: {
    id: 'chocolate_pc',
    name: 'M-VAVE Chocolate — BLE MIDI Program Change (PC 0–3, Ch 1)',
    mode: 'midi',
    midi: [
      { type: 'pc', channel: 1, number: 0 },
      { type: 'pc', channel: 1, number: 1 },
      { type: 'pc', channel: 1, number: 2 },
      { type: 'pc', channel: 1, number: 3 },
    ],
  },
  chocolate_cc_toggle: {
    id: 'chocolate_cc_toggle',
    name: 'M-VAVE Chocolate — BLE MIDI CC Toggle (CC 20–23, Any Value)',
    mode: 'midi',
    midi: [
      { type: 'cc', channel: 1, number: 20, trigger: 'any-value' },
      { type: 'cc', channel: 1, number: 21, trigger: 'any-value' },
      { type: 'cc', channel: 1, number: 22, trigger: 'any-value' },
      { type: 'cc', channel: 1, number: 23, trigger: 'any-value' },
    ],
  },
  chocolate_cc_momentary: {
    id: 'chocolate_cc_momentary',
    name: 'M-VAVE Chocolate — MIDI CC Momentary (CC 20–23, High >= 64)',
    mode: 'midi',
    midi: [
      { type: 'cc', channel: 1, number: 20, trigger: 'high-only' },
      { type: 'cc', channel: 1, number: 21, trigger: 'high-only' },
      { type: 'cc', channel: 1, number: 22, trigger: 'high-only' },
      { type: 'cc', channel: 1, number: 23, trigger: 'high-only' },
    ],
  },
  hid_jkl0: {
    id: 'hid_jkl0',
    name: 'M-VAVE Chocolate / Keyboard — HID (j, k, l, 0)',
    mode: 'keyboard',
    key: [
      { code: 'KeyJ', key: 'j', label: 'J' },
      { code: 'KeyK', key: 'k', label: 'K' },
      { code: 'KeyL', key: 'l', label: 'L' },
      { code: 'Digit0', key: '0', label: '0' },
    ],
  },
  hid_arrows_space: {
    id: 'hid_arrows_space',
    name: 'Keyboard / HID — Arrows & Space (←, Space, →, Home)',
    mode: 'keyboard',
    key: [
      { code: 'ArrowLeft', key: 'ArrowLeft', label: '←' },
      { code: 'Space', key: ' ', label: 'Space' },
      { code: 'ArrowRight', key: 'ArrowRight', label: '→' },
      { code: 'Home', key: 'Home', label: 'Home' },
    ],
  },
});

export function createDefaultSwitches(layoutId = 'transport') {
  const layout = LAYOUT_PRESETS[layoutId] || LAYOUT_PRESETS.transport;
  const actions = layout.actions || LAYOUT_PRESETS.transport.actions;
  const labels = ['A', 'B', 'C', 'D'];
  const defaultMidi = HARDWARE_PRESETS.chocolate_pc.midi;
  const defaultKeys = HARDWARE_PRESETS.hid_jkl0.key;

  return labels.map((label, idx) => ({
    id: `sw-${label.toLowerCase()}`,
    label,
    action: actions[idx] || 'PLAY_PAUSE',
    midi: { ...defaultMidi[idx] },
    key: { ...defaultKeys[idx] },
  }));
}

export function applyLayoutPreset(switches, layoutId) {
  const preset = LAYOUT_PRESETS[layoutId];
  if (!preset || !preset.actions) {
    return switches.map((sw) => ({ ...sw }));
  }
  return switches.map((sw, idx) => ({
    ...sw,
    action: idx < preset.actions.length ? preset.actions[idx] : sw.action,
  }));
}

export function applyHardwarePreset(switches, presetId) {
  const preset = HARDWARE_PRESETS[presetId];
  if (!preset) {
    return switches.map((sw) => ({ ...sw }));
  }
  return switches.map((sw, idx) => {
    const next = { ...sw };
    if (preset.midi && idx < preset.midi.length) {
      next.midi = { ...preset.midi[idx] };
    }
    if (preset.key && idx < preset.key.length) {
      next.key = { ...preset.key[idx] };
    }
    return next;
  });
}

export function getSwitchDisplayAction(actionId, state) {
  const step = state?.settings?.stepSeconds ?? 5;
  const loopState = state?.loop?.state ?? 'IDLE';
  const speedPct = Math.round((state?.playback?.speed ?? 1) * 100);
  const restartToA = Boolean(state?.settings?.restartToLoopA && state?.loop?.a !== null);
  const countInEnabled = Boolean(state?.settings?.countInEnabled);
  const countInBpm = state?.settings?.countInBpm ?? 100;

  switch (actionId) {
    case 'REWIND':
      return `-${step}s`;
    case 'FORWARD':
      return `+${step}s`;
    case 'PLAY_PAUSE':
      return state?.playback?.isPlaying ? 'PAUSE' : 'PLAY';
    case 'RESTART':
      return restartToA ? 'JUMP → A' : 'RESTART';
    case 'LOOP_STEP':
      if (loopState === 'IDLE') return 'SET A';
      if (loopState === 'A_SET') return 'SET B';
      return 'CLEAR LOOP';
    case 'SPEED_CYCLE':
      return `${speedPct}% SPEED`;
    case 'TOGGLE_COUNT_IN':
      return countInEnabled ? 'COUNT-IN ON' : 'COUNT-IN OFF';
    case 'TAP_TEMPO':
      return `TAP (${countInBpm} BPM)`;
    default:
      return ACTIONS[actionId]?.shortLabel || actionId;
  }
}
