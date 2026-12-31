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
import { getTranscendTiers } from '@/lib/data/char-progression';
import { getProgression } from '@/lib/data/progression';
import { getDamageGrowth } from '@/lib/data/damage-growth';
import { statName } from '@/lib/data/stat-glossary';
import { SHEET_FIELDS, TARGET_FIELDS } from '@/lib/damage/scenario';
import { familyMembersFor, talismanMainBuffs, uniqueGroupsOf } from '@/lib/damage/preset-gear';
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
import { sheetSlugOfStat, type DamageCharactersData } from '@/lib/damage/inputs';
import { DUAL_ATTACK_SKILL } from '@/lib/damage/types';
import { loadDataJson } from '@/lib/data/disk';
import { burstSkills, dedupSkills } from '@/lib/skill-view';
import { img } from '@/lib/images';
import type { BuffValues, LangDict, Skill } from '@contracts';
import { getDamageScaling } from '@/lib/data/damage-scaling';
import { getEquipmentPassives } from '@/lib/data/equipment-passives';
import { getEquipmentEe } from '@/lib/data/equipment-ee';
import { getEquipmentPools } from '@/lib/data/equipment-pools';
import { getEquipmentSets } from '@/lib/data/equipment-sets';
import { getQuirks } from '@/lib/data/quirks';
import { DamageCalculatorBrowser } from '../lazy';
import {
  type DcBuffOption,
  type DcChar,
  type DcEE,
  type DcGear,
  type DcLabels,
  type DcSet,
  type DcChaos,
  type DcQuirkGroup,
  type DcSkillRow,
  type DcStatField,
  type DcTalisman,
} from './contracts';
import { GLOSS, conditionLabels, loadDamageBuffs, modeFamilyLabel } from './shared';

/**
 * Damage Calculator — wrapper SERVEUR, phase UI SEULE (le moteur `src/lib/damage`
 * n'est PAS branché ici : aucune valeur calculée ne sort de cette page tant que
 * les extracteurs damage n'existent pas — cf. docs/specs/damage-report-inputs.md).
 * Le wrapper matérialise tout ce que l'UI montre de RÉEL : roster, kit par perso
 * (S1/S2/S3/Chain, flag `offensive` de la donnée), passifs d'équipement par
 * palier de breakthrough, EE par perso. Les presets de cible (tous les donjons
 * peuplés d'`encounters.json`) se chargent à la demande (`target-tables.ts`).
 * Le client ne localise rien.
 *
 * Décisions produit (Sevih, 26/07/2026) :
 *   - stats SAISIES depuis la fiche du jeu → seuls comptent les passifs que la
 *     fiche NE porte PAS : sets à effet de combat, arme/accessoire, EE,
 *     Rogue's Charm, et les QUIRKS de compte (réglage localStorage) ;
 *   - monad hors périmètre.
 */

const SCALING = getDamageScaling();
const QUIRKS = getQuirks();

// Les gros JSON (skills 5,9 Mo, monster-skills 9 Mo, damage/targets, buffs et
// characters) sont lus au DISQUE (`loadDataJson`, cache
// par mtime) et non importés statiquement : un import les mettrait dans le
// graphe de modules, et chaque « Enregistrer » de l'admin qui les réécrit
// recompilait la route (10-40 s de « Compiling… ») — audit D3, 07/08/2026,
// même règle que `lib/data/monsters.ts`. Les petits JSON restent en import.
const loadSkills = () => loadDataJson<Record<string, Skill>>('generated/skills.json');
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

/**
 * Slots du kit. `DA` (Dual Attack, sevih 25/12/2026) : sa ligne vient du moteur, sa
 * carte et son niveau de Chain Passive, comme dans le jeu. Skill Chain : hors
 * périmètre du calc (décision Sevih 26/07/2026).
 */
const KIT_SLOTS: { type: string; slot: string }[] = [
  { type: 'first', slot: 'S1' },
  { type: 'second', slot: 'S2' },
  { type: 'ultimate', slot: 'S3' },
  { type: 'chain_passive', slot: 'DA' },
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

/** Stats du porteur que lit son Dual Attack (Snow : SPD, Leo : DEF). */
function dualAttackStats(id: string): string[] {
  const { characters, skills } = loadDamageCharacters();
  const { buffs } = loadDamageBuffs();
  return (characters[id]?.skills ?? [])
    .map((r) => skills[r.id])
    .filter((sk) => sk?.type === DUAL_ATTACK_SKILL)
    .flatMap((sk) => sk.levels[0]?.buffIds ?? [])
    .flatMap((b) => buffs[b] ?? [])
    .filter((row) => row.type === 'BT_DMG_OWNER_STAT' && row.stat !== undefined)
    .map((row) => sheetSlugOfStat(row.stat!))
    .filter((slug) => slug !== undefined);
}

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
  for (const stat of dualAttackStats(id)) keys.add(stat);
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
  /** Skills S1 à S3 et Dual Attack d'un kit, en rangées de saisie. */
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

  const { condLabels, condRefLabels, effectRefs, classNames } = await conditionLabels(lang);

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
      dualAttack: t('characters.filters.sources.dualAttack'),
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
      familyStory: modeFamilyLabel('story', 'normal', lang),
      familyOrigin: modeFamilyLabel('origin', 'origin', lang),
      diffNormal: t('guides.difficulty.normal'),
      diffHard: t('guides.difficulty.hard'),
      diffVeryHard: t('guides.difficulty.very_hard'),
      back: t(k('target.back')),
      seasonTpl: t(k('target.season_label')),
      episode: t(k('target.episode')),
      zoneTpl: t(k('target.zone_label')),
      infiltrationEvents: t(k('target.infiltration_events')),
      waveTpl: t(k('target.wave_label')),
      monstersTpl: t(k('target.monster_count')),
      loading: t(k('target.loading')),
      loadError: t(k('target.load_error')),
      loadRetry: t('common.retry'),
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
      dmgTaken: t(k('context.dmg_taken')),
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
      hiddenAfterAttack: t(k('context.hidden_after_attack')),
      hiddenFullResource: t(k('context.hidden_full_resource')),
      hiddenBossSkill: t(k('context.hidden_boss_skill')),
      bossChipSame: t(k('context.boss_chip_same')),
      bossChipRefused: t(k('context.boss_chip_refused')),
      bossChipReplaces: t(k('context.boss_chip_replaces')),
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
      chaos={chaosOptions(lang)}
    />
  );
}
