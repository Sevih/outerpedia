import { resolve } from 'node:path';
import { runCommand } from '@/lib/admin/run-command';
import { LANGS, type Lang } from '@/lib/i18n/config';

// ------------------------------------------------------------- partagé ----

/** Journal rendu tel quel dans l'interface (une ligne = une étape). */
export interface Outcome {
  ok: boolean;
  log: string[];
}

/**
 * Envoi d'une ligne À L'INSTANT où elle est écrite (cf. `stream` dans
 * server.ts). Sans lui, le journal n'existait qu'au RETOUR : déposer une
 * 4-comic enchaîne conversion webp, deux poussées R2, une purge d'edge et un
 * commit git — deux minutes pendant lesquelles l'onglet affichait un texte figé,
 * où rien ne distingue « ça avance » de « c'est mort » (constat Sevih du
 * 28/09 : cru bloqué, ça ne l'était pas).
 */
export type Report = (line: string, doing?: boolean) => void;

/**
 * Journal à deux temps, parce qu'une ligne n'a pas la même valeur selon qu'elle
 * ANNONCE ou CONSTATE :
 *   - `doing` — l'étape commence. Streamée seulement : elle ne dit rien du
 *     résultat et n'a donc rien à faire dans l'`Outcome` relu après coup. C'est
 *     elle qui porte l'information utile ici, une étape ne se signalant sinon
 *     qu'une fois FINIE — soit, pour la plus lente, après la longue attente
 *     qu'il s'agit d'expliquer.
 *   - `done` — l'étape est passée. Streamée ET gardée.
 */
export function journal(report?: Report) {
  const lines: string[] = [];
  return {
    lines,
    doing: (line: string): void => report?.(line, true),
    done: (line: string): void => {
      lines.push(line);
      report?.(line);
    },
  };
}

export const EDITORIAL_COMICS = resolve('.editorial/comics');

/** Le staging entier peut partir (des centaines de fichiers) : large, mais fini. */
const ASSETS_TIMEOUT_MS = 15 * 60_000;

/** Une famille d'images que quick produit lui-même (`OWN_FAMILIES` d'`assets-push-args.mjs`). */
export type OwnFamily = 'images/patch-notes/' | 'images/4-comics/';

/**
 * `assets:push --only` : ce que cette famille a de neuf sur R2, puis la purge de
 * l'edge. Pas le reste du staging, qui peut être en retard sur ce poste.
 */
export async function pushAssets(only: OwnFamily): Promise<{ ok: boolean; error: string }> {
  const r = await runCommand(
    process.execPath,
    [resolve('scripts/assets-push.mjs'), `--only=${only}`],
    {
      timeoutMs: ASSETS_TIMEOUT_MS,
    },
  );
  return { ok: r.ok, error: (r.error ?? r.stderr).trim() };
}

export const NO_GAME_DATA = 'Pas de données du jeu : lancer un patch (pull) d’abord.';

/** Un jour du calendrier, comme `banner.json` et `isoDate` les écrivent. */
export const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Le refus d'une LISTE entière dont le disque ne porte plus la version chargée. */
export const STALE_LIST =
  'REFUSÉ — le disque a changé depuis le chargement : rien n’est écrit, la saisie reste à la page.';

/** JSON à clés triées : deux objets égaux le sont quel que soit l'ordre de leurs clés. */
export function canonJson(v: unknown): string {
  const sort = (x: unknown): unknown =>
    Array.isArray(x)
      ? x.map(sort)
      : x && typeof x === 'object'
        ? Object.fromEntries(
            Object.entries(x as Record<string, unknown>)
              .filter(([, y]) => y !== undefined)
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([k, y]) => [k, sort(y)]),
          )
        : x;
  return JSON.stringify(sort(v ?? null));
}

/**
 * Le site de dev de ce poste, cible des liens de quick vers le site (guides,
 * événements) : Caddy le sert sous ce nom sur les deux PC (`Caddyfile.dev`,
 * comme `QUICK_HOST` de `lan.ts`). `DEV_SITE_BASE` dans `.env.local` le remplace — un
 * `http://localhost:3000` sans Caddy.
 */
export const DEV_SITE_BASE_DEFAULT = 'https://outerpedia.local';

export const sameJson = (a: unknown, b: unknown): boolean =>
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export const perLang = <T>(of: (lang: Lang) => T): Record<Lang, T> =>
  Object.fromEntries(LANGS.map((l) => [l, of(l)])) as Record<Lang, T>;

/**
 * Les langues que portent presque toutes les notes du fichier, dans l'ordre où
 * le sous-onglet les range : l'anglais se saisit, les autres (celles-ci d'abord, puis
 * le reste des langues du site) se génèrent par « Traduire » et se relisent.
 */
export const NOTE_LANGS: readonly Lang[] = ['en', 'fr', 'es'];

export const trimmed = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

export const isRecord = (v: unknown): v is Record<string, unknown> =>
  Boolean(v) && typeof v === 'object' && !Array.isArray(v);
