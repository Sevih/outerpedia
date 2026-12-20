/**
 * INVENTAIRE du calculateur de dégâts : ce que le moteur compte et ne compte pas,
 * objet par objet, héros par héros, boss par boss.
 *
 *   GAMEDATA_ROOT=../outerpedia-gamedata pnpm exec tsx scripts/damage-inventory.ts [sortie.json]
 *
 * Le script ne juge rien à la place du moteur : il appelle les VRAIS résolveurs
 * (`resolveGearPassives`, `resolveKitPassives`, `resolveBossPassives`,
 * `buildDamageReport`) et relève, par une sonde posée sur `buffs.json`, chaque
 * ligne de buff réellement lue. Une ligne lue qui ne ressort ni en entrée, ni en
 * proc signalé, ni en premium, ni en non-résolu a été écartée EN SILENCE ; elle
 * est alors classée ici par son type.
 *
 * Ordre de grandeur d'un trou : la ligne est FORCÉE (création passive, sans
 * condition, au maximum de ses stacks) et le rapport rejoué ; on lit l'écart sur
 * la branche critique du skill le plus touché, avec la fiche de référence REF.
 * Ce sont des ordres de grandeur, jamais des mesures.
 *
 * Rapport écrit : docs/audit/damage-calculator-inventaire.md.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  buildDamageReport,
  FX_CHIP_TOOLTIPS,
  sheetSlugOfStat,
  type AttackerBuildInput,
  type DamageData,
  type DamageReportResult,
  type DataBuffLevel,
  type TargetBuildInput,
} from '../src/lib/damage/inputs';
import { type GearPassivesInfo, type GearSelection } from '../src/lib/damage/gear';
import { resolvePresetTarget } from '../src/lib/damage/preset-target';
import { uniqueGroupsOf, familyMembersFor } from '../src/lib/damage/preset-gear';
import { SHEET_FIELDS } from '../src/lib/damage/scenario';
import {
  getAmuletFamilies,
  getEEViews,
  getSetViews,
  getTalismanFamilies,
  getWeaponFamilies,
  type GearFamily,
} from '../src/lib/data/equipment';
import { characterDisplayName, getCharacter } from '../src/lib/data/characters';
import { getDamageScaling } from '../src/lib/data/damage-scaling';
import { encounterSpawnContexts, getEncounters } from '../src/lib/data/encounters';
import { getMonster } from '../src/lib/data/monsters';

const json = <T>(p: string): T =>
  JSON.parse(readFileSync(resolve('data/generated', p), 'utf8')) as T;
const DATA = {
  characters: json('damage/characters.json'),
  growth: json('damage/growth.json'),
  buffs: json('damage/buffs.json'),
  targets: json('damage/targets.json'),
  equipment: json('damage/equipment.json'),
} as unknown as DamageData;
const SCALING = getDamageScaling();

// ── Fiche et cible de référence ─────────────────────────────────────────────

/** Un héros équipé de fin de jeu, sans buff (‰ pour les %). */
const REF: Record<string, number> = {
  atk: 4500,
  def: 2500,
  hp: 22000,
  speed: 220,
  critical_rate: 1000,
  critical_dmg: 2300,
  pierce_power_rate: 200,
  damage_boost: 200,
  buff_chance: 200,
};
const REF_TARGET = { hp: 3_000_000, def: 2000, dmgRed: 0, cdmgRed: 0, res: 100 };

/** Stats que l'ÉCRAN demande pour ce héros (miroir de `statKeysFor`, index.tsx). */
function screenStats(id: string): Set<string> {
  const s = SCALING[id];
  const keys = new Set<string>([
    s?.attackStat ?? 'atk',
    'critical_dmg',
    'pierce_power_rate',
    'damage_boost',
    'buff_chance',
    ...(s?.bonusStats ?? []),
    ...(s?.lostHpDmg ? ['hp'] : []),
  ]);
  return new Set(SHEET_FIELDS.filter((f) => keys.has(f.slug)).map((f) => f.slug));
}

const nameOf = (id: string): string => {
  const c = getCharacter(id);
  return c ? characterDisplayName(c, 'en') : id;
};

// ── Sonde : les lignes de buff RÉELLEMENT lues par les résolveurs ───────────

type Fed = { buffId: string; row: DataBuffLevel };
function probe(data: DamageData): { data: DamageData; fed: Fed[] } {
  const fed: Fed[] = [];
  const cache = new Map<string, unknown>();
  const buffs = new Proxy(data.buffs.buffs, {
    get(t, id: string) {
      const rows = t[id];
      if (!Array.isArray(rows)) return rows;
      if (!cache.has(id))
        cache.set(
          id,
          rows.map(
            (row) =>
              new Proxy(row, {
                get(r, k: string) {
                  // `feed` commence par lire `createType` de la ligne retenue.
                  if (k === 'createType' && !fed.some((f) => f.row === r))
                    fed.push({ buffId: id, row: r });
                  return (r as unknown as Record<string, unknown>)[k];
                },
              }),
          ),
        );
      return cache.get(id);
    },
  });
  return { data: { ...data, buffs: { ...data.buffs, buffs } }, fed };
}

// ── Rapport et écart ────────────────────────────────────────────────────────

interface Scn {
  id: string;
  gear?: GearSelection;
  sheet?: Record<string, number>;
  attacker?: Partial<AttackerBuildInput>;
  target?: Partial<TargetBuildInput>;
}
function run(data: DamageData, s: Scn): DamageReportResult {
  const char = data.characters.characters[s.id];
  return buildDamageReport(
    {
      id: s.id,
      level: 120,
      affinityLevel: 100,
      codexLevel: 11,
      skillLevels: {},
      sheet: s.sheet ?? REF,
      ...(s.gear ? { gear: s.gear } : {}),
      ...s.attacker,
    },
    { element: char.element, stats: REF_TARGET, boss: true, ...s.target },
    data,
    { targetsHit: 1 },
  );
}
/** Dégâts par ligne du rapport (premier état), critiques sauf demande contraire. */
function crits(
  r: DamageReportResult,
  branch: 'critical' | 'normal' = 'critical',
): Map<string, number> {
  const out = new Map<string, number>();
  for (const s of r.slots) {
    const b = s.report.states[0]?.branches.find((x) => x.branch === branch);
    if (b) out.set(`${s.slot}${s.burst ? `b${s.burst}` : ''}`, b.totalDamage);
    for (const d of s.dots ?? []) out.set(`${s.slot}:${d.buffId}`, d.damagePerTick);
  }
  return out;
}
/** Plus grand écart relatif (signé) entre deux rapports. */
function gain(base: DamageReportResult, alt: DamageReportResult): number {
  const a = crits(base);
  let best = 0;
  for (const [k, v] of crits(alt)) {
    const p = a.get(k);
    if (!p) continue;
    const g = v / p - 1;
    if (Math.abs(g) > Math.abs(best)) best = g;
  }
  return best;
}

/** Un tick du DoT, rapporté au plus gros coup critique du même rapport. */
function dotShare(data: DamageData, f: Fed, s: Scn): number | undefined {
  const s1 = data.characters.characters[s.id].skills.find(
    (r) => data.characters.skills[r.id]?.type === 'SKT_FIRST',
  );
  if (!s1) return undefined;
  const sk = data.characters.skills[s1.id];
  const row: DataBuffLevel = { ...f.row, level: 1, targetType: 'ENEMY' };
  delete row.conditionType;
  delete row.conditionValue;
  delete row.callerSkillType;
  const r = run(
    {
      ...data,
      characters: {
        ...data.characters,
        skills: {
          ...data.characters.skills,
          [s1.id]: { ...sk, levels: sk.levels.map((l) => ({ ...l, buffIds: ['inv_dot'] })) },
        },
      },
      buffs: { ...data.buffs, buffs: { ...data.buffs.buffs, inv_dot: [row] } },
    },
    s,
  );
  const tick = r.slots
    .flatMap((x) => x.dots ?? [])
    .find((d) => d.buffId === 'inv_dot')?.damagePerTick;
  const hit = Math.max(
    ...r.slots.map(
      (x) => x.report.states[0]?.branches.find((b) => b.branch === 'critical')?.totalDamage ?? 0,
    ),
  );
  return tick && hit ? tick / hit : undefined;
}

const REPORT_CALLERS = /SKT_(FIRST|SECOND|ULTIMATE|BURST_[123])/;
/** Données où une ligne de buff est toujours active, au maximum de ses stacks. */
function forced(data: DamageData, f: Fed, stacks?: number, type?: string): DamageData {
  const n = stacks ?? Math.max(f.row.stackCount ?? 1, 1);
  const row: DataBuffLevel = {
    ...f.row,
    type: type ?? f.row.type,
    createType: 'PASSIVE',
    value: (f.row.value ?? 0) * n,
    targetType: f.row.targetType?.startsWith('ENEMY') ? 'ENEMY_TEAM' : 'ME',
  };
  delete row.conditionType;
  delete row.conditionValue;
  delete row.targetSkillType;
  if (!REPORT_CALLERS.test(row.callerSkillType ?? '')) delete row.callerSkillType;
  return {
    ...data,
    buffs: { ...data.buffs, buffs: { ...data.buffs.buffs, [f.buffId]: [{ ...row, level: 1 }] } },
  };
}

// ── Sort d'une ligne ────────────────────────────────────────────────────────

type Class =
  'compté' | 'réglage' | 'fiche' | 'allié' | 'trou' | 'écran' | 'hors périmètre' | 'sans effet';
interface Fate {
  buffId: string;
  type: string;
  cls: Class;
  why: string;
  value?: number;
  stat?: string;
  create?: string;
  cond?: string;
  target?: string;
  stacks?: number;
  gain?: number;
}

const BASE_STATS = new Set([
  'ST_ATK',
  'ST_CRITICAL_DMG_RATE',
  'ST_PIERCE_POWER_RATE',
  'ST_DMG_BOOST',
]);
const TARGET_STATS = new Set([
  'ST_HP',
  'ST_DEF',
  'ST_DMG_REDUCE_RATE',
  'ST_E_CRI_DMG_REDUCE',
  'ST_BUFF_RESIST',
]);
/** Débuffs de cible que les chips de l'écran savent dire, magnitude comprise. */
const TARGET_CHIPS: Record<string, number[]> = {
  ST_DEF: [500, -500],
  ST_BUFF_RESIST: [1000, -1000],
};

/**
 * Un `BT_GROUP` tire ou crée plusieurs buffs : ses membres ne sont pas dans
 * `data/generated/damage`, ils se lisent dans les tables du jeu. Sans
 * `GAMEDATA_ROOT`, le groupe reste classé « non lu » sans plus de détail.
 */
const root = process.env.GAMEDATA_ROOT;
const table = (name: string): Record<string, string>[] =>
  root
    ? (
        JSON.parse(readFileSync(resolve(root, `parsed/${name}.json`), 'utf8')) as {
          rows: Record<string, string>[];
        }
      ).rows
    : [];
const BUFF_ROWS = table('BuffTemplet');
const GROUPS = new Map<string, Record<string, string>[]>();
for (const g of table('BuffGroupTemplet')) {
  const members: Record<string, string>[] = [];
  for (let i = 1; i <= 10; i++) {
    const r = BUFF_ROWS.find((b) => b.BuffID === g[`Child${i}_BID`]);
    if (r) members.push(r);
  }
  GROUPS.set(g.ID, members);
}
/** Effets sur les dégâts portés par un groupe, en clair ; vide : sans effet. */
const groupEffects = (id: number | undefined): string[] =>
  (GROUPS.get(String(id)) ?? [])
    .filter((m) => {
      const enemy = m.TargetType?.startsWith('ENEMY');
      if (m.Type.startsWith('BT_DOT_')) return enemy;
      if (/^BT_DMG(?!_REDUCE)/.test(m.Type)) return !enemy;
      if (m.Type.startsWith('BT_DMG_REDUCE')) return enemy;
      if (!m.Type.startsWith('BT_STAT')) return false;
      return enemy
        ? ['ST_DEF', 'ST_DMG_REDUCE_RATE'].includes(m.StatType)
        : BASE_STATS.has(m.StatType);
    })
    .map(
      (m) =>
        `${m.Type}${m.StatType && m.StatType !== 'ST_NONE' ? `/${m.StatType}` : ''} ${m.Value}`,
    );

/** Types écartés en silence qui pèsent pourtant sur des dégâts. */
const SILENT: Record<string, { cls: Class; why: string; as?: string }> = {
  BT_STAT_TOWER_CONTENT: { cls: 'compté', why: 'en tour, selon la cible choisie', as: 'BT_STAT' },
  BT_KILL_UNDER_HP_RATE: { cls: 'hors périmètre', why: 'exécution sous un seuil de PV' },
  BT_SKILL_RANGE_ALL: { cls: 'trou', why: 'portée du skill changée en combat' },
  BT_SKILL_RANGE_SINGLE: { cls: 'trou', why: 'portée du skill changée en combat' },
};
const silentOf = (r: DataBuffLevel): { cls: Class; why: string; as?: string } | undefined => {
  const t = r.type;
  const enemy = r.targetType?.startsWith('ENEMY') === true;
  if (t in SILENT) return SILENT[t];
  if (t.startsWith('BT_IMMEDIATELY_') && enemy) return { cls: 'trou', why: 'détonation de DoT' };
  if (t.startsWith('BT_REVERSE_HEAL_BASED') && enemy)
    return r.createType?.startsWith('CHAIN')
      ? { cls: 'hors périmètre', why: 'dégâts en % de PV, chaîne' }
      : { cls: 'trou', why: 'dégâts en % de PV (reverse heal)' };
  if (/^BT_RUN_.*SKILL|^BT_EXTRA_ATTACK|^BT_CALL_BACKUP|^BT_REVIVAL_N_RUN/.test(t))
    return { cls: 'hors périmètre', why: 'attaque supplémentaire, riposte ou duo' };
  if ((t.endsWith('_ENHANCE') || t === 'BT_ENHANCE_ALL') && enemy && !t.includes('ACTION_GAUGE'))
    return { cls: 'trou', why: 'renfort de DoT posé en combat' };
  if (t.startsWith('BT_GROUP') && GROUPS.size) {
    const fx = groupEffects(r.value);
    return fx.length ? { cls: 'trou', why: 'groupe de buffs non lu', as: 'BT_NONE' } : undefined;
  }
  if (/^BT_(GROUP|2000065|2000094|UNIQUE_BUFF|CASTER_COPY_BUFF|STATBUFF_CONVERT)/.test(t))
    return { cls: 'trou', why: 'mécanique propre au héros non lue' };
  return undefined;
};

/** Raison courte d'un non-résolu du moteur (sans identifiant). */
const reasonOf = (s: string): { cls: Class; why: string } => {
  if (/hors des lignes du rapport/.test(s))
    return { cls: 'hors périmètre', why: 'skill de chaîne ou de duo' };
  if (/condition (\S+) non/.test(s))
    return { cls: 'trou', why: `condition non lue : ${/condition (\S+) non/.exec(s)![1]}` };
  if (/restreint à/.test(s))
    return { cls: 'trou', why: 'restreint à un skill VISÉ (TargetSkillType)' };
  if (/stats du poseur/.test(s)) return { cls: 'trou', why: "stats de l'allié non saisies" };
  return { cls: 'trou', why: s };
};

function fates(
  data: DamageData,
  fed: Fed[],
  info: GearPassivesInfo,
  scn: Scn,
  opt: {
    /** Chiffrer aussi les lignes comptées (pièces absentes du moteur). */
    measure?: boolean;
    activeDotBuffs?: ReadonlySet<string>;
    base: DamageReportResult;
  },
): Fate[] {
  const asked = screenStats(scn.id);
  // L'écran demande aussi toute stat lue par un passif actif (PV max compris).
  for (const st of opt.base.attackerAmountStats) {
    const slug = sheetSlugOfStat(st);
    if (slug !== undefined) asked.add(slug);
  }
  const amount = new Set([...BASE_STATS, ...opt.base.attackerAmountStats]);
  const out: Fate[] = [];
  const counterShown = new Set(
    [...(opt.base.kitPassives?.entries ?? []), ...(opt.base.gearPassives?.entries ?? [])]
      .filter((e) => e.side === 'attacker')
      .map((e) => e.buff.type.replace(/_LIMIT$/, '')),
  );
  for (const f of fed) {
    const { row: r, buffId } = f;
    const push = (
      cls: Class,
      why: string,
      g?: { as?: string; stacks?: number; dot?: boolean },
    ): void => {
      const fate: Fate = {
        buffId,
        type: r.type,
        cls,
        why,
        ...(r.value !== undefined ? { value: r.value } : {}),
        ...(r.stat ? { stat: r.stat } : {}),
        ...(r.createType ? { create: r.createType } : {}),
        ...(r.conditionType ? { cond: r.conditionType } : {}),
        ...(r.targetType ? { target: r.targetType } : {}),
        ...((r.stackCount ?? 1) > 1 ? { stacks: r.stackCount } : {}),
      };
      if (g?.dot) fate.gain = dotShare(data, f, scn);
      else if (
        cls === 'trou' ||
        cls === 'écran' ||
        cls === 'réglage' ||
        (opt.measure && cls !== 'sans effet')
      ) {
        try {
          const on = run(forced(data, f, g?.stacks, g?.as), {
            ...scn,
            attacker: {
              ...scn.attacker,
              hpPct: 30,
              buffCount: 3,
              debuffCount: 3,
              teamBuffCount: 8,
            },
            target: { ...scn.target, broken: true, hpPct: 50, debuffCount: 5, buffCount: 3 },
          });
          const ref = run(
            {
              ...data,
              buffs: {
                ...data.buffs,
                buffs: { ...data.buffs.buffs, [buffId]: [{ ...r, level: 1, type: 'BT_NONE' }] },
              },
            },
            {
              ...scn,
              attacker: {
                ...scn.attacker,
                hpPct: 30,
                buffCount: 3,
                debuffCount: 3,
                teamBuffCount: 8,
              },
              target: { ...scn.target, broken: true, hpPct: 50, debuffCount: 5, buffCount: 3 },
            },
          );
          fate.gain = gain(ref, on);
        } catch {
          /* ligne non forçable : pas d'ordre de grandeur */
        }
      }
      out.push(fate);
    };
    if (r.type.startsWith('BT_DOT_')) {
      if (!r.targetType?.startsWith('ENEMY')) push('sans effet', 'DoT subi');
      else if (opt.activeDotBuffs?.has(buffId)) push('compté', 'ligne de DoT');
      else if (r.createType?.startsWith('CHAIN') || /chain/.test(buffId))
        push('hors périmètre', 'DoT de chaîne');
      else
        push('trou', 'DoT posé par un passif ou un équipement, ou sous condition', { dot: true });
      continue;
    }
    const e = info.entries.find((x) => x.buffId === buffId);
    if (e && r.type === 'BT_STACK_STAT') {
      const read = r.stat !== undefined && amount.has(r.stat);
      push(read ? 'réglage' : 'sans effet', read ? 'stacks de la ressource' : 'stat sans effet');
      continue;
    }
    if (e) {
      if (e.side === 'allies') {
        push('allié', 'profite aux alliés seulement');
        continue;
      }
      const t = r.type;
      if (t === 'BT_STAT' && e.side === 'attacker' && !amount.has(r.stat ?? '')) {
        push('sans effet', 'stat sans effet sur un montant');
        continue;
      }
      if (t === 'BT_STAT' && e.side === 'defender' && !TARGET_STATS.has(r.stat ?? '')) {
        push('sans effet', 'stat de la cible sans effet');
        continue;
      }
      if (t === 'BT_DMG_PVP_CONTENT') push('hors périmètre', 'PvP');
      else if (t === 'BT_DMG_TOWER_CONTENT')
        push('compté', 'en tour, selon la cible choisie', { as: 'BT_DMG' });
      else if (t === 'BT_DMG_MY_TEAM_DECREASE')
        push('réglage', 'alliés morts', { as: 'BT_DMG', stacks: 3 });
      else if (t === 'BT_DMG_KILL_COUNT_STACK')
        push('réglage', 'tours finis par une victime', {
          as: 'BT_DMG',
          stacks: 10,
        });
      else if (
        (t === 'BT_DMG_TARGET_DEBUFF_LIMIT' || t === 'BT_DMG_TARGET_BUFF_LIMIT') &&
        !counterShown.has(t.replace('_LIMIT', ''))
      )
        push('écran', 'compteur de débuffs jamais affiché pour cette famille');
      else if (t.includes('LOST_HP_RATE') && !t.includes('TARGET') && !asked.has('hp'))
        push('écran', "PV max non demandés à l'écran : contribution 0");
      else if (
        (t === 'BT_DMG_OWNER_STAT' || t === 'BT_DMG_CASTER_STAT' || t === 'BT_SWAP_STAT_ATTACK') &&
        !asked.has(sheetSlugOfStat(r.stat ?? '') ?? '?')
      )
        push('écran', `stat lue non demandée à l'écran (${r.stat})`);
      else if (e.stateful) push('réglage', 'case « mécanique » à cocher');
      else if (t === 'BT_DMG_TARGET_BREAK') push('réglage', 'case « cible en break »');
      else if (/_(BUFF|DEBUFF|TEAM_BUFF)(_LIMIT)?$/.test(t) && t.startsWith('BT_DMG'))
        push('réglage', 'compteur de buffs ou débuffs');
      else if (t.includes('LOST_HP_RATE')) push('réglage', 'PV actuels');
      else push('compté', e.condition ? `automatique (${e.condition})` : 'automatique');
      continue;
    }
    if (info.premium.some((x) => x.buffId === buffId)) {
      push('fiche', 'déjà dans la fiche saisie');
      continue;
    }
    const d = info.dynamic.find((x) => x.buffId === buffId);
    if (d) {
      const tgt = r.targetType ?? '';
      if (r.type === 'BT_MARKING') push('réglage', 'bouton « cible marquée »');
      else if (r.type.startsWith('BT_GROUP')) {
        const s = silentOf(r);
        push(s?.cls ?? 'sans effet', s?.why ?? 'groupe sans effet sur les dégâts');
      } else if (d.side === 'attacker') {
        if (d.tooltipId !== undefined && FX_CHIP_TOOLTIPS[d.tooltipId] !== undefined)
          push('réglage', 'bouton de buff standard');
        else if (r.type === 'BT_STAT' && !amount.has(r.stat ?? ''))
          push('sans effet', 'stat sans effet sur un montant');
        else push('réglage', 'nombre de stacks à saisir');
      } else if (tgt.startsWith('ENEMY')) {
        if (r.type === 'BT_STAT') {
          if (!TARGET_STATS.has(r.stat ?? '')) push('sans effet', 'stat de la cible sans effet');
          else if (TARGET_CHIPS[r.stat!]?.includes(r.value ?? 0))
            push('réglage', 'bouton de débuff standard');
          else push('réglage', 'débuff de la cible à déclarer');
        } else if (r.type === 'BT_DMG_REDUCE') push('réglage', 'débuff de la cible à déclarer');
        else push('sans effet', 'sans effet sur le coup');
      } else if (tgt.startsWith('MY_TEAM'))
        push('allié', "buff d'équipe à cible choisie par le jeu");
      else push('sans effet', 'défensif ou sans cible utile');
      continue;
    }
    const u = info.unresolved.find((x) => x.buffId === buffId);
    if (u) {
      const enemy = r.targetType?.startsWith('ENEMY') === true;
      if (r.type.startsWith('BT_DMG_REDUCE') && !enemy) {
        push('sans effet', 'réduction de dégâts du porteur ou de son équipe');
        continue;
      }
      if (r.type === 'BT_STAT' && !enemy && !amount.has(r.stat ?? '')) {
        push('sans effet', 'stat sans effet sur un montant');
        continue;
      }
      if (r.type === 'BT_STAT' && r.stat === 'ST_BUFF_RESIST') {
        push('trou', 'RES de la cible : change la chance de pose des DoT, pas les montants');
        continue;
      }
      const { cls, why } = reasonOf(u.reason);
      push(cls, why);
      continue;
    }
    const s = silentOf(r);
    if (s) push(s.cls, s.why, s.as ? { as: s.as } : undefined);
    else push('sans effet', 'soin, jauge, contrôle ou défense');
  }
  return out;
}

// ── 1. Équipement ───────────────────────────────────────────────────────────

interface Item {
  kind: string;
  name: string;
  fates: Fate[];
  on?: string;
}

const CLASS_OF: Record<string, string> = {
  defender: 'CCT_DEFENDER',
  striker: 'CCT_ATTACKER',
  ranger: 'CCT_RANGER',
  mage: 'CCT_MAGE',
  healer: 'CCT_PRIEST',
};
/** Héros témoin d'une classe : scaling ATK pur, sans stat annexe. */
const witness = (cct: string, element?: string): string => {
  const ids = Object.keys(DATA.characters.characters).filter((id) => {
    const c = DATA.characters.characters[id];
    const s = SCALING[id];
    return (
      c.class === cct && (!element || c.element === element) && (s?.attackStat ?? 'atk') === 'atk'
    );
  });
  return ids.find((id) => !SCALING[id]?.bonusStats?.length && !SCALING[id]?.lostHpDmg) ?? ids[0];
};

function gearItem(
  kind: string,
  name: string,
  id: string,
  gear: GearSelection,
  data = DATA,
  measure = false,
): Item {
  const p = probe(data);
  const scn: Scn = { id, gear };
  const base = run(p.data, scn);
  const kitOnly = probe(data);
  run(kitOnly.data, { id });
  const ids = new Set(kitOnly.fed.map((f) => f.buffId));
  const fed = p.fed.filter((f) => !ids.has(f.buffId));
  return {
    kind,
    name,
    on: nameOf(id),
    fates: fates(data, fed, base.gearPassives!, scn, { base, measure }),
  };
}

const items: Item[] = [];
const families = (kind: 'arme' | 'accessoire', list: GearFamily[]): void => {
  for (const f of list) {
    if (!f.passives.length) continue;
    const variants = f.classPassives?.length
      ? f.classPassives.map((c) => c.classLimit)
      : [f.classLimits[0] ?? 'striker'];
    for (const cls of variants) {
      const cct = CLASS_OF[cls] ?? cls;
      const id = witness(cct);
      const groups = uniqueGroupsOf(f.classPassives?.length ? familyMembersFor(f, cls) : f.ids);
      const label = `${f.name.en}${f.classPassives?.length ? ` (${cls})` : ''}`;
      items.push(
        gearItem(kind, label, id, { [kind === 'arme' ? 'weapon' : 'amulet']: { groups, tier: 4 } }),
      );
    }
  }
};
families('arme', getWeaponFamilies());
families('accessoire', getAmuletFamilies());
for (const f of getTalismanFamilies())
  items.push(
    gearItem('talisman', f.name.en, witness('CCT_ATTACKER'), {
      roguesCharm: { groups: uniqueGroupsOf(f.ids) },
    }),
  );
for (const s of getSetViews('en')) {
  for (const pieces of [2, 4] as const)
    items.push(
      gearItem(`set ${pieces}P`, s.name.en, witness('CCT_ATTACKER'), {
        sets: [{ groupId: s.id, enchanted: true, pieces }],
      }),
    );
}
for (const e of getEEViews()) {
  if (!DATA.characters.characters[e.characterId]) continue;
  items.push(gearItem('EE +10', nameOf(e.characterId), e.characterId, { ee: { enchant: 10 } }));
}

// Pièces Chaos et bonus +15 (Singularité) : absents des tables du moteur. On
// injecte leurs lignes de buff, lues dans les tables du jeu, pour voir ce que le
// moteur en ferait le jour où elles y entrent.
const chaos: Item[] = [];
if (root) {
  const buffs: Record<string, DataBuffLevel[]> = {};
  for (const r of BUFF_ROWS) {
    if (!/^(BID_CHAOS_(REACTOR|MODULE)|Singularity_equip_)/.test(r.BuffID ?? '')) continue;
    const opt = (k: string, v: string | undefined, none: string[]) =>
      v && !none.includes(v) ? { [k]: v } : {};
    (buffs[r.BuffID] ??= []).push({
      level: 1,
      type: r.Type,
      targetType: r.TargetType,
      stackCount: Number(r.StackCount ?? 1),
      buffDebuffType: r.BuffDebuffType,
      ...opt('stat', r.StatType, ['ST_NONE']),
      ...opt('applyingType', r.ApplyingType, ['OAT_NONE']),
      ...opt('callerSkillType', r.CallerSkillType, ['SKT_NONE']),
      ...opt('targetSkillType', r.TargetSkillType, ['SKT_NONE']),
      ...opt('createType', r.BuffCreateType, ['NONE']),
      ...opt('conditionType', r.BuffConditionType, ['NONE']),
      ...(Number(r.BuffConditionValue) ? { conditionValue: Number(r.BuffConditionValue) } : {}),
      ...(Number(r.Value) ? { value: Number(r.Value) } : {}),
      ...(Number(r.ToolTipID) ? { tooltipId: Number(r.ToolTipID) } : {}),
    } as DataBuffLevel);
  }
  // Une famille = un effet ; son premier grade (E à A) est le plus fort.
  const families = new Map<string, string>();
  for (const id of Object.keys(buffs)) {
    const fam = id.replace(/_\d+$/, '');
    const best = families.get(fam);
    if (!best || Math.abs(buffs[id][0].value ?? 0) > Math.abs(buffs[best][0].value ?? 0))
      families.set(fam, id);
  }
  for (const [fam, id] of families) {
    const data: DamageData = {
      ...DATA,
      buffs: { ...DATA.buffs, buffs: { ...DATA.buffs.buffs, ...buffs } },
      equipment: {
        ...DATA.equipment!,
        specialGroups: {
          ...DATA.equipment!.specialGroups,
          [fam]: [{ level: 1, isAdd: false, breakLimitCounts: [], buffIds: [id] }],
        },
      },
    };
    const cls = /MODULE_([A-Z]+)/.exec(fam)?.[1] ?? 'ATTACKER';
    const it = gearItem(
      fam.startsWith('Singularity')
        ? fam.includes('reduce')
          ? 'bonus +15 défensif'
          : 'bonus +15 offensif'
        : fam.includes('REACTOR')
          ? 'réacteur'
          : 'module',
      fam.replace(/BID_CHAOS_|Singularity_equip_/, ''),
      witness(`CCT_${cls}`),
      { weapon: { groups: [fam], tier: 0 } },
      data,
      true,
    );
    chaos.push(it);
  }
}

// ── 2. Kits des héros ───────────────────────────────────────────────────────

const heroes: Item[] = [];
for (const id of Object.keys(DATA.characters.characters)) {
  const p = probe(DATA);
  const scn: Scn = { id };
  const base = run(p.data, scn);
  const dots = new Set(base.slots.flatMap((s) => (s.dots ?? []).map((d) => d.buffId)));
  const twins = new Set<string>();
  const ch = DATA.characters.characters[id];
  for (const ref of ch.skills) {
    const sk = DATA.characters.skills[ref.id];
    if (!/^SKT_(FIRST|SECOND|ULTIMATE|BURST_)/.test(sk?.type ?? '')) continue;
    for (const b of sk.levels[sk.levels.length - 1].buffIds) {
      const row = DATA.buffs.buffs[b]?.at(-1);
      if (
        row?.type.startsWith('BT_DOT_') &&
        (!row.conditionType || row.conditionType === 'OWNER_ALONE')
      )
        twins.add(b);
    }
  }
  const trust = new Set((ch.trust ?? []).map((t) => t.buffId));
  const seen = new Set<string>();
  const fed = p.fed.filter((f) => {
    if (trust.has(f.buffId) || seen.has(f.buffId)) return false;
    seen.add(f.buffId);
    return true;
  });
  const it: Item = {
    kind: 'héros',
    name: nameOf(id),
    fates: fates(DATA, fed, base.kitPassives!, scn, {
      base,
      activeDotBuffs: new Set([...dots, ...twins]),
    }),
  };
  // Lignes du rapport sans dégâts (chaîne de coups non résolue, § 12.4).
  for (const s of base.slots)
    if (s.hitsUnresolved)
      it.fates.push({
        buffId: s.skillId,
        type: 'LIGNE',
        cls: 'trou',
        why: 'ligne de skill sans coups extraits',
      });
  heroes.push(it);
}

// ── 3. Boss proposés à l'écran ──────────────────────────────────────────────

interface BossMech {
  cls: Class;
  why: string;
  monsters: Set<string>;
  bosses: Set<string>;
  endgame: Set<string>;
  modes: Map<string, number>;
  values: Set<string>;
  gains: number[];
  sample: Set<string>;
}
const mechs = new Map<string, BossMech>();
const monsters = new Map<string, { ti: string; modes: Set<string>; last: number; boss: boolean }>();
/** Contenus où l'on calibre une équipe ; le reste est de la progression. */
const ENDGAME =
  /^(world_boss|guild_raid|raid_|monad_battle_2|chaos_rift|irregular|event_boss|adventure_challenge|tower_very_hard|tower_hard|origin_very_hard)/;
let presetCount = 0;
for (const [id, ref] of Object.entries(getEncounters())) {
  if (!ref.monsters?.length || ref.mode === 'monad_battle_1' || ref.retired) continue;
  const story = /^(normal|origin)/.test(ref.mode);
  const seen = new Set<string>();
  for (const m of ref.monsters) {
    if ((!story && m.role !== 'boss') || seen.has(m.id) || !getMonster(m.id)) continue;
    seen.add(m.id);
    presetCount++;
    const spawns = encounterSpawnContexts({ id, ref, monsters: ref.monsters }, m, 'en', {
      overgrade: false,
    });
    const e = monsters.get(m.id) ?? {
      ti: `${id}:${m.id}`,
      modes: new Set<string>(),
      last: spawns.length - 1,
      boss: false,
    };
    e.modes.add(ref.mode);
    e.boss ||= m.role === 'boss';
    monsters.set(m.id, e);
  }
}
const BOSS_WITNESS = witness('CCT_ATTACKER');
const T = DATA.targets!;
type RawTarget = { rage?: { trigger?: string; breakBuffIds?: string[] } };
const note = (mid: string, cls: Class, why: string, r?: DataBuffLevel, g?: number): void => {
  const key = `${cls}|${why}`;
  const m: BossMech = mechs.get(key) ?? {
    cls,
    why,
    monsters: new Set(),
    bosses: new Set(),
    endgame: new Set(),
    modes: new Map(),
    values: new Set(),
    gains: [],
    sample: new Set(),
  };
  if (!m.monsters.has(mid))
    for (const mode of monsters.get(mid)!.modes) m.modes.set(mode, (m.modes.get(mode) ?? 0) + 1);
  m.monsters.add(mid);
  if (monsters.get(mid)!.boss) m.bosses.add(mid);
  if (monsters.get(mid)!.boss && [...monsters.get(mid)!.modes].some((x) => ENDGAME.test(x)))
    m.endgame.add(mid);
  if (r)
    m.values.add(
      `${r.type}${r.stat ? `/${r.stat}` : ''} ${r.value ?? ''}${(r.stackCount ?? 1) > 1 ? ` ×${r.stackCount}` : ''}`.trim(),
    );
  if (g !== undefined) m.gains.push(g);
  if (m.sample.size < 4) m.sample.add(getMonster(mid)!.name.en);
  mechs.set(key, m);
};
/** Écart quand une ligne est active en permanence chez ce monstre. */
function bossGain(mid: string, rows: { id: string; row: DataBuffLevel }[]): number | undefined {
  const pre = resolvePresetTarget(monsters.get(mid)!.ti, Math.max(monsters.get(mid)!.last, 0));
  if (!pre) return undefined;
  const el = getMonster(mid)!.element;
  const att = witness('CCT_ATTACKER', `CET_${el.toUpperCase()}`) ?? BOSS_WITNESS;
  const base = { id: att, target: { ...pre, boss: true } } as Scn;
  const buffs = { ...DATA.buffs.buffs };
  const add: string[] = [];
  const premium = { ...(pre.premium ?? {}) };
  const KEY: Record<string, 'def' | 'dmgRed' | 'cdmgRed'> = {
    ST_DEF: 'def',
    ST_DMG_REDUCE_RATE: 'dmgRed',
    ST_E_CRI_DMG_REDUCE: 'cdmgRed',
  };
  for (const { row } of rows) {
    const v = (row.value ?? 0) * Math.max(row.stackCount ?? 1, 1);
    const k = row.stat ? KEY[row.stat] : undefined;
    if (row.type.startsWith('BT_STAT') && k && !row.targetType?.startsWith('ENEMY')) {
      const p = premium[k] ?? {};
      premium[k] =
        row.applyingType === 'OAT_RATE'
          ? { ...p, rate: (p.rate ?? 0) + v }
          : { ...p, flat: (p.flat ?? 0) + v };
      continue;
    }
    const nid = `inv_${add.length}`;
    const rest = { ...row };
    delete rest.conditionType;
    delete rest.conditionValue;
    buffs[nid] = [
      {
        ...rest,
        value: v,
        level: 1,
        createType: 'PASSIVE',
        targetType: row.targetType?.startsWith('ENEMY') ? 'ENEMY_TEAM' : 'ME',
      },
    ];
    add.push(nid);
  }
  const data: DamageData = {
    ...DATA,
    buffs: { ...DATA.buffs, buffs },
    targets: {
      targets: {
        ...T.targets,
        [mid]: { ...T.targets[mid], skills: [...T.targets[mid].skills, { slot: 99, id: 'inv' }] },
      },
      skills: {
        ...T.skills,
        inv: {
          id: 'inv',
          type: 'SKT_MONSTER',
          subType: 'PASSIVE',
          levels: [{ level: 1, buffIds: add }],
        },
      },
    },
  };
  return gain(run(DATA, base), run(data, { ...base, target: { ...base.target, premium } }));
}
const DEF_TYPES = /^BT_(DMG_REDUCE|STEALTHED)/;
for (const mid of monsters.keys()) {
  const tg = T.targets[mid];
  if (!tg) {
    note(mid, 'trou', 'monstre absent des tables du moteur');
    continue;
  }
  const brk = (tg as unknown as RawTarget).rage?.breakBuffIds ?? [];
  if (brk.length) {
    const rows = brk.flatMap((id) =>
      (DATA.buffs.buffs[id] ?? []).slice(0, 1).map((row) => ({ id, row })),
    );
    const dr = rows.filter((x) => x.row.type === 'BT_DMG_REDUCE');
    if (dr.length)
      note(
        mid,
        'trou',
        'débuffs posés par le break (dégâts subis en plus)',
        dr[0].row,
        bossGain(mid, dr),
      );
  }
  const info = run(DATA, {
    id: BOSS_WITNESS,
    target: { monsterId: mid, enraged: true },
  }).bossPassives!;
  const done = new Set<string>();
  for (const ref of tg.skills) {
    const sk = T.skills[ref.id];
    if (!sk) continue;
    const passive = sk.subType === 'PASSIVE';
    const rage = sk.type.startsWith('SKT_RAGE_ENTER');
    for (const bid of sk.levels[0]?.buffIds ?? []) {
      if (done.has(bid)) continue;
      done.add(bid);
      for (const row of DATA.buffs.buffs[bid] ?? []) {
        const e = info.entries.find((x) => x.buffId === bid && x.buff.type === row.type);
        const stat = row.stat ?? '';
        if (e) {
          if (row.type.startsWith('BT_WG'))
            note(mid, 'compté', 'jauge de faiblesse (réduction)', row);
          else if (e.side === 'attacker' && row.type === 'BT_STAT' && !BASE_STATS.has(stat))
            note(mid, 'sans effet', "stat de l'équipe sans effet sur un montant", row);
          else if (e.rage || e.condition === 'OWNER_RAGE')
            note(mid, 'réglage', 'effet de rage (case « enragé »)', row);
          else if (e.condition)
            note(mid, 'compté', `selon l'élément ou la classe (${e.condition})`, row);
          else note(mid, 'compté', `passif permanent (${row.type})`, row);
          continue;
        }
        const u = info.unresolved.find((x) => x.buffId === bid);
        if (u && (passive || rage)) {
          const cond = /condition (\S+) non/.exec(u.reason)?.[1];
          if (
            row.type === 'BT_STAT' &&
            !TARGET_STATS.has(stat) &&
            !row.targetType?.startsWith('ENEMY')
          ) {
            note(mid, 'sans effet', 'stat du boss sans effet sur les dégâts reçus', row);
            continue;
          }
          if (
            row.type.startsWith('BT_STAT') &&
            row.targetType?.startsWith('ENEMY') &&
            !BASE_STATS.has(stat)
          ) {
            note(mid, 'sans effet', "stat de l'équipe sans effet sur un montant", row);
            continue;
          }
          if (stat === 'ST_BUFF_RESIST' || stat === 'ST_HP') {
            note(mid, 'sans effet', 'stat du boss sans effet sur les dégâts reçus', row);
            continue;
          }
          const why =
            row.type === 'BT_LIMIT_DMG_TURN'
              ? 'plafond de dégâts par tour'
              : row.type.startsWith('BT_WG')
                ? `jauge de faiblesse, condition ${cond}`
                : cond
                  ? `passif sous condition ${cond}`
                  : u.reason;
          note(
            mid,
            'trou',
            why,
            row,
            row.type === 'BT_LIMIT_DMG_TURN' || row.type.startsWith('BT_WG')
              ? undefined
              : bossGain(mid, [{ id: bid, row }]),
          );
          continue;
        }
        // Écarté en silence : ce que les skills posent EN COMBAT.
        const toPlayer = row.targetType?.startsWith('ENEMY') === true;
        const self = row.targetType === 'ME' || row.targetType?.startsWith('MY_TEAM') === true;
        if (self && DEF_TYPES.test(row.type))
          note(
            mid,
            'trou',
            'réduction de dégâts posée en combat',
            row,
            bossGain(mid, [{ id: bid, row }]),
          );
        else if (self && row.type === 'BT_INVINCIBLE')
          note(mid, 'trou', 'invincibilité posée en combat', row);
        else if (self && row.type.startsWith('BT_SHIELD'))
          note(mid, 'sans effet', 'bouclier (absorbe, ne change pas le montant)', row);
        else if (
          self &&
          row.type === 'BT_STAT' &&
          ['ST_DEF', 'ST_DMG_REDUCE_RATE', 'ST_E_CRI_DMG_REDUCE'].includes(stat)
        ) {
          if (TARGET_CHIPS[stat]?.includes(row.value ?? 0))
            note(mid, 'réglage', 'DEF du boss ±50 % (bouton)', row);
          else
            note(
              mid,
              'trou',
              'stat défensive du boss montée en combat',
              row,
              bossGain(mid, [{ id: bid, row }]),
            );
        } else if (toPlayer && row.type === 'BT_STAT' && BASE_STATS.has(stat)) {
          if (row.tooltipId && [18, 23, 19].includes(row.tooltipId))
            note(mid, 'réglage', "débuff standard sur l'attaquant (bouton)", row);
          else
            note(
              mid,
              'trou',
              "bonus ou débuff propre au boss sur l'attaquant",
              row,
              bossGain(mid, [{ id: bid, row }]),
            );
        }
      }
    }
  }
}

// ── 3 bis. Buffs du CONTENU (jamais transmis au moteur) ─────────────────────

const content: {
  mode: string;
  what: string;
  before: number;
  after: number;
  /** Les mêmes, sur un coup NON critique : le plancher est atteint de moins haut. */
  beforeNormal: number;
  afterNormal: number;
  note: string;
}[] = [];
const mainHit = (r: DamageReportResult, branch: 'critical' | 'normal'): number =>
  crits(r, branch).get('S3') ?? crits(r, branch).get('S1') ?? 0;
{
  const buffs = DATA.buffs.buffs;
  const sample = (
    ti: string,
    si: number,
    ids: string[],
    label: string,
    mode: string,
    attackerDmg = 0,
  ): void => {
    const pre = resolvePresetTarget(ti, si);
    if (!pre) return;
    for (const rel of ['avantage', 'neutre'] as const) {
      const el = getMonster(ti.split(':')[1])!.element;
      const beats: Record<string, string> = {
        fire: 'water',
        water: 'earth',
        earth: 'fire',
        light: 'dark',
        dark: 'light',
      };
      const att = witness(
        'CCT_ATTACKER',
        `CET_${(rel === 'neutre' ? el : beats[el]).toUpperCase()}`,
      );
      if (!att) continue;
      const extra: DamageData = {
        ...DATA,
        buffs: {
          ...DATA.buffs,
          buffs: {
            ...buffs,
            inv_ex: [
              {
                level: 1,
                type: 'BT_DMG',
                value: attackerDmg,
                applyingType: 'OAT_RATE',
                targetType: 'ME',
                createType: 'PASSIVE',
              },
            ],
          },
        },
        equipment: {
          ...DATA.equipment!,
          specialGroups: {
            ...DATA.equipment!.specialGroups,
            inv: [{ level: 1, isAdd: false, breakLimitCounts: [], buffIds: ['inv_ex'] }],
          },
        },
        targets: {
          targets: {
            ...T.targets,
            [pre.monsterId!]: {
              ...T.targets[pre.monsterId!],
              skills: [...T.targets[pre.monsterId!].skills, { slot: 99, id: 'inv' }],
            },
          },
          skills: {
            ...T.skills,
            inv: {
              id: 'inv',
              type: 'SKT_MONSTER',
              subType: 'PASSIVE',
              levels: [{ level: 1, buffIds: ids }],
            },
          },
        },
      };
      const premium = { ...(pre.premium ?? {}) };
      let dr = premium.dmgRed?.flat ?? 0;
      for (const id of ids)
        for (const r of buffs[id] ?? []) if (r.stat === 'ST_DMG_REDUCE_RATE') dr += r.value ?? 0;
      premium.dmgRed = { ...premium.dmgRed, flat: dr };
      const target = { ...pre, boss: true };
      const b = run(DATA, { id: att, target });
      const a = run(extra, {
        id: att,
        target: { ...target, premium },
        ...(attackerDmg ? { gear: { weapon: { groups: ['inv'], tier: 0 } } } : {}),
      });
      content.push({
        mode,
        what: `${label}, ${rel}`,
        before: mainHit(b, 'critical'),
        after: mainHit(a, 'critical'),
        beforeNormal: mainHit(b, 'normal'),
        afterNormal: mainHit(a, 'normal'),
        note: ids.join(' '),
      });
    }
  };
  for (const [id, ref] of Object.entries(getEncounters())) {
    if (ref.mode !== 'monad_battle_2' || ref.retired) continue;
    const ti = `${id}:${ref.monsters![0].id}`;
    (ref.ranks ?? []).forEach((r, i) => {
      const last = i === ref.ranks!.length - 1;
      if (!last && i !== 12) return;
      sample(ti, i, (r.options ?? []) as string[], `${ref.name.en} rang ${r.name}`, 'Singularity');
      if (last)
        sample(
          ti,
          i,
          (r.options ?? []) as string[],
          `${ref.name.en} rang ${r.name} + EX Buff`,
          'Singularity',
          2000,
        );
    });
  }
  const vh = json<{
    areas: Record<
      string,
      {
        episode: number;
        buffs: { buff: string }[];
        stages: { dungeon: string; buffed: string[] }[];
      }
    >;
  }>('very-hard.json');
  for (const a of Object.values(vh.areas)) {
    const st = a.stages.at(-1)!;
    sample(
      `${st.dungeon}:${st.buffed[0]}`,
      0,
      a.buffs.map((b) => b.buff),
      `épisode ${a.episode}`,
      'Story Very Hard',
    );
  }
  const cr = json<{ tiers: { tier: number; buffs: string[] }[] }>('chaos-rift.json');
  const [cid, cref] = Object.entries(getEncounters()).find(([, r]) => r.mode === 'chaos_rift')!;
  for (const t of cr.tiers)
    sample(`${cid}:${cref.monsters![0].id}`, t.tier - 1, t.buffs, `tier ${t.tier}`, 'Chaos Rift');
}

const pack = [...mechs.values()].map((m) => ({
  cls: m.cls,
  why: m.why,
  monsters: m.monsters.size,
  bosses: m.bosses.size,
  endgame: m.endgame.size,
  endgameIds: [...m.endgame],
  modes: Object.fromEntries(m.modes),
  values: [...m.values].slice(0, 12),
  nValues: m.values.size,
  gains: m.gains,
  sample: [...m.sample],
}));
const result = {
  items,
  chaos,
  heroes,
  bosses: {
    presets: presetCount,
    monsters: monsters.size,
    roleBoss: [...monsters.values()].filter((m) => m.boss).length,
    endgame: [...monsters.values()].filter(
      (m) => m.boss && [...m.modes].some((x) => ENDGAME.test(x)),
    ).length,
    mechs: pack,
  },
  content,
};
writeFileSync(process.argv[2] ?? 'damage-inventory.json', JSON.stringify(result, null, 1));
console.log(
  `objets ${items.length}, chaos ${chaos.length}, héros ${heroes.length}, boss ${monsters.size} (${presetCount} cibles)`,
);
