import assert from 'node:assert/strict';
import { createProject, sequenceClip, rectClip, addClip } from '../engine/project.js';
import { run } from '../engine/commands.js';
import { moveLayer, ToolError } from '../tools/clips.js';

let passed = 0;
function t(name, fn) { fn(); passed++; console.log('ok ' + name); }

function proj() {
  let p = createProject({ width: 100, height: 50, fps: [10, 1] });
  p = { ...p, media: [{ sha256: 'A', name: 'a', size: 1, type: 'image/webp', dimensions: [100, 50], frameCount: 2 }] };
  p = addClip(p, sequenceClip({ mediaHash: 'A', frames: [{ sourceFrame: 0, durationTicks: 100 }] })).project; // c1
  for (let i = 0; i < 3; i++) p = addClip(p, rectClip({ duration: 100, width: 5, height: 5 })).project;       // c2 c3 c4
  return p;
}
const order = p => p.clips.map(c => c.id).join(',');
const throwsTool = fn => assert.throws(fn, e => e instanceof ToolError);

t('raise swaps with the clip above', () => {
  const p = proj();
  assert.equal(order(run(p, moveLayer(p, { id: 'c2', dir: 'raise' })).project), 'c1,c3,c2,c4');
});

t('lower swaps with the clip below', () => {
  const p = proj();
  assert.equal(order(run(p, moveLayer(p, { id: 'c4', dir: 'lower' })).project), 'c1,c2,c4,c3');
});

t('raise on the topmost layer throws', () => {
  throwsTool(() => moveLayer(proj(), { id: 'c4', dir: 'raise' }));
});

t('lower is refused beneath the sequence', () => {
  throwsTool(() => moveLayer(proj(), { id: 'c2', dir: 'lower' }));
});

t('sequence, unknown id and bad dir throw', () => {
  throwsTool(() => moveLayer(proj(), { id: 'c1', dir: 'raise' }));
  throwsTool(() => moveLayer(proj(), { id: 'nope', dir: 'raise' }));
  throwsTool(() => moveLayer(proj(), { id: 'c2', dir: 'up' }));
});

console.log(`${passed} passed`);
