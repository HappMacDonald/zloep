import assert from 'node:assert/strict';
import { createProject, imageClip, validateProject, setFps } from '../engine/project.js';
import { run } from '../engine/commands.js';
import { planLayers } from '../engine/render.js';
import { clipBounds, referencedHashes, timelineBars, clipsAt } from '../engine/query.js';
import { changePoints, visualKey } from '../engine/changepoints.js';

const H = 'b'.repeat(64);
const media = (fc = 1) => ({ sha256: H, name: 'logo.png', size: 1, type: 'image/png', dimensions: [32, 16], frameCount: fc });
const base = (fc = 1) => run(createProject({ width: 100, height: 50 }), { type: 'addMedia', entry: media(fc) }).project;
const add = (p, o = {}) => run(p, { type: 'addClip', clip: imageClip({ mediaHash: H, start: 100, duration: 200, x: 4, y: 6, ...o }) });
let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok', name); };

t('constructor defaults', () => {
  assert.deepEqual(imageClip({ mediaHash: H, duration: 5 }),
    { kind: 'image', mediaHash: H, start: 0, duration: 5, x: 0, y: 0, alpha: 1 });
});
t('validation', () => {
  const { project, result: id } = add(base());
  assert.deepEqual(validateProject(project), { errors: [], warnings: [] });
  assert.equal(project.clips[0].id, id);
  assert.equal(validateProject(add(base(3)).project).warnings.length, 1);
  assert.throws(() => run(createProject({ width: 10, height: 10 }),
    { type: 'addClip', clip: imageClip({ mediaHash: H, duration: 5 }) }));          // unknown media
  assert.throws(() => add(base(), { duration: 0 }));
});
t('planLayers', () => {
  const { project } = add(base());
  assert.equal(planLayers(project, 99).items.length, 0);
  const at = planLayers(project, 100).items;
  assert.equal(at.length, 1);
  assert.deepEqual([at[0].type, at[0].hash, at[0].index], ['frame', H, 0]);
  assert.equal(planLayers(project, 299).items.length, 1);
  assert.equal(planLayers(project, 300).items.length, 0);      // end is exclusive
  assert.equal(planLayers(add(base(), { alpha: 0 }).project, 150).items.length, 0);
});
t('query', () => {
  const { project } = add(base());
  assert.deepEqual(clipBounds(project, project.clips[0]), { x: 4, y: 6, width: 32, height: 16 });
  assert.ok(referencedHashes(project).has(H));
  const [bar] = timelineBars(project);
  assert.deepEqual([bar.kind, bar.label, bar.start, bar.end], ['image', 'logo.png', 100, 300]);
  assert.equal(clipsAt(project, 150).length, 1);
});
t('setFps scales images exactly', () => {
  const { project } = add(base());
  const q = setFps(project, [7, 1]);                           // tickRate 3000 -> 21000, k = 7
  assert.deepEqual([q.clips[0].start, q.clips[0].duration], [700, 1400]);
  assert.equal(validateProject(q).errors.length, 0);
});
t('splitClip', () => {
  const { project, result: id } = add(base());
  const r = run(project, { type: 'splitClip', id, at: 200 });  // `at` assumed absolute; adjust if relative
  assert.equal(r.project.clips.length, 2);
  const [a, b] = r.project.clips;
  assert.deepEqual([a.start, a.duration, b.start, b.duration], [100, 100, 200, 100]);
});
t('removeMedia refuses while an image uses it', () => {
  const { project } = add(base());
  assert.throws(() => run(project, { type: 'removeMedia', sha256: H }));
});
t('changePoints include image start and end', () => {
  const { project } = add(base());
  assert.deepEqual(changePoints(project), [0, 100, 300]);
});
t('visualKey for images', () => {
  const a = { ...imageClip({ mediaHash: H, start: 100, duration: 200, x: 4, y: 6 }), id: 'c1' };
  assert.equal(visualKey(a, 99), null);
  assert.equal(visualKey(a, 100), visualKey(a, 299));
  assert.equal(visualKey(a, 300), null);
  assert.notEqual(visualKey(a, 150), visualKey({ ...a, x: 5 }, 150));
  assert.notEqual(visualKey(a, 150), visualKey({ ...a, mediaHash: 'c'.repeat(64) }, 150));
  assert.notEqual(visualKey(a, 150), visualKey({ ...a, alpha: 0.5 }, 150));
});
t('rebindMedia retargets image clips', () => {
  const { project } = add(base());
  const H2 = 'c'.repeat(64);
  const r = run(project, { type: 'rebindMedia', from: H, entry: { ...media(), sha256: H2, name: 'logo2.png' } });
  assert.equal(r.project.clips[0].mediaHash, H2);
  assert.deepEqual(r.project.media.map(m => m.sha256), [H2]);
  assert.equal(validateProject(r.project).errors.length, 0);
});
console.log(`${n} passed`);
