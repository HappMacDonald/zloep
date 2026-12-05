import assert from 'node:assert/strict';
import { hasNativeUndo } from '../gui/typing.js';

let n = 0;
function t(name, fn) { fn(); n++; console.log('ok', name); }

const input = type => ({ tagName: 'INPUT', type });

t('text-like inputs have native undo', () => {
  for (const type of ['text', 'search', 'url', 'tel', 'email', 'password', 'number']) {
    assert.equal(hasNativeUndo(input(type)), true, type);
  }
});
t('other inputs do not', () => {
  for (const type of ['checkbox', 'radio', 'range', 'color', 'button', 'file']) {
    assert.equal(hasNativeUndo(input(type)), false, type);
  }
});
t('textarea: only when editable', () => {
  assert.equal(hasNativeUndo({ tagName: 'TEXTAREA', readOnly: false }), true);
  assert.equal(hasNativeUndo({ tagName: 'TEXTAREA', readOnly: true }), false);
});
t('select, button, plain elements, contenteditable and null', () => {
  assert.equal(hasNativeUndo({ tagName: 'SELECT' }), false);
  assert.equal(hasNativeUndo({ tagName: 'BUTTON' }), false);
  assert.equal(hasNativeUndo({ tagName: 'DIV' }), false);
  assert.equal(hasNativeUndo({ tagName: 'DIV', isContentEditable: true }), true);
  assert.equal(hasNativeUndo(null), false);
});

console.log(`${n} passed`);
