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

// Selected tick span (GUI state): null or {from, to, anchor}, from < to, anchor is whichever end
// stays fixed; the other end is the "head" that keyboard/mouse extension moves. The head may sit at
// the project duration, which the playhead itself cannot reach. Not gated: it never changes the
// panel's subject. Ticks are undilated integers, like every other span.
export function createRange() {
  let v = null;
  const subs = new Set();
  const same = (a, b) => a === b || (a && b && a.from === b.from && a.to === b.to && a.anchor === b.anchor);
  function store(next) {
    if (same(v, next)) return false;
    v = next;
    for (const f of [...subs]) f(v);
    return true;
  }
  return {
    get value() { return v; },
    get anchor() { return v ? v.anchor : null; },
    get head() { return v ? (v.anchor === v.from ? v.to : v.from) : null; },
    set(anchor, head) {
      const a = Math.max(0, Math.round(anchor)), b = Math.max(0, Math.round(head));
      if (!Number.isFinite(a) || !Number.isFinite(b)) throw new RangeError('range ends must be finite');
      return store(a === b ? null : Object.freeze({ from: Math.min(a, b), to: Math.max(a, b), anchor: a }));
    },
    clear() { return store(null); },
    // Keep the range inside [0, max]; clears it if nothing is left.
    clamp(max) {
      if (!v) return false;
      const from = Math.min(v.from, max), to = Math.min(v.to, max);
      if (from >= to) return store(null);
      return store(Object.freeze({ from, to, anchor: Math.min(v.anchor, max) }));
    },
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
  };
}
