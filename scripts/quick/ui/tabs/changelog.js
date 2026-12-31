// Écran « Journal du site » : le changelog du site (`changelog.json`), la liste à
// gauche, l'entrée ouverte à droite — elle se pose par gabarit, se traduit, et se
// relit telle que la page `/changelog` la montrera.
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
  staleNote,
  undoNote,
  state,
  stateLoaded,
} from '../lib.js';
import { heroTile } from '../hero-tile.mjs';
import { langBar, openLang, showLang } from '../langs.mjs';
import { lateIn } from '../late.mjs';
import { popHtml } from '../pop.mjs';
import { grow, markField, textField } from '../text-field.mjs';

// `/api/changelog/state` : le fichier curé dans son ordre, le jour UTC, le
// roster (id, nom anglais, slug), les guides du gabarit « Mise à jour » (nom,
// mode, catégorie, slug, caché), ceux du gabarit « Guide » (`catalog` : tous
// les guides, nom, catégorie, slug, caché), les gabarits et leurs champs préremplis, les
// libellés des types et des sortes de lien, les langues (`file` : l'ordre du
// fichier ; `shown` : celui de l'écran).
let data = {
  entries: [],
  today: '',
  roster: [],
  guides: [],
  catalog: [],
  templates: [],
  types: [],
  linkKinds: [],
  langs: { default: 'en', file: ['en'], shown: ['en'] },
};
// La liste en cours d'édition, récent → ancien. Une ligne : { key, date, type,
// draft, title: { langue: texte }, content: { langue: les puces, une par ligne },
// linkKind, linkValue, image, was, base, enAt } — `was` est l'entrée du disque
// dont elle vient (`null` pour une entrée posée ici), `base` ce qu'elle
// enverrait intacte, `enAt` l'anglais de la dernière traduction (ou du
// chargement), par partie. Rien ne part tant que « Enregistrer » n'est pas cliqué.
let rows = [];
let removed = []; // entrées du disque retirées, pas encore enregistrées
let issues = new Map(); // clé de ligne → le refus du dernier enregistrement
let open = null; // l'entrée ouverte
let form = null; // le gabarit dont le formulaire est ouvert
let seq = 0;
let drawnBase = state.imgBase; // la base du dernier dessin (cf. `init`)
// id → sa ligne du roster des persos (`heroRoster`) : la rareté, l'élément et la
// classe que la vignette d'une suggestion montre. Vide tant qu'il n'est pas lu,
// ou illisible.
let heroes = new Map();
// L'aperçu de l'entrée ouverte : par langue, sa requête en cours, son dernier rendu,
// son refus.
const pv = { timer: 0, of: new Map() };
// « Traduire » : les lignes dont la traduction court, et leur dernier refus.
const tr = { busy: new Set(), error: new Map() };

/** L'aperçu se relance tant de ms après la dernière frappe. */
const PV_DELAY = 400;
/** Assez de suggestions pour choisir, pas le roster entier sous le champ. */
const MAX_HITS = 12;

const plural = (n, one, many = `${one}s`) => `${n} ${n > 1 ? many : one}`;
const def = () => data.langs.default;
/** Les langues à traduire : celles de l'écran, moins l'anglais. */
const others = () => data.langs.shown.filter((l) => l !== def());
/** Les puces d'une zone de texte : une par ligne, les vides ôtées. */
const linesOf = (text) =>
  String(text ?? '')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
const typeLabel = (type) => data.types.find((t) => t.value === type)?.label ?? type;

// ------------------------------------------------------ le modèle
/**
 * L'entrée que la ligne enverrait : la forme du fichier, langues dans son ordre.
 * L'id d'une ligne venue du disque part avec elle ; une ligne de gabarit n'en a
 * pas, le serveur le lui attribue à l'enregistrement.
 */
function toEntry(r) {
  const title = {};
  const content = {};
  for (const l of data.langs.file) {
    const t = (r.title[l] ?? '').trim();
    if (t) title[l] = t;
    const lines = linesOf(r.content[l]);
    if (lines.length) content[l] = lines;
  }
  const value = r.linkValue.trim();
  const link =
    r.linkKind && value
      ? r.linkKind === 'character'
        ? { kind: 'character', slug: value }
        : { kind: r.linkKind, href: value }
      : null;
  const image = r.image.trim();
  return {
    ...(r.id && { id: r.id }),
    date: r.date,
    type: r.type,
    title,
    content,
    ...(link && { link }),
    ...(image && { image }),
    ...(r.draft && { draft: true }),
  };
}

/** L'anglais d'une partie, titre ou puces, pour savoir s'il a bougé. */
const enOf = (r, part) =>
  part === 'title' ? (r.title[def()] ?? '').trim() : linesOf(r.content[def()]).join('\n');

function fromEntry(e, was = e) {
  const r = {
    key: ++seq,
    id: e.id ?? '',
    date: e.date ?? '',
    type: e.type ?? '',
    draft: e.draft === true,
    title: { ...e.title },
    content: Object.fromEntries(
      Object.entries(e.content ?? {}).map(([l, lines]) => [l, (lines ?? []).join('\n')]),
    ),
    linkKind: e.link?.kind ?? '',
    linkValue: (e.link?.kind === 'character' ? e.link.slug : e.link?.href) ?? '',
    image: e.image ?? '',
    was,
  };
  r.base = JSON.stringify(toEntry(r));
  // En retard d'après le disque : aucun anglais ne vaut référence.
  const late = lateIn(data.late);
  const from = (part) => (late(was?.[part], def()) ? null : enOf(r, part));
  r.enAt = { title: from('title'), content: from('content') };
  return r;
}

/** Une entrée posée et laissée vide : elle ne compte pas, et ne part pas. */
function blank(r) {
  const e = toEntry(r);
  return !Object.keys(e.title).length && !Object.keys(e.content).length && !e.link && !e.image;
}
const changed = (r) => (r.was ? JSON.stringify(toEntry(r)) !== r.base : !blank(r));
const pending = () => rows.filter(changed).length + removed.length;
/** Combien de langues portent un titre (`title`) ou des puces (`content`). */
const filled = (r, part) =>
  others().filter((l) =>
    part === 'title' ? (r.title[l] ?? '').trim() : linesOf(r.content[l]).length,
  ).length;
/** Des traductions qui datent d'un autre anglais que celui saisi. */
const stale = (r, part) => enOf(r, part) !== r.enAt[part] && filled(r, part) > 0;

// Récent → ancien ; une entrée sans date reste en tête. Le tri est stable : à
// date égale l'ordre du fichier tient, et le diff reste court.
const byDateDesc = (a, b) => (b.date || '9999').localeCompare(a.date || '9999');

function resetRows() {
  undoNote(bar);
  pvReset();
  tr.error.clear();
  rows = data.entries.map((e) => fromEntry(e)).sort(byDateDesc);
  removed = [];
  issues = new Map();
  open = null;
}

// ------------------------------------------------------ l'aperçu
/** Une autre entrée à l'écran : ses aperçus repartent de rien. */
function pvReset() {
  clearTimeout(pv.timer);
  for (const p of pv.of.values()) p.seq++; // une réponse encore en route est celle d'avant
  pv.of = new Map();
}
const pvOf = (lang) => {
  let p = pv.of.get(lang);
  if (!p) pv.of.set(lang, (p = { seq: 0, sent: '', view: null, error: '', busy: false }));
  return p;
};

/**
 * La carte de `/changelog`, d'après `POST /api/changelog/preview` : la vignette
 * (le portrait ou la carte du guide, sinon l'emoji du type), le badge, la date,
 * le titre, les puces en segments (le gras, les liens `[libellé](cible)`),
 * l'appel du lien — et, en plus de la page, où il mène. Un lien externe de
 * puce s'ouvre dans un nouvel onglet ; un chemin du site n'est pas un lien
 * ici (quick n'est pas le site) : son libellé, souligné, porte le chemin en
 * infobulle.
 */
function pvCard(v) {
  const src = v.image ? (v.image.startsWith('/') ? `${state.imgBase}${v.image}` : v.image) : '';
  const thumb = src
    ? `<img src="${esc(src)}" alt="" aria-hidden="true" width="56" height="56" loading="lazy" />`
    : `<span aria-hidden="true">${esc(v.icon)}</span>`;
  const txt = (s) => (s.bold ? `<strong>${esc(s.text)}</strong>` : esc(s.text));
  const seg = (s) => {
    if (!s.href) return txt(s);
    const label = s.label.map(txt).join('');
    return s.external
      ? `<a class="j-link" href="${esc(s.href)}" target="_blank" rel="noopener noreferrer">${label}</a>`
      : `<span class="j-link" title="${esc(s.href)}">${label}</span>`;
  };
  const bullets = v.bullets.length
    ? `<ul>${v.bullets.map((b) => `<li>${b.map(seg).join('')}</li>`).join('')}</ul>`
    : '';
  const link = v.link
    ? `<div class="j-goto"><span>${esc(v.link.label)} <span aria-hidden="true">→</span></span><span class="lbl mono">${esc(v.link.href)}</span></div>`
    : '';
  return `<div class="j-card"><div class="j-thumb">${thumb}</div><div class="j-card-in"><div class="j-meta"><span class="j-badge j-t-${esc(v.type)}">${esc(v.badge)}</span><span class="j-when">${esc(v.date)}</span></div><div class="j-card-title${v.title ? '' : ' none'}">${esc(v.title || 'sans titre')}</div>${bullets}${link}</div></div>`;
}

/** Le contenu d'un aperçu : le refus, sinon le dernier rendu reçu. */
function pvBody(lang) {
  const p = pvOf(lang);
  if (p.error) return `<p class="j-ko">Aperçu refusé : ${esc(p.error)}</p>`;
  return p.view ? pvCard(p.view) : '<p class="lbl">Aperçu en cours…</p>';
}

/** Les langues à l'écran : l'anglais, et celle ouverte à côté. */
const pvLangs = () => [def(), ...(others().includes(openLang()) ? [openLang()] : [])];
const pvHtml = () =>
  pvLangs()
    .map((l) => `<div class="${pvOf(l).busy ? 'busy' : ''}" data-pv="${esc(l)}">${pvBody(l)}</div>`)
    .join('');

/** L'aperçu en place : son atténuation, et `redraw` son contenu. */
function pvPaint(lang, redraw) {
  const at = $('j-sheet').querySelector(`[data-pv="${lang}"]`);
  if (!at) return;
  at.classList.toggle('busy', pvOf(lang).busy);
  if (redraw) at.innerHTML = pvBody(lang);
}

/**
 * Demande l'aperçu de l'entrée ouverte, telle qu'elle partirait à l'enregistrement.
 * Pendant la requête le bloc garde son rendu, atténué ; une réponse arrivée
 * après une requête plus récente est ignorée ; un refus ou un échec réseau
 * s'affiche dans le bloc, et se retente au prochain changement.
 */
async function pvFetch(lang) {
  if (!open) return;
  const p = pvOf(lang);
  const body = JSON.stringify({ entry: toEntry(open), lang });
  if (body === p.sent) return;
  p.sent = body;
  const n = ++p.seq;
  p.busy = true;
  pvPaint(lang, false);
  let error = '';
  try {
    const res = await fetch('/api/changelog/preview', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
    });
    const out = await res.json();
    if (n !== p.seq) return;
    if (!res.ok || !out.bullets)
      throw new Error(out.error ?? out.log?.[0] ?? `réponse ${res.status}`);
    p.view = out;
  } catch (e) {
    if (n !== p.seq) return;
    error = e instanceof Error ? e.message : String(e);
    p.sent = '';
  }
  p.error = error;
  p.busy = false;
  pvPaint(lang, true);
}
const pvAll = () => pvLangs().forEach((l) => pvFetch(l));

/** L'aperçu suit un changement : aussitôt, ou `delay` ms après la dernière frappe. */
function pvAsk(delay = 0) {
  clearTimeout(pv.timer);
  if (delay) pv.timer = setTimeout(pvAll, delay);
  else pvAll();
}
document.addEventListener('quick:langs', () => {
  const at = $('j-sheet').querySelector('.j-pv');
  if (!open || !at) return;
  at.innerHTML = pvHtml();
  $('j-sheet').querySelectorAll('textarea').forEach(grow);
  pvAll();
});

// ------------------------------------------------------ la fiche
const options = (list, cur) =>
  list
    .map(
      (o) =>
        `<option value="${esc(o.value)}"${o.value === cur ? ' selected' : ''}>${esc(o.label)}</option>`,
    )
    .join('');
const fr = (day) => day.split('-').reverse().join('/');
const titleOf = (r) => (r.title[def()] ?? '').trim() || 'sans titre';

/** Ce que le champ du lien attend, selon sa sorte. */
const linkHint = (kind) =>
  kind === 'character' ? ['Héros', 'Chercher un héros, ou son slug'] : ['Adresse', '/guides/…'];

/** L'état d'une partie (`title`, `content`), pour son étiquette. */
const markOf = (r, part) => {
  const n = filled(r, part);
  return {
    stale: stale(r, part),
    partial: Boolean(enOf(r, part)) && n < others().length,
    tally: `${n} / ${others().length}`,
  };
};
function textHtml(r, part, label) {
  const attr = part === 'title' ? 'data-t' : 'data-c';
  return textField({
    esc,
    def: def(),
    others: others(),
    label,
    attrs: `data-text="${part}"`,
    act: `data-act="translate-one" data-part="${part}"`,
    busy: tr.busy.has(r.key),
    ...markOf(r, part),
    area: (l) => {
      const attrs = `${attr}="${esc(l)}" aria-label="${esc(label)}, ${l === def() ? 'en anglais' : esc(l)}"`;
      return part === 'title'
        ? `<input ${attrs} value="${esc(r.title[l] ?? '')}" autocomplete="off" />`
        : `<textarea data-block ${attrs}${l === def() ? ' placeholder="**gras**, [libellé](https://…) ou [libellé](/chemin)"' : ''}>\n${esc(r.content[l] ?? '')}</textarea>`;
    },
    render: () => '', // la carte, en tête de la fiche, montre les deux
  });
}

/** L'entrée ouverte : la carte telle que le site la montrera, puis ses champs. */
function renderSheet() {
  const box = $('j-sheet');
  box.hidden = Boolean(form);
  if (!open) {
    box.innerHTML = '<div class="empty">Choisir une entrée dans la liste.</div>';
    return;
  }
  const r = open;
  const busy = tr.busy.has(r.key);
  const [linkLabel, linkPlaceholder] = linkHint(r.linkKind);
  box.innerHTML = `<div class="sheet-head">
      <div class="sheet-id"><h2 data-title>${esc(titleOf(r))}</h2><div class="sheet-sub" data-badges>${badges(r)}</div></div>
      <div class="sheet-tools"><button class="btn ghost sm${busy ? ' busy' : ''}" type="button" data-act="translate"${busy ? ' disabled' : ''} title="Retraduit le titre et le texte dans les cinq langues : les traductions en place sont réécrites. À relire ; rien ne s’écrit avant « Enregistrer ».">Traduire</button>${langBar(others())}</div>
    </div>
    <p class="j-ko" data-issue>${esc(issues.get(r.key) ?? '')}</p>
    <p class="j-ko" data-tr-error>${esc(tr.error.get(r.key) ?? '')}</p>
    <div class="j-pv">${pvHtml()}</div>
    <div class="form">
      <div class="field"><label for="j-f-date">Date</label><input type="date" class="w-date" id="j-f-date" data-f="date" value="${esc(r.date)}" /></div>
      <div class="field"><label for="j-f-type">Type</label><select id="j-f-type" data-f="type">${options(data.types, r.type)}</select></div>
      <label class="check"><input type="checkbox" data-f="draft"${r.draft ? ' checked' : ''} /> Brouillon</label>
    </div>
    ${textHtml(r, 'title', 'Titre')}
    ${textHtml(r, 'content', 'Texte, une puce par ligne')}
    <div class="form">
      <div class="field"><label for="j-f-kind">Lien</label><select id="j-f-kind" data-f="linkKind">${options(data.linkKinds, r.linkKind)}</select></div>
      <div class="field picker" data-linkbox${r.linkKind ? '' : ' hidden'}><label for="j-f-link" data-link-label>${linkLabel}</label><input class="w-url mono" id="j-f-link" data-f="linkValue" value="${esc(r.linkValue)}" placeholder="${linkPlaceholder}" autocomplete="off" /><div class="results" hidden></div></div>
      <div class="field" title="Sinon, le portrait du héros, la carte du guide ou l’icône du type"><label for="j-f-image">Image (facultative)</label><input class="w-url mono" id="j-f-image" data-f="image" value="${esc(r.image)}" placeholder="/images/…" autocomplete="off" /></div>
    </div>
    <div><button class="btn danger" type="button" data-act="del">Supprimer l’entrée</button></div>`;
  box.querySelectorAll('textarea').forEach(grow);
}

// ------------------------------------------------------ la liste
/** Les états d'une entrée : sa publication, son refus. */
function badges(r) {
  const when = r.draft
    ? '<span class="badge warn" title="Jamais publiée, quelle que soit sa date">brouillon</span>'
    : r.date > data.today
      ? '<span class="badge upcoming" title="En ligne à sa date (UTC), une fois le site bâti">programmée</span>'
      : '';
  return `<span class="j-badge j-t-${esc(r.type)}">${esc(typeLabel(r.type))}</span>${when}${
    issues.has(r.key)
      ? `<span class="badge ko" title="${esc(issues.get(r.key))}">refusée</span>`
      : ''
  }`;
}
const rowHtml = (r) =>
  `<button class="row-btn" type="button" data-key="${r.key}"${r === open ? ' aria-current="true"' : ''}><span class="row-txt"><span>${esc(titleOf(r))}</span><span class="lbl">${esc(r.date ? fr(r.date) : 'sans date')}</span></span><span class="j-badges">${badges(r)}</span>${
    changed(r)
      ? `<span class="dot edit" role="img" aria-label="${r.was ? 'modifiée' : 'nouvelle'}" title="${r.was ? 'Modifiée' : 'Nouvelle'}, pas encore enregistrée"></span>`
      : ''
  }</button>`;

/**
 * Le filtre : un type, et un texte cherché dans les titres, les puces, le lien
 * et la date. L'entrée ouverte, ou posée ici et pas encore enregistrée, reste
 * à l'écran quoi qu'il dise — elle ne disparaît pas sous la frappe.
 */
function shown(r) {
  if (!r.was || r === open) return true;
  const type = $('j-type').value;
  if (type && r.type !== type) return false;
  const q = $('j-q').value.trim().toLowerCase();
  return (
    !q ||
    [...Object.values(r.title), ...Object.values(r.content), r.linkValue, r.date]
      .join('\n')
      .toLowerCase()
      .includes(q)
  );
}

function renderList() {
  drawnBase = state.imgBase;
  $('j-list').innerHTML =
    rows.filter(shown).map(rowHtml).join('') ||
    `<p class="empty">${rows.length ? 'Aucune entrée ne correspond.' : 'Aucune entrée.'}</p>`;
}

function refreshBar() {
  const n = pending();
  const no = issues.size;
  $('j-count').innerHTML =
    (n
      ? `<span class="badge edit">${plural(n, 'entrée modifiée', 'entrées modifiées')}</span>`
      : '') + (no ? `<span class="badge ko">${no} refus</span>` : '');
  // Pendant une traduction, enregistrer relirait le disque sous elle : elle serait perdue.
  $('j-save').disabled = !n || tr.busy.size > 0;
  $('j-reset').disabled = $('j-save').disabled;
}

function render() {
  renderList();
  renderSheet();
  refreshBar();
}

/** Une entrée à l'écran. Une entrée posée et laissée vide n'est pas gardée. */
function choose(r) {
  if (form) closeForm();
  if (r !== open) {
    if (open && !open.was && blank(open)) rows = rows.filter((x) => x !== open);
    open = r;
    pvReset();
  }
  render();
  $('j-split').classList.toggle('open', Boolean(r));
  if (r) pvAsk();
}
$('j-list').onclick = (e) => {
  const key = e.target.closest('[data-key]')?.dataset.key;
  const r = rows.find((x) => String(x.key) === key);
  if (r) choose(r);
};
$('j-back').onclick = () => $('j-split').classList.remove('open');

/** Ce qui ne change qu'avec l'état : les gabarits, le filtre de type. */
function renderStatic() {
  $('j-new').innerHTML = popHtml(
    esc,
    '＋ Nouvelle',
    data.templates.map((t) => ({ label: t.label, attrs: `data-tpl="${esc(t.id)}"` })),
    'right',
  );
  const type = $('j-type').value;
  $('j-type').innerHTML = `<option value="">Tous les types</option>${options(data.types, type)}`;
}

$('j-q').oninput = $('j-type').onchange = renderList;

// ------------------------------------------------------ la saisie
/** Les héros du roster dont le nom ou le slug contient la saisie, ceux qui commencent par elle d'abord. */
function rosterHits(q) {
  const starts = (c) => Number(!c.name.toLowerCase().startsWith(q));
  return q.length < 2
    ? []
    : data.roster
        .filter((c) => c.name.toLowerCase().includes(q) || c.slug.includes(q))
        .sort((a, b) => starts(a) - starts(b))
        .slice(0, MAX_HITS);
}

/** La liste de suggestions sous un champ de recherche de héros. */
function suggest(input, on = true) {
  const box = input.parentElement.querySelector('.results');
  const hits = on ? rosterHits(input.value.trim().toLowerCase()) : [];
  box.innerHTML = hits
    .map(
      (c) =>
        `<div data-id="${esc(c.id)}" data-slug="${esc(c.slug)}">${heroTile(state, heroes.get(c.id) ?? { id: c.id }, { px: 24 })}<span>${esc(c.name)}</span><span class="lbl mono">${esc(c.slug)}</span></div>`,
    )
    .join('');
  box.hidden = !hits.length;
}

/** Le menu Catégorie du formulaire ouvert (gabarit « Guide »), s'il en a un. */
const categoryField = () => $('j-form').querySelector('select[data-v="category"]');

/**
 * Les guides que le champ Guide propose : avec un menu Catégorie (« Guide »),
 * ceux du site (`catalog`) dans la catégorie choisie, tous tant qu'il n'y en a
 * pas ; sinon ceux des modes de « Mise à jour » (`guides`).
 */
function guidePool() {
  const cat = categoryField();
  if (!cat) return data.guides;
  return cat.value ? data.catalog.filter((g) => g.category === cat.value) : data.catalog;
}

/** Ce que la suggestion dit du guide : son mode, ou le libellé de sa catégorie. */
const guideWhere = (g) =>
  g.mode ??
  form?.fields.find((f) => f.key === 'category')?.options.find((o) => o.value === g.category)
    ?.label ??
  g.category;

/**
 * Les guides proposés dont un mot du nom (ou du slug) commence par la saisie,
 * ceux dont le nom commence par elle d'abord. Une catégorie choisie et rien de
 * saisi : tous les guides de la catégorie, pour choisir dans la liste.
 */
function guideHits(q) {
  const pool = guidePool();
  const starts = (g) => Number(!g.name.toLowerCase().startsWith(q));
  const words = (g) => [...g.name.toLowerCase().split(/[\s'’-]+/), ...g.slug.split('-')];
  if (!q) return categoryField()?.value ? pool : [];
  return pool
    .filter((g) => words(g).some((w) => w.startsWith(q)) || g.name.toLowerCase().startsWith(q))
    .sort((a, b) => starts(a) - starts(b))
    .slice(0, MAX_HITS);
}

/** Un guide de la liste par sa clé `catégorie/slug` (celle de `data-g`). */
const guideKey = (g) => `${g.category}/${g.slug}`;

/** La liste de suggestions sous le champ Guide (« Mise à jour », « Guide »). */
function suggestGuides(input, on = true) {
  const box = input.parentElement.querySelector('.results');
  const hits = on ? guideHits(input.value.trim().toLowerCase()) : [];
  box.innerHTML = hits
    .map(
      (g) =>
        `<div data-g="${esc(guideKey(g))}"><span>${esc(g.name)}</span><span class="lbl">${esc(guideWhere(g))}</span>${g.hidden ? '<span class="badge off">caché</span>' : ''}<span class="lbl mono">${esc(g.slug)}</span></div>`,
    )
    .join('');
  box.hidden = !hits.length;
}

/**
 * Un guide choisi : il pose nom, mode (« Mise à jour ») ou catégorie
 * (« Guide ») et slug ; le mois garde sa valeur.
 */
function pickGuide(g) {
  if (!g) return;
  const set = (key, value) => {
    const el = $('j-form').querySelector(`[data-v="${key}"]`);
    if (el && value !== undefined) el.value = value;
  };
  set('guide', g.name);
  set('mode', g.mode);
  set('category', g.category);
  set('slug', g.slug);
  // Le focus revient au champ : Entrée pose alors l'entrée.
  const input = $('j-form').querySelector('[data-guide]');
  if (!input) return;
  suggestGuides(input, false);
  input.focus();
}

/**
 * Une saisie est entrée dans le modèle : la liste, les états et l'aperçu
 * suivent. La fiche n'est PAS redessinée — le champ garde le curseur.
 */
function touched(r) {
  issues.delete(r.key);
  const sheet = $('j-sheet');
  sheet.querySelector('[data-title]').textContent = titleOf(r);
  sheet.querySelector('[data-badges]').innerHTML = badges(r);
  sheet.querySelector('[data-issue]').textContent = '';
  for (const el of sheet.querySelectorAll('[data-text]')) markField(el, markOf(r, el.dataset.text));
  const row = $('j-list').querySelector(`[data-key="${r.key}"]`);
  if (row) row.outerHTML = rowHtml(r);
  refreshBar();
  pvAsk(PV_DELAY);
}

// `input` et `change` : une case, un menu et une date n'émettent pas tous le
// premier selon le navigateur. Le second ne refait rien que le premier n'ait fait.
$('j-sheet').oninput = $('j-sheet').onchange = (e) => {
  const el = e.target;
  const r = open;
  if (!r) return;
  if (el.dataset.t) r.title[el.dataset.t] = el.value;
  else if (el.dataset.c) r.content[el.dataset.c] = el.value;
  else if (el.dataset.f === 'draft') r.draft = el.checked;
  else if (el.dataset.f === 'linkKind') {
    r.linkKind = el.value;
    const box = $('j-sheet').querySelector('[data-linkbox]');
    const [label, placeholder] = linkHint(r.linkKind);
    box.hidden = !r.linkKind;
    box.querySelector('[data-link-label]').textContent = label;
    box.querySelector('input').placeholder = placeholder;
    suggest(box.querySelector('input'), false);
  } else if (el.dataset.f === 'linkValue') {
    r.linkValue = el.value;
    // Le lien d'un perso se cherche par son nom ; les autres se tapent.
    if (e.type === 'input') suggest(el, r.linkKind === 'character');
  } else if (el.dataset.f) r[el.dataset.f] = el.value;
  else return;
  if (el.tagName === 'TEXTAREA') grow(el);
  touched(r);
};

$('j-sheet').onclick = (e) => {
  const r = open;
  if (!r) return;
  const hit = e.target.closest('.results [data-slug]');
  if (hit) {
    const input = hit.closest('[data-linkbox]').querySelector('input');
    r.linkValue = input.value = hit.dataset.slug;
    suggest(input, false);
    return touched(r);
  }
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (act === 'del') {
    const at = rows.indexOf(r);
    rows = rows.filter((x) => x !== r);
    if (r.was) removed.push(r.was);
    issues.delete(r.key);
    choose(null);
    undoNote(bar, `« ${titleOf(r)} » retirée.`, () => {
      rows.splice(at, 0, r);
      if (r.was) removed = removed.filter((x) => x !== r.was);
      choose(r);
    });
  } else if (act === 'translate') translate(r);
  else if (act === 'translate-one') translate(r, [e.target.closest('[data-act]').dataset.part]);
};

/**
 * « Traduire » : le titre et les puces anglaises de CETTE entrée, d'un seul
 * appel, vers les cinq autres langues — ou la partie dont l'étiquette le demande. UNE PUCE = UN TEXTE (la règle de
 * `changelog-text.ts`) : le nombre de puces d'une langue suit l'anglais, aucun
 * redécoupage ne peut les mélanger. Le bouton FORCE tout — une langue déjà
 * remplie est réécrite, pas seulement celles qui manquent : c'est pour ça qu'on
 * le clique. Le résultat se pose dans le modèle et ne part qu'à « Enregistrer ».
 */
async function translate(r, parts = ['title', 'content']) {
  if (tr.busy.has(r.key)) return;
  // Chaque texte, et la partie d'où il vient.
  const jobs = parts
    .flatMap((part) =>
      enOf(r, part)
        .split('\n')
        .map((text) => ({ part, text })),
    )
    .filter((x) => x.text);
  tr.error.delete(r.key);
  if (!jobs.length) {
    renderSheet();
    return log(['Rien à traduire : aucun texte en anglais.'], true);
  }
  tr.busy.add(r.key);
  if (r === open) renderSheet();
  refreshBar();
  log([], undefined, `traduction de « ${titleOf(r)} »`);
  try {
    const res = await fetch('/api/translate', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ texts: jobs.map((x) => x.text) }),
    });
    const out = await res.json();
    if (!out.results) throw new Error(out.error ?? out.log?.[0] ?? `réponse ${res.status}`);
    const done = new Set();
    const missed = new Set();
    for (const part of parts) {
      const mine = jobs.map((x, k) => ({ ...x, k })).filter((x) => x.part === part);
      if (!mine.length) continue;
      const sent = mine.map((x) => x.text).join('\n');
      const short = [];
      let got = false;
      for (const l of others()) {
        const back = mine.map((x) => out.results[x.k]?.[l]?.trim());
        if (back.some((t) => !t)) short.push(l);
        if (!back.some(Boolean)) continue;
        // Une puce que le moteur n'a pas rendue garde sa traduction, sinon son
        // anglais : la liste reste alignée, et c'est à relire.
        const was = part === 'title' ? [r.title[l]] : linesOf(r.content[l]);
        r[part][l] = back.map((t, k) => t || was[k] || mine[k].text).join('\n');
        done.add(l);
        got = true;
      }
      // L'anglais ENVOYÉ fait référence : retouché pendant l'appel, il reste « à retraduire ».
      // Une langue où un texte n'est pas revenu le reste aussi : elle garde du vieux.
      if (got) r.enAt[part] = short.length ? null : sent;
      for (const l of short) missed.add(l);
    }
    log(
      [
        done.size
          ? `${[...done].join(', ')} : traduit par ${
              out.provider === 'haiku' ? 'Claude Haiku (quota DeepL vide)' : 'DeepL'
            } — à relire, puis « Enregistrer ».`
          : 'Le traducteur n’a rien rendu.',
        ...(missed.size
          ? [`Refusé en tout ou partie, « à retraduire » : ${[...missed].join(', ')}.`]
          : []),
        // Le glossaire des noms propres du jeu : appliqué, ou pourquoi pas.
        ...(out.glossary ?? []),
      ],
      true,
    );
    // Ce qui vient d'être traduit se montre : c'est à relire.
    if (done.size && r === open) showLang(openLang() || others()[0]);
  } catch (e) {
    tr.error.set(r.key, e instanceof Error ? e.message : String(e));
    log([`Traduction refusée : ${tr.error.get(r.key)}`], false);
  } finally {
    tr.busy.delete(r.key);
    if (rows.includes(r)) {
      issues.delete(r.key);
      render();
      if (r === open) pvAsk();
    } else refreshBar();
  }
}

// ------------------------------------------------------ une nouvelle entrée
/**
 * Le formulaire du gabarit choisi, à la place de la fiche : la recherche du roster
 * pour Perso (le choix pose l'entrée), sinon un champ par champ du gabarit,
 * préremplis par le serveur, et « Créer ». Un champ `guide` propose
 * sous lui les guides servis — ceux des modes pour « Mise à jour », ceux de la
 * catégorie choisie pour « Guide » : un choix pose nom, mode ou catégorie, et
 * slug ; une saisie libre reste possible, le chemin aussi, dans l'entrée posée.
 */
function renderForm() {
  const box = $('j-form');
  $('j-form-box').hidden = !form;
  if (!form) {
    box.innerHTML = '';
    return;
  }
  $('j-form-t').textContent = `Nouvelle entrée : ${form.label}`;
  $('j-sheet').hidden = true;
  $('j-split').classList.add('open');
  const cancel = '<button class="btn ghost" type="button" data-act="cancel">Annuler</button>';
  const who = form.fields.find((f) => f.kind === 'character');
  box.innerHTML = who
    ? `<div class="field picker"><label for="j-new-${esc(who.key)}">${esc(who.label)}</label><input class="w-search" id="j-new-${esc(who.key)}" data-pick placeholder="${esc(who.placeholder)}" autocomplete="off" /><div class="results" hidden></div></div>${cancel}`
    : `${form.fields
        .map((f) =>
          f.kind === 'choice'
            ? `<div class="field"><label for="j-new-${esc(f.key)}">${esc(f.label)}</label><select id="j-new-${esc(f.key)}" data-v="${esc(f.key)}">${options(f.options, f.value)}</select></div>`
            : f.kind === 'guide'
              ? `<div class="field picker"><label for="j-new-${esc(f.key)}">${esc(f.label)}</label><input class="w-search" id="j-new-${esc(f.key)}" data-v="${esc(f.key)}" data-guide value="${esc(f.value)}" placeholder="${esc(f.placeholder)}" autocomplete="off" /><div class="results" hidden></div></div>`
              : `<div class="field"><label for="j-new-${esc(f.key)}">${esc(f.label)}</label><input class="${f.kind === 'month' ? 'w-text' : 'w-search'}" id="j-new-${esc(f.key)}" data-v="${esc(f.key)}" value="${esc(f.value)}" placeholder="${esc(f.placeholder)}" autocomplete="off" /></div>`,
        )
        .join(
          '',
        )}<button class="btn primary" type="button" data-act="pose">Créer</button>${cancel}`;
}

/** Le formulaire refermé : l'entrée ouverte revient. */
function closeForm() {
  form = null;
  renderForm();
  $('j-sheet').hidden = false;
  $('j-split').classList.toggle('open', Boolean(open));
}

/**
 * Pose en tête de liste l'entrée d'un gabarit, remplie par le serveur
 * (`fillTemplate`, cf. `GET /api/changelog/fill`) : la date du jour, le type,
 * le titre, les puces anglaises, le lien. Elle s'ouvre, son aperçu avec.
 */
async function pose(id, values) {
  let fill;
  try {
    const res = await fetch(
      `/api/changelog/fill?${new URLSearchParams({ template: id, ...values })}`,
    );
    fill = await res.json();
    if (!res.ok || fill.error || !fill.link)
      throw new Error(fill.error ?? fill.log?.[0] ?? `réponse ${res.status}`);
  } catch (e) {
    return log([`Gabarit refusé : ${e instanceof Error ? e.message : String(e)}`], false);
  }
  const r = fromEntry(
    {
      date: fill.date,
      type: fill.type,
      title: fill.title,
      content: { [def()]: fill.content },
    },
    null,
  );
  // La sorte de lien est posée même sans valeur : c'est la moitié du geste.
  r.linkKind = fill.link.kind;
  r.linkValue = fill.link.value;
  rows.unshift(r);
  choose(r);
  $('j-sheet').querySelector(`[data-t="${def()}"]`)?.focus();
}

$('j-new').onclick = (e) => {
  const id = e.target.closest('[data-tpl]')?.dataset.tpl;
  const t = data.templates.find((x) => x.id === id);
  if (!t) return;
  // Sans champ, le gabarit pose son entrée d'un clic ; avec, il ouvre son formulaire.
  if (!t.fields.length) return pose(t.id, {});
  form = t;
  renderForm();
  $('j-form').querySelector('input, select')?.focus();
};

const poseForm = () =>
  pose(
    form.id,
    Object.fromEntries(
      [...$('j-form').querySelectorAll('[data-v]')].map((el) => [el.dataset.v, el.value]),
    ),
  );

$('j-form').oninput = (e) => {
  if (e.target.hasAttribute('data-pick')) suggest(e.target);
  if (e.target.hasAttribute('data-guide')) suggestGuides(e.target);
};
// Une autre catégorie : le guide et le slug d'avant n'en sont plus, ils se
// vident, et la liste de ses guides s'ouvre sous le champ Guide.
$('j-form').onchange = (e) => {
  if (e.target !== categoryField()) return;
  const input = $('j-form').querySelector('[data-guide]');
  const slug = $('j-form').querySelector('[data-v="slug"]');
  if (input) input.value = '';
  if (slug) slug.value = '';
  if (!input) return;
  input.focus();
  suggestGuides(input);
};
// Le champ Guide VIDE d'une catégorie choisie montre ses guides dès le focus
// (rempli, il vient d'un choix : `pickGuide` y rend le focus, liste fermée).
$('j-form').addEventListener('focusin', (e) => {
  const input = e.target;
  if (input.hasAttribute?.('data-guide') && !input.value && categoryField()?.value)
    suggestGuides(input);
});
$('j-form').onkeydown = (e) => {
  if (e.key !== 'Enter' || e.isComposing || !form) return;
  // Liste ouverte, Entrée prend une suggestion (lib.js) ; sinon elle pose l'entrée.
  if (e.target.dataset?.v && e.target.tagName === 'INPUT') {
    e.preventDefault();
    poseForm();
  }
};
$('j-form').onclick = (e) => {
  if (!form) return;
  const hit = e.target.closest('.results [data-id]');
  const guide = e.target.closest('.results [data-g]');
  if (hit) pose(form.id, { character: hit.dataset.id });
  else if (guide) pickGuide(guidePool().find((g) => guideKey(g) === guide.dataset.g));
  else if (e.target.closest('[data-act="pose"]')) poseForm();
  else if (e.target.closest('[data-act="cancel"]')) closeForm();
};

// ------------------------------------------------------ le disque
const bar = $('j-save').closest('.savebar');
const unreadable = (e) => log([`Journal du site illisible : ${e}`], false);

/** L'état lu devient la liste en cours : la saisie en attente est abandonnée ; l'entrée ouverte le reste. */
function take(s) {
  staleNote(bar);
  const before = open;
  data = s;
  resetRows();
  if (before)
    open =
      rows.find((r) =>
        before.id ? r.id === before.id : r.date === before.date && titleOf(r) === titleOf(before),
      ) ?? null;
  if (!open) $('j-split').classList.remove('open');
}
const redraw = () => {
  render();
  if (open) pvAsk();
};
const load = async () => take(await getJson('/api/changelog/state'));

/**
 * Relu en revenant à l'onglet, si rien n'attend : une fusion a pu toucher le
 * fichier, et un enregistrement parti de l'ancienne liste serait refusé. Le
 * disque inchangé, rien ne bouge à l'écran.
 */
async function refresh() {
  const was = data;
  if (!was.today || pending() || tr.busy.size) return;
  const now = await getJson('/api/changelog/state');
  // Une saisie, ou une autre lecture, a pu passer devant.
  if (data !== was || pending() || tr.busy.size) return;
  if (JSON.stringify(now.entries) === JSON.stringify(was.entries)) return;
  take(now);
  redraw();
}

$('j-reset').onclick = () => {
  if (!canDiscard(pending())) return;
  take(data);
  redraw();
};

$('j-save').onclick = async () => {
  if (!pending() || tr.busy.size) return;
  // Une entrée du disque vidée ne part pas : elle serait supprimée sans un mot.
  const emptied = rows
    .filter((r) => r.was && blank(r))
    .map((r) => r.was.title?.[def()] || r.was.id);
  if (
    emptied.length &&
    !confirm(
      `${plural(emptied.length, 'entrée vidée sera supprimée', 'entrées vidées seront supprimées')} du journal :\n${emptied.join('\n')}\n\nEnregistrer quand même ?`,
    )
  )
    return;
  // La liste est l'ÉTAT COMPLET, dans l'ordre du fichier : récent → ancien. Une
  // entrée intacte repart telle que le disque la porte.
  const sent = rows.filter((r) => !blank(r)).sort(byDateDesc);
  const named = (e) => e.title?.[def()] ?? '';
  const moved = [...rows.filter(changed).map((r) => named(toEntry(r))), ...removed.map(named)];
  $('j-save').disabled = $('j-reset').disabled = true;
  $('j-save').classList.add('busy');
  const release = hold('changelog');
  staleNote(bar);
  log([], undefined, 'envoi du journal au serveur');
  try {
    const out = await post('/api/changelog', {
      list: sent.map((r) => (changed(r) ? toEntry(r) : r.was)),
      was: data.entries,
      changed: moved,
    });
    // Un refus n'a rien écrit : les changements restent en attente, l'entrée
    // fautive est marquée. Sinon le disque fait foi, que git ait suivi ou non.
    issues = new Map();
    for (const issue of out.issues ?? []) {
      const key = sent[issue.index]?.key;
      if (key !== undefined)
        issues.set(key, [issues.get(key), issue.message].filter(Boolean).join(' ; '));
    }
    if (out.written) await load();
    // Le disque a changé : la saisie reste, recharger est un choix.
    else if (out.stale)
      staleNote(bar, {
        copy: () => rows.filter(changed).map(toEntry),
        reload: () => load().then(redraw).catch(unreadable),
      });
  } catch (e) {
    log([`Enregistrement du journal interrompu : ${e}`], false);
  } finally {
    $('j-save').classList.remove('busy');
    release();
    redraw();
  }
};

/** Quitter l'onglet avec des changements en attente : sur confirmation. */
function changelogLeave() {
  const n = pending();
  return (
    !n ||
    confirm(
      `${plural(n, 'entrée modifiée', 'entrées modifiées')}, pas encore enregistrée${n > 1 ? 's' : ''}. Quitter l’onglet ? ${n > 1 ? 'Elles restent' : 'Elle reste'} en attente tant que la page n’est pas rechargée.`,
    )
  );
}

/**
 * Ouvre le formulaire d'un gabarit, ses champs posés à `values` (ceux que le
 * serveur préremplit sont gardés sinon) : ce que « ＋ version » de la section
 * Guides propose — une entrée « Mise à jour » pour la version nouvelle. Rien
 * n'est posé dans la liste : c'est « Créer » qui le fait. Rend `false`
 * tant que le journal n'est pas chargé, ou si le gabarit est inconnu.
 */
export function openTemplate(id, values = {}) {
  const t = data.templates.find((x) => x.id === id);
  if (!t || !t.fields.length) return false;
  form = t;
  renderForm();
  for (const [k, v] of Object.entries(values)) {
    const el = $('j-form').querySelector(`[data-v="${k}"]`);
    if (el && v) el.value = v;
  }
  $('j-form').querySelector('[data-act="pose"]')?.focus();
  return true;
}

sections.register('changelog', {
  init: () => {
    // `#changelog/<n>` ouvre l'onglet sur la fiche de la n-ième entrée de la
    // liste, à partir de 0 — la plus récente (un lien, le banc de captures) ;
    // `#changelog?template=update&guide=…` l'ouvre sur le formulaire de ce
    // gabarit, ses champs préremplis (le lien de « ＋ version », dans Guides).
    // `lib.js` ne connaît que `#changelog` : c'est le clic sur l'onglet qui l'ouvre.
    const [, at, query] = /^#changelog(?:\/(\d+))?(?:\?(.*))?$/.exec(location.hash) ?? [];
    const asked = query ? Object.fromEntries(new URLSearchParams(query)) : null;
    if (at || asked) document.querySelector('#tabs [data-tab="changelog"]')?.click();
    // Les vignettes (celles des persos, celles des entrées) sont sous `imgBase`,
    // connu avec `/api/state` : redessinées si l'état en annonce une autre.
    stateLoaded.then(() => {
      if (state.imgBase !== drawnBase && data.today) render();
    });
    return load()
      .then(() => {
        renderStatic();
        choose(at ? (rows[Number(at)] ?? null) : null);
        if (asked?.template) {
          const { template, ...values } = asked;
          openTemplate(template, values);
        }
      })
      .catch(unreadable);
  },
  // À la première venue à l'écran : le roster des persos, lu une fois pour la
  // page (`heroRoster`). Rien à redessiner — les suggestions se dessinent à la
  // frappe.
  open: () => {
    heroRoster().then((map) => {
      if (map.size) heroes = map;
    });
    refresh().catch(unreadable);
  },
  // Des changements en attente ne survivent pas à un rechargement de la page.
  dirty: () => pending(),
  canLeave: changelogLeave,
});
