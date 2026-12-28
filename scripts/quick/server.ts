/**
 * quick — le petit outil de tous les jours (`pnpm quick`, ou l'icône du bureau).
 *
 * Un serveur HTTP local de quelques routes et UNE page (`ui/`, un fichier par
 * onglet, assemblée à la requête — cf. `ui-serve.ts`) : voir d'abord ce qui
 * demande une action (le tableau de bord, qui ne fait que lire), mettre à jour
 * un code promo, une bannière ou un événement communautaire (publié sur R2, en
 * ligne sans déploiement), déposer une 4-comic, ajouter une vidéo, régler
 * les rangs, éditer les recos d'équipement d'un perso, écrire un message
 * Discord que le bot poste, curer un nom court ou des alias de recherche, curer
 * un effet (son nom, sa description, son icône, sa famille — ou en créer un),
 * tenir la fiche d'un perso (rangs, rôle, paliers, priorité de skills, tags),
 * câbler les chips de skills d'un monstre (ceux des guides d'abord), tenir
 * le journal du site (le changelog, par gabarits), composer d'après lui le
 * rapport mensuel (à copier, rien ne part), lire une table brute du jeu
 * (« Tables du jeu »), éditer un guide de boss (« Guides » : ses textes
 * dans les six langues, son combat, ses versions — la date du guide re-datée
 * avant le commit), relire l'extraction cible par cible et l'accepter
 * (« Extraction » : le committé contre l'extraction fraîche, un diff lisible,
 * la confirmation d'une cible, ses retouches mineures, un item intégré).
 * Tous committent, sauf le message Discord et les deux
 * écrans qui ne font que lire (le tableau de bord, les tables du jeu) ;
 * « Pousser », dans l'en-tête, pousse `main`. Et, à chaque patch du jeu, la
 * chaîne des données — rafraîchir, relire la promotion, promouvoir,
 * committer —, lancée de la section « Patch », sa
 * sortie à l'écran (cf. `patch.ts`).
 * Rien d'autre. Le panneau admin complet reste la référence pour tout le reste
 * — il exige `pnpm dev`, donc un refresh complet des données
 * du jeu, ce qui n'a aucun sens pour changer quatre lignes de JSON.
 *
 * PAS de Next, pas de build, pas de dépendance ajoutée : `node:http` sert une
 * page statique et quelques JSON, la logique vit dans `actions.ts` qui rappelle
 * les stores de l'admin. Démarrage ~1 s.
 *
 * `.env.local` est chargé à la main (tsx ne le fait pas, contrairement à Next) :
 * sans R2_* la publication des codes promo et des bannières est sautée, sans
 * YOUTUBE_API_KEY l'ajout d'une vidéo (Fiche perso, Guides) ne cherche ni ne résout plus rien, sans DISCORD_BOT_TOKEN
 * l'onglet Discord rédige et prévisualise mais n'envoie pas, et n'importe pas
 * les anciens résumés (cf. `discord.ts`), sans DEEPL_API_KEY ni ANTHROPIC_API_KEY
 * « Traduire » (Gear reco, Journal du site) répond qu'il n'a pas de clé, sans
 * CLOUDFLARE_* le trafic du rapport mensuel se saisit à la main et
 * « Web Vitals » ne lit rien.
 *
 * DÉJÀ LANCÉ : le port est tenu par l'instance précédente, on se contente
 * d'ouvrir le navigateur dessus. Double-cliquer l'icône deux fois ne crée donc
 * pas deux serveurs.
 */
// EN PREMIER, avant tout import qui tirerait l'admin : cf. `env.ts`.
import { LAUNCH_ENV } from './env';
import { startAutoNews } from './auto-news';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { hostname } from 'node:os';
import { dirname, extname, resolve } from 'node:path';
import { loadEnvLocal } from '@datagen/lib/env';
import {
  BANNERS_DEPS,
  EVENTS_DEPS,
  CHANGELOG_DEPS,
  CHANGELOG_DISK,
  CHARACTER_SHEET_DEPS,
  EFFECTS_DEPS,
  EXTRACTOR_DEPS,
  FREEZE_DEPS,
  GAME_TABLES_DISK,
  GEAR_RECO_DEPS,
  GENERAL_GUIDES_DEPS,
  GUIDES_DEPS,
  ITEMS_DEPS,
  MONSTERS_DEPS,
  NAMES_DEPS,
  TRANSLATE_DEPS,
  acceptExtraction,
  addComics,
  addGuideVersionAction,
  badgesState,
  bannersState,
  eventsState,
  changelogState,
  characterCoverage,
  characterRoster,
  characterSheetState,
  currentCoupons,
  dashboardState,
  proposalState,
  effectNewId,
  effectsSearch,
  effectsState,
  extractorEntity,
  extractorOverview,
  extractorTarget,
  fillChangelogTemplate,
  fitNames,
  freezeMonster,
  freezePlan,
  gameTableSchema,
  gameTablesState,
  gearRecoState,
  generalGuideState,
  gitState,
  guideDraftState,
  guidesOverview,
  importContributionAction,
  integrateEntity,
  integrateItemAction,
  integrateMode,
  itemsSearch,
  itemsState,
  monsterSheetState,
  monstersRoster,
  namesState,
  planMode,
  previewChangelogEntry,
  previewGearBuilds,
  previewInline,
  pushMain,
  queryGameTable,
  rankState,
  resolveText,
  rewardOptions,
  saveBannerList,
  saveEventList,
  saveChangelogList,
  saveCharacterSheet,
  saveCouponList,
  saveEffects,
  saveGearReco,
  saveGeneralGuide,
  saveGuide,
  saveItems,
  saveMonsterKit,
  saveNames,
  saveRanks,
  searchRewards,
  searchVideos,
  spriteFile,
  translateNotes,
  videoMeta,
  type CharacterSheetChanges,
  type ComicBatch,
  type EffectChange,
  type GitState,
  type ItemChange,
  type NameChange,
  type Outcome,
  type RankChange,
  type Report,
} from './actions';
import { commitPaths } from './actions/git';
import { confirmTranslations, lateTexts } from './actions/late-texts';
import {
  REQUEST_BUDGET,
  REQUEST_EXAMPLES,
  REQUEST_EXAMPLES_MAX,
  discordSession,
  draftRequest,
  embedForm,
  embedTemplate,
  historyState,
  latestNotes,
  mergeHistory,
  noteSrcdoc,
  officialUrl,
  parseHistory,
  parsePalette,
  patchTemplate,
  requestExamples,
  requestNote,
  standardEmojis,
  type Draft,
  type HistoryFile,
  type Mode,
  type NotePost,
} from './discord';
import { COMIC_LANGS } from '@datagen/generators/comics';
import { entry, json, sendPage } from './entry';
import { QUICK_HOST, parsePeers } from './lan';
import {
  busyError,
  busyRefusal,
  commitPlan,
  newsPlan,
  patchState,
  promotePlan,
  refreshPlan,
  runGesture,
  stopJob,
  type Planned,
} from './patch';
import { guideBattle } from './guide-battle';
import { BENCH_MESSAGE, isBench, withBench } from './bench';
import { buildInlineRefs } from '@/lib/admin/inline-refs';
import { patchPostsReader } from './patch-posts';
import { monthlyReportState, markSent } from './monthly-report';
import { cloudflareConfig, cloudflareMissing } from './cloudflare';
import { siteReport, type Report as TrafficReport } from './report-data';
import { openMail } from './report-mail';
import { makeReport, reportPath } from './report-pdf';
import { parseVitalsQuery, webVitals } from './web-vitals';
import {
  PORT_RETRY_MS,
  createGestures,
  portBusy,
  quitAnswer,
  restartAnswer,
  restartQuick,
  takeRestartMark,
} from './restart';
import { assemblePage, resolveUiFile } from './ui-serve';
import { childEnv, draftModel, proposeDraft, runClaude } from './claude-draft';
import { acquirePatchJob, runningPatchJob } from '@/lib/admin/patch-runner';
import type { MonsterKitDisk } from '@/lib/admin/monster-kit';
import { getCharacterListItems } from '@/lib/data/characters';
import type { Banner, PromoCode } from '@/lib/admin/promo-banner-store';
import type { GearBuild } from '@contracts';

/**
 * Ce quick succède-t-il à un autre (« Relancer quick ») ? Alors il attend le
 * port au lieu de conclure « déjà lancé », et ne rouvre pas le navigateur.
 */
const RESTARTED = takeRestartMark(process.env, LAUNCH_ENV);

// Les stores lisent `process.env` (écrits pour Next, qui charge .env.local seul).
for (const [k, v] of Object.entries(loadEnvLocal())) process.env[k] ??= v;

const PORT = Number(process.env.QUICK_PORT ?? 4747);
/**
 * Les postes de dev (`DEV_PEERS`, cf. scripts/dev-caddy.mjs). Déclarés, quick
 * écoute sur le réseau pour que le Caddy de l'autre PC le relaie ; sinon il
 * reste sur la boucle locale. Les gardes sont dans `lan.ts` et `gate.ts`.
 */
const PEERS = parsePeers(process.env.DEV_PEERS);
/** Le poste qui sert, dit à la page et vérifié à chaque envoi (cf. `machine.ts`, `entry.ts`). */
const HOST = hostname();
/** La page : `index.html`, `tabs/<onglet>.html`, et ce que `GET /ui/…` sert. */
const UI = resolve(import.meta.dirname, 'ui');
/** Les outils d'édition de l'onglet Discord : un module que la page importe tel quel. */
const EDITOR = resolve(import.meta.dirname, 'discord-editor.mjs');
/** La palette d'emojis de l'onglet Discord, retouchée à la main. */
const PALETTE = resolve(import.meta.dirname, 'discord-palette.json');

/** Relue à chaque état, comme la page : la retoucher et rafraîchir suffit. */
function palette(): ReturnType<typeof parsePalette> {
  try {
    return parsePalette(JSON.parse(readFileSync(PALETTE, 'utf8')));
  } catch (e: unknown) {
    return { groups: [], error: `discord-palette.json illisible : ${String(e)}` };
  }
}

/**
 * Les consignes de « copier la demande », relues à chaque clic : un fichier
 * versionné que Sevih retouche à la main.
 */
const PROMPT = resolve(import.meta.dirname, 'discord-prompt.md');
/**
 * Les anciens résumés importés de Discord, appariés à leur note — donnée
 * LOCALE (`.quick/` est hors de git) : ni jeton ni rien d'autre que ces paires.
 */
const HISTORY = resolve('.quick/discord-history.json');

/** Absent ou illisible : pas d'historique — un nouvel import le refait. */
function readHistory(): HistoryFile | null {
  try {
    return parseHistory(JSON.parse(readFileSync(HISTORY, 'utf8')));
  } catch {
    return null;
  }
}

/**
 * Écrit à côté puis RENOMME (atomique sur un même disque) : une coupure en
 * cours d'écriture ne laisse pas un historique tronqué à la place du bon.
 */
function writeHistory(history: HistoryFile): void {
  mkdirSync(dirname(HISTORY), { recursive: true });
  const tmp = `${HISTORY}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(history, null, 2)}\n`);
  renameSync(tmp, HISTORY);
}

// Le jeton du bot reste dans cet objet : aucune route ne le renvoie. Le
// serveur de `DISCORD_GUILD_ID` n'est que celui proposé au premier lancement.
const discord = discordSession({
  token: process.env.DISCORD_BOT_TOKEN || undefined,
  guildId: process.env.DISCORD_GUILD_ID || undefined,
  fetch,
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
});

/**
 * Les notes officielles, lues à la PREMIÈRE demande de l'onglet Discord (7 Mo
 * de JSON que les autres gestes ne lisent jamais), puis relues dès que
 * `posts.json` change sur le disque : un « Get news » se voit sans redémarrer.
 * `QUICK_PATCH_POSTS` pointe un autre fichier (banc sur une copie).
 */
const patchPosts: () => Promise<NotePost[]> = patchPostsReader(
  process.env.QUICK_PATCH_POSTS ? resolve(process.env.QUICK_PATCH_POSTS) : undefined,
);

/** Images des notes : `get-news` les dépose ici, `pnpm images` les pousse sur R2. */
const NOTE_IMAGES = resolve('.assets-staging/images/patch-notes');
const IMG_BASE = process.env.NEXT_PUBLIC_IMG_BASE || 'https://img.outerpedia.com';
const IMAGE_TYPES = new Map([
  ['.webp', 'image/webp'],
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.gif', 'image/gif'],
]);

const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];

const mode = (v: unknown): Mode => (v === 'embed' ? 'embed' : 'simple');

/**
 * Ce que la page joint à CHAQUE demande de l'onglet Discord : le texte, le mode
 * et son formulaire, le serveur où poster, les serveurs dont on prend les emojis.
 */
const draft = (b: Record<string, unknown>): Draft => ({
  text: String(b.text ?? ''),
  mode: mode(b.mode),
  embed: embedForm(b.embed),
  guildId: String(b.guildId ?? ''),
  emojiGuilds: strings(b.emojiGuilds),
});

/** Corps JSON, plafonné — une planche de BD en base64 pèse déjà ~600 Ko. */
const MAX_BODY = 64 * 1024 * 1024;

async function body<T>(req: IncomingMessage): Promise<T> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > MAX_BODY) throw new Error('Corps trop volumineux.');
    chunks.push(c as Buffer);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as T;
}

/** Les chiffres du rapport mensuel, tels que lus en dernier : le PDF dit les mêmes que le mail. */
let lastReport: TrafficReport | null = null;

/**
 * Les gestes en cours : chaque `stream()` y compte le sien, sous sa route.
 * « Relancer quick » est refusé tant qu'il en court un (cf. `restart.ts`).
 */
const gestures = createGestures();
/** Une relance acceptée : la suivante est refusée (cf. `restartRefusal`). */
let restarting = false;

/**
 * Réponse en NDJSON — une ligne JSON par étape, ÉCRITE DÈS QU'ELLE ARRIVE, puis
 * une dernière ligne `{ done: … }` qui porte le résultat complet.
 *
 * Les gestes prennent des dizaines de secondes (conversion webp, deux
 * poussées R2, purge d'edge, commit git) et leur journal existait déjà — mais
 * rendu en BLOC au retour, il ne s'affichait qu'une fois tout fini. L'onglet
 * montrait donc un texte figé pendant deux minutes, sans rien qui distingue une
 * étape lente d'un plantage.
 *
 * `setNoDelay` : sans lui, Nagle peut garder une ligne de 40 octets le temps
 * d'en accumuler d'autres — c'est-à-dire exactement le temps qu'on veut couvrir.
 */
async function stream<T>(res: ServerResponse, run: (report: Report) => Promise<T>): Promise<void> {
  // Compté jusqu'au bout, échec compris : `track` décompte dans un `finally`.
  const label = new URL(res.req?.url ?? '/', 'http://quick').pathname;
  await gestures.track(label, async () => {
    res.socket?.setNoDelay(true);
    res.writeHead(200, {
      'content-type': 'application/x-ndjson; charset=utf-8',
      'cache-control': 'no-store',
    });
    const line = (o: unknown): void => void res.write(`${JSON.stringify(o)}\n`);
    try {
      line({ done: await run((step, doing) => line(doing ? { step, doing: true } : { step })) });
    } catch (e: unknown) {
      // Les en-têtes sont partis : plus question de répondre en 500, l'échec passe
      // par le journal comme le reste (le `catch` de `createServer` ne pourrait
      // plus qu'échouer sur des en-têtes déjà envoyés).
      line({ done: { ok: false, log: [String(e)] } });
    }
    res.end();
  });
}

/**
 * `stream` sous le verrou de « Patch » : ce geste écrit des fichiers qu'un autre
 * relirait à moitié faits, ou écraserait. Un travail en cours : 409, rien ne part.
 */
async function streamAlone<T>(
  res: ServerResponse,
  label: string,
  run: (report: Report) => Promise<T>,
): Promise<void> {
  const release = acquirePatchJob(label);
  if (!release) return json(res, { ok: false, error: busyError() }, 409);
  try {
    await stream(res, run);
  } finally {
    release();
  }
}

/**
 * Ce que rend un geste qui committe (et « Pousser »), avec l'état de git APRÈS
 * lui : la page y lit le compte du bouton « Pousser », sans rien redemander.
 * Joint même à un échec — un lot de rangs à moitié refusé a committé le reste.
 */
async function withGit<T extends Outcome>(
  run: T | Promise<T>,
): Promise<T & { git: GitState & { bench: boolean } }> {
  return { ...(await run), git: gitView() };
}

/** L'état de git que lit la page, avec `bench` : sur un banc, « Pousser » reste éteint (cf. `bench.ts`). */
const gitView = () => ({ ...gitState(), bench: isBench() });

/**
 * Un geste de la section « Patch » : un plan refusé répond 400, un travail déjà
 * en cours 409 — rien n'est lancé. Sinon la commande part, chaque ligne de sa
 * sortie est un `step` du flux, et `done` porte son issue (avec l'état de git
 * quand `git` : le commit, pour le compte de « Pousser »).
 */
async function patchGesture(res: ServerResponse, plan: Planned, git = false): Promise<void> {
  if ('error' in plan) return json(res, { ok: false, log: [plan.error] }, 400);
  const busy = busyRefusal();
  if (busy) return json(res, busy, 409);
  await stream(res, (report) => {
    const run = runGesture(plan, report);
    return git ? withGit(run) : run;
  });
}

interface RequestBody {
  noteId?: unknown;
  examples?: unknown;
}

/** La demande de premier jet pour une note : consignes, exemples, note, gabarit. */
async function requestFor(b: RequestBody) {
  const posts = await patchPosts();
  const post = posts.find((p) => p.lang === 'en' && String(p.id) === String(b.noteId ?? ''));
  if (!post) return { error: 'note inconnue', status: 404 };
  let instructions: string;
  try {
    instructions = readFileSync(PROMPT, 'utf8');
  } catch (e: unknown) {
    return { error: `scripts/quick/discord-prompt.md illisible : ${String(e)}`, status: 500 };
  }
  const wanted = Number.isInteger(b.examples)
    ? Math.min(REQUEST_EXAMPLES_MAX, Math.max(0, Number(b.examples)))
    : REQUEST_EXAMPLES;
  const history = readHistory();
  const state = historyState(history);
  return {
    ...draftRequest({
      instructions,
      examples: requestExamples(history, posts, wanted, String(post.id)),
      note: requestNote(post),
      template: patchTemplate(officialUrl(post)),
    }),
    wanted,
    budget: REQUEST_BUDGET,
    // De quoi dire POURQUOI il n'y a pas d'exemple, le cas échéant.
    summaries: state.count,
    paired: state.paired,
  };
}

async function route(req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
  if (req.method === 'GET' && url.pathname === '/') {
    // Relu et assemblé à chaque requête : éditer l'UI et rafraîchir suffit, pas
    // de redémarrage.
    const page = assemblePage(readFileSync(resolve(UI, 'index.html'), 'utf8'), (tab) => {
      const file = resolve(UI, 'tabs', `${tab}.html`);
      return existsSync(file) ? readFileSync(file, 'utf8') : null;
    });
    sendPage(res, page, HOST);
    return;
  }

  if (req.method === 'GET' && url.pathname.startsWith('/ui/')) {
    // Styles et modules de la page. `no-store`, comme l'éditeur ci-dessous :
    // rafraîchir doit suffire là aussi.
    const hit = resolveUiFile(UI, url.pathname.slice('/ui/'.length));
    if (!hit || !statSync(hit.file, { throwIfNoEntry: false })?.isFile())
      return json(res, { error: 'fichier inconnu' }, 404);
    res.writeHead(200, { 'content-type': hit.type, 'cache-control': 'no-store' });
    res.end(readFileSync(hit.file));
    return;
  }

  if (req.method === 'GET' && url.pathname === '/discord-editor.mjs') {
    // Relu à chaque requête, comme la page ; `no-store` : un module est mis en
    // cache par son adresse, et rafraîchir doit suffire là aussi.
    res.writeHead(200, {
      'content-type': 'text/javascript; charset=utf-8',
      'cache-control': 'no-store',
    });
    res.end(readFileSync(EDITOR, 'utf8'));
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/state') {
    const coupons = await currentCoupons();
    json(res, {
      coupons: coupons.list,
      couponsEtag: coupons.etag,
      couponsError: coupons.error,
      couponsRefreshed: coupons.refreshed,
      rewards: rewardOptions(),
      langs: COMIC_LANGS,
      // Plusieurs BD partent dans UN corps : la page refuse d'elle-même ce que
      // `body` couperait.
      maxUpload: MAX_BODY,
      hasYoutubeKey: Boolean(process.env.YOUTUBE_API_KEY),
      hasR2: Boolean(process.env.R2_BUCKET),
      hasDiscord: Boolean(process.env.DISCORD_BOT_TOKEN),
      // L'en-tête de la page : le port (le poste est dans `MACHINE_HEADER`), et
      // d'où viennent les images (icônes d'items, d'éléments, de classes, portraits).
      port: PORT,
      imgBase: IMG_BASE,
      // Le bouton « Pousser » : la branche et ses commits en attente.
      git: gitView(),
    });
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/ping') {
    // La lecture la plus légère : rien que le PID qui sert. La page la relit
    // après « Relancer quick » jusqu'à voir un autre PID que l'ancien.
    json(res, { ok: true, pid: process.pid, host: HOST });
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/git') {
    // L'état de git seul, sans attendre R2 comme `/api/state` — et sans réseau.
    json(res, gitView());
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/dashboard') {
    // L'accueil : l'inbox de l'admin, git, la version du jeu, les échéances.
    // Relu à chaque appel ; un bloc illisible est `null` avec sa raison dans
    // `errors`, les autres sont servis — pas un 500.
    json(res, withBench(await dashboardState()));
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/dashboard/proposal') {
    // Ce que le promote écrirait, d'après son dry-run : quelques secondes quand un
    // fichier a changé, d'où sa route. `?retry=1` relance un échec gardé.
    json(res, await proposalState({ retry: url.searchParams.get('retry') === '1' }));
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/badges') {
    // Les pastilles du menu : l'inbox du tableau de bord, comptée par section
    // de quick — elle seule, sans git, sans le client du jeu, sans R2.
    json(res, await badgesState());
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/push') {
    // « Pousser » : le seul geste qui pousse. Les enregistrements committent
    // (`commitPaths`), celui-ci envoie ce qui attend — et lance la CI. Sous le
    // verrou de la section « Patch » : pousser pendant une promotion ou un
    // commit serait un non-sens.
    const release = acquirePatchJob('git push');
    if (!release) return json(res, { ok: false, error: busyError() }, 409);
    try {
      await stream(res, (report) => withGit(pushMain(report)));
    } finally {
      release();
    }
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/patch/state') {
    // Ce que la section « Patch » montre au repos : le travail en cours, la
    // source, les versions, la reprise qui attend, le dépôt. Relu à chaque appel.
    // `bench` : sur un quick de banc, « commit des données » s'éteint (cf. `bench.ts`).
    json(res, withBench(patchState()));
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/patch/refresh') {
    // `pnpm datagen:patch` : pull, dump si le code a changé, extract, build,
    // promote en DRY. Jamais `--apply` par ici (cf. `refreshPlan`).
    await patchGesture(res, refreshPlan(await body<unknown>(req).catch(() => null)));
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/patch/promote') {
    // `{ apply: false }` : le dry-run, la revue ; `{ apply: true }` : la promotion.
    await patchGesture(res, promotePlan(await body<unknown>(req).catch(() => null)));
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/patch/commit') {
    // `pnpm commit --no-push` : contrôles, bump, images sur R2, commit LOCAL.
    await patchGesture(res, commitPlan(await body<unknown>(req).catch(() => null)), true);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/patch/news') {
    // « Get news » : `pnpm getNews` seul, corps non lu. Le script peut committer
    // les notes de patch : l'état de git suit, pour le compte de « Pousser ».
    await patchGesture(res, newsPlan(), true);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/patch/stop') {
    // « Arrêter » : SIGTERM au travail lancé d'ici. Le flux du geste se clôt seul.
    const out = stopJob();
    json(res, out, out.ok ? 200 : 409);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/coupons') {
    const { list, etag } = await body<{ list: PromoCode[]; etag: string | null }>(req);
    if (!etag)
      return json(res, { ok: false, log: ['Liste non chargée depuis R2 : recharger.'] }, 409);
    await stream(res, (report) => withGit(saveCouponList(list, etag, report)));
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/banners/state') {
    // Lu du disque à chaque appel, comme les rangs : `banner.json`, le jour UTC,
    // le roster, et ce que la table du jeu sait de plus (`game` à `null` et
    // `gameError` quand `.gamedata/parsed/` n'a pas la table — pas un 500).
    json(res, bannersState());
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/banners') {
    // La liste est l'ÉTAT COMPLET, comme dans l'admin ; `was` est ce que la page
    // avait chargé — un disque qui a bougé depuis refuse (`stale`) ; `changed`
    // nomme les bannières qui ont bougé, pour le message de commit.
    const { list, was, changed } = await body<{
      list: Banner[];
      was?: unknown;
      changed?: unknown;
    }>(req);
    await stream(res, (report) =>
      withGit(saveBannerList(list, was, strings(changed), BANNERS_DEPS, report)),
    );
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/events/state') {
    // Lu du disque à chaque appel, comme les bannières : `events.json` dans
    // l'ordre du fichier, le statut de chacun à l'instant du SERVEUR (pas à
    // l'horloge du navigateur), les libellés et les squelettes que la page
    // n'a pas à recopier, la base des images pour la cover.
    json(res, { ...eventsState(), imgBase: IMG_BASE, late: lateTexts() });
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/events') {
    // La liste est l'ÉTAT COMPLET, comme dans l'admin ; `was` est ce que la
    // page avait chargé — un disque qui a bougé depuis refuse (`stale`).
    // Validation AVANT toute écriture, puis le fichier, R2 (le site le lit au
    // runtime : l'événement paraît sans déploiement), UN commit.
    const { list, was } = await body<{ list?: unknown; was?: unknown }>(req);
    await stream(res, (report) => withGit(saveEventList(list, was, EVENTS_DEPS, report)));
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/events/preview') {
    // L'aperçu des textes d'un événement en cours de saisie : les segments que
    // le site rendra, dans la langue demandée (`previewInline`, celui de la
    // fiche perso). Rien ne s'écrit.
    const b = await body<{ texts?: unknown; lang?: unknown } | null>(req).catch(() => null);
    const out = await previewInline(b?.texts, b?.lang);
    json(res, out, 'error' in out ? 400 : 200);
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/changelog/state') {
    // Lu du disque à chaque appel, comme les bannières : `changelog.json`, le
    // jour UTC, le roster, les gabarits et les libellés des types et des liens.
    json(res, { ...changelogState(), late: lateTexts() });
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/changelog/fill') {
    // Un gabarit rempli (`?template=update&guide=…`, `?template=character&character=<id>`) :
    // de quoi poser une entrée en tête de liste. Rien ne s'écrit ; un gabarit
    // ou un perso inconnu : 400 `{ error }`.
    const { template, ...values } = Object.fromEntries(url.searchParams);
    const out = fillChangelogTemplate(template, values, CHANGELOG_DISK.today());
    json(res, out, 'error' in out ? 400 : 200);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/changelog/preview') {
    // L'aperçu : une entrée en cours d'édition, rendue comme la page
    // `/changelog` la montrera, dans la langue demandée. Rien ne s'écrit. Un
    // corps illisible ou un type inconnu : 400 `{ error }`, que le bloc affiche.
    const b = await body<{ entry?: unknown; lang?: unknown } | null>(req).catch(() => null);
    const out = await previewChangelogEntry(b?.entry, b?.lang);
    json(res, out, 'error' in out ? 400 : 200);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/changelog') {
    // La liste est l'ÉTAT COMPLET, comme dans l'admin ; `was` est ce que la page
    // avait chargé (la garde des bannières) ; `changed` porte les titres des entrées qui ont bougé, pour le message de commit. Pas de R2 :
    // le site lit le fichier au build.
    const { list, was, changed } = await body<{
      list?: unknown;
      was?: unknown;
      changed?: unknown;
    }>(req);
    await stream(res, (report) =>
      withGit(saveChangelogList(list, was, strings(changed), CHANGELOG_DEPS, report)),
    );
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/monthly-report/state') {
    // Les entrées publiées du journal, prêtes pour le mail, et le dernier envoi.
    json(res, monthlyReportState());
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/monthly-report/traffic') {
    // Une lecture RÉELLE chez Cloudflare, sur un clic seulement. Jamais le jeton.
    try {
      lastReport = await siteReport(cloudflareConfig(process.env));
      json(res, lastReport);
    } catch (e: unknown) {
      json(res, { error: e instanceof Error ? e.message : String(e) }, 502);
    }
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/monthly-report/pdf') {
    // N'écrit que `.quick/reports/` ; les chiffres sont ceux de la dernière
    // lecture, jamais ceux que la page enverrait.
    const b = await body<Record<string, unknown> | null>(req).catch(() => null);
    json(res, await makeReport(lastReport, b ?? {}));
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/monthly-report/mail') {
    // Ouvre une fenêtre de rédaction sur CE poste : rien ne part d'ici.
    const b = await body<Record<string, unknown> | null>(req).catch(() => null);
    json(res, await openMail(b ?? {}));
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/monthly-report/pdf') {
    const month = url.searchParams.get('month') ?? '';
    const file = reportPath(month);
    if (!file || !existsSync(file)) return json(res, { error: 'rapport inconnu' }, 404);
    res.writeHead(200, {
      'content-type': 'application/pdf',
      'content-disposition': `attachment; filename="outerpedia-report-${month}.pdf"`,
      'cache-control': 'no-store',
    });
    res.end(readFileSync(file));
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/web-vitals/state') {
    // Ce qui manque pour lire Cloudflare ; rien n'est demandé.
    json(res, { missing: cloudflareMissing(process.env) });
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/web-vitals') {
    // Une lecture RÉELLE chez Cloudflare, sur un geste seulement. Jamais le jeton.
    const query = parseVitalsQuery(url.searchParams);
    if (!query) return json(res, { error: 'filtre illisible' }, 400);
    try {
      json(res, await webVitals(cloudflareConfig(process.env), query));
    } catch (e: unknown) {
      json(res, { error: e instanceof Error ? e.message : String(e) }, 502);
    }
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/monthly-report/sent') {
    // N'écrit que `.quick/monthly-report.json` : ni commit, ni envoi.
    const b = await body<{ to?: unknown; ids?: unknown } | null>(req).catch(() => null);
    json(res, markSent(b?.to, strings(b?.ids)));
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/comics') {
    // Sous le verrou de « Pousser » et du commit des données : deux envois R2 à la
    // fois partageraient la même liste de fichiers et le même `pushed.json`.
    const { batches } = await body<{ batches: ComicBatch[] }>(req);
    return streamAlone(res, 'envoi des BD', (report) => withGit(addComics(batches, report)));
  }

  if (req.method === 'GET' && url.pathname === '/api/rewards') {
    // Cherché ICI, pas dans la page : le classement par pertinence est celui du
    // picker de l'admin, et une seule copie ne peut pas diverger de l'autre.
    json(res, { hits: searchRewards(url.searchParams.get('q') ?? '') });
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/youtube') {
    // « Chercher sur la chaîne officielle » de la carte Vidéos d'une fiche de
    // perso et du sous-onglet Vidéos d'un guide : cinq candidats, 100 unités
    // de quota par appel. Une lecture.
    const q = url.searchParams.get('q')?.trim();
    if (!q) return json(res, { error: 'requête vide' }, 400);
    json(res, { candidates: await searchVideos(q) });
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/ranks') {
    // À part de `/api/state` : celui-ci attend R2 (les codes promo), et l'onglet
    // se recharge après chaque enregistrement — le disque fait foi.
    // La sous-classe du roster part avec chaque ligne : la table en montre l'icône.
    const ranks = rankState();
    const subClass = new Map(getCharacterListItems().map((c) => [c.id, c.subClass ?? '']));
    json(res, {
      ...ranks,
      rows: ranks.rows.map((row) => ({ ...row, subClass: subClass.get(row.id) ?? '' })),
    });
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/ranks') {
    const { changes } = await body<{ changes: RankChange[] }>(req);
    await stream(res, (report) => withGit(saveRanks(changes, report)));
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/character/roster') {
    // Le roster de la « Fiche perso », pour son picker de héros : lu une fois
    // par la page, pas à chaque perso ouvert.
    json(res, characterRoster());
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/character/coverage') {
    // Le récap de la curation, pour l'arrivée sur la « Fiche perso » sans
    // perso : par champ, combien de persos le portent et lesquels ne l'ont
    // pas. Gardé en mémoire tant qu'aucun des curés lus n'a bougé ; la page le
    // relit à chaque retour.
    json(res, characterCoverage());
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/character/state') {
    // La fiche du perso de `?id=`, lue du disque à chaque appel : sa ligne du
    // roster, son entrée curée entière, ses rangs et les listes de leurs menus,
    // ce que les tags inline peuvent viser, son kit (cartes de skills, chips
    // masquées et ajoutées, catalogue des effets), son EE (`null` s'il n'en a
    // pas : l'item, ses rangs, ses chips, ses passifs).
    const out = await characterSheetState(url.searchParams.get('id') ?? '');
    if ('error' in out) return json(res, { error: out.error }, 404);
    json(res, { ...out, late: lateTexts() });
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/character') {
    // UN enregistrement pour toute la fiche : les rangs par le plan de Rangs
    // (ceux de l'EE et ses chips en une seule écriture), puis les champs hors
    // rangs (pros / cons et synergies compris, leurs tags inline contrôlés),
    // puis les chips de skills, puis un commit au nom du perso.
    const { id, changes } = await body<{ id: string; changes: CharacterSheetChanges }>(req);
    await stream(res, (report) =>
      withGit(saveCharacterSheet(String(id ?? ''), changes, CHARACTER_SHEET_DEPS, report)),
    );
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/character/preview') {
    // L'aperçu des pros, des cons et des raisons de synergie en cours de
    // saisie : chaque texte en segments, tels que le site les rend dans la
    // langue demandée. Rien ne s'écrit. Un corps illisible ou une forme
    // fausse : 400 `{ error }`, que la page affiche.
    const b = await body<{ texts?: unknown; lang?: unknown } | null>(req).catch(() => null);
    const out = await previewInline(b?.texts, b?.lang);
    json(res, out, 'error' in out ? 400 : 200);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/character/video-meta') {
    // « ＋ vidéo » par URL ou par id, de la fiche d'un perso comme d'un guide :
    // la plateforme, l'id et — YouTube — ses métadonnées (`resolveVideo`) ; une
    // VOD Twitch ou une vidéo Bilibili porte le `title` saisi, sans appel
    // réseau. Une LECTURE — rien ne s'écrit, la page pose l'entrée dans sa
    // liste, qui part avec « Enregistrer ». Un refus : 400 `{ error }`, que la
    // page affiche.
    const b = await body<{ input?: unknown; title?: unknown } | null>(req).catch(() => null);
    const out = await videoMeta(b?.input, b?.title);
    json(res, out, 'error' in out ? 400 : 200);
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/gear-reco/state') {
    // Lu du disque à chaque appel, comme les rangs : presets, listes des
    // sélecteurs et icônes de stat (`statIcons`, pour l'aperçu), plus les
    // builds du perso de `?id=` quand il est donné — un perso du roster, celui
    // de la fiche.
    const id = url.searchParams.get('id') ?? undefined;
    if (id !== undefined && !characterRoster().roster.some((c) => c.id === id))
      return json(res, { error: `perso inconnu : ${id}` }, 404);
    json(res, { ...gearRecoState(id), late: lateTexts() });
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/gear-reco') {
    const { id, builds, was } = await body<{
      id: string;
      builds: GearBuild[];
      was?: GearBuild[];
    }>(req);
    await stream(res, (report) =>
      withGit(saveGearReco(String(id ?? ''), builds, GEAR_RECO_DEPS, report, was)),
    );
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/gear-reco/preview') {
    // L'aperçu : les builds en cours d'édition, résolus comme la fiche perso
    // les montrera, dans la langue demandée. Rien ne s'écrit. Un corps
    // illisible ou une forme fausse : 400 `{ error }`, que le bloc affiche —
    // jamais le 500 du `catch` de `createServer`.
    const b = await body<{ builds?: unknown; lang?: unknown } | null>(req).catch(() => null);
    const out = await previewGearBuilds(b?.builds, b?.lang);
    json(res, out, 'error' in out ? 400 : 200);
    return;
  }

  if (
    req.method === 'POST' &&
    (url.pathname === '/api/translate' || url.pathname === '/api/gear-reco/translate')
  ) {
    // « Traduire » : des textes anglais vers les cinq autres langues, d'UN
    // appel — les notes d'un perso (Gear reco, sous son adresse d'origine, qui
    // reste), le titre et les puces d'une entrée du journal. Aucun texte ne
    // s'écrit ici — la page pose le résultat dans son modèle, « Enregistrer »
    // fait le reste. Seule la liste des textes à retraduire se vide, dans son
    // commit, quand une traduction en retard est rendue à l'identique. Sans clé ou sur un refus du moteur : `{ error }`, que le bouton
    // affiche.
    const { texts } = await body<{ texts?: unknown }>(req);
    const sent = strings(texts);
    const out = await translateNotes(sent, TRANSLATE_DEPS);
    if ('error' in out) return json(res, out, 500);
    const done = confirmTranslations(sent, out.results);
    if (!done.length) return json(res, out);
    const commit = await withGit(commitPaths(done, 'chore(quick): textes à retraduire'));
    json(res, { ...out, git: commit.git, glossary: [...(out.glossary ?? []), ...commit.log] });
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/gamedata/tables') {
    // Le catalogue de `.gamedata/parsed/` et, par table, qui la lit. L'usage est
    // calculé une fois par processus ; `?recompute=1` (« Recalculer ») relit
    // les sources. Sans données du jeu : liste vide et `error`, pas un 500.
    json(res, gameTablesState(GAME_TABLES_DISK, url.searchParams.has('recompute')));
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/gamedata/table') {
    // Une page d'une table brute (`?name=&q=&col=&exact=&page=&resolve=`) : la
    // recherche et la pagination de l'admin, au serveur. Nom invalide : 400 ;
    // table inconnue : 404.
    const { name = '', ...query } = Object.fromEntries(url.searchParams);
    const out = queryGameTable(name, query);
    if ('error' in out) return json(res, { error: out.error }, out.status);
    json(res, out);
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/gamedata/schema') {
    // Le schéma effectif d'une table et ses liens croisés, sans ses lignes.
    const out = gameTableSchema(url.searchParams.get('name') ?? '');
    if ('error' in out) return json(res, { error: out.error }, out.status);
    json(res, out);
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/names/state') {
    // Lu du disque à chaque appel, comme les rangs : le roster, ses noms, son
    // nom court, ses alias, et le verdict « déborde » du site, par langue.
    json(res, namesState());
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/names/fit') {
    // Le verdict en direct de la saisie : la règle du site, rien ne s'écrit.
    const b = await body<{ texts?: unknown } | null>(req).catch(() => null);
    json(res, fitNames(b?.texts));
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/names') {
    const { changes } = await body<{ changes: NameChange[] }>(req);
    await stream(res, (report) => withGit(saveNames(changes, NAMES_DEPS, report)));
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/effects/state') {
    // Lu du disque à chaque appel, comme les noms : le catalogue des effets
    // tel que l'admin le range (paires buff ↔ debuff, orphelins), l'extrait et
    // l'entrée curée de chacun, les familles, les langues, le dossier d'icônes.
    json(res, effectsState());
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/effects/search') {
    // La recherche (`?q=`) : la règle de l'admin, jouée au serveur. Par effet
    // qui répond, le champ qui a répondu. Rien ne s'écrit.
    json(res, effectsSearch(url.searchParams.get('q')));
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/effects/id') {
    // « ＋ effet » : l'id que donnerait la saisie (`?raw=`), et s'il est pris.
    json(res, effectNewId(url.searchParams.get('raw')));
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/effects') {
    // Un lot d'entrées curées (une création = `create`, sur un id nouveau) :
    // le store de l'admin par effet, puis un commit du fichier curé.
    const { changes } = await body<{ changes: EffectChange[] }>(req);
    await stream(res, (report) => withGit(saveEffects(changes, EFFECTS_DEPS, report)));
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/monsters/roster') {
    // Le roster de l'onglet « Monstres », pour son picker : les monstres des
    // guides, puis ceux du site. Gardé en mémoire tant que rien n'a bougé ; la
    // page le lit à sa première venue, pas au démarrage.
    json(res, monstersRoster());
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/monsters/state') {
    // La fiche du monstre de `?id=`, lue du disque à chaque appel : sa ligne
    // et ses guides, les cartes de son kit et leurs chips, ce que le curé en
    // dit, le catalogue des effets, les skills que d'autres monstres partagent.
    const out = monsterSheetState(url.searchParams.get('id') ?? '');
    if ('error' in out) return json(res, { error: out.error }, 404);
    json(res, out);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/monsters') {
    // Le câblage des chips d'UN monstre : contrôlé contre son kit, écrit par le
    // store de l'admin, puis un commit du fichier curé au nom du monstre.
    const { id, changes, was } = await body<{
      id: string;
      changes: unknown;
      was: Partial<MonsterKitDisk>;
    }>(req);
    await stream(res, (report) =>
      withGit(saveMonsterKit(String(id ?? ''), changes, was, MONSTERS_DEPS, report)),
    );
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/guides') {
    // La vue d'ensemble de la section « Guides » : par catégorie vivante (ou
    // toutes avec `?hidden=1`), ses guides — titre, date, versions, caché,
    // éditable ou « contenu en code », le boss ou le combat. Relue du disque.
    json(res, guidesOverview(GUIDES_DEPS, url.searchParams.has('hidden')));
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/guides/state') {
    // L'état du guide `?cat=&slug=`, lu du disque à chaque appel : son
    // brouillon (celui de l'admin), ses textes de meta, sa spec, les options de
    // ses pickers, les refs des tags, ses pins en lecture.
    const out = await guideDraftState(
      url.searchParams.get('cat') ?? '',
      url.searchParams.get('slug') ?? '',
    );
    if ('error' in out) return json(res, { error: out.error }, 404);
    json(res, { ...out, late: lateTexts() });
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/inline-refs') {
    // Les refs de la barre des tags inline (ui/tag-bar.mjs) : celles du champ
    // éditorial du site (`buildInlineRefs`), en lecture seule.
    json(res, buildInlineRefs());
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/guides/battle') {
    // Le panneau « Combat » de l'éditeur : le boss et les monstres des donjons
    // `?dungeons=a,b` (ceux du guide), la vue de la carte de boss du site, en
    // lecture seule — rien ne s'écrit.
    const ids = (url.searchParams.get('dungeons') ?? '').split(',').filter(Boolean);
    json(res, guideBattle(ids.slice(0, 8)));
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/guides/preview') {
    // L'aperçu des textes d'un guide en cours de saisie : les segments que le
    // site rendra, dans la langue demandée (`previewInline`, celui de la
    // fiche perso). Rien ne s'écrit.
    const b = await body<{ texts?: unknown; lang?: unknown } | null>(req).catch(() => null);
    const out = await previewInline(b?.texts, b?.lang);
    json(res, out, 'error' in out ? 400 : 200);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/guides/version') {
    // « ＋ version » : écrit le dossier de la version, ne committe PAS — le
    // prochain « Enregistrer » l'emporte. Rend le brouillon relu.
    const { category, slug, newKey, fromKey, name } = await body<Record<string, unknown>>(req);
    const out = await addGuideVersionAction(
      String(category ?? ''),
      String(slug ?? ''),
      newKey,
      fromKey,
      name,
    );
    json(res, out, out.ok ? 200 : 400);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/guides') {
    // « Enregistrer » d'un guide : tout le brouillon et ses textes de meta,
    // contrôlés puis écrits par les stores de l'admin, le stamp de la date,
    // UN commit `chore(guides): <catégorie>/<slug>`.
    const { category, slug, draft, meta, was } = await body<Record<string, unknown>>(req);
    await stream(res, (report) =>
      withGit(
        saveGuide(
          String(category ?? ''),
          String(slug ?? ''),
          { draft, meta, was },
          GUIDES_DEPS,
          report,
        ),
      ),
    );
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/guides/general') {
    // L'état d'un guide GÉNÉRAL à fragment éditable (`?slug=`), lu du disque
    // à chaque appel : sa forme (les onglets, les blocs, les champs — c'est
    // elle que la page rend), ses données telles que son store les lit, le
    // roster, les paliers, les refs.
    const out = generalGuideState(url.searchParams.get('slug') ?? '', GENERAL_GUIDES_DEPS);
    if ('error' in out) return json(res, { error: out.error }, 404);
    json(res, { ...out, late: lateTexts() });
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/guides/general') {
    // « Enregistrer » d'un guide général : ses données entières, contrôlées
    // sur la forme puis écrites par son store (pour les shops : le curé, le
    // dérivé régénéré, l'éditorial), le stamp de la date, UN commit
    // `chore(guides): general-guides/<slug>`.
    const { slug, data, was } = await body<Record<string, unknown>>(req);
    await stream(res, (report) =>
      withGit(saveGeneralGuide(String(slug ?? ''), { data, was }, GENERAL_GUIDES_DEPS, report)),
    );
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/guides/import') {
    // « Importer une contribution » : le JSON d'un outil `/contribute/*`, remis
    // tel quel à `importContribution` de l'admin (routé par son `kind`,
    // fusionné, retraduit, écrit), puis ce qu'il a écrit committé d'un coup,
    // `chore(guides): import <kind>`.
    const { contribution } = await body<{ contribution?: unknown }>(req);
    await stream(res, (report) =>
      withGit(importContributionAction(contribution, GENERAL_GUIDES_DEPS, report)),
    );
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/extractor') {
    // La vue d'ensemble de l'extraction : les cibles du registre (`TARGETS`) et leurs comptes (ceux
    // de l'inbox, mémoïsés), le fichier committé de chacune, ce que les
    // monstres portent hors du site, et « Skills de monstres », en lecture ;
    // sans tables du jeu, des zéros et la raison. Rien ne s'écrit.
    json(res, await extractorOverview());
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/extractor/target') {
    // Une cible (`?id=`) : ses entités nommées et classées, filtrées par
    // `?status=` (`offsite` : les monstres hors du périmètre du site, à la
    // place) et `?q=`, chacune avec son diff en arbre, et la signature
    // `was` de ce que l'écran voit. Le moteur de revue est importé ici.
    const out = await extractorTarget(url.searchParams.get('id') ?? '', {
      status: url.searchParams.get('status'),
      q: url.searchParams.get('q'),
    });
    if ('error' in out) return json(res, { error: out.error }, out.status);
    json(res, out);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/extractor/accept') {
    // « Confirmer l'extraction » (`mode: 'all'`) ou « Appliquer les retouches
    // mineures » (`mode: 'minor'`) d'une cible, puis UN commit du fichier :
    // refusé avant d'écrire sans tables du jeu ou si `was` a bougé (`stale`).
    const { id, mode, was } = await body<{ id?: unknown; mode?: unknown; was?: unknown }>(req);
    return streamAlone(res, 'intégration', (report) =>
      withGit(acceptExtraction(String(id ?? ''), { mode, was }, EXTRACTOR_DEPS, report)),
    );
  }

  if (req.method === 'POST' && url.pathname === '/api/extractor/item') {
    // « Intégrer » ou « Retirer » un item de la revue, puis UN commit — même
    // porte que les acceptations.
    const { key, was } = await body<{ key?: unknown; was?: unknown }>(req);
    return streamAlone(res, 'intégration', (report) =>
      withGit(integrateItemAction(key, was, EXTRACTOR_DEPS, report)),
    );
  }

  if (req.method === 'GET' && url.pathname === '/api/extractor/entity') {
    // La fiche d'une entité (`?target=&key=`) : son statut et son diff, le
    // frais selon la cible (perso, monstre, équipement par famille), le plan
    // de son intégration, les liens croisés, `was`. Rien ne s'écrit.
    const out = await extractorEntity(
      url.searchParams.get('target') ?? '',
      url.searchParams.get('key') ?? '',
    );
    if ('error' in out) return json(res, { error: out.error }, out.status);
    json(res, out);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/extractor/integrate') {
    // « Intégrer » une entité (perso, monstre, équipement), puis UN commit —
    // la porte de F20 (tables, `was`), et le refus « date de sortie
    // manquante » d'un perso, avant d'écrire.
    const { target, key, was } = await body<{ target?: unknown; key?: unknown; was?: unknown }>(
      req,
    );
    return streamAlone(res, 'intégration', (report) =>
      withGit(integrateEntity(String(target ?? ''), key, was, EXTRACTOR_DEPS, report)),
    );
  }

  if (req.method === 'GET' && url.pathname === '/api/extractor/mode') {
    // Le PLAN d'« Intégrer un mode » (`?mode=`) : les monstres qui seraient
    // écrits, leur nombre, le message du commit, `was`. Rien ne s'écrit.
    const out = await planMode(url.searchParams.get('mode'));
    if ('error' in out) return json(res, { error: out.error }, out.status);
    json(res, out);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/extractor/mode') {
    // « Intégrer un mode » : tous ses monstres et leurs adds, puis UN commit.
    const { mode, was } = await body<{ mode?: unknown; was?: unknown }>(req);
    return streamAlone(res, 'intégration', (report) =>
      withGit(integrateMode(mode, was, EXTRACTOR_DEPS, report)),
    );
  }

  if (req.method === 'GET' && url.pathname === '/api/extractor/freeze') {
    // Le PLAN de « Figer et ré-épingler » un monstre (`?id=`) : la clé à
    // venir, l'état de HEAD, les guides touchés, gardés, en attente, les
    // fichiers sales qui feraient refuser, `was`. Rien ne s'écrit.
    const out = await freezePlan(url.searchParams.get('id'));
    if ('error' in out) return json(res, { error: out.error }, out.status);
    json(res, out);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/extractor/freeze') {
    // « Figer » : le plan recalculé et comparé à `was`, le refus « working
    // tree sale », puis l'archive, le ré-épinglage, le stamp des guides
    // touchés et UN commit.
    const { id, label, was } = await body<{ id?: unknown; label?: unknown; was?: unknown }>(req);
    return streamAlone(res, 'figeage', (report) =>
      withGit(freezeMonster(id, { label, was }, FREEZE_DEPS, report)),
    );
  }

  if (req.method === 'GET' && url.pathname.startsWith('/api/sprite/')) {
    // Un sprite BRUT de `.gamedata/extracted/images`, par basename — ce que
    // le panneau admin servait par sa propre route : les vignettes `MT_*` des
    // monstres, les fonds de slot, les icônes des skills frais, que le site
    // n'a pas (encore). Lecture seule ; 404 pour un sprite absent.
    const hit = spriteFile(decodeURIComponent(url.pathname.slice('/api/sprite/'.length)));
    if (!hit) return json(res, { error: 'sprite inconnu' }, 404);
    res.writeHead(200, { 'content-type': hit.type, 'cache-control': 'public, max-age=86400' });
    res.end(readFileSync(hit.file));
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/items/state') {
    // Le catalogue d'items, relu du DISQUE à chaque appel (`items.json` change
    // à chaque rebake) sous l'overlay du curé, les sprites à intégrer, les
    // comptes, et `canBake` : les tables du jeu que l'enregistrement exige.
    json(res, itemsState());
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/items/search') {
    // La recherche (`?q=`) : la règle d'Effets, sur l'id et le nom anglais.
    // Par item qui répond, le champ qui a répondu. Rien ne s'écrit.
    json(res, itemsSearch(url.searchParams.get('q')));
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/items/text') {
    // « clé… » : le texte du jeu sous la clé de `?key=`, dans les six langues.
    json(res, resolveText(url.searchParams.get('key')));
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/items') {
    // Un lot d'entrées curées (une création = `create`, sur un id nouveau) :
    // refusé avant toute écriture sans tables du jeu ; sinon le store de
    // l'admin puis le rebake par item, et UN commit du curé et du catalogue.
    const { changes } = await body<{ changes: ItemChange[] }>(req);
    await stream(res, (report) => withGit(saveItems(changes, ITEMS_DEPS, report)));
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/discord/state') {
    // `?reload=1` : le bouton « recharger la liste » — tout ce qui a été lu de
    // Discord est oublié et relu.
    json(res, {
      ...(await discord.state(url.searchParams.has('reload'))),
      notes: latestNotes(await patchPosts()),
      standard: standardEmojis(),
      palette: palette(),
      history: historyState(readHistory()),
      requestExamples: { default: REQUEST_EXAMPLES, max: REQUEST_EXAMPLES_MAX },
    });
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/discord/channels') {
    json(res, await discord.channels(url.searchParams.get('guild') ?? ''));
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/discord/emojis') {
    // Les emojis des serveurs COCHÉS, et d'eux seuls ; chacun lu une fois.
    const { guilds } = await body<{ guilds?: unknown }>(req);
    json(res, await discord.emojis(strings(guilds)));
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/discord/note') {
    const id = url.searchParams.get('id');
    const post = (await patchPosts()).find((p) => p.lang === 'en' && String(p.id) === id);
    if (!post) return json(res, { error: 'note inconnue' }, 404);
    const link = officialUrl(post);
    json(res, {
      url: link,
      srcdoc: noteSrcdoc(post.content),
      template: patchTemplate(link),
      embedTemplate: embedTemplate(link),
    });
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/discord/history') {
    // L'état lu dans le fichier : rien n'est demandé à Discord.
    json(res, historyState(readHistory()));
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/discord/history') {
    // « importer mes anciens résumés » : LIT l'historique du salon choisi, et
    // n'écrit que `.quick/discord-history.json`.
    const b = await body<Record<string, unknown>>(req);
    const posts = await patchPosts();
    await stream(res, async (report) => {
      const out = await discord.history(
        { guildId: String(b.guildId ?? ''), channelId: String(b.channelId ?? '') },
        posts,
        report,
      );
      if (!out.history) return { ok: out.ok, log: out.log };
      const merged = mergeHistory(readHistory(), out.history);
      writeHistory(merged);
      const written = `écrit dans .quick/discord-history.json — ${merged.summaries.length} résumé(s) en tout.`;
      report(written);
      return { ok: true, log: [...out.log, written], history: historyState(merged) };
    });
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/discord/request') {
    // « copier la demande » : le texte à coller dans claude.ai. Tout vient du
    // disque — consignes, historique, notes — et RIEN ne part sur le réseau.
    const r = await requestFor(await body<RequestBody>(req));
    json(res, 'error' in r ? { error: r.error } : r, 'error' in r ? r.status : 200);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/discord/draft') {
    // « proposer un brouillon » : la MÊME demande, donnée à Claude Code lancé
    // sans fenêtre, sous l'abonnement de Sevih (cf. `claude-draft.ts`).
    const r = await requestFor(await body<RequestBody>(req));
    if ('error' in r) return json(res, { ok: false, log: [r.error] }, r.status);
    const model = draftModel(process.env.QUICK_DRAFT_MODEL);
    const env = childEnv(process.env, Object.keys(loadEnvLocal()));
    await stream(res, (report) =>
      proposeDraft(r.text, { run: (prompt) => runClaude(prompt, { model, env }), model }, report),
    );
    return;
  }

  if (req.method === 'GET' && url.pathname.startsWith('/images/patch-notes/')) {
    // Les images du cadre de la note. Le staging local d'abord : une note
    // scrapée ce matin n'est pas encore sur R2 (elle y part avec `pnpm commit`).
    // Sinon leur origine publique, par redirection — rien n'est relayé d'ici.
    const name = url.pathname.slice('/images/patch-notes/'.length);
    const type = IMAGE_TYPES.get(extname(name).toLowerCase());
    if (!type || !/^[A-Za-z0-9_-][A-Za-z0-9._-]*$/.test(name))
      return json(res, { error: 'image inconnue' }, 404);
    const file = resolve(NOTE_IMAGES, name);
    if (existsSync(file)) {
      res.writeHead(200, { 'content-type': type, 'cache-control': 'max-age=3600' });
      res.end(readFileSync(file));
    } else {
      res.writeHead(302, { location: `${IMG_BASE}/images/patch-notes/${name}` });
      res.end();
    }
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/discord/preview') {
    // Rendu ICI, pas dans la page : une seule implémentation du markdown de
    // Discord, celle que les tests couvrent — et la même conversion d'emojis
    // et le même découpage que l'envoi.
    json(res, discord.preview(draft(await body<Record<string, unknown>>(req))));
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/discord/send') {
    const b = await body<Record<string, unknown>>(req);
    await stream(res, (report) =>
      discord.send(
        {
          ...draft(b),
          channelId: String(b.channelId ?? ''),
          suppressEmbeds: b.suppressEmbeds !== false,
          already: strings(b.already),
          total: typeof b.total === 'number' ? b.total : undefined,
        },
        report,
      ),
    );
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/discord/edit') {
    const b = await body<Record<string, unknown>>(req);
    const posted = (b.posted && typeof b.posted === 'object' ? b.posted : {}) as Record<
      string,
      unknown
    >;
    await stream(res, (report) =>
      discord.edit(
        {
          ...draft(b),
          channelId: String(b.channelId ?? ''),
          suppressEmbeds: b.suppressEmbeds !== false,
          ids: strings(b.ids),
          // Où et comment le message est parti : la page l'a gardé à l'envoi.
          posted: {
            guildId: String(posted.guildId ?? ''),
            channelId: String(posted.channelId ?? ''),
            mode: mode(posted.mode),
          },
        },
        report,
      ),
    );
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/quit') {
    // Lancé par l'icône, l'outil n'a PAS de fenêtre : sans ce bouton, l'arrêter
    // demandait un `pkill` (et le motif évident tue le shell qui le tape).
    // Refusé (409) tant qu'un geste court, comme la relance. Sinon on répond
    // d'abord, on coupe une fois la réponse partie.
    const out = quitAnswer({
      patchJob: runningPatchJob(),
      gestures: gestures.running(),
      restarting,
    });
    json(res, out.body, out.status);
    if (!out.quit) return;
    res.on('finish', () => {
      server.close();
      process.exit(0);
    });
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/restart') {
    // « Relancer quick » : un geste, refusé (409) tant qu'un autre court — le
    // verrou de « Patch » ou un geste qui stream. Sinon on répond d'abord, et
    // la relance part une fois la réponse partie (cf. `restart.ts`).
    const busy = () => ({ patchJob: runningPatchJob(), gestures: gestures.running() });
    const out = restartAnswer({ ...busy(), restarting }, process.pid, HOST);
    json(res, out.body, out.status);
    if (!out.restart) return;
    restarting = true;
    res.on('finish', () => {
      void restartQuick({
        execPath: process.execPath,
        execArgv: process.execArgv,
        argv: process.argv,
        env: LAUNCH_ENV,
        cwd: process.cwd(),
        server,
        spawn,
        exit: (code) => process.exit(code),
        say: (line) => console.log(line),
        busy,
      });
    });
    return;
  }

  json(res, { error: 'route inconnue' }, 404);
}

/**
 * Ouvre la page dans le navigateur par défaut (détaché : l'outil n'attend pas).
 *
 * L'ouvreur n'a pas de nom commun : `xdg-open` sous Linux, `start` sous Windows
 * — et `start` n'est pas un exécutable mais une COMMANDE INTERNE de cmd, d'où
 * le `cmd /c` et son premier argument vide (que `start` prend pour le titre de
 * fenêtre : sans lui, il avalerait l'URL comme titre et n'ouvrirait rien).
 */
function openBrowser(): void {
  const url = `http://localhost:${PORT}/`;
  const [cmd, args] =
    process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : ['xdg-open', [url]];
  spawn(cmd, args, { detached: true, stdio: 'ignore' }).unref();
}

const server = createServer(
  entry({ port: PORT, peers: PEERS, host: HOST, machines: process.env.QUICK_MACHINES, route }),
);

/** Les refus du port essuyés par un quick relancé. */
let portTries = 0;

server.on('error', (e: NodeJS.ErrnoException) => {
  // Relancé : l'ancien quick rend le port, on l'attend quelques secondes.
  if (e.code === 'EADDRINUSE' && RESTARTED) {
    const next = portBusy(++portTries, PORT);
    if (next.say) (next.retry ? console.log : console.error)(next.say);
    if (!next.retry) process.exit(1);
    setTimeout(listen, PORT_RETRY_MS);
    return;
  }
  // Instance déjà en place : on lui rend la main plutôt que d'échouer.
  if (e.code === 'EADDRINUSE') {
    console.log(`quick tourne déjà sur ${PORT} — ouverture du navigateur.`);
    openBrowser();
    process.exit(0);
  }
  throw e;
});

// Le 502 de « réponse interrompue » : Caddy (`Caddyfile.dev`, `(bascule)`)
// garde ses connexions oisives vers quick 2 min (son défaut), quick les fermait
// à 5 s (celui de Node). Une requête envoyée sur une connexion que quick vient
// de fermer rend un 502 au corps vide, et Caddy ne rejoue que les GET : un POST
// (un envoi Discord, un enregistrement) n'est rejoué par personne. Quick ferme
// donc APRÈS Caddy — la connexion oisive est toujours fermée côté Caddy, jamais
// réutilisée morte. `headersTimeout` doit dépasser `keepAliveTimeout` (sinon
// une connexion oisive peut être coupée pendant la lecture des en-têtes) et
// reste sous `requestTimeout` (300 s, inchangé). En accès direct
// (`localhost:4747`), le navigateur gère ses connexions : rien ne change.
server.keepAliveTimeout = 125_000;
server.headersTimeout = 130_000;

function listen(): void {
  server.listen(PORT, PEERS.length ? '0.0.0.0' : '127.0.0.1');
}

server.on('listening', () => {
  console.log(
    `quick → http://localhost:${PORT}/${RESTARTED ? ` (relancé, PID ${process.pid})` : ''}`,
  );
  if (PEERS.length)
    console.log(`        https://${QUICK_HOST}/ depuis les deux PC (${PEERS.join(', ')})`);
  if (isBench()) console.log(`        ${BENCH_MESSAGE}`);
  if (!RESTARTED && !process.argv.includes('--no-open')) openBrowser();
  startAutoNews();
});

listen();
