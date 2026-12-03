// The Controls tab body: one small form per overlay kind, built lazily once and patched in place.
// getClip() -> the selected overlay as the GUI should show it (preview-aware) or null;
// apply(id, patch, key) -> performs the edit (the panel routes it through the gated history).
import { h, setClass } from './dom.js';
import { FIELDS, parseField } from './fields.js';
import { splitColour, withRgb, fromCanvasColour } from './colour.js';

const fmt = v => (v === undefined || v === null ? '' : String(v));

// Any CSS colour -> '#rrggbb[aa]' through the canvas parser, or null if the canvas rejects it (it silently
// keeps the previous value then, so two different sentinels would give two different answers).
let probe = null;
function resolveCss(value) {
  if (typeof value !== 'string' || value.trim() === '') return null;
  probe ??= document.createElement('canvas').getContext('2d');
  probe.fillStyle = '#000000'; probe.fillStyle = value; const a = probe.fillStyle;
  probe.fillStyle = '#ffffff'; probe.fillStyle = value; const b = probe.fillStyle;
  return a === b ? fromCanvasColour(a) : null;
}

export function createControls({ getClip, apply }) {
  const el = h('div', { class: 'controls' });
  const forms = new Map();                   // kind -> { el, rows: [{ show(clip) }] }

  function makeRow(spec) {
    const isAlpha = spec.type === 'alpha';
    const num = h('input', { type: 'number', class: 'num', step: isAlpha ? 0.05 : 1, min: spec.min, max: spec.max });
    const range = isAlpha ? h('input', { type: 'range', min: 0, max: 1, step: 0.01 }) : null;
    const row = h('label', { class: 'field' }, spec.label, num, range);

    const show = clip => {
      const v = clip ? clip[spec.key] : undefined;
      if (document.activeElement !== num) num.value = fmt(v);    // never clobber what is being typed
      if (range) range.value = fmt(v);
    };
    const commit = text => {
      const clip = getClip();
      if (!clip) return;
      const r = parseField(spec, text);
      if (!r.ok) { show(clip); return; }
      num.value = fmt(r.value);                                  // show the rounded / clamped value at once
      if (range) range.value = fmt(r.value);
      if (r.value !== clip[spec.key]) apply(clip.id, { [spec.key]: r.value }, spec.key);
    };

    num.addEventListener('change', () => commit(num.value));
    num.addEventListener('blur', () => show(getClip()));
    num.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      const clip = getClip();
      num.value = fmt(clip ? clip[spec.key] : undefined);
      num.blur();
    });
    if (range) {
      range.addEventListener('input', () => commit(range.value));
      range.addEventListener('keydown', e => { if (e.key.startsWith('Arrow')) e.stopPropagation(); });  // not the timeline's
    }
    return { row, show };
  }

  // Hex text + native swatch on one value. The swatch only knows '#rrggbb', so it edits the rgb part and
  // keeps any alpha already in the stored value. A non-hex stored value (red, rgba(...)) shows raw in the
  // text field; the swatch shows what the canvas parser makes of it, and the first edit through either
  // control replaces it with hex. A value even the canvas rejects gets a greyed, dashed swatch.
  function makeColourRow(spec) {
    const text = h('input', { type: 'text', class: 'hex', size: 9, spellcheck: false, title: '#rgb or #rrggbb' });
    const sw = h('input', { type: 'color', class: 'swatch' });
    const row = h('span', { class: 'field' }, spec.label, text, sw);

    const asHex = v => splitColour(v) ? v : resolveCss(v);       // the hex form of the stored value, or null

    const show = clip => {
      const v = clip ? clip[spec.key] : undefined;
      const hex = asHex(v);
      const parts = splitColour(hex);
      if (document.activeElement !== text) text.value = fmt(v);
      const want = parts ? parts.rgb : '#000000';
      if (sw.value !== want) sw.value = want;
      setClass(sw, 'unknown', !parts);
      sw.title = !parts ? 'Not a colour; picking replaces it'
        : hex === v ? 'Pick a colour' : `Shown as ${hex}; picking replaces the text`;
    };
    const commit = value => {
      const clip = getClip();
      if (clip && value !== clip[spec.key]) apply(clip.id, { [spec.key]: value }, spec.key);
    };

    text.addEventListener('change', () => {
      const clip = getClip();
      if (!clip) return;
      const r = parseField(spec, text.value);
      if (!r.ok) { text.value = fmt(clip[spec.key]); return; }   // garbage: put the old value back
      text.value = r.value;                                      // normalised at once
      commit(r.value);
    });
    text.addEventListener('blur', () => show(getClip()));
    text.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      const clip = getClip();
      text.value = fmt(clip ? clip[spec.key] : undefined);
      text.blur();
    });
    sw.addEventListener('input', () => {                         // fires continuously while the popup is dragged
      const clip = getClip();
      if (clip) commit(withRgb(asHex(clip[spec.key]) ?? clip[spec.key], sw.value));
    });
    return { row, show };
  }

  function build(kind) {
    const rows = FIELDS[kind].map(spec => (spec.type === 'color' ? makeColourRow(spec) : makeRow(spec)));
    const form = h('div', { class: 'form hidden' }, ...rows.map(r => r.row));
    el.append(form);
    return { el: form, rows };
  }

  // After any history or selection change.
  function update() {
    const clip = getClip();
    const known = clip && FIELDS[clip.kind];
    for (const f of forms.values()) setClass(f.el, 'hidden', true);
    if (!known) return;
    if (!forms.has(clip.kind)) forms.set(clip.kind, build(clip.kind));
    const f = forms.get(clip.kind);
    setClass(f.el, 'hidden', false);
    f.rows.forEach(r => r.show(clip));
  }

  return { el, update };
}
