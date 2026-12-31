// Écran « Rangs » : les notes des tier lists, tous les héros à la fois.
import {
  $,
  canDiscard,
  esc,
  getJson,
  hold,
  log,
  post,
  sections,
  state,
  stateLoaded,
} from '../lib.js';
import { heroTile } from '../hero-tile.mjs';

let ranks = { rows: [], tiers: [], eeTiers: [], roles: [], steps: [] };
let byId = new Map();
// Cellules modifiées, pas encore envoyées : clé de cellule → changement.
// Rien ne part tant que « Enregistrer » n'est pas cliqué.
const edits = new Map();
let refused = new Set(); // cellules écartées au dernier enregistrement
let element = ''; // le filtre par élément
const TABLES = [
  ['rankByTranscend', 'PvE'],
  ['roleByTranscend', 'Rôle'],
];
// Le nom de chaque menu pour un lecteur d'écran : le héros, puis sa colonne.
const COLUMNS = {
  role: 'Rôle',
  rank: 'PvE',
  rankPvp: 'PvP',
  eeRank: 'EE',
  eeRank10: 'EE +10',
  ...Object.fromEntries(TABLES),
};

const cellKey = (id, field, step) => `${id}|${field}${step ? `.${step}` : ''}`;
const baseOf = (row, field, step) => (step ? row[field][step] : row[field]) ?? '';
const valueOf = (row, field, step) =>
  edits.get(cellKey(row.id, field, step))?.to ?? baseOf(row, field, step);
const listOf = (field) =>
  field === 'role' || field === 'roleByTranscend'
    ? ranks.roles
    : field.startsWith('ee')
      ? ranks.eeTiers
      : ranks.tiers;
const isRank = (field) => listOf(field) !== ranks.roles;
const stepLabel = (key) => ranks.steps.find((s) => s.key === key)?.label ?? `Trans ${key}`;

// Paliers d'une table qui portent une valeur, modifications comprises. Une
// clé héritée hors des paliers pleins y reste : elle n'est pas éditable ici
// mais elle compte dans l'escalier, donc elle se montre.
const stepsOf = (row, field) =>
  [...new Set([...Object.keys(row[field]), ...ranks.steps.map((s) => s.key)])]
    .filter((k) => valueOf(row, field, k))
    .sort((a, b) => a - b);
const hasTrans = (row) => TABLES.some(([f]) => stepsOf(row, f).length);
const isDirty = (row) => [...edits.values()].some((e) => e.id === row.id);

// ------------------------------------------------------ images du jeu
// Les mêmes fichiers que le site (`src/lib/images.ts`), sous `imgBase`.
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const src = (path) => `${esc(state.imgBase)}/images/${path}.webp`;
const rankSrc = (v) => src(`ui/rank/IG_Event_Rank_${v}`);
let drawnBase = state.imgBase; // la base du dernier dessin (cf. `init`)

/** L'icône de l'élément ou de la classe d'un héros ; son nom est dans l'`alt` et l'infobulle. */
const trait = (file, slug) =>
  slug
    ? `<img class="ic" src="${src(`ui/${file}${cap(slug)}`)}" alt="${esc(cap(slug))}" title="${esc(cap(slug))}" width="20" height="20" loading="lazy" />`
    : '';
const elemIcon = (slug) => trait('elem/IG_Turn_Element_', slug);

const star = () =>
  `<img class="star" src="${src('ui/star/CM_icon_star_y')}" alt="" width="14" height="14" loading="lazy" />`;
// « 5★ » : l'étoile du jeu devant le chiffre ; un autre libellé reste du texte.
const stepMark = (label) =>
  label.endsWith('★') ? `${star()}${esc(label.slice(0, -1))}` : esc(label);

// Ce que montre une cellule de rang : la lettre en image, un tiret sans rang ; une valeur
// héritée hors de l'échelle reste en toutes lettres.
const rankFace = (v) =>
  ranks.tiers.includes(v)
    ? `<img src="${rankSrc(v)}" alt="" width="26" height="26" loading="lazy" />`
    : `<span class="none">${esc(v) || '–'}</span>`;

const CHEVRON =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>';

/**
 * Une cellule éditable : un `select` natif (Tab, flèches, première lettre). Celui d'un
 * rang est posé, transparent, sur sa lettre en image.
 */
function cell(row, field, step) {
  const key = cellKey(row.id, field, step);
  const cur = valueOf(row, field, step);
  const list = listOf(field);
  // Valeur héritée hors liste : gardée dans le menu pour ne pas la perdre.
  const extra = [...new Set([baseOf(row, field, step), cur])].filter((v) => v && !list.includes(v));
  const cls = [
    'cell',
    isRank(field) && 'rk',
    edits.has(key) && 'dirty',
    refused.has(key) && 'refused',
  ];
  const name = `${row.name}, ${COLUMNS[field]}${step ? ` à ${stepLabel(step)}` : ''}`;
  return `<span class="${cls.filter(Boolean).join(' ')}"${
    refused.has(key) ? ' title="Refusée : la valeur avait changé sur le disque."' : ''
  }>${isRank(field) ? rankFace(cur) : ''}<select data-id="${row.id}" data-field="${field}"${
    step ? ` data-step="${step}"` : ''
  } aria-label="${esc(name)}">${['', ...extra, ...list]
    .map(
      (v) =>
        `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(isRank(field) ? v : cap(v)) || '–'}</option>`,
    )
    .join('')}</select></span>`;
}

/** Les paliers notés d'un héros, dits par l'infobulle de son badge. */
const stepsTitle = (row) =>
  TABLES.map(([f, label]) => [label, stepsOf(row, f)])
    .filter(([, steps]) => steps.length)
    .map(([label, steps]) => `${label} : ${steps.map(stepLabel).join(' ')}`)
    .join(', ');
const badge = (row) =>
  hasTrans(row)
    ? `<span class="badge edit" title="${esc(stepsTitle(row))}">rang par étoiles</span>`
    : '';

// Les lignes par transcendance d'un héros : une par palier plein, dans la
// grille de la table (le rôle sous « Rôle », le rang PvE sous « PvE »), puis
// la ligne qui dit comment un palier vide hérite.
function subRow(row) {
  const legacy = TABLES.flatMap(([f, label]) =>
    Object.keys(row[f])
      .filter((k) => !ranks.steps.some((s) => s.key === k))
      .map((k) => `${label} ${stepLabel(k)} : ${esc(row[f][k])}`),
  );
  return `${ranks.steps
    .map(
      (s) => `<tr class="sub" data-sub="${row.id}">
    <td class="step">${stepMark(s.label)}</td>
    <td class="r-role">${cell(row, 'roleByTranscend', s.key)}</td>
    <td>${cell(row, 'rankByTranscend', s.key)}</td>
    <td colspan="3"></td>
  </tr>`,
    )
    .join('')}<tr class="sub" data-sub="${row.id}"><td class="step" colspan="6">
    <p class="hint">Un palier vide prend la note du palier d’avant.${
      legacy.length ? ` Gardé tel quel : ${legacy.join(', ')}.` : ''
    }</p>
  </td></tr>`;
}

function mainRow(row, open) {
  return `<tr data-row="${row.id}">
    <td><div class="who"><button class="btn icon disclose" type="button" data-fold="${row.id}" aria-expanded="${open}" aria-label="Rangs par étoiles de ${esc(row.name)}" title="Rangs par étoiles">${CHEVRON}</button>${heroTile(state, row, { px: 32 })}${elemIcon(row.element)}${trait('class/IG_Turn_Class_', row.class)}<button class="name" type="button" data-hero="${row.id}" title="Ouvrir sa fiche">${esc(row.name)}</button><span data-badge="${row.id}">${badge(row)}</span></div></td>
    <td class="r-role">${cell(row, 'role')}</td>
    <td>${cell(row, 'rank')}</td>
    <td>${cell(row, 'rankPvp')}</td>
    <td>${row.hasEe ? cell(row, 'eeRank') : ''}</td>
    <td>${row.hasEe ? cell(row, 'eeRank10') : ''}</td>
  </tr>`;
}

function shown(row) {
  const q = $('r-q').value.trim().toLowerCase();
  if (q && !row.name.toLowerCase().includes(q)) return false;
  if (element && row.element !== element) return false;
  if ($('r-class').value && row.class !== $('r-class').value) return false;
  const [col, rank] = $('r-rank').value.split(':'); // « rank:S », « rank:- » = sans rang
  if (rank) {
    if (col.startsWith('ee') && !row.hasEe) return false;
    const v = valueOf(row, col);
    if (rank === '-' ? v : v !== rank) return false;
  }
  const role = $('r-role').value;
  if (role && (role === '-' ? valueOf(row, 'role') : valueOf(row, 'role') !== role)) return false;
  if ($('r-trans').checked && !hasTrans(row)) return false;
  if ($('r-dirty').checked && !isDirty(row)) return false;
  return true;
}

function refreshBar() {
  const n = edits.size;
  const no = refused.size;
  $('r-count').innerHTML =
    (n ? `<span class="badge edit">${n} modification${n > 1 ? 's' : ''}</span>` : '') +
    (no ? ` <span class="badge ko">${no} refus</span>` : '');
  $('r-save').disabled = $('r-reset').disabled = !n;
}

// Le tableau n'est redessiné que quand un FILTRE change (ou au rechargement) :
// choisir une valeur ne retouche que sa cellule, sinon la ligne qu'on vient
// de régler sortirait du filtre sous le curseur.
function renderRanks() {
  const open = new Set(
    [...$('r-list').querySelectorAll('tr[data-sub]')].map((tr) => tr.dataset.sub),
  );
  drawnBase = state.imgBase;
  $('r-list').innerHTML = ranks.rows
    .filter(shown)
    .map((row) => mainRow(row, open.has(row.id)) + (open.has(row.id) ? subRow(row) : ''))
    .join('');
  $('r-empty').hidden = !!$('r-list').querySelector('tr[data-row]');
  refreshBar();
}

/** Les éléments, en icônes : un clic filtre, un second (ou « Tous ») rend tout. */
function renderElements() {
  const all = [...new Set(ranks.rows.map((row) => row.element))];
  $('r-elem').innerHTML = ['', ...all]
    .map(
      (e) =>
        `<button type="button" data-elem="${esc(e)}" aria-pressed="${e === element}">${e ? elemIcon(e) : 'Tous'}</button>`,
    )
    .join('');
}
$('r-elem').onclick = (e) => {
  const b = e.target.closest('[data-elem]');
  if (!b) return;
  element = b.dataset.elem === element ? '' : b.dataset.elem;
  for (const o of $('r-elem').children)
    o.setAttribute('aria-pressed', String(o.dataset.elem === element));
  renderRanks();
};

$('r-list').onclick = (e) => {
  const hero = e.target.closest('[data-hero]');
  if (hero) return sections.go(`character/${hero.dataset.hero}`);
  const b = e.target.closest('[data-fold]');
  if (!b) return;
  const subs = $('r-list').querySelectorAll(`tr[data-sub="${b.dataset.fold}"]`);
  if (subs.length) for (const tr of subs) tr.remove();
  else {
    const holder = document.createElement('tbody');
    holder.innerHTML = subRow(byId.get(b.dataset.fold));
    b.closest('tr').after(...holder.children);
  }
  b.setAttribute('aria-expanded', String(!subs.length));
};

$('r-list').onchange = (e) => {
  const s = e.target.closest('select[data-field]');
  if (!s) return;
  const { id, field, step } = s.dataset;
  const row = byId.get(id);
  const key = cellKey(id, field, step);
  const from = baseOf(row, field, step);
  if (s.value === from) edits.delete(key);
  else edits.set(key, { id, field, step, from, to: s.value });
  refused.delete(key);
  const box = s.parentElement;
  box.classList.toggle('dirty', edits.has(key));
  box.classList.remove('refused');
  box.removeAttribute('title');
  // La lettre suit le menu.
  if (isRank(field)) box.firstElementChild.outerHTML = rankFace(s.value);
  $('r-list').querySelector(`[data-badge="${id}"]`).innerHTML = badge(row);
  refreshBar();
};

for (const id of ['r-q', 'r-class', 'r-rank', 'r-role', 'r-trans', 'r-dirty'])
  $(id).oninput = renderRanks;

async function loadRanks() {
  ranks = await getJson('/api/ranks');
  byId = new Map(ranks.rows.map((r) => [r.id, r]));
  const opt = (value, label) => `<option value="${esc(value)}">${esc(label)}</option>`;
  const classes = [...new Set(ranks.rows.map((row) => row.class))].sort();
  $('r-class').innerHTML =
    opt('', 'Toutes les classes') + classes.map((c) => opt(c, cap(c))).join('');
  $('r-role').innerHTML =
    opt('', 'Tous les rôles') +
    ranks.roles.map((v) => opt(v, cap(v))).join('') +
    opt('-', 'Sans rôle');
  $('r-rank').innerHTML =
    opt('', 'Tous les rangs') +
    ['rank', 'rankPvp', 'eeRank', 'eeRank10']
      .map((f) => {
        const label = COLUMNS[f];
        return `<optgroup label="${label}">${listOf(f)
          .map((v) => opt(`${f}:${v}`, `${label} ${v}`))
          .join('')}${opt(`${f}:-`, `${label}, sans rang`)}</optgroup>`;
      })
      .join('');
  renderElements();
  renderRanks();
}

$('r-reset').onclick = () => {
  if (!canDiscard(edits.size)) return;
  edits.clear();
  refused.clear();
  renderRanks();
};

$('r-save').onclick = async () => {
  if (!edits.size) return;
  $('r-save').disabled = $('r-reset').disabled = true;
  $('r-save').classList.add('busy');
  const release = hold('ranks');
  log([], undefined, 'envoi des rangs au serveur');
  try {
    const r = await post('/api/ranks', { changes: [...edits.values()] });
    // Le disque fait foi, que tout soit passé ou non : on le relit. Une
    // cellule enregistrée ou refusée n'est plus « modifiée » (la refusée
    // montre la valeur du disque, cerclée) ; celle qui n'a pas été traitée
    // — échec avant écriture — reste en attente, rien n'est à ressaisir.
    refused = new Set((r.refused ?? []).map((c) => cellKey(c.id, c.field, c.step)));
    ranks = await getJson('/api/ranks');
    byId = new Map(ranks.rows.map((row) => [row.id, row]));
    for (const [key, e] of [...edits]) {
      const row = byId.get(e.id);
      if (refused.has(key) || !row || baseOf(row, e.field, e.step) === e.to) edits.delete(key);
    }
  } finally {
    $('r-save').classList.remove('busy');
    release();
    renderRanks();
  }
};

sections.register('ranks', {
  // Les rangs se lisent du disque : ils n'attendent pas R2 comme `/api/state`.
  // Les images, elles, viennent de `imgBase`, connu avec `/api/state` : la
  // table est dessinée avant, sur la base par défaut, et redessinée si l'état
  // en annonce une autre.
  init: () => {
    stateLoaded.then(() => {
      if (state.imgBase === drawnBase || !ranks.rows.length) return;
      renderElements();
      renderRanks();
    });
    return loadRanks().catch((e) => log([`Rangs illisibles : ${e}`], false));
  },
  // Des cellules en attente ne survivent pas à un rechargement de la page.
  dirty: () => edits.size,
});
