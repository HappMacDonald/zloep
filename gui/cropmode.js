// The "editing the document crop" flag: GUI state shared by the panel (button), the stage layer (box and
// handles) and app.js (preview clip, exit rules). set() returns true only if the state changed.
export function createCropMode() {
  let active = false;
  const subs = new Set();
  return {
    get active() { return active; },
    set(on) {
      on = !!on;
      if (on === active) return false;
      active = on;
      for (const f of [...subs]) f();
      return true;
    },
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
  };
}
