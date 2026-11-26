import assert from 'node:assert/strict';
import { createSelection } from '../gui/selection.js';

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

console.log(`${passed} passed`);
