/**
 * « Aller à… » (Ctrl K) : un écran, un héros, un guide, un effet ou un item, par le début d'un mot de son
 * nom. Les listes se lisent à la première ouverture ; une liste illisible manque, le
 * reste marche.
 *
 * @typedef {{ to: string, label: string, kind: string, icon?: string, words?: string[] }} Entry
 * @typedef {{ sources: () => Promise<Entry[]>[], go: (to: string) => void, esc: (s: unknown) => string }} Env
 */

const MAX = 12;
const plain = (/** @type {string} */ s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** 0 : le nom commence par `q` ; 1 : un de ses mots, ou un alias ; -1 : non. */
function score(/** @type {Entry} */ e, /** @type {string} */ q) {
  const name = plain(e.label);
  if (name.startsWith(q)) return 0;
  const words = name.split(/[\s:'’·/()-]+/);
  if (words.some((_, i) => words.slice(i).join(' ').startsWith(q))) return 1;
  return e.words?.some((w) => plain(w).startsWith(q)) ? 1 : -1;
}

/**
 * Les entrées qui répondent, les débuts de nom d'abord ; sans recherche, les écrans.
 * @param {Entry[]} entries
 * @param {string} query
 */
export function findEntries(entries, query) {
  const q = plain(query.trim());
  if (!q) return entries.filter((e) => e.kind === 'écran');
  const hits = entries.map((e) => ({ e, s: score(e, q) })).filter((h) => h.s >= 0);
  return hits
    .sort((a, b) => a.s - b.s)
    .slice(0, MAX)
    .map((h) => h.e);
}

/** @param {Env} env */
export function installPalette({ sources, go, esc }) {
  /** @type {Entry[]} */
  let entries = [];
  let asked = false;
  /** @type {Entry[]} */
  let shown = [];
  let at = 0;
  const box = document.createElement('dialog');
  box.className = 'palette';
  box.setAttribute('aria-label', 'Aller à');
  box.innerHTML = `<input id="palette-q" type="text" placeholder="Un écran, un héros, un guide, un effet…" aria-label="Aller à" autocomplete="off" role="combobox" aria-expanded="true" aria-controls="palette-list" /><div id="palette-list" role="listbox"></div>`;
  document.body.append(box);
  const input = /** @type {HTMLInputElement} */ (box.querySelector('input'));
  const list = /** @type {HTMLElement} */ (box.querySelector('#palette-list'));

  const draw = () => {
    list.innerHTML =
      shown
        .map(
          (e, i) =>
            `<button type="button" class="palette-row" role="option" id="palette-${i}" data-i="${i}" tabindex="-1" aria-selected="${i === at}">${e.icon ?? ''}<span>${esc(e.label)}</span><span class="lbl">${esc(e.kind)}</span></button>`,
        )
        .join('') || '<p class="empty">Rien ne correspond.</p>';
    input.setAttribute('aria-activedescendant', shown.length ? `palette-${at}` : '');
    list.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  };
  const search = () => {
    shown = findEntries(entries, input.value);
    at = 0;
    draw();
  };
  const pick = (/** @type {number} */ i) => {
    const e = shown[i];
    if (!e) return;
    box.close();
    go(e.to);
  };
  const open = () => {
    if (box.open) return;
    if (!asked) {
      asked = true;
      /** @type {Entry[][]} */
      const parts = [];
      sources().forEach((part, i) =>
        part
          .then((found) => {
            parts[i] = found;
            const was = shown[at]?.to;
            entries = parts.flat();
            shown = findEntries(entries, input.value);
            at = Math.max(
              0,
              shown.findIndex((e) => e.to === was),
            );
            draw();
          })
          .catch(() => {
            asked = false; // la prochaine ouverture réessaie
          }),
      );
    }
    input.value = '';
    search();
    box.showModal();
    input.focus();
  };

  input.oninput = search;
  input.onkeydown = (e) => {
    if (e.isComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (shown.length) at = (at + (e.key === 'ArrowDown' ? 1 : shown.length - 1)) % shown.length;
      draw();
    } else if (e.key === 'Enter') pick(at);
    else return;
    e.preventDefault();
  };
  box.onclick = (e) => {
    const row = /** @type {HTMLElement} */ (e.target).closest('[data-i]');
    if (row) pick(Number(row.getAttribute('data-i')));
    else if (e.target === box) box.close();
  };
  return open;
}
