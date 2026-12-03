import assert from 'node:assert/strict';
import { uniqueFamilies } from '../gui/fontnames.js';

let n = 0;
function t(name, fn) { fn(); n++; console.log('ok', name); }

t('dedupes case-insensitively, keeps the first spelling, sorts', () => {
  const faces = [{ family: 'Arial' }, { family: 'arial' }, { family: 'Zapf' }, { family: 'Calibri' }, { family: 'Arial' }];
  assert.deepEqual(uniqueFamilies(faces), ['Arial', 'Calibri', 'Zapf']);
});
t('skips empty, blank, missing and non-string families, and trims', () => {
  assert.deepEqual(uniqueFamilies([{ family: '' }, { family: '  ' }, {}, null, { family: 5 }, { family: ' Segoe UI ' }]), ['Segoe UI']);
});
t('empty input', () => {
  assert.deepEqual(uniqueFamilies([]), []);
});

console.log(`${n} passed`);
