import assert from 'node:assert/strict';
import { createSelection, createRange } from '../gui/selection.js';

let passed = 0;
function t(name, fn) { fn(); passed++; console.log('ok ' + name); }

const proj = ids => ({ clips: ids.map(id => ({ id })) });

t('starts empty; select changes id and notifies once', () => {
  const s = createSelection(); const seen = [];
  s.subscribe(id => seen.push(id));
  assert.equal(s.id, null);
  assert.equal(s.select('c2'), true);
  assert.equal(s.id, 'c2');
  assert.deepEqual(seen, ['c2']);
});

t('selecting the same id does not notify', () => {
  const s = createSelection(); let n = 0;
  s.select('c2'); s.subscribe(() => n++);
  assert.equal(s.select('c2'), false);
  assert.equal(n, 0);
});

t('clear deselects and notifies', () => {
  const s = createSelection(); const seen = [];
  s.select('c2'); s.subscribe(id => seen.push(id));
  assert.equal(s.clear(), true);
  assert.equal(s.id, null);
  assert.equal(s.clear(), false);
  assert.deepEqual(seen, [null]);
});

t('reconcile drops a selection whose clip is gone, keeps one that exists', () => {
  const s = createSelection(); const seen = [];
  s.select('c3'); s.subscribe(id => seen.push(id));
  assert.equal(s.reconcile(proj(['c1', 'c3'])), false);
  assert.equal(s.id, 'c3');
  assert.equal(s.reconcile(proj(['c1'])), true);
  assert.equal(s.id, null);
  assert.deepEqual(seen, [null]);
  assert.equal(s.reconcile(proj([])), false);
});

t('unsubscribe stops notifications', () => {
  const s = createSelection(); let n = 0;
  const off = s.subscribe(() => n++);
  s.select('a'); off(); s.select('b');
  assert.equal(n, 1);
});

t('range starts empty', () => {
  const r = createRange();
  assert.equal(r.value, null); assert.equal(r.anchor, null); assert.equal(r.head, null);
});

t('range set forward: anchor is from, head is to; notifies once', () => {
  const r = createRange(); const seen = [];
  r.subscribe(v => seen.push(v));
  assert.equal(r.set(10, 30), true);
  assert.deepEqual(r.value, { from: 10, to: 30, anchor: 10 });
  assert.equal(r.anchor, 10); assert.equal(r.head, 30);
  assert.equal(seen.length, 1);
});

t('range set backward: from < to, anchor is to, head is from', () => {
  const r = createRange();
  r.set(30, 10);
  assert.deepEqual(r.value, { from: 10, to: 30, anchor: 30 });
  assert.equal(r.anchor, 30); assert.equal(r.head, 10);
});

t('range set with equal ends clears (and notifies only if something was cleared)', () => {
  const r = createRange(); const seen = [];
  assert.equal(r.set(5, 5), false);
  r.set(10, 30); r.subscribe(v => seen.push(v));
  assert.equal(r.set(20, 20), true);
  assert.equal(r.value, null);
  assert.deepEqual(seen, [null]);
});

t('range rounds to integers and clamps negatives to 0', () => {
  const r = createRange();
  r.set(-3, 10.4);
  assert.deepEqual(r.value, { from: 0, to: 10, anchor: 0 });
});

t('range rejects non-finite ends', () => {
  const r = createRange();
  assert.throws(() => r.set(NaN, 5), RangeError);
  assert.throws(() => r.set(0, Infinity), RangeError);
  assert.equal(r.value, null);
});

t('range: an unchanged value does not notify; clear reports whether it cleared', () => {
  const r = createRange(); let n = 0;
  r.set(1, 5); r.subscribe(() => n++);
  assert.equal(r.set(1, 5), false);
  assert.equal(n, 0);
  assert.equal(r.clear(), true);
  assert.equal(r.clear(), false);
  assert.equal(n, 1);
});

t('range clamp shrinks, keeps the anchor inside, and clears when empty', () => {
  const r = createRange();
  r.set(10, 50);
  assert.equal(r.clamp(100), false);
  assert.equal(r.clamp(30), true);
  assert.deepEqual(r.value, { from: 10, to: 30, anchor: 10 });
  r.set(50, 10);
  r.clamp(30);
  assert.deepEqual(r.value, { from: 10, to: 30, anchor: 30 });
  assert.equal(r.clamp(10), true);
  assert.equal(r.value, null);
  assert.equal(r.clamp(5), false);
});

t('range unsubscribe stops notifications', () => {
  const r = createRange(); let n = 0;
  const off = r.subscribe(() => n++);
  r.set(1, 2); off(); r.set(3, 4);
  assert.equal(n, 1);
});

console.log(`${passed} passed`);
