import assert from 'node:assert/strict';
import { frameOf, visibleAt, overlayBounds, boxPercent, clientToProject,
  overhangRange, bestSnap, moveBox, resizeBox, cropFromBox } from '../gui/stage-math.js';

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

t('overhangRange: may touch the frame, no further', () => {
  assert.deepEqual(overhangRange(100, 0, 1000, 50), { lo: -100, hi: 1000 });
});
t('overhangRange: never pulls back a box that starts beyond', () => {
  assert.deepEqual(overhangRange(100, 0, 1000, -150), { lo: -150, hi: 1000 });
  assert.deepEqual(overhangRange(100, 0, 1000, 1200), { lo: -100, hi: 1200 });
});
t('bestSnap: nearest within reach, inclusive, else null', () => {
  assert.deepEqual(bestSnap([{ d: 5, line: 1 }, { d: -2, line: 2 }, { d: 4, line: 3 }], 6), { d: -2, lines: [2] });
  assert.deepEqual(bestSnap([{ d: 6, line: 1 }], 6), { d: 6, lines: [1] });
  assert.equal(bestSnap([{ d: 7, line: 1 }], 6), null);
});
t('bestSnap: equal moves keep every line (for guides)', () => {
  assert.deepEqual(bestSnap([{ d: -2, line: 0 }, { d: -2, line: 1000 }, { d: 30, line: 500 }], 6),
    { d: -2, lines: [0, 1000] });
});

const F = { x: 0, y: 0, width: 1000, height: 1000 };
t('moveBox: free move rounds to integers', () => {
  const r = moveBox({ start: { x: 10, y: 20, width: 100, height: 50 }, dx: 3.4, dy: -2.6, frame: F, thr: 0, free: true });
  assert.deepEqual([r.x, r.y], [13, 17]);
});
t('moveBox: overhang clamp stops where the box only touches the frame', () => {
  const r = moveBox({ start: { x: 10, y: 20, width: 100, height: 50 }, dx: -5000, dy: 5000, frame: F, thr: 0, free: true });
  assert.deepEqual([r.x, r.y], [-100, 1000]);
});
t('moveBox: left snaps to frame left, with a guide', () => {
  const r = moveBox({ start: { x: 40, y: 500, width: 100, height: 50 }, dx: -37, dy: 0, frame: F, thr: 6 });
  assert.deepEqual([r.x, r.y], [0, 500]);
  assert.deepEqual(r.guides, { x: [0], y: [] });
});
t('moveBox: centre and right snap too', () => {
  const c = moveBox({ start: { x: 400, y: 300, width: 100, height: 50 }, dx: 52, dy: 0, frame: F, thr: 6 });
  assert.equal(c.x, 450);
  assert.deepEqual(c.guides.x, [500]);
  const r = moveBox({ start: { x: 800, y: 300, width: 100, height: 50 }, dx: 105, dy: 0, frame: F, thr: 6 });
  assert.equal(r.x, 900);
  assert.deepEqual(r.guides.x, [1000]);
});
t('moveBox: only matching features snap (left near frame right does not)', () => {
  const r = moveBox({ start: { x: 900, y: 300, width: 100, height: 50 }, dx: 95, dy: 0, frame: F, thr: 6 });
  assert.equal(r.x, 995);
  assert.deepEqual(r.guides.x, []);
});
t('moveBox: Shift locks to the dominant axis; the locked axis does not snap', () => {
  const r = moveBox({ start: { x: 100, y: 3, width: 50, height: 50 }, dx: 50, dy: 5, frame: F, thr: 6, shift: true });
  assert.deepEqual([r.x, r.y], [150, 3]);
  assert.deepEqual(r.guides.y, []);
  const v = moveBox({ start: { x: 3, y: 100, width: 50, height: 50 }, dx: 5, dy: 50, frame: F, thr: 6, shift: true });
  assert.deepEqual([v.x, v.y], [3, 150]);
});
t('moveBox: free (Alt) disables snapping', () => {
  const r = moveBox({ start: { x: 40, y: 500, width: 100, height: 50 }, dx: -37, dy: 0, frame: F, thr: 6, free: true });
  assert.equal(r.x, 3);
  assert.deepEqual(r.guides, { x: [], y: [] });
});
t('moveBox: snaps to the crop frame, not the canvas', () => {
  const crop = { x: 100, y: 100, width: 400, height: 300 };
  const r = moveBox({ start: { x: 110, y: 200, width: 50, height: 50 }, dx: -8, dy: 0, frame: crop, thr: 6 });
  assert.equal(r.x, 100);
  assert.deepEqual(r.guides.x, [100]);
});

const CV = { width: 1000, height: 1000 };
const S = { x: 100, y: 100, width: 200, height: 100 };
const rs = o => resizeBox({ start: S, frame: F, canvas: CV, thr: 6, dx: 0, dy: 0, ...o });
const box = r => [r.x, r.y, r.width, r.height];

t('resizeBox: the opposite edge stays put', () => {
  assert.deepEqual(box(rs({ handle: 'e', dx: 50, free: true })), [100, 100, 250, 100]);
  assert.deepEqual(box(rs({ handle: 'w', dx: -30, free: true })), [70, 100, 230, 100]);
  assert.deepEqual(box(rs({ handle: 'nw', dx: 20, dy: 10, free: true })), [120, 110, 180, 90]);
});
t('resizeBox: no flip, minimum 1 px', () => {
  assert.deepEqual(box(rs({ handle: 'e', dx: -500, free: true })), [100, 100, 1, 100]);
  assert.deepEqual(box(rs({ handle: 'w', dx: 500, free: true })), [299, 100, 1, 100]);
});
t('resizeBox: edges stop at -W and 2W', () => {
  assert.deepEqual(box(rs({ handle: 'e', dx: 5000, free: true })), [100, 100, 1900, 100]);
  assert.deepEqual(box(rs({ handle: 'w', dx: -5000, free: true })), [-1000, 100, 1300, 100]);
});
t('resizeBox: an edge already beyond the limit is never pulled back', () => {
  const start = { x: 100, y: 100, width: 2500, height: 100 };
  const r = o => resizeBox({ start, handle: 'e', frame: F, canvas: CV, thr: 0, dy: 0, free: true, ...o });
  assert.equal(r({ dx: 100 }).width, 2500);
  assert.equal(r({ dx: -100 }).width, 2400);
});
t('resizeBox: the moving edge snaps to any of the 3 frame lines', () => {
  const a = rs({ handle: 'e', dx: 697 });
  assert.equal(a.width, 900);
  assert.deepEqual(a.guides, { x: [1000], y: [] });
  const b = rs({ handle: 'e', dx: 197 });
  assert.equal(b.width, 400);
  assert.deepEqual(b.guides.x, [500]);
  const c = resizeBox({ start: { x: 400, y: 100, width: 200, height: 100 }, handle: 'w', dx: 98,
    frame: F, canvas: CV, thr: 6 });
  assert.deepEqual(box(c), [500, 100, 100, 100]);
  assert.deepEqual(c.guides.x, [500]);
});
t('resizeBox: free (Alt) disables snapping', () => {
  const r = rs({ handle: 'e', dx: 697, free: true });
  assert.equal(r.width, 897);
  assert.deepEqual(r.guides, { x: [], y: [] });
});
t('resizeBox: snaps to the crop frame lines', () => {
  const crop = { x: 100, y: 100, width: 400, height: 300 };
  const r = rs({ handle: 'e', dx: 198, frame: crop });
  assert.equal(r.width, 400);
  assert.deepEqual(r.guides.x, [500]);
});
t('resizeBox: Shift on a corner keeps the aspect, either axis may lead', () => {
  assert.deepEqual(box(rs({ handle: 'se', dx: 100, dy: 0, shift: true, free: true })), [100, 100, 300, 150]);
  assert.deepEqual(box(rs({ handle: 'se', dx: 0, dy: 100, shift: true, free: true })), [100, 100, 400, 200]);
});
t('resizeBox: aspect lock stays anchored to the opposite corner', () => {
  assert.deepEqual(box(rs({ handle: 'nw', dx: -50, dy: 0, shift: true, free: true })), [50, 75, 250, 125]);
});
t('resizeBox: Shift does nothing on a side handle', () => {
  assert.deepEqual(box(rs({ handle: 'e', dx: 50, shift: true, free: true })), [100, 100, 250, 100]);
});
t('resizeBox: aspect lock respects the limits of the following axis', () => {
  const start = { x: 100, y: 900, width: 200, height: 100 };
  const r = resizeBox({ start, handle: 'se', dx: 0, dy: 5000, frame: F, canvas: CV, thr: 6, shift: true, free: true });
  assert.deepEqual(box(r), [100, 900, 1900, 950]);
});
t('resizeBox: aspect lock never shrinks either side below 1 px', () => {
  assert.deepEqual(box(rs({ handle: 'se', dx: -5000, dy: 0, shift: true, free: true })), [100, 100, 2, 1]);
});
t('resizeBox: integer edges', () => {
  assert.deepEqual(box(rs({ handle: 'e', dx: 3.4, free: true })), [100, 100, 203, 100]);
});

t('moveBox with `inside` stays entirely within it (no overhang)', () => {
  const r = moveBox({ start: { x: 10, y: 10, width: 100, height: 50 }, dx: -50, dy: 5000, frame: F, thr: 0,
    free: true, inside: F });
  assert.deepEqual([r.x, r.y], [0, 950]);
});
t('resizeBox with `inside` stops at its edges', () => {
  assert.deepEqual(box(rs({ handle: 'e', dx: 5000, free: true, inside: F })), [100, 100, 900, 100]);
  assert.deepEqual(box(rs({ handle: 'w', dx: -5000, free: true, inside: F })), [0, 100, 300, 100]);
});
t('resizeBox aspect lock with `inside`: either axis may hit the wall first', () => {
  assert.deepEqual(box(rs({ handle: 'se', dx: 5000, dy: 0, shift: true, free: true, inside: F })), [100, 100, 900, 450]);
  assert.deepEqual(box(rs({ handle: 'se', dx: 0, dy: 5000, shift: true, free: true, inside: F })), [100, 100, 900, 450]);
});
t('cropFromBox: the full canvas becomes null', () => {
  assert.equal(cropFromBox({ x: 0, y: 0, width: 640, height: 360 }, 640, 360), null);
  assert.deepEqual(cropFromBox({ x: 0, y: 0, width: 600, height: 360 }, 640, 360), { x: 0, y: 0, width: 600, height: 360 });
});

console.log(`${n} passed`);
