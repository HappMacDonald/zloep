import assert from 'node:assert/strict';
import { FIELDS, GROUPS, parseField, readField, patchFor } from '../gui/fields.js';
import { DEFAULTS } from '../tools/defaults.js';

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
const outline = () => GROUPS.text.find(g => g.key === 'outline');
const shadow = () => GROUPS.text.find(g => g.key === 'shadow');
const shadowSpec = key => shadow().fields.find(s => s.key === key);

t('caption groups: outline and shadow', () => {
  assert.deepEqual(GROUPS.text.map(g => g.key), ['outline', 'shadow']);
  assert.deepEqual(outline().fields.map(s => s.key), ['outline.color', 'outline.width']);
  assert.deepEqual(shadow().fields.map(s => s.key), ['shadow.color', 'shadow.blur', 'shadow.dx', 'shadow.dy']);
  assert.deepEqual(shadow().pad, { x: 'shadow.dx', y: 'shadow.dy' });
  assert.deepEqual(outline().on, DEFAULTS.outlineOn);
  assert.deepEqual(shadow().on, DEFAULTS.shadowOn);
  assert.ok([...outline().fields, ...shadow().fields].filter(s => s.type === 'color').every(s => s.alpha === true));
  assert.equal(GROUPS.rect, undefined);
});
t('readField reads flat and nested paths', () => {
  const clip = { x: 5, shadow: { color: '#000000', blur: 4, dx: 2, dy: -3 }, outline: null };
  assert.equal(readField(clip, FIELDS.rect[0]), 5);
  assert.equal(readField(clip, shadowSpec('shadow.dx')), 2);
  assert.equal(readField({ ...clip, shadow: null }, shadowSpec('shadow.dx')), undefined);
  assert.equal(readField(clip, outline().fields[1]), undefined);
});
t('patchFor: flat patch, or the whole group object, without touching the clip', () => {
  const clip = { x: 5, shadow: { color: '#000000', blur: 4, dx: 2, dy: 2 } };
  assert.deepEqual(patchFor(clip, FIELDS.rect[0], 9), { x: 9 });
  assert.deepEqual(patchFor(clip, shadowSpec('shadow.dx'), 7), { shadow: { color: '#000000', blur: 4, dx: 7, dy: 2 } });
  assert.equal(clip.shadow.dx, 2);
});
t('group fields parse: offsets are signed ints, blur is >= 0, outline width is a 0.1 float > 0', () => {
  assert.equal(parseField(shadowSpec('shadow.dx'), '-3.6').value, -4);
  assert.equal(parseField(shadowSpec('shadow.blur'), '-5').value, 0);
  const w = outline().fields[1];
  assert.equal(parseField(w, '2.34').value, 2.3);
  assert.equal(parseField(w, '7').value, 7);
  assert.equal(parseField(w, '0').value, 0.1);
  assert.equal(parseField(w, '0.04').value, 0.1);
  assert.equal(w.step, 0.1);
  assert.deepEqual(shadowSpec('shadow.blur').slider, { min: 0, max: 50, step: 1 });
});

console.log(`${n} passed`);
