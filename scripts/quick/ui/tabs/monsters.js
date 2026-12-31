// Écran « Monstres » : la liste à gauche — ceux que les guides désignent d'abord, puis ceux
// du site, les stages d'un même boss sur une seule ligne —, à droite le monstre ouvert et
// les effets affichés sur les skills de son kit (`data/curated/monster-skills.json`) : ✕
// masque une chip sur sa carte, « rétablir » la rend, « ＋ effet » en ajoute une du
// glossaire, et le menu d'une chip la pose sur une autre carte du kit. Une barre, un
// enregistrement, un commit. Les stats, l'intégration et les versions d'un monstre sont sur
// sa fiche d'« Extraction » : l'en-tête y mène.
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
import { effectTile, gameText } from '../gear-view.mjs';
import { heroFilters, openHeroPicker } from '../hero-picker.mjs';

// Les types, dans l'ordre du menu : les boss d'abord.
const TYPES = [
  ['boss', 'Boss'],
  ['area_boss', 'Area boss'],
  ['season_boss', 'Season boss'],
  ['named', 'Named'],
  ['monster', 'Monstre'],
];
// « Autres modes » : un spawn dans un mode qu'aucun groupe ne range (les skirmish du Monad
// Gate, que le damage calc écarte). Une valeur qu'aucune clé de mode (un slug) ne prend.
const OTHER_MODES = '*autres';
// « Sans mode » : un monstre sans aucun spawn (un add invoqué).
const NO_MODE = '*aucun';
/** La liste se dessine par pages : 800 lignes d'un coup figeraient la frappe. */
const PAGE = 100;
// Les deux sections par carte du curé, sous leurs noms.
const KIT = { hide: 'chipHide', add: 'chipAdd' };

let roster = null; // `/api/monsters/roster`, lu à la première venue : la liste
let groups = []; // ses lignes : les monstres de même nom, aux mêmes modes
let limit = PAGE; // le nombre de lignes dessinées
let asked = false; // le roster est demandé, ou là
let sheet = null; // l'état du monstre ouvert (`/api/monsters/state`)
let wanted = null; // le monstre que le hash demande, tant qu'il n'est pas demandé
let wantedMode = null; // le mode de jeu que le hash demande, tant que la liste n'est pas là
let loading = null; // le monstre en cours de chargement
// Les chips déplacées, pas encore envoyées : buff → sa carte, `null` = par défaut.
let own = {};
// Par carte, les buffs masqués (`hide`) et les effets ajoutés (`add`) tels
// qu'ils partiraient. Une carte absente : ce que le disque porte.
const kit = { hide: {}, add: {} };
// Refus du dernier enregistrement : `kit:<carte>`, ou `kit` pour l'envoi entier.
let refused = new Map();
const fxFilters = heroFilters(); // ceux du picker d'effets
const nameWords = new Map(); // id → les mots de son nom, pour la recherche
const modeLabels = new Map(); // la clé d'un mode de jeu → son titre
let drawnBase = state.imgBase; // la base des images du dernier dessin (cf. `init`)

const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;
const typeLabel = (type) => TYPES.find(([t]) => t === type)?.[1] ?? type;
/** Une image que le serveur a résolue : relative (`/images/…`), elle passe sous `imgBase`. */
const srcAt = (path) => esc(path.startsWith('/') ? `${state.imgBase}${path}` : path);

// ------------------------------------------------------ le modèle
const chipOf = (buff) => sheet.kit.chips.find((c) => c.buff === buff);
const cardOf = (id) => sheet.kit.cards.find((c) => c.id === id);
const cardLabel = (card) => `${card.name || '(sans nom)'} · ${card.type}`;

// La place d'une chip : la carte que le curé lui pose (`chipOwner`), sinon
// celles que les règles lui donnent.
const ownerBase = (buff) => sheet.disk.chipOwner[buff] ?? null;
const ownerNow = (buff) => (buff in own ? own[buff] : ownerBase(buff));
const placesOf = (chip) => (ownerNow(chip.buff) ? [ownerNow(chip.buff)] : chip.defaultCards);

const kitBase = (kind, card) => sheet.disk[KIT[kind]][card] ?? [];
const kitNow = (kind, card) => kit[kind][card] ?? kitBase(kind, card);
/** Ce qui sépare deux listes de refs : celles de l'une que l'autre n'a pas. */
const apart = (a, b) =>
  a.filter((x) => !b.includes(x)).length + b.filter((x) => !a.includes(x)).length;
/** Les chips d'une carte masquées, rétablies, ajoutées ou retirées depuis le disque. */
const cardChanges = (card) =>
  apart(kitNow('hide', card), kitBase('hide', card)) +
  apart(kitNow('add', card), kitBase('add', card));
/** Une carte porte-t-elle un changement : une de ses listes, ou une chip qui en part ou y arrive. */
const cardMoved = (card) =>
  cardChanges(card.id) > 0 ||
  Object.keys(own).some((buff) => {
    const chip = chipOf(buff);
    const before = ownerBase(buff) ? [ownerBase(buff)] : (chip?.defaultCards ?? []);
    return Boolean(chip) && [...before, ...placesOf(chip)].includes(card.id);
  });
/** Ce que compte la savebar : chaque chip déplacée, masquée, rétablie, ajoutée ou retirée. */
const changes = () =>
  sheet ? Object.keys(own).length + sheet.kit.cards.reduce((n, c) => n + cardChanges(c.id), 0) : 0;

/** Pose une liste d'une carte : revenue à celle du disque, elle n'est plus modifiée. */
function kitSet(kind, card, list) {
  if (apart(list, kitBase(kind, card))) kit[kind][card] = list;
  else delete kit[kind][card];
  refused.delete(`kit:${card}`);
  refused.delete('kit');
}

/**
 * Pose une chip sur une carte (`null` : par défaut). Revenue à ce que le
 * disque porte, elle n'est plus déplacée. Sur sa carte cible elle est montrée :
 * elle n'y reste pas masquée (la règle de l'éditeur de l'admin).
 */
function setOwner(buff, target) {
  if (target === ownerBase(buff)) delete own[buff];
  else own[buff] = target;
  if (target && kitNow('hide', target).includes(buff))
    kitSet(
      'hide',
      target,
      kitNow('hide', target).filter((r) => r !== buff),
    );
  refused.delete('kit');
}

/** La saisie que le disque porte maintenant, ou dont la carte ou la chip n'est plus : oubliée. */
function prune() {
  for (const buff of Object.keys(own))
    if (!chipOf(buff) || own[buff] === ownerBase(buff) || (own[buff] && !cardOf(own[buff])))
      delete own[buff];
  for (const kind of Object.keys(KIT))
    for (const card of Object.keys(kit[kind]))
      if (!cardOf(card) || !apart(kit[kind][card], kitBase(kind, card))) delete kit[kind][card];
}

/** Toute la saisie en attente, abandonnée. */
function forget() {
  own = {};
  kit.hide = {};
  kit.add = {};
}

/**
 * Les chips d'une carte : celles qui y sont PLACÉES (visibles ou masquées), puis
 * celles que la carte masque alors qu'elles sont montrées ailleurs — un
 * masquage resté du fichier, qu'on peut lever.
 */
function cardChips(card) {
  const hidden = kitNow('hide', card.id);
  const here = sheet.kit.chips.filter((c) => placesOf(c).includes(card.id));
  const stray = sheet.kit.chips.filter((c) => hidden.includes(c.buff) && !here.includes(c));
  return { here, stray };
}

// ------------------------------------------------------ l'en-tête
/** Le stage d'un monstre, tel que le menu le nomme ; son id quand un autre porte le même. */
function stageLabel(m, group) {
  const name = (m.zones ?? []).join(', ') || m.id;
  const twin = group.some((x) => x !== m && (x.zones ?? []).join(', ') === name);
  return twin ? `${name} (${m.id})` : name;
}

/** Le monstre ouvert : son image, son nom, où on l'affronte, son stage, les guides qui l'utilisent. */
function who() {
  const m = sheet?.monster;
  drawnBase = state.imgBase;
  if (!m) {
    $('m-who').innerHTML = '<div class="empty">Choisir un monstre dans la liste.</div>';
    return;
  }
  const group = groupOf(m.id)?.rows ?? [];
  const stages =
    group.length > 1
      ? `<label class="field m-stage"><span>Stage</span><select id="m-stage">${group
          .map(
            (x) =>
              `<option value="${esc(x.id)}"${x.id === m.id ? ' selected' : ''}>${esc(stageLabel(x, group))}</option>`,
          )
          .join('')}</select></label>`
      : '';
  $('m-who').innerHTML =
    `<div class="sheet-head"><img class="m-face" src="${srcAt(m.icon)}" alt="" aria-hidden="true" width="56" height="56" />
      <div class="sheet-id"><h2>${esc(m.name)}</h2><div class="sheet-sub">${[
        m.place,
        group.length > 1 ? '' : m.zones?.join(', '),
        typeLabel(m.type),
      ]
        .filter(Boolean)
        .map((t) => `<span>${esc(t)}</span>`)
        .join('')}<span class="mono">${esc(m.id)}</span></div></div>
      <div class="sheet-tools">${stages}<a class="btn ghost sm" href="#extractor/monster/${esc(m.id)}" data-go="extractor/monster/${esc(m.id)}" title="Ses stats, son intégration et ses versions">Voir dans Extraction</a></div></div>
    <div class="m-guides"><span class="lbl">${m.guides.length ? 'Utilisé par' : 'Aucun guide ne l’utilise'}</span>${m.guides
      .map(
        (g) =>
          `<a class="badge edit" href="${esc(sheet.guideBase)}/${esc(g.category)}/${esc(g.slug)}" target="_blank" rel="noopener">${esc(g.title)}</a>`,
      )
      .join('')}</div>`;
}

function bar() {
  const n = changes();
  const no = refused.size;
  $('m-bar').hidden = !sheet;
  $('m-count').innerHTML =
    `${n ? `<span class="badge edit">${plural(n, 'changement')}</span>` : ''}${
      no ? `<span class="badge ko">${no} refus</span>` : ''
    }`;
  $('m-save').disabled = $('m-reset').disabled = !n;
}

// ------------------------------------------------------ les cartes du kit
/** La tuile d'un effet, celle du site (`effectTile` de `gear-view.mjs`) : 22 px sur une chip, 28 dans le picker. */
const fxTile = (icon, isDebuff, px = 22) =>
  effectTile({ imgBase: state.imgBase, esc }, icon, isDebuff, px);

/** Le refus d'une clé, sous sa carte ; vide, la ligne ne s'affiche pas. */
const err = (key) => `<p class="m-err" data-err="${esc(key)}">${esc(refused.get(key) ?? '')}</p>`;

/**
 * Le menu d'une chip : la carte du kit où la poser. Sans réglage il invite
 * (« sur la carte… ») ; déplacée, il montre sa carte, et « par défaut » la rend
 * aux règles.
 */
function moveHtml(chip) {
  const at = ownerNow(chip.buff);
  return `<select class="m-move${at !== ownerBase(chip.buff) ? ' dirty' : ''}" data-move="${esc(chip.buff)}" aria-label="Carte de ${esc(chip.name)}" title="Poser cette chip sur une autre carte du kit"><option value=""${
    at ? '' : ' selected'
  }>${at ? 'par défaut' : 'sur la carte…'}</option>${sheet.kit.cards
    .map(
      (c) =>
        `<option value="${esc(c.id)}"${c.id === at ? ' selected' : ''}>${esc(cardLabel(c))}</option>`,
    )
    .join('')}</select>`;
}

/**
 * Une chip du kit sur une carte. Placée ici (`auto`) : ✕ la masque — pointillés,
 * nom barré, « rétablir » —, son menu la déplace, « déplacée » quand le curé la
 * pose. Masquée ici mais montrée ailleurs (`stray`) : « rétablir » seulement. Le
 * bord accent : son état n'est pas celui du disque.
 */
function chipHtml(card, chip, kind) {
  const off = kitNow('hide', card.id).includes(chip.buff);
  const moved = kind === 'auto' && ownerNow(chip.buff) !== null;
  const dirty =
    off !== kitBase('hide', card.id).includes(chip.buff) ||
    (kind === 'auto' && ownerNow(chip.buff) !== ownerBase(chip.buff));
  return `<span class="chip m-chip${off ? ' off' : ''}${dirty ? ' dirty' : ''}" data-kind="${kind}" data-ref="${esc(chip.buff)}" title="${esc(chip.buff)} — porté par ${esc(chip.carrier)}">${fxTile(chip.icon, chip.isDebuff)}<span class="m-chn text-${chip.isDebuff ? 'debuff' : 'buff'}">${esc(chip.name)}</span>${
    moved ? '<span class="badge edit">déplacée</span>' : ''
  }${kind === 'auto' && !off ? moveHtml(chip) : ''}${
    off
      ? `<button class="btn ghost sm" type="button" data-act="show-chip" aria-label="Rétablir ${esc(chip.name)}">rétablir</button>`
      : `<button class="btn icon" type="button" data-act="hide-chip" title="Masquer sur cette carte" aria-label="Masquer ${esc(chip.name)}">✕</button>`
  }</span>`;
}

/** Un effet ajouté à une carte, tel que le catalogue le connaît ; sinon sa ref. Son ✕ le retire. */
function addedHtml(card, ref) {
  const o = sheet.catalog[ref];
  const name = o?.name ?? ref;
  const dirty = !kitBase('add', card.id).includes(ref);
  return `<span class="chip m-chip${dirty ? ' dirty' : ''}" data-kind="add" data-ref="${esc(ref)}" title="${esc(ref)}">${fxTile(o?.icon, o?.isDebuff ?? false)}<span class="m-chn${o ? ` text-${o.isDebuff ? 'debuff' : 'buff'}` : ''}">${esc(name)}</span><span class="badge edit">ajoutée</span><button class="btn icon" type="button" data-act="del-chip" title="Retirer" aria-label="Retirer ${esc(name)}">✕</button></span>`;
}

/** La description d'un skill, sans les sauts de ligne qui la terminent. */
const skillDesc = (desc) => desc.replace(/(?:\\n|\s)+$/, '');

/** Le badge d'un skill que d'autres monstres portent : ce qu'on y règle vaut pour tous. */
function sharedHtml(card) {
  const sh = sheet.shared[card.id];
  if (!sh) return '';
  return `<span class="badge off" title="${esc(`Masquer ou ajouter une chip ici vaut pour tous : ${sh.names.join(', ')}${sh.count > sh.names.length ? '…' : ''}`)}">partagé par ${sh.count} monstres</span>`;
}

/** L'intérieur d'une carte de skill : son en-tête, sa description, ses chips, « ＋ effet ». */
function cardInner(card) {
  const key = `kit:${card.id}`;
  const { here, stray } = cardChips(card);
  return `<div class="card-head">${
    card.iconSrc
      ? `<img class="m-skico" src="${srcAt(card.iconSrc)}" alt="" aria-hidden="true" width="36" height="36" />`
      : ''
  }<strong>${esc(card.name || '(sans nom)')}</strong><span class="lbl m-skid">${esc(card.id)} · ${esc(card.type)}</span>${sharedHtml(card)}<span class="badge edit">${
    cardMoved(card) ? 'modifié' : ''
  }</span><span class="badge ko">${refused.has(key) ? 'refusé' : ''}</span></div>
    <div class="m-body">
      ${card.desc ? `<p class="m-desc">${gameText({ imgBase: state.imgBase, esc }, skillDesc(card.desc))}</p>` : ''}
      <div class="m-chips">${here.map((c) => chipHtml(card, c, 'auto')).join('')}${stray
        .map((c) => chipHtml(card, c, 'stray'))
        .join('')}${kitNow('add', card.id)
        .map((ref) => addedHtml(card, ref))
        .join(
          '',
        )}<button class="btn ghost sm" type="button" data-act="add-chip" aria-haspopup="dialog">＋ effet</button></div>
      ${err(key)}
    </div>`;
}
const cardClass = (card) => `card m-card${refused.has(`kit:${card.id}`) ? ' ko' : ''}`;

/** La carte d'un skill à l'écran, par son id. */
const cardEl = (id) =>
  [...$('m-panel').querySelectorAll('[data-kit]')].find((el) => el.dataset.kit === id);

/** Les cartes du kit, deux par rangée ; dessous, le refus de l'envoi entier. */
function render() {
  const panel = $('m-panel');
  if (!sheet) panel.innerHTML = '';
  else if (!sheet.kit.cards.length)
    panel.innerHTML = '<div class="empty">Aucune carte de skill.</div>';
  else
    panel.innerHTML = `<div class="m-cols">${sheet.kit.cards
      .map((c) => `<div class="${cardClass(c)}" data-kit="${esc(c.id)}">${cardInner(c)}</div>`)
      .join('')}<div class="m-wide">${err('kit')}</div></div>`;
  bar();
}

/**
 * Des cartes redessinées seules, après un geste sur leurs chips ; le focus va à
 * `focus` — `[carte, kind, ref]` : le premier contrôle de cette chip ; sinon au
 * « ＋ effet » de la première.
 */
function draw(ids, focus) {
  for (const id of new Set(ids)) {
    const card = cardOf(id);
    const at = card && cardEl(id);
    if (!at) continue;
    at.className = cardClass(card);
    at.innerHTML = cardInner(card);
  }
  const kitErr = $('m-panel').querySelector('[data-err="kit"]');
  if (kitErr) kitErr.textContent = refused.get('kit') ?? '';
  bar();
  const at = cardEl(focus?.[0] ?? ids[0]);
  const chip =
    focus &&
    [...(at?.querySelectorAll('[data-ref]') ?? [])].find(
      (el) => el.dataset.kind === focus[1] && el.dataset.ref === focus[2],
    );
  (chip ?? at)?.querySelector(chip ? 'select, button' : '[data-act="add-chip"]')?.focus();
}

// ------------------------------------------------------ « ＋ effet »
/**
 * Le catalogue des effets en options du picker, par nom. Des effets DISTINCTS
 * partagent un nom (variante irremovable, natures opposées) : les homonymes
 * sont suffixés, et l'id départage ce qui reste — la règle de la « Fiche perso ».
 */
function fxOptions(catalog) {
  const all = Object.values(catalog);
  const counts = new Map();
  for (const o of all)
    counts.set(o.name.toLowerCase(), (counts.get(o.name.toLowerCase()) ?? 0) + 1);
  const seen = new Set();
  return all
    .map((o) => {
      let name = o.name;
      if (counts.get(o.name.toLowerCase()) > 1)
        name = `${o.name} (${[o.irremovable && 'irremovable', o.isDebuff ? 'debuff' : 'buff'].filter(Boolean).join(', ')})`;
      if (seen.has(name.toLowerCase())) name = `${name} [${o.id}]`;
      seen.add(name.toLowerCase());
      return { ...o, name };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** « ＋ effet » d'une carte : le picker partagé sur le catalogue, moins ce qu'elle a déjà en ajout. */
function pickEffect(card) {
  const options = fxOptions(sheet.catalog).filter((o) => !kitNow('add', card.id).includes(o.id));
  openHeroPicker({
    title: `Ajouter un effet — ${card.name || card.id}`,
    roster: options,
    imgBase: state.imgBase,
    rows: true,
    tile: (o) => `${fxTile(o.icon, o.isDebuff, 28)}<span>${esc(o.name)}</span>`,
    hint: (o) => `${o.name} — ${o.id}`,
    placeholder: 'Chercher un effet…',
    none: 'Aucun effet ne correspond.',
    tally: () => plural(options.length, 'effet'),
    seg: {
      label: 'Nature',
      options: [
        ['', 'Tous'],
        ['buff', 'Buffs'],
        ['debuff', 'Debuffs'],
      ],
      test: (o, value) => !value || (value === 'debuff') === o.isDebuff,
    },
    filters: fxFilters,
    opener: () => cardEl(card.id)?.querySelector('[data-act="add-chip"]'),
    onPick: (id) => {
      kitSet('add', card.id, [...kitNow('add', card.id), id]);
      draw([card.id]);
    },
  });
}

// ------------------------------------------------------ les gestes
$('m-panel').onclick = (e) => {
  const el = e.target.closest('[data-act]');
  const at = el?.closest('[data-kit]');
  const card = sheet && at && cardOf(at.dataset.kit);
  if (!card) return;
  const { act } = el.dataset;
  if (act === 'add-chip') return pickEffect(card);
  const chip = el.closest('[data-ref]');
  if (!chip) return;
  const { ref, kind } = chip.dataset;
  const list = act === 'del-chip' ? 'add' : 'hide';
  const now = kitNow(list, card.id);
  kitSet(list, card.id, act === 'hide-chip' ? [...now, ref] : now.filter((r) => r !== ref));
  draw([card.id], list === 'hide' && [card.id, kind, ref]);
};

// Le menu d'une chip : elle quitte ses cartes pour sa cible (ou y revient). Les
// cartes quittées et celles d'arrivée sont redessinées, pas les autres.
$('m-panel').onchange = (e) => {
  const menu = e.target.closest('select[data-move]');
  const chip = sheet && menu && chipOf(menu.dataset.move);
  if (!chip) return;
  const before = placesOf(chip);
  setOwner(chip.buff, menu.value || null);
  const after = placesOf(chip);
  draw([...before, ...after], [after[0], 'auto', chip.buff]);
};

// Une icône que le site n'a pas (un monstre hors de ses pages) : son cadre reste, vide.
$('tab-monsters').addEventListener(
  'error',
  (e) => {
    if (e.target.tagName === 'IMG') e.target.style.visibility = 'hidden';
  },
  true,
);

// ------------------------------------------------------ le monstre
/** L'adresse dit le monstre : recharger y revient. */
const writeHash = () =>
  history.replaceState(
    null,
    '',
    sheet ? `#monsters/${encodeURIComponent(sheet.monster.id)}` : '#monsters',
  );

/**
 * Le kit d'un monstre, relu du disque : c'est lui qui fait foi. La saisie en
 * attente est abandonnée — sauf `keep`, où elle se repose sur le disque relu
 * (après un enregistrement).
 */
async function load(id, keep = false) {
  loading = id;
  try {
    const s = await getJson(`/api/monsters/state?id=${encodeURIComponent(id)}`);
    if (!s.kit || !s.disk) throw new Error('quick lancé avant ce code : Ctrl-C puis `pnpm quick`');
    sheet = s;
    if (!keep) {
      forget();
      refused = new Map();
    }
    prune();
    who();
    render();
    drawList();
    $('m-split').classList.add('open');
    // L'adresse n'est celle du monstre que si c'est lui qui est à l'écran.
    if (!$('tab-monsters').hidden) writeHash();
  } finally {
    if (loading === id) loading = null;
  }
}
const reload = (id) => load(id).catch((e) => log([`Monstre illisible : ${e}`], false));

/** Un monstre choisi dans la liste ou le menu des stages ; des changements en attente : sur confirmation. */
function choose(id) {
  if (id === sheet?.monster.id) return $('m-split').classList.add('open');
  const n = changes();
  if (
    n &&
    !confirm(
      `Abandonner ${plural(n, 'changement')} non enregistré${n > 1 ? 's' : ''} sur ${sheet.monster.name} ?`,
    )
  )
    return who(); // le menu des stages revient au monstre ouvert
  reload(id);
}

/** Les mots d'un texte : minuscules, sans accents, suites de lettres et de chiffres. */
const wordsOf = (text) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

/**
 * La recherche, celle d'Effets : chaque mot de la saisie COMMENCE un
 * mot du nom (« tes » ne trouve pas « Vitesse ») ; ou la saisie commence l'id.
 */
function matches(m, q) {
  if (m.id.startsWith(q)) return true;
  const needle = wordsOf(q);
  const words = nameWords.get(m.id) ?? [];
  return needle.length > 0 && needle.every((n) => words.some((w) => w.startsWith(n)));
}

/**
 * Les modes de jeu d'un monstre, « Autres » compris, ou « sans mode » : ce que
 * le menu filtre.
 */
const modesOf = (m) => {
  const modes = [...(m.modes ?? []), ...(m.otherModes ? [OTHER_MODES] : [])];
  return modes.length ? modes : [NO_MODE];
};

// ------------------------------------------------------ la liste
const groupOf = (id) => groups.find((g) => g.rows.some((m) => m.id === id));

/** Les lignes : les monstres de même nom, aux mêmes modes ; ceux des guides à part. */
function groupRoster() {
  const by = new Map();
  for (const m of roster.roster) {
    const key = JSON.stringify([m.name, modesOf(m), m.place, m.guides.length > 0]);
    if (!by.has(key)) by.set(key, { guided: m.guides.length > 0, rows: [] });
    by.get(key).rows.push(m);
  }
  groups = [...by.values()];
}

/** Les deux menus : les modes du serveur (ceux du damage calc), et les types présents. */
function drawFilters() {
  const has = (key) => roster.roster.some((m) => modesOf(m).includes(key));
  const modes = (roster.modeGroups ?? []).filter((g) => g.count).map((g) => [g.key, g.label]);
  if (modes.length && has(OTHER_MODES)) modes.push([OTHER_MODES, 'Autres modes']);
  if (modes.length && has(NO_MODE)) modes.push([NO_MODE, 'Sans mode']);
  const options = (list) =>
    list.map(([v, label]) => `<option value="${esc(v)}">${esc(label)}</option>`).join('');
  $('m-mode').innerHTML = options([['', 'Tous les modes'], ...modes]);
  $('m-type').innerHTML = options([
    ['', 'Tous les types'],
    ...TYPES.filter(([t]) => roster.roster.some((m) => m.type === t)),
  ]);
  // `#monsters/mode/<clé>` : la liste s'ouvre sur ce mode.
  if (modes.some(([key]) => key === wantedMode)) $('m-mode').value = wantedMode;
  wantedMode = null;
}

/** Une ligne : l'image, le nom, où on l'affronte, combien de stages. */
function groupHtml({ rows }) {
  const open = rows.some((m) => m.id === sheet?.monster.id);
  const [m] = rows;
  const where =
    (m.modes?.length ? m.modes.map((k) => modeLabels.get(k) ?? k).join(', ') : m.place) ||
    typeLabel(m.type);
  const sub = rows.length === 1 && m.zones?.length ? `${where} · ${m.zones.join(', ')}` : where;
  return `<button type="button" class="row-btn" data-id="${esc(m.id)}"${open ? ' aria-current="true"' : ''} title="${esc(rows.length === 1 ? `${m.name} (${m.id})` : m.name)}"><img class="m-pico" src="${srcAt(m.icon)}" alt="" width="36" height="36" loading="lazy" /><span class="row-txt"><span>${esc(m.name)}</span><span class="lbl">${esc(sub)}</span></span>${
    rows.length > 1 ? `<span class="badge off">${rows.length} stages</span>` : ''
  }</button>`;
}

function drawList() {
  if (!roster) return;
  const q = $('m-q').value.trim().toLowerCase();
  const mode = $('m-mode').value;
  const type = $('m-type').value;
  // Un stage cherché par son id reste dans sa ligne : c'est elle qui s'ouvre dessus.
  const found = groups
    .map((g) => ({
      ...g,
      rows: g.rows.filter(
        (m) =>
          (!q || matches(m, q)) &&
          (!mode || modesOf(m).includes(mode)) &&
          (!type || m.type === type),
      ),
    }))
    .filter((g) => g.rows.length);
  const list = $('m-rows');
  const focused = list.contains(document.activeElement) ? document.activeElement.dataset.id : null;
  const part = (guided, title, from) => {
    const rows = found.filter((g) => g.guided === guided);
    const shown = rows.slice(0, Math.max(0, limit - from));
    return [
      shown.length ? `<div class="row-group">${title}</div>${shown.map(groupHtml).join('')}` : '',
      shown.length,
    ];
  };
  const [mine, n] = part(true, 'Dans un guide', 0);
  const [site] = part(false, 'Autres monstres du site', n);
  const left = found.length - limit;
  list.innerHTML =
    mine +
      site +
      (left > 0
        ? `<button class="btn ghost" type="button" id="m-more">Afficher ${Math.min(PAGE, left)} de plus (${left} restent)</button>`
        : '') || '<p class="empty">Aucun monstre ne correspond.</p>';
  if (roster.siteError)
    list.insertAdjacentHTML(
      'beforeend',
      '<p class="hint">Les monstres du site manquent : tables du jeu illisibles sur ce poste.</p>',
    );
  if (focused) [...list.children].find((b) => b.dataset.id === focused)?.focus();
}
/** Un filtre a bougé : la liste repart de sa première page. */
function refilter() {
  limit = PAGE;
  drawList();
}
$('m-q').oninput = refilter;
$('m-mode').onchange = $('m-type').onchange = refilter;
$('m-rows').onclick = (e) => {
  if (e.target.closest('#m-more')) {
    limit += PAGE;
    return drawList();
  }
  const row = e.target.closest('.row-btn');
  if (!row) return;
  // Le boss déjà ouvert, sur un de ses stages : il y reste.
  const now = sheet?.monster.id;
  choose(row.hasAttribute('aria-current') ? now : row.dataset.id);
};
$('m-back').onclick = () => {
  $('m-split').classList.remove('open');
  $('m-rows').querySelector('[aria-current]')?.focus();
};
$('m-who').addEventListener('change', (e) => {
  if (e.target.id === 'm-stage') choose(e.target.value);
});
// « Voir dans Extraction » : la fiche du monstre dans la section Extraction
// (`sections.go` par chemin ; des changements en attente peuvent retenir ici).
$('m-who').addEventListener('click', (e) => {
  const to = e.target.closest('[data-go]')?.dataset.go;
  if (!to) return;
  e.preventDefault();
  sections.go(to);
});

/** Le roster, demandé à la première venue sur l'écran : il coûte un calcul au serveur. */
function askRoster() {
  if (asked) return;
  asked = true;
  getJson('/api/monsters/roster')
    .then((r) => {
      roster = r;
      for (const m of r.roster) nameWords.set(m.id, wordsOf(m.name));
      for (const g of r.modeGroups ?? []) modeLabels.set(g.key, g.label);
      groupRoster();
      drawFilters();
      drawList();
      // Le menu des stages d'un monstre ouvert avant la liste.
      if (sheet) who();
    })
    .catch((e) => {
      asked = false;
      $('m-rows').innerHTML = '<p class="empty">Monstres illisibles.</p>';
      log([`Monstres illisibles : ${e}`], false);
    });
}

$('m-reset').onclick = () => canDiscard(changes()) && reload(sheet.monster.id);

$('m-save').onclick = async () => {
  if (!sheet || !changes()) return;
  const id = sheet.monster.id;
  // Chaque carte modifiée part avec ses deux listes ENTIÈRES : une ref héritée
  // du fichier, que la carte ne montre pas, y reste.
  const moved = sheet.kit.cards.filter((c) => cardChanges(c.id));
  const lists = (kind) => Object.fromEntries(moved.map((c) => [c.id, kitNow(kind, c.id)]));

  $('m-save').disabled = $('m-reset').disabled = true;
  $('m-save').classList.add('busy');
  const release = hold('monsters');
  staleNote($('m-save').closest('.savebar'));
  const typed = { chipOwner: { ...own }, chipHide: lists('hide'), chipAdd: lists('add') };
  log([], undefined, 'envoi du kit au serveur');
  try {
    const r = await post('/api/monsters', {
      id,
      changes: typed,
      was: sheet.disk,
    });
    const said = new Map();
    for (const x of r.refused ?? []) {
      const key = x.card ? `kit:${x.card}` : 'kit';
      said.set(key, said.has(key) ? `${said.get(key)} ; ${x.reason}` : x.reason);
    }
    // Le disque fait foi, que tout soit passé ou non : on le relit, et la saisie
    // s'y repose. Ce que le disque porte maintenant n'est plus « modifié »
    // (`prune`) ; une carte refusée garde sa saisie, cerclée — sauf si c'est le
    // disque qui avait changé (`stale`) : elle montre alors le disque.
    await load(id, true);
    if (r.stale) {
      forget();
      staleNote($('m-save').closest('.savebar'), {
        shown: sheet.monster.name,
        copy: () => ({ id, ...typed }),
      });
    }
    refused = said;
  } catch (e) {
    log([`Enregistrement interrompu : ${e}`], false);
  } finally {
    $('m-save').classList.remove('busy');
    release();
    render();
  }
};

/** Quitter l'onglet avec des changements en attente : sur confirmation. */
function leave() {
  const n = changes();
  return (
    !n ||
    confirm(
      `${plural(n, 'changement')} non enregistré${n > 1 ? 's' : ''} sur ${sheet.monster.name}. Quitter l’onglet ? Ils restent en attente tant que la page n’est pas rechargée.`,
    )
  );
}

sections.register('monsters', {
  init: () => {
    // `#monsters/<id>` ouvre l'onglet sur le kit de ce monstre (un lien, le
    // banc de captures), `#monsters/mode/<clé>` sur la liste filtrée par ce mode
    // de jeu (le banc). `lib.js` ne connaît que `#monsters` : c'est le clic sur
    // l'onglet qui l'ouvre.
    const [, open] = /^#monsters\/([^/]+)$/.exec(location.hash) ?? [];
    const [, mode] = /^#monsters\/mode\/([^/]+)$/.exec(location.hash) ?? [];
    if (open) wanted = decodeURIComponent(open);
    if (mode) wantedMode = decodeURIComponent(mode);
    if (open || mode) document.querySelector('#tabs [data-tab="monsters"]')?.click();
    who();
    bar();
    // Les images sont sous `imgBase`, connu avec `/api/state` : reposées si
    // l'état en annonce une autre.
    stateLoaded.then(() => {
      if (state.imgBase === drawnBase) return;
      who();
      drawList();
      if (sheet) render();
    });
  },
  // Chaque venue à l'écran : le roster à la première ; le monstre du hash ; sinon, s'il n'y
  // a rien en attente, le kit ouvert relu (l'autre poste a pu l'écrire).
  open: () => {
    askRoster();
    const id = wanted ?? decodeURIComponent(/^#monsters\/([^/]+)$/.exec(location.hash)?.[1] ?? '');
    wanted = null;
    if (id && id !== sheet?.monster.id) return choose(id);
    if (loading || !sheet) return;
    writeHash();
    if (!changes()) reload(sheet.monster.id);
  },
  // Des changements en attente ne survivent pas à un rechargement de la page.
  dirty: changes,
  canLeave: leave,
});
