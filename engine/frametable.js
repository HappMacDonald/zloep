// Frame table = [{sourceFrame, durationTicks}]. Treat as immutable; every edit returns a new array.
const cache = new WeakMap();

// starts[i] = offset of frame i; starts[n] = total duration.
export function tableStarts(table) {
  let s = cache.get(table);
  if (!s) {
    s = new Array(table.length + 1); s[0] = 0;
    for (let i = 0; i < table.length; i++) s[i + 1] = s[i] + table[i].durationTicks;
    Object.freeze(s); cache.set(table, s);
  }
  return s;
}
export const tableDuration = t => tableStarts(t)[t.length];

// Index of the frame showing at `offset` ticks from clip start, or -1 if outside.
export function frameIndexAt(table, offset) {
  const s = tableStarts(table);
  if (offset < 0 || offset >= s[table.length]) return -1;
  let lo = 0, hi = table.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (s[mid] <= offset) lo = mid; else hi = mid - 1; }
  return lo;
}

const check = (t, i) => {
  if (!Number.isInteger(i) || i < 0 || i >= t.length) throw new RangeError(`frame index ${i} out of range 0..${t.length - 1}`);
};

export function tableFromSource(durationsUs, sourceUsToTicks, tickRate) {
  return durationsUs.map((us, i) => ({ sourceFrame: i, durationTicks: sourceUsToTicks(us, tickRate) }));
}
export function setDelay(t, i, durationTicks) {
  check(t, i);
  if (!(Number.isInteger(durationTicks) && durationTicks > 0)) throw new RangeError('durationTicks must be a positive integer');
  return t.map((f, j) => j === i ? { ...f, durationTicks } : f);
}
export function dropFrames(t, indices) {
  indices.forEach(i => check(t, i));
  const set = new Set(indices);
  const out = t.filter((_, j) => !set.has(j));
  if (!out.length) throw new RangeError('cannot drop every frame');
  return out;
}
export function duplicateFrame(t, i, copies = 1) {
  check(t, i);
  const dup = Array.from({ length: copies }, () => ({ ...t[i] }));
  return [...t.slice(0, i + 1), ...dup, ...t.slice(i + 1)];
}
// Keep frames [from, to).
export function trimFrames(t, from, to) {
  if (!(Number.isInteger(from) && Number.isInteger(to) && from >= 0 && to <= t.length && from < to))
    throw new RangeError(`bad trim range ${from}..${to} for ${t.length} frames`);
  return t.slice(from, to);
}
// ---- spans: offsets are ticks relative to the clip start; spans are [from, to) ----
function checkOffset(t, offset) {
  const total = tableDuration(t);
  if (!(Number.isInteger(offset) && offset >= 0 && offset <= total))
    throw new RangeError(`offset ${offset} out of range 0..${total}`);
}

// Make `offset` a frame boundary by dividing the entry containing it (both halves keep
// sourceFrame, including null). Returns the SAME table object if it already is a boundary.
export function splitEntryAt(t, offset) {
  checkOffset(t, offset);
  const s = tableStarts(t);
  const i = frameIndexAt(t, offset);          // -1 only when offset === total
  if (i < 0 || s[i] === offset) return t;
  const a = { ...t[i], durationTicks: offset - s[i] };
  const b = { ...t[i], durationTicks: s[i + 1] - offset };
  return [...t.slice(0, i), a, b, ...t.slice(i + 1)];
}

// Split at both ends; entries i..j-1 of `u` are exactly the span.
function isolate(t, from, to) {
  if (!(Number.isInteger(from) && Number.isInteger(to) && from < to)) throw new RangeError(`bad span ${from}..${to}`);
  checkOffset(t, from); checkOffset(t, to);
  const u = splitEntryAt(splitEntryAt(t, from), to);
  const s = tableStarts(u);
  return { u, i: s.indexOf(from), j: s.indexOf(to) };
}

// Clear: the span becomes ONE blank hold of the same total length (entries straddling the ends are
// split first; blanks outside the span are left alone).
export function clearSpan(t, from, to) {
  const { u, i, j } = isolate(t, from, to);
  const s = tableStarts(u);
  if (s[j] === s[i]) throw new RangeError(`empty span ${from}..${to}`);
  return [...u.slice(0, i), { sourceFrame: null, durationTicks: s[j] - s[i] }, ...u.slice(j)];
}

// Remove: entries in the span are deleted; the table closes up (shorter by to-from).
export function removeSpan(t, from, to) {
  const { u, i, j } = isolate(t, from, to);
  const out = [...u.slice(0, i), ...u.slice(j)];
  if (!out.length) throw new RangeError('cannot remove every frame');
  return out;
}

// Absorb: entries in the span are deleted and the neighbour's hold grows to cover them.
// Total duration unchanged. Throws if there is no frame on the requested side.
export function absorbSpan(t, from, to, into = 'previous') {
  if (into !== 'previous' && into !== 'next') throw new RangeError(`into must be 'previous' or 'next', got ${into}`);
  const { u, i, j } = isolate(t, from, to);
  const s = tableStarts(u);
  const gone = s[j] - s[i];
  const out = [...u.slice(0, i), ...u.slice(j)];
  const k = into === 'previous' ? i - 1 : i;     // index in `out` of the receiving entry
  if (k < 0 || k >= out.length) throw new RangeError(`no frame ${into === 'previous' ? 'before' : 'after'} the span`);
  out[k] = { ...out[k], durationTicks: out[k].durationTicks + gone };
  return out;
}
