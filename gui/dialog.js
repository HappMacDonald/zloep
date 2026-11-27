// A reusable native <dialog> confirm. ask() resolves true (yes) or false (no / Escape). The "no"
// button has autofocus, so Enter/Space is the safe choice.
import { h } from './dom.js';

export function createConfirm({ title, body, yes, no }) {
  let resolve = null;
  const finish = ok => {
    const r = resolve; resolve = null;
    if (dlg.open) dlg.close();
    if (r) r(ok);
  };
  const noBtn = h('button', { autofocus: true, onClick: () => finish(false) }, no);
  const yesBtn = h('button', { onClick: () => finish(true) }, yes);
  const dlg = h('dialog', { class: 'confirm', onCancel: e => { e.preventDefault(); finish(false); } },
    h('h3', {}, title), h('p', {}, body), h('div', { class: 'row' }, noBtn, yesBtn));
  return {
    el: dlg,
    ask() { return new Promise(res => { resolve = res; dlg.showModal(); }); },
  };
}
