import assert from 'node:assert/strict';
import { pxToTicks, dragPatch } from '../gui/drag-math.js';

let passed = 0;
function t(name, fn) { fn(); passed++; console.log('ok ' + name); }

const on50 = tk => Math.round(tk / 50) * 50;

t('pxToTicks scales pixels to the view', () => {
  assert.equal(pxToTicks({ from: 0, to: 1000 }, 50, 500), 100);
  assert.equal(pxToTicks({ from: 0, to: 1000 }, -25, 500), -50);
});

t('move shifts and clamps to the bounds', () => {
  const o = { start: 100, duration: 200 };
  assert.deepEqual(dragPatch('move', o, 50), { start: 150, duration: 200 });
  assert.deepEqual(dragPatch('move', o, -500), { start: 0, duration: 200 });
  assert.deepEqual(dragPatch('move', o, 5000, { max: 1000 }), { start: 800, duration: 200 });
});

t('move snaps the resulting start unless snapping is off', () => {
  const o = { start: 17, duration: 100 };
  assert.deepEqual(dragPatch('move', o, 40, { snapTo: on50 }), { start: 50, duration: 100 });
  assert.deepEqual(dragPatch('move', o, 40), { start: 57, duration: 100 });
});

t('trim-start keeps the end fixed and respects limits', () => {
  const o = { start: 100, duration: 200 };
  assert.deepEqual(dragPatch('trim-start', o, 50), { start: 150, duration: 150 });
  assert.deepEqual(dragPatch('trim-start', o, 1000), { start: 299, duration: 1 });
  assert.deepEqual(dragPatch('trim-start', o, -500), { start: 0, duration: 300 });
});

t('trim-end keeps the start fixed and respects limits and snapping', () => {
  const o = { start: 100, duration: 200 };
  assert.deepEqual(dragPatch('trim-end', o, 100), { start: 100, duration: 300 });
  assert.deepEqual(dragPatch('trim-end', o, -1000), { start: 100, duration: 1 });
  assert.deepEqual(dragPatch('trim-end', o, 5000, { max: 1000 }), { start: 100, duration: 900 });
  assert.deepEqual(dragPatch('trim-end', o, 30, { snapTo: on50, minDuration: 50 }), { start: 100, duration: 250 });
});

t('unknown mode throws', () => {
  assert.throws(() => dragPatch('spin', { start: 0, duration: 10 }, 1));
});

console.log(`${passed} passed`);
