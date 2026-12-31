/**
 * Un bouton qui ouvre une courte liste de choix (« ＋ Bloc », « ＋ Nouvelle ») : un
 * `<details class="pop">`, donc clavier et lecteurs d'écran d'office. Le choix, un clic
 * ailleurs ou Échap le referment ; l'écran, lui, écoute les clics de ses boutons.
 */

/**
 * @param {(s: unknown) => string} esc
 * @param {string} label
 * @param {{ label: string, attrs: string }[]} items Les attributs que l'écran lit au clic.
 * @param {string} [cls]
 */
export const popHtml = (esc, label, items, cls = '') =>
  `<details class="pop ${cls}"><summary class="btn ghost">${esc(label)}</summary><div class="pop-box">${items
    .map((i) => `<button type="button" ${i.attrs}>${esc(i.label)}</button>`)
    .join('')}</div></details>`;

/** Branche la fermeture, une fois pour la page. */
export function installPops() {
  const open = () =>
    /** @type {HTMLDetailsElement[]} */ ([...document.querySelectorAll('.pop[open]')]);
  document.addEventListener('click', (e) => {
    const at = /** @type {Element} */ (e.target);
    for (const p of open()) if (!p.contains(at) || at.closest?.('.pop-box button')) p.open = false;
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    for (const p of open()) {
      p.open = false;
      p.querySelector('summary')?.focus();
    }
  });
}
