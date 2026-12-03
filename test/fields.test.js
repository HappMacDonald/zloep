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
  assert.deepEqual(FIELDS.rect.map(f => f.key), [ 'x', 'y', 'width', 'height', 'fill', 'alpha' ]);
  assert.deepEqual(FIELDS.text.map(f => f.key), ['text', 'x', 'y', 'fill', 'alpha', 'fontSize', 'fontWeight', 'fontFamily']);
  assert.deepEqual(FIELDS.image.map(f => f.key), ['x', 'y', 'alpha']);
  assert.equal(FIELDS.sequence, undefined);
});
t('parseField colour', () => {
  const spec = FIELDS.rect.find(s => s.key === 'fill');
  assert.deepEqual(parseField(spec, ' #F00 '), { ok: true, value: '#ff0000' });
  assert.deepEqual(parseField(spec, 'red'), { ok: false });
});
t('fill fields exist for rect and text only', () => {
  assert.ok(FIELDS.rect.some(s => s.key === 'fill' && s.type === 'color'));
  assert.ok(FIELDS.text.some(s => s.key === 'fill' && s.type === 'color'));
  assert.ok(!FIELDS.image.some(s => s.key === 'fill'));
});
const specOf = key => FIELDS.text.find(s => s.key === key);
t('parseField choice accepts only listed weights', () => {
  const spec = specOf('fontWeight');
  assert.deepEqual(parseField(spec, 'bold'), { ok: true, value: 'bold' });
  assert.deepEqual(parseField(spec, 700), { ok: true, value: '700' });
  assert.deepEqual(parseField(spec, 'heavy'), { ok: false });
});
t('parseField family trims and refuses empty', () => {
  const spec = specOf('fontFamily');
  assert.deepEqual(parseField(spec, '  Arial  '), { ok: true, value: 'Arial' });
  assert.deepEqual(parseField(spec, 'Arial, serif'), { ok: true, value: 'Arial, serif' });
  assert.deepEqual(parseField(spec, '   '), { ok: false });
});
t('parseField text keeps everything, even empty', () => {
  const spec = specOf('text');
  assert.deepEqual(parseField(spec, 'a\nb '), { ok: true, value: 'a\nb ' });
  assert.deepEqual(parseField(spec, ''), { ok: true, value: '' });
});
t('font size is an int >= 1 with a soft slider range', () => {
  const spec = specOf('fontSize');
  assert.equal(parseField(spec, ' 0 ').value, 1);
  assert.equal(parseField(spec, '48.6').value, 49);
  assert.deepEqual(spec.slider, { min: 8, max: 200, step: 1 });
});

console.log(`${n} passed`);
