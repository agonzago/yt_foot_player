import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createInitialState,
  createStore,
  reduceState,
  LOOP_STATES,
  MIN_LOOP_DURATION,
  formatTime,
  getRecentVideos,
} from '../src/state.js';
import {
  validateImportData,
  exportDataToJson,
  loadFromStorage,
  saveToStorage,
  STORAGE_KEY,
} from '../src/storage.js';

function stateWithVideo(currentTime = 20, duration = 180) {
  let state = createInitialState();
  state = reduceState(state, {
    type: 'LOAD_VIDEO',
    payload: { videoId: 'dQw4w9WgXcQ', title: 'Test Song' },
  }).state;
  state = reduceState(state, {
    type: 'UPDATE_PLAYBACK',
    payload: { currentTime, duration, isPlaying: true },
  }).state;
  return state;
}

test('A-B loop state machine cycles IDLE -> A_SET -> LOOPING -> IDLE cleanly', () => {
  let state = stateWithVideo(12.3, 180);

  // IDLE -> A_SET
  let res = reduceState(state, { type: 'LOOP_STEP' });
  state = res.state;
  assert.equal(state.loop.state, LOOP_STATES.A_SET);
  assert.equal(state.loop.a, 12.3);
  assert.equal(state.loop.b, null);

  // Move forward 10 seconds -> A_SET -> LOOPING
  state = reduceState(state, { type: 'UPDATE_PLAYBACK', payload: { currentTime: 22.8 } }).state;
  res = reduceState(state, { type: 'LOOP_STEP' });
  state = res.state;
  assert.equal(state.loop.state, LOOP_STATES.LOOPING);
  assert.equal(state.loop.a, 12.3);
  assert.equal(state.loop.b, 22.8);
  assert.ok(res.effects.some((e) => e.type === 'SEEK' && e.time === 12.3));

  // LOOPING -> IDLE
  res = reduceState(state, { type: 'LOOP_STEP' });
  state = res.state;
  assert.equal(state.loop.state, LOOP_STATES.IDLE);
  assert.equal(state.loop.a, null);
  assert.equal(state.loop.b, null);
});

test('A-B loop enforces minimum 0.5s loop duration and refuses premature B', () => {
  let state = stateWithVideo(30.0, 120);
  state = reduceState(state, { type: 'LOOP_STEP' }).state;
  assert.equal(state.loop.state, LOOP_STATES.A_SET);

  // Only 0.2s later -> stays in A_SET
  state = reduceState(state, { type: 'UPDATE_PLAYBACK', payload: { currentTime: 30.2 } }).state;
  let res = reduceState(state, { type: 'LOOP_STEP' });
  assert.equal(res.state.loop.state, LOOP_STATES.A_SET);
  assert.equal(res.state.loop.b, null);
  assert.ok(res.effects.some((e) => e.type === 'TOAST'));

  // Earlier than A -> stays in A_SET
  state = reduceState(state, { type: 'UPDATE_PLAYBACK', payload: { currentTime: 25.0 } }).state;
  res = reduceState(state, { type: 'LOOP_STEP' });
  assert.equal(res.state.loop.state, LOOP_STATES.A_SET);

  // Exactly +0.5s -> enters LOOPING
  state = reduceState(state, { type: 'UPDATE_PLAYBACK', payload: { currentTime: 30 + MIN_LOOP_DURATION } }).state;
  res = reduceState(state, { type: 'LOOP_STEP' });
  assert.equal(res.state.loop.state, LOOP_STATES.LOOPING);
  assert.equal(res.state.loop.b, 30.5);
});

test('NUDGE_A and NUDGE_B clamp safely within [0, duration] and maintain >= 0.5s gap', () => {
  let state = stateWithVideo(0.2, 100);
  state = reduceState(state, { type: 'SET_LOOP_BOUNDS', payload: { a: 0.2, b: 0.9 } }).state;

  // Nudge A backward past 0 clamps to 0
  state = reduceState(state, { type: 'NUDGE_A', payload: { delta: -0.5 } }).state;
  assert.equal(state.loop.a, 0);

  // Nudge A forward cannot get closer than 0.5s to B (0.9 - 0.5 = 0.4)
  state = reduceState(state, { type: 'NUDGE_A', payload: { delta: 0.8 } }).state;
  assert.equal(state.loop.a, 0.4);

  // Nudge B backward cannot get closer than 0.5s to A (0.4 + 0.5 = 0.9)
  state = reduceState(state, { type: 'NUDGE_B', payload: { delta: -0.5 } }).state;
  assert.equal(state.loop.b, 0.9);

  // Nudge B past duration clamps to duration (100)
  state = reduceState(state, { type: 'SET_LOOP_BOUNDS', payload: { a: 98, b: 99.9 } }).state;
  state = reduceState(state, { type: 'NUDGE_B', payload: { delta: 1.0 } }).state;
  assert.equal(state.loop.b, 100);
});

test('REWIND, FORWARD, RESTART, and pre-roll behave as configured', () => {
  let state = stateWithVideo(3, 100);
  state = reduceState(state, { type: 'UPDATE_SETTINGS', payload: { stepSeconds: 5 } }).state;

  // Rewind past 0 clamps to 0
  let res = reduceState(state, { type: 'REWIND' });
  assert.equal(res.effects[0].time, 0);

  // Forward clamps to duration
  state = reduceState(state, { type: 'UPDATE_PLAYBACK', payload: { currentTime: 98 } }).state;
  res = reduceState(state, { type: 'FORWARD' });
  assert.equal(res.effects[0].time, 100);

  // Restart with loop active & restartToLoopA = true jumps to Loop A
  state = reduceState(state, { type: 'SET_LOOP_BOUNDS', payload: { a: 25, b: 40 } }).state;
  res = reduceState(state, { type: 'RESTART' });
  assert.equal(res.effects[0].time, 25);

  // With preRollEnabled = true (1.5s), jumps to 23.5
  state = reduceState(state, {
    type: 'UPDATE_SETTINGS',
    payload: { preRollEnabled: true, preRollSeconds: 1.5 },
  }).state;
  res = reduceState(state, { type: 'RESTART' });
  assert.equal(res.effects[0].time, 23.5);

  // With restartToLoopA = false, jumps to 0
  state = reduceState(state, {
    type: 'UPDATE_SETTINGS',
    payload: { restartToLoopA: false },
  }).state;
  res = reduceState(state, { type: 'RESTART' });
  assert.equal(res.effects[0].time, 0);
});

test('SPEED_CYCLE cycles cleanly and never gets stuck when YouTube omits 0.85', () => {
  let state = stateWithVideo(10, 100);
  // Simulate YouTube reporting standard rates without 0.85
  state = reduceState(state, {
    type: 'UPDATE_PLAYBACK',
    payload: { availableRates: [0.25, 0.5, 0.75, 1.0, 1.25, 1.5, 2.0] },
  }).state;

  // Start at 1.0 -> wraps to 0.5
  let res = reduceState(state, { type: 'SPEED_CYCLE' });
  state = res.state;
  assert.equal(state.playback.speed, 0.5);

  // 0.5 -> 0.75
  res = reduceState(state, { type: 'SPEED_CYCLE' });
  state = res.state;
  assert.equal(state.playback.speed, 0.75);

  // 0.75 -> 1.0 (does not get stuck on snapped 0.85 -> 0.75)
  res = reduceState(state, { type: 'SPEED_CYCLE' });
  state = res.state;
  assert.equal(state.playback.speed, 1.0);
});

test('Bookmark save, select, next, prev, and delete work per video', () => {
  const store = createStore(stateWithVideo(10, 200));

  store.dispatch({ type: 'SET_LOOP_BOUNDS', payload: { a: 10, b: 20 } });
  store.dispatch({ type: 'SPEED_SET', payload: { rate: 0.75 } });
  store.dispatch({ type: 'SAVE_BOOKMARK', payload: { id: 'bm-1', label: 'Intro' } });

  store.dispatch({ type: 'SET_LOOP_BOUNDS', payload: { a: 60, b: 85 } });
  store.dispatch({ type: 'SPEED_SET', payload: { rate: 0.5 } });
  store.dispatch({ type: 'SAVE_BOOKMARK', payload: { id: 'bm-2', label: 'Solo' } });

  const bms = store.getState().library['dQw4w9WgXcQ'].bookmarks;
  assert.equal(bms.length, 2);
  assert.equal(bms[0].label, 'Intro');
  assert.equal(bms[1].label, 'Solo');

  // Next wraps from bm-2 to bm-1
  const nextRes = store.dispatch({ type: 'NEXT_BOOKMARK' });
  assert.equal(store.getState().loop.activeBookmarkId, 'bm-1');
  assert.equal(store.getState().loop.a, 10);
  assert.equal(store.getState().loop.b, 20);
  assert.equal(store.getState().playback.speed, 0.75);
  assert.ok(nextRes.effects.some((e) => e.type === 'SEEK' && e.time === 10));

  // Prev wraps from bm-1 to bm-2
  store.dispatch({ type: 'PREV_BOOKMARK' });
  assert.equal(store.getState().loop.activeBookmarkId, 'bm-2');
  assert.equal(store.getState().loop.a, 60);

  // Delete bm-2 clears activeBookmarkId
  store.dispatch({ type: 'DELETE_BOOKMARK', payload: { bookmarkId: 'bm-2' } });
  assert.equal(store.getState().library['dQw4w9WgXcQ'].bookmarks.length, 1);
  assert.equal(store.getState().loop.activeBookmarkId, null);
});

test('formatTime formats mm:ss, h:mm:ss, and decimals', () => {
  assert.equal(formatTime(0), '00:00');
  assert.equal(formatTime(84.4), '01:24');
  assert.equal(formatTime(84.4, { decimals: true }), '01:24.4');
  assert.equal(formatTime(3665), '1:01:05');
});

test('storage persistence round-trip and JSON import validation', () => {
  const mem = new Map();
  const mockStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
  };

  let state = stateWithVideo(15, 180);
  state = reduceState(state, { type: 'SET_LOOP_BOUNDS', payload: { a: 15, b: 30 } }).state;
  state = reduceState(state, { type: 'SAVE_BOOKMARK', payload: { id: 'bm-1', label: 'Chorus' } }).state;
  state = reduceState(state, { type: 'UPDATE_SETTINGS', payload: { stepSeconds: 10, midiDebounceMs: 150 } }).state;

  assert.equal(saveToStorage(state, mockStorage), true);
  assert.ok(mem.has(STORAGE_KEY));

  const loaded = loadFromStorage(mockStorage);
  assert.equal(loaded.lastVideoId, 'dQw4w9WgXcQ');
  assert.equal(loaded.settings.stepSeconds, 10);
  assert.equal(loaded.settings.midiDebounceMs, 150);
  assert.equal(loaded.library['dQw4w9WgXcQ'].bookmarks[0].label, 'Chorus');

  // Export -> Import validation
  const exported = exportDataToJson(state);
  const imported = validateImportData(exported);
  assert.equal(imported.ok, true);
  assert.equal(imported.data.library['dQw4w9WgXcQ'].bookmarks[0].a, 15);

  // Reject invalid JSON / unknown schema version / non-backup JSON
  assert.equal(validateImportData('{bad json').ok, false);
  assert.equal(validateImportData({ version: 99, settings: {} }).ok, false);
  assert.equal(validateImportData({ foo: 'bar' }).ok, false);
});

test('SET_LOOP_A, SET_LOOP_B, and drag-select SET_LOOP_BOUNDS normalize order and clamp cleanly', () => {
  let state = stateWithVideo(10, 100);

  // Drag right-to-left (from 40s back to 20s) with normalizeOrder
  let res = reduceState(state, {
    type: 'SET_LOOP_BOUNDS',
    payload: { a: 40, b: 20, normalizeOrder: true, toast: true },
  });
  state = res.state;
  assert.equal(state.loop.state, LOOP_STATES.LOOPING);
  assert.equal(state.loop.a, 20);
  assert.equal(state.loop.b, 40);
  assert.ok(res.effects.some((e) => e.type === 'SEEK' && e.time === 20));
  assert.ok(res.effects.some((e) => e.type === 'TOAST'));

  // Drag marker A past B -> clamps to B - 0.5s
  state = reduceState(state, { type: 'SET_LOOP_A', payload: { time: 45 } }).state;
  assert.equal(state.loop.a, 39.5);

  // Drag marker B before A -> clamps to A + 0.5s
  state = reduceState(state, { type: 'SET_LOOP_B', payload: { time: 10 } }).state;
  assert.equal(state.loop.b, 40);

  // Drag marker B past duration -> clamps to 100
  state = reduceState(state, { type: 'SET_LOOP_B', payload: { time: 120 } }).state;
  assert.equal(state.loop.b, 100);
});

test('getRecentVideos sorts most-recent-first and preserveOrder keeps recency intact', () => {
  let state = createInitialState({
    library: {
      aaaaaaaaaaa: { id: 'aaaaaaaaaaa', title: 'Old Song', lastSpeed: 1, updatedAt: 1000, bookmarks: [] },
      bbbbbbbbbbb: { id: 'bbbbbbbbbbb', title: 'bbbbbbbbbbb', lastSpeed: 0.75, updatedAt: 2000, bookmarks: [] },
      ccccccccccc: { id: 'ccccccccccc', title: 'Newest Song', lastSpeed: 1, updatedAt: 3000, bookmarks: [] },
    },
  });

  // Backfilling title for middle video with preserveOrder keeps Newest Song on top
  state = reduceState(state, {
    type: 'UPDATE_VIDEO_META',
    payload: { videoId: 'bbbbbbbbbbb', title: 'Middle Song', preserveOrder: true },
  }).state;

  const recents = getRecentVideos(state.library, 2);
  assert.equal(recents.length, 2);
  assert.equal(recents[0].id, 'ccccccccccc');
  assert.equal(recents[1].id, 'bbbbbbbbbbb');
  assert.equal(recents[1].title, 'Middle Song');
});
