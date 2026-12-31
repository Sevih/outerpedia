// La barre des TAGS INLINE de quick : celle du champ éditorial du site
// (`src/components/contribute/InlineTextField.tsx`, page /contribute/pros-cons),
// mêmes boutons, même syntaxe `{T/valeur}`, mêmes listes de refs
// (`buildInlineRefs`, servies par `GET /api/inline-refs`).
//
// Elle s'accroche à TOUT champ marqué `data-inline` (textarea ou input), par
// délégation : au focus, la barre se pose sous le champ ; un bouton ouvre la
// recherche, un clic insère le tag au curseur (ou à la place de la sélection)
// et le champ reçoit un `input` — l'onglet qui l'écoute voit la saisie comme
// une frappe (aperçu, savebar). Taper « { » puis un nom cherche dans TOUS les
// types à la fois. Chaque proposition se montre telle que le site rendra le tag
// (`render`). Rien d'autre : la validation et l'aperçu restent ceux de chaque onglet.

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
/** Les boutons en français ; un type absent garde son libellé du site. */
const FR = /** @type {Record<string, string>} */ ({
  P: 'Héros',
  E: 'Élément',
  C: 'Classe',
  'I-W': 'Arme',
  'I-A': 'Amulette',
  AS: 'Set',
  L: 'Lien',
  U: 'Déblocage',
  V: 'Valeur',
});
const nameOf = (/** @type {{ type: string, label: string }} */ t) => FR[t.type] ?? t.label;
export const SK_SLOTS = ['S1', 'S2', 'S3', 'Passive', 'Chain'];
const MAX_OPTIONS = 60;
/** Au plus tant de propositions quand la recherche traverse tous les types. */
const MAX_ANY = 40;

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
 * Ce que « { » suivi d'un nom propose, tous types confondus : les noms qui commencent
 * par la recherche, puis ceux dont un mot commence par elle, puis ceux qui la
 * contiennent. Un héros trouvé par le début d'un mot est suivi de ses skills ; une ref
 * `disabled` n'y est pas.
 * @param {Refs} refs
 * @param {string} query
 * @returns {{ type: string, value: string, slot: string, ref: RefItem }[]}
 */
export function matchAny(refs, query) {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const hits = [];
  for (const { type, refsKey } of TOKENS) {
    if (type === 'SK') continue;
    for (const ref of refs[refsKey] ?? []) {
      if (ref.disabled) continue;
      const label = ref.label.toLowerCase();
      const words = label.split(/[\s:'’[(-]+/);
      const rank = label.startsWith(q)
        ? 0
        : words.some((w) => w.startsWith(q))
          ? 1
          : label.includes(q) || ref.value.toLowerCase().includes(q)
            ? 2
            : 3;
      if (rank < 3) hits.push({ rank, type, ref });
    }
  }
  hits.sort((a, b) => a.rank - b.rank);
  return hits
    .flatMap(({ rank, type, ref }) => [
      { type, value: ref.value, slot: '', ref },
      ...(type === 'P' && rank < 2
        ? SK_SLOTS.map((slot) => ({ type: 'SK', value: ref.value, slot, ref }))
        : []),
    ])
    .slice(0, MAX_ANY);
}

/**
 * Le « { » en cours de frappe juste avant le curseur : ce qui est tapé derrière, et ce
 * que le choix remplacera (l'accolade fermante posée après comprise). `null` : aucun,
 * ou un tag déjà typé (`{B/…`).
 * @param {string} text
 * @param {number} caret
 */
export function openBrace(text, caret) {
  const m = /\{([^{}/\n]{0,40})$/.exec(text.slice(0, caret));
  if (!m) return null;
  return {
    query: m[1],
    start: caret - m[0].length,
    end: caret + (text[caret] === '}' ? 1 : 0),
  };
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
 * Installe la barre, une fois pour toute la page. `render` : le HTML des tags demandés,
 * tels que le site les rend, dans le même ordre ; sans lui, le libellé seul.
 * @param {{ getJson: (path: string) => Promise<any>, esc: (s: unknown) => string, render?: (tags: string[]) => Promise<string[]> }} env
 */
export function installTagBar(env) {
  const { getJson, esc, render } = env;
  if (document.getElementById('tag-bar')) return;
  const bar = document.createElement('div');
  bar.id = 'tag-bar';
  bar.className = 'tag-bar';
  bar.hidden = true;
  bar.setAttribute('role', 'toolbar');
  bar.setAttribute('aria-label', 'Insérer un tag');
  document.body.append(bar);

  /** @type {Field | null} */
  let field = null;
  let sel = { start: 0, end: 0 };
  /** @type {(typeof TOKENS)[number] | null} */
  let picker = null;
  /** « { » en cours de frappe dans le champ : la recherche traverse tous les types. */
  let any = false;
  let query = '';
  let slot = 'S2';
  let at = 0; // la proposition choisie au clavier
  /** @type {Refs | null} */
  let refs = null;
  let refsError = '';
  /** @type {Promise<void> | null} */
  let loading = null;
  /** Le rendu des tags déjà demandés. @type {Map<string, string>} */
  const faces = new Map();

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
      .then(() => list()));

  /** Pose la barre sous le champ, ou au-dessus quand le bas de la fenêtre manque. */
  function place() {
    if (!field) return;
    if (!field.isConnected) {
      draw();
      return;
    }
    const r = field.getBoundingClientRect();
    const width = Math.min(window.innerWidth - 16, Math.max(560, Math.min(760, r.width)));
    bar.style.width = `${width}px`;
    bar.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - width - 8))}px`;
    const h = bar.offsetHeight;
    const under = r.bottom + 4;
    const room = under + h <= window.innerHeight - 8;
    bar.style.top = `${room || r.top - h - 4 < 8 ? Math.min(under, Math.max(8, window.innerHeight - h - 8)) : r.top - h - 4}px`;
  }

  /** Les propositions du moment. */
  function options() {
    if (!refs) return [];
    if (any) return matchAny(refs, query);
    const p = picker;
    if (!p) return [];
    return matchRefs(refs[p.refsKey] ?? [], query).map((ref) => ({
      type: p.type,
      value: ref.value,
      slot,
      ref,
    }));
  }

  /** @param {ReturnType<typeof options>[number]} o */
  const tagFor = (o) => tagOf(o.type, o.value, o.slot);

  function optionsHtml() {
    if (!picker && !any) return '';
    if (refsError) return `<p class="tag-bar-err">${esc(refsError)}</p>`;
    if (!refs) return '<p class="lbl">Chargement…</p>';
    const found = options();
    at = Math.min(at, Math.max(0, found.length - 1));
    return found.length
      ? found
          .map((o, i) => {
            // Une ref `disabled` (valeur absente de ce patch, R-103) : montrée, grisée, pas insérable.
            // Une ref avec `hint` (le stage et son titre d'un `{U/…}`) : l'aperçu sous le libellé.
            const { label, hint, disabled } = o.ref;
            const face = faces.get(tagFor(o));
            const kind = any
              ? nameOf(/** @type {any} */ (TOKENS.find((t) => t.type === o.type)))
              : '';
            const title = disabled ? 'Absente de ce patch : pas insérable' : (hint ?? '');
            return `<button type="button" class="tag-bar-opt${i === at ? ' on' : ''}" data-i="${i}" data-v="${esc(o.value)}"${
              disabled ? ' disabled' : ''
            }${title ? ` title="${esc(title)}"` : ''}><span class="tag-bar-face">${face || esc(label)}</span>${
              // Le rendu ne redit pas toujours la ref : une valeur du jeu s'y réduit à un nombre.
              face && (o.type === 'V' || o.type === 'L')
                ? `<span class="lbl">${esc(label)}</span>`
                : ''
            }${hint ? `<span class="tag-bar-hint lbl">${esc(hint)}</span>` : ''}${
              kind
                ? `<span class="tag-bar-kind lbl">${esc(kind)}${o.type === 'SK' ? ` ${esc(o.slot)}` : ''}</span>`
                : ''
            }</button>`;
          })
          .join('')
      : `<p class="lbl">${any && !query.trim() ? 'Tape un nom : buff, héros, item…' : 'Aucun résultat.'}</p>`;
  }

  /** Demande le rendu des propositions montrées qui ne l'ont pas encore. */
  function askFaces() {
    if (!render) return;
    const tags = options()
      .filter((o) => !o.ref.disabled)
      .map(tagFor)
      .filter((t) => !faces.has(t));
    if (!tags.length) return;
    for (const t of tags) faces.set(t, ''); // demandé
    render(tags)
      .then((html) => tags.forEach((t, i) => faces.set(t, html[i] ?? '')))
      .then(() => list(false))
      .catch(() => {
        for (const t of tags) faces.delete(t);
      });
  }

  /** La liste seule : le champ de recherche garde le curseur. */
  function list(ask = true) {
    const el = bar.querySelector('.tag-bar-list');
    if (!el) return;
    el.innerHTML = optionsHtml();
    el.querySelector('.on')?.scrollIntoView?.({ block: 'nearest' });
    place();
    if (ask) askFaces();
  }

  function draw() {
    // Le champ redessiné par son onglet (Annuler, changement de sous-onglet) : la barre se range.
    if (field && !field.isConnected) reset(null);
    if (!field) {
      bar.hidden = true;
      return;
    }
    bar.hidden = false;
    const tokens = `<div class="tag-bar-tokens">${TOKENS.map(
      (t) =>
        `<button type="button" class="tag-bar-tk${picker?.type === t.type ? ' on' : ''}" data-tk="${esc(t.type)}" title="{${esc(
          t.type,
        )}/…}" aria-pressed="${picker?.type === t.type}">${esc(nameOf(t))}</button>`,
    ).join('')}</div>`;
    const slots =
      picker?.type === 'SK'
        ? `<div class="seg" role="group" aria-label="Skill">${SK_SLOTS.map(
            (s) =>
              `<button type="button" class="tag-bar-slot" data-slot="${esc(s)}" aria-pressed="${s === slot}">${esc(s)}</button>`,
          ).join('')}</div>`
        : '';
    bar.innerHTML = `${any ? '' : tokens}${
      picker
        ? `<div class="tag-bar-find">${slots}<input class="tag-bar-q" type="search" value="${esc(query)}" placeholder="Chercher : ${esc(
            nameOf(picker).toLowerCase(),
          )}…" aria-label="Chercher un tag" autocomplete="off" /></div>`
        : ''
    }${picker || any ? '<div class="tag-bar-list"></div>' : ''}`;
    list();
    place();
    const q = /** @type {HTMLInputElement | null} */ (bar.querySelector('.tag-bar-q'));
    if (q) {
      q.focus();
      q.setSelectionRange(q.value.length, q.value.length);
    }
  }

  /** Plus rien d'ouvert, sur le champ `f` (ou aucun). @param {Field | null} f */
  function reset(f) {
    field = f;
    picker = null;
    any = false;
    query = '';
    at = 0;
  }
  function close() {
    reset(null);
    draw();
  }

  /** @param {ReturnType<typeof options>[number] | undefined} o */
  function insert(o) {
    if (!field || !o || o.ref.disabled) return;
    const f = field;
    const { text, caret } = spliceText(f.value, sel.start, sel.end, tagFor(o));
    reset(f);
    f.value = text;
    f.focus();
    f.setSelectionRange(caret, caret);
    sel = { start: caret, end: caret };
    f.dispatchEvent(new Event('input', { bubbles: true }));
    draw();
  }

  /** Lit les refs ; en échec, un nouveau geste retente (l'erreur s'efface pendant le chargement). */
  const needRefs = () => {
    if (refs) return;
    refsError = '';
    void loadRefs();
  };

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
      if (field !== t) reset(t);
      remember(t);
      draw();
      return;
    }
    if (field) close();
  });
  const remember = (/** @type {Field} */ f) => {
    sel = { start: f.selectionStart ?? f.value.length, end: f.selectionEnd ?? f.value.length };
  };
  // Pendant un « { », la place à remplacer est celle de l'accolade, pas le curseur.
  const follow = () => {
    if (field && !any && document.activeElement === field) remember(field);
  };
  document.addEventListener('selectionchange', follow);
  document.addEventListener('keyup', follow, true);
  // La frappe : « { » ouvre la recherche dans tous les types, « / » ou « } » la referme.
  document.addEventListener('input', (e) => {
    if (!field || e.target !== field) return;
    const caret = field.selectionStart ?? field.value.length;
    const brace = openBrace(field.value, caret);
    if (!brace) {
      const was = any;
      if (was) reset(field);
      remember(field);
      if (was) draw();
      else place();
      return;
    }
    const was = any;
    any = true;
    picker = null;
    query = brace.query;
    at = 0;
    sel = { start: brace.start, end: brace.end };
    needRefs();
    if (was) list();
    else draw();
  });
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
      at = 0;
      if (picker) needRefs();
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
    const opt = t?.closest('[data-i]');
    if (opt instanceof HTMLButtonElement && !opt.disabled) insert(options()[Number(opt.dataset.i)]);
  });
  bar.addEventListener('input', (e) => {
    if (!(e.target instanceof HTMLInputElement) || !e.target.matches('.tag-bar-q')) return;
    query = e.target.value;
    at = 0;
    list();
  });
  // Le clavier, dans la recherche comme dans le champ pendant un « { » : ↑ ↓ parcourent,
  // Entrée insère (Tab aussi depuis le champ), Échap referme.
  document.addEventListener(
    'keydown',
    (e) => {
      if (!field || (!picker && !any) || e.isComposing) return;
      const inBar = bar.contains(/** @type {Node} */ (e.target));
      if (!inBar && e.target !== field) return;
      const found = options();
      if (e.key === 'Escape') {
        const f = field;
        reset(f);
        draw();
        f.focus();
        f.setSelectionRange(sel.end, sel.end);
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (!found.length) return;
        at = (at + (e.key === 'ArrowDown' ? 1 : found.length - 1)) % found.length;
        list();
      } else if (
        (e.key === 'Enter' && !(inBar && e.target instanceof HTMLButtonElement)) ||
        (e.key === 'Tab' && any)
      ) {
        // Rien à insérer : la touche garde son sens dans le champ.
        const o = found[at]?.ref.disabled ? found.find((x) => !x.ref.disabled) : found[at];
        if (!o) return;
        insert(o);
      } else return;
      e.preventDefault();
      e.stopPropagation();
    },
    true,
  );
  window.addEventListener('resize', place);
  document.addEventListener(
    'scroll',
    (e) => {
      if (!bar.contains(/** @type {Node} */ (e.target))) place();
    },
    true,
  );
}
