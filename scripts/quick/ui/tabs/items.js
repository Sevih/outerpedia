// Écran « Items » : la liste des items du site à gauche (gemmes, matériaux, présents,
// boîtes, monnaies, costumes, créations — pas l'équipement), la fiche de celui qu'on ouvre
// à droite — nom, description, masquage, et sous « Autres réglages » l'icône et la note —,
// ou la création d'un item que les tables du jeu ne nomment pas.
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
import { itemTile } from '../gear-view.mjs';
import { langBar } from '../langs.mjs';
import { grow } from '../text-field.mjs';

let it = {
  items: [],
  unused: [],
  hasSprites: false,
  counts: {},
  types: [],
  langs: [],
  sprite: 'images/items',
  canBake: true,
  noBake: '',
};
let byId = new Map();
let current = null; // l'id de l'item dont la fiche est montrée
// Items modifiés, pas encore envoyés : id → les champs de sa fiche. Rien ne
// part tant que « Enregistrer » n'est pas cliqué, et tous partent ensemble.
const edits = new Map();
// Items CRÉÉS par « ＋ item », absents du disque : id → une ligne vierge.
const drafts = new Map();
// L'entrée curée vue au DÉBUT de la saisie : c'est à elle que le serveur compare le
// disque. Une relecture de la page, elle, montrerait déjà le changement d'un autre.
const seen = new Map();
let refused = new Map(); // items écartés au dernier enregistrement : id → pourquoi
// La réponse de la recherche : id → le champ qui a répondu. `null` : saisie
// vide, tout le catalogue reste. La règle est au serveur (celle d'Effets).
let matches = null;
let limit = 0; // le nombre de lignes dessinées (cf. `PAGE`)
let drawnBase = state.imgBase; // la base du dernier dessin (cf. `init`)

/** La liste se dessine par pages : 1 200 lignes d'un coup figeraient la frappe. */
const PAGE = 100;
/** Le délai de la recherche d'Effets : elle part après la dernière frappe. */
const SEARCH_DELAY = 200;
/** L'id d'une création, la règle du serveur : ni blanc, ni `%`, ni `/`. */
const NEW_ID = /^[^\s%/]+$/;

const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;
/** Les types du serveur, au pluriel du menu ; un type inconnu garde son nom. */
const TYPES = {
  gem: 'Gemmes',
  material: 'Matériaux',
  present: 'Présents',
  box: 'Boîtes',
  goods: 'Monnaies',
  costume: 'Costumes',
  custom: 'Créés par nous',
};
const typeName = (t) => TYPES[t] ?? t;
const env = () => ({ imgBase: state.imgBase, esc });

// ------------------------------------------------------ la tuile
/**
 * La tuile d'un item, celle de `gear-view.mjs` : le cadre de rareté de son
 * grade, son icône (sous le dossier que l'état annonce), ses étoiles.
 * Décorative : le nom est à côté.
 */
const tile = (icon, row, size) =>
  itemTile(
    env(),
    { icon, grade: row.grade, star: row.star, dir: it.sprite.replace(/^images\//, '') },
    size,
  );

// ------------------------------------------------------ le modèle
const rowOf = (id) => byId.get(id) ?? drafts.get(id);

/**
 * Les champs de la fiche, d'après l'entrée curée du disque. Une création née
 * d'un sprite (`TI_…`) part avec son icône DANS le champ (`seedIcon`) : c'est
 * sa fiche vierge, elle ne compte pas tant que rien d'autre n'y est saisi.
 */
function formOf(row) {
  const c = row.curated ?? {};
  return {
    name: { ...(c.name ?? {}) },
    desc: { ...(c.desc ?? {}) },
    icon: c.icon ?? row.seedIcon ?? '',
    hidden: Boolean(c.hidden),
    note: c.note ?? '',
  };
}

/** Ce que la fiche montre d'un item : sa copie de travail, sinon le disque. */
const workOf = (row) => edits.get(row.id) ?? formOf(row);

/** La copie de travail d'un item, créée à sa première modification. */
function touch(id) {
  if (!edits.has(id)) {
    edits.set(id, formOf(rowOf(id)));
    seen.set(id, rowOf(id).curated);
  }
  return edits.get(id);
}

const localized = (values) => {
  const out = {};
  for (const l of it.langs) {
    const text = (values[l] ?? '').trim();
    if (text) out[l] = text;
  }
  return out;
};

/**
 * Ce qui partirait : l'entrée curée que composent les champs — une langue
 * blanche n'y est pas, `hidden` seulement s'il est coché. Le serveur la ramène
 * de toute façon à son contrat (`cleanItemCurated`).
 */
function curatedOf(f) {
  const c = {};
  const name = localized(f.name);
  const desc = localized(f.desc);
  if (Object.keys(name).length) c.name = name;
  if (Object.keys(desc).length) c.desc = desc;
  if (f.icon.trim()) c.icon = f.icon.trim();
  if (f.hidden) c.hidden = true;
  if (f.note.trim()) c.note = f.note.trim();
  return c;
}

/**
 * Le texte du jeu d'un champ, là où la page le sait : le catalogue servi porte DÉJÀ ce que
 * nous avons écrit, une langue à nous y cache donc celle du jeu.
 */
const gameOf = (row, field) =>
  Object.fromEntries(
    Object.entries(row.base?.[field] ?? {}).filter(([l]) => !row.curated?.[field]?.[l]),
  );

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function changed(id) {
  const f = edits.get(id);
  const row = rowOf(id);
  return Boolean(f && row) && !same(curatedOf(f), curatedOf(formOf(row)));
}

/** Les items qui partiraient. Une création laissée vierge n'en est pas. */
const pending = () => [...edits.keys()].filter(changed);

// ------------------------------------------------------ le catalogue
/** Le filtre : sa valeur, son libellé, ce qui passe. */
const FILTERS = [
  ['nodesc', 'Sans description', (row) => !row.hasDesc],
  ['noicon', 'Sans icône', (row) => !row.icon],
  ['curated', 'Modifiés par nous', (row) => row.overridden],
  ['hidden', 'Masqués', (row) => row.hidden],
];
const SPRITES = 'sprites';

/** « Images à rattacher » : la liste laisse la place aux images que rien ne porte. */
const spriteMode = () => $('i-filter').value === SPRITES;

/** L'item passe la recherche et les filtres. */
function passes(row) {
  const type = $('i-type').value;
  if (type && row.type !== type) return false;
  const filter = FILTERS.find(([id]) => id === $('i-filter').value);
  if (filter && !filter[2](row)) return false;
  return !matches || Boolean(matches[row.id]);
}

/** Les deux menus, avec leurs comptes ; le choix en cours reste. */
function drawFilters() {
  const pick = (id, options) => {
    const now = $(id).value;
    $(id).innerHTML = options
      .map(
        ([value, label]) =>
          `<option value="${esc(value)}"${value === now ? ' selected' : ''}>${esc(label)}</option>`,
      )
      .join('');
  };
  pick('i-type', [['', 'Tous les types'], ...it.types.map((t) => [t, typeName(t)])]);
  pick('i-filter', [
    ['', 'Tous les items'],
    ...FILTERS.map(([id, label, is]) => [id, `${label} (${it.items.filter(is).length})`]),
    [
      SPRITES,
      it.hasSprites
        ? `Images à rattacher (${it.counts.unused ?? 0})`
        : 'Images à rattacher (images du jeu absentes sur ce poste)',
    ],
  ]);
}

/** Le point d'une ligne : rouge = refusée au dernier enregistrement, accent = modifiée. */
const dot = (id) =>
  refused.has(id)
    ? `<i class="dot ko" role="img" aria-label="refusé" title="${esc(refused.get(id))}"></i>`
    : changed(id)
      ? '<i class="dot edit" role="img" aria-label="modifié" title="Modifié, pas encore enregistré"></i>'
      : '';

const stars = (n) => (n > 0 ? '★'.repeat(n) : '');

/** Une ligne : l'image, le nom, le type, ce qui la distingue. */
function rowHtml(row) {
  const draft = drafts.has(row.id);
  const sub = [
    matches?.[row.id]?.field === 'id' ? row.id : '',
    row.grade === 'normal' ? typeName(row.type) : `${typeName(row.type)}, ${row.grade}`,
  ].filter(Boolean);
  const badge = draft
    ? '<span class="badge edit">nouveau</span>'
    : row.hidden
      ? '<span class="badge off">masqué</span>'
      : !row.hasDesc
        ? '<span class="badge warn">sans texte</span>'
        : row.overridden
          ? '<span class="badge off" title="Notre texte ou nos réglages remplacent ceux du jeu">modifié</span>'
          : '';
  return `<button type="button" class="row-btn" data-id="${esc(row.id)}"${row.id === current ? ' aria-current="true"' : ''}>${tile(row.icon, row, 36)}<span class="row-txt"><span>${esc(row.name || row.id)}</span><span class="lbl">${esc(sub.join(' · '))}</span></span>${badge}<span data-dot>${dot(row.id)}</span></button>`;
}

/** Une image que rien ne porte : un clic ouvre la fiche vierge de sa création. */
const spriteHtml = (sprite) =>
  `<button type="button" class="row-btn" data-sprite="${esc(sprite)}" title="Créer un item avec cette image">${tile(sprite, { grade: 'normal', star: 0 }, 36)}<span class="row-txt"><span class="mono">${esc(sprite)}</span></span></button>`;

const rowButton = (id) =>
  [...$('i-rows').querySelectorAll('.row-btn')].find((b) => b.dataset.id === id);

/** Les lignes que la liste montrerait, l'item ouvert compris : enregistré, il sortirait d'un filtre sous le curseur. */
const shownRows = () => it.items.filter((row) => passes(row) || row.id === current);

function renderList() {
  const list = $('i-rows');
  const focused = list.contains(document.activeElement) ? document.activeElement.dataset.id : null;
  const sprites = spriteMode();
  drawnBase = state.imgBase;
  // Une image n'a pas de type : le menu ne la trierait pas.
  $('i-type').disabled = sprites;
  const rows = sprites
    ? it.unused.filter((s) => !drafts.has(s) && (!matches || matches[s]))
    : shownRows();
  const left = rows.length - limit;
  list.innerHTML =
    [...drafts.values()].map(rowHtml).join('') +
      rows
        .slice(0, limit)
        .map(sprites ? spriteHtml : rowHtml)
        .join('') +
      (left > 0
        ? `<button class="btn ghost" type="button" id="i-more">Afficher ${Math.min(PAGE, left)} de plus (${left} restent)</button>`
        : '') || `<p class="empty">Aucun${sprites ? 'e image' : ' item'} ne correspond.</p>`;
  if (focused) rowButton(focused)?.focus();
}

/** Un filtre ou la recherche a bougé : le catalogue repart de sa première page. */
function refilter() {
  limit = PAGE;
  renderList();
}

function refreshBar() {
  const n = pending().length;
  const no = refused.size;
  $('i-count').innerHTML =
    (n ? `<span class="badge edit">${plural(n, 'item')} modifié${n > 1 ? 's' : ''}</span>` : '') +
    (no ? `<span class="badge ko">${no} refus</span>` : '') +
    (it.canBake || !n
      ? ''
      : '<span class="badge warn">enregistrement impossible sur ce poste (tables du jeu absentes)</span>');
  // Sans tables du jeu le serveur refuse tout le lot : inutile de l'envoyer.
  $('i-save').disabled = !n || !it.canBake;
  $('i-save').title = it.canBake ? '' : it.noBake;
  // « Annuler » retire aussi une création laissée vierge.
  $('i-reset').disabled = !n && !drafts.size && !no;
}

// ------------------------------------------------------ la fiche
function sheetBadges(row) {
  return (
    (drafts.has(row.id) ? '<span class="badge edit">nouveau</span>' : '') +
    (refused.has(row.id) ? '<span class="badge ko">refusé</span>' : '') +
    (changed(row.id) ? '<span class="badge edit">à enregistrer</span>' : '')
  );
}

const iconOf = (row, f) => f.icon.trim() || row.base?.icon || '';
const titleOf = (row, f) => (f.name.en ?? '').trim() || row.base?.name.en || row.id;

/** La clé d'un texte du jeu, qui remplit le nom ou la description dans toutes les langues. */
const keyHtml = (field, label, example) =>
  `<div class="field"><label for="i-key-${field}">${label}</label><span class="i-key"><input id="i-key-${field}" class="mono w-search" data-key="${field}" placeholder="${example}" autocomplete="off" /><button type="button" class="btn ghost" data-pull="${field}" title="Cherche cette clé dans les textes du jeu et remplit le champ dans toutes les langues">Prendre</button></span></div>`;

function renderSheet() {
  const row = rowOf(current);
  if (!row) {
    $('i-sheet').innerHTML = '<div class="empty">Choisir un item dans la liste.</div>';
    return;
  }
  const f = workOf(row);
  const base = row.base;
  const open = $('i-sheet').querySelector('.more')?.open || !base;
  const text = (field) =>
    gameField({
      env: env(),
      langs: it.langs,
      field,
      own: f[field],
      base: gameOf(row, field),
      game: Boolean(base) && row.kind !== 'custom',
    });
  $('i-sheet').innerHTML =
    `<div class="sheet-head"><span id="i-preview">${tile(iconOf(row, f), row, 56)}</span><div class="sheet-id"><h2 id="i-title">${esc(titleOf(row, f))}</h2><div class="sheet-sub"><span>${esc(typeName(row.type))}, ${esc(row.grade)}</span>${row.star > 0 ? `<span>${stars(row.star)}</span>` : ''}<span class="mono">${esc(row.id)}</span></div></div><div class="sheet-tools"><span id="i-badges">${sheetBadges(row)}</span>${langBar(it.langs.slice(1))}</div></div>
    <p class="i-err" id="i-err"${refused.has(row.id) ? '' : ' hidden'}>${esc(refused.get(row.id) ?? '')}</p>
    ${text('name')}
    ${text('desc')}
    <label class="check"><input type="checkbox" data-f="hidden"${f.hidden ? ' checked' : ''} /> Masquer sur le site</label>
    <details class="more"${open ? ' open' : ''}><summary>Autres réglages</summary>
      <div class="form">${keyHtml('name', 'Nom, d’après une clé du jeu', 'SYS_STAMINA')}${keyHtml('desc', 'Description, d’après une clé du jeu', 'SYS_DISC_TICKET_STAMINA')}</div>
      <div class="field"><label for="i-icon">Icône</label><input id="i-icon" data-f="icon" class="w-search mono" list="i-sprites" value="${esc(f.icon)}" placeholder="${esc(base?.icon || 'TI_Item_…')}" autocomplete="off" /></div>
      <div class="field i-wide"><label for="i-note">Note interne</label><textarea id="i-note" data-f="note">${esc(f.note)}</textarea></div>
      <button type="button" class="btn ghost sm" id="i-clear" title="${
        row.kind === 'custom'
          ? 'Vide la fiche : « Enregistrer » retire alors cet item, qui n’existe que chez nous'
          : 'Retire tout ce que nous avons changé'
      }">${row.kind === 'custom' ? 'Vider la fiche' : 'Tout remettre comme dans le jeu'}</button>
    </details>`;
  for (const area of $('i-sheet').querySelectorAll('.txt textarea')) grow(area);
}

// ------------------------------------------------------ la saisie
/** Après une modification de l'item montré : son point, ses badges, la savebar. */
function afterEdit() {
  const id = current;
  const row = rowOf(id);
  if (!changed(id)) edits.delete(id);
  refused.delete(id);
  const pt = rowButton(id)?.querySelector('[data-dot]');
  if (pt) pt.innerHTML = dot(id);
  $('i-badges').innerHTML = sheetBadges(row);
  $('i-err').hidden = true;
  refreshBar();
}

/** Le titre et la tuile de la fiche, d'après la saisie. */
function repaint(row, f) {
  $('i-title').textContent = titleOf(row, f);
  $('i-preview').innerHTML = tile(iconOf(row, f), row, 56);
}

$('i-sheet').oninput = (e) => {
  const el = e.target;
  const field = el.dataset?.f;
  const row = rowOf(current);
  if (!field || !row) return;
  const f = touch(current);
  if (field === 'name' || field === 'desc') gameInput(env(), el, f[field], gameOf(row, field));
  else if (field === 'hidden') f.hidden = el.checked;
  else f[field] = el.value;
  if (el.tagName === 'TEXTAREA') grow(el);
  // Une frappe ne redessine pas la fiche (le champ garde le curseur) : seuls
  // le titre et la tuile suivent.
  if (field === 'name' || field === 'icon') repaint(row, f);
  afterEdit();
};

/**
 * « Prendre » : demande au serveur le texte du jeu sous la clé saisie et pose ses
 * six langues dans le champ (nom ou description) — une langue que la clé ne
 * porte pas est vidée, comme dans l'admin.
 */
async function pull(field) {
  const row = rowOf(current);
  const input = $('i-sheet').querySelector(`[data-key="${field}"]`);
  const key = input?.value.trim();
  if (!row || !key) {
    log(['Une clé de texte du jeu (ex. SYS_STAMINA).'], false);
    return;
  }
  const id = current;
  let got;
  try {
    got = await getJson(`/api/items/text?key=${encodeURIComponent(key)}`);
  } catch (e) {
    log([`Textes du jeu indisponibles : ${e}`], false);
    return;
  }
  if (!got.text) {
    log(
      [
        `Clé de texte introuvable : ${key}${it.canBake ? '' : ' — tables du jeu absentes sur ce poste'}.`,
      ],
      false,
    );
    return;
  }
  // La fiche a pu changer pendant la requête : le texte n'est pas pour elle.
  if (id !== current) return;
  const f = touch(id);
  f[field] = Object.fromEntries(it.langs.map((l) => [l, got.text[l] ?? '']));
  afterEdit();
  renderSheet();
  log(
    [`${key} : ${field === 'name' ? 'nom posé' : 'description posée'} dans les langues du jeu.`],
    true,
  );
}

/** « Vider » : la fiche revient à la base — l'entrée curée partira vide. */
function clearSheet() {
  const row = rowOf(current);
  if (!row) return;
  // Une création n'a pas de base : elle retrouve sa fiche vierge.
  if (drafts.has(row.id)) edits.delete(row.id);
  else Object.assign(touch(row.id), { name: {}, desc: {}, icon: '', hidden: false, note: '' });
  renderSheet();
  afterEdit();
}

$('i-sheet').addEventListener('change', (e) => {
  const { f, lang } = e.target.dataset;
  if (lang) gameBlur(e.target, gameOf(rowOf(current), f));
});

$('i-sheet').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const field = 'gameBack' in b.dataset && b.closest('[data-game]').dataset.game;
  if (field) {
    touch(current)[field] = {};
    afterEdit();
    renderSheet();
    $('i-sheet').querySelector(`[data-f="${field}"]`)?.focus();
  } else if (b.dataset.pull) pull(b.dataset.pull);
  else if (b.id === 'i-clear') clearSheet();
};

$('i-sheet').onkeydown = (e) => {
  const field = e.target.dataset?.key;
  if (field && e.key === 'Enter' && !e.isComposing) {
    e.preventDefault();
    pull(field);
  }
};

// ------------------------------------------------------ la sélection
function select(id) {
  if (!rowOf(id)) return;
  current = id;
  // L'item ouvert est dans l'adresse : recharger y revient. L'id est encodé
  // tel quel — `Hero%20Piece` en ressort intact.
  history.replaceState(null, '', `#items/${encodeURIComponent(id)}`);
  // Ouvert par l'adresse, il peut être loin dans le catalogue : sa page vient.
  const at = shownRows().findIndex((row) => row.id === id);
  if (at >= limit) limit = Math.ceil((at + 1) / PAGE) * PAGE;
  renderList();
  rowButton(id)?.scrollIntoView({ block: 'nearest' });
  renderSheet();
  $('i-split').classList.add('open');
}
$('i-back').onclick = () => {
  $('i-split').classList.remove('open');
  rowButton(current)?.focus();
};

$('i-rows').onclick = (e) => {
  if (e.target.closest('#i-more')) {
    limit += PAGE;
    return renderList();
  }
  const b = e.target.closest('.row-btn');
  if (!b) return;
  if (b.dataset.sprite) create(b.dataset.sprite);
  else select(b.dataset.id);
};

// ------------------------------------------------------ la recherche
let searchTimer;
let searchSeq = 0;

/** Demande au serveur qui répond à la saisie ; seule la dernière demande se dessine. */
async function runSearch() {
  const q = $('i-q').value;
  const seq = ++searchSeq;
  if (!q.trim()) {
    matches = null;
    refilter();
    return;
  }
  try {
    const r = await getJson(`/api/items/search?q=${encodeURIComponent(q)}`);
    if (seq !== searchSeq) return;
    matches = r.matches;
  } catch (e) {
    log([`Recherche des items indisponible : ${e}`], false);
    return;
  }
  refilter();
}

$('i-q').oninput = () => {
  clearTimeout(searchTimer);
  // Champ vidé : tout revient aussitôt.
  if (!$('i-q').value.trim()) runSearch();
  else searchTimer = setTimeout(runSearch, SEARCH_DELAY);
};

$('i-type').onchange = $('i-filter').onchange = refilter;

// ------------------------------------------------------ « ＋ »
function showNew(on) {
  $('i-new-box').hidden = !on;
  $('i-add').setAttribute('aria-expanded', String(on));
  (on ? $('i-new-id') : $('i-add')).focus();
}
$('i-add').onclick = () => showNew($('i-new-box').hidden);

/**
 * Ouvre la fiche vierge d'un item créé sous cet id. Un id qui existe déjà ne
 * se crée pas, sa fiche s'ouvre ; un id nouveau se prend TEL QUEL (ni blanc,
 * ni `%`, ni `/` — la règle du serveur, qui tranche à l'enregistrement). Un id
 * de sprite (`TI_…`) pose son icône dans le champ.
 */
function create(raw) {
  const id = String(raw ?? '').trim();
  if (!id) {
    log(['Un id pour le nouvel item (ex. TI_Item_Stamina).'], false);
    return false;
  }
  if (rowOf(id)) {
    if (byId.has(id)) log([`${id} existe déjà : sa fiche est ouverte.`], true);
  } else if (!NEW_ID.test(id)) {
    log([`Id de création invalide : « ${id} » (ni espace, ni %, ni /).`], false);
    return false;
  } else {
    drafts.set(id, {
      id,
      name: '',
      type: 'custom',
      kind: 'custom',
      grade: 'normal',
      star: 0,
      icon: id.startsWith('TI_') ? id : '',
      hasDesc: false,
      hidden: false,
      overridden: false,
      base: null,
      curated: {},
      seedIcon: id.startsWith('TI_') ? id : '',
    });
  }
  refreshBar();
  select(id);
  $('i-sheet').querySelector('[data-f="name"][data-lang="en"]')?.focus();
  return true;
}

$('i-new').onclick = () => {
  if (!create($('i-new-id').value)) return;
  $('i-new-id').value = '';
  $('i-new-box').hidden = true;
  $('i-add').setAttribute('aria-expanded', 'false');
};
$('i-new-id').onkeydown = (e) => {
  if (e.key === 'Enter' && !e.isComposing) {
    e.preventDefault();
    $('i-new').click();
  } else if (e.key === 'Escape') showNew(false);
};

// ------------------------------------------------------ l'état
function renderItems() {
  drawFilters();
  renderList();
  renderSheet();
  refreshBar();
}

async function loadItems() {
  it = await getJson('/api/items/state');
  byId = new Map(it.items.map((r) => [r.id, r]));
  // Une création enregistrée est sur le disque : elle n'est plus un brouillon.
  for (const id of [...drafts.keys()]) if (byId.has(id)) drafts.delete(id);
  for (const id of [...edits.keys()]) if (!rowOf(id)) edits.delete(id);
  if (current && !rowOf(current)) current = null;
  if (!limit) limit = PAGE;
  $('i-sprites').innerHTML = it.unused.map((s) => `<option value="${esc(s)}"></option>`).join('');
}

$('i-reset').onclick = () => {
  if (!canDiscard(pending().length)) return;
  edits.clear();
  drafts.clear();
  refused.clear();
  if (current && !rowOf(current)) current = null;
  if (!current) $('i-split').classList.remove('open');
  renderItems();
};

$('i-save').onclick = async () => {
  const ids = pending();
  if (!ids.length || !it.canBake) return;
  const changes = ids.map((id) => ({
    id,
    curated: curatedOf(edits.get(id)),
    was: seen.get(id),
    ...(drafts.has(id) ? { create: true } : {}),
  }));
  $('i-save').disabled = $('i-reset').disabled = true;
  $('i-save').classList.add('busy');
  const release = hold('items');
  staleNote($('i-save').closest('.savebar'));
  log([], undefined, 'envoi des items au serveur');
  try {
    const r = await post('/api/items', { changes });
    // Le disque fait foi, que tout soit passé ou non : on le relit. Un item
    // enregistré n'est plus « modifié » ; un refusé garde sa saisie (rien à
    // retaper), marqué d'un point rouge, sa raison sur sa fiche — sauf si le
    // disque avait changé : il montre alors le disque, pour ne pas défaire
    // l'écriture d'un autre.
    refused = new Map((r.refused ?? []).map((id) => [id, r.reasons?.[id] ?? 'Refusé.']));
    await loadItems();
    for (const id of [...(r.saved ?? []), ...(r.stale ?? [])]) edits.delete(id);
    const lost = changes.filter((c) => r.stale?.includes(c.id));
    if (lost.length)
      staleNote($('i-save').closest('.savebar'), {
        shown: lost.map((c) => rowOf(c.id)?.name || c.id).join(', '),
        copy: () => lost.map(({ id, curated }) => ({ id, curated })),
      });
    // Un nom a pu changer : la recherche en cours se rejoue.
    if (matches) await runSearch();
  } finally {
    $('i-save').classList.remove('busy');
    release();
    renderItems();
  }
};

/** Quitter l'onglet avec des items en attente : sur confirmation. */
function itemsLeave() {
  const n = pending().length;
  return (
    !n ||
    confirm(
      `${plural(n, 'item')} modifié${n > 1 ? 's' : ''}, pas encore enregistré${n > 1 ? 's' : ''}. Quitter l’onglet ? Ils restent en attente tant que la page n’est pas rechargée.`,
    )
  );
}

// Le catalogue pèse plus d'un mégaoctet : lu à la PREMIÈRE venue sur l'onglet,
// pas au démarrage, puis relu à chaque venue tant que rien n'est en attente
// (un item a pu être enregistré dans l'admin, les tables du jeu arriver).
let reading = null;
let wanted = null; // l'id de `#items/<id>`, ouvert une fois l'état lu

/** Ouvre l'item que l'adresse demande, une fois la liste là. */
function openWanted() {
  if (!wanted) return;
  // L'adresse porte l'id encodé ; écrit à la main, il peut l'être tel quel.
  let id = wanted;
  try {
    if (rowOf(decodeURIComponent(wanted))) id = decodeURIComponent(wanted);
  } catch {
    /* un `%` nu : l'id est pris tel quel */
  }
  wanted = null;
  select(id);
}

function openItems() {
  // `#items/<id>` : un lien, « Aller à… ».
  wanted = /^#items\/(.+)$/.exec(location.hash)?.[1] ?? wanted;
  if (reading) return reading;
  if (byId.size && (edits.size || drafts.size)) return Promise.resolve(openWanted());
  reading = loadItems()
    .then(() => {
      renderItems();
      openWanted();
    })
    .catch((e) => {
      if (!byId.size) $('i-rows').innerHTML = '<p class="empty">Items illisibles.</p>';
      log([`Items illisibles : ${e}`], false);
    })
    .finally(() => (reading = null));
  return reading;
}

sections.register('items', {
  init: () => {
    // `#items/<id>` ouvre l'onglet sur la fiche de cet item (un lien, le banc
    // de captures). `lib.js` ne connaît que `#items` : c'est le clic sur
    // l'onglet qui l'ouvre.
    const [, open] = /^#items\/(.+)$/.exec(location.hash) ?? [];
    if (open) {
      wanted = open;
      document.querySelector('#tabs [data-tab="items"]')?.click();
    }
    // Les icônes sont sous `imgBase`, connu avec `/api/state` : redessinées
    // si l'état en annonce une autre.
    stateLoaded.then(() => {
      if (state.imgBase !== drawnBase && byId.size) renderItems();
    });
  },
  open: openItems,
  // Des items en attente ne survivent pas à un rechargement de la page.
  dirty: () => pending().length,
  canLeave: itemsLeave,
});
