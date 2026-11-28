// Property panel: a raw-JSON editor for the selected clip. The textarea holds the draft; the panel is
// "dirty" when the DECODED draft differs from the clip it was loaded from (whitespace, key order and
// number spelling don't count; unparseable text is dirty). `history` must be the RAW (ungated) history:
// Apply must not trigger the guard that this panel's dirty state drives.
// The sequence is shown read-only, with its frame table summarised.
import { h, setText, setClass } from './dom.js';
import { deepEqual } from '../engine/canon.js';
import { createExportJob } from './exportjob.js';

const pretty = clip => JSON.stringify(
  clip.kind === 'sequence' ? { ...clip, frames: `[${clip.frames.length} entries]` } : clip, null, 2);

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

  let baseline = null;   // the clip object the draft was loaded from
  const currentClip = () => history.present.clips.find(c => c.id === selection.id) ?? null;

  function parse() {
    try { return { value: JSON.parse(ta.value) }; } catch (e) { return { error: e.message }; }
  }
  function dirtyAgainst(clip) {
    if (!clip || clip.kind === 'sequence') return false;
    const p = parse();
    return p.error !== undefined || !deepEqual(p.value, clip);
  }
  const isDirty = () => dirtyAgainst(baseline);

  function sync() {   // patch labels and buttons from the draft state
    const dirty = isDirty();
    setClass(el, 'hidden', !baseline);
    setClass(el, 'dirty', dirty);
    setText(title, baseline ? `${baseline.kind} ${baseline.id}${baseline.kind === 'sequence' ? ' (read-only)' : ''}` : '');
    setText(flag, dirty ? '● unapplied edits' : '');
    applyBtn.disabled = revertBtn.disabled = !dirty;
  }
  function load(clip) {
    baseline = clip;
    ta.value = clip ? pretty(clip) : '';
    ta.readOnly = !clip || clip.kind === 'sequence';
    setText(err, '');
    sync();
  }
  const discard = () => load(currentClip());

  // After any history or selection change.
  function refresh() {
    const clip = currentClip();
    if (clip === baseline) return;
    if (!clip || !baseline || clip.id !== baseline.id) { load(clip); return; }   // another clip (guarded upstream)
    if (!dirtyAgainst(baseline) || !dirtyAgainst(clip)) load(clip);             // clean, or draft == new truth
    else { baseline = clip; sync(); }                                            // changed underneath: keep the draft
  }

  function apply() {
    const clip = baseline;
    if (!clip || clip.kind === 'sequence' || !isDirty()) return;
    const p = parse();
    if (p.error !== undefined) { setText(err, 'Invalid JSON: ' + p.error); return; }
    const next = p.value;
    if (next === null || typeof next !== 'object' || Array.isArray(next)) { setText(err, 'Expected a JSON object'); return; }
    if (next.id !== clip.id || next.kind !== clip.kind) { setText(err, "'id' and 'kind' can't be changed"); return; }
    try {
      history.do({ type: 'replaceClip', id: clip.id, clip: next }, { label: 'Edit clip' });
      setText(err, '');
    } catch (e) { setText(err, String(e.message ?? e)); }
  }

  history.subscribe(refresh);
  selection.subscribe(refresh);
  refresh();
  return { el, isDirty, discard };
}
