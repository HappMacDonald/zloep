// Pure helpers for editing project settings as JSON. The editable view hides the derived tickRate and
// shows a null crop as the full canvas, so the user edits from real numbers. settingsCommand turns an
// edited draft into a command by DIFFING against that view, so untouched fields (including a null crop)
// stay exactly as they were.
import { deepEqual } from '../engine/canon.js';

export const SETTINGS_FIELDS = ['width', 'height', 'fps', 'crop', 'dilation', 'output'];

export function settingsView(s) {
  return {
    width: s.width, height: s.height, fps: s.fps,
    crop: s.crop ?? { x: 0, y: 0, width: s.width, height: s.height },
    dilation: s.dilation, output: s.output,
  };
}

// -> a batch command, or null if the draft equals the view. Throws Error with a user-facing message.
export function settingsCommand(settings, draft) {
  if (draft === null || typeof draft !== 'object' || Array.isArray(draft)) throw new Error('Expected a JSON object');
  for (const k of Object.keys(draft)) {
    if (!SETTINGS_FIELDS.includes(k)) throw new Error(`'${k}' can't be edited here (fields: ${SETTINGS_FIELDS.join(', ')})`);
  }
  const view = settingsView(settings);
  const patch = {}, commands = [];
  for (const k of SETTINGS_FIELDS) {
    if (!(k in draft)) throw new Error(`missing '${k}'`);
    if (deepEqual(draft[k], view[k])) continue;
    if (k === 'fps') commands.push({ type: 'setFps', fps: draft.fps });
    else patch[k] = draft[k];
  }
  if ('crop' in patch) {                                   // a crop equal to the full canvas is stored as null
    const w = patch.width ?? settings.width, h = patch.height ?? settings.height;
    if (deepEqual(patch.crop, { x: 0, y: 0, width: w, height: h })) patch.crop = null;
  }
  if (Object.keys(patch).length) commands.push({ type: 'setSettings', patch });
  return commands.length ? { type: 'batch', commands } : null;
}
