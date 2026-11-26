import assert from 'node:assert/strict';
import { createProject, sequenceClip } from '../engine/project.js';
import { run } from '../engine/commands.js';
import { addRect, addCaption, addImage, splitAt, ToolError } from '../tools/clips.js';
import { DEFAULTS } from '../tools/defaults.js';

let passed = 0;
function t(name, fn) { fn(); passed++; console.log('ok ' + name); }

const seqEntry = { sha256: 'aa', name: 'seq', size: 1, type: 'image/webp', dimensions: [100, 50], frameCount: 10 };
const stillEntry = { sha256: 'bb', name: 'still', size: 1, type: 'image/png', dimensions: [20, 10], frameCount: 1 };
const animEntry = { ...stillEntry, sha256: 'cc', frameCount: 3 };

function empty() { return createProject({ width: 100, height: 50, fps: [30, 1] }); } // tickRate 3000
function withSeq() {
  let p = run(empty(), { type: 'addMedia', entry: seqEntry }).project;
  const frames = Array.from({ length: 10 }, (_, i) => ({ sourceFrame: i, durationTicks: 100 }));
  return run(p, { type: 'addClip', clip: sequenceClip({ mediaHash: 'aa', frames }) }).project; // 0..1000
}

t('addRect on empty project uses default duration', () => {
  const p = empty();
  const out = run(p, addRect(p, { tick: 0 }));
  const c = out.project.clips[0];
  assert.equal(c.kind, 'rect');
  assert.equal(c.duration, DEFAULTS.durationMs * 3); // 3000 ticks/s
  assert.equal(c.width, DEFAULTS.rect.width);
});

t('addRect inside the project spans to the end', () => {
  const p = withSeq();
  const out = run(p, addRect(p, { tick: 400 }));
  const c = out.project.clips[1];
  assert.equal(c.start, 400);
  assert.equal(c.duration, 600);
});

t('addRect after the end uses default duration', () => {
  const p = withSeq();
  const c = run(p, addRect(p, { tick: 1000 })).project.clips[1];
  assert.equal(c.duration, 6000);
});

t('explicit duration and bad params', () => {
  const p = withSeq();
  assert.equal(run(p, addRect(p, { tick: 0, duration: 77 })).project.clips[1].duration, 77);
  assert.throws(() => addRect(p, { tick: 1.5 }), ToolError);
  assert.throws(() => addRect(p, { tick: -1 }), ToolError);
  assert.throws(() => addRect(p, { duration: 0 }), ToolError);
  assert.throws(() => addRect(p, { width: 0 }), ToolError);
});

t('addCaption defaults: bottom-left, valid, outline copied not shared', () => {
  const p = withSeq();
  const c = run(p, addCaption(p, { tick: 0, text: 'hi' })).project.clips[1];
  assert.equal(c.kind, 'text');
  assert.equal(c.text, 'hi');
  assert.equal(c.x, DEFAULTS.caption.margin);
  assert.equal(c.y, 50 - DEFAULTS.caption.margin - Math.round(DEFAULTS.caption.fontSize * 1.2));
  assert.notEqual(c.outline, DEFAULTS.caption.outline);
  assert.deepEqual(c.outline, DEFAULTS.caption.outline);
});

t('addCaption overrides, including outline:null', () => {
  const p = withSeq();
  const c = run(p, addCaption(p, { x: 5, y: 6, outline: null, fontSize: 20 })).project.clips[1];
  assert.equal(c.x, 5); assert.equal(c.y, 6);
  assert.equal(c.outline, null);
  assert.equal(c.fontSize, 20);
});

t('addImage: batch adds media and clip, centred', () => {
  const p = withSeq();
  const out = run(p, addImage(p, { entry: stillEntry, tick: 100 }));
  assert.ok(out.project.media.some((m) => m.sha256 === 'bb'));
  const c = out.project.clips[1];
  assert.equal(c.kind, 'image');
  assert.equal(c.mediaHash, 'bb');
  assert.equal(c.x, 40); assert.equal(c.y, 20);
  assert.equal(out.result[1], c.id);
  assert.equal(c.duration, 900);
});

t('addImage rejects animated media and missing entry', () => {
  const p = withSeq();
  assert.throws(() => addImage(p, { entry: animEntry }), ToolError);
  assert.throws(() => addImage(p, {}), ToolError);
});

t('addImage is idempotent on media when added twice', () => {
  let p = withSeq();
  p = run(p, addImage(p, { entry: stillEntry })).project;
  p = run(p, addImage(p, { entry: stillEntry, tick: 500 })).project;
  assert.equal(p.media.filter((m) => m.sha256 === 'bb').length, 1);
  assert.equal(p.clips.length, 3);
});

t('splitAt splits the named clip', () => {
  let p = withSeq();
  p = run(p, addRect(p, { tick: 200, duration: 300 })).project;
  const rectId = p.clips[1].id;
  const cmd = splitAt(p, { tick: 300, id: rectId });
  assert.deepEqual(cmd, { type: 'splitClip', id: rectId, at: 300 });
  assert.equal(run(p, cmd).project.clips.length, 3);
});

t('splitAt boundaries and errors', () => {
  const p = withSeq();
  const id = p.clips[0].id;
  assert.deepEqual(splitAt(p, { tick: 500, id }), { type: 'splitClip', id, at: 500 });
  assert.throws(() => splitAt(p, { tick: 0, id }), ToolError);
  assert.throws(() => splitAt(p, { tick: 1000, id }), ToolError);
  assert.throws(() => splitAt(p, { tick: 500, id: 'nope' }), ToolError);
  assert.throws(() => splitAt(p, { tick: 500 }), ToolError);
  assert.throws(() => splitAt(p, {}), ToolError);
});

console.log(`${passed} passed`);
