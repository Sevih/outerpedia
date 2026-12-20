/**
 * Accès à l'ÉQUIPEMENT CHAOS (patch 1.4.23) : Chaos Reactor, Chaos Module
 * (`data/generated/equipment/chaos-{reactor,module}.json`) et Astral Prisms
 * (`data/generated/astral-prisms.json`). Le site les décrit, et le
 * calculateur de dégâts les prend en saisie (lib/damage/chaos-growth.ts) ; ni
 * builds, ni source d'obtention pour l'instant.
 *
 * Slugs : le nom EN (`slugifyEquipment`, règle du site), DÉPARTAGÉ quand
 * plusieurs objets portent le même nom — le jeu en a trois « Chaos Reactor »
 * et trois « Chaos Module – <classe> ». Un homonyme prend le grade du jeu
 * (`-legendary`, `-epic`) ; s'il en reste deux, celui dont toutes les lignes
 * sont FIXES (récompense à une option par ligne) prend `-fixed`. L'id ne sert
 * qu'en tout dernier recours (garde-fou d'un futur doublon).
 */
import type {
  AstralPrismsFile,
  ChaosModuleFile,
  ChaosModuleItem,
  ChaosModuleOption,
  ChaosReactorFile,
  ChaosReactorItem,
} from '@contracts';
import { slugifyEquipment } from '@/lib/data/equipment';
import reactorData from '@data/generated/equipment/chaos-reactor.json';
import moduleData from '@data/generated/equipment/chaos-module.json';
import prismData from '@data/generated/astral-prisms.json';

const REACTORS = reactorData as unknown as ChaosReactorFile;
const MODULES = moduleData as unknown as ChaosModuleFile;
const PRISMS = prismData as unknown as AstralPrismsFile;

export function getChaosReactorFile(): ChaosReactorFile {
  return REACTORS;
}

export function getChaosModuleFile(): ChaosModuleFile {
  return MODULES;
}

export function getAstralPrisms(): AstralPrismsFile {
  return PRISMS;
}

/** Suffixe de slug d'un grade (vocabulaire EN du jeu : Legendary, Epic). */
const GRADE_SLUG: Record<string, string> = {
  normal: 'normal',
  magic: 'superior',
  rare: 'epic',
  unique: 'legendary',
};

/** Reactor dont chaque ligne n'a qu'UNE option possible (lignes fixes). */
export function isFixedReactor(item: ChaosReactorItem): boolean {
  return item.optionGroups.every((g) => (REACTORS.pools[g] ?? []).length === 1);
}

/** Module à effet unique (une seule ligne dans son groupe). */
export function isFixedModule(item: ChaosModuleItem): boolean {
  return (MODULES.groups[item.optionGroup] ?? []).length === 1;
}

/**
 * Slugs départagés d'une liste d'objets (id → slug). Règle de l'en-tête :
 * nom, puis grade, puis `-fixed`, puis l'id.
 */
function disambiguate<T extends { id: string; grade: string; name: { en: string } }>(
  items: T[],
  fixed: (i: T) => boolean,
): Map<string, string> {
  const step = (list: { id: string; slug: string }[], next: (id: string) => string | undefined) => {
    const count = new Map<string, number>();
    for (const e of list) count.set(e.slug, (count.get(e.slug) ?? 0) + 1);
    return list.map((e) => {
      if ((count.get(e.slug) ?? 0) < 2) return e;
      const suffix = next(e.id);
      return suffix ? { id: e.id, slug: `${e.slug}-${suffix}` } : e;
    });
  };
  const byId = new Map(items.map((i) => [i.id, i]));
  let list = items.map((i) => ({ id: i.id, slug: slugifyEquipment(i.name.en) }));
  list = step(list, (id) => GRADE_SLUG[byId.get(id)!.grade] ?? byId.get(id)!.grade);
  list = step(list, (id) => (fixed(byId.get(id)!) ? 'fixed' : undefined));
  list = step(list, (id) => id);
  return new Map(list.map((e) => [e.id, e.slug]));
}

/** Un Reactor avec son slug d'URL. */
export interface ChaosReactorView extends ChaosReactorItem {
  slug: string;
  fixed: boolean;
}

/** Un Module avec son slug d'URL et ses effets (lignes du groupe). */
export interface ChaosModuleView extends ChaosModuleItem {
  slug: string;
  fixed: boolean;
  options: ChaosModuleOption[];
}

export function getChaosReactors(): ChaosReactorView[] {
  const slugs = disambiguate(REACTORS.items, isFixedReactor);
  return REACTORS.items.map((i) => ({ ...i, slug: slugs.get(i.id)!, fixed: isFixedReactor(i) }));
}

export function getChaosModules(): ChaosModuleView[] {
  const slugs = disambiguate(MODULES.items, isFixedModule);
  return MODULES.items.map((i) => ({
    ...i,
    slug: slugs.get(i.id)!,
    fixed: isFixedModule(i),
    options: MODULES.groups[i.optionGroup] ?? [],
  }));
}

/**
 * Effets d'un Module regroupés par effet (`effect`), niveaux triés du plus fort
 * (Lv.1) au plus faible, dans l'ordre du jeu.
 */
export function moduleEffects(options: ChaosModuleOption[]): ChaosModuleOption[][] {
  const by = new Map<string, ChaosModuleOption[]>();
  for (const o of options) (by.get(o.effect) ?? by.set(o.effect, []).get(o.effect)!).push(o);
  return [...by.values()].map((l) => [...l].sort((a, b) => a.level - b.level));
}

/**
 * Libellé du jeu d'un rang d'option Chaos (`OptionGrade`, 1 = le plus fort), avec
 * sa couleur. Le client l'affiche devant l'option (`GradeText` de
 * `CItemMainOption` et `CItemSpecialOption` : `SYS_SPECIAL_EQUIP_OPTION_GRADE_{n}`),
 * texte TextSystem identique dans les six langues — d'où une table ici plutôt
 * que soixante clés de locale ; `equipment-chaos.test.ts` la compare au jeu.
 */
export const OPTION_GRADE_TEXT: Readonly<Record<number, string>> = {
  1: '<color=#b266ff>SSS</color>',
  2: '<color=#b266ff>SS</color>',
  3: '<color=#b266ff>S</color>',
  4: '<color=#F5340E>AAA</color>',
  5: '<color=#F5340E>AA</color>',
  6: '<color=#F5340E>A</color>',
  7: '<color=#0EA8F5>B</color>',
  8: '<color=#27D054>C</color>',
  9: '<color=#778899>D</color>',
  10: '<color=#778899>E</color>',
};

/** Libellé d'un rang (repli : le numéro, si le jeu ajoute un rang inconnu ici). */
export function optionGradeText(rank: number): string {
  return OPTION_GRADE_TEXT[rank] ?? String(rank);
}

/**
 * Valeur d'un effet de Module lue dans sa description : le premier segment
 * `<color=…>…</color>` du jeu (« 50% »). Repli : le texte entier.
 */
export function moduleEffectValue(desc: string): string {
  const m = /<color=[^>]*>([^<]*)<\/color>/.exec(desc);
  return m ? m[1] : desc;
}
