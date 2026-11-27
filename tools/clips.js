// Tools: pure (project, params) -> Command. No DOM, no Node APIs.
import { textClip, rectClip, imageClip, projectDuration, clipEnd } from '../engine/project.js';
import { DEFAULTS } from './defaults.js';
import { run } from '../engine/commands.js';
import { referencedHashes } from '../engine/query.js';

export class ToolError extends Error {
  constructor(msg) { super(msg); this.name = 'ToolError'; }
}

const isInt = (v) => Number.isInteger(v);

function needInt(name, v, min = -Infinity) {
  if (!isInt(v) || v < min) throw new ToolError(`${name} must be an integer >= ${min}, got ${v}`);
  return v;
}

function resolveDuration(project, tick, duration) {
  if (duration !== undefined && duration !== null) return needInt('duration', duration, 1);
  const end = Math.max(0, projectDuration(project));
  if (end > tick) return end - tick;
  const ticks = Math.round(DEFAULTS.durationMs * project.settings.tickRate / 1000);
  return Math.max(1, ticks);
}

export function addRect(project, p = {}) {
  const tick = needInt('tick', p.tick ?? 0, 0);
  const d = DEFAULTS.rect;
  const clip = rectClip({
    start: tick,
    duration: resolveDuration(project, tick, p.duration),
    x: needInt('x', p.x ?? 0),
    y: needInt('y', p.y ?? 0),
    width: needInt('width', p.width ?? d.width, 1),
    height: needInt('height', p.height ?? d.height, 1),
    fill: p.fill ?? d.fill,
    alpha: p.alpha ?? d.alpha,
  });
  return { type: 'addClip', clip };
}

export function addCaption(project, p = {}) {
  const tick = needInt('tick', p.tick ?? 0, 0);
  const d = DEFAULTS.caption;
  const fontSize = needInt('fontSize', p.fontSize ?? d.fontSize, 1);
  const defX = d.margin;
  const defY = project.settings.height - d.margin - Math.round(fontSize * 1.2);
  const clip = textClip({
    start: tick,
    duration: resolveDuration(project, tick, p.duration),
    x: needInt('x', p.x ?? defX),
    y: needInt('y', p.y ?? defY),
    text: p.text ?? d.text,
    fontFamily: p.fontFamily ?? d.fontFamily,
    fontSize,
    fontWeight: p.fontWeight ?? d.fontWeight,
    fill: p.fill ?? d.fill,
    outline: p.outline === undefined ? (d.outline && { ...d.outline }) : p.outline,
    shadow: p.shadow === undefined ? (d.shadow && { ...d.shadow }) : p.shadow,
    alpha: p.alpha ?? 1,
  });
  return { type: 'addClip', clip };
}

// entry: a media manifest entry. Result of the batch: [addMedia result, new clip id].
export function addImage(project, p = {}) {
  const entry = p.entry;
  if (!entry || !entry.sha256) throw new ToolError('addImage needs entry with sha256');
  if (entry.frameCount !== 1) {
    throw new ToolError(`addImage accepts only stills (frameCount ${entry.frameCount})`);
  }
  const tick = needInt('tick', p.tick ?? 0, 0);
  const [w, h] = entry.dimensions;
  const x = p.x ?? Math.round((project.settings.width - w) / 2);
  const y = p.y ?? Math.round((project.settings.height - h) / 2);
  const clip = imageClip({
    mediaHash: entry.sha256,
    start: tick,
    duration: resolveDuration(project, tick, p.duration),
    x: needInt('x', x),
    y: needInt('y', y),
    alpha: p.alpha ?? 1,
  });
  return { type: 'batch', commands: [{ type: 'addMedia', entry }, { type: 'addClip', clip }] };
}

// Split one clip at an absolute tick strictly inside it.
export function splitAt(project, { tick, id } = {}) {
  needInt('tick', tick, 0);
  if (typeof id !== 'string') throw new ToolError('splitAt needs a clip id');
  const c = project.clips.find((k) => k.id === id);
  if (!c) throw new ToolError(`no clip ${id}`);
  if (!(c.start < tick && tick < clipEnd(c))) {
    throw new ToolError(`tick ${tick} is not strictly inside ${id} (${c.start}..${clipEnd(c)})`);
  }
  return { type: 'splitClip', id, at: tick };
}

// Append removeMedia for every hash that `commands` orphans (referenced before, not after).
// Simulates the batch with run(); library files are never touched. Pre-existing orphans are left alone.
export function pruneOrphans(project, commands) {
  const before = referencedHashes(project);
  const { project: after } = run(project, { type: 'batch', commands });
  const still = referencedHashes(after);
  const present = new Set(after.media.map(m => m.sha256));
  const extra = [...before]
    .filter(h => !still.has(h) && present.has(h))
    .map(sha256 => ({ type: 'removeMedia', sha256 }));
  return [...commands, ...extra];
}

export function deleteClip(project, { id } = {}) {
  const c = project.clips.find(x => x.id === id);
  if (!c) throw new ToolError(`no clip with id ${id}`);
  if (c.kind === 'sequence') throw new ToolError('the sequence cannot be deleted; use the span tools on its frames');
  return { type: 'batch', commands: pruneOrphans(project, [{ type: 'removeClip', id }]) };
}

// Move an overlay one step up or down the layer stack (array order; last is topmost).
// The sequence stays at the bottom: it cannot be moved and nothing can go beneath it.
export function moveLayer(project, { id, dir } = {}) {
  const i = project.clips.findIndex(c => c.id === id);
  if (i < 0) throw new ToolError(`no clip with id ${id}`);
  if (project.clips[i].kind === 'sequence') throw new ToolError('the sequence stays at the bottom layer');
  if (dir !== 'raise' && dir !== 'lower') throw new ToolError(`dir must be 'raise' or 'lower', got ${dir}`);
  const to = dir === 'raise' ? i + 1 : i - 1;
  if (to >= project.clips.length) throw new ToolError('already the topmost layer');
  if (project.clips[to].kind === 'sequence') throw new ToolError('cannot go beneath the sequence');
  return { type: 'reorderClip', id, toIndex: to };
}
