import assert from 'node:assert/strict';
import { parseColour, splitColour, joinColour, withRgb, withAlpha, fromCanvasColour } from '../gui/colour.js';

let n = 0;
function t(name, fn) { fn(); n++; console.log('ok', name); }

t('parse expands #rgb and lowercases', () => {
  assert.deepEqual(parseColour('#ABC'), { ok: true, value: '#aabbcc' });
});
t('parse trims and lowercases #rrggbb', () => {
  assert.deepEqual(parseColour('  #FF8800 '), { ok: true, value: '#ff8800' });
});
t('parse expands #rgba', () => {
  assert.deepEqual(parseColour('#f008'), { ok: true, value: '#ff000088' });
});
t('parse keeps 8 digits but drops an opaque alpha', () => {
  assert.equal(parseColour('#FF000080').value, '#ff000080');
  assert.equal(parseColour('#ff0000ff').value, '#ff0000');
  assert.equal(parseColour('#f00f').value, '#ff0000');
});
t('parse rejects non-hex input', () => {
  for (const s of ['', 'red', '#12', '#12345', '#1234567', '#gggggg', 'ff0000', 'rgb(1,2,3)', '#']) {
    assert.deepEqual(parseColour(s), { ok: false }, s);
  }
});
t('split', () => {
  assert.deepEqual(splitColour('#ff000080'), { rgb: '#ff0000', a: 128 / 255 });
  assert.deepEqual(splitColour('#00ff00'), { rgb: '#00ff00', a: 1 });
  assert.equal(splitColour('red'), null);
  assert.equal(splitColour(undefined), null);
});
t('join quantises, clamps and omits opaque alpha', () => {
  assert.equal(joinColour('#ff0000', 1), '#ff0000');
  assert.equal(joinColour('#ff0000', 0), '#ff000000');
  assert.equal(joinColour('#ff0000', 0.5), '#ff000080');
  assert.equal(joinColour('#ff0000', 2), '#ff0000');
  assert.equal(joinColour('#ff0000', -1), '#ff000000');
});
t('withRgb keeps the alpha', () => {
  assert.equal(withRgb('#ff000080', '#00ff00'), '#00ff0080');
  assert.equal(withRgb('#ff0000', '#00ff00'), '#00ff00');
  assert.equal(withRgb('red', '#00ff00'), '#00ff00');
});
t('withAlpha keeps the rgb', () => {
  assert.equal(withAlpha('#123456', 0.5), '#12345680');
  assert.equal(withAlpha('#12345680', 1), '#123456');
  assert.equal(withAlpha('red', 0), '#00000000');
});

t('fromCanvasColour passes hex through', () => {
  assert.equal(fromCanvasColour('#ff0000'), '#ff0000');
  assert.equal(fromCanvasColour('#FF000080'), '#ff000080');
});
t('fromCanvasColour reads rgb()/rgba()', () => {
  assert.equal(fromCanvasColour('rgb(1, 2, 3)'), '#010203');
  assert.equal(fromCanvasColour('rgba(255, 0, 0, 0.5)'), '#ff000080');
  assert.equal(fromCanvasColour('rgba(255, 0, 0, 0.502)'), '#ff000080');   // what Chrome prints for byte 0x80
  assert.equal(fromCanvasColour('rgba(0, 0, 0, 0)'), '#00000000');
});
t('fromCanvasColour rejects the rest', () => {
  assert.equal(fromCanvasColour('junk'), null);
  assert.equal(fromCanvasColour('color(display-p3 1 0 0)'), null);
});

console.log(`${n} passed`);
