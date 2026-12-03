// The Controls tab body for the project settings: the crop readout, Edit crop / Done, Clear crop.
import { h, setText, setClass } from './dom.js';

export function createCropControls({ getSettings, cropMode, clearCrop }) {
  const info = h('span', { class: 'cropinfo' });
  const editBtn = h('button', { onClick: () => cropMode.set(!cropMode.active) }, 'Edit crop');
  const clearBtn = h('button', { onClick: () => clearCrop() }, 'Clear crop');
  const el = h('div', { class: 'form hidden' }, h('span', {}, 'Crop:'), info, editBtn, clearBtn);

  function update(visible) {
    setClass(el, 'hidden', !visible);
    if (!visible) return;
    const s = getSettings(), c = s.crop;
    setText(info, c ? `${c.x}, ${c.y}  ${c.width}\u00d7${c.height}` : `none (full ${s.width}\u00d7${s.height})`);
    setText(editBtn, cropMode.active ? 'Done' : 'Edit crop');
    clearBtn.disabled = !c;
  }
  return { el, update };
}
