import { getT } from '@/i18n';
import type { Lang } from '@/lib/i18n/config';
import { lRec } from '@/lib/i18n/localize';
import { characterDisplayName, getAllCharacters } from '@/lib/data/characters';
import {
  fillPlaceholders,
  getAmuletFamilies,
  getEEViews,
  getSetViews,
  getTalismanFamilies,
  getWeaponFamilies,
  gearPassivesText,
  passiveTextAt,
  resolvePassives,
  type GearFamily,
} from '@/lib/data/equipment';
import {
  difficultyLabel,
  encounterSpawnContexts,
  getEncounters,
  modeLabel,
  storyFamilyOf,
  type Encounter,
} from '@/lib/data/encounters';
import { getMonster } from '@/lib/data/monsters';
import { getTranscendTiers } from '@/lib/data/char-progression';
import { getProgression } from '@/lib/data/progression';
import { getDamageGrowth } from '@/lib/data/damage-growth';
import { statName } from '@/lib/data/stat-glossary';
import { TARGET_OWN_STATS } from '@/lib/damage/types';
import { SHEET_FIELDS, TARGET_FIELDS, TARGET_OWN_KEYS } from '@/lib/damage/scenario';
import {
  infiltrationOrder,
  presetSpawnCombat,
  presetDrawnBuffs,
  presetRankOptions,
  presetOwnStats,
  presetSpawnPremium,
  presetSpawnStats,
} from '@/lib/damage/preset-target';
import { monsterQuirkMods, quirkBossType, type SpawnContext } from '@/lib/monster-stats';
import { familyMembersFor, talismanMainBuffs, uniqueGroupsOf } from '@/lib/damage/preset-gear';
import { conditionBuffRef } from '@/lib/damage/gear';
import {
  ascensionBuffId,
  ascensionCode,
  moduleCode,
  moduleOptionWeighs,
  PERSONAL_GIFT_NODES,
  PRISM_STATS,
  prismCode,
  type PersonalGiftNode,
  type PrismStat,
} from '@/lib/damage/chaos-growth';
import { getAstralPrisms, getChaosModules, moduleEffects } from '@/lib/data/equipment-chaos';
import { getPersonalGift } from '@/lib/data/personal-gift';
import {
  CLASS_ENUM,
  COMPARED_STATS,
  conditionForAttacker,
  contentBuffEntries,
  geasEntries,
  staticBossPassives,
  type BossPassiveEntry,
} from '@/lib/damage/passives';
import { guildRaidGeas, guildRaidSeason } from '@/lib/damage/geas';
import { singularityExChoice } from '@/lib/damage/singularity';
import { getChaosRift } from '@/lib/data/chaos-rift';
import { singularityExBuffs, singularityRules } from '@/lib/data/singularity';
import { buildEffectRefs, condRefKey } from './cond-names';
import {
  sheetSlugOfStat,
  type DamageBuffsData,
  type DamageCharactersData,
  type DamageTargetsData,
} from '@/lib/damage/inputs';
import type { ActiveBuff } from '@/lib/damage/aggregate';
import { loadDataJson } from '@/lib/data/disk';
import { burstSkills, dedupSkills } from '@/lib/skill-view';
import { img } from '@/lib/images';
import type { BuffValues, EncountersFile, Glossaries, LangDict, Skill } from '@contracts';
import { getDamageScaling } from '@/lib/data/damage-scaling';
import { getEquipmentPassives } from '@/lib/data/equipment-passives';
import { getEquipmentEe } from '@/lib/data/equipment-ee';
import { getEquipmentPools } from '@/lib/data/equipment-pools';
import { getEquipmentSets } from '@/lib/data/equipment-sets';
import { getGlossaries } from '@/lib/data/glossaries';
import { getQuirks } from '@/lib/data/quirks';
import { DamageCalculatorBrowser } from './DamageCalculatorBrowser';
import {
  type DcBossPassive,
  type DcDrawnBuff,
  type DcGeas,
  type DcBuffOption,
  type DcChar,
  type DcEE,
  type DcGear,
  type DcLabels,
  type DcSet,
  type DcChaos,
  type DcQuirkGroup,
  type DcSkillRow,
  type DcSpawn,
  type DcStatField,
  type DcTalisman,
  type DcTarget,
} from './contracts';

/**
 * Damage Calculator — wrapper SERVEUR, phase UI SEULE (le moteur `src/lib/damage`
 * n'est PAS branché ici : aucune valeur calculée ne sort de cette page tant que
 * les extracteurs damage n'existent pas — cf. docs/specs/damage-report-inputs.md).
 * Le wrapper matérialise tout ce que l'UI montre de RÉEL : roster, kit par perso
 * (S1/S2/S3/Chain, flag `offensive` de la donnée), passifs d'équipement par
 * palier de breakthrough, EE par perso, et TOUS les donjons peuplés
 * d'`encounters.json` comme presets de cible. Le client ne localise rien.
 *
 * Décisions produit (Sevih, 26/07/2026) :
 *   - stats SAISIES depuis la fiche du jeu → seuls comptent les passifs que la
 *     fiche NE porte PAS : sets à effet de combat, arme/accessoire, EE,
 *     Rogue's Charm, et les QUIRKS de compte (réglage localStorage) ;
 *   - monad hors périmètre.
 */

const SCALING = getDamageScaling();
const DUNGEONS = getEncounters();
const QUIRKS = getQuirks();

// Les gros JSON (skills 5,9 Mo, monster-skills 9 Mo, damage/targets, buffs et
// characters) sont lus au DISQUE (`loadDataJson`, cache
// par mtime) et non importés statiquement : un import les mettrait dans le
// graphe de modules, et chaque « Enregistrer » de l'admin qui les réécrit
// recompilait la route (10-40 s de « Compiling… ») — audit D3, 07/08/2026,
// même règle que `lib/data/monsters.ts`. Les petits JSON restent en import.
const loadSkills = () => loadDataJson<Record<string, Skill>>('generated/skills.json');
const loadMonsterSkills = () =>
  loadDataJson<Record<string, { name?: Record<string, string>; icon?: string } | undefined>>(
    'generated/monster-skills.json',
  );
const loadDamageTargets = () => loadDataJson<DamageTargetsData>('generated/damage/targets.json');
const loadDamageBuffs = () => loadDataJson<DamageBuffsData>('generated/damage/buffs.json');
const loadAscensionOptions = () =>
  loadDataJson<{
    groups: Record<string, { grade: string; buffId: string; desc: Record<string, string> }[]>;
  }>('generated/equipment/singularity-options.json');
/** Groupe des bonus +15 d'arme et d'accessoire (les autres sont défensifs). */
const WEAPON_ASCENSION_GROUP = '30000';
const loadDamageCharacters = () =>
  loadDataJson<DamageCharactersData>('generated/damage/characters.json');

interface PassiveEntry {
  name: LangDict;
  desc: LangDict;
  values: BuffValues[];
  levels: number[];
}
const PASSIVES: Record<string, PassiveEntry> = getEquipmentPassives();

// Mains d'EE (pools résolus) : seuls `buff`/`levels`/`label` servent ici.
interface PoolRow {
  buff?: string;
  levels?: number[];
  label?: LangDict;
}
const EE_RAW: Record<string, { options: string[] }> = getEquipmentEe();
const POOLS: Record<string, PoolRow[]> = getEquipmentPools();

// Sets bruts : la CLASSIFICATION (effet fonction des PV manquants) se lit sur
// le TYPE des effets de buff — l'affichage reste localisé via getSetViews.
interface SetEffectRaw {
  effects?: { type: string }[];
}
const SETS_RAW: Record<
  string,
  { tiers: { '2p'?: SetEffectRaw | null; '4p'?: SetEffectRaw | null }[] }
> = getEquipmentSets();
/** Types (slugs de `sets.json`) d'un effet fonction des PV manquants
 *  (`BT_STAT_OWNER_LOST_HP_RATE*`) → l'UI demande les PV actuels. */
const HP_SCALED_TYPES = new Set(['stat_owner_lost_hp_rate', 'stat_owner_lost_hp_rate_half']);

// Glossaire des effets : les buffs/débuffs STANDARDISÉS du jeu (nom, desc à
// magnitude fixe, icône IG_Buff_*).
const GLOSS: {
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

/**
 * Buffs/débuffs de scénario PROPOSÉS : uniquement ceux qui pèsent sur les
 * dégâts (décision Sevih 27/07/2026 — « atk30, def50, cdd50, pen30… »), en
 * QUATRE groupes : buffs/débuffs du lanceur, buffs/débuffs de la cible.
 * `stat` = slug de la fiche : le chip n'apparaît que si la stat est pertinente
 * pour l'attaquant choisi (même filtre que la saisie des stats) — un buff DEF
 * sur un ATK-scaler n'est jamais proposé.
 */
type FxKey = { key: string; from: string; stat?: string };
const ATTACKER_BUFFS: FxKey[] = [
  { key: 'atk', from: 'BT_STAT|ST_ATK', stat: 'atk' },
  { key: 'def', from: 'BT_STAT|ST_DEF', stat: 'def' },
  { key: 'chd', from: 'BT_STAT|ST_CRITICAL_DMG_RATE', stat: 'critical_dmg' },
  { key: 'pen', from: 'BT_STAT|ST_PIERCE_POWER_RATE', stat: 'pierce_power_rate' },
  { key: 'spd', from: 'BT_STAT|ST_SPEED', stat: 'speed' },
  { key: 'eff', from: 'BT_STAT|ST_BUFF_CHANCE', stat: 'buff_chance' },
];
// Miroir débuff : les MÊMES stats du lanceur, réduites (mêmes conditions).
const ATTACKER_DEBUFFS: FxKey[] = [
  { key: 'atk_down', from: 'BT_STAT|ST_ATK', stat: 'atk' },
  { key: 'def_down', from: 'BT_STAT|ST_DEF', stat: 'def' },
  { key: 'chd_down', from: 'BT_STAT|ST_CRITICAL_DMG_RATE', stat: 'critical_dmg' },
  // `BT_STAT|ST_PIERCE_POWER_RATE` côté débuff = « Spatial Distortion » (boss
  // spécifique) — la clé générique du glossaire porte le bon nom.
  { key: 'pen_down', from: 'REDUCED_PENETRATION', stat: 'pierce_power_rate' },
  { key: 'spd_down', from: 'BT_STAT|ST_SPEED', stat: 'speed' },
  { key: 'eff_down', from: 'BT_STAT|ST_BUFF_CHANCE', stat: 'buff_chance' },
];
// Côté CIBLE : la DEF et la réduction de dégâts pèsent toujours sur le calcul ;
// la Résilience ne sert qu'aux kits qui POSENT des debuffs (EFF).
const TARGET_BUFFS: FxKey[] = [
  { key: 't_def', from: 'BT_STAT|ST_DEF' },
  { key: 't_res', from: 'BT_STAT|ST_BUFF_RESIST', stat: 'buff_chance' },
];
const TARGET_DEBUFFS: FxKey[] = [
  { key: 't_def_down', from: 'BT_STAT|ST_DEF' },
  // « Dégâts subis » n'a pas de valeur standard : l'effet se déclare sous le nom
  // du skill qui le pose (Alice, Titia…), pas par un bouton.
  { key: 't_marked', from: 'BT_MARKING' },
  { key: 't_res_down', from: 'BT_STAT|ST_BUFF_RESIST', stat: 'buff_chance' },
];

/**
 * Main d'EE « dégâts vs élément » — la SEULE stat d'EE qui touche aux dégâts
 * sans figurer sur la fiche perso (décision Sevih 27/07/2026) : l'UI demande
 * alors le niveau de l'EE (+0..+10) et affiche le montant du palier.
 */
const EE_DMG_MAIN = /^BID_CEQUIP_MAIN_DMG_(FIRE|WATER|EARTH|LIGHT|DARK)$/;

/** Slots du kit. Chain/dual : hors périmètre du calc (décision Sevih 26/07/2026). */
const KIT_SLOTS: { type: string; slot: string }[] = [
  { type: 'first', slot: 'S1' },
  { type: 'second', slot: 'S2' },
  { type: 'ultimate', slot: 'S3' },
];

/**
 * RÉFÉRENTIEL des stats de la fiche personnage (ordre du panneau détaillé du
 * jeu, `STEP_STAT_KEYS`), moins ce qui ne sert JAMAIS aux dégâts de
 * l'attaquant : lignes défensives (DMG RED %, CDMG RED %) et RES (décision
 * Sevih 26/07/2026). `pierce_power_rate` et `damage_boost` sont bien des lignes
 * de la fiche — le Penetration Set est donc capturé par la saisie, pas par un
 * passif (confirmé Sevih 26/07/2026). Le lifesteal est IGNORÉ : il ne touche
 * pas aux dégâts. Ce tableau fixe l'ordre et l'unité ; ce qui est réellement
 * DEMANDÉ par perso vient de `statKeysFor`. La table vit dans la LIB
 * (`SHEET_FIELDS`) : le pont z → moteur applique les MÊMES percent (% → ‰).
 */
const SHEET_STATS = SHEET_FIELDS;

/**
 * Stats de la fiche à SAISIR pour un perso — on ne demande QUE ce qui sert à
 * SES dégâts (décision Sevih 26/07/2026) : sa stat d'attaque (ATK, ou HP/DEF si
 * son kit la swap), les multiplicateurs universels (CHD, PEN %, DMG UP %), et
 * les scalings annexes dérivés de son kit (`damage-scaling.json`). La CHC n'est
 * demandée que si le kit scale dessus : le crit du rapport est un interrupteur,
 * pas un tirage. La RES ne sert jamais à l'attaquant. L'EFF est demandée à
 * TOUS depuis le 19/10/2026 (pose des DOT) : elle est montrée face à la RES
 * de la cible, dans la carte cible.
 */
function statKeysFor(id: string): string[] {
  const s = SCALING[id];
  const keys = new Set<string>([
    s?.attackStat ?? 'atk',
    'critical_dmg',
    'pierce_power_rate',
    'damage_boost',
  ]);
  for (const b of s?.bonusStats ?? []) keys.add(b);
  if (s?.lostHpDmg) keys.add('hp');
  keys.add('buff_chance');
  // Intersection avec la fiche, dans son ordre (écarte p. ex. `get_gold_rate`).
  return SHEET_STATS.filter((f) => keys.has(f.slug)).map((f) => f.slug);
}

/**
 * Seuls les sets à passif de COMBAT comptent : les sets de stats pures (Attack,
 * Critical Hit…) sont déjà dans les stats de la fiche saisie (décision Sevih
 * 26/07/2026). Ids de `sets.json` : Revenge, Patience, Pulverization,
 * Swiftness, Weakness, Augmentation.
 */
export const DAMAGE_SET_IDS = new Set(['15', '16', '17', '19', '20', '21']);

/** Libellé d'un spawn hors guild raid et tour : libellé de la donnée, sinon
 *  « Rank n » (échelle par rangs), « Tier n » (paliers du Chaos Rift, R-017),
 *  « #n » (stage), « #i » au-delà du premier spawn. */
export function spawnLabel(
  s: Pick<SpawnContext, 'stageLabel' | 'rank' | 'stage' | 'stageTerm'>,
  i: number,
  tier: (n: string) => string,
): string {
  if (s.stageLabel != null) return s.stageLabel;
  if (s.rank) return `Rank ${s.rank}`;
  if (s.stage) return s.stageTerm === 'tier' ? tier(String(s.stage)) : `#${s.stage}`;
  return i ? `#${i + 1}` : '';
}

/**
 * Les SKIRMISH du Monad Gate restent hors périmètre ; les boss « Dimensional
 * Singularity » (monad_battle_2, libellé du glossaire des modes) sont des
 * cibles réelles (Sevih 27/07/2026 — révise la décision du 26/07).
 */
const EXCLUDED_MODES = new Set(['monad_battle_1']);

/**
 * Catégories de quirks PERTINENTES pour les dégâts → clé i18n de leur libellé.
 * `utility` (économie/farm) est écartée : aucun nœud de combat. `adventure`
 * aussi : l'Adventure License a fermé au patch du 06/10/2026 et le client
 * (`CheckNodeApply`, 1.4.18) n'applique plus jamais cet arbre, remboursé —
 * `quirks.json` le porte tant que le refresh ne l'en a pas sorti.
 */
const QUIRK_CATEGORY_KEY: Record<string, string> = {
  pve: 'settings.quirk_counteract',
  class: 'settings.quirk_class',
  elemental: 'settings.quirk_element',
};

/**
 * Nœuds de quirk retenus : OFFENSIFS uniquement (décision Sevih 26/07/2026 —
 * ce qui s'applique à l'ATTAQUANT, pas au défenseur), et hors hausses de stats
 * inconditionnelles portées par le canal éveil (IOT_STAT — déjà dans la fiche
 * saisie, transparentes pour le moteur). Sur les données réelles :
 *   - dégâts accrus (vs Break / boss / Skill Chain / avantage élémentaire,
 *     « damage of Mage heroes ») ;
 *   - Reduces Resilience of the Boss (fait tenir NOS debuffs) ;
 *   - miss chance réduite (la branche Esquivé du rapport) ;
 *   - les nœuds MAÎTRES de classe « Attack/Effectiveness of Striker/Ranger
 *     heroes » : des `BT_STAT_PREMIUM` (IOT_BUFF) — dans la fiche, MAIS leur
 *     taux doit être déclaré pour la défactorisation § 16.4 (mesuré
 *     24/08/2026 : le tick du Bleed de Francesca bufflé ATK +30 % exige le
 *     nœud Striker à 150 ‰ — sans lui, +2,97 % d'écart ; la version OAT_ADD
 *     du nœud Ranger est mathématiquement transparente, le moteur l'ignore
 *     sans dommage).
 * Écartés : reduces damage taken, Resilience conditionnelle, Reduces
 * Effectiveness of the Boss, Priority, stats défensives — côté défenseur.
 * Classification sur le texte EN ; l'affichage reste localisé.
 */
// SENSIBLE à la casse : « damage » minuscule = dégâts infligés ; « Critical
// Damage » (majuscule) est la stat plate de la fiche, qui ne doit PAS matcher.
const OFFENSIVE_QUIRK_DESC =
  /[Ii]ncreases [^.]*damage|Reduces Resilience of the Boss|[Rr]educes miss chance|[Ii]ncreases (Attack|Effectiveness) of <color=[^>]+>\w+<\/color> heroes/;

/** Options de module lues par une ligne du rapport (`moduleOptionWeighs`). */
function weighsOnReport(buffId: string): boolean {
  return moduleOptionWeighs(loadDamageBuffs().buffs[buffId]?.[0]);
}

/** Ce kit pose-t-il des Punishments ? */
function posesPunishment(skills: { id: string }[]): boolean {
  const { skills: all } = loadDamageCharacters();
  return skills.some((r) =>
    all[r.id]?.levels
      .at(-1)
      ?.buffIds.some((b) => loadDamageBuffs().buffs[b]?.[0]?.type === 'BT_DOT_PUNISH'),
  );
}

/** Choix du Personal Gift et de l'équipement Chaos, textes du jeu. */
function chaosOptions(lang: Lang): DcChaos {
  const nodes = getPersonalGift().trees.flatMap((tr) => tr.nodes);
  const gift = (Object.keys(PERSONAL_GIFT_NODES) as PersonalGiftNode[]).flatMap((key) => {
    const n = nodes.find((x) => String(x.id) === PERSONAL_GIFT_NODES[key]);
    if (!n) return [];
    const desc = lRec(n.desc, lang) || n.desc.en;
    return [{ key, texts: n.levels.map((l) => desc.replace('{0}', l.value ?? '')) }];
  });
  const modules: DcChaos['modules'] = {};
  for (const m of getChaosModules()) {
    const list = (modules[m.class] ??= []);
    for (const o of moduleEffects(m.options).flat()) {
      const code = moduleCode(o.buffId);
      if (list.some((x) => x.code === code) || !weighsOnReport(o.buffId)) continue;
      const label = (lRec(o.desc, lang) || o.desc.en).replace(/<[^>]+>/g, '');
      list.push({ code, label });
    }
  }
  const levels = getAstralPrisms().buffs;
  const prisms = (Object.keys(PRISM_STATS) as PrismStat[]).flatMap((stat) =>
    (levels[`BID_ASTRAL_PRISM_SINGULARITY_${PRISM_STATS[stat]}`] ?? []).map((l) => ({
      code: prismCode({ stat, level: l.level }),
      // Valeur d'abord : la case est étroite.
      label: `+${l.display} ${statName(stat, lang)}`,
    })),
  );
  const infusion: DcChaos['infusion'] = {};
  for (const [id, c] of Object.entries(loadDamageCharacters().characters)) {
    const value = c.dailyGiftBuffId
      ? loadDamageBuffs().buffs[c.dailyGiftBuffId]?.[0]?.value
      : undefined;
    if (value !== undefined) infusion[id] = `+${value / 10}% ${statName('damage_boost', lang)}`;
  }
  const ascension: DcChaos['ascension'] = [];
  for (const o of loadAscensionOptions().groups[WEAPON_ASCENSION_GROUP] ?? []) {
    const code = ascensionCode(o.buffId);
    const value = loadDamageBuffs().buffs[o.buffId]?.[0]?.value;
    if (value === undefined || ascensionBuffId(code) === undefined) continue;
    const key = code.replace(/_\d+$/, '');
    let effect = ascension.find((x) => x.key === key);
    if (!effect) {
      // Le texte du jeu sans son rang ni son montant, choisis à côté.
      const label = (lRec(o.desc, lang) || o.desc.en)
        .replace(/^<[^>]+>[^<]*<[^>]+>[\s:：]*/, '')
        .replace(/<[^>]+>[^<]*<[^>]+>/, '…');
      ascension.push((effect = { key, label, values: [] }));
    }
    effect.values.push({ code, label: `${o.grade} · +${value / 10}%` });
  }
  return { gift, modules, prisms, infusion, ascension };
}

export default async function DamageCalculator({ lang }: { lang: Lang }) {
  const t = await getT(lang);
  const k = (s: string) => `tools.damage-calculator.${s}` as Parameters<typeof t>[0];

  // Roster + kit par perso (types de skills depuis la donnée, jamais devinés).
  const SKILLS = loadSkills();
  const chars: DcChar[] = [];
  const kits: Record<string, DcSkillRow[]> = {};
  /** Skills S1 à S3 d'un kit, en rangées de saisie. */
  const rowsOf = (skillIds: string[]): DcSkillRow[] => {
    const skills = dedupSkills(skillIds.map((id) => SKILLS[id]).filter(Boolean));
    // Déclinaisons burst_1..3 du kit (règle partagée avec la fiche perso) :
    // leurs descs vont au popover du skill burstable, en vert/bleu/rouge.
    const burstIds = burstSkills(skills).map((b) => b.id);
    const rows: DcSkillRow[] = [];
    for (const { type, slot } of KIT_SLOTS) {
      const sk = skills.find((s) => s.type === type);
      if (!sk) continue;
      rows.push({
        slot,
        // Clé du catalogue de skills chargé à la demande côté client (descs
        // du popover d'icône — Sevih 18/08/2026).
        id: sk.id,
        ...(sk.burstAP?.length && burstIds.length ? { burstIds } : {}),
        name: lRec(sk.name, lang) || sk.name.en,
        ...(sk.icon ? { iconSrc: img.skill(sk.icon) } : {}),
        offensive: sk.offensive,
        // Multi-cible (RangeType all/double) : conditionne la saisie du nombre
        // de cibles touchées (décroissance AoE) — inutile sur un kit mono-cible.
        ...(sk.range === 'all' || sk.range === 'double' ? { aoe: true } : {}),
        maxLevel: sk.maxLevel,
      });
    }
    return rows;
  };
  const forms = Object.entries(loadDamageCharacters().forms ?? {});
  for (const c of getAllCharacters()) {
    const rows = rowsOf(c.skills);
    if (!rows.length) continue;
    kits[c.id] = rows;
    const form = forms.find(([, f]) => f.baseId === c.id);
    if (form) kits[form[0]] = rowsOf(form[1].skills.map((r) => r.id));
    chars.push({
      id: c.id,
      label: characterDisplayName(c, lang),
      element: c.element,
      cls: c.class,
      rarity: c.rarity,
      statKeys: statKeysFor(c.id),
      ...(form ? { formId: form[0] } : {}),
      ...(form && posesPunishment(form[1].skills) ? { punishes: true as const } : {}),
      // Paliers de transcendance RÉELS du perso (barème de sa rareté ou
      // override), forme compacte — le client reconstruit la rangée d'étoiles
      // via `transcendStarRow` (même slider que la fiche perso, Sevih
      // 27/07/2026).
      transcend: getTranscendTiers(c, lang).map(({ label, star, color }) => ({
        label,
        star,
        color,
      })),
    });
  }
  chars.sort((a, b) => b.rarity - a.rarity || a.label.localeCompare(b.label));

  // Passifs d'arme/accessoire par palier de breakthrough (T0..T4 = values 1..5),
  // avec les VARIANTES PAR CLASSE quand la famille en a (Briareos/Gorgon).
  // Valeurs colorées (balises <color>) : le client rend en GameText.
  const tiersOf = (refs: GearFamily['passives']): string[] =>
    [1, 2, 3, 4, 5].map((tier) => passiveTextAt(refs, tier, lang, true) ?? '');
  /** Icône d'effet du passif (overlay de tuile « comme partout »). */
  const effectIconOf = (refs: GearFamily['passives']): string | undefined =>
    resolvePassives(refs, lang)[0]?.icon || undefined;
  const gearOf = (families: GearFamily[]): DcGear[] =>
    families
      .filter((f) => f.passives.length)
      .map((f) => ({
        slug: f.slug,
        label: lRec(f.name, lang) || f.name.en,
        icon: f.icon,
        grade: f.grade,
        // Tuile « comme partout » (/equipment, gear reco) : étoiles du haut de
        // famille + icône d'effet du passif en overlay.
        star: f.stars[f.stars.length - 1] ?? 0,
        ...(effectIconOf(f.passives) ? { overlayIcon: effectIconOf(f.passives) } : {}),
        classLimits: f.classLimits,
        tiers: tiersOf(f.passives),
        ...(f.classPassives
          ? {
              classTiers: Object.fromEntries(
                f.classPassives.map((cp) => [cp.classLimit, tiersOf(cp.passives)]),
              ),
            }
          : {}),
        // Groupes d'options UNIQUES des tables damage (moteur § 15) — par
        // classe quand les variantes diffèrent (Briareos/Gorgon).
        ...(uniqueGroupsOf(f.ids).length ? { dmgGroups: uniqueGroupsOf(f.ids) } : {}),
        ...(f.classPassives
          ? {
              dmgGroupsByClass: Object.fromEntries(
                f.classPassives.map((cp) => [
                  cp.classLimit,
                  uniqueGroupsOf(familyMembersFor(f, cp.classLimit)),
                ]),
              ),
            }
          : {}),
      }))
      .sort((a, b) => a.label.localeCompare(b.label));
  const weapons = gearOf(getWeaponFamilies());
  const amulets = gearOf(getAmuletFamilies());

  const sets: DcSet[] = getSetViews(lang)
    .filter((s) => DAMAGE_SET_IDS.has(s.id))
    .map((s) => ({
      id: s.id,
      label: lRec(s.name, lang) || s.name.en,
      icon: s.icon,
      p2: s.tiers.map((tier) => tier.p2 ?? null),
      p4: s.tiers.map((tier) => tier.p4 ?? null),
      // Effet fonction des PV manquants (Revenge/Patience/Swiftness) → l'UI
      // demande les PV actuels, qui pèsent sur les stats finales.
      ...(SETS_RAW[s.id]?.tiers.some((t) =>
        [t['2p'], t['4p']].some((e) => e?.effects?.some((x) => HP_SCALED_TYPES.has(x.type))),
      )
        ? { hpScaled: true }
        : {}),
    }))
    .sort((a, b) => a.label.localeCompare(b.label));

  // Buffs/débuffs standardisés à impact (chips de scénario, cf. constantes).
  const buffOptionOf = (
    side: 'buff' | 'debuff',
    o: { key: string; from: string; stat?: string },
  ): DcBuffOption | null => {
    const e = GLOSS.effects[GLOSS.effectByKey[side][o.from] ?? ''];
    if (!e) return null;
    return {
      key: o.key,
      name: lRec(e.name, lang) || e.name.en,
      desc: lRec(e.desc, lang) || e.desc.en,
      icon: e.icon,
      debuff: side === 'debuff',
      ...(o.stat ? { stat: o.stat } : {}),
    };
  };
  const isOption = (x: DcBuffOption | null): x is DcBuffOption => x !== null;
  const buffOptions = {
    atkBuff: ATTACKER_BUFFS.map((o) => buffOptionOf('buff', o)).filter(isOption),
    atkDebuff: ATTACKER_DEBUFFS.map((o) => buffOptionOf('debuff', o)).filter(isOption),
    tgtBuff: TARGET_BUFFS.map((o) => buffOptionOf('buff', o)).filter(isOption),
    tgtDebuff: TARGET_DEBUFFS.map((o) => buffOptionOf('debuff', o)).filter(isOption),
  };

  // Décision Sevih 26/07/2026 : seul le Rogue's Charm influe sur les dégâts
  // (dégâts accrus sur cible break) — les autres talismans sont ignorés.
  const talismans: DcTalisman[] = getTalismanFamilies()
    .filter((f) => f.slug === 'rogues-charm')
    .map((f) => ({
      slug: f.slug,
      label: lRec(f.name, lang) || f.name.en,
      icon: f.icon,
      grade: f.grade,
      star: f.stars[f.stars.length - 1] ?? 0,
      ...(effectIconOf(f.passives) ? { overlayIcon: effectIconOf(f.passives) } : {}),
      text: f.passives.length ? (gearPassivesText(f.passives, lang, false, true) ?? null) : null,
      // Moteur § 15 : seul le 6★ porte l'effet Lv10 (dégâts vs break) — les
      // groupes des variantes basses n'apportent que du CP, sans effet calculé.
      ...(uniqueGroupsOf(f.ids).length ? { dmgGroups: uniqueGroupsOf(f.ids) } : {}),
    }));

  // EE par perso porteur — UNE ligne PAR palier de passif (Lv0 / Lv10), texte
  // rempli aux valeurs du palier, balises <color> conservées (rendu GameText).
  const ees: Record<string, DcEE> = {};
  for (const e of getEEViews()) {
    const rows = e.passives.flatMap((ref) => {
      const p = PASSIVES[ref.id];
      if (!p) return [];
      const desc = lRec(p.desc, lang) || p.desc.en;
      let idx = 0;
      for (let i = 0; i < (p.levels?.length ?? 0); i++) if (p.levels[i] <= ref.level) idx = i;
      const html = p.values.length
        ? fillPlaceholders(desc, p.values[Math.min(idx, p.values.length - 1)])
        : desc;
      return [{ level: ref.level, isAdd: ref.isAdd, html }];
    });
    if (!rows.length) continue;
    // Main « dégâts vs élément » : montant par niveau d'enchant (levels ‰).
    const dmgMain = (EE_RAW[e.itemId]?.options ?? [])
      .flatMap((ref) => POOLS[ref] ?? [])
      .find((o) => o.buff && EE_DMG_MAIN.test(o.buff) && o.levels?.length);
    ees[e.characterId] = {
      name: lRec(e.name, lang) || e.name.en,
      src: img.ee(e.characterId),
      grade: e.grade,
      star: e.star,
      rows,
      ...(dmgMain?.label && dmgMain.levels
        ? {
            dmgMain: {
              label: lRec(dmgMain.label, lang) || dmgMain.label.en,
              levels: dmgMain.levels,
            },
          }
        : {}),
    };
  }

  // Presets de cible : TOUS les donjons peuplés et NON RETIRÉS d'encounters.json,
  // UNE entrée PAR MONSTRE — par BOSS hors histoire, et TOUS rôles confondus en
  // story/origin story (les vagues complètes du picker visuel, demande Sevih
  // 06/08/2026). Toujours de TOUTES les vagues, pas seulement la dernière : les
  // ligues Very Hard/Extreme du world boss jouent leur phase 1 en vague 1 et la
  // phase 2 en vague 2 (`encounterSpawnContexts` partitionne l'échelle de rangs
  // par boss) ; ne garder que la vague finale CACHAIT les phases 1 (bug relevé
  // par Sevih 27/07/2026).
  //
  // `path` = CASCADE de selects sous le mode (hiérarchies actées par Sevih
  // 27/07/2026), chaque niveau porté par la DONNÉE — rien n'est parsé des
  // libellés localisés :
  //   Story            → Saison, Épisode (champs `season`/`episode`)
  //   World Boss       → Rotation (nom du donjon, constant sur les 4 ligues),
  //     puis Ligue (difficulté) — Sevih 17/08/2026
  //   Joint Challenge  → Édition (nom du boss final — la difficulté vit déjà
  //     dans le nom du donjon « … Normal/Hard/Very Hard ») — Sevih 17/08/2026
  //   Pursuit Operation → Difficulté
  //   Special Request  → raid_1/raid_2 REPLIÉS sous le titre du menu
  //     (famille `special_request`), puis Sous-requête (titre officiel
  //     complet — le jeu n'a pas d'« Ecology Study » nu), puis NOM du boss
  //     final du donjon (les 5 échelles de stages — Sevih 17/08/2026)
  //   Guild Raid       → Saison, nommée par le TITRE officiel du raid
  //     (glossaire `guildRaidSeasons`, n° extrait de la CLÉ du groupe
  //     SYS_TITLE_GUILD_RAID_SEASON4_MAIN — clé stable, pas un libellé), puis
  //     les 3 boss de la saison en cartes de LIGNE (le stage se choisit dans
  //     le panneau cible, overgrade > 10 inclus pour le main) — Sevih
  //     17/08/2026, l'axe Main/Sub disparaît
  //   Tours            → Difficulté (Skyward) ou Élément (Elemental)
  //   Infiltration Operation → Étage, puis Zone (ou « Événements » pour les
  //     combats d'événement, sans zone) — `DungeonRef.infiltration`, lu des
  //     tables du jeu
  //   Weekly Conquest / Promotion Challenge / Dimensional Singularity → à plat
  //     (l'échelle vit dans les rangs du spawn).
  const seasonTpl = t(k('target.season_label'));
  const episodeLbl = t(k('target.episode'));
  const floorTpl = t(k('target.floor_label'));
  const zoneTpl = t(k('target.zone_label'));
  const infiltrationEvents = t(k('target.infiltration_events'));
  /** Titre officiel d'une famille de modes (glossaire `modeFamilies`), repli
   *  sur le titre d'un mode membre — jamais de texte écrit main. */
  const famLabel = (family: string, modeSlug: string): string => {
    const rec = GLOSS.modeFamilies?.[family] ?? GLOSS.modes?.[modeSlug];
    return (rec && (lRec(rec, lang) || rec.en)) || family;
  };
  const elemName = (slug: string): string => {
    const e = GLOSS.elements[slug];
    return e ? lRec(e, lang) || e.en : slug;
  };
  const TOWER_DIFF: Record<string, string> = {
    tower: t('guides.difficulty.normal'),
    tower_hard: t('guides.difficulty.hard'),
    tower_very_hard: t('guides.difficulty.very_hard'),
  };
  const cascadeOf = (
    ref: EncountersFile[string],
    posterName: string,
    dungeonName: string,
    diff: string | undefined,
  ): string[] | undefined => {
    if (ref.season != null && ref.episode != null)
      return [seasonTpl.replace('{n}', String(ref.season)), `${episodeLbl} ${ref.episode}`];
    // Sous-requête, puis NOM du boss final du donjon (« Unidentified
    // Chimera »… — Sevih 17/08/2026, plus parlant que l'élément) : le
    // mi-boss de vague 1 des Ecology Study se range sous la même carte.
    if (ref.mode === 'raid_1' || ref.mode === 'raid_2') return [modeLabel(ref, lang), posterName];
    // NOM officiel du raid de la saison (« The Frost Legion »… — Sevih
    // 17/08/2026), puis les boss de la saison À PLAT (main + subs mêlés).
    // Replis en cascade si le glossaire ou la clé de groupe manquait :
    // « Season {n} », puis la clé brute — jamais d'entrée sans chemin dans
    // un mode qui en a, sinon elle devient inatteignable.
    if (ref.mode === 'guild_raid_main_boss' || ref.mode === 'guild_raid_sub_boss') {
      const n = guildRaidSeason(ref);
      const rec = n != null ? GLOSS.guildRaidSeasons?.[String(n)] : undefined;
      const name = rec && (lRec(rec, lang) || rec.en);
      return [name || (n != null ? seasonTpl.replace('{n}', String(n)) : (ref.group ?? ref.mode))];
    }
    // Rotation (le nom du donjon est CONSTANT sur les 4 ligues), puis ligue.
    if (ref.mode === 'world_boss') return [dungeonName, ...(diff ? [diff] : [])];
    // Édition = boss final ; la difficulté vit déjà dans le nom du donjon.
    if (ref.mode === 'event_boss') return [posterName];
    if (ref.mode.startsWith('tower'))
      return [ref.element ? elemName(ref.element) : (TOWER_DIFF[ref.mode] ?? ref.mode)];
    // Étage, puis zone ; les combats d'événement d'un étage sous une carte.
    if (ref.infiltration) {
      const { floor, zone } = ref.infiltration;
      return [
        floorTpl.replace('{n}', String(floor)),
        zone != null ? zoneTpl.replace('{n}', String(zone)) : infiltrationEvents,
      ];
    }
    // Difficulté de la poursuite.
    if (diff) return [diff];
    return undefined;
  };
  // Passifs de BOSS (lib passives.ts — « un débuff comme un autre », Sevih
  // 05/08/2026) : chips AUTO de la section buff/débuff. Le wrapper compose des
  // props LÉGÈRES (nom localisé du passif + libellé stat/valeur) ; la
  // condition élémentaire brute part au client, qui l'évalue contre
  // l'attaquant COURANT avec la même relation § 6 que le moteur.
  const DMG_TARGETS = loadDamageTargets();
  const DMG_BUFFS = loadDamageBuffs();
  const MONSTER_SKILLS = loadMonsterSkills();
  const passiveLabel = (b: ActiveBuff): string => {
    const v = b.value ?? 0;
    const pct = (x: number) => `${x > 0 ? '+' : ''}${x / 10}%`;
    const effect = (id: string): string | undefined => {
      const name = GLOSS.effects[id]?.name;
      return name && (lRec(name, lang) || name.en);
    };
    const option = (key: string): string =>
      t(`guides.boss_display.rank_option_${key}` as Parameters<typeof t>[0]);
    if (b.type === 'BT_STAT' && b.stat) {
      // Réductions de dégâts du boss : stats en ‰, sans équivalent de fiche.
      if (b.stat === 'ST_DMG_REDUCE_RATE') return `${statName('dmg_reduce', lang)} ${pct(v)}`;
      if (b.stat === 'ST_E_CRI_DMG_REDUCE')
        return `${statName('enemy_critical_dmg_reduce', lang)} ${pct(v)}`;
      const slug = sheetSlugOfStat(b.stat);
      const label = slug
        ? statName(slug, lang)
        : b.stat === 'ST_BUFF_RESIST'
          ? statName('buff_resist', lang)
          : b.stat;
      const percent = SHEET_FIELDS.find((f) => f.slug === slug)?.percent === true;
      return `${label} ${b.applyingType === 'OAT_RATE' || percent ? pct(v) : `${v > 0 ? '+' : ''}${v}`}`;
    }
    if (b.type === 'BT_DMG_REDUCE') return `${statName('dmg_reduce', lang)} ${pct(v)}`;
    // Renfort ENHANCE (§ 14.1) : le nom de l'effet du glossaire (« Buff
    // Enhancement » 1092, « Debuff Enhancement » 1094), l'enum brut en repli.
    const enhanceEffect =
      b.type === 'BT_STAT_BUFF_ENHANCE'
        ? '1092'
        : b.type === 'BT_STAT_DEBUFF_ENHANCE'
          ? '1094'
          : '';
    const enhanceName = enhanceEffect ? effect(enhanceEffect) : undefined;
    if (enhanceName) return `${enhanceName} ${pct(v)}`;
    if (b.type === 'BT_DMG_REDUCE_FINAL') return `${option('final_dmg_reduce')} ${pct(v)}`;
    // Jauge : réduite d'un taux, ou intouchable (§ 11).
    if (b.type === 'BT_WG_DMG_REDUCE') return `${option('wg_dmg_reduce')} ${pct(v)}`;
    if (b.type === 'BT_WG_DMG') return `${t(k('context.wg_dmg'))} ${pct(v)}`;
    if (b.type === 'BT_DMG_ELEMENT_SUPERIORITY') return t(k('context.element_advantage'));
    if (b.type === 'BT_WG_INVINCIBLE') return `${option('wg_dmg_reduce')} 100%`;
    if (b.type === 'BT_INVINCIBLE') return effect('27') ?? b.type;
    if (b.type === 'BT_STEALTHED') return effect('98') ?? b.type;
    // Dégâts infligés, au besoin par buff ou débuff porté (§ 9.1).
    const perCount = {
      BT_DMG_OWNER_BUFF: 'own_buffs',
      BT_DMG_OWNER_DEBUFF: 'own_debuffs',
      BT_DMG_TARGET_BUFF: 'tgt_buffs',
      BT_DMG_TARGET_DEBUFF: 'tgt_debuffs',
    }[b.type];
    if (perCount) return `${t(k('context.dmg_word'))} ${pct(v)} × ${t(k(`context.${perCount}`))}`;
    if (b.type === 'BT_DMG' || b.type === 'BT_DMG_TO_BOSS')
      return `${t(k('context.dmg_word'))} ${pct(v)}`;
    if (b.type === 'BT_DMG_NOT_CRITICAL')
      return `${t(k('context.dmg_word'))} (${t(k('result.no_crit'))}) ${pct(v)}`;
    if (b.type === 'BT_DMG_OWNER_STAT' && b.stat) {
      const slug = sheetSlugOfStat(b.stat);
      return `${t(k('context.dmg_word'))} ${pct(v)} × ${slug ? statName(slug, lang) : b.stat}`;
    }
    // Plafonds en valeur FIXE (pas un taux) : tick de Curse et perte de PV
    // (« Fixed Damage », § 14.5).
    const capOf = { BT_DOT_CURSE_CAP: '2', BT_REVERSE_HEAL_CAP: '75' }[b.type];
    if (capOf !== undefined)
      return t(k('context.dot_cap'), {
        e: effect(capOf) ?? '',
        n: v.toLocaleString(),
      });
    // Renfort des DoT subis (§ 14), de tous ou d'un seul.
    const dot = { BT_CURSE_ENHANCE: '2', BT_BLEED_ENHANCE: '3' }[b.type];
    if (b.type === 'BT_ENHANCE_ALL' || dot !== undefined) {
      const only = dot === undefined ? undefined : effect(dot);
      return `${option('dot_dmg_taken')}${only ? ` (${only})` : ''} ${pct(v)}`;
    }
    return `${b.type} ${pct(v)}`;
  };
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
  const effectRefs = buildEffectRefs(DMG_BUFFS, GLOSS, lang);
  // Classes du binaire → noms localisés du glossaire système (Striker =
  // CCT_ATTACKER en interne, Healer = CCT_PRIEST).
  const classNames: Record<string, string> = {
    CCT_DEFENDER: t('sys.class.defender'),
    CCT_ATTACKER: t('sys.class.striker'),
    CCT_RANGER: t('sys.class.ranger'),
    CCT_MAGE: t('sys.class.mage'),
    CCT_PRIEST: t('sys.class.healer'),
  };
  const fill = (tpl: string, v: Record<string, string | number>): string =>
    tpl.replace(/\{(\w+)\}/g, (m, key: string) => String(v[key] ?? m));
  const ELEMENT_SLUGS = ['earth', 'water', 'fire', 'light', 'dark'];
  const elementName = (slug: string | undefined): string =>
    slug ? t(`sys.element.${slug}` as Parameters<typeof t>[0]) : '?';
  const CLASS_SLUGS = Object.keys(CLASS_ENUM);
  const bossCondLabels: Record<string, string> = Object.fromEntries(
    ['HAS_BUFF', 'HAS_NOT_BUFF', 'HAS_DEBUFF', 'HAS_NOT_DEBUFF', 'HAS_BUFF_REF', 'HAS_NOT_BUFF_REF']
      .map((c) => `OWNER_${c}`)
      .map((c) => [c, t(k(`context.boss_cond.${c.toLowerCase()}`))]),
  );
  /** 9997 et 9999 = « un débuff », 9996 et 9998 = « un buff ». */
  const debuffKey = (cond: string, value: number): string =>
    value === 9997 || value === 9999 ? cond.replace('_BUFF', '_DEBUFF') : cond;
  const slotOfSkillType = (type: string): string =>
    ({ SKT_FIRST: 'S1', SKT_SECOND: 'S2', SKT_ULTIMATE: 'S3' })[type] ?? 'Burst';
  /** Qui donne un buff `perTeam`, ou déclenche un effet temporaire. */
  const memberName = (who: { element?: number; class?: string }): string =>
    who.element !== undefined
      ? elementName(ELEMENT_SLUGS[who.element])
      : (classNames[who.class ?? ''] ?? '?');
  // Condition en clair sur la chip : celle de la ligne, précédée du gate
  // d'enrage quand le buff vient du skill d'enrage. `TARGET_ELEMENT` :
  // gabarit `{el}` rempli avec l'élément CET_* de `ConditionValue`
  // (égalité stricte, binaire `CheckElementEqual` — 24/08/2026 ; valeur
  // absente = 0 = Terre, l'extracteur omet les zéros).
  const entryCond = (e: BossPassiveEntry): string | undefined => {
    const condLabel = (): string | undefined => {
      // Effet temporaire : ce qui le pose, quand c'est une classe, et sa durée.
      if (e.turns !== undefined) {
        const cls = CLASS_SLUGS.find((c) => CLASS_ENUM[c] === e.conditionValue);
        return [
          ...(e.condition === 'TARGET_TEAM_ACTIVED_CLASS'
            ? [fill(t(k('context.cond.member_acted')), { who: memberName({ class: cls }) })]
            : []),
          fill(t(k('context.turns')), { n: e.turns }),
        ].join(' · ');
      }
      if (e.perTeam) return fill(t(k('context.cond.per_member')), { who: memberName(e.perTeam) });
      const cond = conditionForAttacker(e);
      if (cond === undefined || cond === 'OWNER_RAGE') return undefined;
      const value = e.conditionValue ?? 0;
      if (cond === 'OWNER_ELEMENT')
        return t(k('context.cond.target_element')).replace(
          '{el}',
          elementName(ELEMENT_SLUGS[value]),
        );
      if (cond === 'OWNER_CLASS')
        return classNames[CLASS_SLUGS.find((c) => CLASS_ENUM[c] === value) ?? ''] ?? cond;
      // Nombre exact de membres d'un élément ou d'une classe dans l'équipe.
      const count = /^OWNER_TEAM_(ELEMENT|CLASS)_([A-Z]+)_COUNT$/.exec(cond);
      if (count) {
        const who =
          count[1] === 'ELEMENT'
            ? elementName(count[2].toLowerCase())
            : (classNames[`CCT_${count[2]}`] ?? count[2]);
        return fill(t(k('context.cond.owner_team_count')), { n: value, who });
      }
      // Comparaison d'une stat des deux combattants (`STAT_TYPE` du client).
      const compare = /^OWNER_(OVER|UNDER)_COMPARE_TO_STAT_CASTER$/.exec(cond);
      if (compare) {
        const slug = sheetSlugOfStat(COMPARED_STATS[value] ?? '');
        // Stat hors combat (compteur propre à un boss) : dite « ressource ».
        return slug === undefined
          ? condLabels.OWNER_RESOURCE
          : fill(
              t(
                k(
                  compare[1] === 'OVER'
                    ? 'context.cond.owner_stat_over'
                    : 'context.cond.owner_stat_under',
                ),
              ),
              { stat: statName(slug, lang) },
            );
      }
      // Buff précis : son nom ; sinon une catégorie (9997 et 9999 = débuffs).
      const ref = conditionBuffRef(cond, e.conditionValue);
      const refName = ref !== undefined ? effectRefs[condRefKey(ref)]?.name : undefined;
      // « Self » désignerait le boss ici : l'attaquant est nommé.
      const own = bossCondLabels[refName !== undefined ? `${cond}_REF` : debuffKey(cond, value)];
      if (own !== undefined) return refName !== undefined ? own.replace('{buff}', refName) : own;
      if (refName !== undefined && condRefLabels[cond] !== undefined)
        return condRefLabels[cond].replace('{buff}', refName);
      return fill(condLabels[debuffKey(cond, value)] ?? cond, {
        n: cond.includes('HPRATE') ? value / 10 : value,
      });
    };
    const condText = condLabel();
    const condParts = [
      ...(e.rage ? [condLabels.OWNER_RAGE] : []),
      ...(e.targetClass !== undefined ? [classNames[e.targetClass] ?? e.targetClass] : []),
      ...(e.callers ? [[...new Set(e.callers.map(slotOfSkillType))].join(' / ')] : []),
      ...(condText !== undefined ? [condText] : []),
    ];
    return condParts.length ? condParts.join(' · ') : undefined;
  };
  const passivesCache = new Map<string, DcBossPassive[]>();
  const bossPassiveChips = (bossId: string): DcBossPassive[] => {
    const hit = passivesCache.get(bossId);
    if (hit) return hit;
    const out: DcBossPassive[] = [];
    const entries = staticBossPassives(bossId, DMG_TARGETS, DMG_BUFFS)?.entries ?? [];
    for (const [entry, e] of entries.entries()) {
      const nameRec = MONSTER_SKILLS[e.skillId]?.name;
      const cond = entryCond(e);
      out.push({
        entry,
        buffId: e.buffId,
        name: nameRec ? lRec(nameRec, lang) || nameRec.en || e.skillId : e.skillId,
        side: e.side === 'attacker' ? 'attacker' : 'target',
        label: passiveLabel(e.buff),
        // Stat du BT_STAT : le Browser tait les chips attaquant dont la stat
        // ne pèse aucun MONTANT pour le kit courant (crit chance… — sauf
        // lecture § 9.1 comme 2000067, cf. `attackerAmountStats` du rapport).
        ...(e.buff.type === 'BT_STAT' && e.buff.stat !== undefined ? { stat: e.buff.stat } : {}),
        ...(e.condition !== undefined ? { condition: e.condition } : {}),
        ...(e.conditionValue !== undefined ? { conditionValue: e.conditionValue } : {}),
        ...(e.targetClass !== undefined ? { targetClass: e.targetClass } : {}),
        ...(cond !== undefined ? { cond } : {}),
        ...(e.rage ? { rage: true as const } : {}),
        ...(e.maxStacks !== undefined ? { maxStacks: e.maxStacks } : {}),
      });
    }
    passivesCache.set(bossId, out);
    return out;
  };
  /** Le monstre a-t-il un skill d'ENRAGE (`SKT_RAGE_ENTER*`) ? — gate de la
   *  coche « Enragé » du contexte. */
  const monsterHasRage = (bossId: string): boolean =>
    (DMG_TARGETS.targets[bossId]?.skills ?? []).some((s) =>
      DMG_TARGETS.skills[s.id]?.type.startsWith('SKT_RAGE_ENTER'),
    );

  // Buffs posés par le contenu (`presetRankOptions`) : listes partagées d'un boss à
  // l'autre, le spawn n'en porte que l'index.
  const rankOptions: string[][] = [];
  const rankOptionsIndex = (options: string[]): number => {
    const at = rankOptions.findIndex((o) => o.join() === options.join());
    return at >= 0 ? at : rankOptions.push(options) - 1;
  };
  /** `CHARACTER_CLASS_TYPE` → classe des persos (`DcChar.cls`). */
  const UI_CLASSES = [undefined, 'defender', 'striker', 'ranger', 'mage', 'healer'];
  // Geas de Guild Raid, par saison : ceux qui changent quelque chose au calcul.
  const geasBySeason: Record<string, DcGeas[]> = {};
  const geasSeasonOf = (ref: EncountersFile[string]): string | undefined => {
    const offered = guildRaidGeas(ref, DUNGEONS, GLOSS.geas ?? {});
    const season = guildRaidSeason(ref);
    if (!offered || season === undefined) return undefined;
    geasBySeason[season] ??= offered.flatMap((g): DcGeas[] => {
      const entries = geasEntries(g, DMG_BUFFS);
      const src = GLOSS.geas?.[g.id];
      if (!entries.length || !src) return [];
      const stats = entries.flatMap((e) =>
        e.buff.type !== 'BT_STAT'
          ? []
          : e.side === 'attacker'
            ? [e.buff.stat ?? '']
            : (e.buff.stat ?? '') in TARGET_OWN_STATS
              ? [`target:${e.buff.stat}`]
              : [],
      );
      // Une seule condition partagée : l'élément ou la classe de l'attaquant.
      const only = entries.map((e) =>
        e.side !== 'attacker'
          ? undefined
          : e.condition === 'OWNER_ELEMENT'
            ? ELEMENT_SLUGS[e.conditionValue ?? 0]
            : e.condition === 'OWNER_CLASS'
              ? UI_CLASSES[e.conditionValue ?? 0]
              : undefined,
      );
      const conds = entries
        .filter((e) => e.stateful)
        .map((e) => [e.buffId, entryCond(e) ?? e.buffId] as const);
      return [
        {
          ...g,
          desc: (lRec(src.desc, lang) || src.desc.en).replace(/\s*(\\n|\n)\s*/g, ' '),
          ...(src.icon ? { icon: src.icon } : {}),
          ...(src.positive ? { positive: true as const } : {}),
          points: src.points,
          ...(stats.length === entries.length ? { stats } : {}),
          ...(only[0] !== undefined && only.every((o) => o === only[0]) ? { only: only[0] } : {}),
          ...(conds.length ? { conds: Object.fromEntries(conds) } : {}),
        },
      ];
    });
    return geasBySeason[season].length ? String(season) : undefined;
  };
  // Effets de boss tirés au sort (Chaos Rift) : ceux qui changent le calcul.
  const drawnBuffs = getChaosRift().bossBuffs.flatMap((b): DcDrawnBuff[] => {
    const [entry] = contentBuffEntries(b.buff, DMG_BUFFS);
    if (!entry) return [];
    const stat = entry.buff.type === 'BT_STAT' ? entry.buff.stat : undefined;
    return [
      {
        id: b.buff,
        desc: (lRec(b.desc, lang) || b.desc.en).replace(/<[^>]*>/g, ''),
        ...(stat !== undefined && stat in TARGET_OWN_STATS ? { stat } : {}),
      },
    ];
  });
  const exBuffLabels: Record<string, string> = Object.fromEntries(
    Object.values(singularityExBuffs()).map((x) => [
      x.option,
      lRec(x.desc, lang) || x.desc.en || x.option,
    ]),
  );

  const targets: DcTarget[] = [];
  /** Cible d'Infiltration Operation → clé de tri (étage, zone, nœud) : l'ID
   *  de donjon ne suit pas cet ordre, on remet les cartes en ordre après. */
  const infilOrder = new Map<string, [number, number, number]>();
  /** Cible guild raid → n° de saison : l'ID de donjon ne suit pas les saisons
   *  (70401=S4, 70801=S1), on remet les cartes en ordre après la boucle. */
  const grOrder = new Map<string, number>();
  for (const [id, ref] of Object.entries(DUNGEONS)) {
    if (!ref.monsters?.length || EXCLUDED_MODES.has(ref.mode) || ref.retired) continue;
    const e: Encounter = { id, ref, monsters: ref.monsters };
    const diff = difficultyLabel(ref, lang, t);
    const dungeonName = lRec(ref.name, lang) || ref.name.en;
    // STORY : TOUS les monstres du stage sont ciblables (les vagues du picker
    // visuel — demande Sevih 06/08/2026) ; ailleurs, les boss seuls comme
    // avant (le visuel propre de ces modes viendra plus tard). Sur un étage à
    // POOL (tour very hard, `DungeonMonster.formation`), chaque formation
    // aligne exactement UN boss : une ligne du picker = une formation
    // alternative, jamais leur somme (gardé par `encounters.test.ts`).
    const fam = storyFamilyOf(ref.mode);
    // Boss FINAL du donjon (vague la plus haute) — l'« affiche » qui nomme la
    // carte de niveau 2 des Special Request. Même logique que `posterOf` du
    // browser story.
    let posterMon: (typeof e.monsters)[number] | undefined;
    for (const m of e.monsters)
      if (m.role === 'boss' && (!posterMon || (m.wave ?? 0) >= (posterMon.wave ?? 0)))
        posterMon = m;
    const posterMonster = posterMon ? getMonster(posterMon.id) : undefined;
    const posterName = posterMonster
      ? lRec(posterMonster.name, lang) || posterMonster.name.en
      : dungeonName;
    const seenIds = new Set<string>();
    for (const mon of fam ? e.monsters : e.monsters.filter((m) => m.role === 'boss')) {
      // Un même monstre peut réapparaître d'une vague à l'autre (ou à un autre
      // niveau) : une seule entrée — la PREMIÈRE, même dédup que le resolver
      // node (`resolvePresetTarget`).
      if (seenIds.has(mon.id)) continue;
      seenIds.add(mon.id);
      const monster = getMonster(mon.id);
      if (!monster) continue;
      // Guild raid : chaque stage est un DONJON (et un monstre) distinct — les
      // entrées d'une même ligne (`ref.group`) sont regroupées par l'UI en UNE
      // carte avec un sélecteur de stage (Sevih 17/08/2026, comme la
      // Singularité). Le dernier stage du main boss porte en plus les stages
      // d'OVERGRADE (contextes de spawn supplémentaires, borne du jeu = grade
      // 100) — d'où `overgrade: true` ici ET dans `resolvePresetTarget`.
      const isGrBoss = ref.mode === 'guild_raid_main_boss' || ref.mode === 'guild_raid_sub_boss';
      const grStage = isGrBoss
        ? Number(/^stage_(\d+)$/.exec(ref.difficulty?.key ?? '')?.[1] ?? 0)
        : 0;
      // TOUR : le même monstre revient d'un étage à l'autre — une LIGNE par
      // monstre (dans son mode, et son élément pour les tours élémentaires),
      // le sélecteur du panneau cible choisit l'étage (Sevih 04/10/2026).
      const towerFloor = ref.mode.startsWith('tower') && ref.floor != null ? ref.floor : undefined;
      const spawnCtxs = encounterSpawnContexts(e, mon, lang, {
        overgrade: true,
        worldBossMaxHp: true,
      });
      // Échelle par RANGS (world boss, Singularité… — paliers de dégâts
      // cumulés) vs par STAGES : le libellé du sélecteur du panneau cible
      // suit (Sevih 17/08/2026, « rank » quand ce n'est pas un stage).
      const ranked = spawnCtxs.some((s) => s.rank);
      // Chaos Rift : les paliers sont des TIERS, pas des stages (R-017, comme
      // la glissière de BossPanel, R-016) — `stageTerm` posé par
      // encounterSpawnContexts.
      const tiered = spawnCtxs.some((s) => s.stageTerm === 'tier');
      const spawns = spawnCtxs.map((s, i) => {
        // Stats EFFECTIVES au spawn — les défensives qui pèsent sur les dégâts
        // reçus : HP, DEF, DMG RED %, CDMG RED % (décision Sevih 27/07/2026).
        // Le calcul (`statAt` : niveau + adv + bossHp) et le mapping vivent
        // dans la LIB (`presetSpawnStats`) : le rejeu node des fixtures
        // résout les MÊMES stats que ce que l'UI affiche.
        // hpLines/adv ne sont PAS exposés : l'adv est déjà APPLIQUÉ dans les
        // stats effectives, l'afficher en plus troublait (décision Sevih
        // 27/07/2026 — « le reste on s'en fiche »).
        // Payload : label vide et stats à 0 sont OMIS (élagage Sevih 27/07/2026).
        // Guild raid : le spawn est un STAGE nommé (« Stage 14 » au-delà du
        // templeté via `s.stage` des contextes d'overgrade).
        const label = isGrBoss
          ? t('guides.difficulty.stage', { n: String(s.stage ?? grStage) })
          : towerFloor != null
            ? floorTpl.replace('{n}', String(towerFloor)) + (i ? ` #${i + 1}` : '')
            : spawnLabel(s, i, (n) => t('guides.difficulty.tier', { n }));
        const stats: DcSpawn['stats'] = presetSpawnStats(monster, s);
        const ownStats = presetOwnStats(monster, s);
        const own = TARGET_OWN_KEYS.map((key) => ownStats[key] ?? 0);
        const premium = presetSpawnPremium(monster, s);
        // Stat de COMBAT affichée, celle de la page du boss (passif de fiche
        // et quirks « boss » au complet) — le moteur, lui, compose la fiche,
        // le passif et les quirks RÉGLÉS dans le calculateur.
        const combat = presetSpawnCombat(
          monster,
          s,
          monsterQuirkMods(monster.type, GLOSS.bossQuirkMods),
        );
        const ex =
          ref.mode === 'monad_battle_2'
            ? singularityExChoice(singularityRules(), id, ref.ranks ?? [], s.rank)
            : undefined;
        const rankOpts = presetRankOptions(id, ref, mon.id, s);
        return {
          ...(label ? { label } : {}),
          level: s.level,
          stats,
          ...(own.some(Boolean) ? { own } : {}),
          ...(premium ? { premium } : {}),
          ...(combat ? { combat } : {}),
          ...(rankOpts ? { opts: rankOptionsIndex(rankOpts) } : {}),
          ...(ex ? { ex } : {}),
        };
      });
      if (!spawns.length) continue;
      const path = cascadeOf(ref, posterName, dungeonName, diff);
      const infil = ref.mode === 'irregular_infiltrate' ? ref.infiltration : undefined;
      if (infil) infilOrder.set(`${id}:${mon.id}`, infiltrationOrder(ref));
      if (ref.mode === 'guild_raid_main_boss' || ref.mode === 'guild_raid_sub_boss')
        grOrder.set(`${id}:${mon.id}`, guildRaidSeason(ref) ?? Number.MAX_SAFE_INTEGER);
      const geasSeason = geasSeasonOf(ref);
      const drawn = drawnBuffs.length ? presetDrawnBuffs(id, ref)?.max : undefined;
      const passives = bossPassiveChips(mon.id);
      // Story : le libellé porte le NUMÉRO du stage comme en jeu
      // (« 3-16. Part of the Plan ») — il nomme la carte du picker visuel et
      // rend la recherche « 3-16 » possible. L'intro sans clé reste nue.
      const storyLabel =
        fam && ref.episode != null && ref.stage != null
          ? `${ref.episode}-${ref.stage}. ${dungeonName}`
          : dungeonName;
      targets.push({
        id: `${id}:${mon.id}`,
        // Les deux Special Request partagent une seule entrée de mode (famille
        // `special_request`) — la sous-requête devient le 1er niveau de cascade.
        mode:
          ref.mode === 'raid_1' || ref.mode === 'raid_2'
            ? famLabel('special_request', ref.mode)
            : modeLabel(ref, lang),
        // Slug BRUT : le buff de guilde (§ 16.2) se décide sur lui, jamais
        // sur le libellé localisé.
        modeSlug: ref.mode,
        ...(path ? { path } : {}),
        // Le nom du donjon porte déjà stage/étage/difficulté quand le jeu les
        // nomme ; un combat d'événement d'Infiltration Operation partage le
        // libellé « Search Coordinates: Unknown » → le texte de l'événement.
        label: infil?.event ? lRec(infil.event, lang) || infil.event.en : storyLabel,
        name: lRec(monster.name, lang) || monster.name.en,
        cls: monster.class,
        // Nom BRUT : l'URL est dérivée côté client (`monsterIcon`) — inutile
        // de sérialiser ~700 URLs complètes (élagage Sevih 27/07/2026).
        icon: monster.icon,
        element: monster.element,
        // Les DEUX axes de la vignette, et ils sont indépendants : le TYPE
        // choisit le fond (`SetMonsterBG` prend un CHARACTER_TYPE), le BasicStar
        // compte les étoiles. La tuile déduisait le fond de la rareté — faux
        // pour ~900 monstres.
        type: monster.type,
        rarity: monster.rarity,
        spawns,
        // Ligne de guild raid (cf. `DcTarget.line`) : l'UI replie les stages
        // d'une même ligne en une carte, le sélecteur de stage bascule d'une
        // entrée à l'autre.
        ...(isGrBoss && ref.group ? { line: ref.group, stage: grStage } : {}),
        ...(towerFloor != null
          ? {
              line: `${ref.mode}:${ref.element ?? ''}:${mon.id}`,
              stage: towerFloor,
              floors: true,
            }
          : {}),
        ...(geasSeason !== undefined ? { geas: geasSeason } : {}),
        ...(drawn !== undefined ? { drawn } : {}),
        ...(ranked ? { ranked: true } : {}),
        ...(tiered ? { tiered: true as const } : {}),
        ...(infil && ref.advLinked ? { advLinked: true as const } : {}),
        ...(monsterHasRage(mon.id) ? { hasRage: true } : {}),
        ...(quirkBossType(monster.type) ? { quirkBoss: true as const } : {}),
        ...(passives.length ? { passives } : {}),
        // Navigation du picker visuel story — cf. `DcTarget.story`. Les vagues
        // viennent de TOUTES les occurrences du monstre dans le donjon (la
        // donnée émet une entrée par vague, avec `count` si exemplaires
        // multiples — story 1-1 : 2 × le même loup en vague 1).
        ...(fam && ref.season != null && ref.episode != null
          ? {
              story: {
                family: fam.family,
                difficulty: fam.difficulty,
                season: ref.season,
                episode: ref.episode,
                episodeName: ref.area ? lRec(ref.area, lang) || ref.area.en : '',
                ...(ref.stage != null ? { stage: ref.stage } : {}),
                waves: e.monsters
                  .filter((m) => m.id === mon.id)
                  .map((m) => ({
                    wave: m.wave ?? 1,
                    level: m.level,
                    ...(m.count && m.count > 1 ? { count: m.count } : {}),
                  })),
                role: mon.role,
              },
            }
          : {}),
      });
    }
  }
  // L'ID d'Infiltration Operation ne suit ni l'étage ni la zone (73000001 est
  // un combat d'événement de l'étage 1) : remettre ce bloc (contigu) en ordre
  // étage → zone → nœud, les événements d'un étage après ses zones. Tri
  // STABLE : les événements gardent entre eux l'ordre d'`encounters.json`.
  if (infilOrder.size) {
    const first = targets.findIndex((tg) => infilOrder.has(tg.id));
    const infils = targets
      .filter((tg) => infilOrder.has(tg.id))
      .sort((a, b) => {
        const oa = infilOrder.get(a.id) ?? [];
        const ob = infilOrder.get(b.id) ?? [];
        const i = oa.findIndex((v, j) => v !== ob[j]);
        return i < 0 ? 0 : oa[i] - ob[i];
      });
    const others = targets.filter((tg) => !infilOrder.has(tg.id));
    targets.length = 0;
    targets.push(...others.slice(0, first), ...infils, ...others.slice(first));
  }
  // Même remise en ordre pour le guild raid : cartes de saison croissantes
  // (l'ID de donjon donne S4, S5, S2, S3, S1). Tri STABLE — dans une saison,
  // l'ordre id (main stages 1-10, puis les 2 subs) est préservé.
  if (grOrder.size) {
    const first = targets.findIndex((tg) => grOrder.has(tg.id));
    const gr = targets
      .filter((tg) => grOrder.has(tg.id))
      .sort((a, b) => (grOrder.get(a.id) ?? 0) - (grOrder.get(b.id) ?? 0));
    const others = targets.filter((tg) => !grOrder.has(tg.id));
    targets.length = 0;
    targets.push(...others.slice(0, first), ...gr, ...others.slice(first));
  }

  const statFields: DcStatField[] = SHEET_STATS.map(({ slug, percent }) => ({
    key: slug,
    label: statName(slug, lang),
    percent,
  }));

  // Stats DÉFENSIVES de la cible (affichage preset + saisie manuelle) — la
  // table (clés, percent, slugs du glossaire des NOMS) vit dans la LIB
  // (`TARGET_FIELDS`) : le pont z → moteur applique les MÊMES conversions.
  const targetStatFields: DcStatField[] = TARGET_FIELDS.map(({ key, statSlug, percent }) => ({
    key,
    label: statName(statSlug, lang),
    percent,
  }));

  // Main stats de talisman proposées (porteur comme ALLIÉS) — union des
  // pools réels (`talismanMainBuffs`, preset-gear.ts) : slug + buffId du
  // buff d'ÉQUIPE (`BT_STAT_PREMIUM` `MY_TEAM`, moteur § 15) au palier le
  // plus haut, libellé localisé ici.
  const talismanMains: { key: string; label: string; buffId: string }[] = talismanMainBuffs().map(
    ({ key, buffId }) => ({ key, label: statName(key, lang), buffId }),
  );

  // Quirks de compte : SEULS les nœuds offensifs (cf. OFFENSIVE_QUIRK_DESC),
  // en liste plate par catégorie — le réglage localStorage vit côté client.
  const quirks: DcQuirkGroup[] = QUIRKS.categories
    .filter((c) => QUIRK_CATEGORY_KEY[c.key])
    .map((c) => ({
      key: c.key,
      label: t(k(QUIRK_CATEGORY_KEY[c.key])),
      nodes: c.trees.flatMap((tr) =>
        tr.nodes
          .filter((n) => OFFENSIVE_QUIRK_DESC.test(n.desc.en))
          .map((n) => {
            const desc = lRec(n.desc, lang) || n.desc.en;
            return {
              id: n.id,
              iconSrc: img.quirkNode(n.icon),
              color: n.color || 'var(--color-line-strong)',
              name: (lRec(n.name, lang) || n.name.en).replace(/<[^>]+>/g, ''),
              maxLevel: n.maxLevel,
              // Texte de l'effet À CHAQUE niveau (index 0 = Lv1), balises
              // couleur conservées (rendu GameText).
              texts: n.levels.map((l) => desc.replace('{0}', l.value ?? '')),
            };
          }),
      ),
    }))
    .filter((g) => g.nodes.length);

  const labels: DcLabels = {
    search: t('common.search'),
    clearSearch: t('common.clear'),
    select: t(k('common.select')),
    noMatches: t(k('common.no_matches')),
    disclaimer: t(k('disclaimer')),
    clear: t(k('common.clear_slot')),
    panels: {
      attacker: t(k('panel.attacker')),
      target: t(k('panel.target')),
      team: t(k('panel.team')),
      result: t(k('panel.result')),
    },
    title: t('tools.damage-calculator'),
    pick: t(k('attacker.pick')),
    // Affinité (Trust) : 5 paliers de buffs passifs plats, ABSENTS de la fiche
    // affichée (canal buffValue — vérifié binaire 27/07/2026).
    affinity: t(k('attacker.affinity')),
    levelBreakthroughHint: t(k('attacker.level_breakthrough_hint')),
    skills: {
      title: t(k('attacker.skill_levels')),
      dmg: t(k('attacker.tag_dmg')),
      support: t('filters.roles.support'),
    },
    settings: {
      title: t(k('settings.title')),
      subtitle: t(k('settings.subtitle')),
      quirks: t(k('settings.quirks')),
      codex: t(k('settings.codex')),
      guild: t(k('settings.guild')),
      premium: t(k('settings.premium')),
      reset: t(k('settings.reset')),
      activateAll: t(k('settings.activate_all')),
    },
    equipment: {
      title: t(k('equipment.title')),
      sets: t(k('equipment.sets')),
      weapon: t('page.character.gear.weapon'),
      accessory: t(k('equipment.accessory')),
      ee: t(k('equipment.ee')),
      eeNone: t(k('equipment.ee_no_data')),
      noPassive: t(k('equipment.no_passive_data')),
      pickWeapon: t(k('equipment.pick_weapon')),
      pickAccessory: t(k('equipment.pick_accessory')),
      talisman: t('page.character.gear.talisman'),
      lv0: t(k('equipment.passive_lv0')),
      lv10: t(k('equipment.passive_lv10')),
      p2: t(k('equipment.tier_2pc')),
      p4: t(k('equipment.tier_4pc')),
    },
    transformed: t(k('transformed')),
    chaos: {
      title: t('equip.tab.chaos'),
      personalGift: t(k('personal_gift')),
      reactor: t('page.equipment.kind.reactor'),
      module: t('page.equipment.kind.module'),
      prisms: t('equip.chaos.prisms'),
      infusion: t(k('gift_infusion')),
      infusionTeam: t(k('gift_infusion_team')),
      ascension: `${t('equip.detail.ascension')} +15`,
      weapon: t('page.equipment.kind.weapon'),
      accessory: t(k('equipment.accessory')),
    },
    stats: {
      title: t(k('stat.label')),
      sheetNote: t(k('stats.sheet_note')),
      final: t(k('stats.final')),
      finalNote: t(k('stats.final_note')),
    },
    target: {
      preset: t(k('target.tab.cascade')),
      manual: t(k('target.tab.manual')),
      element: t(k('target.manual.element')),
      copyFromSelected: t(k('target.manual.copy_from_selected')),
      applyTitle: t(k('target.apply_title')),
      applyNote: t(k('target.apply_note')),
      sheetStat: t('guides.boss_display.sheet_stat'),
      lv: t(k('target.lv_prefix')),
      stage: t(k('target.stage')),
      rank: t(k('target.rank')),
      exBuff: t('guides.singularity.ex_buff.label'),
      geas: t('guildraid.geas'),
      geasNote: t(k('target.geas_note')),
      drawnBuffs: t(k('target.drawn_buffs')),
      drawnBuffsNote: t(k('target.drawn_buffs_note')),
      tier: t(k('target.tier')),
      floor: t(k('target.floor')),
      advLinked: t(k('target.adv_linked')),
      contentRules: t(k('target.content_rules')),
      contentUnchecked: t(k('target.content_unchecked')),
      fight: t(k('target.fight')),
      bossFlag: t(k('target.boss_flag')),
      breakFlag: t(k('target.break_flag')),
      guildBuffFlag: t(k('target.guild_buff_flag')),
      titleBuffFlag: t(k('target.title_buff_flag')),
      enrageFlag: t(k('target.enrage_flag')),
      // Picker visuel story : les deux FAMILLES (le toggle Normal/Hard vit
      // dans le browser, pas dans la liste des modes), la navigation et les
      // vagues. Titres de famille = textes OFFICIELS du jeu (glossaire
      // `modeFamilies`, curé dans mode-titles.json — jamais écrits main) ;
      // repli sur le titre du mode normal de la famille si la curation
      // manquait. Difficultés : les libellés transverses des guides.
      familyStory: famLabel('story', 'normal'),
      familyOrigin: famLabel('origin', 'origin'),
      diffNormal: t('guides.difficulty.normal'),
      diffHard: t('guides.difficulty.hard'),
      diffVeryHard: t('guides.difficulty.very_hard'),
      back: t(k('target.back')),
      seasonTpl,
      episode: episodeLbl,
      zoneTpl,
      infiltrationEvents,
      waveTpl: t(k('target.wave_label')),
      monstersTpl: t(k('target.monster_count')),
    },
    toolbar: {
      reset: t(k('toolbar.reset')),
      copy: t(k('toolbar.copy_link')),
      copied: t(k('toolbar.copied')),
    },
    // Contexte réduit au NOMBRE DE CIBLES TOUCHÉES (décroissance AoE § 7) :
    // le type de contenu se déduit du preset choisi, le PvP est hors périmètre
    // (décision Sevih 27/07/2026).
    context: {
      title: t(k('context.title')),
      targetsHit: t(k('context.targets_hit')),
      // PV actuels des DEUX combattants — du contexte (Sevih 27/07/2026).
      attackerHp: t(k('context.attacker_hp')),
      targetHp: t(k('context.target_hp')),
      // Mécaniques PERSO (conditions d'état, 10/08/2026) : le NOM du
      // skill/EE/quirk vient du jeu, seul l'habillage passe par les locales.
      mechanics: t(k('context.mechanics')),
      mechanicsHint: t(k('context.mechanics_hint')),
      mechVariant: t(k('context.mech_variant')),
      conds: condLabels,
      condsRef: condRefLabels,
      // Compteurs § 9.1 (« ×N buffs/débuffs ») — steppers contextuels.
      counters: t(k('context.counters')),
      countersHint: t(k('context.counters_hint')),
      stackBuffs: t(k('context.stack_buffs')),
      stackBuffsHint: t(k('context.stack_buffs_hint')),
      bossMechanics: t(k('target.boss_mechanics')),
      dmgWord: t(k('context.dmg_word')),
      classNames,
      stackMax: t(k('context.stack_max')),
      ownBuffs: t(k('context.own_buffs')),
      ownDebuffs: t(k('context.own_debuffs')),
      teamBuffs: t(k('context.team_buffs')),
      onTarget: t(k('context.on_target')),
      ranges: { ALL: t(k('context.range_all')), SINGLE: t(k('context.range_single')) },
      fallenAllies: t(k('context.fallen_allies')),
      kills: t(k('context.kills')),
      tgtBuffs: t(k('context.tgt_buffs')),
      tgtDebuffs: t(k('context.tgt_debuffs')),
      punishments: t(k('context.punishments')),
      counterAttack: t(k('context.counter_attack')),
      hiddenAfterAttack: t(k('context.hidden_after_attack')),
      hiddenFullResource: t(k('context.hidden_full_resource')),
      hiddenBossSkill: t(k('context.hidden_boss_skill')),
      ownBuffsHint: t(k('context.own_buffs_hint')),
      teamBuffsHint: t(k('context.team_buffs_hint')),
    },
    team: {
      emptySlot: t(k('team.empty')),
      eeOwned: t(k('team.ee_owned')),
      eePlus: t(k('team.ee_plus10')),
    },
    buffs: {
      fromKits: t(k('buffs.from_kits')),
      kitsSoon: t(k('buffs.kits_soon')),
      awaitPick: t(k('buffs.await_pick')),
      atkBuff: t(k('buffs.col.attacker_buff')),
      atkDebuff: t(k('buffs.col.attacker_debuff')),
      tgtBuff: t(k('buffs.col.target_buff')),
      tgtDebuff: t(k('buffs.col.target_debuff')),
      bossPassive: t(k('buffs.boss_passive')),
    },
    report: {
      empty: t(k('result.empty')),
      wip: t(k('report.engine_wip')),
      branchesNote: t(k('report.branches_note')),
      normal: t(k('sub.normal')),
      critical: t(k('report.critical')),
      miss: t(k('report.miss')),
      supportSkills: t(k('report.support_skills')),
      unsupported: t(k('report.unsupported')),
      unsupportedHint: t(k('report.unsupported_hint')),
      loading: t(k('report.loading')),
      tablesError: t(k('report.tables_error')),
      needElement: t(k('report.need_element')),
      needTarget: t(k('report.need_target')),
      dot: t(k('report.dot')),
      dotNeed: t(k('report.dot_need')),
      dotTick: t(k('report.dot_tick')),
      dotApply: t(k('report.dot_apply')),
      dotOnSpawn: t(k('report.dot_on_spawn')),
      dotOnTurn: t(k('report.dot_on_turn')),
      dotOnHit: t(k('report.dot_on_hit')),
      hpLoss: t(k('report.hp_loss')),
      hpLossCapped: t(k('report.hp_loss_capped')),
      burst: t(k('attacker.burst_label')),
      detonation: t(k('report.detonation')),
      detonationPerTurn: t(k('report.detonation_per_turn')),
      detonationTotal: t(k('report.detonation_total')),
      detonationInstances: t(k('report.detonation_instances')),
    },
  };

  // Courbe du Codex (archive), indexée PAR NIVEAU ([0] = niveau 0, [1..11] =
  // les 11 paliers du jeu) : taux ‰ appliqués sur la stat de BASE seule, HORS
  // multiplicateur de buffs (CalcFinalStat, spec formule § 3) — même donnée
  // que la fiche perso (progression.json, extraction de CharacterArchiveStatTemplet).
  const codexTiers = getProgression().codex;

  // Buffs MAX_HP (spec formule § 16.2), résolus de la donnée damage — jamais
  // codés en dur : guilde indexée PAR NIVEAU ([0] = sans guilde), titre
  // « Premium Body » (somme des lignes hors guilde — une seule en 1.4.9).
  const damageGrowth = getDamageGrowth();
  const guildTiers: number[] = [0];
  for (const tier of damageGrowth.guildMaxHp) {
    guildTiers[tier.level] = tier.maxHpValue;
  }
  const titleHpPct = damageGrowth.titleMaxHp.reduce((s, t) => s + t.maxHpValue, 0);

  return (
    <DamageCalculatorBrowser
      chars={chars}
      kits={kits}
      weapons={weapons}
      amulets={amulets}
      sets={sets}
      talismans={talismans}
      ees={ees}
      targets={targets}
      statFields={statFields}
      targetStatFields={targetStatFields}
      talismanMains={talismanMains}
      buffOptions={buffOptions}
      quirks={quirks}
      codexTiers={codexTiers}
      guildTiers={guildTiers}
      titleHpPct={titleHpPct}
      effectRefs={effectRefs}
      lang={lang}
      labels={labels}
      rankOptions={rankOptions}
      exBuffLabels={exBuffLabels}
      geas={geasBySeason}
      drawnBuffs={drawnBuffs}
      chaos={chaosOptions(lang)}
    />
  );
}
