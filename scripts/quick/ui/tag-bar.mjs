// La barre des TAGS INLINE de quick : celle du champ éditorial du site
// (`src/components/contribute/InlineTextField.tsx`, page /contribute/pros-cons),
// mêmes boutons, même syntaxe `{T/valeur}`, mêmes listes de refs
// (`buildInlineRefs`, servies par `GET /api/inline-refs`).
//
// Elle s'accroche à TOUT champ marqué `data-inline` (textarea ou input), par
// délégation : au focus, la barre se pose sous le champ ; un bouton ouvre la
// recherche, un clic insère le tag au curseur (ou à la place de la sélection)
// et le champ reçoit un `input` — l'onglet qui l'écoute voit la saisie comme
// une frappe (aperçu, savebar). Rien d'autre : la validation et l'aperçu
// restent ceux de chaque onglet.

/** Un bouton de la barre : type de tag, libellé, liste de refs (cf. InlineTextField). */
export const TOKENS = [
  { type: 'B', label: 'Buff', refsKey: 'effectBuff' },
  { type: 'D', label: 'Debuff', refsKey: 'effectDebuff' },
  { type: 'P', label: 'Character', refsKey: 'character' },
  { type: 'SK', label: 'Skill', refsKey: 'character' },
  { type: 'EE', label: 'EE', refsKey: 'characterEE' },
  { type: 'S', label: 'Stat', refsKey: 'stat' },
  { type: 'E', label: 'Element', refsKey: 'element' },
  { type: 'C', label: 'Class', refsKey: 'klass' },
  { type: 'I-I', label: 'Item', refsKey: 'item' },
  { type: 'I-W', label: 'Weapon', refsKey: 'weapon' },
  { type: 'I-A', label: 'Amulet', refsKey: 'amulet' },
  { type: 'I-T', label: 'Talisman', refsKey: 'talisman' },
  { type: 'AS', label: 'Set', refsKey: 'set' },
  { type: 'L', label: 'Link', refsKey: 'guide' },
  { type: 'U', label: 'Unlock', refsKey: 'unlock' },
  { type: 'V', label: 'Value', refsKey: 'gameValue' },
];
export const SK_SLOTS = ['S1', 'S2', 'S3', 'Passive', 'Chain'];
const MAX_OPTIONS = 60;

/**
 * @typedef {{ value: string, label: string, disabled?: true, hint?: string }} RefItem
 * @typedef {Record<string, RefItem[]>} Refs
 * @typedef {HTMLInputElement | HTMLTextAreaElement} Field
 */

/**
 * Le tag à insérer pour une ref choisie (le Skill suffixe son slot : `Nom|S2`).
 * @param {string} type
 * @param {string} value
 * @param {string} slot
 */
export const tagOf = (type, value, slot) =>
  `{${type}/${type === 'SK' ? `${value}|${slot}` : value}}`;

/**
 * Les refs d'une liste qui répondent à la recherche, bornées : d'abord celles
 * trouvées par le libellé ou la valeur, puis celles trouvées par l'aperçu
 * (`hint`) seul — un mot courant des aperçus (« story », « or ») ne noie pas
 * les noms (R-131). Chaque groupe garde l'ordre de la liste.
 * @param {RefItem[]} list
 * @param {string} query
 */
export function matchRefs(list, query) {
  const q = query.trim().toLowerCase();
  if (!q) return list.slice(0, MAX_OPTIONS);
  const byName = [];
  const byHint = [];
  for (const o of list) {
    if (o.label.toLowerCase().includes(q) || o.value.toLowerCase().includes(q)) byName.push(o);
    else if (o.hint?.toLowerCase().includes(q)) byHint.push(o);
  }
  return [...byName, ...byHint].slice(0, MAX_OPTIONS);
}

/**
 * Le texte d'un champ après insertion de `snippet` à la place de [start, end],
 * et la position du curseur après lui.
 * @param {string} text
 * @param {number} start
 * @param {number} end
 * @param {string} snippet
 */
export const spliceText = (text, start, end, snippet) => ({
  text: text.slice(0, start) + snippet + text.slice(end),
  caret: start + snippet.length,
});

/**
 * Installe la barre, une fois pour toute la page.
 * @param {{ getJson: (path: string) => Promise<any>, esc: (s: unknown) => string }} env
 */
export function installTagBar(env) {
  const { getJson, esc } = env;
  if (document.getElementById('tag-bar')) return;
  const bar = document.createElement('div');
  bar.id = 'tag-bar';
  bar.className = 'tag-bar';
  bar.hidden = true;
  bar.setAttribute('role', 'toolbar');
  bar.setAttribute('aria-label', 'Tags inline');
  document.body.append(bar);

  /** @type {Field | null} */
  let field = null;
  let sel = { start: 0, end: 0 };
  /** @type {(typeof TOKENS)[number] | null} */
  let picker = null;
  let query = '';
  let slot = 'S2';
  /** @type {Refs | null} */
  let refs = null;
  let refsError = '';
  /** @type {Promise<void> | null} */
  let loading = null;

  const loadRefs = () =>
    (loading ??= getJson('/api/inline-refs')
      .then((r) => {
        if (!r || typeof r !== 'object' || !Array.isArray(r.character))
          throw new Error('quick lancé avant ce code : le relancer');
        refs = r;
        refsError = '';
      })
      .catch((e) => {
        refsError = `Refs illisibles : ${e instanceof Error ? e.message : e}`;
        loading = null;
      })
      .then(() => draw()));

  /** Pose la barre juste sous le champ (coordonnées de page). */
  function place() {
    if (!field) return;
    if (!field.isConnected) {
      draw();
      return;
    }
    const r = field.getBoundingClientRect();
    bar.style.left = `${Math.max(4, r.left + window.scrollX)}px`;
    bar.style.top = `${r.bottom + window.scrollY + 2}px`;
    bar.style.maxWidth = `${Math.max(320, r.width)}px`;
  }

  function optionsHtml() {
    if (!picker) return '';
    if (refsError) return `<p class="tag-bar-err">${esc(refsError)}</p>`;
    if (!refs) return '<p class="lbl">chargement…</p>';
    const list = matchRefs(refs[picker.refsKey] ?? [], query);
    return list.length
      ? list
          .map(
            // Une ref `disabled` (valeur absente de ce patch, R-103) : montrée, grisée, pas insérable.
            // Une ref avec `hint` (le stage et son titre d'un `{U/…}`) : l'aperçu sous le libellé.
            (o, i) =>
              `<button type="button" class="tag-bar-opt" data-i="${i}" data-v="${esc(o.value)}"${
                o.disabled
                  ? ' disabled title="Absente de ce patch : pas insérable"'
                  : o.hint
                    ? ` title="${esc(o.hint)}"`
                    : ''
              }><span><span>${esc(o.label)}</span>${
                o.hint ? `<span class="tag-bar-hint lbl">${esc(o.hint)}</span>` : ''
              }</span><span class="mono lbl">${esc(o.value)}</span></button>`,
          )
          .join('')
      : '<p class="lbl">Aucun résultat.</p>';
  }

  function draw() {
    // Le champ redessiné par son onglet (Annuler, changement de sous-onglet) : la barre se range.
    if (field && !field.isConnected) {
      field = null;
      picker = null;
      query = '';
    }
    if (!field) {
      bar.hidden = true;
      return;
    }
    bar.hidden = false;
    const keepQuery = bar.querySelector('.tag-bar-q') === document.activeElement;
    bar.innerHTML = `<div class="tag-bar-tokens">${TOKENS.map(
      (t) =>
        `<button type="button" class="tag-bar-tk${picker?.type === t.type ? ' on' : ''}" data-tk="${esc(t.type)}" title="{${esc(
          t.type,
        )}/…}">+${esc(t.label)}</button>`,
    ).join('')}</div>${
      picker
        ? `<div class="tag-bar-pop">${
            picker.type === 'SK'
              ? `<div class="tag-bar-slots"><span class="lbl">Slot</span>${SK_SLOTS.map(
                  (s) =>
                    `<button type="button" class="tag-bar-slot${s === slot ? ' on' : ''}" data-slot="${esc(s)}">${esc(s)}</button>`,
                ).join('')}</div>`
              : ''
          }<input class="tag-bar-q" type="search" value="${esc(query)}" placeholder="Chercher : ${esc(
            picker.label.toLowerCase(),
          )}…" aria-label="Chercher une ref" autocomplete="off" /><div class="tag-bar-list">${optionsHtml()}</div></div>`
        : ''
    }`;
    place();
    const q = /** @type {HTMLInputElement | null} */ (bar.querySelector('.tag-bar-q'));
    if (q && (keepQuery || picker)) {
      q.focus();
      q.setSelectionRange(q.value.length, q.value.length);
    }
  }

  function close() {
    field = null;
    picker = null;
    query = '';
    draw();
  }

  /** @param {string} value */
  function insert(value) {
    if (!field || !picker) return;
    const f = field;
    const { text, caret } = spliceText(
      f.value,
      sel.start,
      sel.end,
      tagOf(picker.type, value, slot),
    );
    f.value = text;
    f.dispatchEvent(new Event('input', { bubbles: true }));
    picker = null;
    query = '';
    f.focus();
    f.setSelectionRange(caret, caret);
    sel = { start: caret, end: caret };
    draw();
  }

  // Un champ marqué prend la barre ; la sélection est relevée à chaque geste.
  document.addEventListener('focusin', (e) => {
    const t = e.target;
    if (bar.contains(/** @type {Node} */ (t))) return;
    if (
      (t instanceof HTMLTextAreaElement || t instanceof HTMLInputElement) &&
      t.matches('[data-inline]') &&
      !t.readOnly &&
      !t.disabled
    ) {
      if (field !== t) {
        field = t;
        picker = null;
        query = '';
      }
      sel = { start: t.selectionStart ?? t.value.length, end: t.selectionEnd ?? t.value.length };
      draw();
      return;
    }
    if (field) close();
  });
  const remember = () => {
    if (field && document.activeElement === field)
      sel = {
        start: field.selectionStart ?? field.value.length,
        end: field.selectionEnd ?? field.value.length,
      };
  };
  document.addEventListener('selectionchange', remember);
  document.addEventListener('keyup', remember, true);
  // Le champ quitté pour autre chose que la barre : elle se range.
  document.addEventListener('mousedown', (e) => {
    const t = /** @type {Node} */ (e.target);
    if (!field || bar.contains(t) || t === field) return;
    close();
  });
  // La barre ne prend pas le focus au clic d'un bouton : le champ garde sa sélection.
  bar.addEventListener('mousedown', (e) => {
    if (e.target instanceof Element && !e.target.closest('.tag-bar-q')) e.preventDefault();
  });
  bar.addEventListener('click', (e) => {
    const t = e.target instanceof Element ? e.target : null;
    const tk = t?.closest('[data-tk]');
    if (tk instanceof HTMLElement) {
      const next = TOKENS.find((x) => x.type === tk.dataset.tk) ?? null;
      picker = picker?.type === next?.type ? null : next;
      query = '';
      // Refs absentes ou en échec : un nouveau clic retente (l'erreur s'efface pendant le chargement).
      if (picker && !refs) {
        refsError = '';
        void loadRefs();
      }
      draw();
      if (!picker) field?.focus();
      return;
    }
    const sl = t?.closest('[data-slot]');
    if (sl instanceof HTMLElement && sl.dataset.slot) {
      slot = sl.dataset.slot;
      draw();
      return;
    }
    const opt = t?.closest('[data-v]');
    if (opt instanceof HTMLButtonElement && !opt.disabled && opt.dataset.v !== undefined)
      insert(opt.dataset.v);
  });
  bar.addEventListener('input', (e) => {
    if (!(e.target instanceof HTMLInputElement) || !e.target.matches('.tag-bar-q')) return;
    query = e.target.value;
    const list = bar.querySelector('.tag-bar-list');
    if (list) list.innerHTML = optionsHtml();
  });
  bar.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      picker = null;
      query = '';
      draw();
      field?.focus();
      if (field) field.setSelectionRange(sel.start, sel.end);
      e.preventDefault();
      return;
    }
    // Entrée dans la recherche : la première ref proposée.
    if (
      e.key === 'Enter' &&
      e.target instanceof HTMLInputElement &&
      e.target.matches('.tag-bar-q')
    ) {
      const first = bar.querySelector('.tag-bar-opt:not([disabled])');
      if (first instanceof HTMLElement && first.dataset.v !== undefined) insert(first.dataset.v);
      e.preventDefault();
    }
  });
  window.addEventListener('resize', place);
  document.addEventListener('scroll', place, true);
}
