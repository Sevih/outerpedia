/**
 * GARDE DE SORTIE commune aux extracteurs damage : le roster VALIDÉ du wiki.
 *
 * Les tables locales peuvent porter un patch NON PROMU (persos pas encore
 * sortis) — les artefacts damage étant committés et publics, on n'émet que ce
 * qui se rattache à un perso présent dans `data/generated/characters.json`
 * (preuve d'intégration, même philosophie que `lib/released.ts` : on ne filtre
 * QUE sur une preuve, jamais sur une absence de donnée).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cachedByFile } from '../lib/file-cache';

/** Lecteur du roster de `path` : relu quand le fichier change (cf. `integratedIds`). */
export const rosterOf = (path: string): (() => Set<string> | null) =>
  cachedByFile(path, () => {
    try {
      return new Set(Object.keys(JSON.parse(readFileSync(path, 'utf8')) as object));
    } catch {
      console.warn(
        `⚠ ${path} illisible — sortie SANS filtre de roster ` +
          '(risque d’émettre un perso non intégré).',
      );
      return null;
    }
  });

/**
 * Ids du roster validé, ou `null` si le fichier est illisible (→ pas de filtre,
 * mais l'avertissement le signale). Les extracteurs d'un même run partagent la
 * lecture ; une intégration dans quick, qui réécrit le fichier, la périme.
 */
export const integratedIds = rosterOf(resolve('data/generated/characters.json'));
