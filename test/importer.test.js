import assert from 'node:assert/strict';
import { chooseFps, fitsGrid, cleanDurations, importSettings, sequenceClipFor, projectFromImport } from '../engine/importer.js';

const rep = (us, n) => Array(n).fill(us);
const H = 'a'.repeat(64);
const entry = (n, dims = [400, 200]) => ({ sha256: H, name: 'x.webp', size: 1, type: 'image/webp', dimensions: dims, frameCount: n });
let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok', name); };

t('popular rates', () => {
  assert.deepEqual(chooseFps(rep(100000, 5)), { fps: [10, 1], source: 'popular' });
  assert.deepEqual(chooseFps(rep(40000, 5)), { fps: [25, 1], source: 'popular' });
  assert.deepEqual(chooseFps([...rep(33000, 20), ...rep(34000, 10)]), { fps: [30, 1], source: 'popular' });
  assert.deepEqual(chooseFps(rep(17000, 5)), { fps: [60, 1], source: 'popular' });
});
t('29.97 vs 30: 30 wins by popularity', () => {
  assert.deepEqual(chooseFps(rep(33367, 10)).fps, [30, 1]);
});
t('measured, gcd, fallback', () => {
  assert.deepEqual(chooseFps(rep(16000, 5)), { fps: [125, 2], source: 'measured' });
  assert.deepEqual(chooseFps(rep(70000, 5)), { fps: [100, 7], source: 'measured' });
  assert.deepEqual(chooseFps([30000, 40000, 50000, 30000]), { fps: [100, 1], source: 'gcd' });
  assert.deepEqual(chooseFps([30000, 40000, 50000, 30000], { useGcd: false }), { fps: [1000, 1], source: 'fallback' });
  assert.deepEqual(chooseFps([]), { fps: [1000, 1], source: 'fallback' });
  assert.deepEqual(chooseFps([30000, 40000, 50000], { useGcd: false, fallback: [100, 1] }).fps, [100, 1]);
});
t('held frame does not spoil the guess', () => {
  const d = [...rep(40000, 10), 2000000];          // one 2 s hold among 25 fps frames
  assert.deepEqual(chooseFps(d).fps, [25, 1]);
});
t('fitsGrid', () => {
  assert.ok(fitsGrid([40000, 80000, 120000], [25, 1]));
  assert.ok(!fitsGrid([40000, 50000], [25, 1]));
});
t('cleanDurations', () => {
  assert.deepEqual(cleanDurations([null, 0, NaN, 5000], 4), [100000, 100000, 100000, 5000]);
  assert.throws(() => cleanDurations([1, 2], 3), RangeError);
});
t('importSettings', () => {
  assert.deepEqual(importSettings(entry(3), rep(40000, 3)),
    { width: 400, height: 200, fps: [25, 1], fpsSource: 'popular' });
});
t('sequenceClipFor', () => {
  const clip = sequenceClipFor(entry(3), [40000, 40000, 60000], 1000);
  assert.equal(clip.mediaHash, H);
  assert.deepEqual(clip.frames, [
    { sourceFrame: 0, durationTicks: 40 }, { sourceFrame: 1, durationTicks: 40 }, { sourceFrame: 2, durationTicks: 60 }]);
  assert.equal(clip.id, undefined);
});
t('projectFromImport', () => {
  const { project, clipId, fpsSource } = projectFromImport(entry(3), [40000, 40000, 60000]);
  assert.equal(fpsSource, 'gcd');
  assert.deepEqual(project.settings.fps, [50, 1]);
  assert.match(clipId, /^c\d+$/);
  assert.equal(project.clips.length, 1);
  assert.equal(project.clips[0].id, clipId);
  assert.equal(project.media.length, 1);
  assert.deepEqual([project.settings.width, project.settings.height], [400, 200]);
  assert.equal(project.settings.tickRate, 1000);
});
t('projectFromImport at 30 fps uses a 3000 tickRate', () => {
  const { project } = projectFromImport(entry(2), rep(33333, 2));
  assert.deepEqual(project.settings.fps, [30, 1]);
  assert.equal(project.settings.tickRate, 3000);
  assert.equal(project.clips[0].frames[0].durationTicks, 100);
});
console.log(`${n} passed`);
