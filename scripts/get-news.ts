/**
 * getNews — scrape des notes de patch officielles (WordPress OuterPlane) →
 * `data/patch-notes/posts.json` + `buff-events.json`. Les images sont converties
 * en WebP et stockées CONTENT-ADDRESSED (hash des OCTETS webp) dans le pool
 * `.assets-staging/images/patch-notes/` (poussé sur R2 par `pnpm images`) : deux
 * URLs pointant le même visuel → un seul fichier. Une image déjà sur disque n'est
 * jamais réécrite. Porté tel quel, autonome.
 *
 * Usage :
 *   pnpm getNews                 # fetch incrémental (ancré sur le post le + récent)
 *   pnpm getNews --limit=5       # dev : borne le nombre de posts par page
 *   pnpm getNews --force-since=2025-01-01   # re-scrape depuis une date
 *   pnpm getNews --no-commit     # n'auto-committe pas les fichiers patch-notes
 *
 * Incrémental : on ré-ancre par langue sur le post le plus récent qu'on a déjà,
 * et on filtre sur `modified_after` (le site ré-édite d'anciens posts).
 *
 * Une langue en échec n'écrit rien pour elle, les autres sont écrites ; le script
 * sort alors en code 1. Une image ratée garde son URL d'origine et est reprise
 * au tour suivant (`news-run.ts`).
 *
 * Auto-commit : si `posts.json`/`buff-events.json` changent, ils sont committés
 * (message « news », chemins explicites) — plus de commit manuel à chaque scrape.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { formatJson, writeTextAtomic } from '../datagen/lib/json';
import { readFile } from 'node:fs/promises';
import { join, basename, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import * as cheerio from 'cheerio';
import sharp from 'sharp';
import { sanitize, sanitizeHtml } from './patch-notes-sanitize';
import { fetchRetry, PATIENT_RETRY } from './fetch-retry';
import { currentImageUrl, mergePosts, retryRemoteImages, runLanguages } from './news-run';

const WP_API = 'https://annoucements.outerplane.major7.kr/wp-json/wp/v2/posts';
const USER_AGENT = 'Outerpedia/1.0 (https://outerpedia.com; community wiki)';
const DELAY_API = 500;
const DELAY_IMAGE = 150;

const OUT_DIR = resolve('data/patch-notes');
// Pool d'assets poussé sur R2 par `pnpm images` (NON committé, cf. .gitignore).
// `assets:collect` ne purge pas ce dossier → nos images y survivent ; `assets:push`
// (rclone copy) les envoie sur le bucket. En dev, la route `/images/*` les sert
// depuis ce même staging.
const IMG_DIR = resolve('.assets-staging/images/patch-notes');

const argLimit = process.argv.find((a) => a.startsWith('--limit='));
const DEV_LIMIT = argLimit ? Number(argLimit.split('=')[1]) : 0;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type LangDef = { lang: string; parentCategoryId: number };
const LANGUAGES: LangDef[] = [
  { lang: 'en', parentCategoryId: 11 },
  { lang: 'kr', parentCategoryId: 26 },
  { lang: 'jp', parentCategoryId: 28 },
];

/** WP category id → type normalisé. */
const CATEGORY_TYPE_MAP: Record<number, string> = {
  20: 'update',
  22: 'notice',
  18: 'event',
  43: 'devnote',
  145: 'known-issue',
  46: 'update',
  37: 'notice',
  38: 'event',
  47: 'devnote',
  146: 'known-issue',
  44: 'update',
  39: 'notice',
  40: 'event',
  45: 'devnote',
  147: 'known-issue',
  148: 'media',
  149: 'media',
  150: 'media',
};

type PatchNotePost = {
  id: number;
  date: string;
  modified: string;
  slug: string;
  lang: string;
  type: string;
  title: string;
  content: string;
};
type PatchNotesData = { posts: PatchNotePost[] };

// --- In-game Buff Event schedule (widget d'accueil) --------------------------

type BuffScheduleEntry = { date: string; type: string; raw: string };

const BUFF_TYPE_MATCHERS: { type: string; test: RegExp }[] = [
  { type: 'frog-gold', test: /frog hall[^]*gold|gold[^]*frog hall/i },
  { type: 'frog-food', test: /frog hall[^]*food|food[^]*frog hall/i },
  { type: 'ark-raid', test: /ark raid/i },
  { type: 'special-ecology', test: /ecology/i },
  { type: 'special-identification', test: /identification/i },
  { type: 'doppelganger', test: /doppel/i },
  { type: 'kate-workshop', test: /kate/i },
  { type: 'story-survey', test: /survey/i },
  { type: 'evolution-stone', test: /evolution stone/i },
  { type: 'bounty-hunter', test: /bounty/i },
  // Ancien nom du Hypnotic Frog Hall, événements jusqu'en avril 2026 ; les nouveaux passent par frog-gold / frog-food.
  { type: 'bandit-chase', test: /bandit/i },
];

function matchBuffType(text: string): string {
  for (const { type, test } of BUFF_TYPE_MATCHERS) if (test.test(text)) return type;
  return 'other';
}

const DAY_MS = 86_400_000;

/** Résout une cellule de date de buff ("05/06(Wed)"…) en YYYY-MM-DD, ancrée sur la date du post. */
function parseBuffDate(cell: string, postDate: string): string | null {
  const m = cell.match(/(\d{1,2})\s*\/\s*(\d{1,2})/);
  if (!m) return null;
  const month = parseInt(m[1], 10);
  const day = parseInt(m[2], 10);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const anchor = Date.parse(`${postDate}T00:00:00Z`);
  const year = new Date(anchor).getUTCFullYear();
  let d = Date.UTC(year, month - 1, day);
  if (anchor - d > 60 * DAY_MS) d = Date.UTC(year + 1, month - 1, day);
  else if (d - anchor > 300 * DAY_MS) d = Date.UTC(year - 1, month - 1, day);
  return new Date(d).toISOString().slice(0, 10);
}

function deriveBuffEvents(posts: PatchNotePost[]): BuffScheduleEntry[] {
  const buffPosts = posts
    .filter((p) => p.lang === 'en' && /In-game Buff.*Event/i.test(p.title))
    .sort((a, b) => a.date.localeCompare(b.date));
  const byDate = new Map<string, BuffScheduleEntry>();
  for (const post of buffPosts) {
    const $ = cheerio.load(post.content);
    const $table = $('table').first();
    let buffCol = 2;
    $table
      .find('tr')
      .first()
      .find('td, th')
      .each((i, c) => {
        if (/^buff$/i.test($(c).text().trim())) buffCol = i;
      });
    $table.find('tr').each((_i, tr) => {
      const cells = $(tr).find('td, th');
      if (cells.length <= buffCol) return;
      const first = $(cells[0]).text().trim();
      if (/^date$/i.test(first)) return;
      const date = parseBuffDate(first, post.date);
      if (!date) return;
      const raw = $(cells[buffCol]).text().trim();
      if (!raw) return;
      byDate.set(date, { date, type: matchBuffType(raw), raw });
    });
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

// --- Helpers -----------------------------------------------------------------

const FETCH_OPTS: RequestInit = { headers: { 'User-Agent': USER_AGENT } };

type Retry = { attempts: number; delaysMs: number[] };

/** Une image ratée est tolérée (`resolveImage` rend null) : peu d'essais, sinon une panne coûte des minutes par image. */
const IMAGE_RETRY: Retry = { attempts: 3, delaysMs: [2_000, 5_000] };

/** Reprise des images des tours passés : un essai, le tour suivant recommencera. */
const BACKLOG_RETRY: Retry = { attempts: 1, delaysMs: [] };

/** Images des tours passés demandées par tour : au-delà, le serveur coupe les connexions. */
const BACKLOG_MAX = 5;

/** Une langue vient d'épuiser `PATIENT_RETRY` : les suivantes n'attendent plus autant. */
const AFTER_FAILURE_RETRY: Retry = { attempts: 3, delaysMs: [2_000, 5_000] };

/** Le serveur d'annonces est parfois lent à accepter la connexion (cf. `fetch-retry.ts`). */
const getWithRetry = (url: string, retry: Retry) =>
  fetchRetry(url, FETCH_OPTS, {
    ...retry,
    onRetry: ({ attempt, reason }) =>
      console.warn(
        `  ↻ ${reason} sur ${url} — nouvel essai (${attempt + 1}/${retry.attempts}) ` +
          `dans ${(retry.delaysMs[attempt - 1] ?? 0) / 1000} s…`,
      ),
  });

async function fetchJSON<T>(url: string, retry: Retry): Promise<T> {
  const res = await getWithRetry(url, retry);
  if (!res.ok) {
    // Statut porté par l'erreur : la pagination s'arrête sur le 400 de WP,
    // toute autre erreur doit remonter (cf. boucle de scrape).
    const err = new Error(`Fetch failed: ${res.status} ${url}`) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return res.json() as Promise<T>;
}

// Cache URL → clé (par run) : une même URL n'est téléchargée/convertie qu'une fois.
const urlToKey = new Map<string, string>();

/**
 * Télécharge une image, la convertit en WebP, et renvoie sa clé
 * CONTENT-ADDRESSED = hash des OCTETS webp. Deux URLs différentes pointant le
 * MÊME visuel (image ré-uploadée sur WP) produisent le même webp → la même clé
 * → stockée UNE seule fois. Jette en cas d'échec (fetch/statut/format).
 */
async function fetchImage(
  src: string,
  retry: Retry,
): Promise<{ key: string; downloaded: boolean }> {
  const url = currentImageUrl(src);
  const cached = urlToKey.get(url);
  if (cached) return { key: cached, downloaded: false };
  const res = await getWithRetry(url, retry);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const input = Buffer.from(await res.arrayBuffer());
  // `animated` préserve les GIF animés.
  const webp = await sharp(input, { animated: true }).webp({ quality: 90 }).toBuffer();
  const key = createHash('sha1').update(webp).digest('hex').slice(0, 16) + '.webp';
  const dest = join(IMG_DIR, key);
  let downloaded = false;
  if (!existsSync(dest)) {
    writeFileSync(dest, webp);
    downloaded = true;
  }
  urlToKey.set(url, key);
  return { key, downloaded };
}

/** `fetchImage` pour un post en cours : un échec rend null, l'URL d'origine reste et sera reprise. */
async function resolveImage(url: string): Promise<{ key: string; downloaded: boolean } | null> {
  try {
    return await fetchImage(url, IMAGE_RETRY);
  } catch (e) {
    console.warn(
      `  ✗ image à reprendre au prochain tour : ${url} (${e instanceof Error ? e.message : e})`,
    );
    return null;
  }
}

function resolveType(categoryIds: number[]): string {
  for (const id of categoryIds) {
    const type = CATEGORY_TYPE_MAP[id];
    if (type && type !== 'media') return type;
  }
  return 'notice';
}

function decodeEntities(text: string): string {
  return cheerio.load(`<span>${text}</span>`)('span').text();
}

/**
 * Nettoie le HTML WP + réécrit les <img> vers le store partagé (télécharge,
 * convertit, clé de contenu), remplace <video> par un lien, purge les classes
 * `wp-*`. Renvoie le nombre d'images RÉELLEMENT téléchargées (pour le rate-limit).
 */
async function processContent(html: string): Promise<{ html: string; downloads: number }> {
  const $ = cheerio.load(html);
  sanitize($);
  let downloads = 0;
  for (const el of $('img').toArray()) {
    const src = $(el).attr('src');
    if (src) {
      const r = await resolveImage(src);
      if (r) {
        $(el).attr('src', `/images/patch-notes/${r.key}`);
        if (r.downloaded) {
          downloads++;
          await sleep(DELAY_IMAGE);
        }
      }
    }
    $(el).removeAttr('loading').removeAttr('decoding').removeAttr('srcset').removeAttr('sizes');
    if ($(el).attr('class')) $(el).removeAttr('class');
  }
  $('video').each((_i, el) => {
    const src = $(el).attr('src');
    if (!src) return;
    const filename = decodeURIComponent(basename(new URL(src).pathname));
    $(el).replaceWith(
      `<a href="${src}" target="_blank" rel="noopener noreferrer" class="pn-video-link">▶ ${filename}</a>`,
    );
  });
  $('[class]').each((_i, el) => {
    const cleaned = ($(el).attr('class') || '')
      .split(/\s+/)
      .filter((c) => !c.startsWith('wp-') && !c.startsWith('has-') && !c.startsWith('is-style-'))
      .join(' ')
      .trim();
    if (cleaned) $(el).attr('class', cleaned);
    else $(el).removeAttr('class');
  });
  return { html: $('body').html() || '', downloads };
}

/**
 * Auto-commit des fichiers patch-notes RÉELLEMENT modifiés (message « news »),
 * par CHEMINS EXPLICITES — jamais `git add -A` : le checkout est partagé avec
 * d'autres tâches, on ne touche que nos fichiers. Best-effort : la donnée est
 * déjà écrite sur disque, un échec git (hors dépôt, hook, rien à committer)
 * n'échoue PAS le script, il est juste signalé. `--no-commit` pour désactiver.
 */
function commitPatchNotes(files: string[]): void {
  if (!files.length || process.argv.includes('--no-commit')) return;
  const paths = files.map((f) => `data/patch-notes/${f}`);
  try {
    execFileSync('git', ['rev-parse', '--is-inside-work-tree'], { stdio: 'ignore' });
    execFileSync('git', ['add', '--', ...paths], { stdio: 'ignore' });
    // `commit -- <paths>` : ne committe QUE ces fichiers, même si d'autres
    // changements sont en cours (index/WIP d'un autre worker) → jamais happés.
    execFileSync('git', ['commit', '-m', 'chore(news): notes de patch', '--', ...paths], {
      stdio: 'ignore',
    });
    console.log(`[getNews] committé : ${files.join(', ')}`);
  } catch (e) {
    console.warn(`[getNews] auto-commit sauté (${e instanceof Error ? e.message : e})`);
  }
}

/** Écrit au format canonique seulement si le contenu diffère (évite de churner le fichier committé). */
async function writeJsonIfChanged(path: string, data: unknown): Promise<boolean> {
  const json = await formatJson(data);
  let current: string | null = null;
  try {
    current = await readFile(path, 'utf-8');
  } catch {
    /* absent → écrire */
  }
  if (current === json) return false;
  writeTextAtomic(path, json);
  return true;
}

type WPPost = {
  id: number;
  date: string;
  modified: string;
  slug: string;
  title: { rendered: string };
  content: { rendered: string };
  categories: number[];
};

async function main(): Promise<void> {
  mkdirSync(OUT_DIR, { recursive: true });
  mkdirSync(IMG_DIR, { recursive: true });
  const outputPath = join(OUT_DIR, 'posts.json');

  let existing: PatchNotesData = { posts: [] };
  try {
    existing = JSON.parse(await readFile(outputPath, 'utf-8')) as PatchNotesData;
  } catch {
    /* premier run */
  }

  const original = existing.posts;
  const forceSinceArg = process.argv.find((a) => a.startsWith('--force-since='));
  if (forceSinceArg) {
    const sinceDate = forceSinceArg.split('=')[1];
    const before = existing.posts.length;
    existing.posts = existing.posts.filter((p) => p.date < sinceDate);
    console.log(
      `[getNews] --force-since=${sinceDate} : ${before - existing.posts.length} posts retirés, re-scrape…`,
    );
  }

  const byId = new Map<number, PatchNotePost>(existing.posts.map((p) => [p.id, p]));
  let imgCount = 0;

  const scrapeLang = async (lang: string, afterFailure: boolean) => {
    const parentCategoryId = LANGUAGES.find((l) => l.lang === lang)!.parentCategoryId;
    const scraped = new Map<number, PatchNotePost>();
    let newCount = 0;
    let updatedCount = 0;
    const perPage = DEV_LIMIT || 100;
    const newestForLang = existing.posts
      .filter((p) => p.lang === lang)
      .reduce((max, p) => (p.date > max ? p.date : max), '');
    const coldStart = newestForLang === '';
    const anchor = coldStart ? '' : `${newestForLang}T00:00:00`;
    const cutoffMs = coldStart ? -Infinity : Date.parse(anchor);
    const queryFilter = coldStart ? '' : `&modified_after=${anchor}&orderby=modified&order=desc`;

    let page = 1;
    let hasMore = true;
    while (hasMore) {
      let pageNew = 0;
      let pageUpdated = 0;
      const url = `${WP_API}?categories=${parentCategoryId}&per_page=${perPage}&page=${page}${queryFilter}&_fields=id,date,modified,slug,title,content,categories`;
      let posts: WPPost[];
      try {
        if (page > 1 || lang !== 'en') await sleep(DELAY_API);
        posts = await fetchJSON<WPPost[]>(url, afterFailure ? AFTER_FAILURE_RETRY : PATIENT_RETRY);
      } catch (e) {
        // Le 400 de WP = page au-delà de la dernière : fin de pagination
        // normale, langue suivante. TOUT le reste (réseau coupé, 500, DNS)
        // fait échouer la langue, donc le run (exit 1) — un exit 0 avec
        // « 0 new » ferait croire à dev-refresh que les news sont à jour.
        if ((e as { status?: number }).status === 400) break;
        throw e;
      }

      for (const post of posts) {
        const known = scraped.get(post.id) ?? byId.get(post.id);
        if (known && known.modified === post.modified) continue;
        const type = resolveType(post.categories);
        if (type === 'media') continue;

        const { html, downloads } = await processContent(post.content.rendered);
        imgCount += downloads;

        scraped.set(post.id, {
          id: post.id,
          date: post.date.split('T')[0],
          modified: post.modified,
          slug: post.slug,
          lang,
          type,
          title: decodeEntities(post.title.rendered),
          content: html,
        });
        if (known) {
          updatedCount++;
          pageUpdated++;
        } else {
          newCount++;
          pageNew++;
        }
      }
      // Une ligne par page : la console de « Patch » suit le scrape au lieu de
      // rester muette jusqu'à la ligne finale (une page vide se dit aussi).
      console.log(
        `[getNews] ${lang} · page ${page} : ${posts.length} posts (${pageNew} new, ${pageUpdated} updated)`,
      );

      const oldestMs = posts.length ? Date.parse(posts[posts.length - 1].modified) : Infinity;
      if (posts.length < perPage || oldestMs < cutoffMs || DEV_LIMIT > 0) hasMore = false;
      else page++;
    }
    return { posts: [...scraped.values()], newCount, updatedCount };
  };
  const { done, failed } = await runLanguages(
    LANGUAGES.map((l) => l.lang),
    scrapeLang,
  );
  const scrapedPosts = done.flatMap((d) => d.posts);
  const newCount = done.reduce((n, d) => n + d.newCount, 0);
  const updatedCount = done.reduce((n, d) => n + d.updatedCount, 0);

  const allPosts = mergePosts(
    original,
    existing.posts,
    scrapedPosts,
    new Set(failed.map((f) => f.lang)),
  ).sort((a, b) => b.date.localeCompare(a.date));

  // Ordre tiré au sort : cinq images mortes ne prennent pas la place des autres à chaque tour.
  const shuffled = allPosts
    .map((post) => ({ post, rank: Math.random() }))
    .sort((a, b) => a.rank - b.rank)
    .map(({ post }) => post);
  const images = await retryRemoteImages(
    shuffled,
    new Set(scrapedPosts.map((p) => p.id)),
    async (url) => {
      const { key, downloaded } = await fetchImage(url, BACKLOG_RETRY);
      if (downloaded) imgCount++;
      await sleep(DELAY_IMAGE);
      return `/images/patch-notes/${key}`;
    },
    BACKLOG_MAX,
  );
  if (images.recovered || images.remaining)
    console.log(
      `[getNews] images des tours passés : ${images.recovered} reprise(s), ${images.remaining} encore à reprendre`,
    );
  // Le corpus déjà committé passe par la même règle : une règle ajoutée
  // s'applique au passé, pas seulement aux prochains posts.
  let sanitized = 0;
  for (const p of allPosts) {
    const clean = sanitizeHtml(p.content);
    if (clean !== p.content) {
      p.content = clean;
      sanitized++;
    }
  }
  if (sanitized) console.log(`[getNews] ${sanitized} post(s) assaini(s)`);
  const postsWritten = await writeJsonIfChanged(outputPath, { posts: allPosts });
  const buffSchedule = deriveBuffEvents(allPosts);
  const buffWritten = await writeJsonIfChanged(join(OUT_DIR, 'buff-events.json'), {
    schedule: buffSchedule,
  });

  const changed = [postsWritten && 'posts.json', buffWritten && 'buff-events.json'].filter(
    (f): f is string => Boolean(f),
  );
  console.log(
    `${allPosts.length} posts (${newCount} new, ${updatedCount} updated), ${imgCount} images, ` +
      `${buffSchedule.length} buff days${changed.length ? ` — écrit ${changed.join(', ')}` : ' — aucun changement'}`,
  );
  // Auto-commit des fichiers committés modifiés (posts/buff-events) : plus besoin
  // de le faire à la main après chaque scrape. Best-effort, chemins explicites.
  commitPatchNotes(changed);

  if (failed.length) {
    for (const { lang, error } of failed) console.error(`[getNews] ${lang} :`, error);
    console.error(
      `[getNews] ÉCHEC pour ${failed.map((f) => f.lang).join(', ')} : posts inchangés, repris au prochain tour. ` +
        `Langues à jour : ${
          LANGUAGES.map((l) => l.lang)
            .filter((l) => !failed.some((f) => f.lang === l))
            .join(', ') || 'aucune'
        }.`,
    );
    process.exitCode = 1;
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
