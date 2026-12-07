import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseYouTubeId,
  parseYouTubeInput,
  parseTimestamp,
  snapSpeedToAvailable,
  describeYouTubeError,
  getYouTubeThumbnailUrl,
  fetchYouTubeTitle,
} from '../src/youtube.js';

const SAMPLE_ID = 'dQw4w9WgXcQ';

test('parseYouTubeId handles standard watch URLs', () => {
  assert.equal(parseYouTubeId(`https://www.youtube.com/watch?v=${SAMPLE_ID}`), SAMPLE_ID);
  assert.equal(parseYouTubeId(`http://youtube.com/watch?v=${SAMPLE_ID}`), SAMPLE_ID);
  assert.equal(parseYouTubeId(`https://m.youtube.com/watch?v=${SAMPLE_ID}`), SAMPLE_ID);
  assert.equal(parseYouTubeId(`https://music.youtube.com/watch?v=${SAMPLE_ID}&feature=share`), SAMPLE_ID);
  assert.equal(parseYouTubeId(`youtube.com/watch?v=${SAMPLE_ID}`), SAMPLE_ID);
});

test('parseYouTubeId handles URLs with playlists and timestamps', () => {
  const url = `https://www.youtube.com/watch?v=${SAMPLE_ID}&list=PL1234567890&index=3&t=1m35s`;
  assert.equal(parseYouTubeId(url), SAMPLE_ID);
  assert.deepEqual(parseYouTubeInput(url), { videoId: SAMPLE_ID, startSeconds: 95 });
});

test('parseYouTubeId handles youtu.be, shorts, embed, live, and nocookie URLs', () => {
  assert.equal(parseYouTubeId(`https://youtu.be/${SAMPLE_ID}`), SAMPLE_ID);
  assert.equal(parseYouTubeId(`youtu.be/${SAMPLE_ID}?t=42`), SAMPLE_ID);
  assert.equal(parseYouTubeId(`https://www.youtube.com/shorts/${SAMPLE_ID}?feature=share`), SAMPLE_ID);
  assert.equal(parseYouTubeId(`https://www.youtube.com/embed/${SAMPLE_ID}?start=30`), SAMPLE_ID);
  assert.equal(parseYouTubeId(`https://www.youtube-nocookie.com/embed/${SAMPLE_ID}`), SAMPLE_ID);
  assert.equal(parseYouTubeId(`https://www.youtube.com/live/${SAMPLE_ID}`), SAMPLE_ID);

  assert.deepEqual(
    parseYouTubeInput(`https://www.youtube.com/embed/${SAMPLE_ID}?start=30`),
    { videoId: SAMPLE_ID, startSeconds: 30 },
  );
});

test('parseYouTubeId handles bare 11-char video IDs with whitespace and hyphens/underscores', () => {
  assert.equal(parseYouTubeId(SAMPLE_ID), SAMPLE_ID);
  assert.equal(parseYouTubeId(`  ${SAMPLE_ID}  `), SAMPLE_ID);
  assert.equal(parseYouTubeId('aB_12-34xYz'), 'aB_12-34xYz');
});

test('parseYouTubeId rejects invalid inputs and non-YouTube URLs', () => {
  assert.equal(parseYouTubeId(''), null);
  assert.equal(parseYouTubeId('   '), null);
  assert.equal(parseYouTubeId(null), null);
  assert.equal(parseYouTubeId(undefined), null);
  assert.equal(parseYouTubeId('short'), null);
  assert.equal(parseYouTubeId('too_long_12345'), null);
  assert.equal(parseYouTubeId('https://vimeo.com/12345678901'), null);
  assert.equal(parseYouTubeId(`https://notyoutube.com/watch?v=${SAMPLE_ID}`), null);
  assert.equal(parseYouTubeId('https://www.youtube.com/playlist?list=PL1234567890'), null);
  assert.equal(parseYouTubeId('https://www.youtube.com/watch?v=bad'), null);
  assert.equal(parseYouTubeId(`javascript://youtube.com/watch?v=${SAMPLE_ID}`), null);
});

test('parseTimestamp parses numeric and h/m/s formats', () => {
  assert.equal(parseTimestamp('45'), 45);
  assert.equal(parseTimestamp('45s'), 45);
  assert.equal(parseTimestamp('2m10s'), 130);
  assert.equal(parseTimestamp('1h2m3s'), 3723);
  assert.equal(parseTimestamp('invalid'), null);
  assert.equal(parseTimestamp(''), null);
});

test('snapSpeedToAvailable snaps cleanly to nearest supported rate', () => {
  const rates = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2];
  assert.equal(snapSpeedToAvailable(0.85, rates), 0.75);
  assert.equal(snapSpeedToAvailable(0.9, rates), 1);
  assert.equal(snapSpeedToAvailable(0.1, rates), 0.25);
  assert.equal(snapSpeedToAvailable(3.0, rates), 2);
  assert.equal(snapSpeedToAvailable(0.85, [0.5, 0.75, 0.85, 1]), 0.85);
});

test('describeYouTubeError explains embed restriction errors clearly', () => {
  assert.match(describeYouTubeError(150), /disabled/i);
  assert.match(describeYouTubeError(101), /disabled/i);
  assert.match(describeYouTubeError(153), /127\.0\.0\.1/);
});

test('getYouTubeThumbnailUrl builds mqdefault thumbnail URL for valid IDs', () => {
  assert.equal(getYouTubeThumbnailUrl(SAMPLE_ID), `https://i.ytimg.com/vi/${SAMPLE_ID}/mqdefault.jpg`);
  assert.equal(getYouTubeThumbnailUrl('bad'), '');
  assert.equal(getYouTubeThumbnailUrl(null), '');
});

test('fetchYouTubeTitle extracts oEmbed title and handles failures gracefully', async () => {
  const okFetch = async () => ({
    ok: true,
    json: async () => ({ title: '  Pink Floyd - Comfortably Numb  ' }),
  });
  assert.equal(await fetchYouTubeTitle(SAMPLE_ID, okFetch), 'Pink Floyd - Comfortably Numb');

  const failFetch = async () => ({ ok: false });
  assert.equal(await fetchYouTubeTitle(SAMPLE_ID, failFetch), null);

  const errFetch = async () => { throw new Error('offline'); };
  assert.equal(await fetchYouTubeTitle(SAMPLE_ID, errFetch), null);
});
