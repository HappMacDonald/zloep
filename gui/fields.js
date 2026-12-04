// Field spec table for the property panel's Controls tab, plus the pure parsing of typed values.
// type: 'int' (rounded) | 'alpha' (0..1 float) | 'color' (hex string, see colour.js)
//       | 'choice' (one of spec.options) | 'family' (trimmed, non-empty) | 'text' (any string, untouched).
// min/max clamp silently; unparseable input is rejected. spec.slider = {min,max,step} adds a slider that
// is only a soft range (the number field accepts anything within min/max). spec.alpha (colour only) adds an
// alpha slider that writes '#rrggbbaa'. spec.path = ['group','key'] makes a nested field (clip.group.key);
// readField / patchFor are the only places that know about it.
import { parseColour } from './colour.js';
import { DEFAULTS } from '../tools/defaults.js';

const int = (key, min = null, extra = {}) => ({ key, label: key, type: 'int', min, max: null, slider: null, ...extra });
const alpha = () => ({ key: 'alpha', label: 'alpha', type: 'alpha', min: 0, max: 1, slider: { min: 0, max: 1, step: 0.01 } });
const colour = (key, extra = {}) => ({ key, label: key, type: 'color', min: null, max: null, ...extra });
const float = (key, min, places, extra = {}) => ({ key, label: key, type: 'float', min, max: null, places, step: 10 ** -places, slider: null, ...extra });
const nested = (spec, group, key) => ({ ...spec, key: `${group}.${key}`, path: [group, key] });

const WEIGHTS = ['normal', 'bold', '100', '200', '300', '400', '500', '600', '700', '800', '900'];
const fontSize = () => int('fontSize', 1, { label: 'Font size', slider: { min: 8, max: 200, step: 1 } });
const fontWeight = () => ({ key: 'fontWeight', label: 'Font weight', type: 'choice', options: WEIGHTS, min: null, max: null });
const fontFamily = () => ({ key: 'fontFamily', label: 'Font family', type: 'family', min: null, max: null });
const text = () => ({ key: 'text', label: 'Caption text', type: 'text', min: null, max: null });

export const FIELDS = {
  rect: [int('x'), int('y'), int('width', 1), int('height', 1), colour('fill'), alpha()],
  text: [text(), int('x'), int('y'), colour('fill'), alpha(), fontSize(), fontWeight(), fontFamily()],
  image: [int('x'), int('y'), alpha()],
};

// Optional object fields (null = off). `on` is what switching the group on writes (copy it, don't share it).
// `pad` names the two specs that the 2D offset pad drives.
export const GROUPS = {
  text: [
    {
      key: 'outline', label: 'Outline', on: DEFAULTS.outlineOn,
      fields: [
        nested(colour('color', { label: 'Outline color', alpha: true }), 'outline', 'color'),
        nested(float('width', 0.1, 1, { label: 'Outline width', slider: { min: 0.1, max: 30, step: 0.1 } }), 'outline', 'width'),
      ],
    },
    {
      key: 'shadow', label: 'Shadow', on: DEFAULTS.shadowOn, pad: { x: 'shadow.dx', y: 'shadow.dy' },
      fields: [
        nested(colour('color', { label: 'Shadow color', alpha: true }), 'shadow', 'color'),
        nested(int('blur', 0, { label: 'Shadow blur', slider: { min: 0, max: 50, step: 1 } }), 'shadow', 'blur'),
        nested(int('dx', null, { label: 'Shadow dx' }), 'shadow', 'dx'),
        nested(int('dy', null, { label: 'Shadow dy' }), 'shadow', 'dy'),
      ],
    },
  ],
};

const pathOf = spec => spec.path ?? [spec.key];

// The value of a field on a clip; undefined when the field or its group is absent / null.
export function readField(clip, spec) {
  let v = clip;
  for (const k of pathOf(spec)) {
    if (v === null || v === undefined) return undefined;
    v = v[k];
  }
  return v;
}

// The patchClip patch for setting a field. patchClip is shallow, so a nested field returns the WHOLE group object.
export function patchFor(clip, spec, value) {
  const [a, b] = pathOf(spec);
  if (b === undefined) return { [a]: value };
  return { [a]: { ...clip[a], [b]: value } };
}

export function parseField(spec, value) {
  if (spec.type === 'color') return parseColour(value);
  if (spec.type === 'choice') {
    const s = String(value);
    return spec.options.includes(s) ? { ok: true, value: s } : { ok: false };
  }
  if (spec.type === 'family') {
    const s = String(value).trim();
    return s === '' ? { ok: false } : { ok: true, value: s };
  }
  if (spec.type === 'text') return { ok: true, value: String(value) };
  const s = String(value).trim();
  if (s === '') return { ok: false };
  const n = Number(s);
  if (!Number.isFinite(n)) return { ok: false };
  let v;
  if (spec.type === 'int') v = Math.round(n) + 0;                         // + 0 turns -0 into 0
  else if (spec.type === 'float') { const k = 10 ** spec.places; v = Math.round(n * k) / k + 0; }
  else v = n;
  if (spec.min !== null) v = Math.max(spec.min, v);
  if (spec.max !== null) v = Math.min(spec.max, v);
  return { ok: true, value: v };
}
