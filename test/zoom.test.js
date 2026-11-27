import assert from 'node:assert/strict';
import { clampZoom, maxZoomFor, wheelZoom, anchoredScroll } from '../gui/zoom.js';

let passed = 0;
function t(name, fn) { fn(); passed++; console.log('ok ' + name); }

t('clampZoom stays within 1..max', () => {
  assert.equal(clampZoom(0.3, 10), 1);
  assert.equal(clampZoom(50, 10), 10);
  assert.equal(clampZoom(5, 10), 5);
  assert.equal(clampZoom(5, 0.5), 1);
});

t('maxZoomFor shows ~4 frames, floors at 1, caps at 256', () => {
  assert.equal(maxZoomFor(2000, 50), 10);
  assert.equal(maxZoomFor(100, 50), 1);
  assert.equal(maxZoomFor(1e9, 50), 256);
});

t('wheelZoom zooms in on wheel up, out on wheel down, with clamping', () => {
  assert.ok(Math.abs(wheelZoom(1, -100, 10) - Math.exp(0.2)) < 1e-12);
  assert.equal(wheelZoom(1, 100, 10), 1);
  assert.ok(wheelZoom(2, 100, 10) < 2 && wheelZoom(2, 100, 10) > 1);
  assert.equal(wheelZoom(9, -1000, 10), 10);
});

t('anchoredScroll keeps the anchor under the pointer, never negative', () => {
  assert.equal(anchoredScroll({ anchorFrac: 0.5, anchorPx: 300, zoom: 4, clientWidth: 1000 }), 1700);
  assert.equal(anchoredScroll({ anchorFrac: 0.01, anchorPx: 500, zoom: 4, clientWidth: 1000 }), 0);
});

console.log(`${passed} passed`);
