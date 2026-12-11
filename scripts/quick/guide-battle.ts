/**
 * Le COMBAT d'un guide de stage (Adventure, Chaos Rift : `dungeons` du meta),
 * tel que l'éditeur de quick le montre À CÔTÉ de la saisie : chaque monstre du
 * donjon — nom, élément, rôle, rage, immunités, stats par palier (les tiers du
 * Chaos Rift), skills avec leur description et leurs effets (l'infobulle : la
 * description du statut). Pour un donjon du Chaos Rift, en plus : les effets de
 * chaque tier et les Boss Effects possibles.
 *
 * LECTURE SEULE, et la MÊME vue que la carte de boss du site : `getBossView`
 * (BossPanel), `expandRankContexts` (les paliers d'un donjon), `combatStatAt`
 * (la stat de combat). Rien n'est recalculé ici : on aplatit pour le DOM de
 * quick, en anglais — la langue de saisie.
 */
import type { LangDict } from '@contracts';
import { getChaosRift } from '@/lib/data/chaos-rift';
import { getEncounter } from '@/lib/data/encounters';
import { getBossView, getMonster } from '@/lib/data/monsters';
import { statName } from '@/lib/data/stat-glossary';
import { lRec } from '@/lib/i18n/localize';
import { img } from '@/lib/images';
import {
  combatStatAt,
  expandRankContexts,
  formatMonsterStat,
  orderedStats,
  ranksOfMonster,
  roleInDungeon,
} from '@/lib/monster-stats';
import { resolveSkillText } from '@/lib/skills';

const LANG = 'en';
const en = (d: LangDict | Record<string, string> | undefined): string =>
  d ? lRec(d as LangDict, LANG) || d.en || '' : '';

/** Une chip d'effet d'un skill : son nom, son icône, sa nature, et l'infobulle. */
export interface BattleChip {
  name: string;
  icon?: string;
  isDebuff: boolean;
  desc?: string;
}

export interface BattleSkill {
  id: string;
  name: string;
  icon?: string;
  cool?: number;
  /** Placeholders résolus aux vars du niveau 1 (ce que la carte du site affiche). */
  desc?: string;
  chips: BattleChip[];
}

/** Une ligne de stats : la stat, puis sa valeur à chaque palier (un seul sans palier). */
export interface BattleStat {
  slug: string;
  label: string;
  values: string[];
}

export interface BattleMonster {
  id: string;
  name: string;
  element?: string;
  type?: string;
  role?: string;
  thumb?: string;
  /** Le déclencheur de rage, tel que le monstre le porte (`turn_count`, valeur, durée). */
  rage?: { trigger: string; steps: Array<{ value?: number; duration?: number }> };
  immunities: BattleChip[];
  /** Libellé de chaque palier des stats (« Tier 1 »… ou « Lv 100 »). */
  levels: string[];
  stats: BattleStat[];
  skills: BattleSkill[];
}

export interface BattleDungeon {
  id: string;
  name: string;
  mode: string;
  monsters: BattleMonster[];
  /** Chaos Rift : ce que chaque tier ajoute, et les Boss Effects tirables. */
  chaosRift?: {
    tiers: Array<{ tier: number; level: number; desc: string[] }>;
    bossEffects: Array<{ icon?: string; desc: string }>;
    restrictions: string[];
  };
}

export interface GuideBattle {
  dungeons: BattleDungeon[];
  /** Donjons du guide introuvables dans encounters.json (le rendu du site jetterait). */
  missing: string[];
}

function battleMonster(id: string, dungeonId: string): BattleMonster | undefined {
  const view = getBossView(id);
  const d = getEncounter(dungeonId);
  if (!view || !d) return undefined;
  const raw = getMonster(id);
  const role = roleInDungeon(d, id);
  const spawn = d.monsters?.find((m) => m.id === id);
  const contexts = expandRankContexts(
    {
      level: spawn?.level ?? 1,
      ...(d.adv ? { adv: d.adv } : {}),
      ...(d.bossHp ? { bossHp: d.bossHp } : {}),
      ...(spawn?.hpLines ? { hpLines: spawn.hpLines } : {}),
    },
    ranksOfMonster(d, id),
    role,
  );
  const tier = d.mode === 'chaos_rift';
  const levels = contexts.map((c) =>
    c.stage ? `${tier ? 'Tier' : 'Stage'} ${c.stage}` : c.rank ? c.rank : `Lv ${c.level}`,
  );
  const stats = orderedStats(view.stats)
    .map(([slug, r]) => ({
      slug,
      label: statName(slug, LANG),
      values: contexts.map((c) =>
        formatMonsterStat(
          slug,
          combatStatAt(slug, r, c, view.statPremium, view.quirkMods).combat,
          view.statScales,
        ),
      ),
    }))
    // Une ligne toujours nulle n'apprend rien au rédacteur.
    .filter((s) => s.values.some((v) => v !== '0' && v !== '0%'));
  const chip = (key: string | undefined): BattleChip | undefined => {
    const st = key ? view.statuses[key] : undefined;
    if (!key || st?.hidden) return undefined;
    return {
      name: st ? en(st.name) || key : key,
      ...(st?.icon ? { icon: st.icon } : {}),
      isDebuff: Boolean(st?.isDebuff),
      ...(st?.desc ? { desc: en(st.desc) } : {}),
    };
  };
  const skills = view.skills.map((s): BattleSkill => {
    const lv = s.levels.find((l) => l.level === 1) ?? s.levels[0];
    const seen = new Set<string>();
    const chips = (s.effects ?? []).flatMap((e) => {
      const c = chip(e.tooltip ?? e.label);
      if (!c || seen.has(`${c.name}|${c.isDebuff}`)) return [];
      seen.add(`${c.name}|${c.isDebuff}`);
      return [c];
    });
    const desc = en(s.desc);
    return {
      id: s.id,
      name: en(s.name) || s.id,
      ...(s.icon ? { icon: img.skill(s.icon) } : {}),
      ...(lv?.cool ? { cool: lv.cool } : {}),
      ...(desc ? { desc: resolveSkillText(desc, lv?.vars) } : {}),
      chips,
    };
  });
  return {
    id,
    name: en(view.name) || id,
    ...(raw?.element ? { element: raw.element } : {}),
    ...(raw?.type ? { type: raw.type } : {}),
    ...(role ? { role } : {}),
    ...(raw?.icon ? { thumb: img.monster(raw.icon) } : {}),
    ...(raw?.rage ? { rage: raw.rage as BattleMonster['rage'] } : {}),
    immunities: view.immunities.flatMap((i) =>
      i.effect && !i.effect.hidden
        ? [
            {
              name: en(i.effect.name) || i.tid,
              ...(i.effect.icon ? { icon: i.effect.icon } : {}),
              isDebuff: i.effect.isDebuff,
              ...(i.effect.desc ? { desc: en(i.effect.desc) } : {}),
            },
          ]
        : [],
    ),
    levels,
    stats,
    skills,
  };
}

function chaosRiftOf(dungeonId: string): BattleDungeon['chaosRift'] {
  const cr = getChaosRift();
  const own = cr.dungeons[dungeonId as keyof typeof cr.dungeons] as
    { restrictions?: Array<{ desc?: LangDict; count?: number }> } | undefined;
  return {
    tiers: cr.tiers.map((t) => ({
      tier: t.tier,
      level: t.monsterLevel,
      desc: (t.desc ?? []).map((x) => en(x)),
    })),
    bossEffects: cr.bossBuffs.map((b) => ({
      ...(b.icon ? { icon: `/images/ui/chaos-rift/buff/${b.icon}.webp` } : {}),
      desc: en(b.desc),
    })),
    restrictions: (own?.restrictions ?? []).map((r) =>
      en(r.desc).replace('{0}', String(r.count ?? '')),
    ),
  };
}

/** Le combat des donjons `ids` (ceux du meta d'un guide), dans leur ordre. */
export function guideBattle(ids: readonly string[]): GuideBattle {
  const missing: string[] = [];
  const dungeons = ids.flatMap((id): BattleDungeon[] => {
    const d = getEncounter(id);
    if (!d?.monsters?.length) {
      missing.push(id);
      return [];
    }
    // Le boss d'abord, puis les renforts, dans l'ordre du donjon.
    const order = [...d.monsters].sort(
      (a, b) => Number(a.role === 'add') - Number(b.role === 'add'),
    );
    return [
      {
        id,
        name: en(d.name) || id,
        mode: d.mode,
        monsters: [...new Set(order.map((m) => m.id))].flatMap((mid) => {
          const m = battleMonster(mid, id);
          return m ? [m] : [];
        }),
        ...(d.mode === 'chaos_rift' ? { chaosRift: chaosRiftOf(id) } : {}),
      },
    ];
  });
  return { dungeons, missing };
}
