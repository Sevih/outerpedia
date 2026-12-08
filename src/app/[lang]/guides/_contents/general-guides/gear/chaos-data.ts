/**
 * Onglet Chaos du guide gear : liens vers les fiches de l'équipement Chaos et
 * familles d'Astral Prisms, lus par l'accesseur `@/lib/data/equipment-chaos`.
 * Les valeurs par rang vivent sur les fiches `/equipment/<slug>` : le guide ne
 * les recopie pas.
 */
import type { Lang } from '@/lib/i18n/config';
import { lRec } from '@/lib/i18n/localize';
import type { LocalizedText } from '@contracts';
import { getAstralPrisms, getChaosModules, getChaosReactors } from '@/lib/data/equipment-chaos';

/** Grades du jeu couverts par le guide : Legendary (`unique`) puis Epic (`rare`). */
const GRADES = ['unique', 'rare'] as const;
export type ChaosGrade = (typeof GRADES)[number];

export interface ChaosLink {
  grade: ChaosGrade;
  name: LocalizedText;
  slug: string;
}

const byGrade = <T extends { grade: string; fixed: boolean }>(items: T[]): T[] =>
  GRADES.flatMap((g) => items.filter((i) => i.grade === g && !i.fixed));

/**
 * Fiches des Reactors à stats tirées (Legendary, Epic). Les Reactors à lignes
 * fixes (Starter, récompenses) restent dans l'onglet Chaos Gear.
 */
export function reactorLinks(): ChaosLink[] {
  return byGrade(getChaosReactors()).map((r) => ({
    grade: r.grade as ChaosGrade,
    name: r.name,
    slug: r.slug,
  }));
}

/** Fiches des Modules à effet tiré, par classe (ordre du jeu), Legendary puis Epic. */
export function moduleLinksByClass(): { klass: string; links: ChaosLink[] }[] {
  const out: { klass: string; links: ChaosLink[] }[] = [];
  for (const m of byGrade(getChaosModules())) {
    let row = out.find((o) => o.klass === m.class);
    if (!row) out.push((row = { klass: m.class, links: [] }));
    row.links.push({ grade: m.grade as ChaosGrade, name: m.name, slug: m.slug });
  }
  return out;
}

/** Partie avant « : » (« Crimson Dimension: Smite » → « Crimson Dimension »). */
const familyName = (full: string): string => full.split(/[:：]/)[0]?.trim() ?? full;

/**
 * Familles de prismes par contenu, un nom par élément (« Crimson Dimension,
 * Azure Dimension… » pour Dimensional Singularity).
 */
export function prismFamilies(lang: Lang): { content: string; names: string[] }[] {
  const out: { content: string; names: string[] }[] = [];
  for (const p of getAstralPrisms().prisms) {
    let row = out.find((o) => o.content === p.content);
    if (!row) out.push((row = { content: p.content, names: [] }));
    const name = familyName(lRec(p.name, lang) || p.name.en);
    if (!row.names.includes(name)) row.names.push(name);
  }
  return out;
}
