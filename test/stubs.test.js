import assert from 'node:assert/strict';
import { resolveUpload } from '../engine/stubs.js';

const m = (h, fc = 5, d = [10, 10]) => ({ sha256: h, name: h, size: 1, type: 'image/webp', dimensions: d, frameCount: fc });
const project = { media: [m('A'), m('B')] };
const have = new Set();
const hasFile = h => have.has(h);
let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok', name); };

t('ordinary upload', () => {
  assert.equal(resolveUpload(project, m('Z'), hasFile).kind, 'plain');
  assert.deepEqual(resolveUpload(project, m('A'), hasFile), { kind: 'offerBind', hash: 'A' });
});
t('targeted: match / other / mismatch', () => {
  assert.equal(resolveUpload(project, m('A'), hasFile, { targetHash: 'A' }).kind, 'satisfy');
  assert.deepEqual(resolveUpload(project, m('B'), hasFile, { targetHash: 'A' }), { kind: 'matchesOther', hash: 'B', target: 'A' });
  const r = resolveUpload(project, m('Z', 7, [20, 10]), hasFile, { targetHash: 'A' });
  assert.equal(r.kind, 'mismatch');
  assert.deepEqual(r.diff.frameCount, [5, 7]);
  assert.equal(r.diff.sameDims, false);
});
t('satisfied stubs are no longer stubs', () => {
  have.add('A');
  assert.equal(resolveUpload(project, m('A'), hasFile).kind, 'plain');
  assert.throws(() => resolveUpload(project, m('A'), hasFile, { targetHash: 'A' }));
});
console.log(`${n} passed`);
