// Property panel. Subject: the selected clip, else the project settings, else hidden.
// Two tabs for overlays (rect/text/image): Controls (form fields, apply-on-change) and JSON (the raw-JSON
// editor: the textarea holds a draft; the panel is "dirty" when the DECODED draft differs from what it was
// loaded from). The sequence and the settings are JSON-only (read-only for the sequence).
// `history`/`selection` are the RAW ones: JSON Apply must not trigger the guard that its own dirty state
// drives. attach({guard, history}) supplies the guard and the GATED history afterwards (they are created
// after the panel): tab switches away from a dirty draft ask first, and control edits go through the gate.
import { h, setText, setClass } from './dom.js';
import { deepEqual } from '../engine/canon.js';
import { settingsView, settingsCommand } from './settings-edit.js';
import { FIELDS } from './fields.js';
import { createControls } from './controls.js';
import { createCropControls } from './cropctl.js';

const pretty = v => JSON.stringify(v, null, 2);
const valueOf = s => (s.kind === 'settings' ? settingsView(s.obj) : s.obj);   // what the user edits
const textOf = s => pretty(s.kind === 'sequence' ? { ...s.obj, frames: `[${s.obj.frames.length} entries]` } : valueOf(s));
const titleOf = s => (s.kind === 'settings' ? 'project settings'
  : `${s.kind} ${s.key}${s.kind === 'sequence' ? ' (read-only)' : ''}`);

export function createPanel({ history, selection, cropMode }) {
  let gated = history;                  // replaced by attach()
  let guardRun = fn => fn();            // replaced by attach()
  let tab = 'controls';                 // the user's choice; the effective tab is 'json' without controls

  const title = h('span', { class: 'title' });
  const flag = h('span', { class: 'flag' });
  const err = h('div', { class: 'err' });
  const cerr = h('div', { class: 'err' });
  const ta = h('textarea', {
    class: 'json', rows: 14, spellcheck: false, wrap: 'off',
    onInput: () => { setText(err, ''); sync(); },
    onKeydown: e => { if (e.ctrlKey && e.key === 'Enter') { e.preventDefault(); apply(); } },
  });
  const applyBtn = h('button', { disabled: true, title: 'Ctrl+Enter', onClick: () => apply() }, 'Apply');
  const revertBtn = h('button', { disabled: true, onClick: () => discard() }, 'Revert');
  const tabControls = h('button', { class: 'tab', onClick: () => showTab('controls') }, 'Controls');
  const tabJson = h('button', { class: 'tab', onClick: () => showTab('json') }, 'JSON');
  const tabs = h('span', { class: 'tabs' }, tabControls, tabJson);

  const controls = createControls({
    getClip: () => {
      const id = selection.id;
      return id === null ? null : (history.current.clips.find(c => c.id === id) ?? null);   // preview-aware
    },
    apply: (id, patch, key) => {
      try {
        gated.do({ type: 'patchClip', id, patch }, { label: `Edit ${key}`, coalesceKey: `edit:${id}:${key}` });
        setText(cerr, '');
      } catch (e) { setText(cerr, String(e.message ?? e)); }
    },
  });
  const cropctl = createCropControls({
    getSettings: () => history.current.settings, cropMode,
    clearCrop: () => {
      try { gated.do({ type: 'setSettings', patch: { crop: null } }, { label: 'Clear crop' }); setText(cerr, ''); }
      catch (e) { setText(cerr, String(e.message ?? e)); }
    },
  });
  const updateControls = () => { controls.update(); cropctl.update(!!baseline && baseline.kind === 'settings'); };
  const ctrlView = h('div', { class: 'ctrlview' }, controls.el, cropctl.el, cerr);
  const jsonView = h('div', { class: 'jsonview' }, ta, err);
  const el = h('div', { class: 'panel hidden' },
    h('div', { class: 'head' }, title, tabs, flag, applyBtn, revertBtn), ctrlView, jsonView);

  let baseline = null;        // {key, kind, obj}: what the draft was loaded from
  let forceLoad = false;      // set while our own Apply runs: reload the text from the new truth

  // The selected clip, else the settings (if the project has any clips), else nothing.
  function subject() {
    const p = history.present;
    const c = selection.id === null ? null : p.clips.find(c => c.id === selection.id);
    if (c) return { key: c.id, kind: c.kind, obj: c };
    return p.clips.length ? { key: 'settings', kind: 'settings', obj: p.settings } : null;
  }

  function parse() {
    try { return { value: JSON.parse(ta.value) }; } catch (e) { return { error: e.message }; }
  }
  function dirtyAgainst(s) {
    if (!s || s.kind === 'sequence') return false;
    const p = parse();
    return p.error !== undefined || !deepEqual(p.value, valueOf(s));
  }
  const isDirty = () => dirtyAgainst(baseline);

  function layout() {         // which tab is showing
    const has = !!(baseline && (FIELDS[baseline.kind] || baseline.kind === 'settings'));
    const et = has ? tab : 'json';
    setClass(tabs, 'hidden', !has);
    setClass(tabControls, 'active', et === 'controls');
    setClass(tabJson, 'active', et === 'json');
    setClass(ctrlView, 'hidden', et !== 'controls');
    setClass(jsonView, 'hidden', et !== 'json');
    setClass(applyBtn, 'hidden', et !== 'json');
    setClass(revertBtn, 'hidden', et !== 'json');
  }
  function showTab(name) {
    if (name === tab) return;
    guardRun(() => { tab = name; if (name === 'json') cropMode.set(false); layout(); updateControls(); });
  }

  function sync() {   // patch labels and buttons from the draft state
    const dirty = isDirty();
    setClass(el, 'hidden', !baseline);
    setClass(el, 'dirty', dirty);
    setText(title, baseline ? titleOf(baseline) : '');
    setText(flag, dirty ? '\u25cf unapplied edits' : '');
    applyBtn.disabled = revertBtn.disabled = !dirty;
    layout();
  }
  function load(s) {
    baseline = s;
    ta.value = s ? textOf(s) : '';
    ta.readOnly = !s || s.kind === 'sequence';
    setText(err, '');
    setText(cerr, '');
    sync();
  }
  const discard = () => load(subject());

  // After any history or selection change.
  function refresh() {
    const s = subject();
    if (forceLoad) { load(s); return; }
    if (!s && !baseline) return;
    if (s && baseline && s.obj === baseline.obj) return;
    if (!s || !baseline || s.key !== baseline.key) { load(s); return; }       // another subject (guarded upstream)
    if (!dirtyAgainst(baseline) || !dirtyAgainst(s)) load(s);                 // clean, or draft == new truth
    else { baseline = s; sync(); }                                            // changed underneath: keep the draft
  }

  function apply() {
    const s = baseline;
    if (!s || s.kind === 'sequence' || !isDirty()) return;
    const p = parse();
    if (p.error !== undefined) { setText(err, 'Invalid JSON: ' + p.error); return; }
    const next = p.value;
    try {
      let cmd, label;
      if (s.kind === 'settings') { cmd = settingsCommand(s.obj, next); label = 'Edit settings'; }
      else {
        if (next === null || typeof next !== 'object' || Array.isArray(next)) throw new Error('Expected a JSON object');
        if (next.id !== s.obj.id || next.kind !== s.obj.kind) throw new Error("'id' and 'kind' can't be changed");
        cmd = { type: 'replaceClip', id: s.obj.id, clip: next }; label = 'Edit clip';
      }
      if (cmd) {
        forceLoad = true;
        try { history.do(cmd, { label }); } finally { forceLoad = false; }
      }
      setText(err, '');
    } catch (e) { setText(err, String(e.message ?? e)); }
  }

  history.subscribe(refresh);
  selection.subscribe(refresh);
  history.subscribe(updateControls);
  selection.subscribe(updateControls);
  cropMode.subscribe(updateControls);
  refresh();
  updateControls();

  return {
    el, isDirty, discard,
    attach({ guard, history: gatedHistory }) { gated = gatedHistory; guardRun = fn => guard.run(fn); },
  };
}
