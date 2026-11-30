import assert from 'node:assert/strict';
import { createProject, sequenceClip, rectClip, validateProject } from '../engine/project.js';
import { run } from '../engine/commands.js';
import { visualKey, frameKeyAt } from '../engine/changepoints.js';
import { planLayers, sequenceFrameAt } from '../engine/render.js';
import { splitEntryAt, clearSpan, removeSpan, absorbSpan, tableDuration } from '../engine/frametable.js';

let passed = 0;
function t(name, fn) { fn(); passed++; console.log('ok ' + name); }

const entry = (h, n) => ({ sha256: h, name: h, size: 1, type: 'image/webp', dimensions: [10, 10], frameCount: n });
const F = (s, d = 100) => ({ sourceFrame: s, durationTicks: d });
function proj(frames, extra = []) {
  let p = createProject({ width: 10, height: 10, fps: [30, 1] });
  p = run(p, { type: 'addMedia', entry: entry('aa', 4) }).project;
  p = run(p, { type: 'addClip', clip: sequenceClip({ mediaHash: 'aa', frames }) }).project;
  for (const c of extra) p = run(p, { type: 'addClip', clip: c }).project;
  return p;
}
const T4 = () => [F(0), F(1), F(2), F(3)];            // 400 ticks
const sf = (tb) => tb.map(f => f.sourceFrame);
const du = (tb) => tb.map(f => f.durationTicks);

// ---- validator ----
t('validator accepts blank holds and all-blank tables', () => {
  assert.deepEqual(validateProject(proj([F(0), F(null), F(1)])), { errors: [], warnings: [] });
  assert.deepEqual(validateProject(proj([F(null)])), { errors: [], warnings: [] });
});
t('validator rejects bad sourceFrame values', () => {
  const ok = proj([F(0)]);
  for (const bad of [undefined, -1, 1.5, 'x']) {
    const p = { ...ok, clips: [{ ...ok.clips[0], frames: [F(0), { sourceFrame: bad, durationTicks: 100 }] }] };
    assert.ok(validateProject(p).errors.length > 0, String(bad));
  }
});
t('out-of-range still warns; blank does not', () => {
  const ok = proj([F(0)]);
  const mk = (s) => ({ ...ok, clips: [{ ...ok.clips[0], frames: [F(s)] }] });
  assert.equal(validateProject(mk(9)).warnings.length, 1);
  assert.equal(validateProject(mk(null)).warnings.length, 0);
});
t('validator: at most one sequence, zero allowed', () => {
  const p = proj([F(0)]);
  const two = { ...p, clips: [...p.clips, { ...p.clips[0], id: 'c2' }] };
  assert.ok(validateProject(two).errors.some(m => /sequence/.test(m)));
  assert.equal(validateProject(createProject({ width: 10, height: 10 })).errors.length, 0);
});

// ---- keys, plan, render ----
t('visualKey: blank hold is null; frame key is blank without overlays', () => {
  const p = proj([F(0), F(null), F(1)]);
  const seq = p.clips[0];
  assert.match(visualKey(seq, 0), /^S\|aa\|0\|/);
  assert.equal(visualKey(seq, 100), null);
  assert.match(visualKey(seq, 200), /^S\|aa\|1\|/);
  assert.equal(frameKeyAt(p, 150), '');
});
t('visualKey: overlay still keys during a blank hold', () => {
  const p = proj([F(0), F(null), F(1)], [rectClip({ duration: 300, width: 2, height: 2 })]);
  assert.equal(frameKeyAt(p, 150), visualKey(p.clips[1], 150));
  assert.notEqual(frameKeyAt(p, 150), '');
});
t('sequenceFrameAt: -1 for blank and outside', () => {
  const seq = proj([F(0), F(null), F(1)]).clips[0];
  assert.deepEqual([0, 99, 100, 199, 200, 299, 300].map(r => sequenceFrameAt(seq, r)), [0, 0, -1, -1, 1, 1, -1]);
});
t('planLayers skips blank holds without flagging out-of-range', () => {
  const p = proj([F(0), F(null), F(1)]);
  const blank = planLayers(p, 150);
  assert.equal(blank.items.length, 0);
  assert.deepEqual(blank.outOfRange, []);
  assert.equal(planLayers(p, 50).items[0].index, 0);
  assert.equal(planLayers(p, 250).items[0].index, 1);
});

// ---- commands ----
t('setFrames accepts blank holds', () => {
  const p = proj([F(0), F(1)]);
  const q = run(p, { type: 'setFrames', id: 'c1', frames: [F(null, 50), F(1, 50)] }).project;
  assert.deepEqual(sf(q.clips[0].frames), [null, 1]);
});
t('rebindMedia clamp leaves blank holds alone', () => {
  const p = proj([F(null), F(3), F(0)]);
  const q = run(p, { type: 'rebindMedia', from: 'aa', entry: entry('bb', 2), outOfRange: 'clamp' }).project;
  assert.deepEqual(sf(q.clips[0].frames), [null, 1, 0]);
  const r = run(p, { type: 'rebindMedia', from: 'aa', entry: entry('bb', 2), outOfRange: 'flag' }).project;
  assert.deepEqual(sf(r.clips[0].frames), [null, 3, 0]);
});

// ---- frametable spans ----
t('splitEntryAt', () => {
  const tb = [F(0), F(null)];
  const s = splitEntryAt(tb, 150);
  assert.deepEqual(sf(s), [0, null, null]);
  assert.deepEqual(du(s), [100, 50, 50]);
  for (const at of [0, 100, 200]) assert.equal(splitEntryAt(tb, at), tb);
  for (const at of [-1, 201, 1.5]) assert.throws(() => splitEntryAt(tb, at), RangeError);
  assert.deepEqual(du(tb), [100, 100]);          // input untouched
});
t('clearSpan: the span becomes ONE blank hold (aligned and unaligned)', () => {
  const a = clearSpan(T4(), 100, 300);
  assert.deepEqual(sf(a), [0, null, 3]);
  assert.deepEqual(du(a), [100, 200, 100]);
  const b = clearSpan(T4(), 150, 250);
  assert.deepEqual(sf(b), [0, 1, null, 2, 3]);
  assert.deepEqual(du(b), [100, 50, 100, 50, 100]);
  assert.equal(tableDuration(b), 400);
});
t('removeSpan: aligned, unaligned, everything', () => {
  const a = removeSpan(T4(), 100, 300);
  assert.deepEqual(sf(a), [0, 3]); assert.equal(tableDuration(a), 200);
  const b = removeSpan(T4(), 150, 250);
  assert.deepEqual(sf(b), [0, 1, 2, 3]); assert.deepEqual(du(b), [100, 50, 50, 100]);
  assert.throws(() => removeSpan(T4(), 0, 400), RangeError);
});
t('absorbSpan: previous, next, unaligned, errors', () => {
  const p = absorbSpan(T4(), 100, 300);
  assert.deepEqual([sf(p), du(p)], [[0, 3], [300, 100]]);
  const n = absorbSpan(T4(), 100, 300, 'next');
  assert.deepEqual([sf(n), du(n)], [[0, 3], [100, 300]]);
  const u = absorbSpan(T4(), 150, 250);
  assert.deepEqual([sf(u), du(u)], [[0, 1, 2, 3], [100, 150, 50, 100]]);
  assert.equal(tableDuration(u), 400);
  assert.throws(() => absorbSpan(T4(), 0, 100), RangeError);
  assert.throws(() => absorbSpan(T4(), 300, 400, 'next'), RangeError);
  assert.throws(() => absorbSpan(T4(), 0, 400), RangeError);
  assert.throws(() => absorbSpan(T4(), 100, 200, 'sideways'), RangeError);
});
t('span arguments are validated', () => {
  for (const [a, b] of [[100, 100], [200, 100], [0.5, 100], [0, 401], [-1, 100]])
    assert.throws(() => clearSpan(T4(), a, b), RangeError, `${a}..${b}`);
});

console.log(`${passed} passed`);
