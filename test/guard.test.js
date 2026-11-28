import assert from 'node:assert/strict';
import { createGuard, gate } from '../gui/guard.js';

let passed = 0;
async function t(name, fn) { await fn(); passed++; console.log('ok', name); }
const tick = () => new Promise(r => setTimeout(r, 0));

await t('clean: runs synchronously, returns the value, errors propagate', () => {
  const g = createGuard({
    isDirty: () => false,
    confirm: () => { throw new Error('no dialog expected'); },
    discard: () => { throw new Error('no discard expected'); },
  });
  assert.equal(g.run(() => 42), 42);
  assert.throws(() => g.run(() => { throw new Error('boom'); }), /boom/);
});

await t('dirty + confirmed: blocked now, then discard and the action run in order', async () => {
  const log = []; let dirty = true;
  const g = createGuard({
    isDirty: () => dirty, confirm: async () => true,
    discard: () => { log.push('discard'); dirty = false; },
  });
  assert.equal(g.run(() => log.push('fn'), () => 'blocked'), 'blocked');
  assert.deepEqual(log, []);
  await tick();
  assert.deepEqual(log, ['discard', 'fn']);
  assert.equal(g.pending, false);
});

await t('dirty + declined: nothing runs, nothing is discarded', async () => {
  const log = [];
  const g = createGuard({ isDirty: () => true, confirm: async () => false, discard: () => log.push('discard') });
  g.run(() => log.push('fn'));
  await tick();
  assert.deepEqual(log, []);
  assert.equal(g.pending, false);
});

await t('a request while a dialog is pending is dropped (one dialog)', async () => {
  let calls = 0, release, ran = 0;
  const g = createGuard({
    isDirty: () => true, discard() {},
    confirm: () => { calls++; return new Promise(r => { release = r; }); },
  });
  g.run(() => ran++);
  assert.equal(g.run(() => ran++, () => 'b'), 'b');
  assert.equal(calls, 1);
  assert.equal(g.pending, true);
  release(true);
  await tick();
  assert.equal(ran, 1);
  assert.equal(g.pending, false);
});

await t('an error in the deferred action goes to onError', async () => {
  const errs = [];
  const g = createGuard({ isDirty: () => true, confirm: async () => true, discard() {}, onError: e => errs.push(e.message) });
  g.run(() => { throw new Error('late'); });
  await tick();
  assert.deepEqual(errs, ['late']);
});

await t('gate: guards listed methods, passes getters and unlisted methods, honours needs()', async () => {
  const target = { n: 1, get g() { return this.n + 1; }, a() { return 'a'; }, b(x) { return 'b' + x; }, c() { return 'c'; } };
  let dirty = false;
  const guard = createGuard({ isDirty: () => dirty, confirm: async () => false, discard() {} });
  const p = gate(target, guard, { a: { blocked: () => 'no' }, b: { needs: x => x > 0, blocked: () => 'nob' } });
  assert.equal(p.g, 2); assert.equal(p.a(), 'a'); assert.equal(p.b(1), 'b1');   // clean: all pass
  dirty = true;
  assert.equal(p.g, 2); assert.equal(p.c(), 'c');          // getter and unlisted method: untouched
  assert.equal(p.b(0), 'b0');                              // needs() false: not guarded
  assert.equal(p.a(), 'no'); assert.equal(p.b(1), 'nob'); // guarded: blocked values
  await tick();
});

await t('resume:false: Discard clears the draft but the action itself is dropped', async () => {
  const log = [];
  const g = createGuard({ isDirty: () => true, confirm: async () => true, discard: () => log.push('discard') });
  const target = { begin() { log.push('begin'); return 'live'; } };
  const p = gate(target, g, { begin: { blocked: () => 'inert', resume: false } });
  assert.equal(p.begin(), 'inert');
  await tick();
  assert.deepEqual(log, ['discard']);
});

console.log(`${passed} passed`);
