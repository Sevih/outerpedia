// Écran « Effets » : la liste des effets du glossaire à gauche (buff en bleu, debuff en
// rouge), la fiche de celui qu'on ouvre à droite — son nom et sa description, le masquage,
// et sous « Autres réglages » l'icône, la nature, la famille, les clés des tags, la note —,
// ou la création d'un effet que le jeu ne nomme pas.
import {
  $,
  canDiscard,
  esc,
  getJson,
  hold,
  log,
  post,
  sections,
  staleNote,
  state,
  stateLoaded,
} from '../lib.js';
import { gameBlur, gameField, gameInput } from '../game-text.mjs';
import { effectTile } from '../gear-view.mjs';
import { langBar } from '../langs.mjs';
import { grow } from '../text-field.mjs';

let fx = {
  catalog: { pairs: [], orphanBuffs: [], orphanDebuffs: [] },
  counts: {},
  families: { buff: [], debuff: [] },
  origins: {},
  langs: [],
  icons: [],
};
let byId = new Map();
let current = null; // l'id de l'effet dont la fiche est montrée
// Effets modifiés, pas encore envoyés : id → les champs de sa fiche. Rien ne
// part tant que « Enregistrer » n'est pas cliqué, et tous partent ensemble.
const edits = new Map();
// Effets CRÉÉS par « ＋ effet », absents du disque : id → une ligne vierge.
const drafts = new Map();
// L'entrée curée vue au DÉBUT de la saisie : c'est à elle que le serveur compare le
// disque. Une relecture de la page, elle, montrerait déjà le changement d'un autre.
const seen = new Map();
let refused = new Map(); // effets écartés au dernier enregistrement : id → pourquoi
// La réponse de la recherche : id → le champ qui a répondu. `null` : saisie
// vide, tout le catalogue reste. La règle est au serveur (`effect-search`).
let matches = null;
let nature = ''; // `buff`, `debuff`, ou les deux
let drawnBase = state.imgBase; // la base du dernier dessin (cf. `init`)

/** Le délai de la recherche des tables du jeu : elle part après la dernière frappe. */
const SEARCH_DELAY = 200;

const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;
const sideOf = (isDebuff) => (isDebuff ? 'debuff' : 'buff');

// ------------------------------------------------------ l'icône
/** La tuile d'un effet, celle du site (`effectTile` de `gear-view.mjs`) : 32 px dans la liste, 48 sur la fiche. */
const env = () => ({ imgBase: state.imgBase, esc });
const tile = (icon, isDebuff, big) => effectTile(env(), icon, isDebuff, big ? 48 : 32);

// ------------------------------------------------------ le modèle
const rowOf = (id) => byId.get(id) ?? drafts.get(id);

/** Les champs de la fiche, d'après l'entrée curée du disque. */
function formOf(row) {
  const c = row.curated ?? {};
  return {
    name: { ...(c.name ?? {}) },
    desc: { ...(c.desc ?? {}) },
    icon: c.icon ?? '',
    isDebuff: c.isDebuff === undefined ? '' : String(c.isDebuff),
    tag: c.tag ?? '',
    keys: (c.keys ?? []).join(', '),
    hidden: Boolean(c.hidden),
    note: c.note ?? '',
  };
}

/** Ce que la fiche montre d'un effet : sa copie de travail, sinon le disque. */
const workOf = (row) => edits.get(row.id) ?? formOf(row);

/** La copie de travail d'un effet, créée à sa première modification. */
function touch(id) {
  if (!edits.has(id)) {
    edits.set(id, formOf(rowOf(id)));
    seen.set(id, rowOf(id).curated);
  }
  return edits.get(id);
}

const localized = (values) => {
  const out = {};
  for (const l of fx.langs) {
    const text = (values[l] ?? '').trim();
    if (text) out[l] = text;
  }
  return out;
};

/**
 * Ce qui partirait : l'entrée curée que composent les champs — un champ blanc
 * n'y est pas, les clés se séparent à la virgule ou au retour à la ligne. Le
 * serveur la ramène de toute façon à son contrat (`cleanEffectCurated`).
 */
function curatedOf(f) {
  const c = {};
  const name = localized(f.name);
  const desc = localized(f.desc);
  if (Object.keys(name).length) c.name = name;
  if (Object.keys(desc).length) c.desc = desc;
  if (f.icon.trim()) c.icon = f.icon.trim();
  if (f.isDebuff !== '') c.isDebuff = f.isDebuff === 'true';
  const keys = f.keys
    .split(/[,\n]/)
    .map((k) => k.trim())
    .filter(Boolean);
  if (keys.length) c.keys = keys;
  if (f.tag.trim()) c.tag = f.tag.trim();
  if (f.hidden) c.hidden = true;
  if (f.note.trim()) c.note = f.note.trim();
  return c;
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function changed(id) {
  const f = edits.get(id);
  const row = rowOf(id);
  return Boolean(f && row) && !same(curatedOf(f), curatedOf(formOf(row)));
}

/** Les effets qui partiraient. Une création laissée vierge n'en est pas. */
const pending = () => [...edits.keys()].filter(changed);

/** La nature EFFECTIVE d'une fiche : celle choisie, sinon l'extrait, sinon buff. */
const debuffOf = (row, f) =>
  f.isDebuff !== '' ? f.isDebuff === 'true' : Boolean(row.extracted?.isDebuff);

// ------------------------------------------------------ le catalogue
const allRows = () => {
  const { pairs, orphanBuffs, orphanDebuffs } = fx.catalog;
  return [...pairs.flatMap((p) => [p.buff, p.debuff]), ...orphanBuffs, ...orphanDebuffs];
};

/** Le filtre : sa valeur, son libellé, le compte du serveur, ce qui passe. */
const FILTERS = [
  ['nodesc', 'Sans description', 'noDesc', (row) => row.noDesc],
  ['curated', 'Modifiés par nous', 'curated', (row) => row.overridden],
  ['hidden', 'Masqués', 'hidden', (row) => row.hidden],
];

/** L'effet passe la recherche et les filtres. */
function passes(row) {
  if (nature && sideOf(row.isDebuff) !== nature) return false;
  const filter = FILTERS.find(([id]) => id === $('x-filter').value);
  if (filter && !filter[3](row)) return false;
  return !matches || Boolean(matches[row.id]);
}

/** Le filtre, avec ses comptes ; le choix en cours reste. */
function drawFilter() {
  const now = $('x-filter').value;
  $('x-filter').innerHTML =
    '<option value="">Tous les effets</option>' +
    FILTERS.map(
      ([id, label, count]) =>
        `<option value="${id}"${id === now ? ' selected' : ''}>${label} (${fx.counts[count] ?? 0})</option>`,
    ).join('');
}

/** Pourquoi la ligne sort : le champ qui a répondu à la recherche. */
function why(m) {
  if (m.field === 'id') return `id ${m.value}`;
  if (m.field === 'key') return `clé ${m.value}`;
  const lang = m.field.slice('name.'.length);
  // Le nom anglais est celui de la ligne : inutile de le redire.
  return lang === 'en' ? '' : `${lang} : ${m.value}`;
}

/** Le point d'une ligne : rouge = refusée au dernier enregistrement, accent = modifiée. */
const dot = (id) =>
  refused.has(id)
    ? `<i class="dot ko" role="img" aria-label="refusé" title="${esc(refused.get(id))}"></i>`
    : changed(id)
      ? '<i class="dot edit" role="img" aria-label="modifié" title="Modifié, pas encore enregistré"></i>'
      : '';

/** Une ligne : l'icône, le nom dans la couleur de sa nature, une précision, ce qui la distingue. */
function rowHtml(row) {
  const draft = drafts.has(row.id);
  const m = matches?.[row.id];
  const sub = [m ? why(m) : '', row.irremovable ? 'non retirable' : ''].filter(Boolean).join(', ');
  const badge = draft
    ? '<span class="badge edit">nouveau</span>'
    : row.hidden
      ? '<span class="badge off">masqué</span>'
      : !row.icon
        ? '<span class="badge ko">sans icône</span>'
        : row.noDesc
          ? '<span class="badge warn">sans texte</span>'
          : row.overridden
            ? '<span class="badge off" title="Notre texte ou nos réglages remplacent ceux du jeu">modifié</span>'
            : '';
  return `<button type="button" class="row-btn" data-id="${esc(row.id)}"${row.id === current ? ' aria-current="true"' : ''}>${tile(row.icon, row.isDebuff)}<span class="row-txt"><span class="text-${sideOf(row.isDebuff)}">${esc(row.name || row.id)}</span>${sub ? `<span class="lbl">${esc(sub)}</span>` : ''}</span>${badge}<span data-dot>${dot(row.id)}</span></button>`;
}

const rowButton = (id) =>
  [...$('x-rows').querySelectorAll('.row-btn')].find((b) => b.dataset.id === id);

function renderList() {
  const list = $('x-rows');
  const focused = list.contains(document.activeElement) ? document.activeElement.dataset.id : null;
  // L'effet ouvert garde sa ligne : enregistré, il sortirait d'un filtre sous
  // le curseur.
  const rows = allRows().filter((row) => passes(row) || row.id === current);
  drawnBase = state.imgBase;
  list.innerHTML =
    [...drafts.values(), ...rows].map(rowHtml).join('') ||
    '<p class="empty">Aucun effet ne correspond.</p>';
  if (focused) rowButton(focused)?.focus();
}

function refreshBar() {
  const n = pending().length;
  const no = refused.size;
  $('x-count').innerHTML =
    (n ? `<span class="badge edit">${plural(n, 'effet')} modifié${n > 1 ? 's' : ''}</span>` : '') +
    (no ? `<span class="badge ko">${no} refus</span>` : '');
  $('x-save').disabled = !n;
  // « Annuler » retire aussi une création laissée vierge.
  $('x-reset').disabled = !n && !drafts.size && !no;
}

// ------------------------------------------------------ la fiche
const ICONS = {
  none: '<span class="badge ko">sans icône</span>',
  wiki: '<span title="Le jeu n’en a pas : elle est choisie ici">icône du wiki</span>',
};

function sheetBadges(row) {
  return (
    (drafts.has(row.id) ? '<span class="badge edit">nouveau</span>' : '') +
    (refused.has(row.id)
      ? `<span class="badge ko" title="${esc(refused.get(row.id))}">refusé</span>`
      : '') +
    (changed(row.id) ? '<span class="badge edit">à enregistrer</span>' : '')
  );
}

/** L'effet du même nom dans l'autre sens (Increased / Reduced Speed), s'il existe. */
function mirrorOf(id) {
  const p = fx.catalog.pairs.find((x) => x.buff.id === id || x.debuff.id === id);
  return p && (p.buff.id === id ? p.debuff : p.buff);
}

/** Les familles du côté EFFECTIF ; un tag d'un autre côté reste proposé, pour ne pas l'effacer. */
function tagOptions(row, f) {
  const side = sideOf(debuffOf(row, f));
  const known = fx.families[side] ?? [];
  return (
    '<option value="">d’après le jeu</option>' +
    known
      .map(
        (o) =>
          `<option value="${esc(o.value)}"${o.value === f.tag ? ' selected' : ''}>${esc(o.label)}</option>`,
      )
      .join('') +
    (f.tag && !known.some((o) => o.value === f.tag)
      ? `<option value="${esc(f.tag)}" selected>${esc(f.tag)} (autre côté)</option>`
      : '')
  );
}

const preview = (row, f) =>
  tile(f.icon.trim() || row.extracted?.icon || '', debuffOf(row, f), true);
const titleOf = (row, f) => (f.name.en ?? '').trim() || row.extracted?.name.en || row.id;

/** Le sous-titre : la nature, l'autre sens, d'où il vient, son id. */
function subHtml(row, f) {
  const mirror = mirrorOf(row.id);
  return [
    `<span>${debuffOf(row, f) ? 'Debuff' : 'Buff'}${row.irremovable ? ', non retirable' : ''}</span>`,
    `<span>${esc(fx.origins[row.origin] ?? row.origin)}</span>`,
    `<span class="mono">${esc(row.id)}</span>`,
    ICONS[!row.icon ? 'none' : row.iconEditorial ? 'wiki' : 'game'] ?? '',
    mirror
      ? `<button class="btn ghost sm" type="button" data-open="${esc(mirror.id)}" title="L’effet dans l’autre sens">${esc(mirror.name)}</button>`
      : '',
  ].join('');
}

function renderSheet() {
  const row = rowOf(current);
  if (!row) {
    $('x-sheet').innerHTML = '<div class="empty">Choisir un effet dans la liste.</div>';
    return;
  }
  const f = workOf(row);
  const ext = row.extracted;
  const open = $('x-sheet').querySelector('.more')?.open || !ext;
  const text = (field) =>
    gameField({ env: env(), langs: fx.langs, field, own: f[field], base: ext?.[field] });
  const side = sideOf(debuffOf(row, f));
  $('x-sheet').innerHTML =
    `<div class="sheet-head"><span id="x-preview">${preview(row, f)}</span><div class="sheet-id"><h2 id="x-title" class="text-${side}">${esc(titleOf(row, f))}</h2><div class="sheet-sub" id="x-sub">${subHtml(row, f)}</div></div><div class="sheet-tools"><span id="x-badges">${sheetBadges(row)}</span>${langBar(fx.langs.slice(1))}</div></div>
    ${text('name')}
    ${text('desc')}
    <label class="check"><input type="checkbox" data-f="hidden"${f.hidden ? ' checked' : ''} /> Masquer sur le site</label>
    <details class="more"${open ? ' open' : ''}><summary>Autres réglages</summary>
      <div class="form">
        <div class="field"><label for="x-icon">Icône</label><input id="x-icon" data-f="icon" class="w-search mono" list="x-icons" value="${esc(f.icon)}" placeholder="${esc(ext?.icon || 'IG_Buff_AttackUp')}" autocomplete="off" /></div>
        <div class="field"><label for="x-isdebuff">Nature</label><select id="x-isdebuff" data-f="isDebuff">
          <option value=""${f.isDebuff === '' ? ' selected' : ''}>${ext ? `celle du jeu (${sideOf(ext.isDebuff)})` : 'buff'}</option>
          <option value="false"${f.isDebuff === 'false' ? ' selected' : ''}>buff</option>
          <option value="true"${f.isDebuff === 'true' ? ' selected' : ''}>debuff</option>
        </select></div>
        <div class="field"><label for="x-tag">Famille</label><select id="x-tag" data-f="tag">${tagOptions(row, f)}</select></div>
      </div>
      <div class="field x-wide"><label for="x-keys">Clés à nous pour les tags {B/…} et {D/…}, une par ligne</label><textarea id="x-keys" data-f="keys" class="mono" placeholder="BT_SEAL_COUNTER">${esc(f.keys)}</textarea></div>
      ${row.keys.length ? `<div class="field"><span class="lbl">Clés reconnues</span><div class="x-keys">${row.keys.map((k) => `<span class="badge mono">${esc(k)}</span>`).join('')}</div></div>` : ''}
      ${(ext?.tooltips.length ?? 0) > 1 ? `<p class="hint">Réunit les textes du jeu <span class="mono">${esc(ext.tooltips.join(', '))}</span>.</p>` : ''}
      <div class="field x-wide"><label for="x-note">Note interne</label><textarea id="x-note" data-f="note">${esc(f.note)}</textarea></div>
    </details>`;
  for (const area of $('x-sheet').querySelectorAll('.txt textarea')) grow(area);
}

// ------------------------------------------------------ la saisie
/** Après une modification de l'effet montré : son point, ses badges, la savebar. */
function afterEdit() {
  const id = current;
  const row = rowOf(id);
  if (!changed(id)) edits.delete(id);
  refused.delete(id);
  const pt = rowButton(id)?.querySelector('[data-dot]');
  if (pt) pt.innerHTML = dot(id);
  $('x-badges').innerHTML = sheetBadges(row);
  refreshBar();
}

$('x-sheet').oninput = (e) => {
  const el = e.target;
  const field = el.dataset?.f;
  const row = rowOf(current);
  if (!field || !row) return;
  const f = touch(current);
  if (field === 'name' || field === 'desc') gameInput(env(), el, f[field], row.extracted?.[field]);
  else if (field === 'hidden') f.hidden = el.checked;
  else f[field] = el.value;
  if (el.tagName === 'TEXTAREA') grow(el);
  // Une frappe ne redessine pas la fiche (le champ garde le curseur) : seuls
  // le titre, la tuile et les familles du côté effectif suivent.
  if (field === 'name') $('x-title').textContent = titleOf(row, f);
  if (field === 'icon' || field === 'isDebuff') $('x-preview').innerHTML = preview(row, f);
  if (field === 'isDebuff') {
    $('x-title').className = `text-${sideOf(debuffOf(row, f))}`;
    $('x-sub').innerHTML = subHtml(row, f);
    $('x-tag').innerHTML = tagOptions(row, f);
  }
  afterEdit();
};

$('x-sheet').onclick = (e) => {
  const to = e.target.closest('[data-open]')?.dataset.open;
  if (to) return select(to);
  const field = e.target.closest('[data-game-back]')?.closest('[data-game]').dataset.game;
  if (!field) return;
  touch(current)[field] = {};
  afterEdit();
  renderSheet();
  $('x-sheet').querySelector(`[data-f="${field}"]`)?.focus();
};
$('x-sheet').addEventListener('change', (e) => {
  const { f, lang } = e.target.dataset;
  if (lang) gameBlur(e.target, rowOf(current)?.extracted?.[f]);
});

// ------------------------------------------------------ la sélection
function select(id) {
  if (!rowOf(id)) return;
  current = id;
  // L'effet ouvert est dans l'adresse : recharger y revient.
  history.replaceState(null, '', `#effects/${encodeURIComponent(id)}`);
  renderList();
  // Ouvert par l'adresse, il peut être loin dans le catalogue.
  rowButton(id)?.scrollIntoView({ block: 'nearest' });
  renderSheet();
  $('x-split').classList.add('open');
}

$('x-rows').onclick = (e) => {
  const b = e.target.closest('.row-btn');
  if (b) select(b.dataset.id);
};
$('x-back').onclick = () => {
  $('x-split').classList.remove('open');
  rowButton(current)?.focus();
};

// ------------------------------------------------------ la recherche
let searchTimer;
let searchSeq = 0;

/** Demande au serveur qui répond à la saisie ; seule la dernière demande se dessine. */
async function runSearch() {
  const q = $('x-q').value;
  const seq = ++searchSeq;
  if (!q.trim()) {
    matches = null;
    renderList();
    return;
  }
  try {
    const r = await getJson(`/api/effects/search?q=${encodeURIComponent(q)}`);
    if (seq !== searchSeq) return;
    matches = r.matches;
  } catch (e) {
    log([`Recherche des effets indisponible : ${e}`], false);
    return;
  }
  renderList();
}

$('x-q').oninput = () => {
  clearTimeout(searchTimer);
  // Champ vidé : tout revient aussitôt.
  if (!$('x-q').value.trim()) runSearch();
  else searchTimer = setTimeout(runSearch, SEARCH_DELAY);
};

$('x-filter').onchange = renderList;
$('x-nature').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  nature = b.dataset.nature;
  for (const x of $('x-nature').children) x.setAttribute('aria-pressed', String(x === b));
  renderList();
};

// ------------------------------------------------------ « ＋ »
function showNew(on) {
  $('x-new-box').hidden = !on;
  $('x-add').setAttribute('aria-expanded', String(on));
  (on ? $('x-new-id') : $('x-add')).focus();
}
$('x-add').onclick = () => showNew($('x-new-box').hidden);

/**
 * Ouvre la fiche vierge d'un effet créé. L'id est forgé par le serveur (la
 * règle de l'admin) ; un id qui existe déjà ne se crée pas, sa fiche s'ouvre.
 */
async function newEffect() {
  const raw = $('x-new-id').value;
  if (!raw.trim()) {
    log(['Un id pour le nouvel effet (ex. UNCOUNTERABLE).'], false);
    return;
  }
  let made;
  try {
    made = await getJson(`/api/effects/id?raw=${encodeURIComponent(raw)}`);
  } catch (e) {
    log([`Création indisponible : ${e}`], false);
    return;
  }
  const { id } = made;
  if (!id) return;
  // Créé ailleurs depuis le chargement de la page : le disque est relu.
  if (made.exists && !rowOf(id)) await loadEffects().catch(() => {});
  if (rowOf(id)) {
    log([`${id} existe déjà : sa fiche est ouverte.`], true);
  } else if (made.exists) {
    log([`${id} existe déjà, mais le catalogue ne le montre pas : recharger la page.`], false);
    return;
  } else {
    drafts.set(id, {
      id,
      name: '',
      icon: '',
      isDebuff: false,
      origin: 'curated',
      iconEditorial: false,
      irremovable: false,
      tag: null,
      family: null,
      overridden: false,
      hidden: false,
      noDesc: true,
      keys: [],
      extracted: null,
      curated: {},
    });
  }
  $('x-new-id').value = '';
  showNew(false);
  refreshBar();
  select(id);
  $('x-sheet').querySelector('[data-f="name"][data-lang="en"]')?.focus();
}

$('x-new').onclick = newEffect;
$('x-new-id').onkeydown = (e) => {
  if (e.key === 'Enter' && !e.isComposing) {
    e.preventDefault();
    newEffect();
  } else if (e.key === 'Escape') showNew(false);
};

// ------------------------------------------------------ l'état
function renderEffects() {
  drawFilter();
  renderList();
  renderSheet();
  refreshBar();
}

async function loadEffects() {
  fx = await getJson('/api/effects/state');
  byId = new Map(allRows().map((r) => [r.id, r]));
  // Une création enregistrée est sur le disque : elle n'est plus un brouillon.
  for (const id of [...drafts.keys()]) if (byId.has(id)) drafts.delete(id);
  for (const id of [...edits.keys()]) if (!rowOf(id)) edits.delete(id);
  if (current && !rowOf(current)) current = null;
  $('x-icons').innerHTML = fx.icons.map((i) => `<option value="${esc(i)}"></option>`).join('');
}

$('x-reset').onclick = () => {
  if (!canDiscard(pending().length)) return;
  edits.clear();
  drafts.clear();
  refused.clear();
  if (current && !rowOf(current)) current = null;
  if (!current) $('x-split').classList.remove('open');
  renderEffects();
};

$('x-save').onclick = async () => {
  const ids = pending();
  if (!ids.length) return;
  const changes = ids.map((id) => ({
    id,
    curated: curatedOf(edits.get(id)),
    was: seen.get(id),
    ...(drafts.has(id) ? { create: true } : {}),
  }));
  $('x-save').disabled = $('x-reset').disabled = true;
  $('x-save').classList.add('busy');
  const release = hold('effects');
  staleNote($('x-save').closest('.savebar'));
  log([], undefined, 'envoi des effets au serveur');
  try {
    const r = await post('/api/effects', { changes });
    // Le disque fait foi, que tout soit passé ou non : on le relit. Un effet
    // enregistré n'est plus « modifié » ; un refusé garde sa saisie (rien à
    // retaper), marqué d'un point rouge — sauf si le disque avait changé :
    // il montre alors le disque, pour ne pas défaire l'écriture d'un autre.
    refused = new Map((r.refused ?? []).map((id) => [id, r.reasons?.[id] ?? 'Refusé.']));
    await loadEffects();
    for (const id of [...(r.saved ?? []), ...(r.stale ?? [])]) edits.delete(id);
    const lost = changes.filter((c) => r.stale?.includes(c.id));
    if (lost.length)
      staleNote($('x-save').closest('.savebar'), {
        shown: lost.map((c) => rowOf(c.id)?.name || c.id).join(', '),
        copy: () => lost.map(({ id, curated }) => ({ id, curated })),
      });
    // Un nom ou une clé a pu changer : la recherche en cours se rejoue.
    if (matches) await runSearch();
  } finally {
    $('x-save').classList.remove('busy');
    release();
    renderEffects();
  }
};

/** Quitter l'onglet avec des effets en attente : sur confirmation. */
function effectsLeave() {
  const n = pending().length;
  return (
    !n ||
    confirm(
      `${plural(n, 'effet')} modifié${n > 1 ? 's' : ''}, pas encore enregistré${n > 1 ? 's' : ''}. Quitter l’onglet ? Ils restent en attente tant que la page n’est pas rechargée.`,
    )
  );
}

sections.register('effects', {
  init: () => {
    // `#effects/<id>` ouvre l'onglet sur la fiche de cet effet (un lien, le
    // banc de captures). `lib.js` ne connaît que `#effects` : c'est le clic sur
    // l'onglet qui l'ouvre.
    const [, open] = /^#effects\/([^/]+)$/.exec(location.hash) ?? [];
    if (open) document.querySelector('#tabs [data-tab="effects"]')?.click();
    // Les icônes sont sous `imgBase`, connu avec `/api/state` : redessinées
    // si l'état en annonce une autre.
    stateLoaded.then(() => {
      if (state.imgBase !== drawnBase && byId.size) renderEffects();
    });
    return loadEffects()
      .then(() => {
        renderEffects();
        if (open) select(decodeURIComponent(open));
      })
      .catch((e) => {
        $('x-rows').innerHTML = '<p class="empty">Effets illisibles.</p>';
        log([`Effets illisibles : ${e}`], false);
      });
  },
  // `#effects/<id>` alors que la page est déjà là : « Aller à… ».
  open: () => {
    const id = decodeURIComponent(/^#effects\/(.+)$/.exec(location.hash)?.[1] ?? '');
    if (id && id !== current) select(id);
  },
  // Des effets en attente ne survivent pas à un rechargement de la page.
  dirty: () => pending().length,
  canLeave: effectsLeave,
});
