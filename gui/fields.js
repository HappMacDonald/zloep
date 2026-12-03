// Field spec table for the property panel's Controls tab, plus the pure parsing of typed values.
// type: 'int' (rounded) | 'alpha' (0..1 float) | 'color' (hex string, see colour.js)
//       | 'choice' (one of spec.options) | 'family' (trimmed, non-empty) | 'text' (any string, untouched).
// min/max clamp silently; unparseable input is rejected. spec.slider = {min,max,step} adds a slider that
// is only a soft range (the number field accepts anything within min/max).
import { parseColour } from './colour.js';

const int = (key, min = null, extra = {}) => ({ key, label: key, type: 'int', min, max: null, slider: null, ...extra });
const alpha = () => ({ key: 'alpha', label: 'alpha', type: 'alpha', min: 0, max: 1, slider: { min: 0, max: 1, step: 0.01 } });
const colour = key => ({ key, label: key, type: 'color', min: null, max: null });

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
  let v = spec.type === 'int' ? Math.round(n) + 0 : n;      // + 0 turns -0 into 0
  if (spec.min !== null) v = Math.max(spec.min, v);
  if (spec.max !== null) v = Math.min(spec.max, v);
  return { ok: true, value: v };
}
