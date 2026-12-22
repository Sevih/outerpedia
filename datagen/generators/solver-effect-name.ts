/**
 * Nom EN de l'effet que désigne une condition de buff (`BuffConditionValue`) : un
 * GROUPE d'effets (`ToolTipGroupTemplet`), dont le numéro peut être aussi celui d'un
 * effet sans rapport (51 = Fierce Offensive de Notia, pas l'effet 51).
 */
import type { buildEffectGlossary } from '../lib/effects';

type Glossary = Pick<ReturnType<typeof buildEffectGlossary>, 'effects' | 'byTooltip'>;

/**
 * Groupe à un seul nom → ce nom ; hors groupe, ou groupe qui se contient lui-même →
 * l'effet de ce numéro. Lève sinon : un nom choisi au hasard serait servi comme vrai.
 */
export function effectNamer(
  glossary: Glossary,
  groups: ReadonlyMap<string, readonly string[]>,
): (id: string) => string {
  const nameOf = (id: string): string | undefined =>
    (glossary.effects.get(id) ?? glossary.effects.get(glossary.byTooltip.get(id) ?? ''))?.name.en;
  return (id) => {
    const members = groups.get(id);
    if (!members || members.includes(id)) {
      const name = nameOf(id);
      if (name) return name;
    } else {
      const names = new Set(members.map(nameOf));
      const [name] = names;
      if (names.size === 1 && name) return name;
    }
    throw new Error(`solver : effet ${id} sans nom`);
  };
}
