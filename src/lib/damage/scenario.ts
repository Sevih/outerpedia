/**
 * PONT scénario — de l'état `?z=` du calculateur (URL, clés courtes) aux
 * entrées de l'amont pur (`buildDamageReport`). Partagé par le panneau Debug
 * (harnais § 2) et le test des fixtures (harnais § 4) : les DEUX rejouent un
 * scénario par CE chemin — jamais par du code de composant, qui divergerait.
 *
 * Périmètre v1 assumé : les pans du scénario que le moteur ne consomme pas
 * encore sont REMONTÉS dans `ignored` — affichés par le harnais, jamais tus.
 */

import type { DamageBranch } from './harness';
import {
  ascensionBuffId,
  moduleBuffId,
  parsePrismCode,
  PERSONAL_GIFT_MAX,
  PRISM_SLOTS,
  type ChaosGrowthInput,
} from './chaos-growth';
import {
  distinctDots,
  FX_CATALOG,
  type AllyBuildInput,
  type AttackerBuildInput,
  type DamageReportResult,
  type TargetBuildInput,
  type TargetStatKey,
} from './inputs';
import { pickDrawnBuffs, type DrawnBossBuffs } from './content-rules';
import { pickGeas } from './geas';
import type { GeasBuffs } from './passives';
import { pickExBuff, type SingularityExChoice } from './singularity';
import { MAX_USER_TEAM_MEMBER, TARGET_OWN_STATS, type TargetOwnStatKey } from './types';
import { currentStatSlug } from '@/lib/stats';

// ── Référentiels de saisie (l'UI et le pont lisent LA même table) ───────────

export interface SheetField {
  /** Slug de la fiche (clés de `statVals` et du catalogue `SHEET_STAT_MAP`). */
  slug: string;
  /** Saisie en % (fiche du jeu) → le moteur veut du ‰ (×10). */
  percent: boolean;
}

/** Stats de la fiche attaquant, dans l'ordre d'affichage du jeu. */
export const SHEET_FIELDS: SheetField[] = [
  { slug: 'atk', percent: false },
  { slug: 'def', percent: false },
  { slug: 'hp', percent: false },
  { slug: 'speed', percent: false },
  { slug: 'critical_rate', percent: true },
  { slug: 'critical_dmg', percent: true },
  { slug: 'pierce_power_rate', percent: true },
  { slug: 'damage_boost', percent: true },
  { slug: 'buff_chance', percent: false },
];

/** Stats de la cible (mêmes clés que `DcSpawn['stats']`) — la RES s'ajoute
 *  en dernier : un ancien lien `?z=` sans elle se lit, RES absente = 0. */
export const TARGET_FIELDS: {
  key: TargetStatKey;
  /** Slug du glossaire des stats (libellé localisé côté UI). */
  statSlug: string;
  percent: boolean;
}[] = [
  { key: 'hp', statSlug: 'hp', percent: false },
  { key: 'def', statSlug: 'def', percent: false },
  { key: 'dmgRed', statSlug: 'dmg_reduce', percent: true },
  { key: 'cdmgRed', statSlug: 'enemy_critical_dmg_reduce', percent: true },
  { key: 'res', statSlug: 'buff_resist', percent: false },
  { key: 'atk', statSlug: 'atk', percent: false },
  { key: 'speed', statSlug: 'speed', percent: false },
  { key: 'eff', statSlug: 'buff_chance', percent: false },
];

/** Ordre de la liste compacte ATK, SPD, EFF d'un spawn (props de l'écran). */
export const TARGET_OWN_KEYS: readonly TargetOwnStatKey[] = Object.values(TARGET_OWN_STATS);

/** Liste compacte → stats de la cible, zéros omis. */
export function ownStatsOf(own: readonly number[] | undefined): TargetBuildInput['stats'] {
  return Object.fromEntries(TARGET_OWN_KEYS.flatMap((k, i) => (own?.[i] ? [[k, own[i]]] : [])));
}

/** Saisie texte → valeur moteur : `%` saisi → ‰ (×10), vide/invalide → 0. */
export function parseStatInput(raw: string | undefined, percent: boolean): number {
  const n = Number(raw);
  if (raw === undefined || raw === '' || !Number.isFinite(n)) return 0;
  return Math.round(percent ? n * 10 : n);
}

// ── L'état `?z=` (miroir typé — la SEULE définition, l'UI l'importe) ────────

/**
 * État sérialisé dans l'URL (`?z=` lz-string, motif team-planner) — clés
 * COURTES, valeurs par défaut omises. Tout consommateur REVALIDE (ids
 * inconnus écartés, nombres bornés) : l'URL est une entrée non fiable.
 */
export interface CalculatorUrlState {
  /** Attaquant + palier de transcendance + affinité (NIVEAU 0..100, paliers
   *  tous les 20) + niveaux de skill + niveau du perso (1..120, omis à 120). */
  a?: string;
  x?: number;
  af?: number;
  k?: Record<string, number>;
  lv?: number;
  /** Arme / accessoire (slug + breakthrough). */
  w?: string;
  y?: number;
  m?: string;
  q?: number;
  /** Sets choisis ([id, enchanté 0/1]) · Rogue's Charm · EE absent · niveau d'EE. */
  s?: [string, number][];
  t?: 1;
  eo?: 0;
  e?: number;
  /** Main stat du TALISMAN du porteur (slug de `talismanMains`) + enchant
   *  0..10 (omis à 10) — buff d'équipe `BID_ITEM_STAT_OOPARTS_*` (§ 15). */
  tm?: string;
  tml?: number;
  /** Personal Gift ([avantage d'élément, cible en break], niveaux 0..5) ·
   *  prismes (codes `atk3` ; 3 du Reactor puis 3 du Module, vide = '') · option
   *  du Chaos Module — codes courts, cf. chaos-growth.ts · Gift Infusion du
   *  jour sur ce héros. */
  pg?: [number, number];
  pr?: string[];
  cm?: string;
  gi?: 1;
  /** Bonus +15 de l'arme et de l'accessoire (codes de chaos-growth.ts). */
  ab15?: string[];
  /** Héros transformé · Punishments de la cible qui réduisent le coup. */
  fm?: 1;
  pn?: number;
  /** Stats saisies · PV actuels (%). */
  v?: Record<string, string>;
  h?: string;
  /** Cible : onglet manuel, preset + stage, élément + stats manuelles + flag
   *  boss (manuel) + cible en BREAK + PV actuels (%). */
  g?: 1;
  ti?: string;
  si?: number;
  te?: string;
  tv?: Record<string, string>;
  tb?: 1;
  bk?: 1;
  /** Boss ENRAGÉ (buffs du skill d'enrage + passifs `OWNER_RAGE` actifs). */
  en?: 1;
  /** EX Buff CHOISI (option de singularity.json, Mock Battle) — absent =
   *  celui du boss. */
  xb?: string;
  /** Geas choisis (ids de `glossaries.geas`), boss principal de Guild Raid. */
  gs?: string[];
  /** Effets de boss TIRÉS dans ce combat (ids de buffs.json), Chaos Rift. */
  rb?: string[];
  /** Coches « buff de guilde actif » / « buff de titre actif » (cible
   *  MANUELLE — en preset le MODE décide, spec formule § 16.2). */
  gb?: 1;
  pb?: 1;
  th?: string;
  /** Cibles touchées · alliés ([id, palier, main talisman, enhancement,
   *  EE possédé 0/1, EE+10 0/1, arme, breakthrough, accessoire,
   *  breakthrough] — les 4 derniers optionnels, UI du 24/08) · buffs actifs. */
  n?: number;
  al?: [string, number, string, number, number, number, string?, number?, string?, number?][];
  /** Stacks DÉCLARÉS des procs dynamiques qui atteignent l'attaquant —
   *  kit/EE/quirks du porteur comme des alliés ([buffId, stacks]) : le
   *  moteur ne simule jamais un proc, le scénario le déclare (steppers du
   *  panneau Contexte ; plafond = StackCount de la ligne). */
  ab?: [string, number][];
  b?: string[];
  d?: string[];
  /** Conditions d'ÉTAT déclarées remplies (buffIds des entrées `stateful` —
   *  mécaniques perso, STATE_CONDITIONS de gear.ts). */
  cs?: string[];
  /** Compteurs § 9.1 DÉCLARÉS (steppers du panneau Contexte, omis à 0) :
   *  buffs/débuffs de l'attaquant (`ob`/`od`), Σ buffs de son équipe (`ot`),
   *  buffs/débuffs de la cible (`db`/`dd`) — familles BT_DMG_OWNER_BUFF,
   *  OWNER_DEBUFF, OWNER_TEAM_BUFF, TARGET_BUFF, TARGET_DEBUFF. `ob` et `ot`
   *  ABSENTS valent le nombre de buffs cochés sur l'attaquant
   *  (`checkedBuffCount`) ; un nombre saisi, 0 compris, l'emporte. */
  ob?: number;
  od?: number;
  ot?: number;
  /** Alliés tombés (0..3) · tours finis par une victime (0..98). */
  fa?: number;
  kn?: number;
  db?: number;
  dd?: number;
}

// ── Construction des entrées ────────────────────────────────────────────────

/** Cible preset RÉSOLUE par l'appelant (stats effectives au spawn, déjà en
 *  unités moteur — l'UI les tient du wrapper, le test du même resolver node). */
export interface ResolvedPresetTarget {
  element: string;
  /** Stats de FICHE au spawn (le passif est dans `premium`). */
  stats: TargetBuildInput['stats'];
  /** Passif de fiche du monstre, versé par le moteur au canal de la cible. */
  premium?: TargetBuildInput['premium'];
  /** Monstre de type ≥ boss : les quirks « boss » du compte s'y appliquent. */
  quirkBoss?: true;
  /** Slug de mode d'encounters (`normal`, `raid_1`…) — décide le buff de
   *  guilde § 16.2 pour ce contenu. */
  mode?: string;
  /** ID de MONSTRE du boss — active ses passifs (passives.ts). */
  monsterId?: string;
  /** Buffs que le contenu pose sur le boss (`presetRankOptions`). */
  rankOptions?: string[];
  /** EX Buffs au choix à ce rang (Dimensional Singularity). */
  exBuffs?: SingularityExChoice;
  /** Geas offerts contre ce boss (Guild Raid, geas.ts). */
  geas?: GeasBuffs[];
  /** Effets de boss que le serveur peut tirer (Chaos Rift, content-rules.ts). */
  drawnBuffs?: DrawnBossBuffs;
}

export interface ScenarioBuildOptions {
  /** Niveau du Codex du COMPTE — HORS z (localStorage) : capturé à part
   *  (`DamageFixture.codex`), fourni par l'appelant. */
  codexLevel?: number;
  /** Niveau de GUILDE du compte (0..10) — HORS z, capturé à part
   *  (`DamageFixture.guild`) ; buff MAX_HP § 16.2. */
  guildLevel?: number;
  /** Buff de TITRE « Premium Body » possédé — HORS z, capturé à part
   *  (`DamageFixture.premium`) ; +5 % PV § 16.2. */
  premiumHp?: boolean;
  /** QUIRKS du compte (nœud d'éveil → niveau, seuls les > 0 comptent) — HORS
   *  z (localStorage), capturés à part (`DamageFixture.quirks`). */
  quirks?: Record<string, number>;
  /** Résolution d'un preset de cible (`ti`/`si`) — sans lui, pas de cible. */
  resolvePreset?: (targetId: string, spawnIdx: number) => ResolvedPresetTarget | undefined;
  /** Résolution d'un équipement (slug UI → groupes d'options uniques des
   *  tables) — `attackerId` sert aux variantes PAR CLASSE (Briareos/Gorgon).
   *  Sans lui, l'équipement sélectionné est SIGNALÉ ignoré, jamais tu. */
  resolveGear?: (
    kind: 'weapon' | 'amulet' | 'talisman',
    slug: string,
    attackerId: string,
  ) => { groups: string[] } | undefined;
  /** Résolution d'une MAIN STAT de talisman (slug de `talismanMains` → buffId
   *  `BID_ITEM_STAT_OOPARTS_*` du palier 6★, tiré des pools réels par le
   *  wrapper). Sans lui, la saisie est SIGNALÉE ignorée, jamais tue. */
  resolveTalismanMain?: (slug: string) => { buffId: string } | undefined;
}

export interface ScenarioBuildResult {
  attacker?: AttackerBuildInput;
  target?: TargetBuildInput;
  /** Cibles touchées (z `n`, défaut 1) — à passer en
   *  `BuildReportOptions.targetsHit` (décompte § 7, branché 10/08/2026). */
  targetsHit?: number;
  /** Pans du scénario que le moteur v1 IGNORE (à afficher, jamais tus). */
  ignored: string[];
}

const clamp = (v: number, min: number, max: number): number => Math.min(Math.max(v, min), max);

/** `%` de PV saisi (string) → entier 0..100 ; absent, vidé ou invalide → `undefined` (100 au moteur). */
function parseHpPct(raw: string | undefined): number | undefined {
  // `Number('')` vaut 0 : un champ vidé se lirait « 0 % de PV ».
  if (raw === undefined || String(raw).trim() === '') return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? clamp(Math.round(n), 0, 100) : undefined;
}

/**
 * Un état `?z=` aux slugs de stat À JOUR : les liens et scénarios d'avant C27
 * portent l'ancien slug mécanique dans les clés de la fiche saisie (`v`,
 * `dmg_boost`) et dans les mains de talisman (`tm`, 3e colonne de `al`,
 * `critical_dmg_rate`…) — traduits ici (`currentStatSlug`), le reste tel quel.
 * Les deux lecteurs (`buildInputsFromZ`, `applyZ` de l'UI) passent par ici.
 */
export function upgradeUrlState(st: CalculatorUrlState): CalculatorUrlState {
  const out: CalculatorUrlState = { ...st };
  if (st.v && typeof st.v === 'object')
    out.v = Object.fromEntries(Object.entries(st.v).map(([k, v]) => [currentStatSlug(k), v]));
  if (typeof st.tm === 'string') out.tm = currentStatSlug(st.tm);
  if (Array.isArray(st.al))
    out.al = st.al.map((row) => {
      if (!Array.isArray(row) || typeof row[2] !== 'string') return row;
      const next = [...row] as typeof row;
      next[2] = currentStatSlug(row[2]);
      return next;
    });
  return out;
}

/** Croissance Chaos saisie (z `pg`/`pr`/`cm`/`gi`), revalidée. */
function chaosOf(st: CalculatorUrlState): ChaosGrowthInput | undefined {
  const giftLevel = (v: unknown): number =>
    typeof v === 'number' ? clamp(Math.round(v), 0, PERSONAL_GIFT_MAX) : 0;
  const [win, brk] = Array.isArray(st.pg) ? st.pg.map(giftLevel) : [0, 0];
  const prisms = (Array.isArray(st.pr) ? st.pr : [])
    .slice(0, PRISM_SLOTS)
    .map(parsePrismCode)
    .filter((p) => p !== undefined);
  const moduleId = moduleBuffId(st.cm);
  const ascension = (Array.isArray(st.ab15) ? st.ab15 : [])
    .slice(0, 2)
    .map(ascensionBuffId)
    .filter((id) => id !== undefined);
  if (!win && !brk && !prisms.length && !ascension.length && moduleId === undefined && st.gi !== 1)
    return undefined;
  return {
    ...(win || brk ? { personalGift: { win, break: brk } } : {}),
    ...(prisms.length ? { prisms } : {}),
    ...(moduleId !== undefined ? { moduleBuffId: moduleId } : {}),
    ...(ascension.length ? { ascensionBuffIds: ascension } : {}),
    ...(st.gi === 1 ? { infusion: true } : {}),
  };
}

/**
 * Buffs VISIBLES cochés sur l'attaquant (chips de `b` hors débuffs) : valeur
 * par défaut de « buffs de l'attaquant » (`ob`) et de « buffs de l'équipe »
 * (`ot`, qui comprend le lanceur). Les buffs que les chips ne couvrent pas
 * (chance de crit…) se corrigent à la main.
 */
export function checkedBuffCount(b: readonly unknown[] | undefined): number {
  return (b ?? []).filter((k) => {
    if (typeof k !== 'string' || k.startsWith('t_')) return false;
    const fx = FX_CATALOG[k];
    return fx != null && fx.debuff !== true;
  }).length;
}

/**
 * L'état `?z=` (décompressé) → entrées de `buildDamageReport`. Un champ
 * absent garde la valeur par défaut de l'UI (niveau 120, PV 100 %…) — les
 * deux consommateurs restent d'accord par construction.
 */
export function buildInputsFromZ(
  raw: CalculatorUrlState,
  opts: ScenarioBuildOptions = {},
): ScenarioBuildResult {
  const st = upgradeUrlState(raw);
  const ignored: string[] = [];
  const checked = checkedBuffCount(st.b);
  const ownBuffs = typeof st.ob === 'number' ? st.ob : checked;
  const teamBuffs = typeof st.ot === 'number' ? st.ot : checked;

  let attacker: AttackerBuildInput | undefined;
  if (st.a) {
    const skillLevels: AttackerBuildInput['skillLevels'] = {};
    for (const slot of ['S1', 'S2', 'S3', 'DA'] as const) {
      const v = st.k?.[slot];
      if (typeof v === 'number') skillLevels[slot] = v;
    }
    const sheet: Record<string, number> = {};
    for (const f of SHEET_FIELDS) {
      const raw = st.v?.[f.slug];
      if (raw !== undefined && raw !== '') sheet[f.slug] = parseStatInput(raw, f.percent);
    }
    const hpPct = parseHpPct(st.h);
    attacker = {
      id: st.a,
      level: clamp(st.lv ?? 120, 1, 120),
      // Index du palier de transcendance (absent = max, défaut UI) — le
      // moteur en dérive transStar pour le passif UNIQUE du kit.
      ...(typeof st.x === 'number' ? { transcendIndex: clamp(st.x, 0, 12) } : {}),
      // Niveau d'affinité 0..100 (`af`) : le moteur le compare au niveau
      // requis de chaque ligne de la chaîne du perso, comme le client.
      affinityLevel: clamp(st.af ?? 0, 0, 100),
      codexLevel: opts.codexLevel ?? 0,
      skillLevels,
      sheet,
      ...(hpPct !== undefined ? { hpPct } : {}),
      ...(st.b?.length ? { fx: st.b } : {}),
      ...(st.cs?.length
        ? { metConditions: st.cs.filter((x): x is string => typeof x === 'string') }
        : {}),
      // Compteurs § 9.1 côté attaquant — déclarés, bornés (0 = famille à 0).
      ...(ownBuffs > 0 ? { buffCount: clamp(ownBuffs, 0, 20) } : {}),
      ...(typeof st.od === 'number' && st.od > 0 ? { debuffCount: clamp(st.od, 0, 20) } : {}),
      ...(teamBuffs > 0 ? { teamBuffCount: clamp(teamBuffs, 0, 40) } : {}),
      ...(typeof st.fa === 'number' && st.fa > 0 ? { fallenAllies: clamp(st.fa, 0, 3) } : {}),
      ...(typeof st.kn === 'number' && st.kn > 0 ? { killCount: clamp(st.kn, 0, 99) } : {}),
      ...(st.fm === 1 ? { transformed: true } : {}),
      ...(opts.guildLevel ? { guildLevel: clamp(opts.guildLevel, 0, 10) } : {}),
      ...(opts.premiumHp ? { premiumHp: true } : {}),
      ...(opts.quirks && Object.keys(opts.quirks).length ? { quirks: opts.quirks } : {}),
    };
    // Équipement § 15 (canal 2 — buffs) : slugs UI → groupes des tables via
    // le resolver de l'appelant ; un slug non résolu est SIGNALÉ, jamais tu.
    const gear: NonNullable<AttackerBuildInput['gear']> = {};
    const unique = (kind: 'weapon' | 'amulet', slug: string, tier: number | undefined): void => {
      const r = opts.resolveGear?.(kind, slug, st.a as string);
      if (r?.groups.length) {
        gear[kind] = { groups: r.groups, tier: clamp(tier ?? 0, 0, 4) };
      } else ignored.push(`${kind === 'weapon' ? 'arme' : 'accessoire'} ${slug} — non résolue`);
    };
    if (st.w) unique('weapon', st.w, st.y);
    if (st.m) unique('amulet', st.m, st.q);
    if (st.s?.length) {
      // 1 set choisi = 4 pièces (2P + 4P), 2 sets = 2P chacun (convention UI).
      const pieces = st.s.length === 1 ? 4 : 2;
      gear.sets = st.s.map(([groupId, tier]) => ({
        groupId: String(groupId),
        enchanted: tier === 1,
        pieces,
      }));
    }
    if (st.t) {
      const r = opts.resolveGear?.('talisman', 'rogues-charm', st.a);
      if (r?.groups.length) gear.roguesCharm = { groups: r.groups };
      else ignored.push('Rogue’s Charm — non résolu');
    }
    // Main stat du talisman du PORTEUR — buff d'équipe § 15 (doctrine fiche
    // côté porteur, cf. gear.ts) ; slug non résolu SIGNALÉ, jamais tu.
    const talismanMainOf = (
      slug: string,
      lv: number | undefined,
    ): { buffId: string; enchant: number } | undefined => {
      const r = opts.resolveTalismanMain?.(slug);
      if (!r) {
        ignored.push(`main de talisman ${slug} — non résolue`);
        return undefined;
      }
      return { buffId: r.buffId, enchant: clamp(lv ?? 10, 0, 10) };
    };
    if (st.tm) {
      const t = talismanMainOf(st.tm, st.tml);
      if (t) gear.talismanMain = t;
    }
    // EE : porté par défaut (`eo: 0` = absent), enchant par défaut +10.
    if (st.eo !== 0) gear.ee = { enchant: clamp(st.e ?? 10, 0, 10) };
    if (Object.keys(gear).length) attacker.gear = gear;
    const chaos = chaosOf(st);
    if (chaos) attacker.chaos = chaos;
    // ALLIÉS déclarés → passifs d'équipe (kit + EE + talisman + arme +
    // accessoire, mode allié de resolveGearPassives — 24/08/2026 : la main
    // de talisman est un buff d'équipe, le sondage du 23/08 était mal cadré).
    if (st.al?.length) {
      const allies: AllyBuildInput[] = [];
      for (const row of st.al) {
        const [id, tx, tal, tlv, eo, ep, w, wy, m, mq] = row;
        if (!id) continue;
        const alUnique = (
          kind: 'weapon' | 'amulet',
          slug: unknown,
          tier: unknown,
        ): { groups: string[]; tier: number } | undefined => {
          if (typeof slug !== 'string' || !slug) return undefined;
          const r = opts.resolveGear?.(kind, slug, id);
          if (!r?.groups.length) {
            ignored.push(
              `${kind === 'weapon' ? 'arme' : 'accessoire'} d’allié ${slug} — non résolue`,
            );
            return undefined;
          }
          return { groups: r.groups, tier: clamp(typeof tier === 'number' ? tier : 0, 0, 4) };
        };
        const talisman = typeof tal === 'string' && tal ? talismanMainOf(tal, tlv) : undefined;
        const weapon = alUnique('weapon', w, wy);
        const amulet = alUnique('amulet', m, mq);
        allies.push({
          id,
          ...(typeof tx === 'number' ? { transcendIndex: tx } : {}),
          ...(eo === 1 ? { ee: { enchant: ep === 1 ? 10 : 0 } } : {}),
          ...(talisman ? { talisman } : {}),
          ...(weapon ? { weapon } : {}),
          ...(amulet ? { amulet } : {}),
        });
      }
      if (allies.length) attacker.allies = allies;
    }
    // Stacks déclarés des procs dynamiques — kit/EE/quirks de l'ATTAQUANT
    // comme de ses alliés (bornés côté moteur au StackCount de la ligne —
    // ici, garde de saisie seulement).
    if (st.ab?.length) {
      const stacks: Record<string, number> = {};
      for (const [buffId, n] of st.ab) {
        if (typeof buffId !== 'string' || !buffId || typeof n !== 'number' || n < 1) continue;
        stacks[buffId] = clamp(Math.round(n), 1, 99);
      }
      if (Object.keys(stacks).length) attacker.buffStacks = stacks;
    }
  }

  let target: TargetBuildInput | undefined;
  const tgtHpPct = parseHpPct(st.th);
  const tgtCommon = {
    ...(tgtHpPct !== undefined ? { hpPct: tgtHpPct } : {}),
    ...(st.d?.length ? { fx: st.d } : {}),
    ...(st.bk === 1 ? { broken: true } : {}),
    ...(st.en === 1 ? { enraged: true } : {}),
    // Compteurs § 9.1 côté cible (ex. Eris 2000117_2_4 : +20 % par débuff).
    ...(typeof st.db === 'number' && st.db > 0 ? { buffCount: clamp(st.db, 0, 20) } : {}),
    ...(typeof st.pn === 'number' && st.pn > 0 ? { punishments: clamp(st.pn, 0, 20) } : {}),
    ...(typeof st.dd === 'number' && st.dd > 0 ? { debuffCount: clamp(st.dd, 0, 20) } : {}),
  };
  if (st.g) {
    // Cible MANUELLE : élément requis, stats saisies (percent → ‰) — des
    // stats EFFECTIVES : ni passif de fiche ni quirks « boss » ajoutés.
    if (st.te) {
      const stats: TargetBuildInput['stats'] = {};
      for (const f of TARGET_FIELDS) {
        const raw = st.tv?.[f.key];
        if (raw !== undefined && raw !== '') stats[f.key] = parseStatInput(raw, f.percent);
      }
      target = {
        element: st.te,
        stats,
        boss: st.tb === 1,
        // Coches manuelles : le mode du contenu est INCONNU — activations
        // explicites, une par buff (leurs listes de modes diffèrent § 16.2).
        ...(st.gb === 1 ? { guildBuffOn: true } : {}),
        ...(st.pb === 1 ? { titleBuffOn: true } : {}),
        ...tgtCommon,
      };
    }
  } else if (st.ti && opts.resolvePreset) {
    // Preset : stats de fiche au spawn et passif de fiche, résolus par
    // l'appelant — les presets sont TOUS des boss pour les conditions « vs
    // boss » (décision produit), les quirks « boss » suivent le TYPE du
    // monstre ; le MODE porte l'éligibilité du buff de guilde (§ 16.2).
    const resolved = opts.resolvePreset(st.ti, st.si ?? 0);
    const exBuff = pickExBuff(resolved?.exBuffs, typeof st.xb === 'string' ? st.xb : undefined);
    const geas = pickGeas(resolved?.geas, st.gs);
    const rankOptions = [
      ...(resolved?.rankOptions ?? []),
      ...pickDrawnBuffs(resolved?.drawnBuffs, st.rb),
    ];
    if (resolved)
      target = {
        element: resolved.element,
        stats: resolved.stats,
        boss: true,
        ...(resolved.mode !== undefined ? { mode: resolved.mode } : {}),
        ...(resolved.monsterId !== undefined ? { monsterId: resolved.monsterId } : {}),
        ...(resolved.premium ? { premium: resolved.premium } : {}),
        ...(resolved.quirkBoss ? { quirkBoss: true } : {}),
        ...(rankOptions.length ? { rankOptions } : {}),
        ...(exBuff !== undefined ? { exBuff } : {}),
        ...(geas ? { geas } : {}),
        ...tgtCommon,
      };
  }

  return {
    attacker,
    target,
    ...(typeof st.n === 'number' ? { targetsHit: clamp(st.n, 1, MAX_USER_TEAM_MEMBER) } : {}),
    ignored,
  };
}

// ── Aplat du rapport (capture et rejeu parlent LA même clé) ─────────────────

export interface ObservedLine {
  /** `S1`/`S2`/`S3`/`DA` (Dual Attack), burst en suffixe (`S2b1`), état non-base en `#chaîne` ;
   *  DoT en `dot:<buffId>` (le tick § 11, branche `normal` par convention). */
  slot: string;
  branch: DamageBranch;
  damage: number;
}

/**
 * Toutes les lignes observables d'un rapport : la capture les pré-remplit
 * (calculés à corriger avec les valeurs EN JEU), le test des fixtures y
 * retrouve le calculé d'un `observed` par (slot, branch).
 */
export function flattenReport(result: DamageReportResult): ObservedLine[] {
  const out: ObservedLine[] = [];
  for (const s of result.slots) {
    const key = `${s.slot}${s.burst !== undefined ? `b${s.burst}` : ''}`;
    for (const state of s.report.states) {
      const slot = s.report.states.length > 1 ? `${key}#${state.chain}` : key;
      for (const b of state.branches) {
        out.push({ slot, branch: b.branch, damage: b.totalDamage });
      }
    }
  }
  // Lignes DoT (§ 11) : mêmes DoT DISTINCTS que le pied de la table Résultat
  // (dédup `distinctDots`), clé `dot:<buffId>` — un tick n'a pas de branche,
  // `normal` par convention. Saisie/dépannage comme les hits (Sevih
  // 22/08/2026 : « si y'en a un qui merde on peux pas le dépanner »).
  for (const d of distinctDots(result.slots)) {
    out.push({ slot: `dot:${d.buffId}`, branch: 'normal', damage: d.damagePerTick });
  }
  return out;
}
