import assert from 'node:assert/strict';
import { createProject, sequenceClip, rectClip, textClip, imageClip, addClip, clipEnd } from '../engine/project.js';
import { run } from '../engine/commands.js';
import { splitFrame, clearSpans, absorbSpans, removeSpans, normalizeSpans, timeMap } from '../tools/sequence.js';
import { ToolError, deleteClip, pruneOrphans } from '../tools/clips.js';

let passed = 0;
function t(name, fn) { fn(); passed++; console.log('ok ' + name); }

// ---- helpers (fps 10/1 -> tickRate 1000, so 1 tick = 1 ms; frames are 100 ticks) ----
const entry = (sha256, frameCount) =>
  ({ sha256, name: sha256 + '.webp', size: 1, type: 'image/webp', dimensions: [100, 50], frameCount });

function base({ n = 10, overlays = [], media = [] } = {}) {
  let p = createProject({ width: 100, height: 50, fps: [10, 1] });
  p = { ...p, media: [entry('A', n), ...media] };
  const frames = Array.from({ length: n }, (_, i) => ({ sourceFrame: i, durationTicks: 100 }));
  p = addClip(p, sequenceClip({ mediaHash: 'A', frames })).project; // c1
  for (const c of overlays) p = addClip(p, c).project;               // c2, c3, ...
  return p;
}
const rect = (a, b) => rectClip({ start: a, duration: b - a, width: 10, height: 10 });
const img = (hash, a, b) => imageClip({ mediaHash: hash, start: a, duration: b - a });
const seqOf = p => p.clips.find(c => c.kind === 'sequence');
const table = p => seqOf(p).frames.map(f => [f.sourceFrame, f.durationTicks]);
const spanOf = p => p.clips.map(c => [c.start, clipEnd(c)]);
const exec = (p, cmd) => run(p, cmd).project;
const throwsTool = (fn, re) =>
  assert.throws(fn, e => e instanceof ToolError && (!re || re.test(e.message)), `expected ToolError ${re ?? ''}`);

// ---- splitFrame (3) ----
t('splitFrame divides the containing entry', () => {
  const p = base();
  const q = exec(p, splitFrame(p, { tick: 150 }));
  assert.equal(seqOf(q).frames.length, 11);
  assert.deepEqual(table(q).slice(0, 4), [[0, 100], [1, 50], [1, 50], [2, 100]]);
  assert.equal(clipEnd(seqOf(q)), 1000);
});

t('splitFrame: boundary, outside and bad ticks throw ToolError', () => {
  const p = base();
  throwsTool(() => splitFrame(p, { tick: 200 }), /boundary/);
  throwsTool(() => splitFrame(p, { tick: 0 }), /boundary/);
  throwsTool(() => splitFrame(p, { tick: 1000 }), /boundary/);
  throwsTool(() => splitFrame(p, { tick: 1500 }), /outside/);
  throwsTool(() => splitFrame(p, { tick: 1.5 }), /integer/);
});

t('splitFrame without a sequence throws', () => {
  const empty = createProject({ width: 100, height: 50 });
  throwsTool(() => splitFrame(empty, { tick: 0 }), /no sequence/);
});

// ---- normalizeSpans / timeMap (3) ----
t('normalizeSpans sorts and merges overlapping and touching spans', () => {
  const input = [[500, 600], [100, 200], [150, 300], [300, 350]];
  assert.deepEqual(normalizeSpans(input), [[100, 350], [500, 600]]);
  assert.deepEqual(input[1], [100, 200]); // input untouched
});

t('normalizeSpans rejects bad input', () => {
  for (const bad of [[], 'x', [[1, 2, 3]], [[1.5, 2]], [[5, 5]], [[-1, 5]], [[7, 3]]]) {
    throwsTool(() => normalizeSpans(bad));
  }
});

t('timeMap subtracts the removed measure below t', () => {
  const m = timeMap([[100, 200], [500, 600]]);
  assert.deepEqual([50, 100, 150, 200, 300, 550, 600, 700].map(m),
                   [50, 100, 100, 100, 200, 400, 400, 500]);
});

// ---- clearSpans (8) ----
t('clearSpans turns entries into blank holds, length unchanged, overlays untouched', () => {
  const p = base({ overlays: [rect(0, 1000)] });
  const q = exec(p, clearSpans(p, { spans: [[200, 400]] }));
  assert.deepEqual(table(q).slice(0, 5), [[0, 100], [1, 100], [null, 100], [null, 100], [4, 100]]);
  assert.equal(seqOf(q).frames.length, 10);
  assert.equal(clipEnd(seqOf(q)), 1000);
  assert.deepEqual(q.clips[1], p.clips[1]);
});

t('clearSpans with an unaligned span splits entries at both ends', () => {
  const p = base();
  const q = exec(p, clearSpans(p, { spans: [[250, 450]] }));
  assert.equal(seqOf(q).frames.length, 12);
  assert.deepEqual(table(q).slice(0, 8),
    [[0, 100], [1, 100], [2, 50], [null, 50], [null, 100], [null, 50], [4, 50], [5, 100]]);
  assert.equal(clipEnd(seqOf(q)), 1000);
});

t('clearSpans handles several unsorted spans', () => {
  const p = base();
  const q = exec(p, clearSpans(p, { spans: [[600, 700], [100, 200]] }));
  assert.deepEqual(table(q).map(f => f[0]), [0, null, 2, 3, 4, 5, null, 7, 8, 9]);
});

t('clearSpans can clear everything and keeps the media', () => {
  const p = base();
  const q = exec(p, clearSpans(p, { spans: [[0, 1000]] }));
  assert.equal(seqOf(q).frames.length, 10);
  assert.ok(table(q).every(([s, d]) => s === null && d === 100));
  assert.deepEqual(q.media.map(m => m.sha256), ['A']);
});

t('clearSpans: nothing to do throws ToolError', () => {
  const p = base();
  throwsTool(() => clearSpans(p, { spans: [[2000, 3000]] }), /nothing to do/);
  throwsTool(() => clearSpans(p, { spans: [[2000, 3000]], follow: true }), /nothing to do/);
  const p2 = base({ overlays: [rect(0, 500)] });
  throwsTool(() => clearSpans(p2, { spans: [[2000, 3000]], follow: true }), /nothing to do/);
});

t('clearSpans+follow: removes, trims and splits overlays without shifting', () => {
  const p = base({ overlays: [
    rect(0, 1000),                                            // c2 contains the span -> split
    rect(350, 450),                                           // c3 inside -> removed
    textClip({ start: 400, duration: 400, text: 'x' }),       // c4 start overlaps -> [500,800)
    rect(100, 350),                                           // c5 end overlaps -> [100,300)
    rect(600, 700),                                           // c6 untouched
  ] });
  const q = exec(p, clearSpans(p, { spans: [[300, 500]], follow: true }));
  assert.deepEqual(spanOf(q), [[0, 1000], [0, 300], [500, 1000], [500, 800], [100, 300], [600, 700]]);
  assert.equal(q.clips[1].id, 'c2');
  assert.equal(q.clips[2].id, 'c7');
  assert.equal(q.clips[2].kind, 'rect');
  assert.equal(q.clips[3].id, 'c4');
  assert.equal(q.clips[3].text, 'x');
  assert.deepEqual(table(q).map(f => f[0]).slice(0, 6), [0, 1, 2, null, null, 5]);
});

t('clearSpans+follow: several spans split one overlay three ways, layer order kept', () => {
  const p = base({ overlays: [rect(0, 1000), rect(600, 900)] });
  const q = exec(p, clearSpans(p, { spans: [[100, 200], [400, 500]], follow: true }));
  assert.deepEqual(spanOf(q), [[0, 1000], [0, 100], [200, 400], [500, 1000], [600, 900]]);
  assert.equal(q.clips[1].id, 'c2');
  assert.equal(q.clips[4].id, 'c3');
  assert.equal(new Set(q.clips.map(c => c.id)).size, 5);
});

t('clearSpans+follow uses the raw span: overlays are cut even beyond the sequence', () => {
  const p = base({ overlays: [rect(800, 1400)] });
  const cmd = clearSpans(p, { spans: [[1200, 1300]], follow: true });
  assert.ok(!cmd.commands.some(c => c.type === 'setFrames'));
  assert.deepEqual(spanOf(exec(p, cmd)), [[0, 1000], [800, 1200], [1300, 1400]]);
  const q = exec(p, clearSpans(p, { spans: [[900, 1500]], follow: true }));
  assert.deepEqual(spanOf(q), [[0, 1000], [800, 900]]);
  assert.deepEqual(table(q).map(f => f[0]).slice(8), [8, null]);
});

// ---- prune interaction in span tools (2) ----
t('clearSpans+follow removing an image overlay prunes its media', () => {
  const p = base({ media: [entry('B', 1)], overlays: [img('B', 200, 300)] });
  const q = exec(p, clearSpans(p, { spans: [[100, 400]], follow: true }));
  assert.equal(q.clips.length, 1);
  assert.deepEqual(q.media.map(m => m.sha256), ['A']);
  assert.deepEqual(table(q).map(f => f[0]).slice(0, 5), [0, null, null, null, 4]);
});

t('clear-all with follow keeps the sequence media (all-blank sequence still references it)', () => {
  const p = base({ overlays: [rect(0, 1000)] });
  const q = exec(p, clearSpans(p, { spans: [[0, 1000]], follow: true }));
  assert.equal(q.clips.length, 1);
  assert.deepEqual(q.media.map(m => m.sha256), ['A']);
  assert.ok(table(q).every(([s]) => s === null));
});

// ---- absorbSpans (5) ----
t('absorbSpans into previous grows the previous hold', () => {
  const p = base();
  const q = exec(p, absorbSpans(p, { spans: [[200, 400]] }));
  assert.equal(seqOf(q).frames.length, 8);
  assert.deepEqual(table(q).slice(0, 4), [[0, 100], [1, 300], [4, 100], [5, 100]]);
  assert.equal(clipEnd(seqOf(q)), 1000);
});

t('absorbSpans into next grows the next hold', () => {
  const p = base();
  const q = exec(p, absorbSpans(p, { spans: [[200, 400]], into: 'next' }));
  assert.deepEqual(table(q).slice(0, 4), [[0, 100], [1, 100], [4, 300], [5, 100]]);
  assert.equal(clipEnd(seqOf(q)), 1000);
});

t('absorbSpans with an unaligned span splits then absorbs', () => {
  const p = base();
  const q = exec(p, absorbSpans(p, { spans: [[250, 450]] }));
  assert.equal(seqOf(q).frames.length, 9);
  assert.deepEqual(table(q).slice(0, 5), [[0, 100], [1, 100], [2, 250], [4, 50], [5, 100]]);
  assert.equal(clipEnd(seqOf(q)), 1000);
});

t('absorbSpans: no neighbour and bad `into` throw ToolError', () => {
  const p = base();
  throwsTool(() => absorbSpans(p, { spans: [[0, 100]] }));
  throwsTool(() => absorbSpans(p, { spans: [[900, 1000]], into: 'next' }));
  throwsTool(() => absorbSpans(p, { spans: [[200, 300]], into: 'x' }), /into/);
});

t('absorbSpans ignores follow and never touches overlays', () => {
  const p = base({ overlays: [rect(0, 1000)] });
  const cmd = absorbSpans(p, { spans: [[200, 400]], follow: true });
  assert.equal(cmd.commands.length, 1);
  assert.equal(cmd.commands[0].type, 'setFrames');
  assert.deepEqual(exec(p, cmd).clips[1], p.clips[1]);
});

// ---- removeSpans (5) ----
t('removeSpans closes up the table; overlays stay put without follow', () => {
  const p = base({ overlays: [rect(0, 1000)] });
  const q = exec(p, removeSpans(p, { spans: [[200, 400]] }));
  assert.equal(seqOf(q).frames.length, 8);
  assert.deepEqual(table(q).slice(0, 3), [[0, 100], [1, 100], [4, 100]]);
  assert.deepEqual(spanOf(q), [[0, 800], [0, 1000]]);
});

t('removeSpans+follow shifts, shrinks and removes overlays', () => {
  const p = base({ overlays: [rect(0, 1000), rect(100, 300), rect(250, 350), rect(500, 700)] });
  const q = exec(p, removeSpans(p, { spans: [[200, 400]], follow: true }));
  assert.deepEqual(spanOf(q), [[0, 800], [0, 800], [100, 200], [300, 500]]);
  assert.equal(q.clips.length, 4);
});

t('removeSpans+follow with several spans', () => {
  const p = base({ overlays: [rect(0, 1000), rect(150, 450)] });
  const q = exec(p, removeSpans(p, { spans: [[400, 500], [100, 200]], follow: true }));
  assert.deepEqual(table(q).map(f => f[0]), [0, 2, 3, 5, 6, 7, 8, 9]);
  assert.deepEqual(spanOf(q), [[0, 800], [0, 800], [100, 300]]);
});

t('removeSpans refuses to remove everything', () => {
  const p = base();
  throwsTool(() => removeSpans(p, { spans: [[0, 1000]] }));
  throwsTool(() => removeSpans(p, { spans: [[0, 2000]] }));
});

t('removeSpans+follow uses the raw span: outro overlays shift by the whole span', () => {
  const p = base({ overlays: [rect(1200, 1400)] });
  const q = exec(p, removeSpans(p, { spans: [[900, 1100]], follow: true }));
  assert.deepEqual(spanOf(q), [[0, 900], [1000, 1200]]);
});

// ---- deleteClip / pruneOrphans (3) ----
t('deleteClip prunes media only when the last user is gone', () => {
  const p = base({ media: [entry('B', 1)], overlays: [img('B', 0, 100), img('B', 200, 300), rect(0, 100)] });
  const noPrune = deleteClip(p, { id: 'c4' });
  assert.equal(noPrune.commands.length, 1);
  assert.deepEqual(exec(p, noPrune).media.map(m => m.sha256), ['A', 'B']);
  const q1 = exec(p, deleteClip(p, { id: 'c2' }));
  assert.deepEqual(q1.media.map(m => m.sha256), ['A', 'B']);
  const q2 = exec(q1, deleteClip(q1, { id: 'c3' }));
  assert.deepEqual(q2.media.map(m => m.sha256), ['A']);
});

t('deleteClip refuses the sequence and unknown ids', () => {
  const p = base();
  throwsTool(() => deleteClip(p, { id: 'c1' }), /sequence/);
  throwsTool(() => deleteClip(p, { id: 'nope' }), /no clip/);
});

t('pruneOrphans only removes media orphaned by the batch, not pre-existing orphans', () => {
  const p = base({ media: [entry('B', 1), entry('Z', 1)], overlays: [img('B', 0, 100)] });
  const cmds = pruneOrphans(p, [{ type: 'removeClip', id: 'c2' }]);
  assert.deepEqual(cmds, [{ type: 'removeClip', id: 'c2' }, { type: 'removeMedia', sha256: 'B' }]);
});

// ---- targets (8) ----
t('clearSpans targets an overlay: hole cut in that overlay only, sequence and others untouched', () => {
  const p = base({ overlays: [rect(200, 600), rect(100, 300)] });                 // c2, c3
  const q = exec(p, clearSpans(p, { spans: [[300, 400]], targets: ['c2'] }));
  assert.deepEqual(table(q), table(p));
  assert.deepEqual(spanOf(q), [[0, 1000], [200, 300], [400, 600], [100, 300]]);
  assert.equal(q.clips[1].id, 'c2');
});

t('clearSpans targets the sequence only: blanks the frames, overlays untouched even with follow', () => {
  const p = base({ overlays: [rect(200, 600)] });
  const q = exec(p, clearSpans(p, { spans: [[200, 400]], follow: true, targets: ['c1'] }));
  assert.ok(seqOf(q).frames.some(f => f.sourceFrame === null));
  assert.equal(clipEnd(seqOf(q)), 1000);
  assert.deepEqual(spanOf(q), [[0, 1000], [200, 600]]);
});

t('removeSpans targets an overlay: it shortens, the sequence and other overlays are untouched', () => {
  const p = base({ overlays: [rect(200, 600), rect(100, 300)] });
  const q = exec(p, removeSpans(p, { spans: [[300, 400]], targets: ['c2'] }));
  assert.deepEqual(table(q), table(p));
  assert.deepEqual(spanOf(q), [[0, 1000], [200, 500], [100, 300]]);
});

t('removeSpans on a target overlay starting inside the span pulls its start back', () => {
  const p = base({ overlays: [rect(200, 600)] });
  const q = exec(p, removeSpans(p, { spans: [[100, 300]], targets: ['c2'] }));
  assert.deepEqual(table(q), table(p));
  assert.deepEqual(spanOf(q)[1], [100, 400]);
});

t('removeSpans on a target overlay entirely after the span slides it left', () => {
  const p = base({ overlays: [rect(700, 900)] });
  const q = exec(p, removeSpans(p, { spans: [[200, 300]], targets: ['c2'] }));
  assert.deepEqual(spanOf(q)[1], [600, 800]);
});

t('removeSpans targets the sequence only: it shortens, overlays and its start are untouched even with follow', () => {
  const p = base({ overlays: [rect(500, 900)] });
  const q = exec(p, removeSpans(p, { spans: [[200, 400]], follow: true, targets: ['c1'] }));
  assert.deepEqual(spanOf(q), [[0, 800], [500, 900]]);
  assert.equal(seqOf(q).start, 0);
});

t('targets: unknown id, empty list and no-effect targets are ToolErrors', () => {
  const p = base({ overlays: [rect(100, 200)] });
  throwsTool(() => removeSpans(p, { spans: [[500, 600]], targets: ['c9'] }), /no clip/);
  throwsTool(() => removeSpans(p, { spans: [[500, 600]], targets: [] }), /nothing to do/);
  throwsTool(() => removeSpans(p, { spans: [[500, 600]], targets: ['c2'] }), /nothing to do/);
  throwsTool(() => clearSpans(p, { spans: [[500, 600]], targets: ['c2'] }), /nothing to do/);
});

t('removeSpans targeting an overlay that vanishes prunes its orphaned media', () => {
  const p = base({ media: [entry('B', 1)], overlays: [img('B', 200, 300)] });
  const q = exec(p, removeSpans(p, { spans: [[200, 300]], targets: ['c2'] }));
  assert.equal(q.clips.length, 1);
  assert.equal(q.media.some(m => m.sha256 === 'B'), false);
});

console.log(`${passed} passed`);
