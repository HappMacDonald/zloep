// Field spec table for the property panel's Controls tab, plus the pure parsing of typed values.
// type: 'int' (rounded) | 'alpha' (0..1 float) | 'color' (hex string, see colour.js).
// min/max clamp silently; unparseable input is rejected.
import { parseColour } from './colour.js';

const int = (key, min = null) => ({ key, label: key, type: 'int', min, max: null });
const alpha = () => ({ key: 'alpha', label: 'alpha', type: 'alpha', min: 0, max: 1 });
const colour = key => ({ key, label: key, type: 'color', min: null, max: null });

export const FIELDS = {
  rect: [int('x'), int('y'), int('width', 1), int('height', 1), colour('fill'), alpha()],
  text: [int('x'), int('y'), colour('fill'), alpha()],
  image: [int('x'), int('y'), alpha()],
};

export function parseField(spec, text) {
  if (spec.type === 'color') return parseColour(text);
  const s = String(text).trim();
  if (s === '') return { ok: false };
  const n = Number(s);
  if (!Number.isFinite(n)) return { ok: false };
  let v = spec.type === 'int' ? Math.round(n) + 0 : n;      // + 0 turns -0 into 0
  if (spec.min !== null) v = Math.max(spec.min, v);
  if (spec.max !== null) v = Math.min(spec.max, v);
  return { ok: true, value: v };
}
