// Pure colour-string helpers for the Controls tab. Colours are stored as '#rrggbb' or '#rrggbbaa'
// (lowercase); '#rgb' / '#rgba' are accepted on input and expanded. Anything else (names, rgba())
// is "not hex": parseColour rejects it and splitColour returns null (the JSON tab can still hold it).
const HEX = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

export function parseColour(text) {
  const m = HEX.exec(String(text).trim());
  if (!m) return { ok: false };
  let d = m[1].toLowerCase();
  if (d.length <= 4) d = [...d].map(c => c + c).join('');
  if (d.length === 8 && d.endsWith('ff')) d = d.slice(0, 6);      // opaque alpha is never stored
  return { ok: true, value: '#' + d };
}

// '#rrggbbaa' -> { rgb: '#rrggbb', a: 0..1 }, or null when the value isn't a hex colour.
export function splitColour(value) {
  if (typeof value !== 'string') return null;
  const r = parseColour(value);
  if (!r.ok) return null;
  const d = r.value.slice(1);
  return { rgb: '#' + d.slice(0, 6), a: d.length === 8 ? parseInt(d.slice(6), 16) / 255 : 1 };
}

// rgb must be '#rrggbb' (lowercase). Alpha is quantised to a byte; 255 is written as plain 6 digits.
export function joinColour(rgb, a) {
  const byte = Math.round(Math.min(1, Math.max(0, a)) * 255);
  return byte === 255 ? rgb : rgb + byte.toString(16).padStart(2, '0');
}

// Change one component, keep the other. A non-hex base counts as opaque black for the missing part.
export const withRgb = (value, rgb) => joinColour(rgb, (splitColour(value) ?? { a: 1 }).a);
export const withAlpha = (value, a) => joinColour((splitColour(value) ?? { rgb: '#000000' }).rgb, a);

// What a canvas 2D context reports after fillStyle = <any CSS colour>: '#rrggbb' when opaque, otherwise
// 'rgba(r, g, b, a)'. Returns our normalised hex form, or null for anything else (e.g. color(display-p3 ...)).
export function fromCanvasColour(s) {
  const r = parseColour(s);
  if (r.ok) return r.value;
  const m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/.exec(String(s).trim());
  if (!m) return null;
  const hex = n => Number(n).toString(16).padStart(2, '0');
  return joinColour('#' + hex(m[1]) + hex(m[2]) + hex(m[3]), m[4] === undefined ? 1 : Number(m[4]));
}
