import assert from 'node:assert/strict';
import { FIELDS, parseField } from '../gui/fields.js';

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok', name); };
const spec = (kind, key) => FIELDS[kind].find(f => f.key === key);

t('int fields round, trim, and never yield -0', () => {
  assert.equal(parseField(spec('rect', 'x'), '10.4').value, 10);
  assert.equal(parseField(spec('rect', 'x'), '10.5').value, 11);
  assert.equal(parseField(spec('rect', 'x'), ' 42 ').value, 42);
  assert.equal(parseField(spec('rect', 'x'), '-0.2').value, 0);
});
t('blank, garbage and non-finite input are rejected', () => {
  for (const s of ['', '   ', 'abc', 'Infinity', '1e999']) assert.equal(parseField(spec('rect', 'x'), s).ok, false);
});
t('negative positions are allowed (overhang)', () => {
  assert.equal(parseField(spec('text', 'y'), '-60').value, -60);
});
t('width and height clamp to at least 1', () => {
  assert.equal(parseField(spec('rect', 'width'), '0').value, 1);
  assert.equal(parseField(spec('rect', 'height'), '-5').value, 1);
});
t('alpha clamps to 0..1 and keeps fractions', () => {
  const a = spec('image', 'alpha');
  assert.equal(parseField(a, '1.5').value, 1);
  assert.equal(parseField(a, '-1').value, 0);
  assert.equal(parseField(a, '0.37').value, 0.37);
});
t('field table: rect has size, text and image do not; the sequence has none', () => {
  assert.deepEqual(FIELDS.rect.map(f => f.key), ['x', 'y', 'width', 'height', 'alpha']);
  assert.deepEqual(FIELDS.text.map(f => f.key), ['x', 'y', 'alpha']);
  assert.deepEqual(FIELDS.image.map(f => f.key), ['x', 'y', 'alpha']);
  assert.equal(FIELDS.sequence, undefined);
});

console.log(`${n} passed`);
