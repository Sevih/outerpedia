/**
 * Lignes de la grille de `/characters`, calculées côté serveur (sorties de
 * `page.tsx` pour être testées : une page Next n'exporte que ses entrées).
 */
import type { Lang } from '@/lib/i18n/config';
import type { CharacterRow } from '@/components/character/CharactersBrowser';
import {
  characterBaseName,
  characterNamePrefix,
  characterSearchNames,
  getCharacterListItems,
  slugForId,
} from '@/lib/data/characters';
import { releaseDateOf } from '@/lib/data/character-release';
import { characterScaling } from '@/lib/data/damage-scaling';
import { characterTags, loadCuratedCharacters } from '@/lib/data/curated';
import { loadSearchAliases } from '@/lib/data/search-aliases';
import { loadShortNames } from '@/lib/data/short-names';
import { lRec } from '@/lib/i18n/localize';
import { canonicalizeKeys } from '@/lib/data/effect-filters';

export function buildCharacterRows(lang: Lang): CharacterRow[] {
  const curated = loadCuratedCharacters();
  const aliases = loadSearchAliases();
  const shorts = loadShortNames();
  return getCharacterListItems().map((c) => {
    return {
      id: c.id,
      slug: slugForId(c.id) ?? c.id,
      name: characterBaseName(c, lang),
      prefix: characterNamePrefix(c, lang),
      shortName: lRec(shorts[c.id] ?? {}, lang) || undefined,
      searchNames: characterSearchNames(c, aliases[c.id]),
      element: c.element,
      class: c.class,
      subClass: c.subClass ?? null,
      scaling: characterScaling(c.id),
      rarity: c.rarity,
      chainType: c.chainType,
      gift: c.gift,
      role: curated[c.id]?.role,
      isFusion: c.isFusion,
      // Tags DÉRIVÉS DU JEU + le seul tag humain (`free`, curé).
      tags: characterTags(c, curated),
      // Effets repliés sur leurs clés CANONIQUES ici (serveur) — le client ne
      // fait plus que de l'appartenance d'ensemble (glossaires hors bundle).
      buff: canonicalizeKeys('buff', c.buff),
      debuff: canonicalizeKeys('debuff', c.debuff),
      effectsBySource: c.effectsBySource
        ? Object.fromEntries(
            Object.entries(c.effectsBySource).map(([src, v]) => [
              src,
              {
                buff: canonicalizeKeys('buff', v.buff),
                debuff: canonicalizeKeys('debuff', v.debuff),
              },
            ]),
          )
        : undefined,
      teamBonuses: c.teamBonuses,
      releaseDate: releaseDateOf(c.id),
    };
  });
}
