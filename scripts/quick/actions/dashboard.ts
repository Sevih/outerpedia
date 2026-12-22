import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { type PromoCode } from '@/lib/admin/promo-banner-store';
import type { GameVersion } from '@contracts';
import type { InboxItem, InboxTone } from '@/lib/admin/admin-inbox';
import { stripUnintegratedCharacters } from '@datagen/promote';
import { findSteamInstall, installedResVersion } from '@datagen/extract/steam';
import { BANNERS_DISK, bannersState } from './banners';
import { currentCoupons } from './coupons';
import { type GitState, git, gitState } from './git';

// -------------------------------------------------------- tableau de bord ----

/** Sous combien de jours un code promo actif est « à échéance ». */
export const COUPON_EXPIRY_DAYS = 7;

/**
 * Ce que `proposal` compare, de `data/extracted/` à `data/generated/` : la
 * version et trois fichiers lourds, pas tout le dossier. Aucun des fichiers à
 * rétention de `promote.ts` (monstres, rencontres) : ceux-là diffèrent de la
 * proposition par construction.
 */
const PROPOSAL_FILES = ['game-version.json', 'characters.json', 'skills.json', 'items.json'];

/** Jours entiers de `from` à `to`, deux jours du calendrier. */
const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

export type DashboardBlock = 'inbox' | 'git' | 'game' | 'banners' | 'coupons';

/** Les lectures du tableau de bord, injectées : l'inbox, git, le jeu, les deux listes. */
export interface DashboardDisk {
  /** `buildInbox()` (`admin-inbox.ts`) : SA liste, triée par lui, chaque item adressé à quick (`tab`). */
  inbox: () => InboxItem[] | Promise<InboxItem[]>;
  gitState: () => GitState;
  /** `git log -1 --format=%h%x09%s%x09%cr`, brut ; vide sans commit. */
  lastCommit: () => string;
  /** `git status --porcelain`, brut. */
  porcelain: () => string;
  /** `resVersion` de `data/generated/game-version.json`. */
  siteVersion: () => string;
  /** Celle du client Steam installé ; `null` sans client sur ce poste. */
  clientVersion: () => string | null;
  /** Date de modification d'un fichier du dépôt (ms) ; `null` s'il manque. */
  mtime: (path: string) => number | null;
  /** Deux fichiers du dépôt, identiques à l'octet ? */
  sameBytes: (a: string, b: string) => boolean;
  /** Un JSON du dépôt, parsé ; `null` s'il manque. */
  readJson: (path: string) => unknown;
  banners: () => Pick<
    ReturnType<typeof bannersState>,
    'banners' | 'missing' | 'drift' | 'gameError'
  >;
  coupons: () => Promise<{ list: PromoCode[]; error?: string }>;
  /** Le jour UTC, la même règle que les bannières. */
  today: () => string;
}

/** Celles de la route : l'inbox telle quelle, le dépôt, le client Steam, R2. */
export const DASHBOARD_DISK: DashboardDisk = {
  // À la demande : le moteur de revue pèse, et les autres routes ne le lisent pas.
  inbox: async () => (await import('@/lib/admin/admin-inbox')).buildInbox(),
  gitState: () => gitState(),
  lastCommit: () => {
    const log = git(['log', '-1', '--format=%h%x09%s%x09%cr']);
    return log.ok ? log.out : '';
  },
  porcelain: () => {
    const status = git(['status', '--porcelain']);
    if (!status.ok) throw new Error(`git status a échoué : ${status.out}`);
    return status.out;
  },
  siteVersion: () =>
    (JSON.parse(readFileSync(resolve('data/generated/game-version.json'), 'utf8')) as GameVersion)
      .resVersion,
  clientVersion: () => {
    const install = findSteamInstall();
    return install ? installedResVersion(install) : null;
  },
  mtime: (path) => statSync(resolve(path), { throwIfNoEntry: false })?.mtimeMs ?? null,
  sameBytes: (a, b) =>
    statSync(resolve(a)).size === statSync(resolve(b)).size &&
    readFileSync(resolve(a)).equals(readFileSync(resolve(b))),
  readJson: (path) =>
    statSync(resolve(path), { throwIfNoEntry: false })
      ? (JSON.parse(readFileSync(resolve(path), 'utf8')) as unknown)
      : null,
  banners: () => bannersState(),
  coupons: currentCoupons,
  today: BANNERS_DISK.today,
};

/**
 * Une proposition d'extraction attend-elle d'être revue ou promue ? Vrai si un
 * des `PROPOSAL_FILES` de `data/extracted/` est plus récent que son homologue
 * de `data/generated/` ET n'a pas les mêmes octets — la date seule serait
 * vraie en permanence : `pnpm dev` rebâtit la proposition à chaque lancement,
 * à l'identique quand le jeu n'a pas bougé. Sans `data/extracted/` (jamais de
 * build sur ce poste) : rien n'attend. Et une différence qui se réduit aux
 * persos que la garde perso de `promote.ts` écarterait (proposés, inconnus du
 * validé — un perso d'un patch à venir, sans nom) n'est PAS une proposition :
 * rien ne partirait à la promotion (décision Sevih, 08/10).
 */
function hasProposal(disk: DashboardDisk): boolean {
  // Les persos que la garde de `promote.ts` écarterait : proposés, inconnus du
  // validé. Lus une fois, seulement si un fichier mérite la comparaison.
  let unintegrated: ReadonlySet<string> | null = null;
  const guard = (): ReadonlySet<string> => {
    if (unintegrated) return unintegrated;
    const ids = (path: string): string[] => {
      const data = disk.readJson(path);
      return data && typeof data === 'object' ? Object.keys(data as object) : [];
    };
    const known = new Set(ids('data/generated/characters.json'));
    unintegrated = new Set(ids('data/extracted/characters.json').filter((id) => !known.has(id)));
    return unintegrated;
  };
  // Même contenu une fois les persos non intégrés retirés de la proposition ?
  const sameAfterGuard = (extracted: string, generated: string): boolean => {
    const ids = guard();
    if (!ids.size) return false;
    const proposed = disk.readJson(extracted);
    stripUnintegratedCharacters(proposed, ids);
    return JSON.stringify(proposed) === JSON.stringify(disk.readJson(generated));
  };

  return PROPOSAL_FILES.some((name) => {
    const extracted = `data/extracted/${name}`;
    const generated = `data/generated/${name}`;
    const extractedAt = disk.mtime(extracted);
    if (extractedAt === null) return false;
    const generatedAt = disk.mtime(generated);
    if (generatedAt === null) return true;
    if (extractedAt <= generatedAt || disk.sameBytes(extracted, generated)) return false;
    return !sameAfterGuard(extracted, generated);
  });
}

/** Ce que l'inbox lit — pour le tableau de bord comme pour les pastilles du menu. */
type InboxDisk = Pick<DashboardDisk, 'inbox'>;

/**
 * L'inbox telle que quick la sert : SA liste, dans son ordre, chaque item à
 * l'adresse qu'elle lui donne dans quick (`tab`, `null` quand rien ne le
 * situe — son `detail` dit alors où). L'item des tags morts d'un seul perso
 * porte en plus `sheet`, la même adresse : c'est une FICHE, que la page ouvre
 * dans un nouvel onglet. Ceux d'un seul guide (`guides/<cat>/<slug>`) n'en
 * sont pas : « Ouvrir » y mène, comme pour les autres items. UNE lecture pour
 * le tableau de bord et pour les pastilles du menu : les deux comptent la
 * même chose.
 */
async function quickInbox(disk: InboxDisk) {
  return (await disk.inbox()).map((item) => ({
    ...item,
    ...(item.key === 'tags' && item.tab?.startsWith('character/') ? { sheet: item.tab } : {}),
  }));
}

/** La gravité d'une teinte de l'inbox : la pire d'une section fait sa pastille. */
const TONE_RANK: Record<InboxTone, number> = { muted: 0, warn: 1, danger: 2 };

/** La pastille d'une section du menu : ce qu'il y a à y faire, et sa teinte. */
export interface SectionBadge {
  count: number;
  tone: InboxTone;
}

/**
 * L'inbox comptée par SECTION de quick : le premier segment de l'adresse où
 * l'item renvoie — sa fiche (`sheet`) sinon son onglet (`tab`) ; `extractor/monster`
 * compte pour `extractor`, `character/<id>/pros-cons` pour `character`. Un item
 * que rien ne situe (ni l'un ni l'autre) n'a pas de pastille. Le compte est le
 * `count` de l'item — le volume que l'inbox annonce, jamais nul chez elle ; un
 * item qui n'en dirait pas compte pour un —, la teinte la pire de la section.
 */
export function sectionBadges(
  items: readonly { tab: string | null; sheet?: string; count: number; tone: InboxTone }[],
): Record<string, SectionBadge> {
  const sections: Record<string, SectionBadge> = {};
  for (const item of items) {
    const section = (item.sheet ?? item.tab)?.split('/')[0];
    if (!section) continue;
    const count = item.count > 0 ? item.count : 1;
    const seen = sections[section];
    sections[section] = seen
      ? {
          count: seen.count + count,
          tone: TONE_RANK[item.tone] > TONE_RANK[seen.tone] ? item.tone : seen.tone,
        }
      : { count, tone: item.tone };
  }
  return sections;
}

/**
 * Le client installé contre le site (`resVersion`, comparaison numérique) :
 * `ahead` — un patch attend —, `behind`, `same`, ou `absent` sans client.
 */
function clientGap(site: string, client: string | null) {
  const gap = client === null ? 0 : client.localeCompare(site, 'en', { numeric: true });
  return client === null
    ? ('absent' as const)
    : gap > 0
      ? ('ahead' as const)
      : gap < 0
        ? ('behind' as const)
        : ('same' as const);
}

/** Ce que les pastilles lisent : l'inbox, et les deux versions du jeu. */
type BadgesDisk = InboxDisk & Pick<DashboardDisk, 'siteVersion' | 'clientVersion'>;

/**
 * Les pastilles du menu (`GET /api/badges`) : l'inbox du tableau de bord par
 * section (`sectionBadges`), plus une pastille « Patch » quand le client
 * installé est en avance sur le site (`clientGap`, le `client: 'ahead'` du
 * bloc `game`) ; `at`, l'heure de la lecture. Rien de git ni de R2, et du jeu
 * ses deux seuls fichiers de version, sans réseau : la route coûte l'inbox,
 * dont le diff est mémoïsé sur l'empreinte de ses entrées (`memoizedBuckets`,
 * `admin-inbox.ts`). Une version illisible ôte la pastille « Patch », jamais
 * la route.
 */
export async function badgesState(disk: BadgesDisk = DASHBOARD_DISK) {
  const inbox = await quickInbox(disk);
  let waiting = false;
  try {
    waiting = clientGap(disk.siteVersion(), disk.clientVersion()) === 'ahead';
  } catch {
    // Pas de pastille : le Tableau de bord, lui, dit pourquoi (`errors.game`).
  }
  const patch = waiting ? [{ tab: 'patch', count: 1, tone: 'warn' as const }] : [];
  return { sections: sectionBadges([...inbox, ...patch]), at: new Date().toISOString() };
}

/**
 * Le tableau de bord, l'accueil de quick : ce qui demande une action. Il ne
 * décide de rien — chaque bloc relit ce qu'un autre écran sait déjà :
 *
 *   - `inbox` : l'inbox (`buildInbox`, `admin-inbox.ts`), TELLE QUELLE, chaque
 *     item avec son adresse dans quick (`tab`, `null` quand rien ne le
 *     situe) ; l'item des tags morts porte en plus `sheet`, la fiche du perso,
 *     quand ils viennent tous de lui (`deadTagSheet` ; ceux d'un seul guide
 *     n'ont que `tab`) ;
 *   - `git` : `gitState` (le compte de « Pousser »), le dernier commit et le
 *     nombre de fichiers modifiés ou non suivis (`dirty`) ;
 *   - `game` : la version du site contre celle du client installé (`client` :
 *     `same`, `ahead` — un patch attend —, `behind`, `absent`), et `proposal` ;
 *   - `banners` : les actives et les à venir de `banner.json`, et les comptes
 *     de la détection (`missing`, `drift`) — ceux de l'onglet Bannières ;
 *   - `coupons` : les actifs, et ceux qui expirent sous `COUPON_EXPIRY_DAYS`.
 *
 * Chaque bloc est INDÉPENDANT : une lecture qui lève rend `null` pour le sien
 * et sa raison dans `errors`, les autres sont servis — jamais une erreur de
 * route.
 */
export async function dashboardState(disk: DashboardDisk = DASHBOARD_DISK) {
  const today = disk.today();
  const errors: Partial<Record<DashboardBlock, string>> = {};
  const block = async <T>(name: DashboardBlock, read: () => T | Promise<T>): Promise<T | null> => {
    try {
      return await read();
    } catch (e: unknown) {
      errors[name] = e instanceof Error ? e.message : String(e);
      return null;
    }
  };

  // Lancé en premier : c'est le seul bloc qui attend le réseau (R2).
  const couponsRead = block('coupons', async () => {
    const { list, error } = await disk.coupons();
    const active = list.filter((c) => c.start <= today && today <= c.end);
    return {
      total: list.length,
      active: active.length,
      within: COUPON_EXPIRY_DAYS,
      expiring: active
        .map((c) => ({ code: c.code, daysLeft: daysBetween(today, c.end) }))
        .filter((c) => c.daysLeft <= COUPON_EXPIRY_DAYS)
        .sort((a, b) => a.daysLeft - b.daysLeft || a.code.localeCompare(b.code)),
      // R2 injoignable : c'est l'instantané local qui est compté.
      ...(error ? { error } : {}),
    };
  });

  const inbox = await block('inbox', () => quickInbox(disk));

  const gitBlock = await block('git', () => {
    const [hash = '', subject = '', when = ''] = disk.lastCommit().split('\t');
    return {
      ...disk.gitState(),
      last: hash ? { hash, subject, when } : null,
      dirty: disk.porcelain().split('\n').filter(Boolean).length,
    };
  });

  const game = await block('game', () => {
    const site = disk.siteVersion();
    const client = disk.clientVersion();
    return { site, version: client, client: clientGap(site, client), proposal: hasProposal(disk) };
  });

  const banners = await block('banners', () => {
    const state = disk.banners();
    return {
      active: state.banners
        // `end` exclusif, comme la home : la bannière est close le jour de sa fin.
        .filter((b) => b.start <= today && today < b.end)
        .map((b) => ({ id: b.id, name: b.name, daysLeft: daysBetween(today, b.end) }))
        .sort((a, b) => a.daysLeft - b.daysLeft),
      upcoming: state.banners
        .filter((b) => b.start > today)
        .map((b) => ({ id: b.id, name: b.name, inDays: daysBetween(today, b.start) }))
        .sort((a, b) => a.inDays - b.inDays),
      missing: state.missing.length,
      drift: state.drift.length,
      ...(state.gameError ? { gameError: state.gameError } : {}),
    };
  });

  return { today, inbox, git: gitBlock, game, banners, coupons: await couponsRead, errors };
}
