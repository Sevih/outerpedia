/**
 * Les traductions d'un texte : fermées d'office, l'anglais seul se voit. « Voir les
 * traductions » en ouvre UNE langue, à côté de l'anglais, pour toute la page. Les
 * champs des cinq langues sont toujours dans la page (`.tr`, `data-lang`) : le choix
 * ne fait que montrer la bonne (`data-tr` sur `<body>`, règles dans `quick.css`), donc
 * ni la saisie ni le curseur ne bougent. `quick:langs` (sur `document`) l'annonce aux
 * écrans, qui demandent alors le rendu de la langue ouverte.
 */

let lang = 'fr';
let open = false;

/** La langue ouverte à côté de l'anglais, ou `''`. */
export const openLang = () => (open ? lang : '');

/** @param {string[]} langs */
const inner = (langs) =>
  open
    ? `<span class="seg" role="group" aria-label="Traduction affichée">${langs
        .map(
          (l) =>
            `<button type="button" data-show-lang="${l}" aria-pressed="${l === lang}">${l}</button>`,
        )
        .join(
          '',
        )}</span><button class="btn ghost sm" type="button" data-show-lang="">Masquer</button>`
    : '<button class="btn ghost sm" type="button" data-show-lang="on">Voir les traductions</button>';

/** La barre d'un écran de textes ; `langs` : les traductions, sans l'anglais. */
export const langBar = (/** @type {string[]} */ langs) =>
  `<div class="lang-bar" data-langs="${langs.join(' ')}">${inner(langs)}</div>`;

function apply() {
  if (open) document.body.dataset.tr = lang;
  else delete document.body.dataset.tr;
  for (const bar of document.querySelectorAll('.lang-bar'))
    bar.innerHTML = inner((bar.getAttribute('data-langs') ?? '').split(' '));
  document.dispatchEvent(new Event('quick:langs'));
}

/** Ouvre la langue `l` (`''` : tout refermer) — ce que « Traduire » vient de remplir, par exemple. */
export function showLang(/** @type {string} */ l) {
  if (l === openLang()) return;
  open = l !== '';
  if (l) lang = l;
  apply();
}

/** Branche les boutons des barres, une fois pour la page. */
export function installLangs() {
  document.addEventListener('click', (e) => {
    const b = /** @type {HTMLElement | null} */ (e.target)?.closest?.('[data-show-lang]');
    if (!b) return;
    const bar = b.closest('.lang-bar');
    const to = b.getAttribute('data-show-lang') ?? '';
    showLang(to === 'on' ? lang : to);
    // Le bouton cliqué vient d'être redessiné : le focus va au choix courant.
    /** @type {HTMLElement | null | undefined} */ (
      bar?.querySelector('[aria-pressed="true"], button')
    )?.focus();
  });
}
