import assert from 'node:assert/strict';
import { createCropMode } from '../gui/cropmode.js';

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok', name); };

t('starts inactive; set returns whether it changed', () => {
  const m = createCropMode();
  assert.equal(m.active, false);
  assert.equal(m.set(false), false);
  assert.equal(m.set(true), true);
  assert.equal(m.active, true);
  assert.equal(m.set(true), false);
});
t('subscribers fire on change only', () => {
  const m = createCropMode();
  let calls = 0;
  m.subscribe(() => { calls++; });
  m.set(false); m.set(true); m.set(true); m.set(false);
  assert.equal(calls, 2);
});
t('unsubscribe stops notifications', () => {
  const m = createCropMode();
  let calls = 0;
  const off = m.subscribe(() => { calls++; });
  off();
  m.set(true);
  assert.equal(calls, 0);
});

console.log(`${n} passed`);
