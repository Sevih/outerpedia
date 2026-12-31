// Écran « Fiches héros » : la liste des héros à gauche — cherchée par nom ou alias, par
// élément, par ce qui MANQUE (le récap de la curation) —, la fiche du héros ouvert à
// droite, en sous-onglets. « Fiche » : rangs (ceux de l'EE compris), rôle, paliers par
// transcendance, ordre des skills, tags, nom court et alias (`hero-names.js`), vidéos.
// « Pros / Cons » : UN bloc par colonne, une ligne par point, le rendu numéroté au-dessus ;
// « Synergies » : des groupes et leur raison. « Skills » et « EE » : les chips d'effets, à
// masquer ou à ajouter, le reste en lecture. « Gear reco » : les builds, un module (`gear.js`).
// Une seule barre : elle compte tout, et envoie d'un clic la fiche, le nom court et les
// builds — trois envois, chacun gardé par le serveur ; un refusé laisse sa saisie, nommé.
// Sans héros, l'avancement : par champ, ce qui est fait ; un clic liste ceux à qui il manque.
import {
  $,
  canDiscard,
  esc,
  getJson,
  hold,
  log,
  post,
  readHeroRoster,
  sections,
  refusedLangs,
  refusedNote,
  staleNote,
  state,
  stateLoaded,
} from '../lib.js';
import { alignLines } from '../block-items.mjs';
import { langBar, openLang, showLang } from '../langs.mjs';
import { lateIn } from '../late.mjs';
import { grow, markField, numbered, plain, textField } from '../text-field.mjs';
import { effectTile, gameText, itemName, itemTile, noteHtml } from '../gear-view.mjs';
import { heroFilters, openHeroPicker } from '../hero-picker.mjs';
import { heroTile } from '../hero-tile.mjs';
import { videoAdder, videoBadge, videoThumb } from '../video-add.js';
import {
  gearBad,
  gearBusy,
  gearChanges,
  gearReload,
  gearReset,
  gearSave,
  mountGear,
} from './gear.js';
import {
  namesChanges,
  namesDrop,
  namesHtml,
  namesInput,
  namesKey,
  namesOpen,
  namesRead,
  namesRefused,
  namesSave,
  namesTools,
  wordsOf,
} from './hero-names.js';

// Les sous-onglets, dans l'ordre de la fiche du site.
const SUBS = [
  { id: 'fiche', label: 'Fiche' },
  { id: 'pros-cons', label: 'Pros / Cons' },
  { id: 'synergies', label: 'Synergies' },
  { id: 'skills', label: 'Skills' },
  { id: 'ee', label: 'EE' },
  { id: 'gear', label: 'Gear reco' },
];
/** Pourquoi un sous-onglet est éteint — son `title` : un perso sans EE. */
const subOff = (s) => (s.id === 'ee' && sheet && !sheet.ee ? 'pas d’EE' : '');
const subsOn = () => SUBS.filter((s) => !subOff(s));

// Les champs de la fiche. Les rangs sont des CELLULES, celles de l'onglet
// « Rangs » : même clé, même forme envoyée (`RankChange`), même refus par
// cellule quand le disque a bougé.
const MAIN = [
  ['rank', 'PvE'],
  ['rankPvp', 'PvP'],
  ['role', 'Rôle'],
];
const TABLES = [
  ['rankByTranscend', 'Rang'],
  ['roleByTranscend', 'Rôle'],
];
const PRIOS = [
  ['first', 'Skill 1'],
  ['second', 'Skill 2'],
  ['ultimate', 'Ultimate'],
];
// Les deux rangs de l'EE : des cellules aussi, celles de « EE base » et de
// « EE +10 » dans Rangs — le champ de l'état (`sheet.ee`) qui porte chacune.
const EE_FIELDS = { eeRank: 'rank', eeRank10: 'rank10' };
const EE_RANKS = [
  ['eeRank', 'EE'],
  ['eeRank10', 'EE +10'],
];
// Où se pose un refus : la carte de chaque champ hors cellules de rang.
const KIT_KEYS = ['skillPriority', 'tags'];
// Les listes de textes à tags inline, par sous-onglet, et le champ du curé qui
// les porte : sa clé est celle d'un refus qui ne vise aucune ligne.
const LISTS = ['pros', 'cons', 'synergies'];
const TEXT_TABS = { 'pros-cons': ['pros', 'cons'], synergies: ['synergies'] };
const TEXT_FIELDS = { 'pros-cons': 'prosCons', synergies: 'synergies' };
const LIST_WORDS = { pros: 'pro', cons: 'con', synergies: 'groupe' };
/** Ce qui manque à la plupart des héros sans que ce soit à faire : ni point, ni filtre. */
const OPTIONAL = ['shortName', 'tags'];
const TAG_LABELS = { free: 'Héros gratuit' };
const ELEMENTS = ['fire', 'water', 'earth', 'light', 'dark'];
// L'aperçu part ce délai après la dernière frappe, celui de Gear reco.
const PV_DELAY = 400;

let roster = null; // les lignes du roster de la page (`readHeroRoster`, `lib.js`) : le picker
let sheet = null; // l'état du perso ouvert (`/api/character/state`)
let sub = 'fiche'; // le sous-onglet montré
let wanted = null; // le perso que le hash demande, tant qu'il n'est pas chargé
let wantedMiss = ''; // le champ que `#character/manque/<champ>` demande, tant que l'avancement n'est pas lu
// L'avancement de la curation (`/api/character/coverage`) : le dernier lu, la dernière
// lecture partie. Il remplit « Il manque », les points des sous-onglets, et l'écran sans héros.
let cover = null;
let coverSeq = 0;
let elem = ''; // l'élément filtré dans la liste
let loads = 0; // la dernière lecture de fiche partie : une réponse plus ancienne est ignorée
let shut = 0; // les fermetures de la fiche : une fiche lue avant la dernière n'est plus posée
// Cellules de rang modifiées, pas encore envoyées : clé → changement.
const cells = new Map();
// Priorité de skills et tags humains saisis ; `null` : ceux du disque.
let prio = null;
let tags = null;
// Les vidéos du perso, dans l'ordre de la page (`null` : celles du disque).
let vids = null;
// Paliers montrés sans valeur : ajoutés par « ＋ palier », ou vidés à la main.
const added = new Set();
// Refus du dernier enregistrement : clé de cellule, de champ ou de ligne → la raison.
let refused = new Map();
// Les textes. Une colonne de Pros / Cons est une liste de TEXTES (langue → ligne), un par
// point ; un groupe de synergie, une ligne : sa clé (`k`), ses héros, son texte, et ce que
// le disque en portait (`base`, `null` pour un groupe ajouté).
const lists = { pros: [], cons: [], synergies: [] };
/** Un texte → l'anglais que ses traductions traduisent (`at`), et si le disque les sait en retard (`late`). */
const born = new WeakMap();
// Les lignes d'une traduction au-delà de celles de l'anglais, par colonne et par langue :
// gardées et dites (`colOver`), jamais jetées en silence.
const over = { pros: {}, cons: {} };
// Les groupes du disque retirés : ils comptent dans la savebar (un pro retiré
// compte par son rang).
let gone = 0;
let seq = 0;

let tr = { busy: false, error: '' }; // « Traduire » : en cours, son dernier refus
const texts = new Map(); // les textes du sous-onglet montré, par clé : une colonne, un groupe
// Leur rendu (`POST /api/character/preview`) : UNE requête par langue vue — l'anglais, et
// celle ouverte à côté. `segs` suit le TEXTE, pas son rang : une ligne insérée ne décale rien.
const pv = { timer: 0, error: '', by: new Map(), segs: new WeakMap() };
const pvOf = (lang) =>
  pv.by.get(lang) ?? pv.by.set(lang, { seq: 0, sent: '', busy: false }).get(lang);
// Les chips des skills : par carte, les refs masquées (`hide`) et les effets
// ajoutés (`add`) tels qu'ils partiraient. Une carte absente : ce que le disque
// porte. Les deux sections du curé, sous leurs noms.
const kit = { hide: {}, add: {} };
const KIT = { hide: 'chipHide', add: 'chipAdd' };
// Les chips de l'EE, sa seule carte : les deux listes telles qu'elles
// partiraient ; `null` : ce que le disque porte.
const ee = { hide: null, add: null };
const fxFilters = heroFilters(); // les filtres du picker d'effets, à lui
let wantedPick = 0; // la carte dont le hash demande le picker d'effets (à partir de 1)
let geared = null; // le perso dont Gear reco porte les builds : monté à sa première venue
let saving = false; // un enregistrement est en cours
const failed = new Set(); // ce que le dernier enregistrement n'a pas pu écrire, par son nom
let wantedGear = {}; // ce que le hash demande à Gear reco : `build` (à partir de 1), `picker`
let drawnBase = state.imgBase; // la base des images du dernier dessin (cf. `init`)

const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const src = (path) => `${esc(state.imgBase)}/images/${path}.webp`;
const rankSrc = (v) => src(`ui/rank/IG_Event_Rank_${v}`);

// ------------------------------------------------------ le modèle
const cellKey = (field, step) => `${field}${step ? `.${step}` : ''}`;
const baseOf = (field, step) =>
  (field in EE_FIELDS
    ? sheet.ee?.[EE_FIELDS[field]]
    : step
      ? sheet.ranks[field][step]
      : sheet.ranks[field]) ?? '';
const valueOf = (field, step) => cells.get(cellKey(field, step))?.to ?? baseOf(field, step);
const listOf = (field) =>
  field in EE_FIELDS ? sheet.eeTiers : field.startsWith('role') ? sheet.roles : sheet.tiers;

const stepLabel = (key) => sheet.steps.find((s) => s.key === key)?.label ?? `Trans ${key}`;

/** Pose la valeur d'une cellule : revenue à celle du disque, elle n'est plus modifiée. */
function setCell(field, step, to) {
  const key = cellKey(field, step);
  const from = baseOf(field, step);
  if (to === from) cells.delete(key);
  else cells.set(key, { id: sheet.char.id, field, ...(step ? { step } : {}), from, to });
  refused.delete(key);
}

const prioBase = () =>
  Object.fromEntries(PRIOS.map(([k]) => [k, String(sheet.curated.skillPriority?.[k] ?? '')]));
/** Une Core Fusion n'a pas d'ordre à saisir — sauf à vider celui que le disque porterait encore. */
const noPrio = () => sheet.coreFusion && PRIOS.every(([k]) => prioBase()[k] === '');
const prioNow = () => prio ?? prioBase();
const prioMoved = () => PRIOS.some(([k]) => prioNow()[k] !== prioBase()[k]);
/** Une priorité saisie hors de 1 à 3 — celle que le disque portait déjà reste. */
const prioIssue = (k) =>
  prioNow()[k] !== '' && prioNow()[k] !== prioBase()[k] && !/^[1-3]$/.test(prioNow()[k])
    ? 'entre 1 et 3, ou vide'
    : '';

const tagsBase = () => sheet.humanTags.filter((t) => (sheet.curated.tags ?? []).includes(t));
const tagsNow = () => tags ?? tagsBase();
const tagsMoved = () => tagsNow().join('|') !== tagsBase().join('|');
const vidsNow = () => vids ?? sheet.videos;
/** Les vidéos ajoutées et retirées : ce que la carte Vidéos a en attente. */
const vidChanges = () =>
  vidsNow().filter((v) => !sheet.videos.some((d) => d.id === v.id)).length +
  sheet.videos.filter((d) => !vidsNow().some((v) => v.id === d.id)).length;
/** La liste de la page : celle du disque si elle y revient. */
function setVids(list) {
  vids = list;
  if (!vidChanges()) vids = null;
  refused.delete('videos');
}

// Les textes à tags inline. L'anglais se saisit, les autres langues se génèrent
// (« Traduire ») et se relisent ; le site replie une langue absente sur l'anglais.
const def = () => sheet.langs.default;
const others = () => sheet.langs.shown.filter((l) => l !== def());
const byRank = (list) => list !== 'synergies';
/** La clé d'une ligne — son refus, son texte : son rang (pros / cons), ou celle du groupe. */
const lineKey = (list, line) => `${list}:${byRank(list) ? lists[list].indexOf(line) : line.k}`;
/** Un texte tel qu'il partirait : les langues écrites, dans leur ordre. */
const textOut = (text) => Object.fromEntries(Object.entries(text).filter(([, v]) => v.trim()));
/** Une ligne telle qu'elle partirait : un texte localisé, ou un groupe de synergie. */
function lineOut(list, line) {
  if (byRank(list)) return textOut(line);
  const text = textOut(line.text);
  return { heroes: line.heroes, ...(Object.keys(text).length ? { reason: text } : {}) };
}
/** Ni texte ni héros : un groupe vide ne part pas, et ajouté il ne compte pas. */
const blank = (line) => !Object.keys(textOut(line.text)).length && !line.heroes.length;
/** Ce que le disque porte d'une liste. */
const diskList = (list) =>
  (list === 'synergies' ? sheet.curated.synergies : sheet.curated.prosCons?.[list]) ?? [];
/** Ce que le disque porte au rang `i` d'une colonne, tel qu'il partirait ; `null` au-delà. */
const diskAt = (list, i) => {
  const item = diskList(list)[i];
  return item === undefined ? null : JSON.stringify(textOut(item));
};
/** Un groupe de synergie diffère-t-il de ce que le disque en portait ? */
const lineMoved = (line) =>
  line.base === null ? !blank(line) : JSON.stringify(lineOut('synergies', line)) !== line.base;
/** Le rang `i` d'une colonne diffère-t-il de ce que le disque y porte ? */
const rankMoved = (list, i) =>
  JSON.stringify(textOut(lists[list][i] ?? {})) !== (diskAt(list, i) ?? '{}');
/**
 * Lignes ajoutées, modifiées, retirées. Pros / Cons : par rang — un rang que
 * le disque porte et que la page n'a plus compte aussi.
 */
function listChanges(list) {
  if (!byRank(list)) return gone + lists[list].filter(lineMoved).length;
  const ranks = Math.max(lists[list].length, diskList(list).length);
  return Array.from({ length: ranks }, (_, i) => i).filter((i) => rankMoved(list, i)).length;
}
/** Une liste telle qu'elle partirait. */
const listOut = (list) =>
  lists[list].filter((l) => byRank(list) || !blank(l)).map((l) => lineOut(list, l));

/** Un texte du disque (ou neuf) : l'anglais que ses traductions traduisent est le sien. */
function newText(item) {
  const text = { ...(item ?? {}) };
  born.set(text, { at: text[def()] ?? '', late: lateIn(sheet?.late)(text, def()) });
  return text;
}
/** Un groupe de synergie, du disque ou neuf. */
function newLine(item) {
  const line = {
    k: `t${++seq}`,
    text: newText(item?.reason),
    base: null,
    heroes: [...(item?.heroes ?? [])],
  };
  if (item) line.base = JSON.stringify(lineOut('synergies', line));
  return line;
}
/** Les listes relues du disque : la saisie en attente y est abandonnée. */
function fromDisk(which = LISTS) {
  for (const list of which) {
    lists[list] = diskList(list).map(byRank(list) ? newText : newLine);
    if (byRank(list)) over[list] = {};
    else gone = 0;
  }
}
/** Le disque porte-t-il déjà ce que la liste enverrait ? */
const sameAsDisk = (list) =>
  JSON.stringify(listOut(list)) ===
  JSON.stringify(
    diskList(list).map((item) => lineOut(list, (byRank(list) ? newText : newLine)(item))),
  );

const en = (t) => (t[def()] ?? '').trim();
/** Un texte porte-t-il une traduction ? */
const hasTr = (t) => others().some((l) => t[l]?.trim());
/** Des traductions qui datent d'un autre anglais que celui saisi. */
const stale = (t) => {
  const { at = '', late = false } = born.get(t) ?? {};
  return Boolean(at.trim() && en(t)) && (late || en(t) !== at.trim()) && hasTr(t);
};
/** Il lui manque une langue. */
const partial = (t) => Boolean(en(t)) && others().some((l) => !t[l]?.trim());
/** Une traduction tapée à la main. La première d'un texte : elle traduit l'anglais d'aujourd'hui. */
function writeTr(t, lang, value) {
  const first = !hasTr(t);
  t[lang] = value;
  if (first && value.trim()) born.set(t, { at: en(t), late: false });
}

// Une colonne de Pros / Cons : un bloc par langue, une ligne par point.
/** Le contenu d'un bloc : l'anglais, ou une traduction (ses lignes en trop comprises). */
function colLines(list, lang) {
  const out = [...lists[list].map((t) => t[lang] ?? ''), ...(over[list][lang] ?? [])];
  while (out.length && !out.at(-1).trim()) out.pop();
  return out;
}
/**
 * Pose un bloc dans le modèle. L'anglais fait la structure : `alignLines` rend à chaque
 * ligne ses traductions, où qu'elle soit maintenant, et une ligne vide n'est pas un point.
 * Une traduction se pose ligne à ligne ; une ligne vide y dit « pas traduit », celles
 * au-delà de l'anglais attendent dans `over` qu'une ligne anglaise les prenne.
 */
function setCol(list, lang, raw) {
  const rows = lists[list];
  const lines = raw.split('\n').map((s) => s.trim());
  while (lines.length && !lines.at(-1)) lines.pop();
  if (lang !== def()) {
    rows.forEach((t, i) => writeTr(t, lang, lines[i] ?? ''));
    over[list][lang] = lines.slice(rows.length);
    return;
  }
  const had = rows.length;
  alignLines(rows, lines.filter(Boolean), def());
  for (const [l, more] of Object.entries(over[list]))
    for (let i = had; i < rows.length && more.length; i++)
      if (!rows[i][l]?.trim()) writeTr(rows[i], l, more.shift());
}
/** Une traduction qui a PLUS de lignes que l'anglais : rien ne part tant qu'elle en a. */
function colOver(list, lang) {
  const more = over[list][lang]?.length ?? 0;
  const m = lists[list].length;
  return more ? `${plural(m + more, 'ligne')}, l’anglais en a ${m}` : '';
}
/** Un rang de la colonne refusé par le serveur. */
const colRefused = (list) => lists[list].some((_, i) => refused.has(`${list}:${i}`));

// Les chips des skills. Une carte porte les chips que le kit lui pose (`chips`),
// dont le curé masque certaines, et les effets que le curé lui ajoute.
const kitBase = (kind, card) => sheet.kit[KIT[kind]][card] ?? [];
const kitNow = (kind, card) => kit[kind][card] ?? kitBase(kind, card);
/** Ce qui sépare deux listes de refs : celles de l'une que l'autre n'a pas. */
const apart = (a, b) =>
  a.filter((x) => !b.includes(x)).length + b.filter((x) => !a.includes(x)).length;
/** Les chips d'une carte masquées, rétablies, ajoutées ou retirées depuis le disque. */
const cardChanges = (card) =>
  apart(kitNow('hide', card), kitBase('hide', card)) +
  apart(kitNow('add', card), kitBase('add', card));
const kitChanges = () => sheet.kit.cards.reduce((n, c) => n + cardChanges(c.id), 0);
/** Pose une liste d'une carte : revenue à celle du disque, elle n'est plus modifiée. */
function kitSet(kind, card, list) {
  if (apart(list, kitBase(kind, card))) kit[kind][card] = list;
  else delete kit[kind][card];
  refused.delete(`kit:${card}`);
  refused.delete('kit');
}
/** La saisie que le disque porte maintenant, ou dont la carte n'est plus : oubliée. */
function kitPrune() {
  for (const kind of Object.keys(KIT))
    for (const card of Object.keys(kit[kind]))
      if (
        !sheet.kit.cards.some((c) => c.id === card) ||
        !apart(kit[kind][card], kitBase(kind, card))
      )
        delete kit[kind][card];
}
/** Les chips telles qu'elles partiraient : par carte modifiée, ses deux listes ENTIÈRES. */
function kitOut() {
  const moved = sheet.kit.cards.filter((c) => cardChanges(c.id));
  if (!moved.length) return null;
  const lists = (kind) => Object.fromEntries(moved.map((c) => [c.id, kitNow(kind, c.id)]));
  return {
    cardIds: sheet.kit.cards.map((c) => c.id),
    chipHide: lists('hide'),
    chipAdd: lists('add'),
    was: {
      chipHide: Object.fromEntries(moved.map((c) => [c.id, kitBase('hide', c.id)])),
      chipAdd: Object.fromEntries(moved.map((c) => [c.id, kitBase('add', c.id)])),
    },
  };
}

// Les chips de l'EE : celles que ses passifs posent (`sheet.ee.chips`), dont le
// curé masque certaines, et les effets qu'il ajoute — une seule carte.
const eeBase = (kind) => sheet.ee?.[KIT[kind]] ?? [];
const eeNow = (kind) => ee[kind] ?? eeBase(kind);
/** Les chips de l'EE masquées, rétablies, ajoutées ou retirées depuis le disque. */
const eeChipChanges = () =>
  apart(eeNow('hide'), eeBase('hide')) + apart(eeNow('add'), eeBase('add'));
/** Pose une liste de l'EE : revenue à celle du disque, elle n'est plus modifiée. */
function eeSet(kind, list) {
  ee[kind] = apart(list, eeBase(kind)) ? list : null;
  refused.delete('ee');
}
/** La saisie que le disque porte maintenant, ou celle d'un perso sans EE : oubliée. */
function eePrune() {
  for (const kind of Object.keys(KIT))
    if (!sheet.ee || (ee[kind] && !apart(ee[kind], eeBase(kind)))) ee[kind] = null;
}
/**
 * Les chips de l'EE telles qu'elles partiraient : ses deux listes ENTIÈRES, et
 * l'entrée curée que la page avait chargée — le serveur refuse si le disque en
 * porte une autre.
 */
function eeOut() {
  if (!eeChipChanges()) return null;
  const { rank, rank10, chipHide, chipAdd } = sheet.ee;
  return {
    chipHide: eeNow('hide'),
    chipAdd: eeNow('add'),
    was: { rank, rank10, chipHide, chipAdd },
  };
}

/** Le sous-onglet d'un refus, d'après sa clé. */
const subOf = (key) =>
  key === 'ee'
    ? 'ee'
    : key === 'kit' || key.startsWith('kit:')
      ? 'skills'
      : (Object.keys(TEXT_TABS).find(
          (id) =>
            key === TEXT_FIELDS[id] || TEXT_TABS[id].some((list) => key.startsWith(`${list}:`)),
        ) ?? 'fiche');
const refusedIn = (id) => [...refused.keys()].filter((k) => subOf(k) === id);
/** Ce qu'un sous-onglet a en attente. */
const subChanges = (id) =>
  id === 'fiche'
    ? cells.size + Number(prioMoved()) + Number(tagsMoved()) + vidChanges() + namesChanges()
    : id === 'skills'
      ? kitChanges()
      : id === 'ee'
        ? eeChipChanges()
        : id === 'gear'
          ? gearChanges()
          : (TEXT_TABS[id] ?? []).reduce((n, list) => n + listChanges(list), 0);

/**
 * Ce que compte la barre : tout ce que la page a en attente pour ce héros — cellules de
 * rang, ordre des skills, tags, vidéos, nom court, lignes de textes, chips, builds.
 */
const changes = () => (sheet ? SUBS.reduce((n, s) => n + subChanges(s.id), 0) : 0);
/** La part de la fiche seule : ce que `POST /api/character` enverrait. */
const sheetChanges = () => changes() - gearChanges() - namesChanges();

/**
 * Les erreurs que la page voit seule : tant qu'il en reste, rien n'est envoyé.
 * Une priorité hors de 1 à 3 ; une traduction de Pros / Cons qui a plus de
 * lignes que l'anglais. Chacune dit sa carte et son sous-onglet.
 */
const issues = () =>
  sheet
    ? [
        ...PRIOS.filter(([k]) => prioIssue(k)).map(([k, label]) => ({
          sub: 'fiche',
          card: 'kit',
          said: `Ordre des skills · ${label} : ${prioIssue(k)}`,
        })),
        ...TEXT_TABS['pros-cons'].flatMap((list) =>
          others()
            .filter((lang) => colOver(list, lang))
            .map((lang) => ({
              sub: 'pros-cons',
              card: list,
              said: `${cap(list)} · ${lang} : ${colOver(list, lang)}`,
            })),
        ),
      ]
    : [];
const issuesIn = (card) => issues().filter((x) => x.card === card);

// Les paliers montrés : ceux qui portent un rang ou un rôle, modifications
// comprises, et ceux d'`added`. Une clé héritée hors des paliers pleins n'est
// pas éditable : elle est dite sous la table, comme dans Rangs.
const stepsShown = () =>
  sheet.steps.filter((s) => added.has(s.key) || TABLES.some(([f]) => valueOf(f, s.key)));
const stepsFree = () => {
  const shown = new Set(stepsShown().map((s) => s.key));
  return sheet.steps.filter((s) => !shown.has(s.key));
};
const legacy = () =>
  TABLES.flatMap(([f, label]) =>
    Object.keys(sheet.ranks[f])
      .filter((k) => !sheet.steps.some((s) => s.key === k))
      .map((k) => `${label} ${stepLabel(k)} : ${sheet.ranks[f][k]}`),
  );

/** Les clés que porte chaque carte : son badge, son bord rouge, ses refus. */
const cardKeys = {
  ranks: () =>
    [...new Set([...cells.keys(), ...refusedIn('fiche')])].filter(
      (k) => !KIT_KEYS.includes(k) && k !== 'videos',
    ),
  kit: () => KIT_KEYS,
  videos: () => ['videos'],
  names: () => [],
  pros: () => lists.pros.map((_, i) => `pros:${i}`),
  cons: () => lists.cons.map((_, i) => `cons:${i}`),
  'ee-chips': () => ['ee'],
};
const cardMoved = (card) =>
  ({
    ranks: () => cells.size > 0,
    kit: () => prioMoved() || tagsMoved(),
    videos: () => vidChanges() > 0,
    names: () => namesChanges() > 0,
    'ee-chips': () => eeChipChanges() > 0,
  })[card]?.() ?? listChanges(card) > 0;
const cardBad = (card) =>
  cardKeys[card]().some((k) => refused.has(k)) ||
  issuesIn(card).length > 0 ||
  (card === 'names' && Boolean(namesRefused()));

/** Un sprite de l'élément, de la classe ou de la sous-classe d'un héros. */
const trait = (file, slug) =>
  `<img class="c-ti" src="${src(`ui/${file}${cap(esc(slug))}`)}" alt="${esc(slug)}" title="${esc(cap(slug))}" width="20" height="20" />`;
const elemIcon = (slug) => trait('elem/IG_Turn_Element_', slug);
const classIcon = (slug) => trait('class/IG_Turn_Class_', slug);

/** L'en-tête : la vignette, le nom, ce qu'il est, et ses liens. */
function who() {
  const c = sheet?.char;
  drawnBase = state.imgBase;
  $('c-who').hidden = !c;
  $('c-who').innerHTML = c
    ? `${heroTile(state, c, { px: 56 })}
      <div class="c-id"><h2>${esc(c.name)}</h2>
        <span class="c-traits"><span>${elemIcon(c.element)}${esc(cap(c.element))}</span><span>${classIcon(c.class)}${esc(cap(c.class))}</span>${
          c.subClass
            ? `<span>${trait('class/CM_Sub_Class_', c.subClass)}${esc(cap(c.subClass))}</span>`
            : ''
        }<span>${esc(c.rarity)}★</span>${c.chain ? `<span>chaîne ${esc(c.chain)}</span>` : ''}</span>
      </div>
      <span class="c-links"><button class="btn ghost sm" type="button" data-act="recap" title="Fermer la fiche : ce qui est rempli, champ par champ, pour tous les héros">Avancement</button><a class="btn ghost sm" href="#extractor/character/${esc(c.id)}" data-go="extractor/character/${esc(c.id)}" title="Ce que le jeu en extrait, et son intégration">Extraction</a>${
        c.site
          ? `<a class="btn ghost sm" href="${esc(c.site)}" target="_blank" rel="noopener">Voir sur le site ↗</a>`
          : ''
      }</span>`
    : '';
}

/** Les erreurs que la page voit seule, builds compris : la barre les nomme et n'envoie rien. */
const blockers = () => [...issues().map((x) => x.said), ...(gearChanges() ? gearBad() : [])];

function bar() {
  const n = changes();
  const no = refused.size + (namesRefused() ? 1 : 0);
  const bad = sheet ? blockers() : [];
  // Tout est au disque, ou abandonné : l'ancien refus n'a plus rien à nommer.
  if (!n && !no) failed.clear();
  $('c-bar').hidden = !sheet;
  $('c-count').innerHTML =
    `${n ? `<span class="badge edit">${plural(n, 'changement')}</span>` : ''}${
      no ? `<span class="badge ko">${no} refus</span>` : ''
    }${bad.length ? `<span class="badge error">${plural(bad.length, 'erreur')}</span>` : ''}${
      failed.size
        ? `<span class="badge ko" data-failed>pas enregistré : ${esc([...failed].join(', '))}</span>`
        : ''
    }<span class="c-msg" title="${esc(bad.join('\n'))}">${esc(
      bad[0] ?? (failed.size ? 'la saisie est gardée ici' : n || no ? '' : 'aucune modification'),
    )}</span>`;
  // Pendant une traduction, enregistrer relirait le disque sous elle : elle serait perdue.
  $('c-save').disabled = $('c-reset').disabled = !n || saving || tr.busy || gearBusy();
}

/** Les champs encore vides du héros ouvert, pour un sous-onglet : leurs noms. */
const emptyIn = (id) =>
  (cover?.fields ?? [])
    .filter(
      (f) =>
        f.sub === id && !OPTIONAL.includes(f.key) && f.missing.some((m) => m.id === sheet.char.id),
    )
    .map((f) => f.label);

/**
 * La rangée des sous-onglets, « EE » éteint pour un héros qui n'en a pas. Un point :
 * rouge, un refus ou une erreur ; accent, modifié ; jaune, un champ encore vide au disque.
 */
function subTabs() {
  const row = $('c-tabs');
  const focused = row.contains(document.activeElement);
  row.hidden = !sheet;
  row.innerHTML = row.hidden
    ? ''
    : SUBS.map((s) => {
        const on = s.id === sub;
        const empty = emptyIn(s.id);
        const dot =
          refusedIn(s.id).length ||
          issues().some((x) => x.sub === s.id) ||
          (s.id === 'fiche' && namesRefused())
            ? ['ko', 'refusé ou en erreur']
            : subChanges(s.id)
              ? ['edit', 'modifié, pas encore enregistré']
              : empty.length
                ? ['warn', `encore vide : ${empty.join(', ')}`]
                : null;
        const off = subOff(s);
        return `<button class="tab" type="button" role="tab" id="c-tab-${s.id}" data-sub="${s.id}" aria-selected="${on}" aria-controls="${s.id === 'gear' ? 'c-gear' : 'c-panel'}" tabindex="${on ? 0 : -1}"${
          off ? ` disabled title="${off}"` : ''
        }>${s.label}${dot ? `<span class="dot ${dot[0]}" role="img" aria-label="${esc(dot[1])}" title="${esc(dot[1])}"></span>` : ''}</button>`;
      }).join('');
  // Sans héros, le panneau porte l'avancement : il n'est celui d'aucun sous-onglet.
  if (!sheet) $('c-panel').removeAttribute('aria-labelledby');
  else if (sub !== 'gear') $('c-panel').setAttribute('aria-labelledby', `c-tab-${sub}`);
  // Au téléphone la rangée défile : l'onglet montré y reste en vue.
  const shown = $(`c-tab-${sub}`);
  if (shown && shown.offsetLeft + shown.offsetWidth > row.offsetLeft + row.clientWidth)
    row.scrollLeft = shown.offsetLeft - row.offsetLeft;
  if (focused) shown?.focus();
}

// ------------------------------------------------------ la liste
const plainText = (s) => String(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const fieldOf = (key) => cover?.fields.find((f) => f.key === key);

/** La liste réduite aux héros à qui il manque `key` — dès que l'avancement est lu. */
function listMissing(key) {
  wantedMiss = cover ? '' : key;
  if (!cover) return;
  if (![...$('c-miss').options].some((o) => o.value === key))
    $('c-miss').insertAdjacentHTML('beforeend', `<option value="${esc(key)}"></option>`);
  $('c-miss').value = key;
  drawFilters();
  drawList();
  $('c-split').classList.remove('open');
}

/** « Il manque » et les éléments : les filtres, sans perdre leur choix. */
function drawFilters() {
  const cur = $('c-miss').value;
  const open = (cover?.fields ?? []).filter((f) => f.missing.length && !OPTIONAL.includes(f.key));
  // Le champ choisi reste au menu, même complété ou facultatif.
  const kept = fieldOf(cur);
  if (kept && !open.includes(kept)) open.push(kept);
  $('c-miss').innerHTML = [
    '<option value="">Tous les héros</option>',
    ...open.map(
      (f) =>
        `<option value="${esc(f.key)}"${f === kept ? ' selected' : ''}>Sans ${esc(f.label)} (${f.missing.length})</option>`,
    ),
  ].join('');
  if (kept) $('c-miss').value = cur;
  $('c-el').innerHTML = ['', ...ELEMENTS]
    .map(
      (e) =>
        `<button type="button" data-elem="${e}" aria-pressed="${e === elem}"${e ? ` aria-label="${cap(e)}"` : ''}>${e ? elemIcon(e) : 'Tous'}</button>`,
    )
    .join('');
}

const rowBtn = (id) =>
  [...$('c-heroes').querySelectorAll('[data-hero-id]')].find((b) => b.dataset.heroId === id);

/** Les héros qui passent les filtres. */
function drawList() {
  if (!roster) return;
  const focused = document.activeElement?.closest?.('#c-heroes [data-hero-id]')?.dataset.heroId;
  const q = plainText($('c-q').value.trim());
  const miss = fieldOf($('c-miss').value);
  const lacks = miss && new Set(miss.missing.map((m) => m.id));
  const rows = roster.filter(
    (c) =>
      (!elem || c.element === elem) &&
      (!lacks || lacks.has(c.id)) &&
      (!q || [c.name, ...wordsOf(c.id)].some((w) => plainText(w).includes(q))),
  );
  $('c-heroes').innerHTML = rows.length
    ? rows
        .map(
          (c) =>
            `<button class="row-btn" type="button" data-hero-id="${esc(c.id)}"${
              c.id === (wanted ?? sheet?.char.id) ? ' aria-current="true"' : ''
            }>${heroTile({ imgBase: state.imgBase }, { id: c.id, rarity: c.rarity }, { px: 36 })}<span class="row-txt"><span>${esc(c.name)}</span></span>${elemIcon(c.element)}${classIcon(c.class)}</button>`,
        )
        .join('')
    : '<div class="empty">Aucun héros ne correspond.</div>';
  if (focused) rowBtn(focused)?.focus();
}
function listMarks() {
  for (const b of $('c-heroes').querySelectorAll('[data-hero-id]'))
    if (b.dataset.heroId === sheet?.char.id) b.setAttribute('aria-current', 'true');
    else b.removeAttribute('aria-current');
}
$('c-q').oninput = drawList;
$('c-miss').onchange = drawList;
$('c-el').onclick = (e) => {
  const b = e.target.closest('[data-elem]');
  if (!b) return;
  elem = b.dataset.elem;
  drawFilters();
  drawList();
  $('c-el').querySelector('[aria-pressed="true"]').focus();
};
$('c-heroes').onclick = (e) => {
  const id = e.target.closest('[data-hero-id]')?.dataset.heroId;
  if (!id) return;
  // Filtrée par ce qui manque, la liste ouvre là où le champ se règle.
  const to = fieldOf($('c-miss').value)?.sub;
  if (id === sheet?.char.id) {
    if (to) showSub(to);
    return $('c-split').classList.add('open');
  }
  if (to && !SUBS.some((s) => s.id === to)) return sections.go(`${to}/${encodeURIComponent(id)}`);
  choose(id, to);
};
$('c-back').onclick = () => {
  $('c-split').classList.remove('open');
  rowBtn(sheet?.char.id)?.focus();
};

// ------------------------------------------------------ l'avancement
/** Sans héros : une ligne par champ — ce qui est fait ; un clic liste ceux à qui il manque. */
function recapHtml() {
  if (!cover) return '';
  const row = (f) => {
    const all = f.done + f.missing.length;
    return `<button class="row-btn" type="button" data-cov="${esc(f.key)}"${f.hint ? ` title="${esc(f.hint)}"` : ''}${
      f.missing.length ? '' : ' disabled'
    }><span class="row-txt"><span>${esc(f.label)}</span></span><progress max="${all}" value="${f.done}" aria-hidden="true"></progress><span class="badge ${f.missing.length ? 'off' : 'ok'}">${f.done} / ${all}</span></button>`;
  };
  return `<div class="card c-recap" role="group" aria-label="Avancement">
      <div class="card-head"><strong>Ce qui est rempli</strong><span class="lbl">${cover.total} héros — un champ liste ceux à qui il manque</span></div>
      <div class="c-cov">${cover.fields.map(row).join('')}</div>
    </div>`;
}

/**
 * L'avancement, relu du serveur à chaque venue et après un enregistrement. Le dernier lu
 * reste à l'écran pendant la lecture ; une réponse plus ancienne n'est pas gardée.
 */
async function readCover() {
  if (!roster) return;
  const mine = ++coverSeq;
  try {
    const c = await getJson('/api/character/coverage');
    if (mine !== coverSeq) return;
    if (!Array.isArray(c.fields)) throw new Error('réponse sans champs');
    cover = c;
    if (wantedMiss) listMissing(wantedMiss);
    drawFilters();
    drawList();
    if (sheet) subTabs();
    else if (!wanted) render();
  } catch (e) {
    log([`Avancement illisible : ${e}`], false);
  }
}
/** Les noms et les alias, pour la recherche et la carte « Nom court ». */
const readNames = () =>
  namesRead()
    .then(() => {
      drawList();
      if (sheet && sub === 'fiche' && !namesChanges()) namesDraw();
    })
    .catch((e) => log([`Noms illisibles : ${e}`], false));

/** La fiche fermée : l'avancement. */
function showRecap() {
  render();
  return readCover();
}

// ------------------------------------------------------ le sous-onglet « Fiche »
// L'icône d'un rang de l'échelle ; vide ou hors échelle, pas d'image.
const rankIcon = (v) =>
  sheet.tiers.includes(v)
    ? `<img class="c-rkico" src="${rankSrc(v)}" alt="" aria-hidden="true" width="22" height="22" />`
    : `<img class="c-rkico" alt="" aria-hidden="true" width="22" height="22" hidden />`;

/**
 * Une cellule de rang ou de rôle, celle de l'onglet « Rangs » : un `select`
 * natif, l'icône du rang dans son cadre, le point d'une cellule modifiée.
 * `attrs` : son `id` (un champ à libellé) ou son `aria-label` (un palier).
 */
function cell(field, step, attrs) {
  const key = cellKey(field, step);
  const cur = valueOf(field, step);
  const list = listOf(field);
  // Valeur héritée hors liste : gardée dans le menu pour ne pas la perdre.
  const extra = [...new Set([baseOf(field, step), cur])].filter((v) => v && !list.includes(v));
  const cls = [cells.has(key) && 'dirty', refused.has(key) && 'refused'].filter(Boolean).join(' ');
  const rk = list !== sheet.roles;
  return `<span class="c-cell${rk ? ' rk' : ''}">${rk ? rankIcon(cur) : ''}<select class="${cls}" data-field="${field}"${
    step ? ` data-step="${step}"` : ''
  } ${attrs}>${['', ...extra, ...list]
    .map(
      (v) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(v) || '—'}</option>`,
    )
    .join('')}</select><i class="c-pt" aria-hidden="true"></i></span>`;
}

/** Le refus d'une clé, sous son champ ; vide, la ligne ne s'affiche pas. */
const err = (key, said = refused.get(key) ?? '') =>
  `<p class="c-err" data-err="${key}">${esc(said)}</p>`;

/** Les refus des cellules de paliers, en une ligne sous leur table. */
const tiersSaid = () =>
  TABLES.flatMap(([f, label]) =>
    sheet.steps
      .filter((s) => refused.has(cellKey(f, s.key)))
      .map((s) => `${s.label} · ${label} : ${refused.get(cellKey(f, s.key))}`),
  ).join(' — ');

/** La table des paliers : transcendance · rang · rôle · ✕, puis « ＋ palier ». */
function tiersHtml() {
  const shown = stepsShown();
  const free = stepsFree();
  const old = legacy();
  const rows = shown
    .map((s) => {
      // Le palier se change : les siens, plus ceux qui sont libres.
      const pick = [s, ...free].sort((a, b) => sheet.steps.indexOf(a) - sheet.steps.indexOf(b));
      return `<tr data-step="${s.key}">
        <td><select class="c-step" data-move="${s.key}" aria-label="Palier de transcendance">${pick
          .map(
            (p) => `<option value="${p.key}"${p === s ? ' selected' : ''}>${esc(p.label)}</option>`,
          )
          .join('')}</select></td>
        ${TABLES.map(
          ([f, label]) =>
            `<td>${cell(
              f,
              s.key,
              `aria-label="${label} à ${esc(s.label)}"${
                refused.has(cellKey(f, s.key))
                  ? ` title="${esc(refused.get(cellKey(f, s.key)))}"`
                  : ''
              }`,
            )}</td>`,
        ).join('')}
        <td class="c-del"><button class="btn icon" type="button" data-act="del-step" data-step="${s.key}" title="Retirer le palier" aria-label="Retirer le palier ${esc(s.label)}">✕</button></td>
      </tr>`;
    })
    .join('');
  return `${
    shown.length
      ? `<table class="c-tiers"><thead><tr><th>Transcendance</th><th>PvE</th><th>Rôle</th><th><span class="sr">Retirer</span></th></tr></thead><tbody>${rows}</tbody></table>`
      : '<p class="lbl">Le rang et le rôle valent à toute transcendance.</p>'
  }
    ${err('tiers', tiersSaid())}
    <div class="c-foot"><button class="btn ghost sm" type="button" data-act="add-step"${
      free.length ? '' : ' disabled title="Tous les paliers sont là."'
    } title="Un palier vide hérite du palier noté en dessous, sinon du rang de tête">＋ Palier</button>${
      old.length
        ? `<span class="lbl">Hors paliers pleins, conservé tel quel : ${esc(old.join(', '))}.</span>`
        : ''
    }</div>`;
}

/** Une vidéo curée : sa miniature (YouTube) ou le badge de sa plateforme, son titre, son auteur, sa date, ✕. */
const videoRow = (v, i) =>
  `<li${sheet.videos.some((d) => d.id === v.id) ? '' : ' class="dirty"'}>${
    v.platform === 'youtube'
      ? `<img src="${esc(videoThumb(v.id))}" alt="" aria-hidden="true" width="120" height="68" loading="lazy" />`
      : ''
  }<span class="c-vt">${esc(v.title || v.id)}</span>${videoBadge(v.platform)}<span class="lbl">${esc(
    [v.author, v.uploadDate?.slice(0, 10)].filter(Boolean).join(' · '),
  )}</span><button class="btn icon" type="button" data-act="del-video" data-i="${i}" title="Retirer" aria-label="Retirer ${esc(v.title || v.id)}">✕</button></li>`;

// « ＋ vidéo » : le formulaire partagé avec Guides ; la vidéo résolue se pose
// en fin de liste, et part avec « Enregistrer ».
const vidAdd = videoAdder({
  root: $('c-panel'),
  id: 'c-va',
  has: (id) => Boolean(sheet) && vidsNow().some((v) => v.id === id),
  scope: () => sheet?.char.id,
  onAdd: (v) => {
    // `author` et `uploadDate` : YouTube seul les rend.
    setVids([
      ...vidsNow(),
      {
        platform: v.platform,
        id: v.id,
        title: v.title,
        ...(v.author ? { author: v.author } : {}),
        ...(v.uploadDate ? { uploadDate: v.uploadDate } : {}),
      },
    ]);
    render();
    $('c-panel').querySelector('#c-va [data-va="url"]')?.focus();
  },
});

/** Les cellules de tête : les rangs, ceux de l'EE s'il en a un, le rôle. */
const mainCells = () => (sheet.ee ? [...MAIN.slice(0, 2), ...EE_RANKS, MAIN[2]] : MAIN);

/** L'en-tête d'une carte : son titre, « modifié », « refusé ». */
const cardHead = (card, title, more = '') =>
  `<div class="card-head"><strong>${title}</strong><span class="badge edit" data-mod="${card}">${
    cardMoved(card) ? 'modifié' : ''
  }</span><span class="badge ko" data-ko="${card}">${cardBad(card) ? 'refusé' : ''}</span>${more}</div>`;

function ficheHtml() {
  const p = prioNow();
  const now = tagsNow();
  const derived = sheet.char.tags ?? [];
  const videos = vidsNow();
  return `<div class="c-cols">
    <div class="card c-card${cardBad('ranks') ? ' ko' : ''}" data-card="ranks">
      ${cardHead('ranks', 'Rangs')}
      <div class="c-body">
        <div class="form">${mainCells()
          .map(
            ([f, label]) =>
              `<div class="field"><label for="c-f-${f}">${label}</label>${cell(f, undefined, `id="c-f-${f}"`)}${err(f)}</div>`,
          )
          .join('')}</div>
        <h3>Par transcendance</h3>
        <div id="c-tiers">${tiersHtml()}</div>
      </div>
    </div>
    <div class="card c-card${cardBad('kit') ? ' ko' : ''}" data-card="kit">
      ${cardHead('kit', 'Skills et tags')}
      <div class="c-body">
        <h3>Ordre des skills</h3>
        ${
          noPrio()
            ? '<p class="lbl">Une Core Fusion monte tous ses skills en même temps : pas d’ordre à saisir.</p>'
            : `<div class="form">${PRIOS.map(
                ([k, label]) =>
                  `<div class="field"><label for="c-p-${k}">${label}</label><input id="c-p-${k}" class="w-qty${
                    p[k] !== prioBase()[k] ? ' dirty' : ''
                  }${prioIssue(k) || refused.has('skillPriority') ? ' refused' : ''}" type="number" min="1" max="3" step="1" inputmode="numeric" data-prio="${k}" value="${esc(p[k])}" title="De 1 à 3 ; vide : non renseigné" /></div>`,
              ).join('')}</div>`
        }
        ${err('skillPriority', refused.get('skillPriority') ?? issuesIn('kit')[0]?.said ?? '')}
        <h3>Tags</h3>
        <div class="c-tags">${sheet.humanTags
          .map(
            (t) =>
              `<label class="check"><input type="checkbox" data-tag="${esc(t)}"${now.includes(t) ? ' checked' : ''} /> ${esc(TAG_LABELS[t] ?? t)}</label>`,
          )
          .join('')}</div>
        ${err('tags')}
        ${
          derived.length
            ? `<div class="c-derived"><span class="lbl">Donnés par le jeu</span>${derived
                .map((t) => `<span class="badge off">${esc(t)}</span>`)
                .join('')}</div>`
            : ''
        }
      </div>
    </div>
    <div class="card c-card c-wide" data-card="names"></div>
    <div class="card c-card c-wide${cardBad('videos') ? ' ko' : ''}" data-card="videos">
      ${cardHead('videos', 'Vidéos', `<span class="badge off">${videos.length}</span>`)}
      <div class="c-body">${
        videos.length
          ? `<ul class="c-videos">${videos.map(videoRow).join('')}</ul>`
          : '<p class="lbl">Aucune vidéo.</p>'
      }${err('videos')}
        <h3>Ajouter une vidéo</h3>
        ${vidAdd.html()}
      </div>
    </div>
  </div>`;
}

/** La carte « Nom court et recherche », dessinée seule : ses noms arrivent après la fiche. */
function namesDraw() {
  const card = $('c-panel').querySelector('[data-card="names"]');
  if (!card) return;
  card.classList.toggle('ko', cardBad('names'));
  card.innerHTML = `${cardHead('names', 'Nom court et recherche', namesTools())}<div class="c-body">${namesHtml()}</div>`;
}

// ------------------------------------- « Pros / Cons » et « Synergies »
const viewEnv = () => ({ imgBase: state.imgBase, esc });
/** Le rendu d'un texte dans une langue : ses segments ; en attendant, son texte brut. */
const pvBody = (t, lang) => {
  if (!t[lang]?.trim()) return '';
  const segs = pv.segs.get(t)?.[lang];
  return segs ? noteHtml(viewEnv(), segs) : esc(t[lang]);
};
const where = (list, i) => `${cap(LIST_WORDS[list])} ${i + 1}`;
/** Le bloc de rendu d'un texte ; du texte nu : la feuille le cache, le champ le dit déjà. */
const pvBox = (key, t, lang) =>
  `<p class="pv-note render${plain(pv.segs.get(t)?.[lang] ?? []) ? ' plain' : ''}" data-pv="${esc(key)}" data-pv-lang="${esc(lang)}">${pvBody(t, lang)}</p>`;
/** Les lignes d'une colonne, numérotées ; une traduction manquante laisse la sienne vide. */
const pvLines = (list, lang) =>
  numbered(
    lists[list].map((t, i) => {
      const cls = [
        lang === def() && rankMoved(list, i) && 'dirty',
        lang === def() && refused.has(`${list}:${i}`) && 'ko',
      ].filter(Boolean);
      return `<li data-rank="${i}"${cls.length ? ` class="${cls.join(' ')}"` : ''}>${pvBody(t, lang)}</li>`;
    }),
  );

/** L'état d'un texte, ou d'une colonne, pour son étiquette. */
const markOf = (t) =>
  Array.isArray(t)
    ? {
        stale: t.some(stale),
        partial: t.some(partial),
        tally: t.length
          ? `${t.filter((x) => others().every((l) => x[l]?.trim())).length} / ${t.length} entières`
          : '—',
      }
    : {
        stale: stale(t),
        partial: partial(t),
        tally: `${others().filter((l) => t[l]?.trim()).length} / ${others().length}`,
      };
/** Un texte de l'onglet (`text-field.mjs`) : le rendu au-dessus, l'anglais, la langue ouverte à côté. */
const field = (key, t, opts) => {
  texts.set(key, t);
  return textField({
    esc,
    def: def(),
    others: others(),
    attrs: `data-text="${esc(key)}"`,
    act: `data-act="translate-one" data-for="${esc(key)}"`,
    busy: tr.busy,
    ...markOf(t),
    ...opts,
  });
};

/** La tête d'un onglet de textes : traduire, et les langues à droite. */
const toolsHtml = () =>
  `<div class="c-tools"><button class="btn ghost${tr.busy ? ' busy' : ''}" type="button" data-act="translate"${
    tr.busy ? ' disabled' : ''
  } title="Traduit les textes anglais de l’onglet vers ${others().join(', ')} — seulement ceux dont l’anglais a bougé (leurs traductions sont alors ÉCRASÉES) ou à qui il manque une langue ; les autres restent (DeepL, puis Claude Haiku). À relire ; rien ne s’écrit avant « Enregistrer ».">Traduire</button><button class="btn ghost sm" type="button" data-act="translate-all"${
    tr.busy ? ' disabled' : ''
  } title="Retraduit TOUS les textes anglais de l’onglet, sur confirmation : les traductions corrigées à la main sont ÉCRASÉES.">Tout retraduire</button><span class="badge error" data-tr-error>${esc(tr.error)}</span><p class="c-ko" data-pv-error>${esc(pv.error)}</p>${langBar(others())}</div>`;

/** Les refus d'une colonne : ceux de la page, puis ceux du serveur par rang. */
const colSaid = (list) =>
  [
    ...issuesIn(list).map((x) => x.said),
    ...lists[list].flatMap((_, i) =>
      refused.has(`${list}:${i}`) ? [`${where(list, i)} : ${refused.get(`${list}:${i}`)}`] : [],
    ),
  ].join(' — ');

/** Une colonne de Pros / Cons : son rendu numéroté, puis UN bloc, une ligne par point. */
function colHtml(list, title) {
  const word = LIST_WORDS[list];
  const english = colLines(list, def()).join('\n');
  // Le saut de ligne après `<textarea>` est mangé par le navigateur : sans lui, c'est
  // celui d'un texte qui commence par une ligne vide qui le serait.
  const area = (lang) => {
    const on = lang === def();
    return `<textarea rows="3" data-col="${list}" data-lang="${esc(lang)}" data-block data-inline aria-label="${title}, ${on ? 'en anglais' : esc(lang)}" placeholder="${on ? `Un ${word} par ligne…` : esc(english)}"${
      on && colRefused(list) ? ' class="refused"' : ''
    }>\n${esc(colLines(list, lang).join('\n'))}</textarea>`;
  };
  return `<div class="card c-card${cardBad(list) ? ' ko' : ''}" data-card="${list}">
    ${cardHead(list, title, `<span class="badge off" data-n>${lists[list].length}</span>`)}
    <div class="c-body">${field(list, lists[list], {
      label: `Un ${word} par ligne`,
      area,
      render: (lang) =>
        `<div class="pv-note render ${list}" data-pv-list="${list}" data-pv-lang="${esc(lang)}">${pvLines(list, lang)}</div>`,
      after: err(list, colSaid(list)),
    })}</div>
  </div>`;
}

const prosConsHtml = () =>
  `<div class="c-stack">${toolsHtml()}${err('prosCons')}${colHtml('pros', 'Pros')}${colHtml('cons', 'Cons')}</div>`;

/** La raison d'un groupe de synergie. */
const reasonHtml = (line, i) => {
  const key = lineKey('synergies', line);
  const area = (lang) =>
    `<textarea rows="2" data-lang="${esc(lang)}" data-inline aria-label="Raison du groupe ${i + 1}, ${lang === def() ? 'en anglais' : esc(lang)}" placeholder="${esc(lang === def() ? '' : (line.text[def()] ?? ''))}"${
      lang === def() && refused.has(key) ? ' class="refused"' : ''
    }>\n${esc(line.text[lang] ?? '')}</textarea>`;
  return field(key, line.text, {
    label: 'Raison',
    area,
    render: (lang) => pvBox(key, line.text, lang),
    after: err(key),
  });
};

const heroName = (id) => roster?.find((c) => c.id === id)?.name ?? id;
/** Une tuile de héros : sa vignette, son nom dessous, ✕. Le roster pas encore lu : son id, le fond neutre. */
const heroHtml = (id) =>
  `<span class="c-hero">${heroTile(state, roster?.find((c) => c.id === id) ?? { id, name: id }, { name: true })}<button class="btn icon" type="button" data-act="del-hero" data-hero="${esc(id)}" title="Retirer" aria-label="Retirer ${esc(heroName(id))}">✕</button></span>`;

/** Une carte par groupe : ses héros, « ＋ Héros », puis la raison. */
const synHtml = () =>
  `<div class="c-stack">${lists.synergies.length ? toolsHtml() : ''}${err('synergies')}${
    lists.synergies.length
      ? lists.synergies
          .map((line, i) => {
            const bad = refused.has(lineKey('synergies', line));
            return `<div class="card c-card c-group${bad ? ' ko' : ''}" data-list="synergies" data-k="${line.k}">
        <div class="card-head"><strong>Groupe ${i + 1}</strong><span class="badge edit" data-mod-line>${
          lineMoved(line) ? 'modifié' : ''
        }</span><span class="badge ko" data-ko-line>${bad ? 'refusé' : ''}</span><button class="btn icon" type="button" data-act="del-line" title="Retirer le groupe" aria-label="Retirer le groupe ${i + 1}">✕</button></div>
        <div class="c-body">
          <div class="c-heroes">${line.heroes.map(heroHtml).join('')}<button class="btn ghost sm" type="button" data-act="add-hero" aria-haspopup="dialog">＋ Héros</button></div>
          ${reasonHtml(line, i)}
        </div>
      </div>`;
          })
          .join('')
      : '<p class="lbl">Aucune synergie pour ce héros.</p>'
  }
    <div class="c-foot"><button class="btn ghost" type="button" data-act="add-line" data-list="synergies">＋ Groupe</button></div>
  </div>`;

// ------------------------------------------------------ le sous-onglet « Skills »
/** Une image que le serveur a résolue : relative (`/images/…`), elle passe sous `imgBase`. */
const srcAt = (path) => esc(path.startsWith('/') ? `${state.imgBase}${path}` : path);
/** La tuile d'un effet, celle du site (`effectTile` de `gear-view.mjs`) : 22 px sur une chip, 28 dans le picker. */
const fxTile = (icon, isDebuff, px = 22) => effectTile(viewEnv(), icon, isDebuff, px);

/** Un effet ajouté à une carte, tel que le catalogue le connaît ; sinon sa ref. */
function addedChip(ref, catalog = sheet.kit.catalog) {
  const o = catalog[ref];
  return { ref, name: o?.name ?? ref, icon: o?.icon, isDebuff: o?.isDebuff ?? false };
}

/** Où une carte lit ses deux listes : une carte de skill, ou celle de l'EE. */
const kitAt = (card) => ({
  now: (kind) => kitNow(kind, card),
  base: (kind) => kitBase(kind, card),
});
const eeAt = { now: eeNow, base: eeBase };

/**
 * Une chip d'une carte (`at` : ses listes). Celle que le kit pose (`auto`) : ✕
 * la masque — barrée et atténuée, « rétablir » la rend. Un effet ajouté (`add`) :
 * son badge, et ✕ le retire. Le bord accent : son état n'est pas celui du disque.
 * Sur la carte du skill burstable, une chip que seuls ses bursts apportent
 * (`via`) le dit : « via burst 1, 2 ».
 */
function chipHtml(at, c, kind) {
  const add = kind === 'add';
  const now = at.now(add ? 'add' : 'hide').includes(c.ref);
  const off = !add && now;
  const moved = now !== at.base(add ? 'add' : 'hide').includes(c.ref);
  return `<span class="chip c-chip${off ? ' off' : ''}${moved ? ' dirty' : ''}" data-kind="${kind}" data-ref="${esc(c.ref)}" title="${esc(c.ref)}">${fxTile(c.icon, c.isDebuff)}<span class="c-chn text-${c.isDebuff ? 'debuff' : 'buff'}">${esc(c.name)}</span>${
    c.via?.length ? `<span class="badge off c-via">via burst ${esc(c.via.join(', '))}</span>` : ''
  }${add ? '<span class="badge edit">ajoutée</span>' : ''}${
    off
      ? `<button class="btn ghost sm" type="button" data-act="show-chip" aria-label="Rétablir ${esc(c.name)}">rétablir</button>`
      : `<button class="btn icon" type="button" data-act="${add ? 'del-chip' : 'hide-chip'}" title="${
          add ? 'Retirer' : 'Masquer sur cette carte'
        }" aria-label="${add ? 'Retirer' : 'Masquer'} ${esc(c.name)}">✕</button>`
  }</span>`;
}

/** La description d'un skill, sans les sauts de ligne qui la terminent (la moitié « chaîne » d'un chain_passive). */
const skillDesc = (desc) => desc.replace(/(?:\\n|\s)+$/, '');

/** L'intérieur d'une carte de skill : son en-tête, sa description, ses chips, « ＋ effet ». */
function skillInner(card) {
  const key = `kit:${card.id}`;
  const at = kitAt(card.id);
  return `<div class="card-head">${
    card.iconSrc
      ? `<img class="c-skico" src="${srcAt(card.iconSrc)}" alt="" aria-hidden="true" width="36" height="36" />`
      : ''
  }<strong>${esc(card.name || '(sans nom)')}</strong><span class="lbl c-skid">${esc(card.id)} · ${esc(card.type)}</span><span class="badge edit">${
    cardChanges(card.id) ? 'modifié' : ''
  }</span><span class="badge ko">${refused.has(key) ? 'refusé' : ''}</span></div>
    <div class="c-body">
      ${card.desc ? `<p class="render">${gameText(viewEnv(), skillDesc(card.desc))}</p>` : ''}
      <div class="c-chips">${card.chips.map((c) => chipHtml(at, c, 'auto')).join('')}${kitNow(
        'add',
        card.id,
      )
        .map((ref) => chipHtml(at, addedChip(ref), 'add'))
        .join(
          '',
        )}<button class="btn ghost sm" type="button" data-act="add-chip" aria-haspopup="dialog">＋ Effet</button></div>
      ${err(key)}
    </div>`;
}
const skillClass = (card) => `card c-card c-skill${refused.has(`kit:${card.id}`) ? ' ko' : ''}`;

/** Un pourcentage tel que la fiche l'écrit en français : « 2,5 ». */
const pct = (n) => esc(String(n).replace('.', ','));

/**
 * Les bursts du skill burstable, EN LECTURE : une colonne par burst — son coût,
 * son texte, ses chips propres en tuiles, sans geste (ni ✕, ni « ＋ effet », ni
 * `data-kit` : rien n'y compte dans la savebar). Rien sans burst.
 */
function burstsHtml() {
  const bursts = sheet.kit.bursts ?? [];
  if (!bursts.length) return '';
  return `<details class="card c-card c-wide" data-read="bursts">
      <summary class="card-head"><strong>Bursts</strong><span class="lbl">en lecture</span></summary>
      <div class="c-body c-bursts">${bursts
        .map(
          (b) => `<div class="c-burst">
          <strong>Burst ${esc(b.level)}${b.cost !== undefined ? ` · ${esc(b.cost)} AP` : ''}</strong>
          ${b.desc ? `<p class="c-desc">${gameText(viewEnv(), skillDesc(b.desc))}</p>` : ''}
          <div class="c-chips">${b.chips
            .map(
              (c) =>
                `<span class="chip c-chip" title="${esc(c.ref)}">${fxTile(c.icon, c.isDebuff)}<span class="c-chn text-${c.isDebuff ? 'debuff' : 'buff'}">${esc(c.name)}</span></span>`,
            )
            .join('')}</div>
        </div>`,
        )
        .join('')}</div>
    </details>`;
}

/**
 * Les paliers de transcendance, EN LECTURE (la section du site) : une ligne par
 * palier — son libellé, ses bonus d'ATK, DEF, HP (cumulés : des totaux, comme
 * la table du jeu), les lignes de son passif unique. Rien sans palier.
 */
function transcendHtml() {
  const tiers = sheet.kit.transcend ?? [];
  if (!tiers.length) return '';
  return `<details class="card c-card c-wide" data-read="transcend">
      <summary class="card-head"><strong>Transcendance</strong><span class="lbl">en lecture, bonus cumulés</span></summary>
      <div class="c-body"><div class="scroll"><table class="c-trans">
        <thead><tr><th>Palier</th><th>Bonus</th><th>Passif</th></tr></thead>
        <tbody>${tiers
          .map(
            (t) => `<tr>
          <td class="c-step">${esc(t.label)}</td>
          <td class="c-trb">+${pct(t.atkPct)} % ATK · +${pct(t.defPct)} % DEF · +${pct(t.hpPct)} % HP</td>
          <td>${
            t.passives.length
              ? t.passives.map((l) => `<p class="c-desc">${gameText(viewEnv(), l)}</p>`).join('')
              : '<span class="lbl">—</span>'
          }</td>
        </tr>`,
          )
          .join('')}</tbody>
      </table></div></div>
    </details>`;
}

/**
 * Une carte par skill, comme la fiche du site : mains, passifs, chaîne, duo ;
 * dessous, en lecture, les bursts et la transcendance.
 */
function skillsHtml() {
  const { cards, error } = sheet.kit;
  if (error) return `<div class="empty">Kit illisible : ${esc(error)}.</div>`;
  if (!cards.length) return '<div class="empty">Aucune carte de skill.</div>';
  return `<div class="c-cols">${cards
    .map((c) => `<div class="${skillClass(c)}" data-kit="${esc(c.id)}">${skillInner(c)}</div>`)
    .join(
      '',
    )}<div class="c-wide c-foot">${err('kit')}</div>${burstsHtml()}${transcendHtml()}</div>`;
}

/** La carte d'un skill à l'écran, par son id (`…::dual` : pas un sélecteur sûr). */
const skillEl = (id) =>
  [...$('c-panel').querySelectorAll('[data-kit]')].find((el) => el.dataset.kit === id);

/**
 * Une carte de skill redessinée seule, après un geste sur ses chips ; le focus
 * va à `focus` — `[kind, ref]` : le bouton de cette chip ; sinon « ＋ effet ».
 */
function skillDraw(card, focus) {
  const at = skillEl(card.id);
  if (!at) return;
  at.className = skillClass(card);
  at.innerHTML = skillInner(card);
  marks();
  const chip =
    focus &&
    [...at.querySelectorAll('[data-ref]')].find(
      (el) => el.dataset.kind === focus[0] && el.dataset.ref === focus[1],
    );
  (chip ?? at).querySelector(chip ? 'button' : '[data-act="add-chip"]')?.focus();
}

/**
 * Le catalogue des effets en options du picker, par nom. Des effets DISTINCTS
 * partagent un nom (variante irremovable, natures opposées) : les homonymes
 * sont suffixés, et l'id départage ce qui reste — la règle de l'éditeur de
 * l'admin.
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

/**
 * « ＋ effet » : le picker partagé, sur un catalogue d'effets — ceux que la
 * carte n'a pas déjà en ajout (`have`). `onPick` reçoit celui qu'on y choisit.
 */
function pickFx({ title, catalog, have, opener, onPick }) {
  const options = fxOptions(catalog).filter((o) => !have.includes(o.id));
  openHeroPicker({
    title,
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
    opener,
    onPick,
  });
}

/** « ＋ effet » d'une carte de skill : l'effet choisi s'ajoute à la carte. */
const pickEffect = (card) =>
  pickFx({
    title: `Ajouter un effet — ${card.name || card.id}`,
    catalog: sheet.kit.catalog,
    have: kitNow('add', card.id),
    opener: () => skillEl(card.id)?.querySelector('[data-act="add-chip"]'),
    onPick: (id) => {
      kitSet('add', card.id, [...kitNow('add', card.id), id]);
      skillDraw(card);
    },
  });

/** Un geste sur une carte de skill : « ＋ effet », ou le bouton d'une de ses chips. */
function kitAct(at, el) {
  const card = sheet.kit.cards.find((c) => c.id === at.dataset.kit);
  if (!card) return;
  const { act } = el.dataset;
  if (act === 'add-chip') return pickEffect(card);
  const chip = el.closest('[data-ref]');
  if (!chip) return;
  const { ref } = chip.dataset;
  const kind = act === 'del-chip' ? 'add' : 'hide';
  const now = kitNow(kind, card.id);
  kitSet(kind, card.id, act === 'hide-chip' ? [...now, ref] : now.filter((r) => r !== ref));
  skillDraw(card, kind === 'hide' && ['auto', ref]);
}

// ------------------------------------------------------ le sous-onglet « EE »
/** La carte des chips de l'EE, à l'écran. */
const eeChipsEl = () => $('c-panel').querySelector('[data-card="ee-chips"]');

/**
 * L'intérieur de la carte « Chips » : la rangée d'une carte de Skills — les chips
 * que les passifs posent, les effets ajoutés, « ＋ effet » — puis l'aide-mémoire :
 * la description de chaque chip visible et de chaque ajout.
 */
function eeChipsInner() {
  const { chips, catalog } = sheet.ee;
  const added = eeNow('add').map((ref) => ({
    ...addedChip(ref, catalog),
    desc: catalog[ref]?.desc,
  }));
  const memo = [...chips.filter((c) => !eeNow('hide').includes(c.ref)), ...added].filter(
    (c) => c.desc,
  );
  return `${cardHead('ee-chips', 'Effets')}
    <div class="c-body">
      <div class="c-chips">${
        chips.length || added.length ? '' : '<span class="lbl">Aucun effet.</span>'
      }${chips.map((c) => chipHtml(eeAt, c, 'auto')).join('')}${added
        .map((c) => chipHtml(eeAt, c, 'add'))
        .join(
          '',
        )}<button class="btn ghost sm" type="button" data-act="add-chip" aria-haspopup="dialog">＋ Effet</button></div>
      ${err('ee')}
      ${
        memo.length
          ? `<ul class="c-memo">${memo
              .map(
                (c) =>
                  `<li class="lbl">${fxTile(c.icon, c.isDebuff)}<span><strong>${esc(c.name)}</strong> — ${gameText(viewEnv(), skillDesc(c.desc))}</span></li>`,
              )
              .join('')}</ul>`
          : ''
      }
    </div>`;
}

/**
 * L'EE du perso : sa tuile d'item et son nom — et son second porteur, quand le
 * site en montre un —, ses passifs en lecture, ses chips. Ses deux rangs sont dans « Fiche ».
 */
function eeHtml() {
  const e = sheet.ee;
  if (!e) return '<div class="empty">Ce perso n’a pas d’EE.</div>';
  return `<div class="c-cols">
    <div class="card pad c-wide c-ee">
      ${itemTile(viewEnv(), e, 56)}
      <div class="c-id">${itemName(viewEnv(), e.name, e.grade, 'c-een')}${
        e.companion ? `<span class="lbl">porté aussi par ${esc(e.companion.name)}</span>` : ''
      }</div>
    </div>
    <div class="card c-card c-wide" data-card="ee-passives">
      <div class="card-head"><strong>Passifs</strong><span class="lbl">en lecture</span></div>
      <div class="c-body">${
        e.passives.length
          ? e.passives
              .map(
                (p) =>
                  `<div class="c-passive"><div><span class="badge off">${
                    p.level <= 1 ? 'Déblocage' : `+${esc(p.level)}`
                  }</span><strong>${esc(p.name)}</strong></div>${p.texts
                    .map((t) => `<p class="render">${gameText(viewEnv(), skillDesc(t))}</p>`)
                    .join('')}</div>`,
              )
              .join('')
          : '<p class="lbl">aucun passif</p>'
      }</div>
    </div>
    <div class="card c-card c-wide${cardBad('ee-chips') ? ' ko' : ''}" data-card="ee-chips">${eeChipsInner()}</div>
  </div>`;
}

/**
 * La carte des chips de l'EE redessinée seule, après un geste ; le focus va à
 * `focus` — `[kind, ref]` : le bouton de cette chip ; sinon « ＋ effet ».
 */
function eeDraw(focus) {
  const at = eeChipsEl();
  if (!at) return;
  at.innerHTML = eeChipsInner();
  marks();
  const chip =
    focus &&
    [...at.querySelectorAll('[data-ref]')].find(
      (el) => el.dataset.kind === focus[0] && el.dataset.ref === focus[1],
    );
  (chip ?? at).querySelector(chip ? 'button' : '[data-act="add-chip"]')?.focus();
}

/** Un geste sur la carte des chips de l'EE : « ＋ effet », ou le bouton d'une chip. */
function eeAct(el) {
  const { act } = el.dataset;
  if (act === 'add-chip')
    return pickFx({
      title: `Ajouter un effet — ${sheet.ee.name}`,
      catalog: sheet.ee.catalog,
      have: eeNow('add'),
      opener: () => eeChipsEl()?.querySelector('[data-act="add-chip"]'),
      onPick: (id) => {
        eeSet('add', [...eeNow('add'), id]);
        eeDraw();
      },
    });
  const chip = el.closest('[data-ref]');
  if (!chip) return;
  const { ref } = chip.dataset;
  const kind = act === 'del-chip' ? 'add' : 'hide';
  const now = eeNow(kind);
  eeSet(kind, act === 'hide-chip' ? [...now, ref] : now.filter((r) => r !== ref));
  eeDraw(kind === 'hide' && ['auto', ref]);
}

/** La ligne d'un élément du panneau : sa liste, son modèle, son élément. */
function lineAt(target) {
  const el = target.closest('[data-k]');
  if (!el) return null;
  const { list, k } = el.dataset;
  const line = lists[list].find((l) => l.k === k);
  return line ? { el, list, line } : null;
}

const growAll = (root) => root.querySelectorAll('textarea[data-lang]').forEach(grow);

/** L'aperçu en place, dans une langue : son atténuation, et `redraw` son contenu. */
function pvPaint(lang, redraw) {
  const panel = $('c-panel');
  for (const el of panel.querySelectorAll('[data-pv], [data-pv-list]')) {
    if (el.dataset.pvLang !== lang) continue;
    el.classList.toggle('busy', pvOf(lang).busy);
    if (!redraw) continue;
    if (el.dataset.pvList) el.innerHTML = pvLines(el.dataset.pvList, lang);
    else {
      const t = texts.get(el.dataset.pv);
      if (!t) continue;
      el.innerHTML = pvBody(t, lang);
      el.classList.toggle('plain', plain(pv.segs.get(t)?.[lang] ?? []));
    }
  }
  for (const el of panel.querySelectorAll('[data-pv-error]')) el.textContent = pv.error;
}

/**
 * Demande l'aperçu de TOUS les textes du sous-onglet montré, dans une langue. Pendant
 * la requête le rendu précédent reste, atténué ; une réponse arrivée après une requête
 * plus récente est ignorée ; un refus est dit en tête, et se retente au prochain changement.
 */
/**
 * Demande l'aperçu de TOUTES les lignes du sous-onglet montré, dans la langue
 * de la savebar — une langue qu'une ligne ne porte pas se replie sur l'anglais,
 * comme au rendu du site. Pendant la requête le rendu précédent reste, atténué ;
 * une réponse arrivée après une requête plus récente est ignorée ; un refus ou
 * un échec réseau est dit près de « Traduire », et se retente au prochain
 * changement.
 */
async function pvFetch(lang) {
  if (!sheet || !TEXT_TABS[sub]) return;
  const shown = [...texts.values()].flat();
  if (!shown.length) return;
  const mine = pvOf(lang);
  const body = JSON.stringify({ texts: shown.map((t) => t[lang] ?? ''), lang });
  // Le héros compte : un autre peut avoir les mêmes textes, pas les mêmes objets.
  const sent = `${loads} ${sub} ${body}`;
  if (sent === mine.sent) return;
  mine.sent = sent;
  const n = ++mine.seq;
  mine.busy = true;
  pvPaint(lang, false);
  let error = '';
  try {
    const res = await fetch('/api/character/preview', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
    });
    const r = await res.json();
    if (n !== mine.seq) return;
    if (!res.ok || !r.segments) throw new Error(r.error ?? r.log?.[0] ?? `réponse ${res.status}`);
    shown.forEach((t, i) => pv.segs.set(t, { ...pv.segs.get(t), [lang]: r.segments[i] ?? [] }));
  } catch (e) {
    if (n !== mine.seq) return;
    error = `Aperçu indisponible : ${e instanceof Error ? e.message : String(e)}`;
    mine.sent = '';
  }
  pv.error = error;
  mine.busy = false;
  pvPaint(lang, true);
}
const pvAll = () => {
  if (!sheet) return;
  pvFetch(def());
  if (others().includes(openLang())) pvFetch(openLang());
};
/** L'aperçu suit un changement : aussitôt, ou `delay` ms après la dernière frappe. */
function pvAsk(delay = 0) {
  clearTimeout(pv.timer);
  if (delay) pv.timer = setTimeout(pvAll, delay);
  else pvAll();
}
document.addEventListener('quick:langs', () => {
  if (!sheet || $('tab-character').hidden) return;
  growAll($('c-panel'));
  pvAll();
});

/**
 * Gear reco, monté dans son hôte pour le perso de la fiche — une fois par
 * perso : y revenir retrouve ses builds en attente. Le module prévient à chaque
 * changement : le point du sous-onglet suit. Un état illisible (le journal le
 * dit) se retente à la prochaine venue.
 */
function showGear() {
  const { id } = sheet.char;
  if (geared === id) return;
  geared = id;
  const at = wantedGear;
  wantedGear = {};
  mountGear($('c-gear'), sheet.char, {
    ...at,
    onChange: () => {
      subTabs();
      bar();
    },
  })
    .then((ok) => {
      if (!ok && geared === id) geared = null;
    })
    .catch((e) => {
      if (geared === id) geared = null;
      log([`Gear reco illisible : ${e}`], false);
    });
}

/**
 * Le sous-onglet montré, redessiné en entier : un autre perso, « Annuler »,
 * l'état relu — et, sans héros, l'avancement.
 */
function render() {
  const panel = $('c-panel');
  // Gear reco vit dans son hôte, à côté : il garde son DOM d'une venue à l'autre.
  const gearOn = Boolean(sheet) && sub === 'gear';
  texts.clear();
  panel.hidden = gearOn;
  $('c-gear').hidden = !gearOn;
  panel.innerHTML = !sheet
    ? recapHtml()
    : gearOn
      ? ''
      : sub === 'fiche'
        ? ficheHtml()
        : sub === 'pros-cons'
          ? prosConsHtml()
          : sub === 'synergies'
            ? synHtml()
            : sub === 'ee'
              ? eeHtml()
              : skillsHtml();
  growAll(panel);
  if (sheet && sub === 'fiche') namesDraw();
  subTabs();
  bar();
  pvAsk();
  if (gearOn) showGear();
}

/** Ce qui suit la saisie dans une colonne, sans la redessiner : son compte, son bord refusé. */
function colMarks(card, list) {
  card
    .querySelector(`textarea[data-col][data-lang="${def()}"]`)
    .classList.toggle('refused', colRefused(list));
  card.querySelector('[data-n]').textContent = String(lists[list].length);
}

/** Ce qui suit la saisie dans un groupe de Synergies, sans le redessiner. */
function lineMarks({ el, list, line }) {
  const bad = refused.has(lineKey(list, line));
  el.querySelector(`textarea[data-lang="${def()}"]`).classList.toggle('refused', bad);
  el.classList.toggle('ko', bad);
  el.querySelector('[data-mod-line]').textContent = lineMoved(line) ? 'modifié' : '';
  el.querySelector('[data-ko-line]').textContent = bad ? 'refusé' : '';
}

/**
 * Ce qui suit une saisie SANS redessiner la carte — le champ y perdrait le
 * focus : les badges et le bord des cartes, les refus sous les champs, les
 * points des sous-onglets, la savebar.
 */
function marks() {
  const panel = $('c-panel');
  for (const card of panel.querySelectorAll('[data-card]')) {
    const id = card.dataset.card;
    if (!cardKeys[id]) continue;
    card.classList.toggle('ko', cardBad(id));
    card.querySelector(`[data-mod="${id}"]`).textContent = cardMoved(id) ? 'modifié' : '';
    card.querySelector(`[data-ko="${id}"]`).textContent = cardBad(id) ? 'refusé' : '';
    if (id === 'pros' || id === 'cons') colMarks(card, id);
  }
  for (const at of panel.querySelectorAll('[data-err]')) {
    const key = at.dataset.err;
    at.textContent =
      key === 'tiers'
        ? tiersSaid()
        : key === 'pros' || key === 'cons'
          ? colSaid(key)
          : key === 'names'
            ? namesRefused()
            : (refused.get(key) ??
              (key === 'skillPriority' ? (issuesIn('kit')[0]?.said ?? '') : ''));
  }
  for (const input of panel.querySelectorAll('[data-prio]')) {
    const k = input.dataset.prio;
    input.classList.toggle('dirty', prioNow()[k] !== prioBase()[k]);
    input.classList.toggle('refused', Boolean(prioIssue(k)) || refused.has('skillPriority'));
  }
  for (const el of panel.querySelectorAll('[data-text]')) {
    const t = texts.get(el.dataset.text);
    if (t) markField(el, markOf(t));
  }
  for (const el of panel.querySelectorAll('[data-k]')) {
    const found = lineAt(el);
    if (found) lineMarks(found);
  }
  subTabs();
  bar();
}

/** La table des paliers seule : un palier ajouté, retiré ou déplacé. */
function tiersDraw(focus) {
  $('c-tiers').innerHTML = tiersHtml();
  marks();
  if (focus) $('c-tiers').querySelector(focus)?.focus();
}

$('c-panel').onchange = (e) => {
  if (!sheet) return;
  const move = e.target.closest('select[data-move]');
  if (move) {
    // Le palier change : son rang et son rôle le suivent.
    const from = move.dataset.move;
    const to = move.value;
    for (const [f] of TABLES) {
      const v = valueOf(f, from);
      setCell(f, from, '');
      setCell(f, to, v);
    }
    added.delete(from);
    added.add(to);
    return tiersDraw(`select[data-move="${to}"]`);
  }
  const s = e.target.closest('select[data-field]');
  if (s) {
    const { field, step } = s.dataset;
    setCell(field, step, s.value);
    // Un palier vidé à la main reste à l'écran : ✕ le retire.
    if (step) added.add(step);
    const key = cellKey(field, step);
    s.className = cells.has(key) ? 'dirty' : '';
    s.removeAttribute('title');
    // L'icône du rang suit le menu.
    const icon = s.parentElement.querySelector('.c-rkico');
    if (icon) {
      icon.hidden = !sheet.tiers.includes(s.value);
      if (!icon.hidden) icon.src = rankSrc(s.value);
    }
    return marks();
  }
  const box = e.target.closest('input[data-tag]');
  if (box) {
    const now = sheet.humanTags.filter(
      (t) => $('c-panel').querySelector(`input[data-tag="${t}"]`)?.checked,
    );
    tags = now.join('|') === tagsBase().join('|') ? null : now;
    refused.delete('tags');
    marks();
  }
};

// Frappe : l'état suit, le champ n'est jamais redessiné (le curseur y resterait perdu).
$('c-panel').oninput = (e) => {
  if (!sheet) return;
  const col = e.target.closest('textarea[data-col]');
  if (col) {
    const { col: list, lang } = col.dataset;
    setCol(list, lang, col.value);
    // Un refus de la colonne vise un rang qui vient peut-être de bouger : levés.
    for (const k of [...refused.keys()]) if (k.startsWith(`${list}:`)) refused.delete(k);
    refused.delete(TEXT_FIELDS[sub]);
    grow(col);
    const card = col.closest('[data-card]');
    // Les traductions suivent leur ligne : les autres blocs se remettent en face.
    if (lang === def()) {
      const english = colLines(list, def()).join('\n');
      for (const other of card.querySelectorAll('.tr textarea')) {
        other.placeholder = english;
        other.value = colLines(list, other.dataset.lang).join('\n');
        grow(other);
      }
    }
    for (const el of card.querySelectorAll('[data-pv-list]'))
      el.innerHTML = pvLines(list, el.dataset.pvLang);
    marks();
    return pvAsk(PV_DELAY);
  }
  const area = e.target.closest('textarea[data-lang]');
  const found = area && lineAt(area);
  if (found) {
    const { el, list, line } = found;
    const { lang } = area.dataset;
    if (lang === def()) line.text[lang] = area.value;
    else writeTr(line.text, lang, area.value);
    refused.delete(lineKey(list, line));
    refused.delete(TEXT_FIELDS[sub]);
    grow(area);
    // Une traduction pas encore écrite montre l'anglais qu'elle remplacera.
    if (lang === def())
      for (const other of el.querySelectorAll('.tr textarea')) other.placeholder = area.value;
    marks();
    return pvAsk(PV_DELAY);
  }
  if (namesInput(e.target)) return marks();
  const input = e.target.closest('input[data-prio]');
  if (!input) return;
  const next = { ...prioNow(), [input.dataset.prio]: input.value.trim() };
  prio = PRIOS.every(([k]) => next[k] === prioBase()[k]) ? null : next;
  refused.delete('skillPriority');
  marks();
};

$('c-panel').onkeydown = (e) => {
  if (sheet && namesKey(e)) marks();
};

$('c-panel').onclick = (e) => {
  // L'avancement : un champ liste, à gauche, les héros à qui il manque.
  const field = e.target.closest('[data-cov]')?.dataset.cov;
  if (field) {
    listMissing(field);
    return $('c-heroes').querySelector('[data-hero-id]')?.focus();
  }
  const el = e.target.closest('[data-act]');
  if (!el || !sheet) return;
  const { act, step } = el.dataset;
  const skill = el.closest('[data-kit]');
  if (skill) return kitAct(skill, el);
  if (el.closest('[data-card="ee-chips"]')) return eeAct(el);
  if (act === 'add-step') {
    const next = stepsFree()[0];
    if (!next) return;
    added.add(next.key);
    return tiersDraw(`select[data-field="rankByTranscend"][data-step="${next.key}"]`);
  }
  if (act === 'del-step') {
    for (const [f] of TABLES) setCell(f, step, '');
    added.delete(step);
    return tiersDraw('[data-act="add-step"]');
  }
  if (act === 'translate' || act === 'translate-all') return translate(act === 'translate-all');
  if (act === 'translate-one') return translate(false, texts.get(el.dataset.for));
  if (act === 'del-alias') {
    namesDrop(Number(el.dataset.i));
    return marks();
  }
  if (act === 'add-line') {
    const { list } = el.dataset;
    const line = newLine();
    lists[list].push(line);
    render();
    return $('c-panel').querySelector(`[data-k="${line.k}"] textarea`)?.focus();
  }
  const found = lineAt(el);
  if (found && act === 'del-line') {
    const { list, line } = found;
    lists[list] = lists[list].filter((l) => l !== line);
    if (line.base !== null) gone++;
    refused.delete(lineKey(list, line));
    refused.delete(TEXT_FIELDS[sub]);
    render();
    return $('c-panel').querySelector(`[data-act="add-line"][data-list="${list}"]`)?.focus();
  }
  if (found && (act === 'add-hero' || act === 'del-hero')) {
    const { list, line } = found;
    const adder = () => $('c-panel').querySelector(`[data-k="${line.k}"] [data-act="add-hero"]`);
    const set = (heroes) => {
      line.heroes = heroes;
      refused.delete(lineKey(list, line));
      refused.delete(TEXT_FIELDS[sub]);
      render();
      adder()?.focus();
    };
    if (act === 'del-hero') return set(line.heroes.filter((id) => id !== el.dataset.hero));
    // Le picker partagé, en multi : les héros du groupe cochés, le perso de la fiche exclu.
    return openHeroPicker({
      title: 'Héros du groupe',
      roster: (roster ?? []).filter((c) => c.id !== sheet.char.id),
      imgBase: state.imgBase,
      multi: true,
      chosen: line.heroes,
      opener: adder,
      onPick: set,
    });
  }
  if (act === 'del-video') {
    setVids(vidsNow().filter((_, i) => i !== Number(el.dataset.i)));
    render();
    $('c-panel').querySelector('#c-va [data-va="url"]')?.focus();
  }
};

/**
 * « Traduire » : les textes anglais de l'onglet, d'un seul appel — ceux dont l'anglais a
 * bougé (toutes leurs langues sont refaites) et ceux à qui il manque une langue (elle
 * seule est remplie). `whole` (« Tout retraduire ») : tous, sur confirmation ; `only` : un
 * texte, ou une colonne. Le résultat se pose dans la page : il ne part au disque qu'à
 * « Enregistrer », où le serveur contrôle les tags des traductions comme ceux de l'anglais.
 */
async function translate(whole = false, only = null) {
  if (tr.busy || !TEXT_TABS[sub]) return;
  const todo = [...(only ? [only] : texts.values())]
    .flat()
    .filter((t) => en(t) && (whole || stale(t) || partial(t)))
    .map((t) => ({ t, en: en(t), all: whole || stale(t) }));
  if (!todo.length)
    return log(
      [
        whole
          ? 'Rien à traduire : aucun texte anglais dans cet onglet.'
          : 'Rien à traduire : les textes anglais de cet onglet sont déjà traduits (« Tout retraduire » les refait).',
      ],
      true,
    );
  const placed = todo.filter((x) => hasTr(x.t)).length;
  if (
    whole &&
    placed &&
    !confirm(
      `Retraduire tout l’onglet ? Les traductions en place de ${plural(placed, 'texte')} seront remplacées, y compris celles corrigées à la main.`,
    )
  )
    return;
  tr = { busy: true, error: '' };
  for (const el of $('c-panel').querySelectorAll('[data-act^="translate"]')) {
    el.disabled = true;
    el.classList.toggle('busy', el.dataset.act === 'translate');
  }
  for (const el of $('c-panel').querySelectorAll('[data-tr-error]')) el.textContent = '';
  bar();
  log([], undefined, `traduction de ${plural(todo.length, 'texte')}`);
  const alive = (t) =>
    LISTS.some((list) => lists[list].some((x) => (byRank(list) ? x : x.text) === t));
  let filled = 0;
  const lost = [];
  try {
    const res = await fetch('/api/translate', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ texts: todo.map((x) => x.en) }),
    });
    const r = await res.json();
    if (!r.results) throw new Error(r.error ?? r.log?.[0] ?? `réponse ${res.status}`);
    if (r.provider === 'none') throw new Error('le traducteur n’a rien rendu');
    todo.forEach((x, i) => {
      // Une ligne retirée pendant l'appel n'attend plus rien.
      if (!alive(x.t)) return;
      const out = r.results[i] ?? {};
      const got = Object.keys(out).filter(
        (l) => others().includes(l) && out[l]?.trim() && (x.all || !x.t[l]?.trim()),
      );
      if (!got.length) return;
      for (const l of got) x.t[l] = out[l].trim();
      // Une langue refusée garde sa vieille traduction : le texte reste « à retraduire ».
      // L'anglais ENVOYÉ fait référence : retouché pendant l'appel, il l'est aussi.
      const kept = x.all && stale(x.t) ? refusedLangs(others(), out, x.t) : [];
      if (kept.length) lost.push(...kept);
      else born.set(x.t, { at: x.en, late: false });
      filled += got.length;
    });
    if (filled)
      for (const k of [...refused.keys()])
        if (texts.has(k.replace(/^(pros|cons):.*/, '$1'))) refused.delete(k);
    log(
      [
        filled
          ? `${plural(todo.length, 'texte')} : ${plural(filled, 'traduction')} posée${filled > 1 ? 's' : ''} par ${
              r.provider === 'haiku' ? 'Claude Haiku (quota DeepL vide)' : 'DeepL'
            } — à relire, puis « Enregistrer ».`
          : 'Le traducteur n’a rien rendu.',
        ...refusedNote(lost),
        // Le glossaire des noms propres du jeu : appliqué, ou pourquoi pas.
        ...(r.glossary ?? []),
      ],
      true,
    );
  } catch (e) {
    tr.error = e instanceof Error ? e.message : String(e);
    log([`Traduction refusée : ${tr.error}`], false);
  } finally {
    tr.busy = false;
    // Ce qui vient d'être traduit se montre : c'est à relire.
    if (filled) showLang(openLang() || others()[0]);
    render();
  }
}

// ------------------------------------------------------ les sous-onglets
/** L'adresse dit le perso et le sous-onglet : recharger y revient. */
const writeHash = () =>
  history.replaceState(
    null,
    '',
    sheet ? `#character/${encodeURIComponent(sheet.char.id)}/${sub}` : '#character',
  );

function showSub(id) {
  if (id === sub || !subsOn().some((s) => s.id === id)) return;
  sub = id;
  render();
  writeHash();
}
$('c-tabs').onclick = (e) => {
  const el = e.target.closest('[role="tab"]:not([disabled])');
  if (el) showSub(el.dataset.sub);
};
// Flèches, Début, Fin : le sous-onglet voisin parmi ceux qui sont allumés (les
// bouts se rejoignent), le premier, le dernier — montré aussitôt, avec le focus.
$('c-tabs').onkeydown = (e) => {
  const on = subsOn();
  const at = on.findIndex((s) => s.id === sub);
  const to = {
    ArrowLeft: (at + on.length - 1) % on.length,
    ArrowRight: (at + 1) % on.length,
    Home: 0,
    End: on.length - 1,
  }[e.key];
  if (to === undefined) return;
  e.preventDefault();
  showSub(on[to].id);
  $(`c-tab-${sub}`)?.focus();
};

// ------------------------------------------------------ le perso
/**
 * La fiche d'un perso, relue du disque : c'est lui qui fait foi. La saisie en
 * attente est abandonnée — sauf `keep`, où l'appelant la repose lui-même
 * (après un enregistrement). `idle` : une relecture d'office, qui cède à une saisie
 * commencée pendant elle.
 */
async function load(id, keep = false, idle = false) {
  const at = shut;
  const mine = ++loads;
  const s = await getJson(`/api/character/state?id=${encodeURIComponent(id)}`);
  // Deux persos choisis coup sur coup : la réponse du premier, arrivée en dernier, est ignorée.
  if (mine !== loads) return;
  if (idle && (changes() || tr.busy || saving)) return;
  // « Avancement » pendant la lecture : la fiche fermée ne revient pas.
  if (at !== shut) return;
  // Un serveur plus vieux que cette page ne sert ni les langues des textes, ni le kit, ni l'EE.
  if (!s.langs || !s.kit || s.ee === undefined)
    throw new Error('quick lancé avant ce code : Ctrl-C puis `pnpm quick`');
  staleNote($('c-note'));
  // Un autre perso : les builds du précédent ne sont plus ceux de la fiche,
  // ni ce qui était saisi pour lui dans « Ajouter une vidéo ».
  if (sheet?.char.id !== s.char.id) {
    gearReset();
    geared = null;
    namesOpen(s.char.id);
    vidAdd.reset();
    failed.clear();
  }
  sheet = s;
  wanted = null;
  if (!keep) {
    cells.clear();
    prio = tags = vids = null;
    kit.hide = {};
    kit.add = {};
    ee.hide = ee.add = null;
    refused = new Map();
    tr = { busy: tr.busy, error: '' };
    fromDisk();
  }
  kitPrune();
  eePrune();
  // Un perso sans EE n'a pas ce sous-onglet : la fiche s'ouvre sur le premier.
  if (sub === 'ee' && !sheet.ee) sub = 'fiche';
  added.clear();
  who();
  render();
  listMarks();
  $('c-split').classList.add('open');
  // L'adresse n'est celle de la fiche que si c'est elle qui est à l'écran.
  if (!$('tab-character').hidden) writeHash();
}

/** Un héros choisi dans la liste, sur le sous-onglet `to` ; des changements en attente : sur confirmation. */
function choose(id, to) {
  if (saving || !canDrop()) return;
  if (to) sub = to;
  load(id)
    .then(readNames)
    .catch((e) => log([`Fiche illisible : ${e}`], false));
}

/** Lâcher le perso ouvert — pour un autre, pour l'avancement : sur confirmation s'il porte des changements. */
function canDrop() {
  const n = changes();
  if (sheet && tr.busy && !confirm('Une traduction est en cours : l’abandonner ?')) return false;
  return (
    !n ||
    confirm(
      `Abandonner ${plural(n, 'changement')} non enregistré${n > 1 ? 's' : ''} sur ${sheet.char.name} ?`,
    )
  );
}

/** « Avancement » : la fiche se ferme. Pas pendant un enregistrement : sa réponse s'y pose. */
function toRecap() {
  if (!sheet || saving || !canDrop()) return;
  shut++;
  gearReset();
  geared = null;
  namesOpen(null);
  sheet = null;
  who();
  writeHash();
  listMarks();
  showRecap();
  $('c-panel').querySelector('[data-cov]')?.focus();
}
// « extraction » de l'en-tête : la fiche du perso dans la section Extraction
// (`sections.go` par chemin ; des changements en attente peuvent retenir ici).
$('c-who').addEventListener('click', (e) => {
  if (e.target.closest('[data-act="recap"]')) return toRecap();
  const to = e.target.closest('[data-go]')?.dataset.go;
  if (!to) return;
  e.preventDefault();
  sections.go(to);
});

$('c-reset').onclick = async () => {
  if (!canDiscard(changes())) return;
  namesOpen(sheet.char.id);
  failed.clear();
  try {
    await Promise.all([load(sheet.char.id), gearChanges() ? gearReload() : null]);
  } catch (e) {
    log([`Fiche illisible : ${e}`], false);
  }
};

/**
 * « Enregistrer » : trois envois, l'un après l'autre, chacun avec sa garde et son commit
 * — la fiche, le nom court et les alias, les builds. Seul part ce qui a bougé. Un envoi
 * refusé n'arrête pas les autres : sa saisie reste dans la page, et la barre le nomme.
 */
$('c-save').onclick = async () => {
  if (!sheet || !changes() || saving || tr.busy || gearBusy()) return;
  const bad = blockers();
  if (bad.length) return log(['Rien n’est envoyé tant qu’il reste des erreurs :', ...bad], false);
  const parts = [
    ['la fiche', sheetChanges(), saveSheet],
    ['le nom court et les alias', namesChanges(), () => namesSave(namesDraw)],
    ['Gear reco', gearChanges(), gearSave],
  ].filter(([, n]) => n);
  saving = true;
  failed.clear();
  bar();
  $('c-save').classList.add('busy');
  const release = hold('character');
  // Chaque envoi repart d'un journal vide : un refus serait effacé par le succès du suivant.
  const said = [];
  try {
    for (const [name, , send] of parts) {
      let ok = false;
      try {
        ok = await send();
      } catch (e) {
        log([`Enregistrement interrompu : ${e}`], false);
      }
      if (!ok) failed.add(name);
      if (!ok || $('journal').dataset.state === 'ko')
        said.push(`À revoir, ${name} :`, ...[...$('log').children].map((x) => x.textContent));
    }
    if (said.length && parts.length > 1)
      log(
        [
          ...parts.filter(([name]) => !failed.has(name)).map(([name]) => `Enregistré : ${name}.`),
          ...said,
        ],
        false,
      );
  } finally {
    saving = false;
    $('c-save').classList.remove('busy');
    release();
    render();
    readCover();
  }
};

/** Envoie la fiche (`POST /api/character`) ; rend `true` si tout est au disque. */
async function saveSheet() {
  const id = sheet.char.id;
  const curated = {};
  // Chaque champ part ENTIER, et seulement s'il a bougé.
  if (prioMoved())
    curated.skillPriority = Object.fromEntries(
      PRIOS.filter(([k]) => prioNow()[k] !== '').map(([k]) => [k, Number(prioNow()[k])]),
    );
  if (tagsMoved()) curated.tags = tagsNow();
  if (vidChanges()) curated.videos = vidsNow();
  // Une colonne part ligne par ligne, chacune avec ses traductions (`alignLines` les a déjà
  // rendues à la leur) : le serveur situe un refus par son rang. Un groupe, par sa clé.
  if (subChanges('pros-cons')) curated.prosCons = { pros: listOut('pros'), cons: listOut('cons') };
  const groups = lists.synergies.filter((l) => !blank(l)).map((l) => l.k);
  if (subChanges('synergies')) curated.synergies = listOut('synergies');
  const chips = kitOut();
  const eeChips = eeOut();

  staleNote($('c-note'));
  log([], undefined, 'envoi de la fiche au serveur');
  const typedIn = {
    ranks: [...cells.values()],
    curated,
    ...(chips ? { kit: chips } : {}),
    ...(eeChips ? { ee: eeChips } : {}),
  };
  const r = await post('/api/character', { id, changes: { ...typedIn, was: sheet.curated } });
  const said = new Map();
  for (const x of r.refused ?? []) {
    const key =
      x.field === 'ee'
        ? 'ee'
        : x.field === 'kit'
          ? `kit${x.card ? `:${x.card}` : ''}`
          : x.list
            ? `${x.list}:${byRank(x.list) ? x.index : groups[x.index]}`
            : cellKey(x.field, x.step);
    said.set(key, said.has(key) ? `${said.get(key)} ; ${x.reason}` : x.reason);
  }
  // Le disque avait changé sous un champ : rien n'est écrit, et rien n'est
  // relu — la saisie reste entière, recharger est un choix (`staleNote`).
  if (r.stale) {
    refused = said;
    staleNote($('c-note'), {
      copy: () => typedIn,
      reload: () => load(id).catch((e) => log([`Fiche illisible : ${e}`], false)),
    });
    return false;
  }
  // Le disque fait foi, que tout soit passé ou non : on le relit, puis la
  // saisie s'y repose. Une cellule enregistrée ou refusée n'est plus
  // « modifiée » (la refusée montre la valeur du disque, cerclée), comme dans
  // Rangs ; celle qui n'a pas été traitée reste en attente. Un champ hors
  // rangs refusé garde sa saisie (les vidéos comprises). Les listes de textes
  // de même :
  // une liste que le disque porte maintenant telle quelle est relue de lui,
  // une liste refusée garde ses lignes, le refus sur la sienne. Les chips :
  // une carte que le disque porte maintenant comme saisie n'est plus
  // modifiée (`kitPrune`, au chargement), une carte refusée garde sa saisie ;
  // celles de l'EE de même (`eePrune`).
  const pending = [...cells.values()];
  const typed = { prio, tags, vids };
  await load(id, true);
  cells.clear();
  for (const c of pending) if (!said.has(cellKey(c.field, c.step))) setCell(c.field, c.step, c.to);
  prio = tags = vids = null;
  if (typed.prio && PRIOS.some(([k]) => typed.prio[k] !== prioBase()[k])) prio = typed.prio;
  if (typed.tags && typed.tags.join('|') !== tagsBase().join('|')) tags = typed.tags;
  // Les vidéos : une liste que le disque porte maintenant n'est plus en attente.
  if (typed.vids) setVids(typed.vids);
  for (const list of LISTS) if (sameAsDisk(list)) fromDisk([list]);
  refused = said;
  // Écrit, commit raté : le journal le dit, la saisie est au disque.
  return !said.size && Boolean(r.ok || r.written);
}

/** Quitter l'onglet avec des changements en attente : sur confirmation. */
function leave() {
  const n = changes();
  return (
    !n ||
    confirm(
      `${plural(n, 'changement')} non enregistré${n > 1 ? 's' : ''} sur ${sheet.char.name}. Quitter l’onglet ? Ils restent en attente tant que la page n’est pas rechargée.`,
    )
  );
}

/** `#character/manque/<champ>` : la liste de ceux à qui il manque. */
const MISSING = /^#character\/manque\/(\w+)$/;

sections.register('character', {
  init: () => {
    // `#character/<id>` ouvre l'onglet sur la fiche de ce perso, et
    // `#character/<id>/<sous-onglet>` sur ce sous-onglet (un lien, le banc de
    // captures) — `ee` vaut `fiche` pour un perso sans EE ; `…/skills/picker/<n>`
    // y ouvre le picker d'effets de la n-ième carte (à partir de 1),
    // `…/gear/build/<n>` montre le n-ième build du perso
    // et `…/gear/picker/<slot>` y ouvre un picker de pièces (les deux se
    // combinent), sans que la page l'écrive dans l'adresse. `lib.js` ne connaît
    // que `#character` : c'est le clic sur l'onglet qui l'ouvre.
    //
    // Gear reco a été une section : ses liens `#gear/<id>…` valent
    // `#character/<id>/gear…`, et `#gear` le sous-onglet, sans perso.
    const hash = location.hash.replace(/^#gear(?:\/([^/]+))?(?=\/|$)/, (_, id) =>
      id ? `#character/${id}/gear` : '#character',
    );
    const [, miss] = MISSING.exec(hash) ?? [];
    if (miss) wantedMiss = miss;
    const [, open, tab, build, pick] =
      /^#character\/([^/]+)(?:\/([a-z-]+))?(?:\/build\/(\d+))?(?:\/picker\/([a-z0-9]+))?$/.exec(
        hash,
      ) ?? [];
    if (hash !== location.hash) sub = 'gear';
    if (open) {
      wanted = decodeURIComponent(open);
      if (subsOn().some((s) => s.id === tab)) sub = tab;
      if (sub === 'skills') wantedPick = Number(pick ?? 0) || 0;
      if (sub === 'gear') wantedGear = { build: Number(build ?? 0), picker: pick ?? '' };
    }
    if (open || hash !== location.hash)
      document.querySelector('#tabs [data-tab="character"]')?.click();
    who();
    bar();
    drawFilters();
    // Les images sont sous `imgBase`, connu avec `/api/state` : reposées si
    // l'état en annonce une autre.
    stateLoaded.then(() => {
      if (state.imgBase === drawnBase) return;
      who();
      drawFilters();
      drawList();
      render();
    });
    // Le roster de la page, celui des vignettes des autres sections : une
    // seule lecture pour toutes. Ses lignes, dans l'ordre du serveur.
    return readHeroRoster()
      .then((map) => {
        roster = [...map.values()];
        drawList();
        readNames();
        if (!wanted) return showRecap();
        readCover();
        return load(wanted).then(() => {
          const card = sheet.kit.cards[wantedPick - 1];
          wantedPick = 0;
          if (card && sub === 'skills') pickEffect(card);
        });
      })
      .catch((e) => {
        wanted = null;
        log([`Fiche perso illisible : ${e}`], false);
        // Le perso demandé ne s'ouvre pas : la page reste sur l'avancement.
        showRecap();
      });
  },
  // Chaque venue à l'écran : sans héros, l'avancement relu ; avec, l'adresse — et,
  // s'il n'y a rien en attente, la fiche relue (un rang a pu changer dans Rangs).
  // Venu d'un lien (« Aller à… », le tableau de bord), l'adresse dit le héros ou le champ.
  open: () => {
    const [, miss] = MISSING.exec(location.hash) ?? [];
    if (miss) listMissing(miss);
    const [, id, to] = (!miss && /^#character\/([^/]+)(?:\/([a-z-]+))?$/.exec(location.hash)) || [];
    if (id && roster?.some((c) => c.id === id)) {
      if (id !== sheet?.char.id) return choose(id, SUBS.some((s) => s.id === to) ? to : undefined);
      if (to) showSub(to);
    }
    if (!sheet) {
      showRecap();
      return;
    }
    writeHash();
    readCover();
    if (!changes() && !tr.busy && !saving)
      load(sheet.char.id, false, true).catch((e) => log([`Fiche illisible : ${e}`], false));
  },
  // Des changements en attente, builds de Gear reco compris, ne survivent pas à
  // un rechargement de la page.
  dirty: changes,
  canLeave: leave,
});
