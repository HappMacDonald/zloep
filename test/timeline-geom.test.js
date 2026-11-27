import assert from 'node:assert/strict';
import { createProject, sequenceClip, rectClip, textClip, imageClip, addClip } from '../engine/project.js';
import { fitView, tickToFrac, fracToTick, barRect, timelineRows, rulerMarks, fmtMs } from '../gui/timeline-geom.js';

let passed = 0;
function t(name, fn) { fn(); passed++; console.log('ok ' + name); }

const media = (sha256, name, frameCount) =>
  ({ sha256, name, size: 1, type: 'image/webp', dimensions: [100, 50], frameCount });

function proj() {
  let p = createProject({ width: 100, height: 50, fps: [10, 1] });   // tickRate 1000
  p = { ...p, media: [media('A', 'ball.webp', 5), media('B', 'logo.png', 1)] };
  const frames = Array.from({ length: 5 }, (_, i) => ({ sourceFrame: i, durationTicks: 200 }));
  p = addClip(p, sequenceClip({ mediaHash: 'A', frames })).project;                       // c1, 0..1000
  p = addClip(p, rectClip({ start: 250, duration: 500, width: 10, height: 10 })).project; // c2
  p = addClip(p, textClip({ start: 0, duration: 100, text: 'Hello\nworld' })).project;    // c3
  p = addClip(p, imageClip({ mediaHash: 'B', start: 500, duration: 100 })).project;       // c4
  return p;
}

t('fitView covers the project, minimum 1 tick', () => {
  assert.deepEqual(fitView(createProject({ width: 10, height: 10 })), { from: 0, to: 1 });
  assert.deepEqual(fitView(proj()), { from: 0, to: 1000 });
});

t('fitView adds headroom beyond the project end', () => {
  assert.deepEqual(fitView(proj(), 0.1), { from: 0, to: 1100 });
  assert.deepEqual(fitView(createProject({ width: 10, height: 10 }), 0.1), { from: 0, to: 1 });
});

t('tickToFrac / fracToTick are inverse and unclamped', () => {
  const v = { from: 0, to: 1000 };
  assert.equal(tickToFrac(v, 250), 0.25);
  assert.equal(tickToFrac(v, 2000), 2);
  assert.equal(fracToTick(v, 0.25), 250);
  assert.equal(fracToTick(v, -0.1), -100);
  const w = { from: 100, to: 300 };
  assert.equal(tickToFrac(w, 200), 0.5);
  assert.equal(fracToTick(w, 0.5), 200);
});

t('barRect gives fractions of the view', () => {
  const p = proj();
  assert.deepEqual(barRect({ from: 0, to: 1000 }, p.clips[1]), { left: 0.25, width: 0.5 });
  assert.deepEqual(barRect({ from: 0, to: 1000 }, p.clips[0]), { left: 0, width: 1 });
});

t('timelineRows: topmost layer first, sequence last, labels from media/text', () => {
  const rows = timelineRows(proj());
  assert.deepEqual(rows.map(r => r.id), ['c4', 'c3', 'c2', 'c1']);
  assert.deepEqual(rows.map(r => r.kind), ['image', 'text', 'rect', 'sequence']);
  assert.deepEqual(rows.map(r => r.label), ['logo.png', 'Hello', '', 'ball.webp']);
  assert.deepEqual([rows[0].start, rows[0].end, rows[3].start, rows[3].end], [500, 600, 0, 1000]);
});

t('timelineRows label edge cases: truncation, empty text, unknown media', () => {
  const p = proj();
  const extra = [
    { id: 'x1', kind: 'text', text: 'x'.repeat(40), start: 0, duration: 10 },
    { id: 'x2', kind: 'text', text: '', start: 0, duration: 10 },
    { id: 'x3', kind: 'image', mediaHash: 'ZZ', start: 0, duration: 10 },
  ];
  const rows = timelineRows({ ...p, clips: [...p.clips, ...extra] });
  const by = Object.fromEntries(rows.map(r => [r.id, r.label]));
  assert.equal(by.x1.length, 24);
  assert.ok(by.x1.endsWith('…'));
  assert.equal(by.x2, '(empty)');
  assert.equal(by.x3, '');
});

t('rulerMarks picks a nice step and formats labels', () => {
  const s = proj().settings;
  const marks = rulerMarks(s, { from: 0, to: 1000 });
  assert.deepEqual(marks.map(m => m.tick), [0, 200, 400, 600, 800, 1000]);
  assert.deepEqual(marks.map(m => m.label), ['0', '200ms', '400ms', '600ms', '800ms', '1s']);
  assert.equal(marks[5].frac, 1);
  assert.equal(fmtMs(1500), '1.5s');
});

t('rulerMarks goes coarser for long spans and survives a degenerate view', () => {
  const s = proj().settings;
  const long = rulerMarks(s, { from: 0, to: 10000 });
  assert.deepEqual(long.map(m => m.tick), [0, 2000, 4000, 6000, 8000, 10000]);
  assert.equal(long[5].label, '10s');
  const tiny = rulerMarks(s, { from: 0, to: 1 });
  assert.deepEqual(tiny.map(m => m.tick), [0, 1]);
});

t('rulerMarks: a window bounds the marks and keeps fractions relative to the full view', () => {
  const s = { tickRate: 1000, dilation: [1, 1] }, view = { from: 0, to: 100000 };
  const marks = rulerMarks(s, view, 10, { from: 50000, to: 51000 });
  assert.ok(marks.length > 0 && marks.length <= 10);
  assert.equal(marks[0].tick, 50000);
  assert.equal(marks[0].frac, 0.5);
  assert.ok(marks.every(m => m.tick >= 50000 && m.tick <= 51000));
  const edge = rulerMarks(s, view, 10, { from: -1000, to: 1000 });   // window past the left edge
  assert.equal(edge[0].tick, 0);
  assert.ok(edge.every(m => m.tick >= 0 && m.tick <= 1000));
});

console.log(`${passed} passed`);
