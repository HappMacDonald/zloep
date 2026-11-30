// Sequence-content tools: pure (project, params) -> Command. No DOM, no Node APIs.
// Spans are absolute ticks [from, to). Tools never clamp or alter the caller's spans;
// the sequence content step intersects them with the table only because frametable requires it.
import { ToolError, pruneOrphans } from './clips.js';
import { clipEnd } from '../engine/project.js';
import { tableDuration, splitEntryAt, clearSpan, removeSpan, absorbSpan } from '../engine/frametable.js';

const getSequence = (p) => p.clips.find(c => c.kind === 'sequence') ?? null;

function needSequence(p) {
  const s = getSequence(p);
  if (!s) throw new ToolError('the project has no sequence');
  return s;
}

// Validate, sort and merge (overlapping or touching) spans. No clamping.
export function normalizeSpans(spans) {
  if (!Array.isArray(spans) || spans.length === 0) {
    throw new ToolError('spans must be a non-empty array of [from, to]');
  }
  const list = spans.map((s, i) => {
    if (!Array.isArray(s) || s.length !== 2) throw new ToolError(`span ${i} must be [from, to]`);
    const [from, to] = s;
    if (!Number.isInteger(from) || !Number.isInteger(to)) throw new ToolError(`span ${i} must have integer ticks`);
    if (from < 0 || to <= from) throw new ToolError(`span ${i} must satisfy 0 <= from < to, got [${from}, ${to}]`);
    return [from, to];
  }).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const out = [list[0].slice()];
  for (const [from, to] of list.slice(1)) {
    const last = out[out.length - 1];
    if (from <= last[1]) last[1] = Math.max(last[1], to);
    else out.push([from, to]);
  }
  return out;
}

// m(t) = t - (measure of the removed spans below t). Spans must be normalized.
export function timeMap(spans) {
  return (t) => {
    let removed = 0;
    for (const [from, to] of spans) {
      if (t <= from) break;
      removed += Math.min(t, to) - from;
    }
    return t - removed;
  };
}

// Spans -> table offsets, intersected with the sequence extent; empty results dropped.
function contentSpans(seq, spans) {
  const total = tableDuration(seq.frames);
  const out = [];
  for (const [from, to] of spans) {
    const a = Math.max(from, seq.start) - seq.start;
    const b = Math.min(to, seq.start + total) - seq.start;
    if (a < b) out.push([a, b]);
  }
  return out;
}

// Apply fn(table, from, to) last-to-first so earlier offsets stay valid.
function applyLastToFirst(table, spans, fn) {
  let t = table;
  try {
    for (let i = spans.length - 1; i >= 0; i--) t = fn(t, spans[i][0], spans[i][1]);
  } catch (e) {
    if (e instanceof RangeError) throw new ToolError(e.message);
    throw e;
  }
  return t;
}

function setFramesCmd(seq, spans, fn) {
  return { type: 'setFrames', id: seq.id, frames: applyLastToFirst(seq.frames, spans, fn) };
}

// [from,to) minus the (normalized) spans -> list of pieces.
function subtractSpans(from, to, spans) {
  const out = [];
  let cur = from;
  for (const [sf, st] of spans) {
    if (st <= cur) continue;
    if (sf >= to) break;
    if (sf > cur) out.push([cur, sf]);
    cur = Math.max(cur, st);
    if (cur >= to) break;
  }
  if (cur < to) out.push([cur, to]);
  return out;
}

// The optional `targets` (clip ids): undefined/null = legacy behaviour (null); otherwise a Set of
// existing ids. With targets, `follow` is ignored and only listed clips are touched.
function resolveTargets(project, targets) {
  if (targets === undefined || targets === null) return null;
  if (!Array.isArray(targets)) throw new ToolError('targets must be an array of clip ids');
  const ids = new Set(targets);
  for (const id of ids) {
    if (!project.clips.some(c => c.id === id)) throw new ToolError(`no clip with id ${id}`);
  }
  return ids;
}

// Clear+Follow: cut the spans out of every overlay, no shifting.
// The first surviving piece keeps the id; later pieces are added directly above it.
function cutOverlays(project, spans, only = null) {
  const cmds = [];
  let pos = 0; // current array index of the next clip as the batch executes
  for (const c of project.clips) {
    if (c.kind === 'sequence') { pos++; continue; }
    if (only && !only.has(c.id)) { pos++; continue; }
    const end = clipEnd(c);
    const pieces = subtractSpans(c.start, end, spans);
    if (pieces.length === 0) { cmds.push({ type: 'removeClip', id: c.id }); continue; }
    const [a0, b0] = pieces[0];
    if (pieces.length === 1 && a0 === c.start && b0 === end) { pos++; continue; }
    cmds.push({ type: 'patchClip', id: c.id, patch: { start: a0, duration: b0 - a0 } });
    pos++;
    for (const [a, b] of pieces.slice(1)) {
      const { id, ...rest } = JSON.parse(JSON.stringify(c));
      cmds.push({ type: 'addClip', clip: { ...rest, start: a, duration: b - a }, index: pos });
      pos++;
    }
  }
  return cmds;
}

// Remove+Follow: overlays follow the time map; a straddler shrinks; duration <= 0 removes it.
function shiftOverlays(project, spans, only = null) {
  const m = timeMap(spans);
  const cmds = [];
  for (const c of project.clips) {
    if (c.kind === 'sequence') {
      if (only) continue;      // targets mode: the content follows its own table; no start remap
      const s = m(c.start);
      if (s !== c.start) cmds.push({ type: 'patchClip', id: c.id, patch: { start: s } });
      continue;
    }
    if (only && !only.has(c.id)) continue;
    const s = m(c.start);
    const e = m(clipEnd(c));
    if (e <= s) cmds.push({ type: 'removeClip', id: c.id });
    else if (s !== c.start || e - s !== c.duration) {
      cmds.push({ type: 'patchClip', id: c.id, patch: { start: s, duration: e - s } });
    }
  }
  return cmds;
}

function finish(project, commands) {
  if (commands.length === 0) throw new ToolError('nothing to do');
  const removes = commands.some(c => c.type === 'removeClip');
  return { type: 'batch', commands: removes ? pruneOrphans(project, commands) : commands };
}

// Knife for the sequence: make `tick` a frame boundary. Throws if it already is (GUI: nothing to do).
export function splitFrame(project, { tick } = {}) {
  if (!Number.isInteger(tick)) throw new ToolError(`tick must be an integer, got ${tick}`);
  const seq = needSequence(project);
  const total = tableDuration(seq.frames);
  const off = tick - seq.start;
  if (off < 0 || off > total) {
    throw new ToolError(`tick ${tick} is outside the sequence (${seq.start}..${seq.start + total})`);
  }
  const frames = splitEntryAt(seq.frames, off);
  if (frames === seq.frames) throw new ToolError(`tick ${tick} is already a frame boundary`);
  return { type: 'setFrames', id: seq.id, frames };
}

// Entries in the spans become blank holds; length unchanged. follow: also cut the spans out of all
// overlays. targets (clip ids) overrides follow: only the listed clips are touched (the sequence's
// content only if its id is listed; overlays get a hole).
export function clearSpans(project, { spans, follow = false, targets } = {}) {
  const norm = normalizeSpans(spans);
  const only = resolveTargets(project, targets);
  const seq = getSequence(project);
  const cmds = [];
  if (seq && (!only || only.has(seq.id))) {
    const cs = contentSpans(seq, norm);
    if (cs.length) cmds.push(setFramesCmd(seq, cs, clearSpan));
  }
  if (only || follow) cmds.push(...cutOverlays(project, norm, only));
  return finish(project, cmds);
}

// Entries removed, the neighbouring hold grows; length unchanged. No overlay effects (follow is ignored).
export function absorbSpans(project, { spans, into = 'previous' } = {}) {
  if (into !== 'previous' && into !== 'next') throw new ToolError(`into must be 'previous' or 'next', got ${into}`);
  const norm = normalizeSpans(spans);
  const seq = getSequence(project);
  const cmds = [];
  if (seq) {
    const cs = contentSpans(seq, norm);
    if (cs.length) cmds.push(setFramesCmd(seq, cs, (t, a, b) => absorbSpan(t, a, b, into)));
  }
  return finish(project, cmds);
}

// Entries removed, the table closes up (shorter). follow: overlays and the sequence start follow the
// time map. targets (clip ids) overrides follow: only the listed clips are touched; a listed overlay
// follows the time map by itself (shrinks, slides, or disappears); no sequence-start remap.
export function removeSpans(project, { spans, follow = false, targets } = {}) {
  const norm = normalizeSpans(spans);
  const only = resolveTargets(project, targets);
  const seq = getSequence(project);
  const cmds = [];
  if (seq && (!only || only.has(seq.id))) {
    const cs = contentSpans(seq, norm);
    if (cs.length) cmds.push(setFramesCmd(seq, cs, removeSpan));
  }
  if (only || follow) cmds.push(...shiftOverlays(project, norm, only));
  return finish(project, cmds);
}
