// Gate for destructive UI actions while the property panel holds unapplied edits. Pure: the dialog,
// the dirty check and the discard are injected. Clean state: actions run synchronously, unchanged.
// Dirty state: the action is deferred behind confirm(); a request made while one is pending is dropped.
export function createGuard({ isDirty, confirm, discard, onError = console.error }) {
  let pending = false;
  async function ask(fn) {
    try { if (await confirm()) { discard(); if (fn) fn(); } }
    catch (err) { onError(err); }
    finally { pending = false; }
  }
  return {
    get pending() { return pending; },
    // Returns fn()'s value when clean; otherwise blocked() (default undefined) and fn may run later.
    // resume:false = after Discard the draft is discarded but fn is dropped (for gestures that cannot
    // be resumed after a dialog, e.g. starting a drag).
    run(fn, blocked = () => undefined, { resume = true } = {}) {
      if (!isDirty()) return fn();
      if (!pending) { pending = true; ask(resume ? fn : null); }
      return blocked();
    },
  };
}

// A view of `target` whose listed methods go through the guard; everything else (getters, other
// methods) passes straight through. rules: { method: { blocked?: () => value, needs?: (...args) => bool,
// resume?: false } }; `needs` returning false means the call cannot invalidate the draft and is not guarded.
export function gate(target, guard, rules) {
  return new Proxy(target, {
    get(t, key) {
      const v = Reflect.get(t, key, t);
      if (typeof v !== 'function') return v;
      if (!Object.hasOwn(rules, key)) return v.bind(t);
      const rule = rules[key];
      return (...args) => (rule.needs && !rule.needs(...args))
        ? v.apply(t, args)
        : guard.run(() => v.apply(t, args), rule.blocked, { resume: rule.resume !== false });
    },
  });
}
