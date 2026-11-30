import assert from 'node:assert/strict';
import { createProject } from '../engine/project.js';
import { tickAtMs, msForTick, stepTick, stepBoundary, sequenceBoundaries } from '../gui/clock.js';

let passed = 0;
function t(name, fn) { fn(); passed++; console.log('ok ' + name); }

const s = createProject({ width: 10, height: 10, fps: [10, 1] }).settings; // tickRate 1000

t('tickAtMs maps ms to ticks', () => {
  assert.equal(tickAtMs(s, 0, 1000), 0);
  assert.equal(tickAtMs(s, 250, 1000), 250);
  assert.equal(tickAtMs(s, 999, 1000), 999);
});

t('tickAtMs loops over the duration', () => {
  assert.equal(tickAtMs(s, 1000, 1000), 0);
  assert.equal(tickAtMs(s, 1250, 1000), 250);
  assert.equal(tickAtMs(s, 3999, 1000), 999);
});

t('tickAtMs clamps negative time and handles zero duration', () => {
  assert.equal(tickAtMs(s, -50, 1000), 0);
  assert.equal(tickAtMs(s, 500, 0), 0);
});

t('msForTick round-trips through tickAtMs at dilation 1', () => {
  for (const tk of [0, 1, 333, 999]) assert.equal(tickAtMs(s, msForTick(s, tk), 1000), tk);
  assert.equal(msForTick(s, -5), 0);
});

t('stepTick lands on the grid in both directions', () => {
  assert.equal(stepTick(103, 50, 1), 150);
  assert.equal(stepTick(100, 50, 1), 150);
  assert.equal(stepTick(103, 50, -1), 100);
  assert.equal(stepTick(100, 50, -1), 50);
  assert.equal(stepTick(20, 50, -1), 0);
  assert.equal(stepTick(0, 50, -1), 0);
});

t('stepBoundary forward goes strictly beyond the tick', () => {
  const b = [0, 10, 25, 40];
  assert.equal(stepBoundary(b, 0, 1), 10);
  assert.equal(stepBoundary(b, 10, 1), 25);
  assert.equal(stepBoundary(b, 12, 1), 25);
});

t('stepBoundary backward goes strictly before the tick', () => {
  const b = [0, 10, 25, 40];
  assert.equal(stepBoundary(b, 25, -1), 10);
  assert.equal(stepBoundary(b, 12, -1), 10);
  assert.equal(stepBoundary(b, 10, -1), 0);
});

t('stepBoundary returns null past either end', () => {
  const b = [0, 10, 25, 40];
  assert.equal(stepBoundary(b, 40, 1), null);
  assert.equal(stepBoundary(b, 0, -1), null);
});

t('stepBoundary on an empty list is null', () => {
  assert.equal(stepBoundary([], 5, 1), null);
  assert.equal(stepBoundary([], 5, -1), null);
});

t('sequenceBoundaries offsets the frame starts by seq.start and includes the end', () => {
  const p = { clips: [
    { id: 'c1', kind: 'sequence', start: 10, frames: [{ sourceFrame: 0, durationTicks: 5 }, { sourceFrame: null, durationTicks: 3 }] },
    { id: 'c2', kind: 'text', start: 0, duration: 4 },
  ] };
  assert.deepEqual(sequenceBoundaries(p), [10, 15, 18]);
});

t('sequenceBoundaries is empty without a sequence', () => {
  assert.deepEqual(sequenceBoundaries({ clips: [{ id: 'c2', kind: 'text', start: 0, duration: 4 }] }), []);
});

console.log(`${passed} passed`);
