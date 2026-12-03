// The Controls tab body: one small form per overlay kind, built lazily once and patched in place.
// getClip() -> the selected overlay as the GUI should show it (preview-aware) or null;
// apply(id, patch, key) -> performs the edit (the panel routes it through the gated history).
import { h, setText, setClass } from './dom.js';
import { FIELDS, parseField } from './fields.js';
import { splitColour, withRgb, fromCanvasColour } from './colour.js';
import { createFontList } from './fontlist.js';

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
  const fonts = createFontList();

  // Every row is { row, show(clip) }. show() patches the widgets from the clip and never overwrites a
  // field that has focus (that would clobber what is being typed).

  // Numbers (int / alpha), with an optional slider.
  function makeRow(spec) {
    const num = h('input', { type: 'number', class: 'num', step: spec.type === 'alpha' ? 0.05 : 1, min: spec.min, max: spec.max });
    const range = spec.slider
      ? h('input', { type: 'range', min: spec.slider.min, max: spec.slider.max, step: spec.slider.step })
      : null;
    const row = h('label', { class: 'field' }, spec.label, num, range);

    const show = clip => {
      const v = clip ? clip[spec.key] : undefined;
      if (document.activeElement !== num) num.value = fmt(v);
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

  // A select over spec.options. A stored value that isn't listed (e.g. the number 700 from JSON) gets a
  // temporary extra option so that it is shown rather than lost.
  function makeChoiceRow(spec) {
    const sel = h('select', { class: 'choice' }, ...spec.options.map(o => h('option', { value: o }, o)));
    const row = h('span', { class: 'field' }, spec.label, sel);
    let extra = null;

    const show = clip => {
      const v = clip ? fmt(clip[spec.key]) : '';
      if (v !== '' && !spec.options.includes(v)) {
        extra ??= sel.appendChild(h('option', {}));
        extra.value = v;
        setText(extra, v);
      } else if (extra) { extra.remove(); extra = null; }
      sel.value = v;
    };
    sel.addEventListener('change', () => {
      const clip = getClip();
      if (!clip) return;
      const r = parseField(spec, sel.value);
      if (!r.ok) { show(clip); return; }
      if (r.value !== clip[spec.key]) apply(clip.id, { [spec.key]: r.value }, spec.key);
    });
    return { row, show };
  }

  // Free text with a datalist of installed fonts and the "Load installed fonts" button. Commits on change.
  function makeFamilyRow(spec) {
    const text = h('input', { type: 'text', class: 'family', size: 20, spellcheck: false, title: 'A family name, or a comma-separated list' });
    text.setAttribute('list', fonts.datalist.id);                // input.list is read-only: attribute only
    const row = h('span', { class: 'field' }, spec.label, text, fonts.button, fonts.status, fonts.datalist);

    const show = clip => {
      if (document.activeElement !== text) text.value = fmt(clip ? clip[spec.key] : undefined);
    };
    text.addEventListener('change', () => {
      const clip = getClip();
      if (!clip) return;
      const r = parseField(spec, text.value);
      if (!r.ok) { text.value = fmt(clip[spec.key]); return; }
      text.value = r.value;
      if (r.value !== clip[spec.key]) apply(clip.id, { [spec.key]: r.value }, spec.key);
    });
    text.addEventListener('blur', () => show(getClip()));
    text.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      const clip = getClip();
      text.value = fmt(clip ? clip[spec.key] : undefined);
      text.blur();
    });
    fonts.loadIfGranted();
    return { row, show };
  }

  // Multi-line text. Commits live on every input (one undo step per typing burst via the coalesceKey), so the
  // preview follows the typing. The global key handler already ignores TEXTAREA, so keys stay local.
  function makeTextRow(spec) {
    const ta = h('textarea', { class: 'captext', rows: 2, spellcheck: false });
    const row = h('span', { class: 'field wide' }, spec.label, ta);

    const show = clip => {
      if (document.activeElement !== ta) ta.value = fmt(clip ? clip[spec.key] : undefined);
    };
    ta.addEventListener('input', () => {
      const clip = getClip();
      if (!clip) return;
      const r = parseField(spec, ta.value);
      if (r.ok && r.value !== clip[spec.key]) apply(clip.id, { [spec.key]: r.value }, spec.key);
    });
    ta.addEventListener('blur', () => show(getClip()));
    return { row, show };
  }

  function build(kind) {
    const makers = { color: makeColourRow, choice: makeChoiceRow, family: makeFamilyRow, text: makeTextRow };
    const rows = FIELDS[kind].map(spec => (makers[spec.type] ?? makeRow)(spec));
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
