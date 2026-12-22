/**
 * Données SERVEUR communes au wrapper (`index.tsx`) et aux cibles
 * (`target-tables.ts`) : tables lues au disque, glossaire, libellés des
 * conditions.
 */
import { getT } from '@/i18n';
import type { Lang } from '@/lib/i18n/config';
import { lRec } from '@/lib/i18n/localize';
import { buildEffectRefs } from './cond-names';
import { type DamageBuffsData, type DamageTargetsData } from '@/lib/damage/inputs';
import { loadDataJson } from '@/lib/data/disk';
import type { Glossaries, LangDict } from '@contracts';
import { getGlossaries } from '@/lib/data/glossaries';

// Les gros JSON (skills 5,9 Mo, monster-skills 9 Mo, damage/targets, buffs et
// characters) sont lus au DISQUE (`loadDataJson`, cache
// par mtime) et non importés statiquement : un import les mettrait dans le
// graphe de modules, et chaque « Enregistrer » de l'admin qui les réécrit
// recompilait la route (10-40 s de « Compiling… ») — audit D3, 07/08/2026,
// même règle que `lib/data/monsters.ts`. Les petits JSON restent en import.
export const loadMonsterSkills = () =>
  loadDataJson<Record<string, { name?: Record<string, string>; icon?: string } | undefined>>(
    'generated/monster-skills.json',
  );
export const loadDamageTargets = () =>
  loadDataJson<DamageTargetsData>('generated/damage/targets.json');
export const loadDamageBuffs = () => loadDataJson<DamageBuffsData>('generated/damage/buffs.json');

// Glossaire des effets : les buffs/débuffs STANDARDISÉS du jeu (nom, desc à
// magnitude fixe, icône IG_Buff_*).
export const GLOSS: {
  effects: Record<string, { name: LangDict; desc: LangDict; icon: string }>;
  /** Réf de tooltip → id d'effet canonique (pont du nommage des conditions). */
  effectByTooltip: Record<string, string>;
  effectByKey: { buff: Record<string, string>; debuff: Record<string, string> };
  /** Noms localisés des éléments (niveaux de cascade du picker de cible). */
  elements: Record<string, LangDict>;
  /** Titres officiels des familles de modes (« Story », « Origin Story »,
   *  « Special Request ») — entrées du picker de cible qui replient plusieurs
   *  slugs de mode en une seule. */
  modeFamilies?: Record<string, LangDict>;
  /** Titres officiels des saisons de guild raid (n° → « The Frost Legion »…)
   *  — cartes de saison du picker de cible. */
  guildRaidSeasons?: Record<string, LangDict>;
  /** Geas du Guild Raid (id → texte, icône, buffs). */
  geas?: Glossaries['geas'];
  /** Titres localisés des modes (repli si une famille manquait au glossaire). */
  modes?: Record<string, LangDict>;
  /** Quirks « boss » du compte au complet — la stat de COMBAT affichée, comme
   *  la page du boss (`combatStatAt`). */
  bossQuirkMods?: Record<string, number>;
} = getGlossaries();

/** Titre officiel d'une famille de modes (glossaire `modeFamilies`), repli
 *  sur le titre d'un mode membre — jamais de texte écrit main. */
export function modeFamilyLabel(family: string, modeSlug: string, lang: Lang): string {
  const rec = GLOSS.modeFamilies?.[family] ?? GLOSS.modes?.[modeSlug];
  return (rec && (lRec(rec, lang) || rec.en)) || family;
}

/** Libellés des conditions et des classes, dans la langue rendue. */
export async function conditionLabels(lang: Lang) {
  const t = await getT(lang);
  const k = (s: string) => `tools.damage-calculator.${s}` as Parameters<typeof t>[0];
  // Libellés LISIBLES des conditions (Sevih 17/08/2026 — « histoire de
  // comprendre la condition ») : enum brut → gabarit localisé, `{n}` = seuil.
  // Habillage UI (locales, 5 langues) — l'enum brut reste dans les tooltips.
  const CONDITION_ENUMS = [
    'OWNER_RESOURCE',
    'OWNER_HAS_BUFF',
    'OWNER_HAS_ALL_BUFF',
    'OWNER_HAS_NOT_BUFF',
    'OWNER_ALONE',
    'OWNER_TOGETHER',
    'OWNER_RUN_COUNTER',
    'CASTER_HAS_BUFF',
    'CASTER_HAS_NOT_BUFF',
    'CASTER_ENEMY_TEAM_HAS_BUFF',
    'CASTER_HPRATE_OVER',
    'TARGET_HAS_BUFF',
    'TARGET_HAS_NOT_BUFF',
    'TARGET_HPRATE_OVER',
    'TARGET_HPRATE_UNDER',
    'TARGET_RUN_COUNTER',
    // Conditions des passifs de BOSS, vues de l'attaquant
    // (`conditionForAttacker`).
    'OWNER_HPRATE_OVER',
    'OWNER_HPRATE_UNDER',
    'OWNER_HAS_DEBUFF',
    'OWNER_HAS_NOT_DEBUFF',
    'TARGET_HAS_DEBUFF',
    'TARGET_HAS_NOT_DEBUFF',
    'OWNER_SKILL_123',
    'OWNER_SKILL_RANGE_ALL',
    'OWNER_SKILL_RANGE_SINGLE',
    'OWNER_CP_OVER',
    'TARGET_ALONE',
    'TARGET_TOGETHER',
    'TARGET_CLASS',
    'TARGET_OVER_COMPARE_TO_STAT_CASTER',
    'TARGET_UNDER_COMPARE_TO_STAT_CASTER',
    'ATTACKER_ELEMENT_WIN',
    'ATTACKER_ELEMENT_LOSE',
    'ATTACKER_ELEMENT_EQUAL',
    'OWNER_RAGE',
  ] as const;
  const condLabels: Record<string, string> = Object.fromEntries(
    CONDITION_ENUMS.map((c) => [c, t(k(`context.cond.${c.toLowerCase()}` as never))]),
  );
  // Gabarits des conditions à buff RÉFÉRENCÉ : `{buff}` devient un tag inline
  // (icône + nom + desc) côté client — Sevih 22/08/2026.
  const BUFF_REF_ENUMS = [
    'OWNER_HAS_BUFF',
    'OWNER_HAS_ALL_BUFF',
    'OWNER_HAS_NOT_BUFF',
    'CASTER_HAS_BUFF',
    'CASTER_HAS_NOT_BUFF',
    'CASTER_ENEMY_TEAM_HAS_BUFF',
    'TARGET_HAS_BUFF',
    'TARGET_HAS_NOT_BUFF',
    'CASTER_STACK_OVER',
  ] as const;
  const condRefLabels: Record<string, string> = Object.fromEntries(
    BUFF_REF_ENUMS.map((c) => [c, t(k(`context.cond_ref.${c.toLowerCase()}` as never))]),
  );
  // Références d'effets résolues (conditions `*HAS_BUFF*` + DoT des skills) :
  // cond-names.ts, prédicat partagé avec le client via `conditionBuffRef`.
  const effectRefs = buildEffectRefs(loadDamageBuffs(), GLOSS, lang);
  // Classes du binaire → noms localisés du glossaire système (Striker =
  // CCT_ATTACKER en interne, Healer = CCT_PRIEST).
  const classNames: Record<string, string> = {
    CCT_DEFENDER: t('sys.class.defender'),
    CCT_ATTACKER: t('sys.class.striker'),
    CCT_RANGER: t('sys.class.ranger'),
    CCT_MAGE: t('sys.class.mage'),
    CCT_PRIEST: t('sys.class.healer'),
  };
  return { condLabels, condRefLabels, effectRefs, classNames };
}
