// Property panel: a raw-JSON editor for the selected clip, or, with nothing selected, for the project
// settings. The textarea holds the draft; the panel is "dirty" when the DECODED draft differs from what it
// was loaded from (whitespace, key order and number spelling don't count; unparseable text is dirty).
// `history` must be the RAW (ungated) history: Apply must not trigger the guard that this panel's dirty
// state drives. The sequence is shown read-only (frame table summarised). Hidden for an empty project.
import { h, setText, setClass } from './dom.js';
import { deepEqual } from '../engine/canon.js';
import { settingsView, settingsCommand } from './settings-edit.js';

const pretty = v => JSON.stringify(v, null, 2);
const valueOf = s => (s.kind === 'settings' ? settingsView(s.obj) : s.obj);   // what the user edits
const textOf = s => pretty(s.kind === 'sequence' ? { ...s.obj, frames: `[${s.obj.frames.length} entries]` } : valueOf(s));
const titleOf = s => (s.kind === 'settings' ? 'project settings'
  : `${s.kind} ${s.key}${s.kind === 'sequence' ? ' (read-only)' : ''}`);

export function createPanel({ history, selection }) {
  const title = h('span', { class: 'title' });
  const flag = h('span', { class: 'flag' });
  const err = h('div', { class: 'err' });
  const ta = h('textarea', {
    class: 'json', rows: 14, spellcheck: false, wrap: 'off',
    onInput: () => { setText(err, ''); sync(); },
    onKeydown: e => { if (e.ctrlKey && e.key === 'Enter') { e.preventDefault(); apply(); } },
  });
  const applyBtn = h('button', { disabled: true, title: 'Ctrl+Enter', onClick: () => apply() }, 'Apply');
  const revertBtn = h('button', { disabled: true, onClick: () => discard() }, 'Revert');
  const el = h('div', { class: 'panel hidden' },
    h('div', { class: 'head' }, title, flag, applyBtn, revertBtn), ta, err);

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

  function sync() {   // patch labels and buttons from the draft state
    const dirty = isDirty();
    setClass(el, 'hidden', !baseline);
    setClass(el, 'dirty', dirty);
    setText(title, baseline ? titleOf(baseline) : '');
    setText(flag, dirty ? '● unapplied edits' : '');
    applyBtn.disabled = revertBtn.disabled = !dirty;
  }
  function load(s) {
    baseline = s;
    ta.value = s ? textOf(s) : '';
    ta.readOnly = !s || s.kind === 'sequence';
    setText(err, '');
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
  refresh();
  return { el, isDirty, discard };
}
