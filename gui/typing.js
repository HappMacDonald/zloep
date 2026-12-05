// Does this element have the browser's own undo for typing? (Then Ctrl+Z belongs to it; otherwise to the app.)
// Reads only tagName / type / readOnly / isContentEditable, so plain objects work in tests.
const TEXT_TYPES = new Set(['text', 'search', 'url', 'tel', 'email', 'password', 'number']);

export function hasNativeUndo(el) {
  if (!el) return false;
  if (el.isContentEditable) return true;
  if (el.tagName === 'TEXTAREA') return !el.readOnly;
  if (el.tagName === 'INPUT') return TEXT_TYPES.has(el.type);
  return false;
}
