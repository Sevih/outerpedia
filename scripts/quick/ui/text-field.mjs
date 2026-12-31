/**
 * Un texte localisé, le même dans tous les écrans : le rendu AU-DESSUS de son champ,
 * l'anglais seul montré, et à côté la langue ouverte par « Voir les traductions »
 * (`langs.mjs`). L'écran garde ses champs (`area`), ses attributs et sa saisie ; ici, le
 * markup et ce qui dit l'état : « à retraduire », « Traduire », les langues écrites.
 */

/**
 * @typedef {{ t?: string, s?: string }} Seg
 * @typedef {object} TextField
 * @property {(s: unknown) => string} esc
 * @property {string} def L'anglais.
 * @property {string[]} others Les autres langues, dans l'ordre.
 * @property {string} [label] Ce que dit l'étiquette, au-dessus du champ anglais.
 * @property {string} [cls]
 * @property {string} [attrs] Les attributs du bloc (`data-text`…).
 * @property {(lang: string) => string} area Le champ d'une langue.
 * @property {(lang: string) => string} render Le rendu d'une langue, son bloc compris (`renderBox`).
 * @property {string} [act] Les attributs du bouton « Traduire » ; sans eux, pas de bouton.
 * @property {boolean} stale Une traduction date d'un autre anglais.
 * @property {boolean} partial Il manque une langue.
 * @property {boolean} [busy]
 * @property {string} tally « 3 / 5 ».
 * @property {string} [tools] D'autres boutons, après « Traduire ».
 * @property {string} [after] Sous le champ : les refus.
 */

/** @param {TextField} f */
export function textField(f) {
  const { esc } = f;
  return `<div class="txt ${f.cls ?? ''}" ${f.attrs ?? ''}>
    <div class="en">${f.render(f.def)}
      <div class="txt-head"><span>${esc(f.label ?? '')}</span><span class="badge warn" data-stale>${
        f.stale ? 'à retraduire' : ''
      }</span>${
        f.act
          ? `<button class="btn ghost sm" type="button" ${f.act} data-tr-one title="Traduit ce texte : les langues manquantes, ou toutes si l’anglais a changé. À relire ; rien ne s’écrit avant « Enregistrer »."${
              f.stale || f.partial ? '' : ' hidden'
            }${f.busy ? ' disabled' : ''}>Traduire</button>`
          : ''
      }${f.tools ?? ''}<span class="lbl" data-tally title="Langues écrites">${esc(f.tally)}</span></div>
      ${f.area(f.def)}</div>
    ${f.others
      .map(
        (l) =>
          `<div class="tr" data-lang="${esc(l)}">${f.render(l)}<div class="txt-head"><span>${esc(l)}</span></div>${f.area(l)}</div>`,
      )
      .join('')}
    ${f.after ?? ''}
  </div>`;
}

/** Ce qui suit une frappe, sans redessiner le champ. */
export function markField(
  /** @type {Element} */ el,
  /** @type {{ stale: boolean, partial: boolean, tally: string }} */ s,
) {
  const stale = el.querySelector('[data-stale]');
  if (stale) stale.textContent = s.stale ? 'à retraduire' : '';
  const tally = el.querySelector('[data-tally]');
  if (tally) tally.textContent = s.tally;
  const one = /** @type {HTMLElement | null} */ (el.querySelector('[data-tr-one]'));
  if (one) one.hidden = !(s.stale || s.partial);
}

/** Un rendu qui ne dirait rien de plus que le champ (du texte nu) : `plain`, caché par la feuille. */
export const plain = (/** @type {Seg[]} */ segs) =>
  segs.every((s) => s.t === 'text' && !/\*\*|<color/.test(s.s ?? ''));

/**
 * Le rendu d'un bloc, une ligne par entrée, numéroté ; vide, il le dit.
 * @param {string[]} items Le HTML de chaque ligne (`<li>` compris).
 */
export const numbered = (items) =>
  items.length ? `<ol>${items.join('')}</ol>` : '<p class="lbl">Rien d’écrit pour l’instant.</p>';

/** Une textarea prend la hauteur de son texte, là où le navigateur ne sait pas le faire seul. */
export function grow(/** @type {HTMLTextAreaElement} */ area) {
  if (globalThis.CSS?.supports?.('field-sizing', 'content') || !area.scrollHeight) return;
  area.style.height = 'auto';
  area.style.height = `${area.scrollHeight + 2}px`;
}
