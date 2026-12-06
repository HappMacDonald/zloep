// Export job. Two modes, chosen by feature detection of the Save-as picker:
//  * picker mode (Chrome): save-file picker first (needs the click's user gesture), then render and encode
//    a SNAPSHOT of the committed project (an immutable object captured at click time; history is never
//    consulted again) with progress and cancel, then write the file. The destination is only touched at
//    the very end (createWritable swaps in on close), so a cancel or failure never damages an existing
//    file. The chosen handle is remembered until forget() (a new document), so the next export's picker
//    opens in the same folder with the same name.
//  * download mode (no picker, e.g. Brave): start() renders the same snapshot and HOLDS the result as a
//    Blob ("prepared"); save() (a separate click) downloads it. Any change to the project drops the
//    held result, so a prepared file always matches the project it was made from.
import { exportWebP } from '../lib/exporter.js';
import { projectDuration } from '../engine/project.js';
import { canvasProbe } from '../lib/env.js';

// <source stem>_edit.webp: never suggests the source's own name (avoids overwriting an original).
function suggestedName(project) {
  const seq = project.clips.find(c => c.kind === 'sequence');
  const m = seq && project.media.find(x => x.sha256 === seq.mediaHash);
  const stem = (m?.name ?? 'zloep').replace(/\.[^.]*$/, '').replace(/[\\/:*?"<>|]/g, '_') || 'zloep';
  return `${stem}_edit.webp`;
}
// onProgress receives {done, total, emitted}.
function progressText(p) {
  if (p && typeof p.total === 'number') {
    const pct = p.total ? Math.floor((100 * p.done) / p.total) : 0;
    return `exporting ${pct}% \u00b7 ${p.done}/${p.total} frames \u00b7 ${p.emitted} emitted`;
  }
  return `exporting ${JSON.stringify(p)}`;
}
const mb = n => (n / 1048576).toFixed(1);
const hasPicker = () => typeof window.showSaveFilePicker === 'function';

export function createExportJob({ getProject, env, say, onProgress = () => {}, onStart = () => {}, onState = () => {} }) {
  let ctrl = null, last = null;
  let prepared = null;            // download mode: {project, name, blob, stats}

  // The held result, or null if the project has changed since (which also frees the blob).
  function current() {
    if (prepared && getProject() !== prepared.project) prepared = null;
    return prepared;
  }

  // again: (picker mode only) overwrite the remembered file without a picker (permission and existence
  // are probed first, so a stale handle fails now rather than after the long encode).
  async function start({ again = false } = {}) {
    if (ctrl) return;
    const direct = hasPicker();
    if (again && !(direct && last)) return;
    const project = getProject();                       // snapshot at click time
    if (projectDuration(project) === 0) return;
    const mine = ctrl = new AbortController();
    prepared = null;                                    // a new run supersedes any held result
    onState();
    try {
      let handle = null;
      if (direct) {
        if (again) {
          handle = last;
          const perm = { mode: 'readwrite' };
          if ((await handle.queryPermission(perm)) !== 'granted' && (await handle.requestPermission(perm)) !== 'granted') {
            throw new Error(`write permission for ${handle.name} was not granted`);
          }
        } else {
          const pick = {
            suggestedName: last?.name ?? suggestedName(project),
            types: [{ description: 'Animated WebP', accept: { 'image/webp': ['.webp'] } }],
          };
          if (last) pick.startIn = last;
          handle = await window.showSaveFilePicker(pick);
          last = handle;
        }
      }
      onStart();
      say('exporting\u2026');
      let pixelNote = '';
      const out = await exportWebP(project, env, {
        signal: mine.signal,
        minDelayMs: project.settings.output.minDelayMs,
        onProgress: p => onProgress(progressText(p)),
        // Policy lives here: a perturbed canvas readback is reported, not fatal.
        probe: () => {
          const pr = canvasProbe();
          if (!pr.ok) {
            pixelNote = ` \u00b7 note: this browser alters canvas pixels slightly; colours may differ by up to ${pr.maxDelta} level${pr.maxDelta === 1 ? '' : 's'}`;
          }
          return { ...pr, ok: true };
        },
      });
      onProgress('');
      if (!direct) {
        prepared = { project, name: suggestedName(project), blob: new Blob([out.bytes], { type: 'image/webp' }), stats: out.stats };
        say(`ready: ${prepared.name} \u00b7 ${out.stats.emitted} frames \u00b7 ${mb(out.stats.bytes)} MB \u00b7 `
          + 'this browser has no Save-as dialog, so Save export downloads it (probably to your Downloads folder)' + pixelNote);
        return;
      }
      say(`writing ${mb(out.bytes.length)} MB\u2026`);
      const w = await handle.createWritable();
      try { await w.write(out.bytes); await w.close(); }
      catch (e) { await w.abort().catch(() => {}); throw e; }
      const st = out.stats;
      say(`exported ${handle.name} \u00b7 ${st.emitted} frames \u00b7 ${mb(st.bytes)} MB \u00b7 ${(st.ms / 1000).toFixed(1)} s${pixelNote}`);
    } catch (err) {
      if (mine.signal.aborted || err?.name === 'AbortError') say('export cancelled');   // cancel or picker dismissed
      else { console.error(err); say('export failed: ' + String(err?.message ?? err)); }
    } finally { ctrl = null; onProgress(''); onState(); }
  }

  // Download mode: hand the held result to the browser's download. Returns false if nothing fresh is held.
  function save() {
    const p = current();
    if (!p) return false;
    const url = URL.createObjectURL(p.blob);
    const a = document.createElement('a');
    a.href = url; a.download = p.name;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 120000);
    say(`download started: ${p.name} \u00b7 ${mb(p.blob.size)} MB (check your browser's downloads)`);
    return true;
  }

  return {
    start,
    save,
    cancel() { ctrl?.abort(); },
    forget() { last = null; prepared = null; },           // the document was replaced
    get canPick() { return hasPicker(); },
    get prepared() { const p = current(); return p ? { name: p.name, size: p.blob.size } : null; },
    get target() { return last?.name ?? null; },
    get running() { return ctrl !== null; },
  };
}
