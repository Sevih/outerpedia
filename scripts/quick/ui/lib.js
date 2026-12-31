/**
 * quick/ui/lib — ce que les sections de la page ont en commun : les helpers
 * (`$`, `esc`, `log`, `post`), l'état de `/api/state`, le bouton « Pousser » de
 * l'en-tête (`gitBar`), le menu latéral (`menu.mjs`), ses pastilles
 * (`/api/badges`) et le registre des sections avec la bascule.
 *
 * UNE SECTION = UN ONGLET, dans ses fichiers : `tabs/<nom>.html` (son markup,
 * posé dans la page par `ui-serve.ts`), `tabs/<nom>.css` (son style) et
 * `tabs/<nom>.js` (un module que `index.html` importe). Les sections ne se
 * connaissent pas : chacune s'inscrit ici (`sections.register`) et dit ce que la
 * page doit savoir d'elle — comment se charger, quoi faire quand elle vient à
 * l'écran, si elle a du travail en attente, si on peut la quitter. Ajouter une
 * section : une entrée dans `menu.mjs`, ses trois fichiers, son marqueur et ses
 * deux lignes dans `index.html`.
 *
 * Servi tel quel par `GET /ui/…` (`no-store`) : du JavaScript nu, sans build —
 * éditer et rafraîchir suffit.
 */

import { effectTile } from './gear-view.mjs';
import { heroTile } from './hero-tile.mjs';
import { installLangs } from './langs.mjs';
import { installPops } from './pop.mjs';
import { GROUPS, screenOf } from './menu.mjs';
import { installPalette } from './palette.mjs';

export { GROUPS };

export const $ = (id) => document.getElementById(id);

/**
 * `/api/state`, demandé une fois au démarrage (`sections.start`) : codes promo,
 * catalogue des récompenses, langues des 4-comics et plafond d'un envoi, ce
 * que `.env.local` permet, le port, la base des images et l'état de git. Les sections qui en dépendent attendent `stateLoaded`.
 */
export const state = {
  coupons: [],
  rewards: [],
  langs: [],
  imgBase: 'https://img.outerpedia.com',
};
let loaded;
export const stateLoaded = new Promise((resolve) => (loaded = resolve));

/** Une pastille de service : prête ou absente, et pourquoi, au survol. */
const service = (id, ok, yes, no) => {
  const pill = $(id);
  pill.classList.toggle('ok', ok);
  pill.title = ok ? yes : no;
  pill.querySelector('.dot').className = ok ? 'dot ok' : 'dot';
};

const plural = (n) => `${n} commit${n > 1 ? 's' : ''}`;

/** Ce qui manque à ce poste (`loadState`), dit au pied du menu ; `null` : pas encore lu. */
let missing = null;

/** Le pied du menu : ce qui cloche se lit sans ouvrir le menu du poste. */
function sayHost() {
  const late = lastGit?.ahead !== null && lastGit?.behind > 0;
  const say = lastGit?.bench
    ? 'Quick de banc'
    : late
      ? `${plural(lastGit.behind)} de retard sur origin`
      : missing === null
        ? 'Lecture…'
        : missing.length
          ? `${missing.join(', ')} : absent`
          : 'Services connectés';
  $('host-say').textContent = say;
  $('host-say').title = say;
  $('host-dot').className =
    `dot ${late || missing?.length ? 'warn' : missing === null ? '' : 'ok'}`;
}

/** Le dernier état de git posé : « Pousser » y revient si sa réponse se perd. */
let lastGit = null;

/**
 * Le bouton « Pousser » de l'en-tête, d'après `{ branch, ahead, behind }`
 * (`gitState` côté serveur) : le compte des commits en attente, éteint à zéro.
 * Les enregistrements ne font que committer ; lui seul pousse, et lance la CI.
 *
 * `behind` est ce que le dépôt sait sans `git fetch` : s'il y a du retard, le
 * push sera refusé — le bouton le dit (badge ambre, `title`) sans s'éteindre,
 * le refus du journal donnant la marche à suivre. `ahead` à `null` : la branche
 * n'a pas d'amont, rien ne peut partir d'ici.
 */
/** Le titre de « Pousser » et de « commit des données » sur un quick de banc (cf. `bench.ts`). */
export const BENCH_TITLE =
  'Quick de banc (QUICK_BENCH=1) : on ne pousse ni ne committe les données d’ici — la coordination le fait depuis le dépôt principal';

export const gitBar = (git) => {
  lastGit = git;
  const btn = $('push');
  const count = $('push-count');
  const none = git.ahead === null;
  const late = !none && git.behind > 0;
  count.textContent = git.bench ? 'banc' : none ? 'pas d’amont' : String(git.ahead);
  count.classList.toggle('warn', late);
  // Quick de banc (`QUICK_BENCH=1`) : rien ne part d'ici, le serveur refuse de toute façon.
  btn.disabled = Boolean(git.bench) || !git.ahead;
  btn.title = git.bench
    ? BENCH_TITLE
    : none
      ? `La branche ${git.branch} n’a pas d’amont : rien à pousser d’ici`
      : late
        ? `${plural(git.behind)} sur origin que tu n’as pas : \`git pull --rebase\` d’abord`
        : git.ahead
          ? `${plural(git.ahead)} à pousser sur ${git.branch} — lance la CI`
          : 'Rien à pousser';
  $('host-git').textContent = `${git.branch ?? ''}${
    none ? '' : `, ${git.ahead} à pousser, ${git.behind} de retard`
  }`;
  sayHost();
};

/** Le dernier `x-quick-machine` posé, tel que reçu. */
let machineSeen = null;

/**
 * Le poste qui a répondu (`machine.ts`) : son nom à la place du titre, sa
 * couleur, le titre de l'onglet. Sans l'en-tête (un 502 de Caddy, un quick lancé
 * avant ce code) ou s'il est illisible, rien ne bouge : ce témoin ne fait jamais
 * échouer l'appel qui le porte.
 */
function sawMachine(res) {
  const raw = res.headers?.get('x-quick-machine');
  if (!raw || raw === machineSeen) return;
  machineSeen = raw;
  let machine;
  try {
    machine = JSON.parse(decodeURIComponent(raw));
  } catch {
    return;
  }
  if (typeof machine?.name !== 'string') return;
  const { name, host, rank } = machine;
  const brand = $('machine');
  $('machine-name').textContent = name;
  brand.querySelector('.logo').textContent = name.slice(0, 1).toUpperCase();
  brand.title = `quick tourne sur ${name === host ? name : `${name} (${host})`} : c’est dans son dépôt que les enregistrements committent`;
  if (rank === null) delete brand.dataset.rank;
  else brand.dataset.rank = rank;
  document.title = `${name} · quick`;
}

/**
 * LE point de passage : le `fetch` de la page, enveloppé au démarrage, montre
 * chaque réponse à `sawMachine` — la bascule de Caddy peut changer de poste sans
 * rechargement. Les sections appellent `fetch` comme d'habitude.
 *
 * Il joint aussi à chaque envoi le poste qui a SERVI la page : si un autre
 * répond, le serveur refuse avant d'écrire (`movedRefusal`, `machine.ts`).
 */
function watchMachine() {
  const plain = globalThis.fetch;
  const from = document.querySelector('meta[name="quick-host"]')?.content;
  globalThis.fetch = async (path, init) => {
    let sent = init;
    if (from && init?.method && init.method !== 'GET') {
      const headers = new Headers(init.headers);
      headers.set('x-quick-page', from);
      sent = { ...init, headers };
    }
    const res = await (sent ? plain(path, sent) : plain(path));
    sawMachine(res);
    return res;
  };
}

let gitReading = null; // la relecture de `/api/git` en cours : une seule à la fois

/**
 * Relit `GET /api/git` (sans réseau, sans attendre R2) et repose « Pousser » :
 * au retour sur la page — un commit ou un `git pull --rebase` au terminal
 * entre-temps — et après un `post()` coupé, le serveur ayant pu committer
 * avant la coupure. Une seule lecture à la fois ; un échec (quick arrêté, ou
 * lancé avant ce code) ne dit rien et garde le dernier état. Pendant un push,
 * le compte suit mais le bouton reste éteint : pas de second push par-dessus.
 */
export function refreshGit() {
  gitReading ??= fetch('/api/git')
    .then((res) => (res.ok ? res.json() : null))
    .then((git) => {
      if (!git || !('ahead' in git)) return;
      gitBar(git);
      if ($('push').classList.contains('busy')) $('push').disabled = true;
    })
    .catch(() => {})
    .finally(() => {
      gitReading = null;
    });
  return gitReading;
}

async function loadState() {
  try {
    const res = await fetch('/api/state');
    const read = await res.json();
    if (res.ok === false) throw new Error(read.error ?? `HTTP ${res.status}`);
    Object.assign(state, read);
  } catch (e) {
    // Sans lui, `stateLoaded` ne vient pas : codes promo, services et images
    // attendent. Le dire, plutôt qu'une page à moitié morte sans un mot.
    log([`État de quick illisible : ${e} — recharge la page.`], false);
    return;
  }
  if (state.git) gitBar(state.git);
  service('svc-r2', state.hasR2, 'Bucket R2 joignable', 'R2_BUCKET absent de .env.local');
  service(
    'svc-youtube',
    state.hasYoutubeKey,
    'Clé YouTube présente',
    'YOUTUBE_API_KEY absente de .env.local : pas de recherche sur la chaîne',
  );
  service(
    'svc-discord',
    state.hasDiscord,
    'Jeton du bot présent',
    "Pas de jeton : l'onglet Discord est en lecture",
  );
  $('env').textContent = `port ${state.port}`;
  missing = [
    ['R2', state.hasR2],
    ['YouTube', state.hasYoutubeKey],
    ['Discord', state.hasDiscord],
  ].flatMap(([name, ok]) => (ok ? [] : [name]));
  sayHost();
  loaded();
}

export const esc = (v) =>
  String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

/** L'icône d'un item ou d'une monnaie du catalogue (24 px), ou rien. */
export const itemIcon = (icon) =>
  icon
    ? `<img class="ico" src="${esc(state.imgBase)}/images/items/${esc(icon)}.webp" alt="" aria-hidden="true" width="24" height="24" />`
    : '';

// ------------------------------------------------------ journal
const COPY = 'Copier';

/** Les lignes du journal, telles que « Copier » les rend. */
let shown = [];

/** Déplié, la ligne laisse sa place au titre : la dernière étape est dans `#log`. */
const journalOpen = (open) => {
  $('log').hidden = !open;
  $('journal-last').hidden = open;
  $('journal-title').hidden = !open;
  $('journal-toggle').setAttribute('aria-expanded', String(open));
};

/**
 * `ok` à `undefined` = opération EN COURS : les lignes restent neutres,
 * elles ne sont ni un succès ni un échec tant que rien n'est tranché.
 * `doing` est l'étape commencée, affichée en dernière ligne et remplacée
 * par la suivante — l'empiler doublerait la longueur du journal.
 *
 * Le journal est une bande en haut de la page, absente au repos, et il a
 * deux visages. Tant que l'opération court (`run`) et quand elle passe
 * (`ok`) : UNE ligne — l'étape en cours, pastille qui bat, puis la dernière
 * ligne, verte, l'action faite. Quand elle échoue (`ko`) : TOUT le journal,
 * déplié d'office, la dernière ligne en rouge, et « Copier ». Chaque appel
 * repart de zéro, et la page remonte au journal quand l'opération est finie.
 */
export const log = (lines, ok, doing) => {
  const esc = (l) => String(l).replace(/</g, '&lt;');
  const state = ok === undefined ? (doing || lines.length ? 'run' : 'idle') : ok ? 'ok' : 'ko';
  const done = state === 'ok' || state === 'ko';
  shown = doing ? [...lines, doing] : [...lines];
  // Les étapes passées restent neutres : seule la dernière porte l'état.
  const cls = done ? state : doing ? 'run' : '';
  $('log').innerHTML = shown
    .map((l, i) => `<div class="${i === shown.length - 1 ? cls : ''}">${esc(l)}</div>`)
    .join('');
  const journal = $('journal');
  journal.dataset.state = state;
  journal.hidden = state === 'idle';
  $('journal-last').textContent = shown[shown.length - 1] ?? '';
  $('journal-dot').className = `dot ${state === 'idle' ? '' : state}`;
  $('journal-copy').hidden = state !== 'ko';
  journalOpen(state === 'ko');
  // Toujours présente et jamais masquée, sinon un lecteur d'écran ne dit rien.
  // L'issue seulement : les étapes d'une longue commande couvriraient tout.
  const last = shown[shown.length - 1] ?? '';
  $('journal-say').textContent = done ? (ok ? last : `Échec : ${last}`) : '';
  $('log').scrollTop = $('log').scrollHeight;
  // On a pu défiler (Gear reco, Discord) : `nearest` ne bouge rien s'il se voit.
  if (done) journal.scrollIntoView({ block: 'nearest' });
};

/**
 * Le clavier des listes de suggestions (`.picker` > champ + `.results`), pour
 * tous les onglets : ↑ ↓ parcourent, Entrée prend le choix (le premier si rien
 * n'est parcouru), Échap ferme. La liste reste celle de l'onglet, dessinée à la
 * frappe : prendre un choix, c'est le cliquer. Écouté avant l'onglet
 * (`capture`) : liste ouverte, Entrée n'y fait rien d'autre.
 */
document.addEventListener(
  'keydown',
  (e) => {
    if (e.isComposing || !['ArrowDown', 'ArrowUp', 'Enter', 'Escape'].includes(e.key)) return;
    if (e.target.tagName !== 'INPUT') return;
    const box = e.target.closest('.picker')?.querySelector('.results');
    if (!box || box.hidden) return;
    const hits = [...box.children].filter((c) => c.tagName === 'DIV');
    const at = hits.findIndex((h) => h.classList.contains('on'));
    if (e.key === 'Escape') box.hidden = true;
    else if (!hits.length) return;
    else if (e.key === 'Enter') hits[Math.max(at, 0)].click();
    else {
      const step = e.key === 'ArrowDown' ? at + 1 : (at < 0 ? hits.length : at) - 1;
      const next = hits[(step + hits.length) % hits.length];
      box.setAttribute('role', 'listbox');
      for (const h of hits) {
        h.classList.toggle('on', h === next);
        h.setAttribute('role', 'option');
        h.setAttribute('aria-selected', String(h === next));
        h.removeAttribute('id');
      }
      next.id = 'picker-on';
      e.target.setAttribute('aria-activedescendant', next.id);
      next.scrollIntoView({ block: 'nearest' });
    }
    e.preventDefault();
    e.stopPropagation();
  },
  true,
);

let copyTimer;

/**
 * « Copier » : le journal en texte brut dans le presse-papiers. Le bouton dit
 * deux secondes ce qu'il en a été — « impossible » si la permission est
 * refusée ou la page non sécurisée (`navigator.clipboard` y manque).
 */
async function copyJournal() {
  const btn = $('journal-copy');
  let said = 'copié';
  try {
    await navigator.clipboard.writeText(shown.join('\n'));
  } catch {
    said = 'impossible';
  }
  btn.textContent = said;
  clearTimeout(copyTimer);
  copyTimer = setTimeout(() => (btn.textContent = COPY), 2000);
}

/** Branche la ligne — elle déplie, sauf pendant une opération — et « Copier ». */
export const journalWire = () => {
  $('journal-toggle').onclick = () => {
    if ($('journal').dataset.state !== 'run') journalOpen($('log').hidden);
  };
  $('journal-copy').onclick = copyJournal;
};

/**
 * Lit la réponse AU FIL (NDJSON, cf. `stream` dans server.ts) : chaque
 * étape s'affiche dès qu'elle est franchie. Le journal existait déjà mais
 * arrivait d'un bloc au retour — déposer une 4-comic laissait donc deux
 * minutes de texte figé, où rien ne distinguait une étape lente d'un
 * plantage.
 *
 * Une réponse JSON d'une seule pièce (un 409 d'etag, `/api/quit`) n'a ni
 * `step` ni `done` : elle EST le résultat. Les deux formes se lisent donc
 * ici, plutôt qu'en tenant à jour la liste des routes qui streament.
 *
 * Un geste qui committe (et « Pousser ») rend aussi `git`, l'état d'après :
 * le bouton de l'en-tête se met à jour ici, aucune section n'a rien à faire.
 * Quand il a réussi, la page l'annonce (`quick:saved` sur `document`) : le
 * tableau de bord, s'il est à l'écran, se relit. Les pastilles du menu, elles,
 * ne se relisent (après leur délai, `badgesSoon`) que si le geste a COMMITTÉ
 * (`committed`) : un push ne change pas l'inbox.
 *
 * `onStep` (facultatif) : la section veut les lignes ELLE-MÊME — la sortie
 * d'une commande longue, des milliers de lignes, va dans sa console (« Patch »).
 * Chaque `step` lui est alors remis au lieu d'être empilé ici : le journal ne
 * montre que la ligne en cours, puis le résultat, comme pour tout geste.
 *
 * Une réponse sans `done` dit son statut HTTP et le début de son corps : un
 * « réponse interrompue » nu ne distinguait pas quick tombé en plein geste
 * (« HTTP 200 — réponse interrompue (flux clos sans issue) ») d'un proxy qui
 * répond à sa place. « HTTP 502 — corps vide » est le signe d'un POST que
 * Caddy n'a pas pu rejouer sur une connexion morte (cf. le commentaire de
 * `server.listen`, server.ts) : rien n'est parti, le geste se relance. Une
 * ligne qui n'est pas du JSON (une page d'erreur) ne fait pas lever : elle
 * est gardée, plafonnée, pour ce message.
 */
/**
 * Un GET en JSON, ou une erreur LISIBLE. L'état d'une section lu sur un
 * serveur qui répond autre chose — le 404 « route inconnue » d'un quick lancé
 * AVANT le code de l'onglet (l'UI est servie à jour depuis le disque, pas le
 * serveur), le 500 du moteur — ne doit pas finir en « data.entries is
 * undefined » : le chemin, le code et le message du serveur, et le remède.
 */
export async function getJson(path) {
  const res = await fetch(path);
  if (res.ok) return res.json();
  let why = `HTTP ${res.status}`;
  try {
    const b = await res.json();
    const said = b.error ?? (Array.isArray(b.log) ? b.log.join(' / ') : '');
    if (said) why += ` — ${said}`;
  } catch {
    /* corps non JSON : le code suffit */
  }
  if (res.status === 404) why += ' (quick lancé avant ce code ? Ctrl-C puis `pnpm quick`)';
  throw new Error(`${path} : ${why}`);
}

/**
 * Le geste a-t-il committé ? Une réponse d'écriture ne porte que `git`, l'état
 * d'APRÈS (`withGit`, server.ts) — aucun `committed` : le signal est le compte
 * de « Pousser » qui MONTE par rapport à celui que l'en-tête montrait avant le
 * geste. Un push le fait descendre, un push refusé ou un enregistrement sans
 * rien à committer le laissent, un lot à moitié refusé qui a committé le reste
 * le monte. Sans amont (`ahead` nul) ou avant le premier état, rien à
 * comparer : la réussite du geste en tient lieu.
 */
const committed = (before, after, ok) =>
  typeof before?.ahead === 'number' && typeof after.ahead === 'number'
    ? after.ahead > before.ahead
    : ok;

export async function post(path, payload, onStep) {
  // Ce que l'en-tête montre AVANT le geste : la réponse dira s'il a committé.
  const before = lastGit;
  const steps = [];
  // Connexion coupée (quick arrêté pendant l'envoi, réseau) : pas de rejet,
  // l'appelant rallume son bouton comme après un refus. Le serveur a pu
  // écrire et committer avant la coupure : le journal le dit, et « Pousser »
  // se relit — `gitBar` n'a ici aucune réponse à poser.
  const cut = (e) => {
    const data = {
      ok: false,
      log: [
        `connexion coupée : ${e instanceof Error ? e.message : String(e)} — l’enregistrement a pu passer, relis l’état avant de recommencer`,
      ],
    };
    log([...steps, ...data.log], false);
    refreshGit();
    return data;
  };
  let res;
  try {
    res = await fetch(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch (e) {
    return cut(e);
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let doing = null;
  let done = null;
  let buf = '';
  // Ce que le corps porte HORS JSON (la page d'erreur d'un proxy) : son début.
  let raw = '';

  const eat = (line) => {
    if (!line.trim()) return;
    let m;
    try {
      m = JSON.parse(line);
    } catch {
      m = null;
    }
    if (m === null || typeof m !== 'object') {
      raw = `${raw} ${line}`.trim().slice(0, 200);
      return;
    }
    if (m.done) done = m.done;
    else if (m.doing) doing = m.step;
    else if (m.step !== undefined && onStep) {
      onStep(m.step);
      // Une ligne vide ne remplace pas la ligne en cours du journal.
      if (String(m.step).trim()) doing = m.step;
    } else if (m.step !== undefined) {
      steps.push(m.step);
      doing = null;
    } else done = m;
    log(steps, done ? done.ok : undefined, doing);
  };

  for (;;) {
    let chunk;
    try {
      chunk = await reader.read();
    } catch (e) {
      return cut(e);
    }
    const { value, done: end } = chunk;
    if (end) break;
    buf += dec.decode(value, { stream: true });
    const parts = buf.split('\n');
    buf = parts.pop(); // ligne encore incomplète : elle attend la suite
    for (const p of parts) eat(p);
  }
  eat(buf); // réponse sans saut de ligne final (JSON d'une seule pièce)

  const data = done ?? {
    ok: false,
    log: [
      `HTTP ${res.status} — ${raw.trim() || (res.ok ? 'réponse interrompue (flux clos sans issue)' : 'corps vide')}`,
    ],
  };
  // Sans `done`, les étapes reçues restent au journal, comme après une coupure.
  log(done ? (data.log ?? [data.error ?? 'erreur']) : [...steps, ...data.log], data.ok);
  if (data.git) {
    gitBar(data.git);
    if (data.ok) document.dispatchEvent(new Event('quick:saved'));
    if (committed(before, data.git, data.ok)) badgesSoon();
  }
  return data;
}

/** « Annuler » : `n` changements à jeter, sur confirmation. Vrai s'il n'y a rien à perdre. */
export const canDiscard = (n) =>
  !n ||
  confirm(`Abandonner ${n} changement${n > 1 ? 's' : ''} non enregistré${n > 1 ? 's' : ''} ?`);

/**
 * Les langues que le traducteur n'a pas rendues (`out`) et dont le texte garde une
 * ANCIENNE traduction (`text`) : elle date d'un autre anglais, le texte reste donc
 * « à retraduire » au lieu de passer pour à jour.
 */
export const refusedLangs = (langs, out, text) =>
  langs.filter((l) => !out?.[l]?.trim() && text[l]?.trim());

/** La ligne du journal qui les nomme (`[]` : rien à dire) ; `langs` : une par texte refusé. */
export const refusedNote = (langs) => {
  const n = new Map();
  for (const l of langs) n.set(l, (n.get(l) ?? 0) + 1);
  return n.size
    ? [
        `Refusé, l’ancienne traduction reste et le texte est « à retraduire » : ${[...n]
          .map(([l, k]) => `${l} (${k} texte${k > 1 ? 's' : ''})`)
          .join(', ')}.`,
      ]
    : [];
};

/**
 * Fige la section `name` le temps d'un enregistrement ; rend de quoi la
 * relâcher (dans un `finally`). Le disque relu remplace ensuite la saisie : ce
 * qui se taperait ENTRE l'envoi et cette relecture disparaîtrait sans un mot.
 */
export function hold(name) {
  const section = $(`tab-${name}`);
  section.setAttribute('inert', '');
  return () => section.removeAttribute('inert');
}

// ------------------------------------------------------ « Relancer quick »
/**
 * « Relancer quick » (`POST /api/restart`, cf. `restart.ts`) : le serveur se
 * remplace par un quick neuf, qui relit les données. Confirmation d'abord —
 * elle prévient si une section porte du travail non enregistré, que le
 * rechargement perdra. Refusée (un geste court), le journal dit lequel.
 * Acceptée, la page relit `GET /api/ping` toutes les `every` ms jusqu'à y voir
 * un AUTRE PID que celui de la réponse, puis se recharge — sans la question
 * du travail en attente, déjà posée. Pendant l'arrêt, la bascule peut faire
 * répondre l'AUTRE poste : son PID ne compte pas. Au-delà de `within` ms, le journal dit de
 * lire la sortie du serveur.
 */
export async function relaunch({ every = 500, within = 45_000 } = {}) {
  const dirty = [...registry.values()].some((s) => s.dirty?.());
  const ask = `Relancer quick ? Le serveur redémarre (quelques secondes) et relit les données.${
    dirty ? '\n\nUne section a des changements non enregistrés : le rechargement les perdra.' : ''
  }`;
  if (!confirm(ask)) return false;
  const btn = $('restart');
  btn.disabled = true;
  btn.classList.add('busy');
  log([], undefined, 'redémarrage…');
  const data = await post('/api/restart', {});
  if (!data.ok) {
    btn.disabled = false;
    btn.classList.remove('busy');
    return false;
  }
  log([], undefined, 'redémarrage… en attente du nouveau quick');
  const until = Date.now() + within;
  while (Date.now() < until) {
    await new Promise((done) => setTimeout(done, every));
    try {
      const res = await fetch('/api/ping');
      const ping = res.ok ? await res.json() : null;
      if (
        ping &&
        typeof ping.pid === 'number' &&
        ping.pid !== data.pid &&
        (!data.host || ping.host === data.host)
      ) {
        window.onbeforeunload = null;
        location.reload();
        return true;
      }
    } catch {
      /* pas encore revenu : on réessaie */
    }
  }
  log(
    [
      `quick n’est pas revenu en ${Math.round(within / 1000)} s — regarde sa sortie : le journal du lanceur ($XDG_RUNTIME_DIR/outerpedia-quick.log) sous Linux, la fenêtre de console sous Windows.`,
    ],
    false,
  );
  btn.disabled = false;
  btn.classList.remove('busy');
  return false;
}

// ------------------------------------------------------ le roster des persos
let heroes = null;

/**
 * Le roster des persos, par id (`/api/character/roster` : la ligne entière —
 * id, nom, rareté, élément, classe —, dans l'ordre du serveur) : LA lecture de
 * la page, partagée. Lu UNE fois, à la première demande — la Fiche perso au
 * démarrage, pour son picker —, puis rendu de mémoire : la même `Map` à chaque
 * appel. Illisible (un quick lancé avant ce code, le moteur), la lecture
 * REJETTE avec sa raison, n'est pas retenue, et la demande suivante réessaie.
 */
export function readHeroRoster() {
  heroes ??= getJson('/api/character/roster')
    .then((r) => new Map(r.roster.map((c) => [c.id, c])))
    .catch((e) => {
      heroes = null;
      throw e;
    });
  return heroes;
}

/**
 * Le même roster, pour ce que la vignette (`heroTile`) lit — son fond de
 * rareté et son coin — dans les sections dont l'état ne porte que des ids
 * (Bannières, Journal du site, Tableau de bord, Noms) : une section le demande
 * en venant à l'écran. Illisible : une `Map` vide, sans un mot au journal — les
 * vignettes restent neutres, rien d'autre n'en dépend.
 */
export const heroRoster = () => readHeroRoster().catch(() => new Map());

// ------------------------------------------------------ sections
const registry = new Map();
/** La bascule de `start`, pour `sections.go`. */
let goTo = null;

/** Le menu latéral, d'après `GROUPS` : un titre par groupe, un bouton par écran. */
function buildMenu() {
  $('tabs').innerHTML = GROUPS.map(
    (g) =>
      `<h3 data-group-title="${g.id}">${g.label}</h3>${g.sections
        .map(
          (s) =>
            `<button class="tab" type="button" data-tab="${s.id}" data-group="${g.id}">${s.label}</button>`,
        )
        .join('')}`,
  ).join('');
}

/** L'en-tête d'un écran : son titre, sa phrase, et l'aide, refermée à chaque venue. */
function pageHead(tab) {
  const screen = screenOf(tab);
  $('page-title').textContent = screen?.label ?? '';
  $('page-sub').textContent = screen?.sub ?? '';
  $('page-help').innerHTML =
    `<ul>${(screen?.help ?? []).map((h) => `<li>${esc(h)}</li>`).join('')}</ul>`;
  showHelp(false);
}
const showHelp = (on) => {
  $('page-help').hidden = !on;
  $('help').setAttribute('aria-expanded', String(on));
};

/** Le menu du poste (services, dépôt, relancer, quitter), et sur téléphone le menu entier. */
const showHost = (on) => {
  $('host-menu').hidden = !on;
  $('host').setAttribute('aria-expanded', String(on));
};
const showNav = (on) => {
  document.body.classList.toggle('nav-on', on);
  $('nav-open').setAttribute('aria-expanded', String(on));
};

/**
 * Ctrl S : le bouton « Enregistrer » de l'écran montré. Une fenêtre ouverte (un picker) a la
 * main : rien ne part derrière elle.
 */
function saveKey() {
  const modals = [...document.querySelectorAll('dialog[open], [aria-modal="true"]')];
  if (modals.some((m) => !m.closest('[hidden]'))) return;
  const bars = [...document.querySelectorAll('main > section:not([hidden]) .savebar')];
  const btn = bars
    .filter((b) => !b.closest('[hidden]'))
    .map((b) => b.querySelector('.btn.primary'))
    .find((b) => b && !b.disabled);
  btn?.click();
}

/** Les listes de « Aller à… ». */
const paletteSources = () => [
  Promise.resolve(
    GROUPS.flatMap((g) => g.sections.map((s) => ({ to: s.id, label: s.label, kind: 'écran' }))),
  ),
  Promise.all([readHeroRoster(), getJson('/api/names/state').catch(() => null)]).then(
    ([map, names]) => {
      const alias = new Map((names?.rows ?? []).map((h) => [h.id, h.aliases ?? []]));
      return [...map.values()].map((c) => ({
        to: `character/${c.id}`,
        label: c.name,
        kind: 'héros',
        words: alias.get(c.id),
        icon: heroTile(state, c, 28),
      }));
    },
  ),
  getJson('/api/guides').then((r) =>
    r.categories.flatMap((c) =>
      c.guides
        .filter((g) => g.editable)
        .map((g) => ({
          to: `guides/${c.slug}/${g.slug}`,
          label: g.title,
          kind: `guide, ${c.label}`,
        })),
    ),
  ),
  getJson('/api/effects/state').then(({ catalog: c }) =>
    [...c.pairs.flatMap((p) => [p.buff, p.debuff]), ...c.orphanBuffs, ...c.orphanDebuffs].map(
      (e) => ({
        to: `effects/${encodeURIComponent(e.id)}`,
        label: e.name || e.id,
        kind: `${e.isDebuff ? 'debuff' : 'buff'}${e.irremovable ? ' non retirable' : ''}`,
        icon: effectTile({ imgBase: state.imgBase, esc }, e.icon, e.isDebuff, 28),
      }),
    ),
  ),
  getJson('/api/items/state').then((r) =>
    r.items.map((i) => ({
      to: `items/${encodeURIComponent(i.id)}`,
      label: i.name || i.id,
      kind: 'item',
    })),
  ),
];

// ------------------------------------------------------ pastilles du menu
/** La classe de `.badge` d'une teinte de l'inbox ; une teinte inconnue est neutre. */
const BADGE_TONES = { danger: 'ko', warn: 'warn', muted: 'off' };
/**
 * Après une écriture, la relecture attend : dans les deux secondes qui la
 * suivent (`ENGINE_STAMP_TTL_MS`, `admin-inbox.ts`), le diff de l'inbox peut
 * encore être celui d'avant.
 */
const BADGES_AFTER_WRITE_MS = 3000;
let badgeSeq = 0;
let badgeTimer;
/** `#tabs` tel que `start` l'a rempli : les pastilles ne se lisent que pour lui. */
let menu = null;

/** Le libellé d'un onglet du menu, et sa pastille quand il y a à faire. */
const menuLabel = (label, badge, title) =>
  badge
    ? `${label} <span class="badge ${BADGE_TONES[badge.tone] ?? 'off'}" title="${esc(title)}">${esc(badge.count)}</span>`
    : label;

/**
 * Pose les pastilles de `/api/badges` (`sections` : `{ <id> : { count, tone } }`) :
 * chaque écran qui a à faire porte son compte. Un écran absent perd la sienne — le
 * menu redit tout à chaque lecture.
 */
function paintBadges(sections, at) {
  const when = at
    ? ` — relu à ${new Date(at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`
    : '';
  const title = `À faire, d’après le Tableau de bord${when}`;
  for (const s of GROUPS.flatMap((g) => g.sections)) {
    const tab = document.querySelector(`#tabs [data-tab="${s.id}"]`);
    if (tab) tab.innerHTML = menuLabel(s.label, sections[s.id], title);
  }
}

/**
 * Relit `/api/badges` et pose les pastilles. Seule la DERNIÈRE demande se
 * dessine. Une lecture qui échoue laisse le menu tel qu'il est, sans un mot :
 * le journal appartient au geste en cours, pas à une pastille. Jamais en
 * boucle — au chargement, en venant au tableau de bord, et après une écriture
 * (`badgesSoon`).
 */
async function loadBadges() {
  const mine = ++badgeSeq;
  clearTimeout(badgeTimer);
  try {
    // Un minuteur qui survit à sa page (les tests en ouvrent une par cas,
    // dans le même processus) n'a plus rien à relire.
    if ($('tabs') !== menu) return;
    const res = await fetch('/api/badges');
    if (!res.ok) return;
    const data = await res.json();
    if (mine === badgeSeq) paintBadges(data.sections ?? {}, data.at);
  } catch {
    /* serveur injoignable, réponse illisible : les pastilles restent */
  }
}

/**
 * Une écriture vient d'avoir lieu — un `post()` qui a committé, ou un geste de
 * « Patch » qui écrit dans le dépôt (`quick:changed`) : UNE relecture des
 * pastilles, après le délai. Plusieurs écritures rapprochées n'en font qu'une.
 * Ni « Pousser » ni le dry-run de « Patch » n'en sont : ils n'écrivent rien.
 */
function badgesSoon() {
  clearTimeout(badgeTimer);
  badgeTimer = setTimeout(loadBadges, BADGES_AFTER_WRITE_MS);
}

/**
 * L'avis d'un enregistrement refusé parce que le DISQUE a changé depuis le
 * chargement (`stale`), dans la savebar `bar` : la saisie reste à l'écran — une
 * relecture d'office l'effacerait —, et la suite est au choix de qui l'a tapée.
 * « Copier ma saisie » met `copy()` en JSON dans le presse-papiers ;
 * « Recharger » relit le disque (`reload`), et l'abandonne. Tant que la page
 * n'est pas relue, « Enregistrer » est refusé pareil : rien n'écrase le disque.
 * Sans `act`, l'avis s'en va — à chaque relecture, à chaque nouvel envoi.
 * Effets, Items et Monstres relisent le disque d'office (le reste du lot, lui,
 * est passé) : `shown` nomme alors ce qui montre le disque, `copy()` rend la
 * saisie écartée, et le second bouton ne fait que fermer l'avis.
 */
export function staleNote(bar, act) {
  bar.querySelector('.stale-note')?.remove();
  if (!act) return;
  const note = document.createElement('div');
  note.className = 'stale-note';
  note.setAttribute('role', 'alert');
  const text = act.shown
    ? `Le disque avait changé sous ${esc(act.shown)} : l’écran montre le disque, ta saisie se copie d’ici.`
    : 'Le disque a changé depuis le chargement : rien n’est écrit, ta saisie est gardée ici.';
  note.innerHTML = `<p>${text}</p>
    <button class="btn ghost sm" type="button" data-act="stale-copy">Copier ma saisie</button>
    <button class="btn ghost sm" type="button" data-act="stale-reload">${act.shown ? 'Fermer' : 'Recharger en l’abandonnant'}</button>`;
  const copy = note.querySelector('[data-act="stale-copy"]');
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(act.copy(), null, 2));
      copy.textContent = 'Saisie copiée';
    } catch {
      copy.textContent = 'Copie impossible';
    }
  };
  note.querySelector('[data-act="stale-reload"]').onclick = act.shown
    ? () => note.remove()
    : act.reload;
  bar.append(note);
}

/**
 * Une ligne vient d'être retirée d'une liste, sans question : la savebar `bar` le dit
 * et offre de la remettre (`undo`). Un retrait remplace l'offre du précédent ; sans
 * `undo`, elle s'en va — la liste a été relue ou enregistrée.
 */
export function undoNote(bar, what, undo) {
  bar.querySelector('.undo-note')?.remove();
  if (!undo) return;
  const note = document.createElement('div');
  note.className = 'undo-note';
  note.setAttribute('role', 'status');
  note.innerHTML = `<p>${esc(what)}</p>
    <button class="btn ghost sm" type="button" data-act="undo-remove">Remettre</button>`;
  note.querySelector('[data-act="undo-remove"]').onclick = () => {
    note.remove();
    undo();
  };
  bar.append(note);
}

export const sections = {
  /**
   * Inscrit la section `name` — son id dans `GROUPS`, et `tab-<name>` l'id de
   * sa `<section>`. Tout est facultatif :
   *   - `init()`     : son chargement, appelé une fois au démarrage ;
   *   - `open()`     : appelé chaque fois qu'elle vient à l'écran — au
   *                    démarrage si c'est elle qui s'ouvre, puis à chaque retour ;
   *   - `dirty()`    : vrai tant qu'elle porte du travail non enregistré (le
   *                    navigateur demande alors avant de recharger la page) ;
   *   - `canLeave()` : faux pour rester sur elle (à elle de demander confirmation).
   */
  register(name, section) {
    registry.set(name, section);
  },

  /**
   * Ouvre la section `tab`, comme un clic dans le menu (la
   * section quittée peut refuser : `canLeave`). Sans effet avant `start`.
   * Un CHEMIN (`extractor/character`) ouvre la section de son premier segment
   * et lui laisse le chemin entier dans l'adresse avant son `open()` : une
   * section qui lit son hash s'ouvre alors sur cet état — même si elle est
   * déjà à l'écran.
   */
  go(tab) {
    goTo?.(tab);
  },

  /** Branche le menu et la page, puis charge les sections dans l'ordre d'inscription. */
  start() {
    watchMachine();
    buildMenu();
    const tabs = [...document.querySelectorAll('#tabs button[data-tab]')];
    const panels = [...document.querySelectorAll('main > section')];
    let current = null;

    const show = (tab) => {
      const screen = screenOf(tab);
      for (const b of tabs) {
        if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page');
        else b.removeAttribute('aria-current');
      }
      for (const s of panels) s.hidden = s.id !== `tab-${tab}`;
      const main = document.querySelector('main');
      main.classList.toggle('wide', Boolean(screen?.wide));
      main.classList.toggle('split', Boolean(screen?.split));
      main.scrollTop = 0;
      pageHead(tab);
      current = tab;
    };
    const go = (path) => {
      const tab = path.split('/')[0];
      const within = tab === current && path !== tab;
      if (tab === current && !within) return;
      if (!within && !(registry.get(current)?.canLeave?.() ?? true)) return;
      if (!within) show(tab);
      // La section ouverte est dans l'adresse : recharger y revient. Un chemin
      // y reste entier, pour la section qui le lit à son `open()`.
      history.replaceState(null, '', `#${path}`);
      registry.get(tab)?.open?.();
      // Le tableau de bord se relit en venant à l'écran : les pastilles avec lui.
      if (tab === 'dashboard') loadBadges();
    };
    goTo = go;
    for (const b of tabs)
      b.onclick = () => {
        showNav(false);
        go(b.dataset.tab);
      };

    // `#ranks` ouvre « Rangs ». Hash absent ou inconnu : la
    // page reste sur la section que son HTML laisse visible, la première.
    const wanted = location.hash.slice(1);
    const open = panels.find((s) => !s.hidden)?.id.slice(4);
    show(screenOf(wanted) ? wanted : open);

    // Du travail en attente ne survit pas à un rechargement de la page.
    window.onbeforeunload = (e) => {
      if ([...registry.values()].some((s) => s.dirty?.())) e.preventDefault();
    };

    journalWire();
    installLangs();
    installPops();
    $('help').onclick = () => showHelp($('page-help').hidden);
    $('host').onclick = () => showHost($('host-menu').hidden);
    $('nav-open').onclick = () => showNav(true);
    $('scrim').onclick = () => showNav(false);
    const palette = installPalette({ sources: paletteSources, go, esc });
    $('find').onclick = () => {
      showNav(false);
      palette();
    };
    document.addEventListener('click', (e) => {
      if (!e.target.closest?.('.side-foot')) showHost(false);
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (!$('host-menu').hidden) $('host').focus();
        showHost(false);
        showNav(false);
        return;
      }
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      if (e.key === 's') saveKey();
      // L'éditeur Discord garde son Ctrl K (un lien).
      else if (e.key === 'k' && !e.defaultPrevented) palette();
      else return;
      e.preventDefault();
    });

    // « Pousser » : le journal suit, et `post` repose le bouton d'après l'état
    // rendu. Réponse perdue : il revient à ce qu'il montrait.
    $('push').onclick = async () => {
      const btn = $('push');
      btn.disabled = true;
      btn.classList.add('busy');
      log([], undefined, 'git push');
      try {
        await post('/api/push', {});
      } finally {
        btn.classList.remove('busy');
        if (lastGit) gitBar(lastGit);
      }
    };

    // Arrêt : lancé par l'icône, l'outil n'a aucune fenêtre pour le faire.
    // Confirmé d'abord ; refusé par le serveur (un geste court), la page reste.
    $('quit').onclick = async () => {
      const dirty = [...registry.values()].some((s) => s.dirty?.());
      const ask = `Quitter quick ? Le serveur s’arrête, rien ne s’enregistre plus d’ici.${
        dirty ? '\n\nUne section a des changements non enregistrés : ils seront perdus.' : ''
      }`;
      if (!confirm(ask)) return;
      const data = await post('/api/quit', {});
      if (!data.ok) return;
      document.body.style.opacity = 0.5;
      for (const b of document.querySelectorAll('button')) b.disabled = true;
    };

    $('restart').onclick = () => relaunch();

    for (const s of registry.values()) s.init?.();
    registry.get(current)?.open?.();
    loadState();

    // Les pastilles du menu : lues au chargement, puis quand le dépôt a pu
    // changer — `post()` les relance lui-même après un commit, « Patch »
    // l'annonce à la fin d'un geste qui écrit (`quick:changed` sur `document`).
    menu = $('tabs');
    loadBadges();
    document.addEventListener('quick:changed', badgesSoon);

    // « Pousser » se relit au retour sur la page : un commit au terminal entre-
    // temps monte le compte sans passer par l'accueil.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') refreshGit();
    });
    window.addEventListener('focus', refreshGit);
  },
};
