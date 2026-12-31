// Onglet « Tableau de bord » : l'accueil de quick. « À faire » ne garde que ce qui
// demande un geste ; le reste dit où en sont les fiches, le jeu et le site. Un clic
// ouvre l'écran au bon endroit ; aucune route n'est postée d'ici.
import { $, esc, getJson, gitBar, heroRoster, log, sections, state } from '../lib.js';
import { heroTile } from '../hero-tile.mjs';

let last = null; // la dernière lecture de `/api/dashboard`
let proposal = null; // ce que « Appliquer » écrirait ; `null` tant que le serveur compare
let cover = null; // l'avancement des fiches (`/api/character/coverage`)
let seq = 0;
let proposalSeq = 0;
// id → sa ligne du roster : la rareté de la vignette. Vide tant qu'il n'est pas lu.
let heroes = new Map();

const plural = (n, one, many = `${one}s`) => `${n} ${n > 1 ? many : one}`;
const day = (iso) => iso.split('-').reverse().join('/');
const note = (text, cls = '') => `<p class="h-note${cls && ` ${cls}`}">${esc(text)}</p>`;
/** Un bloc que le serveur n'a pas pu lire : sa raison, à sa place. */
const unreadable = (error) => note(`Illisible : ${error ?? 'erreur inconnue'}`, 'ko');

// ------------------------------------------------------ « À faire »
/** Une chose à faire : `dot` (warn, ko), ce qu'elle est, son détail, son bouton. */
const todo = (dot, what, detail, button = '') =>
  `<li class="h-row"><i class="dot ${dot}" aria-hidden="true"></i><span><b>${esc(what)}</b>${
    detail ? ` <span class="lbl">${esc(detail)}</span>` : ''
  }</span>${button}</li>`;
const open = (to, text = 'Ouvrir') =>
  `<button class="btn ghost sm" data-go="${esc(to)}">${esc(text)}</button>`;

/** Les familles de l'extraction, comme l'écran Extraction les nomme. */
const FAMILIES = {
  character: 'Héros',
  effect: 'Effets',
  ee: 'EE',
  weapon: 'Armes',
  amulet: 'Accessoires',
  armor: 'Armures',
  helmet: 'Casques',
  gloves: 'Gants',
  shoes: 'Bottes',
  talisman: 'Talismans',
  set: 'Sets',
  monster: 'Monstres',
  item: 'Items',
};
/** Ce que l'inbox compte, dit en français (`buildInbox`, `admin-inbox.ts`). */
const COUNTS = {
  new: 'à intégrer',
  diff: 'à revoir',
  removed: 'retirés du jeu',
  minor: 'à retoucher',
  typo: 'à corriger',
};

/** Un item de l'inbox. Une forme inconnue garde les mots du serveur. */
function inboxRow(item) {
  const go = item.tab ? open(item.tab) : '';
  const dot = { danger: 'ko', warn: 'warn' }[item.tone] ?? '';
  const family = FAMILIES[/^extract:(\w+)$/.exec(item.key)?.[1]];
  if (family)
    return todo(
      dot,
      family,
      item.detail
        .split(' · ')
        .map((p) => p.replace(/[a-z]+$/, (w) => COUNTS[w] ?? w))
        .join(', '),
      go,
    );
  const [, n, , where] = /^(\d+) (tag\(s\)|missing)[^—]*(?:— (.*))?$/.exec(item.detail) ?? [];
  if (n && item.key === 'tags')
    return todo(dot, plural(+n, 'tag inconnu du site', 'tags inconnus du site'), where, go);
  if (n && item.key === 'assets')
    return todo(dot, plural(+n, 'image du jeu manquante', 'images du jeu manquantes'), '', go);
  return todo(dot, item.label, item.detail, go);
}

function drawTodo() {
  if (!last) return;
  const { git, game, inbox, banners, errors = {} } = last;
  const rows = [];
  if (git?.ahead)
    rows.push(
      todo(
        'warn',
        plural(git.ahead, 'enregistrement à mettre en ligne', 'enregistrements à mettre en ligne'),
        '',
        '<button class="btn primary sm" data-push>Pousser</button>',
      ),
    );
  if (git?.behind)
    rows.push(
      todo(
        'warn',
        `${plural(git.behind, 'commit')} à récupérer`,
        '`git pull --rebase`, au terminal, avant de pousser',
      ),
    );
  if (game?.client === 'ahead')
    rows.push(todo('warn', 'Un patch du jeu attend', `version ${game.version}`, open('patch')));
  if (proposal?.files?.length) {
    const files = proposal.files;
    rows.push(
      todo(
        'warn',
        plural(files.length, 'fichier du jeu à appliquer', 'fichiers du jeu à appliquer'),
        files.slice(0, 4).join(', ') + (files.length > 4 ? ` et ${files.length - 4} de plus` : ''),
        open('patch'),
      ),
    );
  }
  rows.push(...(inbox ?? []).map(inboxRow));
  if (banners?.missing || banners?.drift)
    rows.push(
      todo(
        'warn',
        [
          banners.missing && plural(banners.missing, 'bannière à ajouter', 'bannières à ajouter'),
          banners.drift && `${banners.drift} à aligner sur le jeu`,
        ]
          .filter(Boolean)
          .join(', '),
        '',
        open('banners'),
      ),
    );
  if (proposal?.error)
    rows.push(
      todo(
        'ko',
        'Comparaison avec le jeu impossible',
        proposal.error,
        '<button class="btn ghost sm" data-retry>Réessayer</button>',
      ),
    );
  const failed = [
    ['inbox', 'Contrôles'],
    ['git', 'Dépôt'],
  ].filter(([k]) => errors[k]);
  rows.push(...failed.map(([k, label]) => todo('ko', `${label} illisible`, errors[k])));
  $('h-todo').innerHTML = rows.length
    ? `<ul class="h-list">${rows.join('')}</ul>`
    : note(proposal ? 'Rien à faire.' : 'Comparaison avec le jeu…');
}

/** Relit `/api/dashboard/proposal`, à part : quelques secondes. Seule la DERNIÈRE compte. */
async function loadProposal(retry = false) {
  const mine = ++proposalSeq;
  if (retry) {
    proposal = null;
    drawTodo();
  }
  const said = await getJson(`/api/dashboard/proposal${retry ? '?retry=1' : ''}`).catch((e) => ({
    files: [],
    error: String(e.message ?? e),
  }));
  if (mine !== proposalSeq) return;
  proposal = said;
  drawTodo();
}

// ------------------------------------------------------ « Fiches à compléter »
/** Le nom court et les tags sont facultatifs : ils n'attendent personne. */
const OPTIONAL = ['shortName', 'tags'];

function drawCover() {
  const left = cover.fields
    .filter((f) => f.missing.length && !OPTIONAL.includes(f.key))
    .sort((a, b) => b.missing.length - a.missing.length);
  $('h-cov').innerHTML = left.length
    ? left
        .map(
          (f) =>
            `<button class="row-btn h-field" type="button" data-go="character/manque/${esc(f.key)}"><span>${esc(f.label)}</span><progress max="${f.done + f.missing.length}" value="${f.done}" aria-hidden="true"></progress><span class="lbl">${f.missing.length} à faire</span></button>`,
        )
        .join('')
    : note('Toutes les fiches sont complètes.');
}

const loadCover = () =>
  getJson('/api/character/coverage')
    .then((c) => {
      cover = c;
      drawCover();
    })
    .catch((e) => {
      if (!cover) $('h-cov').innerHTML = unreadable(e.message ?? e);
    });

// ------------------------------------------------------ à droite
const GAME = {
  same: ['ok', 'Le site est à jour avec le jeu'],
  ahead: ['warn', 'Un patch attend'],
  behind: ['off', 'Le jeu de ce poste est en retard sur le site'],
  absent: ['off', 'Le jeu n’est pas installé sur ce poste'],
};
function drawGame({ game, errors }) {
  if (!game) return ($('h-game').innerHTML = unreadable(errors?.game));
  const [dot, text] = GAME[game.client] ?? GAME.absent;
  $('h-game').innerHTML =
    `<div class="h-state"><i class="dot ${dot}" aria-hidden="true"></i><span>${text}</span><span class="mono lbl">${esc(game.site)}</span></div>`;
}

const row = (to, icon, label, under) =>
  `<button class="row-btn" type="button" data-go="${esc(to)}">${icon}<span class="row-txt"><span>${esc(label)}</span><span class="lbl">${esc(under)}</span></span></button>`;

function drawLive({ banners, coupons, errors }) {
  const face = (b) => heroTile(state, heroes.get(b.id) ?? { id: b.id }, { px: 32 });
  const list = banners
    ? [
        ...banners.active.map((b) =>
          row(
            'banners',
            face(b),
            b.name,
            b.daysLeft > 1 ? `bannière, encore ${b.daysLeft} jours` : 'bannière, dernier jour',
          ),
        ),
        ...banners.upcoming.map((b) =>
          row('banners', face(b), b.name, `bannière, dans ${plural(b.inDays, 'jour')}`),
        ),
      ].join('') || note('Aucune bannière.')
    : unreadable(errors?.banners);
  const codes = coupons
    ? row(
        'coupons',
        '',
        coupons.active
          ? plural(coupons.active, 'code promo actif', 'codes promo actifs')
          : 'Aucun code promo actif',
        [
          coupons.next && `le prochain se termine le ${day(coupons.next)}`,
          coupons.error && 'copie de ce poste, R2 injoignable',
        ]
          .filter(Boolean)
          .join(', '),
      )
    : unreadable(errors?.coupons);
  $('h-live').innerHTML = list + codes;
}

const drawNotes = ({ notes = [] }) =>
  ($('h-notes').innerHTML = notes.length
    ? notes.map((n) => row(`discord/note/${n.id}`, '', n.title, day(n.date))).join('')
    : note('Aucune note lue.'));

// ------------------------------------------------------ la lecture
/** Relit `/api/dashboard`. Seule la DERNIÈRE demande se dessine. */
async function load() {
  const mine = ++seq;
  loadProposal(); // sans les attendre
  loadCover();
  const btn = $('h-refresh');
  btn.disabled = true;
  btn.classList.add('busy');
  try {
    const data = await getJson('/api/dashboard');
    if (mine !== seq) return;
    last = data;
    drawTodo();
    drawGame(data);
    drawLive(data);
    drawNotes(data);
    // L'en-tête dit le même compte : un commit fait au terminal s'y voit aussi.
    if (data.git) gitBar(data.git);
  } catch (e) {
    if (mine === seq) log([`Tableau de bord illisible : ${e}`], false);
  } finally {
    if (mine === seq) {
      btn.disabled = false;
      btn.classList.remove('busy');
    }
  }
}

/** Le roster, lu une fois pour la page ; arrivé après le tableau, il redessine les bannières. */
function askHeroes() {
  heroRoster().then((map) => {
    if (map === heroes || !map.size) return;
    heroes = map;
    if (last) drawLive(last);
  });
}

$('h-refresh').onclick = load;
$('tab-dashboard').onclick = (e) => {
  const to = e.target.closest('[data-go]')?.dataset.go;
  if (to) sections.go(to);
  else if (e.target.closest('[data-push]')) $('push').click();
  else if (e.target.closest('[data-retry]')) loadProposal(true);
};

// Un geste a committé ou poussé (`post()` de `lib.js`) : le tableau se relit
// s'il est à l'écran — caché, il se relira en revenant (`open`).
document.addEventListener('quick:saved', () => {
  if (!$('tab-dashboard').hidden) load();
});

sections.register('dashboard', {
  open: () => {
    askHeroes();
    return load();
  },
});
