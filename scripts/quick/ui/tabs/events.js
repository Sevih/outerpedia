// Écran « Événements » : les événements communautaires du site (`/event`,
// `/event/<slug>` — `data/curated/events.json`) : la liste à gauche, dans l'ordre du
// fichier, l'événement ouvert à droite, sur une page. L'anglais porte la STRUCTURE
// (puces, jalons, vidéos). « Enregistrer » envoie la LISTE entière : validée, écrite,
// publiée sur R2 — le site la lit au runtime, l'événement paraît SANS déploiement —,
// puis UN commit. Le statut se lit à l'instant du SERVEUR (`now` de l'état), jamais à
// l'horloge du navigateur.
import {
  $,
  canDiscard,
  esc,
  getJson,
  hold,
  log,
  post,
  sections,
  refusedLangs,
  refusedNote,
  staleNote,
  state,
  stateLoaded,
} from '../lib.js';
import { langBar, openLang, showLang } from '../langs.mjs';
import { LATE, lateIn } from '../late.mjs';
import { popHtml } from '../pop.mjs';
import { grow, markField, plain, textField } from '../text-field.mjs';
import { noteHtml } from '../gear-view.mjs';

// L'aperçu part ce délai après la dernière frappe, celui de la Fiche perso.
const PV_DELAY = 400;
/** Le lien externe en syntaxe markdown, celui que le site rend (`EventBlocks`). */
const LINK_RE = /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g;
/** Le statut du site, en français, et le badge qui le porte. */
const STATUS = {
  upcoming: ['à venir', 'upcoming'],
  ongoing: ['en cours', 'active'],
  ended: ['terminé', 'expired'],
};

let data = null; // `/api/events/state`, relu à chaque venue sans changement en attente
let rows = []; // la liste en cours : { key, e, was } — `e` édité EN PLACE, `was` l'entrée du disque (null : ajoutée)
let was = null; // la liste telle que le disque la portait au chargement (part avec l'enregistrement)
let open = null; // la ligne ouverte
let wanted = null; // le slug que le hash demande, tant que l'état n'est pas chargé
let issues = []; // les refus du dernier enregistrement, chacun avec la `key` de sa ligne
let seq = 0;
const texts = new Map(); // au dessin : clé d'un texte → son objet
const at = new WeakMap(); // un texte → son anglais au chargement, ou à sa dernière traduction
const shownBlocks = new WeakSet(); // les blocs dépliés
let tr = { busy: false, error: '' }; // « Traduire » : en cours, son dernier refus
// L'aperçu des textes de la fiche (`POST /api/events/preview`) : UNE requête pour tous,
// par langue — l'anglais, et celle qui est ouverte à côté ; `segs` par « langue clé ».
const pv = { timer: 0, error: '', segs: new Map(), of: new Map() };
const pvOf = (lang) => {
  if (!pv.of.has(lang)) pv.of.set(lang, { seq: 0, sent: '', busy: false });
  return pv.of.get(lang);
};
let drawnBase = state.imgBase; // la base des images du dernier dessin (cf. `init`)

const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;
const def = () => data.langs.default;
const others = () => data.langs.shown.filter((l) => l !== def());
const viewEnv = () => ({ imgBase: state.imgBase, esc });
/** Une image du site : son chemin R2 (`/images/…`) sous `imgBase`. */
const imgAt = (path) => `${state.imgBase}${path}`;

// ------------------------------------------------------ le modèle
/** Un texte localisé, tel qu'il partirait : les langues écrites. */
const textOut = (t) =>
  Object.fromEntries(Object.entries(t ?? {}).filter(([, x]) => String(x).trim()));
const hasText = (t) => Object.keys(textOut(t)).length > 0;
const en = (t) => (t?.[def()] ?? '').trim();
/** Des traductions qui datent d'un autre anglais que celui saisi. */
const stale = (t) => {
  // Né depuis le chargement (pas d'anglais de départ) : rien ne date d'un autre
  // anglais, ce qui est écrit l'a été à la main. Il ne lui manque que des langues.
  const from = (at.get(t) ?? '').trim();
  return Boolean(from && en(t)) && en(t) !== from && others().some((l) => t[l]?.trim());
};
/** Il manque une langue à ce texte anglais. */
const partial = (t) => Boolean(en(t)) && others().some((l) => !t[l]?.trim());
const tally = (t) => `${others().filter((l) => t[l]?.trim()).length} / ${others().length}`;

/** Un bloc tel qu'il partirait : les clés du modèle, les textes nettoyés, les facultatifs vides absents. */
function blockOut(b) {
  const out = { kind: b.kind };
  if (hasText(b.title)) out.title = textOut(b.title);
  switch (b.kind) {
    case 'prose':
    case 'callout':
      out.text = textOut(b.text);
      break;
    case 'list':
      out.items = (b.items ?? []).map(textOut);
      break;
    case 'sections':
      out.items = (b.items ?? []).map((s) => ({ title: textOut(s.title), text: textOut(s.text) }));
      break;
    case 'cta':
      out.label = textOut(b.label);
      out.href = (b.href ?? '').trim();
      if (hasText(b.note)) out.note = textOut(b.note);
      break;
    case 'videos':
      out.entries = (b.entries ?? []).map((v) => {
        const o = { platform: v.platform, id: (v.id ?? '').trim(), title: (v.title ?? '').trim() };
        if (v.author?.trim()) o.author = v.author.trim();
        if (hasText(v.featured)) o.featured = textOut(v.featured);
        return o;
      });
      break;
    case 'image':
      out.src = (b.src ?? '').trim();
      if (hasText(b.alt)) out.alt = textOut(b.alt);
      if (hasText(b.caption)) out.caption = textOut(b.caption);
      break;
    default:
      break;
  }
  return out;
}

/**
 * Un événement tel qu'il partirait, dans l'ordre des clés du fichier : c'est ce
 * que la savebar compare au disque, et ce que « Enregistrer » envoie.
 */
function eventOut(e) {
  const out = { slug: (e.slug ?? '').trim(), type: e.type, title: textOut(e.title) };
  if (hasText(e.summary)) out.summary = textOut(e.summary);
  if (e.organizer?.trim()) out.organizer = e.organizer.trim();
  if (e.cover?.trim()) out.cover = e.cover.trim();
  out.start = e.start ?? '';
  out.end = e.end ?? '';
  if (e.phases?.length)
    out.phases = e.phases.map((p) => ({ until: p.until ?? '', label: textOut(p.label) }));
  out.blocks = (e.blocks ?? []).map(blockOut);
  if (e.draft) out.draft = true;
  if (e.revealEarly) out.revealEarly = true;
  return out;
}

/** JSON à clés triées : l'ordre des clés ne fait pas un changement. */
const canon = (v) =>
  JSON.stringify(v, (_, x) =>
    x && typeof x === 'object' && !Array.isArray(x)
      ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b)))
      : x,
  );

const changed = (r) => !r.was || canon(eventOut(r.e)) !== canon(r.was);
/** Les événements qui ont bougé, plus ceux retirés de la liste. */
const pending = () =>
  rows.filter(changed).length + (was ? was.length - rows.filter((r) => r.was).length : 0);

/** Les textes d'un événement, dans l'ordre de la page — les OBJETS (la traduction écrit dedans). */
function allTexts(e) {
  const out = [(e.title ??= {}), (e.summary ??= {})];
  for (const p of e.phases ?? []) out.push((p.label ??= {}));
  for (const b of e.blocks ?? []) {
    if (b.kind !== 'cta' && b.kind !== 'image') out.push((b.title ??= {}));
    switch (b.kind) {
      case 'prose':
      case 'callout':
        out.push((b.text ??= {}));
        break;
      case 'list':
        out.push(...(b.items ??= []));
        break;
      case 'sections':
        for (const s of b.items ?? []) out.push((s.title ??= {}), (s.text ??= {}));
        break;
      case 'cta':
        out.push((b.label ??= {}), (b.note ??= {}));
        break;
      case 'videos':
        for (const v of b.entries ?? []) out.push((v.featured ??= {}));
        break;
      case 'image':
        out.push((b.alt ??= {}), (b.caption ??= {}));
        break;
      default:
        break;
    }
  }
  return out;
}
/** La photo des anglais : ce qui est « déjà traduit » au chargement. */
const baseline = () => {
  const late = lateIn(data.late);
  for (const r of rows)
    for (const t of allTexts(r.e)) at.set(t, late(t, def()) ? LATE : (t[def()] ?? ''));
};

// ------------------------------------------------------ le statut, les dates
/**
 * Le statut d'un événement à l'instant du SERVEUR (`data.now`), la règle du
 * site (`eventStatus` : fenêtre inclusive, une date illisible dégrade en
 * terminé) — recalculée ici pour les dates que la page retouche.
 */
function statusOf(e) {
  const start = Date.parse(e.start);
  const end = Date.parse(e.end);
  if (Number.isNaN(start) || Number.isNaN(end)) return 'ended';
  const now = Date.parse(data.now);
  if (now < start) return 'upcoming';
  return now <= end ? 'ongoing' : 'ended';
}
/** Un événement à venir sans « dévoiler avant le début » : la page n'en montre que la famille. */
const teased = (e) => statusOf(e) === 'upcoming' && !e.revealEarly;

function statusBadges(r) {
  const e = r.e;
  const [label, cls] = STATUS[statusOf(e)];
  return `<span class="badge ${cls}">${label}</span>${
    e.draft
      ? '<span class="badge warn" title="Jamais publié, quelle que soit la date">brouillon</span>'
      : ''
  }${
    !e.draft && teased(e)
      ? '<span class="badge off" title="À venir sans « dévoiler avant le début » : le site n’annonce que la famille et la date">teaser</span>'
      : ''
  }${changed(r) ? `<span class="badge edit">${r.was ? 'modifié' : 'nouveau'}</span>` : ''}${
    issues.some((i) => i.key === r.key)
      ? `<span class="badge ko" title="${esc(
          issues
            .filter((i) => i.key === r.key)
            .map((i) => i.message)
            .join(' ; '),
        )}">refusé</span>`
      : ''
  }`;
}

/** ISO ⇄ (jour, heure) en UTC — le jeu et le site raisonnent en UTC. */
const splitIso = (iso) => {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(iso ?? '');
  return m ? [m[1], m[2]] : ['', ''];
};
const joinIso = (day, time) => (day ? `${day}T${time || '00:00'}:00Z` : '');
/** La même date à l'heure de Paris, en clair : ce que Sevih lit à sa montre. */
function paris(iso) {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return '';
  const d = new Date(ms);
  const day = d.toLocaleDateString('fr-FR', {
    timeZone: 'Europe/Paris',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const time = d.toLocaleTimeString('fr-FR', {
    timeZone: 'Europe/Paris',
    hour: '2-digit',
    minute: '2-digit',
  });
  return `${day} ${time} à Paris`;
}

/** Un jour et une heure UTC, l'heure de Paris à côté : `path` est le champ ISO qu'ils composent. */
function whenHtml(path, iso, label) {
  const [day, time] = splitIso(iso);
  return `<div class="field ev-when" data-when="${esc(path)}"><span class="lbl">${esc(label)}</span>
    <span class="ev-when-in"><input type="date" class="w-date" data-path="${esc(path)}" data-part="day" value="${esc(day)}" aria-label="${esc(label)}, jour" /><input type="time" data-path="${esc(path)}" data-part="time" value="${esc(time)}" aria-label="${esc(label)}, heure" /><span class="lbl" data-paris>${esc(paris(iso))}</span></span>
  </div>`;
}

// ------------------------------------------------------ la liste
const nameOf = (e) => e.title?.[def()] || e.slug || '(sans titre)';
const fr = (iso) => splitIso(iso)[0].split('-').reverse().join('/') || 'sans date';

function renderList() {
  drawnBase = state.imgBase;
  const q = $('ev-q').value.trim().toLowerCase();
  const shown = rows.filter(
    (r) =>
      r === open ||
      !q ||
      [r.e.slug, ...Object.values(r.e.title ?? {})].join('\n').toLowerCase().includes(q),
  );
  $('ev-rows').innerHTML =
    shown
      .map(
        (r) =>
          `<button class="row-btn" type="button" data-open="${r.key}"${r === open ? ' aria-current="true"' : ''}>${
            r.e.cover
              ? `<img class="ev-cover" src="${esc(imgAt(r.e.cover))}" alt="" width="60" height="34" loading="lazy" />`
              : '<span class="ev-cover" aria-hidden="true"></span>'
          }<span class="row-txt"><span>${esc(nameOf(r.e))}</span><span class="lbl">${esc(data.labels.type[r.e.type] ?? r.e.type)}, ${esc(fr(r.e.start))}</span></span><span class="ev-badges">${statusBadges(r)}</span></button>`,
      )
      .join('') ||
    `<p class="empty">${rows.length ? 'Aucun événement ne correspond.' : 'Aucun événement.'}</p>`;
}
$('ev-q').oninput = renderList;

/** Un événement à l'écran. Les changements des autres restent en attente : la liste part entière. */
function choose(r) {
  if (r !== open) {
    open = r;
    render();
  }
  $('ev-split').classList.toggle('open', Boolean(r));
  writeHash();
}
$('ev-rows').onclick = (e) => {
  const el = e.target.closest('[data-open]');
  if (el) choose(rows.find((r) => String(r.key) === el.dataset.open) ?? null);
};
$('ev-back').onclick = () => $('ev-split').classList.remove('open');

/** « ＋ » : le squelette de l'admin (communautaire, brouillon, un paragraphe vide, du jour), ouvert. */
$('ev-add').onclick = () => {
  if (!data) return;
  const e = JSON.parse(JSON.stringify(data.skeleton.event));
  for (const t of allTexts(e)) at.set(t, '');
  for (const b of e.blocks) shownBlocks.add(b);
  const r = { key: ++seq, e, was: null };
  rows.push(r);
  choose(r);
  $('ev-panel').querySelector('[data-path="slug"]')?.focus();
};

/** Supprimer un événement : sur confirmation ; il quitte la liste, rien ne s'écrit avant « Enregistrer ». */
function remove(r) {
  if (
    !confirm(
      `Supprimer « ${nameOf(r.e)} » ? Il quitte la liste ; rien ne s’écrit avant « Enregistrer », qui retire alors sa page du site.`,
    )
  )
    return;
  rows = rows.filter((x) => x !== r);
  issues = issues.filter((i) => i.key !== r.key);
  choose(null);
}

// ------------------------------------------------------ l'en-tête, la savebar
function head() {
  if (!open) {
    $('ev-head').innerHTML = '<div class="empty">Choisir un événement dans la liste.</div>';
    return;
  }
  const { e } = open;
  $('ev-head').innerHTML = `<div class="sheet-head">
    <div class="sheet-id"><h2 data-title>${esc(nameOf(e))}</h2><div class="sheet-sub"><span class="ev-badges" data-status>${statusBadges(open)}</span></div></div>
    <div class="sheet-tools">${
      e.slug && open.was
        ? `<a class="btn ghost sm" href="${esc(data.siteBase)}/${esc(e.slug)}" target="_blank" rel="noopener" title="En ligne au plus 10 minutes après « Enregistrer »">Voir sur le site ↗</a>`
        : ''
    }<button class="btn ghost sm${tr.busy ? ' busy' : ''}" type="button" data-act="translate"${
      tr.busy ? ' disabled' : ''
    } title="Traduit les textes de l’événement dont l’anglais a changé (toutes les langues, réécrites) ou à qui il manque une langue (elle seule). À relire ; rien ne s’écrit avant « Enregistrer ».">Traduire</button>${langBar(others())}</div>
  </div><p class="ev-err" data-tr-error>${esc(tr.error)}</p><p class="ev-err" data-pv-error>${esc(pv.error)}</p>`;
}
$('ev-head').onclick = (e) => {
  if (e.target.closest('[data-act="translate"]')) translate();
};

function bar() {
  const n = pending();
  const no = issues.length;
  $('ev-count').innerHTML =
    `${n ? `<span class="badge edit">${plural(n, 'événement')} modifié${n > 1 ? 's' : ''}</span>` : ''}${
      no ? `<span class="badge ko">${no} refus</span>` : ''
    }`;
  // Pendant une traduction, enregistrer relirait le disque sous elle : elle serait perdue.
  $('ev-save').disabled = $('ev-reset').disabled = !n || tr.busy;
}

const refusedIn = (part) => issues.filter((i) => open && i.key === open.key && i.tab === part);
const refusedAt = (part, block, entry) =>
  refusedIn(part).filter((i) => i.block === block && i.entry === entry);
/** Une retouche dans une partie de la fiche lève ses refus : le disque les rejugera. */
const forgive = (part) => {
  issues = issues.filter((i) => !(open && i.key === open.key && i.tab === part));
};
/** La partie (celle des refus du serveur) d'un champ : `meta.title`, `slug`, `phases.0.until`… */
const partOf = (path) => (/^(phases|blocks)\./.exec(path) ?? [])[1] ?? 'meta';

// ------------------------------------------------------ les textes
/** Le refus d'un champ, sous lui ; vide, la ligne ne s'affiche pas. */
const errHtml = (list) => `<p class="ev-err">${esc(list.map((r) => r.message).join(' ; '))}</p>`;

/** Les liens markdown d'un aperçu, rendus en liens : `noteHtml` a déjà échappé le texte. */
const linkify = (html) =>
  html.replace(
    LINK_RE,
    (_, label, href) =>
      `<a href="${href}" target="_blank" rel="noopener noreferrer" class="ev-link">${label}</a>`,
  );
const segsOf = (key, lang) => pv.segs.get(`${lang} ${key}`) ?? [];
/** L'aperçu d'un texte : ses segments, tels que le site les rend, les liens compris. */
const pvBody = (key, lang) => linkify(noteHtml(viewEnv(), segsOf(key, lang)));
/** Un rendu qui ne dit rien de plus que le champ ; un lien, si. */
const bare = (key, lang) => {
  const segs = segsOf(key, lang);
  return plain(segs) && !segs.some((s) => /\]\(https?:/.test(s.s ?? ''));
};

/** L'état d'un texte, pour son étiquette. */
const markOf = (t) => ({ stale: stale(t), partial: partial(t), tally: tally(t) });

/**
 * Un texte localisé (`text-field.mjs`) : son rendu, l'anglais, ses refus, ses
 * traductions. `key` l'identifie au dessin (`texts`), `what` le nomme.
 */
function textHtml(key, text, { what, line = false, placeholder = '', bad = [] } = {}) {
  texts.set(key, text);
  return textField({
    esc,
    def: def(),
    others: others(),
    label: what,
    cls: bad.length ? 'ko' : '',
    attrs: `data-text="${esc(key)}"`,
    act: `data-act="translate-one" data-for="${esc(key)}"`,
    busy: tr.busy,
    ...markOf(text),
    area: (lang) => {
      const en = lang === def();
      const attrs = `data-key="${esc(key)}" data-lang="${esc(lang)}" aria-label="${esc(what)}, ${en ? 'en anglais' : esc(lang)}" placeholder="${esc(en ? placeholder : (text[def()] ?? ''))}"${en && bad.length ? ' class="refused"' : ''}`;
      return line
        ? `<input ${attrs} value="${esc(text[lang] ?? '')}" autocomplete="off" />`
        : `<textarea rows="2" data-inline ${attrs}>\n${esc(text[lang] ?? '')}</textarea>`;
    },
    render: (lang) =>
      `<p class="pv-note render${bare(key, lang) ? ' plain' : ''}" data-pv="${esc(key)}" data-pv-lang="${esc(lang)}">${pvBody(key, lang)}</p>`,
    after: errHtml(bad),
  });
}

/** Les boutons ↑ ↓ ✕ d'une entrée ordonnée (`act` : `block`, `entry`, `phase`). */
const moveHtml = (act, i, count, what) =>
  `<span class="ev-moves"><button class="btn icon" type="button" data-act="up-${act}" data-i="${i}" ${i === 0 ? 'disabled' : ''} title="Monter" aria-label="Monter ${esc(what)}">↑</button><button class="btn icon" type="button" data-act="down-${act}" data-i="${i}" ${i === count - 1 ? 'disabled' : ''} title="Descendre" aria-label="Descendre ${esc(what)}">↓</button><button class="btn icon" type="button" data-act="del-${act}" data-i="${i}" title="Retirer" aria-label="Retirer ${esc(what)}">✕</button></span>`;

// ------------------------------------------------------ ce qu'il est
let moreOpen = false; // « Organisateur et image », déplié
function metaHtml() {
  const e = open.e;
  return `<div class="ev-part" data-part="meta">
    ${errHtml(refusedIn('meta'))}
    <div class="form">
      <div class="field"><label for="ev-slug">Adresse (/event/…)</label><input id="ev-slug" class="w-search mono" data-path="slug" value="${esc(e.slug ?? '')}" placeholder="2026-04-tournoi" autocomplete="off" spellcheck="false" /></div>
      <div class="field"><label for="ev-type">Famille</label><select id="ev-type" data-path="type">${data.types
        .map(
          (t) =>
            `<option value="${esc(t)}"${t === e.type ? ' selected' : ''}>${esc(data.labels.type[t] ?? t)}</option>`,
        )
        .join('')}</select></div>
      ${whenHtml('start', e.start, 'Début (UTC)')}
      ${whenHtml('end', e.end, 'Fin (UTC)')}
    </div>
    <div class="form">
      <label class="check" title="Jamais publié, quelle que soit la date"><input type="checkbox" data-path="draft"${e.draft ? ' checked' : ''} /> Brouillon</label>
      <label class="check" title="Sinon, le site n’annonce que sa famille et sa date jusqu’au début"><input type="checkbox" data-path="revealEarly"${e.revealEarly ? ' checked' : ''} /> Dévoiler avant le début</label>
    </div>
    ${textHtml('meta.title', (e.title ??= {}), { what: 'Titre', line: true })}
    ${textHtml('meta.summary', (e.summary ??= {}), { what: 'Résumé' })}
    <details class="more" id="ev-more"${moreOpen ? ' open' : ''}>
      <summary>Organisateur et image</summary>
      <div class="form">
        <div class="field"><label for="ev-organizer">Organisateur</label><input id="ev-organizer" class="w-search" data-path="organizer" value="${esc(e.organizer ?? '')}" placeholder="Outerpedia / EvaMains" autocomplete="off" /></div>
        <div class="field grow"><label for="ev-cover">Image de couverture</label><input id="ev-cover" class="w-url mono" data-path="cover" value="${esc(e.cover ?? '')}" placeholder="/images/events/${esc(e.slug || '<slug>')}/cover.webp" autocomplete="off" spellcheck="false" /></div>
      </div>
      <div class="ev-img" data-img-for="cover">${e.cover ? `<img src="${esc(imgAt(e.cover))}" alt="" aria-hidden="true" loading="lazy" />` : ''}</div>
    </details>
  </div>`;
}

// ------------------------------------------------------ « Calendrier »
function phasesHtml() {
  const phases = (open.e.phases ??= []);
  return `<div class="ev-part" data-part="phases">
    <div class="ev-title"><h2>Calendrier</h2><button class="btn ghost" type="button" data-act="add-phase" title="Une ouverture, une clôture, un dépouillement… Le bloc « Calendrier » les montre.">＋ Jalon</button></div>
    ${errHtml(refusedIn('phases').filter((r) => r.entry === undefined))}
    ${
      phases
        .map(
          (p, i) => `<div class="ev-entry" data-i="${i}">
      <div class="ev-entry-head">${whenHtml(`phases.${i}.until`, p.until, 'Date (UTC)')}${moveHtml('phase', i, phases.length, `le jalon ${i + 1}`)}</div>
      ${textHtml(`phases.${i}.label`, (p.label ??= {}), { what: `Jalon ${i + 1}`, line: true, bad: refusedAt('phases', undefined, i) })}
    </div>`,
        )
        .join('') || '<p class="empty">Aucun jalon.</p>'
    }
  </div>`;
}

// ------------------------------------------------------ « Contenu »
/** Les champs d'un bloc selon son genre, sous son titre. */
function blockBody(b, i) {
  const k = `blocks.${i}`;
  const bad = (entry) => refusedAt('blocks', i, entry);
  const entries = (list, what, label, inner) =>
    `${list
      .map(
        (x, j) =>
          `<div class="ev-entry" data-i="${j}"><div class="ev-entry-head"><span class="lbl">${what} ${j + 1}</span>${moveHtml('entry', j, list.length, `${what} ${j + 1}`)}</div>${inner(x, j)}</div>`,
      )
      .join(
        '',
      )}<div><button class="btn ghost sm" type="button" data-act="add-entry" data-i="${i}">＋ ${label}</button></div>`;
  switch (b.kind) {
    case 'prose':
    case 'callout':
      return textHtml(`${k}.text`, (b.text ??= {}), {
        what: 'Texte',
        placeholder: 'Les liens : [libellé](https://…)',
        bad: bad(undefined),
      });
    case 'list':
      return entries((b.items ??= []), 'Puce', 'Puce', (item, j) =>
        textHtml(`${k}.items.${j}`, item, { what: 'Texte', bad: bad(j) }),
      );
    case 'sections':
      return entries(
        (b.items ??= []),
        'Sous-section',
        'Sous-section',
        (s, j) =>
          textHtml(`${k}.items.${j}.title`, (s.title ??= {}), {
            what: 'Sous-titre',
            line: true,
            bad: bad(j),
          }) + textHtml(`${k}.items.${j}.text`, (s.text ??= {}), { what: 'Texte' }),
      );
    case 'timeline':
      return '';
    case 'cta':
      return `${textHtml(`${k}.label`, (b.label ??= {}), { what: 'Texte du bouton', line: true, bad: bad(undefined) })}
        <div class="form"><div class="field grow"><label>Adresse<input class="w-url mono" data-path="${k}.href" value="${esc(b.href ?? '')}" placeholder="https://forms.gle/…" autocomplete="off" spellcheck="false" /></label></div></div>
        ${textHtml(`${k}.note`, (b.note ??= {}), { what: 'Note sous le bouton (facultative)', line: true })}`;
    case 'videos':
      return entries(
        (b.entries ??= []),
        'Vidéo',
        'Vidéo',
        (v, j) => `<div class="form">
          <div class="field"><label>Plateforme<select data-path="${k}.entries.${j}.platform">${data.platforms.map((p) => `<option value="${esc(p)}"${p === v.platform ? ' selected' : ''}>${esc(p)}</option>`).join('')}</select></label></div>
          <div class="field"><label>Identifiant<input class="w-text mono" data-path="${k}.entries.${j}.id" value="${esc(v.id ?? '')}" placeholder="dQw4w9WgXcQ" autocomplete="off" spellcheck="false" /></label></div>
          <div class="field grow"><label>Titre, non traduit<input class="w-search" data-path="${k}.entries.${j}.title" value="${esc(v.title ?? '')}" autocomplete="off" /></label></div>
          <div class="field"><label>Auteur (facultatif)<input class="w-text" data-path="${k}.entries.${j}.author" value="${esc(v.author ?? '')}" autocomplete="off" /></label></div>
        </div>
        ${textHtml(`${k}.entries.${j}.featured`, (v.featured ??= {}), { what: 'Mise en avant (facultative)', line: true, placeholder: '1st place', bad: bad(j) })}`,
      );
    case 'image':
      return `<div class="form"><div class="field grow"><label>Image<input class="w-url mono" data-path="${k}.src" value="${esc(b.src ?? '')}" placeholder="/images/events/<slug>/visuel.webp" autocomplete="off" spellcheck="false" /></label></div></div>
        <div class="ev-img" data-img-for="${k}.src">${b.src ? `<img src="${esc(imgAt(b.src))}" alt="" aria-hidden="true" loading="lazy" />` : ''}</div>
        ${errHtml(bad(undefined))}
        ${textHtml(`${k}.alt`, (b.alt ??= {}), { what: 'Description de l’image (facultative)', line: true })}
        ${textHtml(`${k}.caption`, (b.caption ??= {}), { what: 'Légende (facultative)', line: true })}`;
    default:
      return `<p class="ev-err">Genre de bloc inconnu : ${esc(b.kind)}.</p>`;
  }
}

/** Ce que dit un bloc replié : son titre, sinon le début de ce qu'il porte. */
function gist(b, i) {
  const k = `blocks.${i}`;
  const [key] = [
    ['title', b.title],
    ['text', b.text],
    ['label', b.label],
    ['caption', b.caption],
    ['items.0', b.kind === 'list' ? b.items?.[0] : null],
    ['items.0.title', b.kind === 'sections' ? b.items?.[0]?.title : null],
  ].find(([, t]) => en(t)) ?? [''];
  if (key)
    return `<span class="ev-gist pv-note" data-pv="${k}.${key}" data-pv-lang="${esc(def())}">${pvBody(`${k}.${key}`, def())}</span>`;
  const n = b.entries?.length;
  return `<span class="ev-gist lbl">${esc(n ? plural(n, 'vidéo') : (b.src ?? ''))}</span>`;
}

function blocksHtml() {
  const blocks = (open.e.blocks ??= []);
  const titled = (b) => b.kind !== 'cta' && b.kind !== 'image';
  return `<div class="ev-part" data-part="blocks">
    <div class="ev-title"><h2>Contenu</h2>${popHtml(
      esc,
      '＋ Bloc',
      data.kinds.map((kind) => ({
        label: data.labels.block[kind] ?? kind,
        attrs: `data-act="add-block" data-kind="${esc(kind)}"`,
      })),
      'right',
    )}</div>
    ${errHtml(refusedIn('blocks').filter((r) => r.block === undefined))}
    ${blocks
      .map((b, i) => {
        const ko = refusedIn('blocks').some((r) => r.block === i);
        return `<details class="ev-block${ko ? ' ko' : ''}" data-block="${i}"${ko || shownBlocks.has(b) ? ' open' : ''}>
        <summary><span class="badge off">${esc(data.labels.block[b.kind] ?? b.kind)}</span>${gist(b, i)}${moveHtml('block', i, blocks.length, `le bloc ${i + 1}`)}</summary>
        <div class="ev-body">
          ${titled(b) ? textHtml(`blocks.${i}.title`, (b.title ??= {}), { what: 'Titre (facultatif)', line: true }) : ''}
          ${blockBody(b, i)}
        </div>
      </details>`;
      })
      .join('')}
    ${blocks.length ? '' : '<p class="empty">Il faut au moins un bloc.</p>'}
  </div>`;
}

// ------------------------------------------------------ le dessin
const growAll = (root) => root.querySelectorAll('textarea[data-key]').forEach(grow);

/** La liste et la fiche, redessinées en entier. */
function render() {
  if (!data) return;
  const panel = $('ev-panel');
  texts.clear();
  panel.innerHTML = open
    ? `${metaHtml()}${phasesHtml()}${blocksHtml()}<div><button class="btn danger" type="button" data-act="delete">Supprimer l’événement</button></div>`
    : '';
  growAll(panel);
  renderList();
  head();
  bar();
  pvAsk();
}

/** Ce qui suit une saisie SANS redessiner : les états, la liste, l'en-tête, et les refus de `part` levés. */
function marks(part) {
  forgive(part);
  const panel = $('ev-panel');
  for (const el of panel.querySelectorAll('[data-text]')) {
    const t = texts.get(el.dataset.text);
    if (t) markField(el, markOf(t));
  }
  const at = panel.querySelector(`[data-part="${part}"]`);
  for (const el of at.querySelectorAll('.ko')) el.classList.remove('ko');
  for (const el of at.querySelectorAll('.refused')) el.classList.remove('refused');
  for (const el of at.querySelectorAll('.ev-err')) el.textContent = '';
  $('ev-head').querySelector('[data-title]').textContent = nameOf(open.e);
  $('ev-head').querySelector('[data-status]').innerHTML = statusBadges(open);
  renderList();
  bar();
}

// ------------------------------------------------------ l'aperçu
/** L'aperçu des textes en place : son atténuation, et `redraw` son contenu, dans une langue. */
function pvPaint(lang, redraw) {
  for (const el of $('ev-panel').querySelectorAll('[data-pv]')) {
    if (el.dataset.pvLang !== lang) continue;
    el.classList.toggle('busy', pvOf(lang).busy);
    if (!redraw) continue;
    el.innerHTML = pvBody(el.dataset.pv, lang);
    if (el.classList.contains('render')) el.classList.toggle('plain', bare(el.dataset.pv, lang));
  }
  const err = $('ev-head').querySelector('[data-pv-error]');
  if (err) err.textContent = pv.error;
}

/**
 * Demande l'aperçu de TOUS les textes de la fiche, dans une langue. Pendant la
 * requête le rendu précédent reste, atténué ; une réponse arrivée après une requête
 * plus récente est ignorée ; un refus se retente au prochain changement.
 */
async function pvFetch(lang) {
  if (!open) return;
  const all = [...texts].map(([key, t]) => [key, t[lang] ?? '']);
  const shown = all.filter(([, t]) => t.trim());
  const mine = pvOf(lang);
  const body = JSON.stringify({ texts: shown.map(([, t]) => t), lang });
  const sent = `${all.map(([k]) => k).join()} ${body}`;
  if (sent === mine.sent) return;
  mine.sent = sent;
  const n = ++mine.seq;
  for (const [k, t] of all) if (!t.trim()) pv.segs.delete(`${lang} ${k}`);
  if (!shown.length) return pvPaint(lang, true);
  mine.busy = true;
  pvPaint(lang, false);
  let error = '';
  try {
    const res = await fetch('/api/events/preview', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
    });
    const r = await res.json();
    if (n !== mine.seq) return;
    if (!res.ok || !r.segments) throw new Error(r.error ?? r.log?.[0] ?? `réponse ${res.status}`);
    shown.forEach(([k], i) => pv.segs.set(`${lang} ${k}`, r.segments[i] ?? []));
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
  if (!open) return;
  pvFetch(def());
  if (others().includes(openLang())) pvFetch(openLang());
};
function pvAsk(delay = 0) {
  clearTimeout(pv.timer);
  if (delay) pv.timer = setTimeout(pvAll, delay);
  else pvAll();
}
document.addEventListener('quick:langs', () => {
  if (!open || $('tab-events').hidden) return;
  growAll($('ev-panel'));
  pvAll();
});

// ------------------------------------------------------ la saisie
/** Écrit `path` (`blocks.2.entries.0.id`) dans l'événement ouvert. */
function setAt(root, path, value) {
  const keys = path.split('.');
  const last = keys.pop();
  const o = keys.reduce((x, k) => x[k], root);
  if (value === undefined) delete o[last];
  else o[last] = value;
}

$('ev-panel').oninput = (e) => {
  if (!open) return;
  const field = e.target.closest('[data-key]');
  if (field) {
    const { key, lang } = field.dataset;
    const t = texts.get(key);
    if (!t) return;
    if (field.value || lang === def()) t[lang] = field.value;
    else delete t[lang];
    if (field.tagName === 'TEXTAREA') grow(field);
    // Une traduction pas encore écrite montre l'anglais qu'elle remplacera.
    if (lang === def())
      for (const other of field.closest('[data-text]').querySelectorAll('.tr [data-key]'))
        other.placeholder = field.value;
    marks(partOf(key));
    return pvAsk(PV_DELAY);
  }
  const el = e.target.closest('[data-path]');
  if (!el || el.type === 'checkbox' || el.tagName === 'SELECT') return;
  const { path, part } = el.dataset;
  if (part) {
    // Un jour ou une heure : l'ISO se recompose, l'heure de Paris suit.
    // Les DEUX champs se relisent à l'écran : retapé, un jour passe par le vide
    // (« 0 » de « 06 »), l'ISO devient '' et ne porte plus l'heure affichée.
    const when = el.closest('.ev-when');
    const shown = (name) => when.querySelector(`[data-part="${name}"]`).value;
    const iso = joinIso(shown('day'), shown('time'));
    setAt(open.e, path, iso);
    when.querySelector('[data-paris]').textContent = paris(iso);
  } else setAt(open.e, path, el.value);
  const img = $('ev-panel').querySelector(`[data-img-for="${path}"]`);
  if (img)
    img.innerHTML = el.value.trim()
      ? `<img src="${esc(imgAt(el.value.trim()))}" alt="" aria-hidden="true" loading="lazy" />`
      : '';
  marks(partOf(path));
};
$('ev-panel').onchange = (e) => {
  if (!open) return;
  const el = e.target.closest('select[data-path], input[type="checkbox"][data-path]');
  if (!el) return;
  setAt(open.e, el.dataset.path, el.type === 'checkbox' ? el.checked || undefined : el.value);
  marks(partOf(el.dataset.path));
};
// Un bloc déplié le reste au prochain dessin ; ses textarea prennent leur hauteur.
$('ev-panel').addEventListener(
  'toggle',
  (e) => {
    if (!open) return;
    if (e.target.id === 'ev-more') moreOpen = e.target.open;
    const b = open.e.blocks[Number(e.target.dataset?.block ?? -1)];
    if (b) shownBlocks[e.target.open ? 'add' : 'delete'](b);
    if (e.target.open) growAll(e.target);
  },
  true,
);

/** Échange `list[i]` et son voisin dans la direction `dir` ; rien aux extrémités. */
function move(list, i, dir) {
  const j = i + dir;
  if (j < 0 || j >= list.length) return false;
  [list[i], list[j]] = [list[j], list[i]];
  return true;
}

$('ev-panel').onclick = (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || !open) return;
  const { act } = el.dataset;
  if (el.closest('summary')) e.preventDefault(); // ↑ ↓ ✕ d'un bloc ne le déplient pas
  const i = Number(el.dataset.i ?? -1);
  const ev = open.e;
  const redo = (focus) => {
    forgive(act.endsWith('-phase') ? 'phases' : 'blocks');
    render();
    if (focus) $('ev-panel').querySelector(focus)?.focus();
  };
  // Une entrée d'un bloc : le bloc est l'ancêtre `[data-block]`, l'entrée `data-i`.
  const blockOf = () => ev.blocks[Number(el.closest('[data-block]')?.dataset.block ?? -1)];
  const entriesOf = (b) => (b.kind === 'videos' ? b.entries : b.items);
  switch (act) {
    case 'translate-one':
      return translate(texts.get(el.dataset.for));
    case 'delete':
      return remove(open);
    case 'add-phase':
      (ev.phases ??= []).push({ until: '', label: {} });
      at.set(ev.phases[ev.phases.length - 1].label, '');
      return redo(`[data-when="phases.${ev.phases.length - 1}.until"] [data-part="day"]`);
    case 'up-phase':
    case 'down-phase':
      if (move(ev.phases, i, act === 'up-phase' ? -1 : 1)) redo();
      return;
    case 'del-phase':
      ev.phases.splice(i, 1);
      return redo();
    case 'add-block': {
      const b = JSON.parse(JSON.stringify(data.skeleton.block[el.dataset.kind]));
      ev.blocks.push(b);
      shownBlocks.add(b);
      for (const t of allTexts({ blocks: [b] })) at.set(t, '');
      return redo(`[data-block="${ev.blocks.length - 1}"] [data-key][data-lang="${def()}"]`);
    }
    case 'up-block':
    case 'down-block':
      if (move(ev.blocks, i, act === 'up-block' ? -1 : 1)) redo();
      return;
    case 'del-block':
      ev.blocks.splice(i, 1);
      return redo();
    case 'add-entry': {
      const b = ev.blocks[i];
      const fresh = JSON.parse(JSON.stringify(entriesOf(data.skeleton.block[b.kind])[0]));
      entriesOf(b).push(fresh);
      // Ses textes neufs : « déjà traduits » de rien, comme au chargement.
      const born =
        b.kind === 'list'
          ? [fresh]
          : b.kind === 'sections'
            ? [fresh.title, fresh.text]
            : [(fresh.featured ??= {})];
      for (const t of born) at.set(t, '');
      return redo(`[data-block="${i}"] .ev-entry:last-of-type [data-key][data-lang="${def()}"]`);
    }
    case 'up-entry':
    case 'down-entry':
      if (move(entriesOf(blockOf()), i, act === 'up-entry' ? -1 : 1)) redo();
      return;
    case 'del-entry':
      entriesOf(blockOf()).splice(i, 1);
      return redo();
    default:
      return;
  }
};

/**
 * « Traduire » : ce texte (`only`), ou ceux de la fiche qu'il FAUT traduire
 * — l'anglais a bougé depuis le chargement ou la dernière traduction (leurs
 * langues sont alors toutes réécrites : l'anglais fait foi), ou une langue
 * manque (elle seule est posée, les autres restent) —, d'un seul appel
 * (`POST /api/translate`). Rien ne part au disque avant « Enregistrer ».
 */
async function translate(only) {
  if (tr.busy || !open) return;
  const todo = [];
  for (const t of only ? [only] : texts.values())
    if (stale(t) || partial(t)) todo.push({ text: t, en: t[def()], all: stale(t) });
  if (!todo.length) return log(['Rien à traduire : les textes anglais sont déjà traduits.'], true);
  tr = { busy: true, error: '' };
  for (const el of $('tab-events').querySelectorAll('[data-act^="translate"]')) {
    el.disabled = true;
    if (el.dataset.act === 'translate') el.classList.add('busy');
  }
  bar();
  log([], undefined, `traduction de ${plural(todo.length, 'texte')}`);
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
      const out = r.results[i] ?? {};
      const got = Object.keys(out).filter(
        (l) => others().includes(l) && out[l]?.trim() && (x.all || !x.text[l]?.trim()),
      );
      if (!got.length) return;
      for (const l of got) x.text[l] = out[l].trim();
      // Une langue refusée garde sa vieille traduction : le texte reste « à retraduire ».
      const kept = x.all ? refusedLangs(others(), out, x.text) : [];
      if (kept.length) lost.push(...kept);
      else at.set(x.text, x.en);
      filled += got.length;
    });
    if (filled) for (const part of ['meta', 'phases', 'blocks']) forgive(part);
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
    render();
    // Ce qui vient d'être traduit se montre : c'est à relire.
    if (filled) showLang(openLang() || others()[0]);
  }
}

// ------------------------------------------------------ le disque
/** L'adresse dit l'événement ouvert : recharger y revient (`/<onglet>` : pour un lien ou le banc, pas écrit). */
const writeHash = () =>
  history.replaceState(
    null,
    '',
    open?.e.slug ? `#events/${encodeURIComponent(open.e.slug)}` : '#events',
  );

/**
 * La liste relue du disque : c'est elle qui fait foi, la saisie en attente est
 * abandonnée. `reopen` : le slug à rouvrir (après un enregistrement, l'événement
 * qu'on éditait) — absent du disque, retour à la liste. `idle` : relecture d'office.
 */
async function load(reopen, idle = false) {
  const s = await getJson('/api/events/state');
  // Une relecture d'office cède à une saisie (ou une traduction) commencée pendant elle.
  if (idle && (pending() || tr.busy)) return;
  if (!s.events || !s.langs || !s.skeleton)
    throw new Error('quick lancé avant ce code : Ctrl-C puis `pnpm quick`');
  staleNote($('ev-bar'));
  data = s;
  was = JSON.parse(JSON.stringify(s.events));
  rows = s.events.map((e, i) => ({ key: ++seq, e, was: was[i] }));
  pv.segs.clear();
  for (const p of pv.of.values()) p.sent = '';
  tr = { busy: tr.busy, error: '' };
  baseline();
  const slug = wanted ?? reopen;
  const before = open;
  open = slug === undefined ? null : (rows.find((r) => r.e.slug === slug) ?? null);
  // Le même événement, relu : ses blocs dépliés le restent.
  if (open && before?.e.slug?.trim() === slug)
    open.e.blocks?.forEach((b, i) => {
      if (before.e.blocks[i] && shownBlocks.has(before.e.blocks[i])) shownBlocks.add(b);
    });
  if (wanted && open) $('ev-split').classList.add('open');
  if (!open) $('ev-split').classList.remove('open');
  wanted = null;
  render();
  if (!$('tab-events').hidden) writeHash();
}
const reload = (reopen, idle) =>
  load(reopen, idle).catch((e) => log([`Événements illisibles : ${e}`], false));

$('ev-reset').onclick = () => {
  if (!canDiscard(pending())) return;
  issues = [];
  reload(open?.e.slug);
};

/**
 * « Enregistrer » : la liste ENTIÈRE et ce que la page avait chargé (`was`),
 * pour le fichier, R2 et UN commit `chore(events): <slug>` ; puis le disque
 * relu, l'événement ouvert rouvert par son slug. Un refus SITUÉ garde la
 * saisie : le message sous le champ, le badge « refusé »
 * dans la liste. `stale` (le disque avait changé) la garde aussi :
 * recharger, et la perdre, est un choix (`staleNote`).
 */
$('ev-save').onclick = async () => {
  if (!pending() || tr.busy) return;
  const sent = rows.map((r) => eventOut(r.e));
  const keys = rows.map((r) => r.key);
  const reopen = open?.e.slug?.trim() || undefined;
  $('ev-save').disabled = $('ev-reset').disabled = true;
  $('ev-save').classList.add('busy');
  const release = hold('events');
  staleNote($('ev-bar'));
  log([], undefined, 'envoi des événements au serveur');
  try {
    const r = await post('/api/events', { list: sent, was });
    issues = (r.issues ?? []).map((i) => ({
      ...i,
      key: i.index === null || i.index === undefined ? null : (keys[i.index] ?? null),
    }));
    if (r.written) await load(reopen);
    else if (r.stale)
      staleNote($('ev-bar'), {
        copy: () => rows.filter(changed).map((x) => eventOut(x.e)),
        reload: () => {
          issues = [];
          reload(open?.e.slug);
        },
      });
  } catch (e) {
    log([`Enregistrement interrompu : ${e}`], false);
  } finally {
    $('ev-save').classList.remove('busy');
    release();
    render();
  }
};

/** Quitter l'onglet avec des changements en attente : sur confirmation. */
function leave() {
  const n = pending();
  return (
    !n ||
    confirm(
      `${plural(n, 'événement')} modifié${n > 1 ? 's' : ''}, pas encore enregistré${n > 1 ? 's' : ''}. Quitter l’onglet ? ${n > 1 ? 'Ils restent' : 'Il reste'} en attente tant que la page n’est pas rechargée.`,
    )
  );
}

/** L'événement que l'adresse demande : `#events/<slug>`. */
const slugIn = () => {
  const [, slug] = /^#events\/([^/]+)/.exec(location.hash) ?? [];
  return slug ? decodeURIComponent(slug) : null;
};

sections.register('events', {
  init: () => {
    // `lib.js` ne connaît que `#events` : c'est le clic sur l'écran qui l'ouvre.
    wanted = slugIn();
    if (wanted) document.querySelector('#tabs [data-tab="events"]')?.click();
    stateLoaded.then(() => {
      // Les covers sont sous `imgBase`, connu avec `/api/state` : redessinées si
      // l'état en annonce une autre.
      if (data && state.imgBase !== drawnBase) render();
    });
    return reload();
  },
  // Chaque venue à l'écran : la liste relue (les statuts bougent avec l'heure), s'il n'y a rien en attente.
  open: () => {
    if (!data) return undefined; // l'événement de l'adresse arrive
    const slug = slugIn();
    const asked = slug && slug !== open?.e.slug && rows.find((r) => r.e.slug === slug);
    if (asked) choose(asked);
    if (!pending() && !tr.busy) return reload(open?.e.slug, true);
    writeHash();
    return undefined;
  },
  dirty: () => (data ? pending() : 0),
  canLeave: leave,
});
