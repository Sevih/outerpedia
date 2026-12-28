/**
 * Générateur — DONNÉE LISTE des personnages (filtres de `/characters`).
 *
 * Agrège, par perso, les effets qu'il APPLIQUE, pour les filtres à facettes de
 * la page liste (recherche par buff/debuff, et par SOURCE de skill). Trois
 * champs par entrée (clé = id perso) :
 *   - `buff` / `debuff` : union dédupliquée des clés d'effet CANONIQUES sur tout
 *     le kit (clés `effectByKey` : `BT_STAT|ST_ATK`, `BT_IMMUNE`, `POLAR_NIGHT`…,
 *     repliées sur leur `group` quand la taxonomie en définit un) ;
 *   - `effectsBySource` : les mêmes, ventilés par SOURCE de skill (s1/s2/…) et par
 *     l'équipement exclusif (`exclusiveEquip`) ;
 *   - `teamBonuses` : stats données à TOUTE L'ÉQUIPE en permanence via le passif
 *     de TRANSCENDANCE (clés STAT_ICON : SPD/ATK/…), lues dans ses BUFFS et non
 *     dans son texte : celui de Fortuna annonce +3 % d'Effectiveness, mais aucun
 *     de ses paliers ne porte de buff ;
 *
 * RÉSOLUTION DE CLÉ (le point délicat) : le `type` brut d'un effet de skill a
 * des variantes (`BT_STAT_PREMIUM`…) qui NE SONT PAS des clés de taxonomie. On
 * résout donc chaque effet → id de glossaire (via son tooltip/label) → on
 * INVERSE `effectByKey` pour retrouver la clé de taxonomie, puis on canonicalise
 * via `effect-filters` (`group`). Même identité que les chips affichées.
 *
 * MAPPING DES SLOTS : on décompose plus finement qu'avant (13 slots vs 7
 * sources). Les buffs de l'attaque en CHAÎNE vivent sur les `strike_*`, ceux du
 * DUO sur les `backup_*` (cf. skill-view) — on les rattache donc à `chainPassive`
 * / `dualAttack`. Les passifs restants (class/unique/burst/extra) comptent dans
 * l'union `buff`/`debuff` mais n'ont pas de source nommée (inchangé).
 *
 * Écriture CANONIQUE : `pnpm datagen:build` → `characters-list.json`. L'exécution
 * directe imprime des compteurs pour revue.
 */
import { isMain } from '../lib/is-main';
import { num, type Row } from '../lib/tables';
import type { Character } from '../extractor/specs/character';
import type { Skill } from './skills';
import { effectNameKey, type Effect, type ResolvedEffect } from '../lib/effects';
import type { EffectFiltersData } from '../curated/effect-filters';
import type { ExclusiveItem, Passive } from './equipment';
// LE constructeur de chips de la fiche (runtime) — réutilisé ici pour que
// l'univers FILTRABLE = l'univers AFFICHÉ (cf. `addEffect`/`kit` plus bas).
import {
  buildChainView,
  cardEffects,
  liveKitSources,
  mainSkills,
  type EeKitEffect,
  type KitSources,
} from '../../src/lib/skill-view';
// Résolution FUSIONNÉE (curé inclus) — pour les statuts synthétiques de la carte
// (bonus WG) absents du glossaire extrait ; même voie que la chip.
import { getMergedEffect } from '../../src/lib/data/effects';

/** Effets agrégés d'un perso pour les filtres de liste. */
export interface CharacterEffects {
  /** Clés d'effet (canoniques) appliquées comme buff, tout le kit, triées. */
  buff: string[];
  /** Idem, côté debuff. */
  debuff: string[];
  /** Mêmes clés, ventilées par source de skill (s1/s2/ultimate/…). */
  effectsBySource: Record<string, { buff: string[]; debuff: string[] }>;
  /** Stats offertes à l'équipe par le passif de transcendance (clés STAT_ICON). */
  teamBonuses: string[];
}

/** Stat d'un buff (slug de `StatType`) → clé STAT_ICON. */
const TEAM_STAT: Record<string, string> = {
  atk: 'ATK',
  def: 'DEF',
  hp: 'HP',
  speed: 'SPD',
  critical_dmg: 'CHD',
  critical_rate: 'CHC',
  buff_chance: 'EFF',
  buff_resist: 'RES',
  damage_boost: 'DMG UP%',
  dmg_reduce: 'DMG RED%',
  pierce_power_rate: 'PEN%',
  vampiric: 'LS',
};

/** Ordre canonique d'affichage des bonus d'équipe (déterminisme, ordre gardé). */
const TB_ORDER = [
  'SPD',
  'ATK',
  'HP',
  'DEF',
  'CHD',
  'CHC',
  'DMG UP%',
  'DMG RED%',
  'CDMG RED%',
  'PEN%',
  'EFF',
  'RES',
  'LS',
];

/**
 * Buffs de stat donnés à TOUTE l'équipe et qui durent le combat (`TurnDuration`
 * -1 : passifs, et gains de chaque tour). Un buff de quelques tours n'en est pas
 * (Tamamo-no-Mae : dégâts critiques, 2 tours après son S2). Rend le buff et sa
 * condition (`NONE` = aucune).
 */
export function lastingTeamBuffs(buffRows: Row[]): Map<string, string> {
  return new Map(
    buffRows
      .filter(
        (b) =>
          (b.Type === 'BT_STAT' || b.Type === 'BT_STAT_PREMIUM') &&
          (b.TargetType === 'MY_TEAM' || b.TargetType === 'MY_TEAM_WITHOUT_ME') &&
          b.TurnDuration === '-1' &&
          num(b.Value) > 0,
      )
      .map((b) => [b.BuffID, b.BuffConditionType || 'NONE']),
  );
}

/**
 * Buffs d'équipe À CONDITION gardés exprès dans le filtre. Iota : +15 Speed aux
 * seuls alliés Dark (`OWNER_ELEMENT` 4), une équipe Dark en profite et sa fiche
 * le dit (décision du 28/12/2026, R-579). Tout autre est gardé mais signalé au
 * build, à trancher.
 */
const KNOWN_CONDITIONAL = new Set(['trancendent_8_2000111_1_1']);

export type CharactersListData = Record<string, CharacterEffects>;

/** Slug de SkillType → source de filtre (contrat worker). Absent = pas de source nommée. */
const SLOT_SOURCE: Record<string, string> = {
  first: 's1',
  second: 's2',
  ultimate: 'ultimate',
  chain_passive: 'chainPassive',
  // Les buffs de l'attaque en chaîne vivent sur les skills techniques strike_*.
  strike_aerial: 'chainPassive',
  strike_ground: 'chainPassive',
  strike_finish: 'chainPassive',
  // Les buffs de l'attaque duo vivent sur les backup_*.
  backup_aerial: 'dualAttack',
  backup_ground: 'dualAttack',
  fusion_passive: 'fusionPassive',
};

type Side = 'buff' | 'debuff';

/** Dépendances déjà construites par l'orchestrateur (pas de double-build). */
export interface CharactersListDeps {
  characters: Record<string, Character>;
  skills: Record<string, Skill>;
  /** Glossaire des effets (id → effet) — pour le côté (isDebuff). */
  effects: Map<string, Effect>;
  /** tooltip → id d'effet canonique. */
  byTooltip: Map<string, string>;
  /** label (symbole CreateText) → id d'effet. */
  byLabel: Map<string, string>;
  /** clé de taxonomie → id, par côté. */
  byKey: Record<Side, Map<string, string>>;
  /** Taxonomie de filtre curée (famille UI + group). */
  effectFilters: EffectFiltersData;
  /** Équipements exclusifs (source `exclusiveEquip`), liés au perso par `character`. */
  ee: Record<string, ExclusiveItem>;
  /** Passifs référencés par les EE (id → passif, effets structurés). */
  passives: Record<string, Passive>;
  /** `lastingTeamBuffs(BuffTemplet)`. */
  teamBuffs: Map<string, string>;
}

/**
 * Index inverse id d'effet → clé de taxonomie, par côté. Ne garde QUE les clés
 * présentes dans la taxonomie curée ; sur collision (plusieurs clés → même id),
 * préfère la clé de BASE (sans `group`) à une variante.
 */
export function invertKeys(
  byKey: Record<Side, Map<string, string>>,
  filters: EffectFiltersData,
): Record<Side, Map<string, string>> {
  const out: Record<Side, Map<string, string>> = { buff: new Map(), debuff: new Map() };
  for (const side of ['buff', 'debuff'] as const) {
    for (const [key, id] of byKey[side]) {
      if (!filters[side][key]) continue;
      const prev = out[side].get(id);
      if (!prev || (filters[side][prev].group && !filters[side][key].group)) out[side].set(id, key);
    }
  }
  return out;
}

/** Résout un effet de skill vers son id de glossaire (tooltip puis label). */
export function effectId(
  e: ResolvedEffect,
  byTooltip: Map<string, string>,
  byLabel: Map<string, string>,
) {
  if (e.tooltip && byTooltip.has(e.tooltip)) return byTooltip.get(e.tooltip);
  if (e.label && byLabel.has(e.label)) return byLabel.get(e.label);
  return undefined;
}

/** Construit la donnée liste (agrégats d'effets) pour tous les persos. */
export function buildCharactersList(deps: CharactersListDeps): CharactersListData {
  const {
    characters,
    skills,
    effects,
    byTooltip,
    byLabel,
    byKey,
    effectFilters,
    ee,
    passives,
    teamBuffs,
  } = deps;
  const idToKey = invertKeys(byKey, effectFilters);
  // Les effets de CE build, pas ceux déjà validés : un effet neuf est filtrable
  // tout de suite, sans second passage. La curation reste celle du disque.
  const live = liveKitSources();
  const index = {
    effects: Object.fromEntries(effects),
    byTooltip: Object.fromEntries(byTooltip),
    byLabel: Object.fromEntries(byLabel),
    byKey: { buff: Object.fromEntries(byKey.buff), debuff: Object.fromEntries(byKey.debuff) },
  };
  const sources: KitSources = {
    g: {
      ...live.g,
      effects: index.effects,
      effectByTooltip: index.byTooltip,
      effectByLabel: index.byLabel,
      effectByKey: index.byKey,
    },
    fx: { ...index, curated: live.fx.curated },
  };
  // Perso → ses équipements exclusifs (l'EE se lie au perso par `character`).
  const eeByChar = new Map<string, ExclusiveItem[]>();
  for (const item of Object.values(ee)) {
    if (item.character)
      (eeByChar.get(item.character) ?? eeByChar.set(item.character, []).get(item.character)!).push(
        item,
      );
  }
  const out: CharactersListData = {};

  for (const char of Object.values(characters)) {
    const union: Record<Side, Set<string>> = { buff: new Set(), debuff: new Set() };
    const bySource: Record<string, Record<Side, Set<string>>> = {};
    const team = new Set<string>();

    // Résout un effet en (côté, clé canonique) et l'ajoute à l'union + à sa
    // source. On s'en tient aux STATUTS NOMMÉS (tooltip/label → id = les chips
    // affichées) : les effets purement mécaniques sans tooltip (BT_AP_CHARGE
    // self…) ne sont pas filtrables → zéro faux positif.
    //
    // IDENTITÉ DE FILTRE = celle de la chip (EffectChips). Clé de TAXONOMIE quand
    // l'effet en a une (préserve les indices gelés du codec `?z=` + les liens
    // partagés + le rangement en familles), SINON la clé-NOM canonique
    // (`effectNameKey`) — même règle que la dédup d'EffectChips, qui fusionne les
    // homonymes par nom. Ainsi tout effet AFFICHÉ sur une fiche est FILTRABLE :
    // plus de statut nommé jeté faute de clé de taxonomie (cf. « Random Increased
    // Stat », « Gift of Buffs », dégâts WG…). Le rangement en famille se fait à
    // l'affichage (`buildEffectGroups` : `other` par défaut, supplanté par le tag curé).
    const record = (side: Side, canonical: string, source: string | undefined): void => {
      union[side].add(canonical);
      if (source)
        (bySource[source] ??= { buff: new Set(), debuff: new Set() })[side].add(canonical);
    };
    const addEffect = (e: ResolvedEffect, source: string | undefined): void => {
      const id = effectId(e, byTooltip, byLabel);
      const eff = id ? effects.get(id) : undefined;
      if (eff) {
        const side: Side = eff.isDebuff ? 'debuff' : 'buff';
        const taxo = idToKey[side].get(id!);
        const key = taxo ?? effectNameKey(eff.name.en);
        if (!key) return;
        record(side, taxo ? (effectFilters[side][taxo]?.group ?? taxo) : key, source); // `_IR`→base
        return;
      }
      // 2e étage — statut SYNTHÉTIQUE de la carte (bonus WG du burst : clé
      // `WEAKNESS_GAUGE_DAMAGE`, absente du glossaire EXTRAIT car inventée par la
      // fiche) : résolu par la MÊME voie que la chip (`getMergedEffect`, curé
      // inclus). On exige une icône = un vrai statut affichable, pas du câblage.
      const synthKey = e.tooltip ?? e.label;
      const m = synthKey ? getMergedEffect(synthKey, sources.fx) : undefined;
      if (!m?.icon) return;
      record(m.isDebuff ? 'debuff' : 'buff', effectNameKey(m.name.en), source);
    };

    const baseTranscend = char.skills.find((id) => skills[id]?.type === 'unique_passive');
    for (const skillId of char.skills) {
      const sk = skills[skillId];
      if (!sk) continue;
      // Bonus d'équipe : les buffs du passif de TRANSCENDANCE (unique_passive),
      // celui de la base (une forme de combat a le sien, identique).
      if (skillId === baseTranscend)
        for (const e of sk.effects ?? []) {
          const condition = e.buff ? teamBuffs.get(e.buff) : undefined;
          const key = condition ? TEAM_STAT[e.stat ?? ''] : undefined;
          if (!key) continue;
          team.add(key);
          if (condition !== 'NONE' && !KNOWN_CONDITIONAL.has(e.buff!))
            console.warn(
              `⚠ characters-list : ${char.id}, bonus d'équipe ${key} sous condition ${condition} (${e.buff}), à trancher`,
            );
        }
      if (!sk.effects) continue;
      const source = SLOT_SOURCE[sk.type];
      for (const e of sk.effects) addEffect(e, source);
    }

    // PARITÉ FICHE. Les `sk.effects` structurés ne sont qu'UNE des sources de
    // chips : la carte d'un skill affiche AUSSI les statuts montrés par ses
    // NIVEAUX (`BuffToolTip` — « Random Increased Stat », « Gift of Buffs »…) et
    // les bonus WG synthétiques du burst. On repasse donc la sortie de
    // `cardEffects` (le MÊME constructeur que la fiche) dans `addEffect`, par
    // skill principal → même identité, même source. Additif : les doublons
    // fusionnent dans les Set, aucune régression sur les effets déjà captés.
    const kit = char.skills.map((id) => skills[id]).filter(Boolean) as unknown as Parameters<
      typeof cardEffects
    >[0];
    //
    // Les passifs d'EE à `caller` rejoignent la carte de leur skill (badge EE),
    // résolus par le pont curé par TYPE comme sur la fiche : une chip dont la
    // source est l'EE compte pour `exclusiveEquip`, la base pour le skill.
    const eeKit: EeKitEffect[] = (eeByChar.get(char.id) ?? []).flatMap((item) =>
      item.passives.flatMap((ref) =>
        (passives[ref.id]?.effects ?? []).map((e) => ({
          effect: e as unknown as EeKitEffect['effect'],
          level: ref.level,
        })),
      ),
    );
    for (const s of mainSkills(kit)) {
      const source = SLOT_SOURCE[s.type];
      for (const ce of cardEffects(kit, s, undefined, sources, eeKit) ?? []) {
        const kinds = ce.source
          ? [ce.source.kind, ...(ce.source.also ?? []).map((x) => x.kind)]
          : [];
        if (kinds.includes('ee')) addEffect(ce as unknown as ResolvedEffect, 'exclusiveEquip');
        if (!kinds.length || kinds.some((k) => k !== 'ee'))
          addEffect(ce as unknown as ResolvedEffect, source);
      }
    }
    // Même parité pour la carte chaîne & duo (`buildChainView`, le constructeur
    // de la fiche) : les effets des strike_*/backup_* sans tooltip ni label
    // (BT_WG_REVERSE_HEAL de Monad Eva…) n'y sont des chips que par le pont curé
    // par type, que les effets bruts ci-dessus ne voient pas.
    const chain = buildChainView(kit, 'en', undefined, sources);
    for (const ce of chain?.chainEffects ?? [])
      addEffect(ce as unknown as ResolvedEffect, 'chainPassive');
    for (const ce of chain?.dualEffects ?? [])
      addEffect(ce as unknown as ResolvedEffect, 'dualAttack');

    // Équipement exclusif : effets des passifs de l'EE → source `exclusiveEquip`
    // (la carte EE affiche les effets bruts, curation `chipAdd`/`chipHide` à part).
    for (const { effect } of eeKit)
      addEffect(effect as unknown as ResolvedEffect, 'exclusiveEquip');

    const effectsBySource: CharacterEffects['effectsBySource'] = {};
    for (const [source, sides] of Object.entries(bySource)) {
      const buff = [...sides.buff].sort();
      const debuff = [...sides.debuff].sort();
      if (buff.length || debuff.length) effectsBySource[source] = { buff, debuff };
    }

    out[char.id] = {
      buff: [...union.buff].sort(),
      debuff: [...union.debuff].sort(),
      effectsBySource,
      teamBonuses: [...team].sort((a, b) => TB_ORDER.indexOf(a) - TB_ORDER.indexOf(b)),
    };
  }

  return out;
}

// Exécution directe = revue (compteurs). Writer canonique = datagen:build.
if (isMain(import.meta.url)) {
  const run = async () => {
    const { buildCharacters } = await import('../extractor/specs/character');
    const { buildSkills } = await import('./skills');
    const { buildEffectGlossary } = await import('../lib/effects');
    const { loadEffectFilters } = await import('../curated/effect-filters');
    const { buildEquipment } = await import('./equipment');
    const { loadTable } = await import('../lib/tables');
    const { characters } = buildCharacters();
    const { skills } = buildSkills();
    const { effects, byTooltip, byLabel, byKey } = buildEffectGlossary();
    const equipment = buildEquipment();
    const data = buildCharactersList({
      characters,
      skills,
      effects,
      byTooltip,
      byLabel,
      byKey,
      effectFilters: loadEffectFilters(),
      ee: equipment.ee,
      passives: equipment.passives,
      teamBuffs: lastingTeamBuffs(loadTable('BuffTemplet')),
    });
    const n = Object.keys(data).length;
    const withBuff = Object.values(data).filter((c) => c.buff.length).length;
    const withDebuff = Object.values(data).filter((c) => c.debuff.length).length;
    const withSrc = Object.values(data).filter((c) => Object.keys(c.effectsBySource).length).length;
    const withTeam = Object.values(data).filter((c) => c.teamBonuses.length).length;
    console.log(`characters-list: ${n} persos`);
    console.log(
      `  avec buff: ${withBuff} · debuff: ${withDebuff} · sources: ${withSrc} · teamBonuses: ${withTeam}`,
    );
  };
  run();
}
