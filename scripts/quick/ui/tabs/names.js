// Écran « Noms courts » : le nom court d'affichage et les alias de recherche.
import {
  $,
  canDiscard,
  esc,
  getJson,
  heroRoster,
  hold,
  log,
  post,
  sections,
  state,
  staleNote,
  stateLoaded,
} from '../lib.js';
import { heroTile } from '../hero-tile.mjs';
import { langBar, openLang } from '../langs.mjs';

let names = { rows: [], langs: [], width: 80 };
let byId = new Map();
let current = null; // l'id du héros ouvert par l'adresse : sa ligne se montre, quel que soit le filtre
// Héros modifiés, pas encore envoyés : id → { short, aliases }, les alias en un texte. Rien ne
// part tant que « Enregistrer » n'est pas cliqué, et tous partent ensemble.
const edits = new Map();
// Ce que le disque portait au DÉBUT de la saisie de chacun : c'est à cela que le serveur
// compare le disque. Une relecture de la page montrerait déjà le changement d'un autre.
const seen = new Map();
let refused = new Map(); // héros écartés au dernier enregistrement : id → pourquoi
// Le verdict du site, par TEXTE : la règle ne dépend que du nom. Posé par
// `/api/names/state` (les noms courts du disque), complété par
// `/api/names/fit` à la saisie — la page ne mesure rien elle-même.
const verdicts = new Map();
let drawnBase = state.imgBase; // la base du dernier dessin (cf. `init`)
// id → sa ligne du roster des héros (`heroRoster`) : la rareté, l'élément et la
// classe que la vignette montre. Vide tant qu'il n'est pas lu, ou illisible.
let heroes = new Map();

/** La langue de repli du site (`lRec`) : le nom court anglais sert aux autres. */
const FALLBACK = 'en';
/** Le délai de l'aperçu de Gear reco : le verdict part après la dernière frappe. */
const FIT_DELAY = 300;

const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;

// ------------------------------------------------------ le modèle
/** Ce que la ligne montre d'un héros : sa copie de travail, sinon le disque. */
const workOf = (row) => edits.get(row.id) ?? { short: row.short, aliases: row.aliases.join(', ') };

/** La copie de travail d'un héros, créée à sa première modification. */
function touch(id) {
  const row = byId.get(id);
  if (!edits.has(id)) {
    edits.set(id, { short: { ...row.short }, aliases: row.aliases.join(', ') });
    seen.set(id, { short: row.short, aliases: row.aliases });
  }
  return edits.get(id);
}

// Ce qui partirait : les langues saisies (un champ blanc n'est pas un nom), les alias séparés.
const shortOf = (w) =>
  Object.fromEntries(
    names.langs.filter((l) => (w.short[l] ?? '').trim()).map((l) => [l, w.short[l]]),
  );
const aliasesOf = (w) =>
  w.aliases
    .split(',')
    .map((a) => a.trim())
    .filter(Boolean);

function changed(id) {
  const w = edits.get(id);
  const row = byId.get(id);
  if (!w || !row) return false;
  const short = shortOf(w);
  const aliases = aliasesOf(w);
  return (
    names.langs.some((l) => (short[l] ?? '') !== (row.short[l] ?? '')) ||
    aliases.length !== row.aliases.length ||
    aliases.some((a, i) => a !== row.aliases[i])
  );
}

/** Le nom court EFFECTIF d'une langue : le sien, sinon l'anglais ; '' sans aucun. */
const effective = (short, lang) => (short[lang] ?? '').trim() || (short[FALLBACK] ?? '').trim();

/**
 * Ce qui ne tient pas sous la carte, langue par langue : `missing` = le nom complet
 * déborde et rien ne le raccourcit, `long` = le nom court déborde. `wait` : le serveur n'a
 * pas encore jugé un texte.
 */
function faults(row, w) {
  const out = { missing: [], long: [], wait: false };
  for (const l of names.langs) {
    const text = effective(w.short, l);
    if (!text) {
      if (row.fits.full[l] === false) out.missing.push(l);
    } else if (!verdicts.has(text)) out.wait = true;
    else if (!verdicts.get(text)) out.long.push(l);
  }
  return out;
}

// Les filtres suivent le DISQUE, d'après le verdict du serveur : une ligne ne s'en va pas
// sous la saisie.
const tooLong = (row) => names.langs.some((l) => row.fits.short[l] === false);
const hasShort = (row) => Object.keys(row.short).length > 0;
const FILTERS = {
  todo: ['À régler', (row) => row.todo || tooLong(row)],
  short: ['Avec un nom court', hasShort],
  alias: ['Avec des alias', (row) => row.aliases.length > 0],
  all: ['Tous', () => true],
};
let filter = ''; // choisi d'office à la lecture : « À régler » s'il y a de quoi

// ------------------------------------------------------ la table
function shown(row) {
  const q = $('n-q').value.trim().toLowerCase();
  if (
    q &&
    !row.name.toLowerCase().includes(q) &&
    ![...row.base, ...row.aliases].some((t) => t.toLowerCase().includes(q))
  )
    return false;
  // Le héros demandé et ceux qu'on modifie gardent leur ligne.
  return row.id === current || edits.has(row.id) || FILTERS[filter][1](row);
}

/** Les langues en défaut : un clic en ouvre une ; l'anglais est déjà là. */
const langList = (langs) =>
  langs
    .map((l) =>
      l === FALLBACK || l === openLang()
        ? `<span>${esc(l)}</span>`
        : `<button type="button" data-show-lang="${esc(l)}" title="Voir cette langue">${esc(l)}</button>`,
    )
    .join('');

/** Sous le nom court : ce qui ne tient pas, et où en est la saisie. */
function notes(row) {
  const { missing, long, wait } = faults(row, workOf(row));
  const out = [];
  if (refused.has(row.id))
    out.push(`<span class="badge ko">refusé : ${esc(refused.get(row.id))}</span>`);
  if (missing.length)
    out.push(`<span class="badge warn">nom complet trop long : ${langList(missing)}</span>`);
  if (long.length)
    out.push(`<span class="badge warn">nom court trop long : ${langList(long)}</span>`);
  if (wait) out.push('<span class="badge off" title="Mesure en cours">…</span>');
  else if (changed(row.id) && !missing.length && !long.length)
    out.push('<span class="badge ok">tient</span>');
  return out.join('');
}

/** Un alias que la recherche trouve déjà : dit, pas refusé. */
function twins(row) {
  const known = new Set(row.base.map((t) => t.toLowerCase()));
  const twin = aliasesOf(workOf(row)).filter((a) => known.has(a.toLowerCase()));
  return twin.length
    ? `<span class="badge warn">déjà trouvé sans alias : ${esc(twin.join(', '))}</span>`
    : '';
}

const field = (row, w, l) =>
  `<input data-lang="${esc(l)}" value="${esc(w.short[l] ?? '')}" placeholder="${esc(
    l === FALLBACK ? '' : effective(w.short, l),
  )}" aria-label="${esc(row.name)}, nom court (${esc(l)})" autocomplete="off" />`;

function rowHtml(row) {
  const w = workOf(row);
  const l = openLang();
  return `<tr data-id="${esc(row.id)}" class="${changed(row.id) ? 'dirty' : ''}"${row.id === current ? ' aria-current="true"' : ''}>
    <td><div class="n-who" title="Déjà cherchable : ${esc(row.base.join(', '))}">${heroTile(state, heroes.get(row.id) ?? { id: row.id }, { px: 32 })}<span class="n-name">${esc(row.name)}</span></div></td>
    <td data-l="Nom court">${field(row, w, FALLBACK)}<div class="n-notes" data-notes>${notes(row)}</div></td>
    ${l ? `<td data-l="Nom court (${esc(l)})">${field(row, w, l)}<small lang="${esc(l)}">${esc(row.full[l])}</small></td>` : ''}
    <td data-l="Alias"><input data-alias value="${esc(w.aliases)}" aria-label="${esc(row.name)}, alias" autocomplete="off" /><div class="n-notes" data-twins>${twins(row)}</div></td>
  </tr>`;
}

const rowOf = (id) => [...$('n-list').children].find((tr) => tr.dataset.id === id);

function renderList() {
  drawnBase = state.imgBase;
  const l = openLang();
  const todo = names.rows.filter(FILTERS.todo[1]);
  if (!filter) filter = todo.length ? 'todo' : 'short';
  $('n-total').innerHTML = todo.length
    ? `<i class="dot warn"></i> ${plural(todo.length, 'nom')} ne ${todo.length > 1 ? 'tiennent' : 'tient'} pas sous la carte.`
    : '<i class="dot ok"></i> Tous les noms tiennent sous leur carte.';
  $('n-state').innerHTML = Object.entries(FILTERS)
    .map(
      ([id, [label]]) =>
        `<button type="button" data-f="${id}" aria-pressed="${id === filter}">${label}</button>`,
    )
    .join('');
  $('n-head').innerHTML =
    `<tr><th>Héros</th><th>Nom court (anglais)</th>${l ? `<th>Nom court (${esc(l)})</th>` : ''}<th>Alias de recherche, séparés par des virgules</th></tr>`;
  const rows = names.rows.filter(shown).sort((a, b) => a.name.localeCompare(b.name));
  $('n-list').innerHTML = rows.map(rowHtml).join('');
  $('n-empty').hidden = rows.length > 0;
  $('n-empty').textContent =
    filter === 'todo' && !$('n-q').value.trim() ? 'Rien à régler.' : 'Aucun héros ne correspond.';
}

function refreshBar() {
  const n = edits.size;
  const no = refused.size;
  $('n-count').innerHTML =
    (n ? `<span class="badge edit">${n} héros modifié${n > 1 ? 's' : ''}</span>` : '') +
    (no ? ` <span class="badge ko">${no} refus</span>` : '');
  $('n-save').disabled = $('n-reset').disabled = !n;
}

// ------------------------------------------------------ le verdict en direct
let fitTimer;

/** Demande au serveur le verdict des noms courts saisis, en une requête ; rien si tout est jugé. */
async function fetchFits() {
  const texts = [
    ...new Set([...edits.values()].flatMap((w) => names.langs.map((l) => effective(w.short, l)))),
  ].filter((t) => t && !verdicts.has(t));
  if (!texts.length) return;
  try {
    const res = await fetch('/api/names/fit', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ texts }),
    });
    const { fits } = await res.json();
    texts.forEach((t, i) => verdicts.set(t, fits[i]));
  } catch (e) {
    log([`Verdict du nom court indisponible : ${e}`], false);
    return;
  }
  for (const id of edits.keys()) paint(id);
}

function askFits() {
  clearTimeout(fitTimer);
  fitTimer = setTimeout(fetchFits, FIT_DELAY);
}

// ------------------------------------------------------ la saisie
/** Ce qui suit la saisie dans une ligne, sans toucher à ses champs. */
function paint(id) {
  const tr = rowOf(id);
  const row = byId.get(id);
  if (!tr || !row) return;
  tr.classList.toggle('dirty', changed(id));
  tr.querySelector('[data-notes]').innerHTML = notes(row);
  tr.querySelector('[data-twins]').innerHTML = twins(row);
  // Une langue vide prend l'anglais : son champ le montre en attente.
  const other = openLang() && tr.querySelector(`[data-lang="${openLang()}"]`);
  if (other) other.placeholder = effective(workOf(row).short, openLang());
}

$('n-list').oninput = (e) => {
  const id = e.target.closest('tr')?.dataset.id;
  if (!id) return;
  if (e.target.dataset.lang) {
    touch(id).short[e.target.dataset.lang] = e.target.value;
    askFits();
  } else touch(id).aliases = e.target.value;
  if (!changed(id)) edits.delete(id);
  refused.delete(id);
  paint(id);
  refreshBar();
};

/** `#names/<id>` : la ligne de ce héros, à l'écran, le curseur dans son nom court. */
function select(id) {
  if (!byId.has(id)) return;
  current = id;
  $('n-q').value = '';
  renderList();
  const tr = rowOf(id);
  tr?.scrollIntoView?.({ block: 'center' });
  tr?.querySelector('input')?.focus({ preventScroll: true });
}

$('n-state').onclick = (e) => {
  const b = e.target.closest('[data-f]');
  if (!b) return;
  filter = b.dataset.f;
  current = null;
  renderList();
  $('n-state').querySelector('[aria-pressed="true"]').focus();
};
$('n-q').oninput = renderList;
document.addEventListener('quick:langs', () => names.rows.length && renderList());

function renderNames() {
  renderList();
  refreshBar();
}

async function loadNames() {
  names = await getJson('/api/names/state');
  byId = new Map(names.rows.map((r) => [r.id, r]));
  for (const row of names.rows)
    for (const l of names.langs) {
      const text = effective(row.short, l);
      if (text && row.fits.short[l] !== null) verdicts.set(text, row.fits.short[l]);
    }
  if (!$('n-langs').innerHTML)
    $('n-langs').innerHTML = langBar(names.langs.filter((l) => l !== FALLBACK));
  if (!byId.has(current)) current = null;
  for (const id of [...edits.keys()]) if (!byId.has(id)) edits.delete(id);
}

$('n-reset').onclick = () => {
  if (!canDiscard(edits.size)) return;
  edits.clear();
  refused.clear();
  renderNames();
};

$('n-save').onclick = async () => {
  if (!edits.size) return;
  const changes = [...edits].map(([id, w]) => {
    return {
      id,
      short: shortOf(w),
      aliases: aliasesOf(w),
      was: seen.get(id),
    };
  });
  $('n-save').disabled = $('n-reset').disabled = true;
  $('n-save').classList.add('busy');
  const release = hold('names');
  staleNote($('n-save').closest('.savebar'));
  log([], undefined, 'envoi des noms au serveur');
  try {
    const r = await post('/api/names', { changes });
    // Le disque fait foi, que tout soit passé ou non : on le relit. Un héros
    // enregistré n'est plus « modifié » ; un refusé garde sa saisie (rien à
    // retaper), sa ligne en dit la raison — sauf si le disque avait
    // changé : il montre alors le disque, et la saisie se copie de l'avis.
    refused = new Map((r.refused ?? []).map((id) => [id, r.reasons?.[id] ?? 'voir le journal']));
    await loadNames();
    const lost = changes.filter((c) => r.stale?.includes(c.id));
    for (const { id } of lost) edits.delete(id);
    for (const id of r.saved ?? []) {
      // Écrit à moitié (le nom court passé, les alias refusés) : le reste repart de là.
      if (refused.has(id)) {
        const { short, aliases } = byId.get(id);
        seen.set(id, { short, aliases });
      } else edits.delete(id);
    }
    if (lost.length)
      staleNote($('n-save').closest('.savebar'), {
        shown: lost.map((c) => byId.get(c.id)?.name ?? c.id).join(', '),
        copy: () => lost.map(({ id, short, aliases }) => ({ id, short, aliases })),
      });
  } finally {
    $('n-save').classList.remove('busy');
    release();
    renderNames();
  }
};

/** Quitter l'écran avec des héros en attente : sur confirmation. */
function namesLeave() {
  const n = edits.size;
  return (
    !n ||
    confirm(
      `${n} héros modifié${n > 1 ? 's' : ''}, pas encore enregistré${n > 1 ? 's' : ''}. Quitter cet écran ? Ils restent en attente tant que la page n’est pas rechargée.`,
    )
  );
}

/**
 * Le roster des héros, à la première venue à l'écran : lu une fois pour la
 * page (`heroRoster`). Arrivé après la liste, il la redessine, .
 */
function askHeroes() {
  heroRoster().then((map) => {
    if (map === heroes || !map.size) return;
    heroes = map;
    if (names.rows.length) renderNames();
  });
}

sections.register('names', {
  init: () => {
    // `#names/<id>` ouvre l'écran sur la ligne de ce héros (un lien, le banc
    // de captures). `lib.js` ne connaît que `#names` : c'est le clic sur
    // l'écran qui l'ouvre.
    const [, open] = /^#names\/([^/]+)$/.exec(location.hash) ?? [];
    if (open) document.querySelector('#tabs [data-tab="names"]')?.click();
    // Les vignettes sont sous `imgBase`, connu avec `/api/state` : redessinées
    // si l'état en annonce une autre.
    stateLoaded.then(() => {
      if (state.imgBase !== drawnBase && names.rows.length) renderNames();
    });
    return loadNames()
      .then(() => {
        renderNames();
        if (open) select(decodeURIComponent(open));
      })
      .catch((e) => log([`Noms illisibles : ${e}`], false));
  },
  // Une venue par un chemin (`sections.go('names/<id>')`, le récap de la fiche du
  // héros) : ce héros, comme au démarrage.
  open: () => {
    askHeroes();
    // Un nom court se règle aussi dans la fiche du héros : relu, s'il n'y a rien en attente.
    if (!edits.size && names.rows.length)
      loadNames()
        .then(() => edits.size || renderNames())
        .catch((e) => log([`Noms illisibles : ${e}`], false));
    const [, id] = /^#names\/([^/]+)$/.exec(location.hash) ?? [];
    if (id) select(decodeURIComponent(id));
  },
  // Des héros en attente ne survivent pas à un rechargement de la page.
  dirty: () => edits.size,
  canLeave: namesLeave,
});
