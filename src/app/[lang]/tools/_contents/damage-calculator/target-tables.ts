/**
 * CIBLES du calculateur (~5 000 presets, 3,6 Mo de JSON) : construites à part
 * et servies par `/api/damage-targets/[lang]`, que le client lit à la demande
 * (`use-target-tables.ts`). Dans les props, elles pesaient 80 % du HTML de la
 * page. Ce que les cibles référencent PAR INDEX ou par clé (options de rang, EX
 * Buff, geas, effets tirés) voyage avec elles : jamais deux moitiés d'âge
 * différent.
 */
import { getT } from '@/i18n';
import type { Lang } from '@/lib/i18n/config';
import { lRec } from '@/lib/i18n/localize';
import {
  difficultyLabel,
  encounterSpawnContexts,
  getEncounters,
  modeLabel,
  storyFamilyOf,
  type Encounter,
} from '@/lib/data/encounters';
import { getMonster } from '@/lib/data/monsters';
import { statName } from '@/lib/data/stat-glossary';
import { TARGET_OWN_STATS } from '@/lib/damage/types';
import { SHEET_FIELDS, TARGET_OWN_KEYS } from '@/lib/damage/scenario';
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
import { conditionBuffRef } from '@/lib/damage/gear';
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
import { condRefKey } from './cond-names';
import { sheetSlugOfStat } from '@/lib/damage/inputs';
import type { ActiveBuff } from '@/lib/damage/aggregate';
import type { EncountersFile } from '@contracts';
import {
  type DcBossPassive,
  type DcDrawnBuff,
  type DcGeas,
  type DcSpawn,
  type DcTarget,
  type DcTargetTables,
  unsignedName,
} from './contracts';
import {
  GLOSS,
  conditionLabels,
  loadDamageBuffs,
  loadDamageTargets,
  loadMonsterSkills,
  modeFamilyLabel,
} from './shared';
const DUNGEONS = getEncounters();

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

export async function buildTargetTables(lang: Lang): Promise<DcTargetTables> {
  const t = await getT(lang);
  const k = (s: string) => `tools.damage-calculator.${s}` as Parameters<typeof t>[0];
  const { condLabels, condRefLabels, effectRefs, classNames } = await conditionLabels(lang);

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
  const famLabel = (family: string, modeSlug: string) => modeFamilyLabel(family, modeSlug, lang);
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
    // Une RÉDUCTION se dit du côté de ce que la cible subit, signe inversé, comme
    // les textes du jeu (« Received Final Damage -30% ») : −1000 ‰ = « +100% ».
    const taken = (key: string, x = v): string => `${t(k(`context.${key}`))} ${pct(-x)}`;
    const effect = (id: string): string | undefined => {
      const name = GLOSS.effects[id]?.name;
      return name && (lRec(name, lang) || name.en);
    };
    const option = (key: string): string =>
      t(`guides.boss_display.rank_option_${key}` as Parameters<typeof t>[0]);
    if (b.type === 'BT_STAT' && b.stat) {
      // Réductions de dégâts du boss : stats en ‰, sans équivalent de fiche.
      if (b.stat === 'ST_DMG_REDUCE_RATE') return taken('dmg_taken');
      if (b.stat === 'ST_E_CRI_DMG_REDUCE') return taken('crit_dmg_taken');
      const slug = sheetSlugOfStat(b.stat);
      const label = slug
        ? unsignedName(statName(slug, lang))
        : b.stat === 'ST_BUFF_RESIST'
          ? statName('buff_resist', lang)
          : b.stat;
      const percent = SHEET_FIELDS.find((f) => f.slug === slug)?.percent === true;
      return `${label} ${b.applyingType === 'OAT_RATE' || percent ? pct(v) : `${v > 0 ? '+' : ''}${v}`}`;
    }
    if (b.type === 'BT_DMG_REDUCE') return taken('dmg_taken');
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
    if (b.type === 'BT_DMG_REDUCE_FINAL') return taken('final_dmg_taken');
    // Jauge : réduite d'un taux, ou intouchable (§ 11).
    if (b.type === 'BT_WG_DMG_REDUCE') return taken('wg_dmg_taken');
    if (b.type === 'BT_WG_DMG') return `${t(k('context.wg_dmg'))} ${pct(v)}`;
    if (b.type === 'BT_DMG_ELEMENT_SUPERIORITY') return t(k('context.element_advantage'));
    if (b.type === 'BT_WG_INVINCIBLE') return taken('wg_dmg_taken', 1000);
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
  return { targets, rankOptions, exBuffLabels, geas: geasBySeason, drawnBuffs };
}
