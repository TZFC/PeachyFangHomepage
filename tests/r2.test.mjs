import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildR2PublicUrl,
  getKeyBasename,
  getKeyStem,
  listAllR2Objects,
  resolvePhotoEntries,
} from '../src/lib/r2.ts';

test('listAllR2Objects paginates across multiple cursors until truncated is false', async () => {
  const seenCursors = [];
  const pages = [
    { objects: [{ key: 'a.webp' }, { key: 'b.webp' }], truncated: true, cursor: 'c1' },
    { objects: [{ key: 'c.webp' }], truncated: true, cursor: 'c2' },
    { objects: [{ key: 'd.webp' }], truncated: false },
  ];
  let idx = 0;
  const bucket = {
    async list(options) {
      seenCursors.push(options?.cursor ?? null);
      return pages[idx++];
    },
  };

  const result = await listAllR2Objects(bucket);
  assert.deepEqual(result.map((o) => o.key), ['a.webp', 'b.webp', 'c.webp', 'd.webp']);
  assert.deepEqual(seenCursors, [null, 'c1', 'c2']);
});

test('listAllR2Objects handles empty bucket cleanly', async () => {
  const bucket = {
    async list() {
      return { objects: [], truncated: false };
    },
  };
  const result = await listAllR2Objects(bucket);
  assert.deepEqual(result, []);
});

test('listAllR2Objects guards against missing or repeated cursor when truncated is true', async () => {
  let calls = 0;
  const repeatedCursorBucket = {
    async list() {
      calls += 1;
      return { objects: [{ key: `item-${calls}.webp` }], truncated: true, cursor: 'stuck' };
    },
  };
  const result1 = await listAllR2Objects(repeatedCursorBucket);
  assert.equal(calls, 2);
  assert.equal(result1.length, 2);

  let noCursorCalls = 0;
  const missingCursorBucket = {
    async list() {
      noCursorCalls += 1;
      return { objects: [{ key: 'only.webp' }], truncated: true };
    },
  };
  const result2 = await listAllR2Objects(missingCursorBucket);
  assert.equal(noCursorCalls, 1);
  assert.equal(result2.length, 1);
});

test('getKeyStem and getKeyBasename preserve folders and handle extensionless keys', () => {
  assert.equal(getKeyStem('photos/sunset.webp'), 'photos/sunset');
  assert.equal(getKeyStem('folder.v1/noext'), 'folder.v1/noext');
  assert.equal(getKeyBasename('photos/sub/sunset.png'), 'sunset.png');
  assert.equal(getKeyBasename('sunset.png'), 'sunset.png');
});

test('resolvePhotoEntries matches webp previews to png full originals by stem and reports missing originals', () => {
  const previews = [
    { key: 'set/photo 1.webp' },
    { key: 'orphan.webp' },
    { key: 'CaseMatch.webp' },
  ];
  const fulls = [
    { key: 'set/photo 1.png' },
    { key: 'casematch.JPG' },
  ];

  const entries = resolvePhotoEntries(previews, fulls, 'https://peachyfang.muxiaokong.com');

  assert.equal(entries[0].hasFull, true);
  assert.equal(entries[0].fullFilename, 'photo 1.png');
  assert.equal(
    entries[0].fullUrl,
    'https://full.peachyfang.muxiaokong.com/set/photo%201.png'
  );
  assert.equal(
    entries[0].previewUrl,
    'https://preview.peachyfang.muxiaokong.com/set/photo%201.webp'
  );

  assert.equal(entries[1].hasFull, false);
  assert.equal(entries[1].fullUrl, null);
  assert.equal(entries[1].fullFilename, null);

  assert.equal(entries[2].hasFull, true);
  assert.equal(entries[2].fullFilename, 'casematch.JPG');
});

test('buildR2PublicUrl encodes nested segments and strips query/hash', () => {
  assert.equal(
    buildR2PublicUrl(
      'https://peachyfang.muxiaokong.com/api/photos?foo=1#bar',
      'emoticons.peachyfang.muxiaokong.com',
      'cute/hello world.png'
    ),
    'https://emoticons.peachyfang.muxiaokong.com/cute/hello%20world.png'
  );
});
