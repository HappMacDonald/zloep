import assert from 'node:assert/strict';
import { frameOf, visibleAt, overlayBounds, boxPercent, clientToProject } from '../gui/stage-math.js';

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok', name); };

t('frameOf: no crop = whole canvas', () => {
  assert.deepEqual(frameOf({ width: 640, height: 360, crop: null }), { x: 0, y: 0, width: 640, height: 360 });
});
t('frameOf: crop wins', () => {
  assert.deepEqual(frameOf({ width: 640, height: 360, crop: { x: 10, y: 20, width: 300, height: 200 } }),
    { x: 10, y: 20, width: 300, height: 200 });
});
t('visibleAt is half-open', () => {
  const c = { start: 100, duration: 50 };
  assert.equal(visibleAt(c, 99), false);
  assert.equal(visibleAt(c, 100), true);
  assert.equal(visibleAt(c, 149), true);
  assert.equal(visibleAt(c, 150), false);
});
t('overlayBounds: rect, image, text (anchor added), unknown', () => {
  const p = { media: [{ sha256: 'h', dimensions: [50, 40] }] };
  assert.deepEqual(overlayBounds(p, { kind: 'rect', x: 1, y: 2, width: 3, height: 4 }),
    { x: 1, y: 2, width: 3, height: 4 });
  assert.deepEqual(overlayBounds(p, { kind: 'image', mediaHash: 'h', x: 7, y: 8 }),
    { x: 7, y: 8, width: 50, height: 40 });
  assert.deepEqual(overlayBounds(p, { kind: 'text', x: 5, y: 6 }, () => ({ width: 80, height: 40 })),
    { x: 5, y: 6, width: 80, height: 40 });
  assert.equal(overlayBounds(p, { kind: 'image', mediaHash: 'nope', x: 0, y: 0 }), null);
  assert.equal(overlayBounds(p, { kind: 'text', x: 0, y: 0 }), null);   // no measureText
});
t('boxPercent', () => {
  assert.deepEqual(boxPercent({ x: 100, y: 50, width: 200, height: 100 }, 1000, 500),
    { left: 10, top: 10, width: 20, height: 20 });
});
t('boxPercent: overhang stays negative / beyond 100', () => {
  const r = boxPercent({ x: -100, y: 500, width: 100, height: 100 }, 1000, 500);
  assert.equal(r.left, -10);
  assert.equal(r.top, 100);
});
t('clientToProject: offset and scale', () => {
  const rect = { left: 10, top: 20, width: 500, height: 250 };
  assert.deepEqual(clientToProject(260, 145, rect, 1000, 500), { x: 500, y: 250 });
  assert.deepEqual(clientToProject(10, 20, rect, 1000, 500), { x: 0, y: 0 });
});
t('clientToProject: zoomed-in rect, and an empty rect', () => {
  assert.deepEqual(clientToProject(1000, 500, { left: 0, top: 0, width: 2000, height: 1000 }, 1000, 500),
    { x: 500, y: 250 });
  assert.equal(clientToProject(5, 5, { left: 0, top: 0, width: 0, height: 0 }, 1000, 500), null);
});

console.log(`${n} passed`);
