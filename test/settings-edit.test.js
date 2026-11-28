import assert from 'node:assert/strict';
import { settingsView, settingsCommand } from '../gui/settings-edit.js';

let passed = 0;
const t = (name, fn) => { fn(); passed++; console.log('ok', name); };
const S = (over = {}) => ({
  width: 400, height: 200, fps: [20, 1], tickRate: 1000, crop: null, dilation: [1, 1],
  output: { loop: 0, minDelayMs: 15, keyframeInterval: 0 }, ...over,
});
const draftOf = (s, over = {}) => ({ ...settingsView(s), ...over });
const patchCmd = patch => ({ type: 'batch', commands: [{ type: 'setSettings', patch }] });

t('view hides tickRate and shows a null crop as the full canvas', () => {
  const v = settingsView(S());
  assert.equal('tickRate' in v, false);
  assert.deepEqual(v.crop, { x: 0, y: 0, width: 400, height: 200 });
  const c = { x: 10, y: 10, width: 100, height: 50 };
  assert.deepEqual(settingsView(S({ crop: c })).crop, c);
});

t('an unchanged draft gives no command', () => {
  assert.equal(settingsCommand(S(), draftOf(S())), null);
});

t('changing width leaves an untouched null crop alone', () => {
  assert.deepEqual(settingsCommand(S(), draftOf(S(), { width: 500 })), patchCmd({ width: 500 }));
});

t('an explicit crop change is patched', () => {
  const crop = { x: 4, y: 6, width: 100, height: 50 };
  assert.deepEqual(settingsCommand(S(), draftOf(S(), { crop })), patchCmd({ crop }));
});

t('a crop equal to the full canvas is stored as null', () => {
  const s = S({ crop: { x: 10, y: 10, width: 100, height: 50 } });
  assert.deepEqual(settingsCommand(s, draftOf(s, { crop: { x: 0, y: 0, width: 400, height: 200 } })), patchCmd({ crop: null }));
  assert.deepEqual(
    settingsCommand(S(), draftOf(S(), { width: 500, crop: { x: 0, y: 0, width: 500, height: 200 } })),
    patchCmd({ width: 500, crop: null }));
});

t('fps goes through setFps, first; the rest through one setSettings', () => {
  const out = { loop: 3, minDelayMs: 15, keyframeInterval: 0 };
  const c = settingsCommand(S(), draftOf(S(), { fps: [30, 1], output: out }));
  assert.equal(c.type, 'batch');
  assert.deepEqual(c.commands, [{ type: 'setFps', fps: [30, 1] }, { type: 'setSettings', patch: { output: out } }]);
});

t('unknown and missing keys are errors', () => {
  assert.throws(() => settingsCommand(S(), { ...draftOf(S()), tickRate: 2000 }), /tickRate/);
  const d = draftOf(S()); delete d.crop;
  assert.throws(() => settingsCommand(S(), d), /missing 'crop'/);
});

t('non-objects are errors', () => {
  for (const bad of [null, [], 'x', 5]) assert.throws(() => settingsCommand(S(), bad), /JSON object/);
});

console.log(`${passed} passed`);
