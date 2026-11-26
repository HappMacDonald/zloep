// Single-selection store (GUI state, not project state). No DOM.
// select() is the one entry point, so a future "dirty panel" guard has one place to hook in.
export function createSelection() {
  let id = null;
  const subs = new Set();
  const notify = () => { for (const f of [...subs]) f(id); };
  return {
    get id() { return id; },
    select(next) {
      if (next === id) return false;
      id = next; notify(); return true;
    },
    clear() { return this.select(null); },
    // Call after the project changes: drops the selection if its clip is gone.
    reconcile(project) {
      if (id !== null && !project.clips.some(c => c.id === id)) { id = null; notify(); return true; }
      return false;
    },
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
  };
}
