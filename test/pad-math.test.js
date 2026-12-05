import assert from 'node:assert/strict';
import { padRange, padValue, valueToPad, haloPercent } from '../gui/pad-math.js';

let n = 0;
function t(name, fn) { fn(); n++; console.log('ok', name); }

const P = { size: 100, range: 40 };

t('padRange follows the font size, with a floor of 20', () => {
  assert.equal(padRange(100), 60);
  assert.equal(padRange(55), 33);
  assert.equal(padRange(32), 20);      // 0.6 * 32 = 19.2, below the floor
  assert.equal(padRange(10), 20);
  assert.equal(padRange(NaN), 20);
  assert.equal(padRange(undefined), 20);
});
t('centre is 0,0; edges are +-range; beyond the edge clamps', () => {
  assert.deepEqual(padValue({ ...P, px: 50, py: 50 }), { dx: 0, dy: 0 });
  assert.deepEqual(padValue({ ...P, px: 100, py: 0 }), { dx: 40, dy: -40 });
  assert.deepEqual(padValue({ ...P, px: 150, py: -30 }), { dx: 40, dy: -40 });
});
t('snaps to 0 near an axis; Alt (free) does not', () => {
  assert.deepEqual(padValue({ ...P, px: 52, py: 80 }), { dx: 0, dy: 24 });
  assert.equal(padValue({ ...P, px: 52, py: 80, free: true }).dx, 2);
  assert.equal(padValue({ ...P, px: 56, py: 50 }).dx, 5);          // outside the 4 px snap reach
});
t('Shift locks the axis that moved less to its start value', () => {
  const start = { px: 50, py: 50, dx: 0, dy: 0 };
  assert.deepEqual(padValue({ ...P, px: 90, py: 55, shift: true, start }), { dx: 32, dy: 0 });
  const s2 = { px: 50, py: 50, dx: 7, dy: 3 };
  assert.deepEqual(padValue({ ...P, px: 52, py: 90, shift: true, start: s2 }), { dx: 7, dy: 32 });
});
t('valueToPad and haloPercent', () => {
  assert.deepEqual(valueToPad({ dx: 0, dy: 0, range: 40 }), { x: 50, y: 50 });
  assert.deepEqual(valueToPad({ dx: 40, dy: -40, range: 40 }), { x: 100, y: 0 });
  assert.deepEqual(valueToPad({ dx: 100, dy: -100, range: 40 }), { x: 100, y: 0 });   // pinned
  assert.equal(haloPercent(10, 40), 25);
  assert.equal(haloPercent(-3, 40), 0);
});
t('value -> position -> value round-trips', () => {
  const pos = valueToPad({ dx: 10, dy: -20, range: 40 });          // { x: 62.5, y: 25 } on a 100 px pad
  assert.deepEqual(padValue({ ...P, px: pos.x, py: pos.y, free: true }), { dx: 10, dy: -20 });
});

console.log(`${n} passed`);
