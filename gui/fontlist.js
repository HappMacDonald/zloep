// "Load installed fonts": owns a <datalist> of font families for the family field, filled from
// queryLocalFonts() (needs a permission; ~3 s; done once per session). Generic families are always listed.
import { h, setText, setClass } from './dom.js';
import { uniqueFamilies } from './fontnames.js';

const GENERIC = ['sans-serif', 'serif', 'monospace'];

export function createFontList() {
  const datalist = h('datalist', { id: 'zloep-fonts' });
  const status = h('span', { class: 'fontstatus' });
  const button = h('button', {
    type: 'button', title: 'Ask Chrome for the installed font families (once per session)',
    onClick: () => load(false),
  }, 'Load installed fonts');
  let state = 'idle';                                   // idle | loading | done

  const fill = names => datalist.replaceChildren(...[...GENERIC, ...names].map(n => h('option', { value: n })));
  fill([]);

  async function load(quiet) {
    if (state !== 'idle') return;
    state = 'loading';
    button.disabled = true;
    setText(status, 'loading\u2026');
    try {
      const names = uniqueFamilies(await queryLocalFonts());
      fill(names);
      state = 'done';
      setClass(button, 'hidden', true);
      setText(status, `${names.length} installed families`);
    } catch (e) {
      state = 'idle';
      button.disabled = false;
      setText(status, quiet ? '' : `Couldn't load fonts: ${e.message ?? e}`);
    }
  }

  // If the permission is already granted, load without being asked (quietly: on failure the button stays).
  async function loadIfGranted() {
    try {
      const p = await navigator.permissions.query({ name: 'local-fonts' });
      if (p.state === 'granted') await load(true);
    } catch { /* not queryable: the button still works */ }
  }

  return { datalist, button, status, loadIfGranted };
}
