// Tiny element builder. h('div', {class:'x', onClick: fn, style:{...}}, child, 'text', [more])
// Builds real DOM once; callers patch nodes in place with setText/setClass below.
export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k in el) el[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  append(el, children);
  return el;
}

export function append(el, kids) {
  for (const k of kids.flat(Infinity)) {
    if (k == null || k === false) continue;
    el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
  return el;
}

// Patch helpers: touch the DOM only when something actually changed.
export function setText(el, s) { s = String(s); if (el.textContent !== s) el.textContent = s; }
export function setClass(el, name, on) { if (el.classList.contains(name) !== !!on) el.classList.toggle(name, !!on); }
export function setStyle(el, prop, v) { if (el.style[prop] !== v) el.style[prop] = v; }
