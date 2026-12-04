// The Controls tab body: one small form per overlay kind, built lazily once and patched in place.
// getClip() -> the selected overlay as the GUI should show it (preview-aware) or null;
// apply(id, patch, key) -> performs the edit (the panel routes it through the gated history).
// Every row is { row, show(clip) }. show() patches the widgets from the clip and never overwrites a field
// that has focus (that would clobber what is being typed).
import { h, setText, setClass } from './dom.js';
import { FIELDS, GROUPS, parseField, readField, patchFor } from './fields.js';
import { splitColour, withRgb, withAlpha, fromCanvasColour } from './colour.js';
import { createFontList } from './fontlist.js';
import { padRange, padValue, valueToPad, haloPercent } from './pad-math.js';

const fmt = v => (v === undefined || v === null ? '' : String(v));
const arrowsStayLocal = e => { if (e.key.startsWith('Arrow')) e.stopPropagation(); };   // not the timeline's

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
  const memory = new Map();                  // `${clipId}:${group}` -> the object a group had when it was switched off

  const write = (clip, spec, value) => apply(clip.id, patchFor(clip, spec, value), spec.key);

  // Numbers (int / float / alpha), with an optional slider.
  function makeRow(spec) {
    const num = h('input', {
      type: 'number', class: 'num', step: spec.step ?? (spec.type === 'alpha' ? 0.05 : 1), min: spec.min, max: spec.max,
    });
    const range = spec.slider
      ? h('input', { type: 'range', min: spec.slider.min, max: spec.slider.max, step: spec.slider.step })
      : null;
    const row = h('label', { class: 'field' }, spec.label, num, range);

    const show = clip => {
      const v = clip ? readField(clip, spec) : undefined;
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
      if (r.value !== readField(clip, spec)) write(clip, spec, r.value);
    };

    num.addEventListener('change', () => commit(num.value));
    num.addEventListener('blur', () => show(getClip()));
    num.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      const clip = getClip();
      num.value = fmt(clip ? readField(clip, spec) : undefined);
      num.blur();
    });
    if (range) {
      range.addEventListener('input', () => commit(range.value));
      range.addEventListener('keydown', arrowsStayLocal);
    }
    return { row, show };
  }

  // Hex text + native swatch (+ an alpha slider when spec.alpha) on one value. The swatch only knows
  // '#rrggbb', so it edits the rgb part and the slider only the alpha byte; each keeps the other part of the
  // stored value. A non-hex stored value (red, rgba(...)) shows raw in the text field; the swatch shows what
  // the canvas parser makes of it, and the first edit through any control replaces it with hex. A value even
  // the canvas rejects gets a greyed, dashed swatch.
  function makeColourRow(spec) {
    const text = h('input', { type: 'text', class: 'hex', size: 9, spellcheck: false, title: '#rgb, #rrggbb or #rrggbbaa' });
    const sw = h('input', { type: 'color', class: 'swatch' });
    const aRange = spec.alpha ? h('input', { type: 'range', class: 'calpha', min: 0, max: 1, step: 0.01, title: 'alpha' }) : null;
    const row = h('span', { class: 'field' }, spec.label, text, sw, aRange);

    const asHex = v => splitColour(v) ? v : resolveCss(v);       // the hex form of the stored value, or null
    const stored = clip => readField(clip, spec);

    const show = clip => {
      const v = clip ? stored(clip) : undefined;
      const hex = asHex(v);
      const parts = splitColour(hex);
      if (document.activeElement !== text) text.value = fmt(v);
      const want = parts ? parts.rgb : '#000000';
      if (sw.value !== want) sw.value = want;
      setClass(sw, 'unknown', !parts);
      sw.title = !parts ? 'Not a colour; picking replaces it'
        : hex === v ? 'Pick a colour' : `Shown as ${hex}; picking replaces the text`;
      if (aRange && document.activeElement !== aRange) aRange.value = parts ? String(parts.a) : '1';
    };
    const commit = value => {
      const clip = getClip();
      if (clip && value !== stored(clip)) write(clip, spec, value);
    };

    text.addEventListener('change', () => {
      const clip = getClip();
      if (!clip) return;
      const r = parseField(spec, text.value);
      if (!r.ok) { text.value = fmt(stored(clip)); return; }     // garbage: put the old value back
      text.value = r.value;                                      // normalised at once
      commit(r.value);
    });
    text.addEventListener('blur', () => show(getClip()));
    text.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      const clip = getClip();
      text.value = fmt(clip ? stored(clip) : undefined);
      text.blur();
    });
    sw.addEventListener('input', () => {                         // fires continuously while the popup is dragged
      const clip = getClip();
      if (clip) commit(withRgb(asHex(stored(clip)) ?? stored(clip), sw.value));
    });
    if (aRange) {
      aRange.addEventListener('input', () => {
        const clip = getClip();
        if (clip) commit(withAlpha(asHex(stored(clip)) ?? stored(clip), Number(aRange.value)));
      });
      aRange.addEventListener('keydown', arrowsStayLocal);
    }
    return { row, show };
  }

  // A select over spec.options. A stored value that isn't listed (e.g. 750 from JSON) gets a temporary
  // extra option so that it is shown rather than lost.
  function makeChoiceRow(spec) {
    const sel = h('select', { class: 'choice' }, ...spec.options.map(o => h('option', { value: o }, o)));
    const row = h('span', { class: 'field' }, spec.label, sel);
    let extra = null;

    const show = clip => {
      const v = clip ? fmt(readField(clip, spec)) : '';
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
      if (r.value !== readField(clip, spec)) write(clip, spec, r.value);
    });
    return { row, show };
  }

  // Free text with a datalist of installed fonts and the "Load installed fonts" button. Commits on change.
  function makeFamilyRow(spec) {
    const text = h('input', { type: 'text', class: 'family', size: 20, spellcheck: false, title: 'A family name, or a comma-separated list' });
    text.setAttribute('list', fonts.datalist.id);                // input.list is read-only: attribute only
    const row = h('span', { class: 'field' }, spec.label, text, fonts.button, fonts.status, fonts.datalist);

    const show = clip => {
      if (document.activeElement !== text) text.value = fmt(clip ? readField(clip, spec) : undefined);
    };
    text.addEventListener('change', () => {
      const clip = getClip();
      if (!clip) return;
      const r = parseField(spec, text.value);
      if (!r.ok) { text.value = fmt(readField(clip, spec)); return; }
      text.value = r.value;
      if (r.value !== readField(clip, spec)) write(clip, spec, r.value);
    });
    text.addEventListener('blur', () => show(getClip()));
    text.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      const clip = getClip();
      text.value = fmt(clip ? readField(clip, spec) : undefined);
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
      if (document.activeElement !== ta) ta.value = fmt(clip ? readField(clip, spec) : undefined);
    };
    ta.addEventListener('input', () => {
      const clip = getClip();
      if (!clip) return;
      const r = parseField(spec, ta.value);
      if (r.ok && r.value !== readField(clip, spec)) write(clip, spec, r.value);
    });
    ta.addEventListener('blur', () => show(getClip()));
    return { row, show };
  }

  // The 2D shadow-offset pad: a square whose centre is (0,0) and whose edges are +-padRange(fontSize) px.
  // Press jumps the dot to the pointer, then drag. Shift = one axis, Alt = no snap to 0, double-click = reset,
  // arrow keys nudge 1 (Shift 10). The dashed halo ring shows the blur radius on the same scale.
  // Edits write both offsets at once under one coalesce key ('shadow.offset'), so a drag is one undo step.
  function makePad(group) {
    const halo = h('div', { class: 'pad-halo' });
    const dot = h('div', { class: 'pad-dot' });
    const pad = h('div', { class: 'pad', tabindex: 0 }, h('div', { class: 'pad-v' }), h('div', { class: 'pad-h' }), halo, dot);
    let range = 20;
    let start = null;                                            // the gesture start while a drag is running

    const setXY = (dx, dy) => {
      const clip = getClip();
      const cur = clip && clip.shadow;
      if (!cur) return;
      dx = Math.round(dx) + 0; dy = Math.round(dy) + 0;
      if (cur.dx !== dx || cur.dy !== dy) apply(clip.id, { shadow: { ...cur, dx, dy } }, 'shadow.offset');
    };
    const sample = e => {
      const r = pad.getBoundingClientRect();
      const px = e.clientX - r.left, py = e.clientY - r.top;
      return { px, py, ...padValue({ px, py, size: r.width, range, shift: e.shiftKey, free: e.altKey, start }) };
    };

    pad.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      const clip = getClip();
      if (!clip || !clip.shadow) return;
      e.preventDefault();
      pad.focus();
      pad.setPointerCapture(e.pointerId);
      range = padRange(clip.fontSize);
      start = null;
      const s = sample(e);
      start = { px: s.px, py: s.py, dx: s.dx, dy: s.dy };
      setXY(s.dx, s.dy);
    });
    pad.addEventListener('pointermove', e => {
      if (!start) return;
      const s = sample(e);
      setXY(s.dx, s.dy);
    });
    const end = () => { start = null; };
    pad.addEventListener('pointerup', end);
    pad.addEventListener('pointercancel', end);
    pad.addEventListener('lostpointercapture', end);
    pad.addEventListener('dblclick', () => setXY(0, 0));
    pad.addEventListener('keydown', e => {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!d || e.ctrlKey || e.metaKey || e.altKey) return;      // those go on to the timeline
      e.preventDefault();
      e.stopPropagation();                                       // not the playhead
      const clip = getClip();
      const cur = clip && clip.shadow;
      if (!cur) return;
      const step = e.shiftKey ? 10 : 1;
      setXY(cur.dx + d[0] * step, cur.dy + d[1] * step);
    });

    const show = clip => {
      const s = clip.shadow;
      range = padRange(clip.fontSize);
      const pos = valueToPad({ dx: Number(s.dx) || 0, dy: Number(s.dy) || 0, range });
      dot.style.left = `${pos.x}%`;
      dot.style.top = `${pos.y}%`;
      const d = `${haloPercent(Number(s.blur) || 0, range)}%`;
      halo.style.left = `${pos.x}%`;
      halo.style.top = `${pos.y}%`;
      halo.style.width = d;
      halo.style.height = d;
      pad.title = `Shadow offset, \u00b1${range} px. Drag; Shift = one axis, Alt = no snap, double-click = reset, arrows = nudge`;
    };
    return { row: pad, show };
  }

  // A checkbox plus the fields of an optional object (null = off). Fields are hidden while it is off. Switching
  // off remembers the object (per clip, in memory only) and switching on restores it, else writes group.on.
  function makeGroup(group) {
    const cb = h('input', { type: 'checkbox' });
    const head = h('label', { class: 'grouphead' }, cb, group.label);
    const rows = group.fields.map(spec => (makers[spec.type] ?? makeRow)(spec));
    const pad = group.pad ? makePad(group) : null;
    const body = h('div', { class: 'groupbody hidden' }, ...rows.map(r => r.row), pad ? pad.row : null);
    const root = h('div', { class: 'group' }, head, body);

    const show = clip => {
      const obj = clip ? clip[group.key] : null;
      const on = obj !== null && obj !== undefined;
      cb.checked = on;
      setClass(body, 'hidden', !on);
      if (on) { rows.forEach(r => r.show(clip)); if (pad) pad.show(clip); }
    };
    cb.addEventListener('change', () => {
      const clip = getClip();
      if (!clip) return;
      const k = `${clip.id}:${group.key}`;
      if (cb.checked) apply(clip.id, { [group.key]: { ...(memory.get(k) ?? group.on) } }, group.key);
      else {
        if (clip[group.key]) memory.set(k, clip[group.key]);
        apply(clip.id, { [group.key]: null }, group.key);
      }
      show(getClip());                                           // resets the box if the edit was refused
    });
    return { row: root, show };
  }

  const makers = { color: makeColourRow, choice: makeChoiceRow, family: makeFamilyRow, text: makeTextRow };

  function build(kind) {
    const rows = [
      ...FIELDS[kind].map(spec => (makers[spec.type] ?? makeRow)(spec)),
      ...(GROUPS[kind] ?? []).map(makeGroup),
    ];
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
