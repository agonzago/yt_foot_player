import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseMidiMessage,
  matchesMidiBinding,
  bindingFromMidiMessage,
  createMidiDebouncer,
  matchSwitchWithDebounce,
  formatMidiBinding,
} from '../src/midi.js';
import {
  isEditableTarget,
  normalizeKeyEvent,
  matchesKeyBinding,
} from '../src/keyboard.js';

test('parseMidiMessage parses PC, CC, Note On, Note Off, and ignores system realtime', () => {
  // Program Change ch 1, program 2
  const pc = parseMidiMessage(new Uint8Array([0xc0, 2]), 1000, 'Chocolate');
  assert.equal(pc.type, 'pc');
  assert.equal(pc.channel, 1);
  assert.equal(pc.number, 2);
  assert.equal(pc.value, null);
  assert.equal(pc.deviceName, 'Chocolate');

  // Control Change ch 2 (0xB1), CC 20, val 127
  const cc = parseMidiMessage(new Uint8Array([0xb1, 20, 127]), 1001);
  assert.equal(cc.type, 'cc');
  assert.equal(cc.channel, 2);
  assert.equal(cc.number, 20);
  assert.equal(cc.value, 127);

  // Note On ch 1, note 60, vel 100
  const noteOn = parseMidiMessage(new Uint8Array([0x90, 60, 100]), 1002);
  assert.equal(noteOn.type, 'note');
  assert.equal(noteOn.number, 60);
  assert.equal(noteOn.value, 100);

  // Note On velocity 0 -> normalized to noteoff
  const noteZero = parseMidiMessage(new Uint8Array([0x90, 60, 0]), 1003);
  assert.equal(noteZero.type, 'noteoff');

  // Explicit Note Off 0x80
  const noteOff = parseMidiMessage(new Uint8Array([0x80, 60, 64]), 1004);
  assert.equal(noteOff.type, 'noteoff');

  // MIDI Clock 0xF8 ignored
  assert.equal(parseMidiMessage(new Uint8Array([0xf8])), null);
});

test('matchesMidiBinding supports toggling CC (0/127 any-value) and momentary CC (high-only >= 64)', () => {
  const toggleBinding = { type: 'cc', channel: 1, number: 20, trigger: 'any-value' };
  const momentaryBinding = { type: 'cc', channel: 1, number: 20, trigger: 'high-only' };

  const ccHigh = parseMidiMessage([0xb0, 20, 127], 100);
  const ccLow = parseMidiMessage([0xb0, 20, 0], 200);
  const ccWrongNum = parseMidiMessage([0xb0, 21, 127], 300);
  const ccWrongCh = parseMidiMessage([0xb2, 20, 127], 400);

  // Toggle pedal fires on BOTH 127 and 0
  assert.equal(matchesMidiBinding(ccHigh, toggleBinding), true);
  assert.equal(matchesMidiBinding(ccLow, toggleBinding), true);
  assert.equal(matchesMidiBinding(ccWrongNum, toggleBinding), false);
  assert.equal(matchesMidiBinding(ccWrongCh, toggleBinding), false);

  // Momentary pedal fires on 127 (>=64) and ignores release 0
  assert.equal(matchesMidiBinding(ccHigh, momentaryBinding), true);
  assert.equal(matchesMidiBinding(ccLow, momentaryBinding), false);

  // Channel 'any' matches any MIDI channel
  const anyChBinding = { type: 'cc', channel: 'any', number: 20, trigger: 'high-only' };
  assert.equal(matchesMidiBinding(ccWrongCh, anyChBinding), true);
});

test('matchesMidiBinding handles PC and Note On while ignoring Note Off', () => {
  const pcBinding = { type: 'pc', channel: 1, number: 3 };
  assert.equal(matchesMidiBinding(parseMidiMessage([0xc0, 3]), pcBinding), true);
  assert.equal(matchesMidiBinding(parseMidiMessage([0xc0, 4]), pcBinding), false);

  const noteBinding = { type: 'note', channel: 1, number: 48 };
  assert.equal(matchesMidiBinding(parseMidiMessage([0x90, 48, 90]), noteBinding), true);
  assert.equal(matchesMidiBinding(parseMidiMessage([0x90, 48, 0]), noteBinding), false);
  assert.equal(matchesMidiBinding(parseMidiMessage([0x80, 48, 64]), noteBinding), false);
});

test('debounce blocks rapid switch bounce and allows subsequent taps after window', () => {
  const debouncer = createMidiDebouncer(120);
  const switches = [
    { id: 'sw-a', label: 'A', action: 'REWIND', midi: { type: 'cc', channel: 1, number: 20, trigger: 'any-value' } },
    { id: 'sw-b', label: 'B', action: 'PLAY_PAUSE', midi: { type: 'pc', channel: 1, number: 1 } },
  ];

  const tap1 = parseMidiMessage([0xb0, 20, 127], 1000);
  const bounce = parseMidiMessage([0xb0, 20, 0], 1050); // 50ms later -> blocked
  const tap2 = parseMidiMessage([0xb0, 20, 0], 1125); // 125ms after tap1 -> allowed
  const otherSwitch = parseMidiMessage([0xc0, 1], 1060); // different switch -> independent

  assert.equal(matchSwitchWithDebounce(tap1, switches, debouncer, 1000)?.id, 'sw-a');
  assert.equal(matchSwitchWithDebounce(bounce, switches, debouncer, 1050), null);
  assert.equal(matchSwitchWithDebounce(otherSwitch, switches, debouncer, 1060)?.id, 'sw-b');
  assert.equal(matchSwitchWithDebounce(tap2, switches, debouncer, 1125)?.id, 'sw-a');
});

test('bindingFromMidiMessage creates learnable bindings and ignores Note Off', () => {
  assert.deepEqual(
    bindingFromMidiMessage(parseMidiMessage([0xc0, 2])),
    { type: 'pc', channel: 1, number: 2 },
  );
  assert.deepEqual(
    bindingFromMidiMessage(parseMidiMessage([0xb0, 22, 127]), 'high-only'),
    { type: 'cc', channel: 1, number: 22, trigger: 'high-only' },
  );
  assert.equal(bindingFromMidiMessage(parseMidiMessage([0x90, 60, 0])), null);
  assert.match(formatMidiBinding({ type: 'cc', channel: 1, number: 20, trigger: 'any-value' }), /CC 20/);
});

test('keyboard helpers ignore editable targets and match keys reliably', () => {
  assert.equal(isEditableTarget({ tagName: 'INPUT' }), true);
  assert.equal(isEditableTarget({ tagName: 'textarea' }), true);
  assert.equal(isEditableTarget({ tagName: 'SELECT' }), true);
  assert.equal(isEditableTarget({ tagName: 'DIV', isContentEditable: true }), true);
  assert.equal(isEditableTarget({ tagName: 'BUTTON' }), false);

  const binding = normalizeKeyEvent({ code: 'KeyJ', key: 'j' });
  assert.deepEqual(binding, { code: 'KeyJ', key: 'j', label: 'J' });
  assert.equal(matchesKeyBinding({ code: 'KeyJ', key: 'j' }, binding), true);
  assert.equal(matchesKeyBinding({ code: 'KeyK', key: 'k' }, binding), false);
});
