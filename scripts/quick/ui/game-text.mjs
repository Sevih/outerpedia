/**
 * Un texte que le JEU fournit et que nous pouvons remplacer (le nom et la description
 * d'un effet, d'un item). Le champ montre toujours le texte affiché sur le site : le
 * nôtre, sinon celui du jeu. Seul ce qui s'écarte du jeu est gardé : le champ vidé, ou
 * revenu au texte du jeu, ne porte plus rien à nous.
 */
import { gameText } from './gear-view.mjs';
import { textField } from './text-field.mjs';

/**
 * @typedef {Record<string, string>} Localized
 * @typedef {object} GameField
 * @property {{ imgBase: string, esc: (s: unknown) => string }} env
 * @property {string[]} langs L'anglais d'abord.
 * @property {'name' | 'desc'} field
 * @property {Localized} own Ce que nous écrivons.
 * @property {Localized} [base] Ce que le jeu écrit, là où la page le sait.
 * @property {boolean} [game] Le jeu en fournit un : « Remettre le texte du jeu » s'y propose.
 */

const LABELS = { name: 'Nom', desc: 'Description' };

// Le jeu écrit ses sauts de ligne `\\n`, en toutes lettres : le champ les montre, la valeur
// gardée les reprend ainsi.
const shown = (/** @type {string} */ s) => s.replace(/\\n/g, '\n');
const kept = (/** @type {string} */ s) => s.replace(/\r?\n/g, '\\n');

/** Le rendu d'une description ; sans couleur, le champ le dit déjà. */
const render = (/** @type {GameField['env']} */ env, /** @type {string} */ text) =>
  `<div class="render${/<color/.test(text) ? '' : ' plain'}">${gameText(env, text)}</div>`;

/** Un texte à nous, dans une langue au moins. */
const ours = (/** @type {Localized} */ own) => Object.values(own).some((s) => s.trim());

/** @param {GameField} f */
export function gameField({ env, langs, field, own, base, game = Boolean(base) }) {
  const { esc } = env;
  const text = (/** @type {string} */ l) => own[l] || base?.[l] || '';
  const attrs = (/** @type {string} */ l) =>
    `data-f="${field}" data-lang="${esc(l)}" aria-label="${LABELS[field]} (${esc(l)})"${
      game && l === langs[0] ? ' placeholder="Texte du jeu"' : ''
    }`;
  return textField({
    esc,
    def: langs[0],
    others: langs.slice(1),
    label: LABELS[field],
    attrs: `data-game="${field}"`,
    render: (l) => (field === 'desc' ? render(env, text(l)) : ''),
    area: (l) =>
      field === 'name'
        ? `<input ${attrs(l)} value="${esc(text(l))}" autocomplete="off" />`
        : `<textarea ${attrs(l)}>${esc(shown(text(l)))}</textarea>`,
    tools: game
      ? `<button class="btn ghost sm" type="button" data-game-back title="Retire notre texte, dans toutes les langues"${
          ours(own) ? '' : ' hidden'
        }>Remettre le texte du jeu</button>`
      : '',
    stale: false,
    partial: false,
    tally: '',
  });
}

/**
 * Ce qui suit une frappe : ce que NOUS écrivons de cette langue (vide : le texte du jeu
 * suffit), le rendu, le bouton.
 * @param {GameField['env']} env
 * @param {HTMLInputElement | HTMLTextAreaElement} el
 * @param {Localized} own
 * @param {Localized} [base]
 */
export function gameInput(env, el, own, base) {
  const lang = el.dataset.lang ?? '';
  const value = kept(el.value);
  own[lang] = value.trim() === (base?.[lang] ?? '').trim() ? '' : value;
  const box = el.closest('.en, .tr')?.querySelector('.render');
  if (box) box.outerHTML = render(env, own[lang].trim() ? own[lang] : (base?.[lang] ?? ''));
  const back = /** @type {HTMLElement | null} */ (
    el.closest('[data-game]')?.querySelector('[data-game-back]')
  );
  if (back) back.hidden = !ours(own);
}

/** Un champ laissé vide reprend le texte du jeu, celui que le site montrera. */
export function gameBlur(
  /** @type {HTMLInputElement | HTMLTextAreaElement} */ el,
  /** @type {Localized | undefined} */ base,
) {
  const text = base?.[el.dataset.lang ?? ''];
  if (text && !el.value.trim()) el.value = shown(text);
}
