// The Controls tab body: one small form per overlay kind, built lazily once and patched in place.
// getClip() -> the selected overlay as the GUI should show it (preview-aware) or null;
// apply(id, patch, key) -> performs the edit (the panel routes it through the gated history).
import { h, setClass } from './dom.js';
import { FIELDS, parseField } from './fields.js';

const fmt = v => (v === undefined || v === null ? '' : String(v));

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

  function build(kind) {
    const rows = FIELDS[kind].map(makeRow);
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
