import assert from 'node:assert/strict';
import { blankRuns, blankGradient } from '../gui/blankruns.js';

let passed = 0;
function t(name, fn) { fn(); passed++; console.log('ok ' + name); }

const F = (s, d) => ({ sourceFrame: s, durationTicks: d });

t('blankRuns: none', () => {
  assert.deepEqual(blankRuns([F(0, 100), F(1, 100)]), []);
});

t('blankRuns: one run in the middle, as table offsets', () => {
  assert.deepEqual(blankRuns([F(0, 100), F(null, 200), F(1, 100)]), [[100, 300]]);
});

t('blankRuns: adjacent blank entries merge, separate runs stay separate', () => {
  assert.deepEqual(blankRuns([F(null, 100), F(null, 50), F(2, 100), F(null, 100)]), [[0, 150], [250, 350]]);
});

t('blankRuns: an all-blank table is one run', () => {
  assert.deepEqual(blankRuns([F(null, 100)]), [[0, 100]]);
});

t('blankGradient is empty without blanks', () => {
  assert.equal(blankGradient([F(0, 100), F(1, 100)], 'red'), '');
});

t('blankGradient: a middle run gets transparent stops on both sides', () => {
  assert.equal(blankGradient([F(0, 100), F(null, 200), F(1, 100)], 'red'),
    'linear-gradient(to right, transparent 0% 25%, red 25% 75%, transparent 75% 100%)');
});

t('blankGradient: runs at both ends have no leading or trailing transparent stop', () => {
  assert.equal(blankGradient([F(null, 100), F(1, 100), F(null, 100)], 'c'),
    'linear-gradient(to right, c 0% 33.3333%, transparent 33.3333% 66.6667%, c 66.6667% 100%)');
});

console.log(`${passed} passed`);
