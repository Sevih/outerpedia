/**
 * INBOX du tableau de bord de quick (née sur l'accueil du panneau `/admin`,
 * retiré du site le 13/10, lot C15) : ce qui DEMANDE UNE ACTION, trié par
 * urgence.
 *
 * « admin », dans `src/lib/admin/`, désigne désormais la LOGIQUE DE CURATION
 * que quick appelle (stores, actions, formes) — plus aucune page du site. Le
 * dossier garde son nom : des centaines d'imports `@/lib/admin/` en dépendent.
 *
 * Remplace la matrice entité × fonction de la home, qui redisait les badges de
 * la sidebar (mêmes chiffres, mêmes liens) en dix lignes dont neuf « ✓ ». Ici on
 * n'affiche QUE ce qui cloche, tous signaux confondus — extraction, tags morts,
 * assets — pour que « rien à l'écran » signifie « rien à faire ».
 *
 * Ce module est aussi la SOURCE UNIQUE de la liste des entités d'extraction
 * (sidebar ET inbox la lisaient chacune de leur côté) et le point de mémoïsation
 * du moteur de revue.
 */
import { cache } from 'react';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { listTableNames, tablePath } from '@datagen/lib/tables';
import {
  reviewAll,
  reviewBuckets,
  type DiffBuckets,
  type TargetReview,
} from '@/lib/admin/review-store';
import { guideMetaPaths } from '@/lib/admin/guide-metas';
import { actionableDiff } from '@/lib/admin/monster-review';
import { collectTagOccurrences } from '@/lib/admin/tag-control';

/**
 * Une entité du moteur d'extraction : id de revue, libellé, et sa cible dans la
 * section « Extraction » de quick (`extractor/<cible>`, un chemin que
 * `sections.go` sait ouvrir).
 */
export interface ExtractorEntity {
  id: string;
  label: string;
  tab: string;
}

/**
 * Les entités d'extraction, DANS l'ordre d'affichage — le Monstre et l'Item
 * ferment la liste (décision Sevih). Lue par la sidebar comme par l'inbox : deux
 * copies dérivaient déjà (la home plaçait le Monstre en 3e).
 */
export const EXTRACTOR_ENTITIES: readonly ExtractorEntity[] = [
  { id: 'character', label: 'Character', tab: 'extractor/character' },
  { id: 'effect', label: 'Effect', tab: 'extractor/effect' },
  { id: 'ee', label: 'EE', tab: 'extractor/ee' },
  { id: 'weapon', label: 'Weapons', tab: 'extractor/weapon' },
  { id: 'amulet', label: 'Amulet', tab: 'extractor/amulet' },
  { id: 'armor', label: 'Armor', tab: 'extractor/armor' },
  { id: 'helmet', label: 'Helmet', tab: 'extractor/helmet' },
  { id: 'gloves', label: 'Gloves', tab: 'extractor/gloves' },
  { id: 'shoes', label: 'Shoes', tab: 'extractor/shoes' },
  { id: 'talisman', label: 'Talisman', tab: 'extractor/talisman' },
  { id: 'set', label: 'Sets', tab: 'extractor/set' },
  { id: 'monster', label: 'Monster', tab: 'extractor/monster' },
  { id: 'item', label: 'Item', tab: 'extractor/item' },
];

/**
 * Les cibles que la section « Extraction » de quick porte en entier — la revue
 * et l'acceptation (lot F20, migration 19 : effect, armor, item), puis les
 * fiches par entité et l'intégration (lot F21, migration 20 : character, ee,
 * weapon, amulet, talisman, set), puis le versionnage du monstre (lot F22 :
 * « Figer et ré-épingler » sur sa fiche) : leur lien sort du menu de l'admin
 * (`adminExtractorMenu`). Les dix y sont depuis le 12/10 : le groupe
 * « Extractor » a quitté le menu (`layout.dev.tsx`). Casques, gants et bottes
 * les ont rejointes le 19/10 (A70 : revue et acceptation, sans fiche par
 * entité) : les TREIZE, que l'inbox et `bucketsOf` gardent aussi.
 */
export const EXTRACTOR_IN_QUICK: ReadonlySet<string> = new Set([
  'character',
  'effect',
  'ee',
  'weapon',
  'amulet',
  'armor',
  'helmet',
  'gloves',
  'shoes',
  'talisman',
  'set',
  'monster',
  'item',
]);

/** Les entités d'extraction encore proposées par le menu de l'admin : plus aucune depuis F22. */
export const adminExtractorMenu = (): ExtractorEntity[] =>
  EXTRACTOR_ENTITIES.filter((e) => !EXTRACTOR_IN_QUICK.has(e.id));

const EMPTY: DiffBuckets = { new: 0, diff: 0, minor: 0, typo: 0, removed: 0 };

/**
 * Ce que le diff LIT, hors tables du jeu : le committé de chaque cible
 * (`data/generated/`, l'équipement dans son sous-dossier), les curés que
 * l'extraction fraîche et le périmètre « site » des monstres consultent, et les
 * icônes d'effets versionnées. Par DOSSIER plutôt que fichier par fichier : une
 * cible ou un curé de plus y entre sans qu'on y pense, et un fichier voisin qui
 * bouge ne coûte qu'un recalcul — l'inverse, un curé oublié, figerait un badge.
 */
const INPUT_DIRS = ['data/generated', 'data/generated/equipment', 'data/curated'];
const INPUT_FILES = ['data/editorial/effect-icons.json'];
/**
 * Hors empreinte : l'instantané des codes promo, que chaque LECTURE de la liste
 * vivante réécrit (`loadCouponsForEdit`) — celle du tableau de bord de quick
 * comprise, qui périmerait son propre mémo à chaque appel. Le diff ne le lit pas.
 */
const NOT_INPUTS: ReadonlySet<string> = new Set(['data/curated/coupons.json']);

/**
 * EMPREINTE des entrées du diff (`chemin:taille:mtime`, l'idée de `tablesStamp`
 * étendue à la taille) et date de la plus récente. Que des `statSync`, aucune
 * lecture : ~300 fichiers, toutes les tables parsées comprises, en moins d'une
 * milliseconde. Un fichier ajouté ou retiré change la liste, donc l'empreinte.
 *
 * Les `meta.json` des guides y sont (`guideMetaPaths`) : leur `bossId` fait
 * entrer un monstre dans le périmètre du site. Une entrée n'y est PAS, comme
 * dans les caches du moteur : le pool d'images extraites (7 000 dossiers — un
 * refresh qui le change réécrit aussi les tables).
 */
function inputsStamp(): { stamp: string; newest: number } {
  const cwd = process.cwd();
  const paths = INPUT_FILES.map((f) => resolve(cwd, f));
  for (const dir of INPUT_DIRS) {
    try {
      for (const f of readdirSync(resolve(cwd, dir)))
        if (f.endsWith('.json') && !NOT_INPUTS.has(`${dir}/${f}`)) paths.push(resolve(cwd, dir, f));
    } catch {
      /* dossier absent : rien à lire, rien dans l'empreinte */
    }
  }
  for (const t of listTableNames()) paths.push(tablePath(t));
  paths.push(...guideMetaPaths());

  let newest = 0;
  const stamp = paths
    .sort()
    .map((p) => {
      try {
        const s = statSync(p);
        newest = Math.max(newest, s.mtimeMs);
        return `${p}:${s.size}:${s.mtimeMs}`;
      } catch {
        return `${p}:absent`;
      }
    })
    .join('|');
  return { stamp, newest };
}

/**
 * Délai de re-stat de `tablesStamp`/`fileStamp` (`datagen/lib/tables.ts`), sur
 * lesquels les builds du moteur sont eux-mêmes mémoïsés : dans les 2 s qui
 * suivent une écriture, ils peuvent encore servir l'extraction d'AVANT.
 */
const ENGINE_STAMP_TTL_MS = 2000;

/** Ce qu'une revue de tout le registre laisse : les comptes du site, et ce qu'il écarte. */
interface ReviewCounts {
  buckets: Map<string, DiffBuckets>;
  offSite: Map<string, number>;
  /** Pourquoi la revue n'a pas pu tourner : ses comptes sont alors vides, pas nuls. */
  error?: string;
}

const reasonOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

let countsMemo: ({ stamp: string } & ReviewCounts) | undefined;

/** Le nombre d'entités qu'un diff porte : nouvelles, modifiées, retirées. */
const diffSize = (d: TargetReview['diff']): number =>
  d.added.length + d.changed.length + d.removed.length;

/**
 * Diff « jeu ↔ site » par entité, MÉMOÏSÉ AU MODULE sur l'empreinte de ses
 * entrées : même empreinte, mêmes `Map` (en LECTURE SEULE) ; un fichier qui bouge
 * — promotion, build, curé édité — et on recalcule. Pas de TTL : l'empreinte
 * est le seul signal juste.
 *
 * `cache()` de React ne mémoïse qu'en rendu serveur : hors Next (quick, sous
 * tsx) c'est un passe-plat, et chaque `bucketsOf` relançait le moteur (~0,2 s
 * l'un, dix entités). Ce mémo-ci vaut des deux côtés.
 *
 * Un calcul parti moins de `ENGINE_STAMP_TTL_MS` après la dernière écriture
 * est servi mais PAS retenu : le moteur a pu lire ses propres caches pas encore
 * rafraîchis, et le garder figerait un diff périmé sous la nouvelle empreinte.
 * Un échec non plus — l'appel suivant réessaie.
 *
 * Monstres restreints au périmètre SITE (`actionableDiff`) : sans ça le compte
 * intègre du bruit d'extraction que rien ne peut traiter. Tolérant à l'échec —
 * une extraction cassée ne doit pas faire tomber la coquille admin ; `error` dit
 * alors pourquoi, et l'inbox l'affiche.
 *
 * Ce que le périmètre ÉCARTE est compté de la même revue (`offSite`, le
 * « +n hors site » de quick) : la taille du diff complet moins celle du diff
 * gardé. Rien pour une cible que rien ne filtre — `actionableDiff` rend alors
 * le diff lui-même, comme quand le périmètre ne se calcule pas.
 *
 * `reviewAll` couvre tout le registre, la cible en lecture « Skills de
 * monstres » comprise : ses comptes sont ici pour la vue d'ensemble de quick,
 * mais l'inbox ne la liste pas — elle parcourt `EXTRACTOR_ENTITIES`.
 */
function memoizedCounts(): ReviewCounts {
  const { stamp, newest } = inputsStamp();
  if (countsMemo?.stamp === stamp) return countsMemo;
  const settled = Date.now() - newest >= ENGINE_STAMP_TTL_MS;
  const counts: ReviewCounts = { buckets: new Map(), offSite: new Map() };
  try {
    for (const r of reviewAll()) {
      const site = actionableDiff(r.id, r.diff);
      counts.buckets.set(r.id, reviewBuckets(site));
      if (site !== r.diff) counts.offSite.set(r.id, diffSize(r.diff) - diffSize(site));
    }
    countsMemo = settled ? { stamp, ...counts } : undefined;
  } catch (e) {
    // Des comptes à moitié faits se liraient « rien à faire » pour les autres cibles.
    return { buckets: new Map(), offSite: new Map(), error: reasonOf(e) };
  }
  return counts;
}

const memoizedBuckets = (): Map<string, DiffBuckets> => memoizedCounts().buckets;

/**
 * Le même, MÉMOÏSÉ EN PLUS À LA REQUÊTE dans Next (`cache()`) : le layout
 * (badges) et la home (inbox) partagent un appel, sans même refaire l'empreinte.
 */
export const entityBuckets = cache(memoizedBuckets);

/** Buckets d'une entité (jamais undefined — tout à zéro si inconnue). */
export const bucketsOf = (id: string): DiffBuckets => entityBuckets().get(id) ?? EMPTY;

/**
 * Les entités d'une cible que le diff complet porte HORS du périmètre du site
 * (zéro pour une cible sans périmètre, ou sans extraction). Du même mémo que
 * `bucketsOf` : à empreinte égale, aucune revue de plus.
 */
export const offSiteOf = (id: string): number => memoizedCounts().offSite.get(id) ?? 0;

/**
 * Total « à traiter » d'un bucket : le typo (cosmétique) et le mineur (texte
 * reformulé, costume ajouté — s'applique d'un geste, sans arbitrage) en sont
 * exclus.
 */
export const actionableCount = (b: DiffBuckets): number => b.new + b.diff + b.removed;

export type InboxTone = 'danger' | 'warn' | 'muted';

/** Une entrée d'inbox : un travail identifié, chiffré, situé dans quick. */
export interface InboxItem {
  key: string;
  label: string;
  /** Ce qu'il y a à faire, en clair (« 2 new · 1 diff »). */
  detail: string;
  /**
   * Où ça se traite dans quick : une section (`gamedata`) ou un chemin qu'elle
   * sait ouvrir (`extractor/<cible>`, `character/<id>/<sous-onglet>`,
   * `guides/<cat>/<slug>`) ; `null` quand quick ne sait pas situer le travail
   * — le `detail` dit alors où.
   */
  tab: string | null;
  tone: InboxTone;
  /** Rang d'urgence (croissant) — ordre de tri principal. */
  rank: number;
  /** Volume, pour départager à rang égal. */
  count: number;
}

/** Rapport de collecte d'assets (écrit par `pnpm assets:collect`), si présent. */
export function readAssetsReport(): {
  total: number;
  missingCount: number;
  generatedAt: string;
} | null {
  try {
    return JSON.parse(
      readFileSync(resolve(process.cwd(), '.assets-staging/manifest-report.json'), 'utf8'),
    ) as { total: number; missingCount: number; generatedAt: string };
  } catch {
    return null;
  }
}

/**
 * Où un tag mort se corrige dans quick, d'après sa provenance (le `source` de
 * `collectTagOccurrences`, `tag-control.ts`) : `place` est le perso
 * (`character/<id>`) ou le guide (`guides/<cat>/<slug>`) qui porte le texte,
 * `tab` l'adresse que quick ouvre — pour un perso, le sous-onglet de la
 * « Fiche perso » (pros / cons, synergies, note d'un build) ; pour un guide,
 * le guide lui-même, que la section Guides édite. `null` pour ce que quick
 * n'édite pas : un preset (`gear-presets.json`), un perso hors du roster (sa
 * provenance porte son id nu, sans nom).
 */
export function tagSourceSheet(source: string): { place: string; tab: string } | null {
  const perso = (id: string, sub: string) => ({
    place: `character/${id}`,
    tab: `character/${id}/${sub}`,
  });
  const text = /^(curated pros-cons|synergies) · .* \((\d+)\)(?=[.[]|$)/.exec(source);
  if (text) return perso(text[2], text[1] === 'synergies' ? 'synergies' : 'pros-cons');
  const build = /^gear-reco\.json\.(\d+)\[/.exec(source);
  if (build) return perso(build[1], 'gear');
  const guide = /^guides · ([^/\s]+\/\S+) · /.exec(source);
  return guide ? { place: `guides/${guide[1]}`, tab: `guides/${guide[1]}` } : null;
}

/**
 * Où renvoyer l'item « tags » : quand TOUS les tags morts sont au même
 * endroit, l'adresse du premier — `character/<id>/<sous-onglet>` pour un perso
 * (le sous-onglet du premier texte), `guides/<cat>/<slug>` pour un guide ;
 * `null` sinon — un preset, plusieurs persos ou guides, un perso et un guide :
 * aucune section de quick ne les réunit, c'est le `detail` qui nomme les
 * provenances.
 */
function deadTagSheet(sources: readonly string[]): string | null {
  const where = sources.map(tagSourceSheet);
  const [first] = where;
  if (!first || where.some((w) => w?.place !== first.place)) return null;
  return first.tab;
}

/** Combien de provenances le `detail` de l'item « tags » nomme, au plus. */
const TAG_SOURCES_NAMED = 3;

/** Les provenances distinctes des tags morts, en clair : les premières, puis « +n more ». */
function namedTagSources(sources: readonly string[]): string {
  const distinct = [...new Set(sources)];
  const more = distinct.length - TAG_SOURCES_NAMED;
  return distinct.slice(0, TAG_SOURCES_NAMED).join(' ; ') + (more > 0 ? ` ; +${more} more` : '');
}

/** Un contrôle qui n'a pas pu tourner : à dire, sinon l'inbox se lit « rien à faire ». */
const unchecked = (key: string, label: string, e: unknown, tab: string | null): InboxItem => ({
  key,
  label,
  detail: `contrôle impossible : ${reasonOf(e)}`,
  tab,
  tone: 'danger',
  rank: 0,
  count: 1,
});

/**
 * Construit l'inbox, la plus urgente d'abord. Barème :
 *   0 — un contrôle qui n'a pas pu tourner (`unchecked`) ;
 *   0 — tag éditorial mort : casse le rendu ET bloque la suite de tests ;
 *   1 — entité `diff`/`removed` : le site sert une donnée fausse ou disparue ;
 *   2 — entité `new` : du contenu du jeu manque au site ;
 *   3 — asset manquant du pool : une image ne sera pas servie ;
 *   4 — `minor`/`typo` seuls : retouches à appliquer d'un geste, jamais urgent.
 * Rien à signaler → tableau vide (la page affiche l'état « rien à traiter »).
 *
 * Chaque item est ADRESSÉ À QUICK (`tab`), plus à l'admin (lot C14) : une
 * entité à sa cible d'Extraction, les assets aux Tables du jeu, les tags morts
 * à la fiche du perso, ou au guide, quand ils viennent tous de lui — sinon
 * nulle part, et leur `detail` nomme les provenances.
 */
export function buildInbox(): InboxItem[] {
  const items: InboxItem[] = [];

  // Tags éditoriaux morts. Balayage complet mais bon marché (~120 ms) : il lit
  // des JSON déjà en cache disque, là où le moteur de revue ouvre les tables du
  // jeu. Normalement zéro — `tag-control.test.ts` le rend bloquant — donc une
  // ligne ici signale une régression que le prochain test refusera.
  try {
    const sources = collectTagOccurrences()
      .filter((o) => !o.ok)
      .map((o) => o.source);
    const broken = sources.length;
    if (broken > 0) {
      const sheet = deadTagSheet(sources);
      items.push({
        key: 'tags',
        label: 'Dead inline tags',
        detail: sheet
          ? `${broken} tag(s) resolve to nothing`
          : `${broken} tag(s) resolve to nothing — ${namedTagSources(sources)}`,
        tab: sheet,
        tone: 'danger',
        rank: 0,
        count: broken,
      });
    }
  } catch (e) {
    items.push(unchecked('tags', 'Tags', e, null));
  }

  // Extraction, une ligne par entité concernée (les entités saines sont tues).
  // Les buckets en UN appel : hors Next, `bucketsOf` referait l'empreinte par entité.
  const { buckets, error } = memoizedCounts();
  if (error) items.push(unchecked('extract', 'Extraction', error, 'extractor'));
  for (const e of EXTRACTOR_ENTITIES) {
    const b = buckets.get(e.id) ?? EMPTY;
    const act = actionableCount(b);
    const soft = b.minor + b.typo;
    if (!act && !soft) continue;
    const parts: string[] = [];
    if (b.new) parts.push(`${b.new} new`);
    if (b.diff) parts.push(`${b.diff} diff`);
    if (b.removed) parts.push(`${b.removed} removed`);
    if (b.minor) parts.push(`${b.minor} minor`);
    if (b.typo) parts.push(`${b.typo} typo`);
    const severe = b.diff > 0 || b.removed > 0;
    items.push({
      key: `extract:${e.id}`,
      label: e.label,
      detail: parts.join(' · '),
      tab: e.tab,
      tone: act === 0 ? 'muted' : severe ? 'danger' : 'warn',
      rank: act === 0 ? 4 : severe ? 1 : 2,
      count: act || soft,
    });
  }

  // Assets : seul le manque est actionnable (le total vit dans « Coverage »).
  const assets = readAssetsReport();
  if (assets && assets.missingCount > 0)
    items.push({
      key: 'assets',
      label: 'Assets',
      detail: `${assets.missingCount} missing from the pool`,
      tab: 'gamedata',
      tone: 'warn',
      rank: 3,
      count: assets.missingCount,
    });

  return items.sort((a, b) => a.rank - b.rank || b.count - a.count);
}
