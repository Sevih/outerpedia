/**
 * Extracteur DAMAGE #1b — CLIPS D'ANIMATION : pour chaque skill, les
 * VARIANTES de lancer (un clip chacune) et leurs events de hit.
 *
 * Pourquoi : le § 8.1 de la spec (docs/specs/damage-formula.md) calcule le
 * facteur total d'un skill en scannant les AnimationEvents du CLIP courant —
 * pas les tables. Un `ReceiveMaxDamage` (et son rattrapage § 8.3) existe PAR
 * CLIP : un clip peut rejouer un templet (S1 de Caren : 300 ‰ ×2) ou mêler
 * les chaînes de plusieurs états (S3 de Francesca : 800 ‰ + 200 ‰ dans le
 * même clip, UNE cascade), et une frappe additionnelle enchaînée après le
 * clip de base fait SA propre cascade (S2 de Francesca : 700 ‰ puis 300 ‰).
 *
 * La liaison skill → clips est de la DONNÉE, pas une convention
 * (docs/specs/damage-clips-joues.md § 1) :
 *  - `CharacterSkillTemplet.TriggerName` liste des VARIANTES choisies par
 *    leur INDEX au lancer (`CCharacterBattle.GetUseTriggerName`) : l'index 0
 *    par défaut ; l'index 1 sous un buff `BT_SECOND_TRIGGER` du kit (Demiurge
 *    Astei, Ember, Ais, Gnosis Dahlia) ; chez Ame (2000065) l'index 1 sous
 *    `BT_2000065_A`, l'index 2 sous `BT_2000065_B`. `TriggerNameSkip[i]`
 *    remplace l'index i quand l'animation est passée (état SKIP) ;
 *  - l'index 1 d'un kit à `BT_ADDITIVE_ATTACK_ON_EVENT` n'est PAS une
 *    variante : c'est la SUITE additionnelle, enchaînée par l'AnimationEvent
 *    `EventAdditiveAttack` du clip de base quand la condition du buff passe
 *    (Francesca, Parti, Sterope et ses bursts, Poolside Regina, Luna) —
 *    sans cet event dans le clip de base, pas de suite ;
 *  - `anim-events.json` (extract-anim-events.py) porte, par personnage, le
 *    mapping trigger → clips du controller de combat, la séquence des
 *    `EventAttackStart` de chaque clip et ses `EventAdditiveAttack` ;
 *  - l'animator scanné est celui du PERSO QUI PORTE le skill, par son
 *    `ModelID` (`CharacterTemplet`) : `CFormula.CalcDamage` lit l'animator de
 *    l'ATTAQUANT (spec § 8.1). La jointure `SkillID` de
 *    `CharacterDamageTemplet` rattache aussi à un skill des templets d'AUTRES
 *    persos (2700019, 2700070, 2000088, 2000071, 2000062… — elle ne sert
 *    qu'au simulateur, `CCharacterBattle.SkillSimulation`) : un hit au
 *    templet préfixé d'un autre perso ET absent des clips du porteur sort des
 *    états du skill (`carrierTemplets`, appliqué par characters.ts). Un clip
 *    sans event extrait ne prouve rien : un hit du porteur lui-même reste,
 *    au fallback § 12.4 s'il le faut. Avant le 17/10/2026, l'animator était
 *    déduit du préfixe du PREMIER templet : le S1 d'Akari était résolu sur
 *    celui de Drakhan (revue R15) ;
 *  - un clip atteint par un index du skill — l'index 0 compris — lui
 *    APPARTIENT, même quand ses templets sont rattachés par `SkillID` à un
 *    autre skill (Poolside Regina S2 → 8505/8506, Dahlia S1 → 9002, Ame S3 →
 *    6505 : les clips font foi, R15) ; seul un clip fait de templets COMMUNS
 *    (sans `SkillID` : `Skip_Finish_<Élément>`, `DT_*`) n'appartient à aucun
 *    skill ;
 *  - clip de base ÉTRANGER à la jointure (lot F30, 20/10/2026) : sous burst,
 *    `UseSkill` pose `UsingSkill = GetCurrentSkill()`, le burst lui-même, et
 *    `GetUseTriggerName` lit l'index 0 de SON `TriggerName` (un
 *    `BT_SECOND_TRIGGER` à `CallerSkillType` SKT_FIRST n'y passe pas
 *    `CheckAvailable`). 16 bursts et skills (1210, 3019-3021, 4819-4821,
 *    5221, 5919-5920, 9019-9021, 9319-9320, 10721) y jouent un clip qui ne
 *    porte AUCUN templet que `SkillID` leur rattache : celui du skill
 *    d'entrée du burst ou de sa variante renforcée (`Burst1` de H. Dianne →
 *    `2000093_Skill_2_Burst`, 5 × 200 ‰ de `2000093_Skill_2_1`, quand la
 *    jointure sert 4 × 250 ‰ de `2000093_Skill_1_1`, le S1). La jointure ne
 *    sert qu'au simulateur (`SkillSimulation`) : fausse au combat pour ces
 *    skills, elle cède la place aux templets de leurs clips
 *    (`clipHitTemplets`, appliqué par characters.ts) — sans quoi sa chaîne
 *    garderait, à côté de la variante, un repli § 12.4 fantôme (la fixture
 *    de H. Dianne S2b1 rougissait ainsi sous F29 : deux lignes, plus de clé
 *    `S2b1`, alors que le clip rend les 6 356 mesurés) ;
 *  - clip de base PROPRE (lot A76, 21/10/2026) : même règle quand le clip
 *    de l'index 0 joue la jointure. Une chaîne que `SkillID` rattache au
 *    skill mais qu'AUCUN de ses clips ne joue (base, autres index, skip,
 *    suite) n'est jouée qu'au simulateur : elle sort des hits
 *    (`unplayedChains`, appliqué par characters.ts) au lieu de garder un
 *    repli § 12.4 fantôme à côté des variantes. 13 skills au 21/10
 *    (1205, 1206, 1209, 2201, 4021, 6501, 6505, 7601, 8505, 8506,
 *    9419-9421 — Valentine 1205 : `Skill5` joue `2000012_Skill_4_1`, la
 *    jointure y ajoute `2000012_Skill_5`, que joue le clip de 1206) ;
 *  - animation passée au clip COMMUN (28/12/2026, mesuré sur Ame) : le clip
 *    skip fait de templets communs (`Skip_Finish_<Élément>`, 1 000 ‰) est
 *    joué comme un autre. Il est servi (`-skip`) quand son total s'écarte
 *    d'au moins 1 % de celui de l'animation complète, tu sinon (il ne
 *    dirait rien de plus). S3 d'Ame sous Ume Ichirin : 1 200 ‰ regardé
 *    (278 134), 1 000 ‰ passé (231 778). Le client ne remplace que
 *    `Test_Skip_Finish` par `2000065_SKIP_A`/`_B` (`CBattleManager`), que
 *    plus aucun clip ne joue : ces deux lignes de la jointure ne sont jamais
 *    jouées, les hits du skill sont ceux de ses clips (6503 n'a pas de clip
 *    de base, `Skill3` n'existe pas dans son animator) ;
 *  - un clip sert plusieurs skills (lot A81, 25/10/2026) : clip de base
 *    propre, un templet que ses clips jouent mais que `SkillID` rattache à
 *    d'AUTRES skills seulement entre dans ses hits (`sharedTemplets`,
 *    appliqué par characters.ts) — le clip `2000012_Skill_6` de Valentine
 *    1206 joue `2000012_Skill_5_1` (300 ‰, rattaché à 1205/1209) avant
 *    `_5_2` : ses lignes de détail le montrent, le total (events du clip)
 *    ne change pas ;
 *  - skill SANS jointure (lot A82, 25/10/2026 : bursts, backups, strikes,
 *    kits de fusionnés) : il n'a que ses clips, la règle du clip de base
 *    étranger s'applique d'elle-même — ses hits sont les templets que jouent
 *    ses clips (`clipHitTemplets`), dans l'ordre des events, rattachés à un
 *    autre skill ou non. Les bursts 6519-6521 d'Ame jouent `Burst1` →
 *    `2000065_Skill_1_Burst`, templets du S1 puis `2000065_Skill_1_5_B`
 *    (1 100 ‰, le coup final). Sans clip de base (passif sans trigger, clip
 *    sans event extrait), rien ne sort : `hitsUnresolved`.
 *
 * Suite additionnelle, condition : comptée PAR DÉFAUT (`selfMet`) seulement
 * quand le clip de base pose LUI-MÊME la condition du buff additif — dérivé
 * des tables : un buff du skill créé sur `DAMAGE` par un templet du clip de
 * base (`BuffTemplet.CallerDamageID`), dont le `ToolTipID` est membre du
 * groupe `ToolTipGroupTemplet` de la condition `*_HAS_BUFF` du buff additif
 * (§ 1.4). Francesca S2 : `2000015_Skill_2_1` crée le Saignement
 * `2000015_2_1` (tooltip 3), condition de `2000015_2_2` = groupe 3 → comptée
 * (mesures du 22/08/2026 : cascade(700) + cascade(300) exactes). Sinon la
 * suite est DÉCLARÉE : le calculateur la compte quand un de ses `buffIds`
 * est déclaré rempli (`metConditions`, z `cs`). characters.ts garde le
 * résultat (Francesca seule `selfMet`).
 *
 * JAMAIS de devinette — une chaîne est listée `clipsUnresolvedChains` (et le
 * moteur retombe sur l'heuristique § 12.4) quand :
 *  - un trigger du skill mène à PLUSIEURS clips à events (états alternatifs) ;
 *  - un clip retenu contient un templet absent de `CharacterDamageTemplet`
 *    (somme du clip incalculable) ;
 *  - sans clip de base, une partie seulement des templets de la chaîne
 *    apparaît dans les clips ;
 *  - un kit qui porte les DEUX types sur le même skill, ou une suite sans
 *    `EventAdditiveAttack` dans le clip de base — chacun avec un
 *    `console.warn` nommé.
 *
 * Tranché par le client le 28/12/2026 :
 *  - le clip de base fait foi même quand il ne joue qu'une PARTIE de la chaîne.
 *    `CFormula.CalcDamage` ne somme que les `EventAttackStart` du clip joué, et
 *    un coup ne part que de là, du clip enchaîné ou d'un effet (ci-dessous) :
 *    un templet que rien ne joue ne frappe pas, il sort des hits
 *    (`unplayedTemplets`). Bursts 1 et 2 d'Aer : le clip du burst ne joue pas
 *    `2000055_Skill_2_1`, qui n'est que dans celui du S2 ;
 *  - l'animator peut enchaîner DE LUI-MÊME un second clip à coups (`next`
 *    d'anim-events.json : bursts de K, S1 de Lisha Core Fusion, S1 d'Ame sous A
 *    ou B). Son premier coup tombe après le fondu : il est scanné à part, sa
 *    propre cascade. Servi comme une suite toujours comptée (`additive` sans
 *    buff, `selfMet`) ;
 *  - un index ≥ 1 qu'aucun buff du kit ne choisit n'est jamais joué
 *    (`GetUseTriggerName`, `EventAdditiveAttack`) : il est ignoré (Vera S1) ;
 *  - un EFFET VISUEL peut porter le coup (`CEffect.m_strDamageEffectTempletID`,
 *    `effects` d'anim-events.json) : Lisha, Lily, Laine, Cindy. Le client ne le
 *    compte pas dans la somme du clip, chaque coup se calcule à part ; ici il
 *    entre dans la cascade du clip, l'écart n'est que d'arrondi. Un effet au
 *    templet absent de la table ne frappe pas (`CEffect` sort en erreur).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadTable, num, splitCsv } from '../lib/tables';

/** Un event `EventAttackStart` du clip, facteur résolu GLOBALEMENT (le
 *  templet peut appartenir à un autre skill — le binaire somme tout le clip). */
export interface DamageClipEvent {
  /** ID brut du damage templet (partie avant la virgule du `data`). */
  id: string;
  /** DamageFactor du templet (‰ du facteur total). */
  factor: number;
  /** Occurrences § 8.1 : `MaxHitCount == 0 ? 1 : MaxHitCount`. */
  count: number;
}

/** Un clip joué par le skill : séquence d'events dans l'ordre du temps. */
export interface DamageSkillClip {
  name: string;
  events: DamageClipEvent[];
}

/** Buffs du kit qui CHOISISSENT un index ≥ 1 (spec damage-clips-joues § 1.1). */
export type DamageClipGateType = 'BT_SECOND_TRIGGER' | 'BT_2000065_A' | 'BT_2000065_B';

/**
 * Une VARIANTE de lancer du skill (spec damage-clips-joues § 5.2) — une
 * ligne du rapport : le clip de l'index retenu (une cascade § 8.2 + § 8.3),
 * plus la suite additionnelle (sa propre cascade) quand sa condition passe.
 */
export interface DamageClipVariant {
  /** `base` (index 0), `second` (1), `third` (2) ; suffixe `-skip` pour l'état passé. */
  key: string;
  trigger: string;
  /** Buff du kit qui choisit cet index — absent pour la base. */
  gate?: { type: DamageClipGateType; buffIds: string[] };
  /** Le clip joué (une cascade). */
  clip: DamageSkillClip;
  /**
   * Suite par `EventAdditiveAttack` : jouée si un des buffs
   * `BT_ADDITIVE_ATTACK_ON_EVENT` passe, sa propre cascade. `selfMet` : le
   * clip de base pose lui-même la condition (cf. l'en-tête) — comptée par
   * défaut ; sinon comptée seulement quand déclarée (`metConditions`).
   * `buffIds` vide : clip enchaîné par l'animator, sans condition.
   */
  additive?: { clip: DamageSkillClip; buffIds: string[]; selfMet?: true };
}

/** Résultat de l'affectation pour UN skill. */
export interface SkillClipsResult {
  /** Variantes du skill, dans l'ordre des index (base, base-skip, second…). */
  variants?: DamageClipVariant[];
  /** Chaînes dont l'affectation n'est pas résolue (cf. en-tête) — le moteur
   *  retombe sur l'heuristique § 12.4 pour ces états. */
  clipsUnresolvedChains?: string[];
  /** Clip de base ÉTRANGER à la jointure `SkillID`, ou jointure vide (A82,
   *  cf. l'en-tête) : les templets joués par les clips du skill, dans
   *  l'ordre des events — characters.ts en refait les hits du skill (pas un
   *  champ de `characters.json`). */
  clipHitTemplets?: string[];
  /** Clip de base PROPRE (cf. l'en-tête) : chaînes de la jointure qu'aucun
   *  clip du skill ne joue — characters.ts les retire des hits (pas un champ
   *  de `characters.json`). */
  unplayedChains?: string[];
  /** Clip de base : templets d'une chaîne jouée en partie que rien ne joue —
   *  characters.ts les retire des hits (pas un champ de `characters.json`). */
  unplayedTemplets?: string[];
  /** Clip de base PROPRE (cf. l'en-tête) : templets joués par ses clips que
   *  la jointure rattache à d'autres skills seulement — characters.ts les
   *  ajoute aux hits (pas un champ de `characters.json`). */
  sharedTemplets?: string[];
}

const EVENTS_PATH = resolve('datagen/damage/anim-events.json');

/** Ame : `OriginalCharacterID` 2000065 dans le client (`GetUseTriggerName`
 *  lit A → index 1, B → index 2 pour son S1 et son S3). */
export const AME_CHARACTER_ID = '2000065';

const ADDITIVE_TYPE = 'BT_ADDITIVE_ATTACK_ON_EVENT';
const SECOND_TRIGGER_TYPE = 'BT_SECOND_TRIGGER';

interface CharAnimEntry {
  clips: Record<string, string[]>;
  triggers: Record<string, string[]>;
  /** `EventAdditiveAttack` par clip (instant en s, nombre d'EventAttackStart
   *  avant lui) — porté par anim-events.json depuis le 19/10/2026 (B64). */
  additive?: Record<string, { time: number; after: number }[]>;
  /** Coups portés par un effet visuel, par clip (`after` : idem). */
  effects?: Record<string, { id: string; after: number }[]>;
  /** Clip à coups enchaîné par l'animator, sans condition. */
  next?: Record<string, string>;
}

/** Ligne de `BuffTemplet` (niveau 1) — ce que le classement des index lit. */
export interface ClipKitBuff {
  type: string;
  /** `CallerSkillType` découpé — vide = tout skill (`SKT_ALL` ou absent). */
  callers: string[];
  /** `BuffCreateType` (`PASSIVE`, `DAMAGE`, `SKILL_START`…). */
  createType: string;
  /** `CallerDamageID` découpé — templets qui créent le buff sur `DAMAGE`. */
  callerDamageIds: string[];
  targetType: string;
  conditionType?: string;
  conditionValue?: string;
  tooltipId?: string;
}

/** Index construit une fois par build. */
export interface ClipIndex {
  chars: Map<string, CharAnimEntry>;
  /** Facteur/occurrences par templet (TOUTE la table, lignes sans SkillID
   *  incluses) ; `owned` = rattaché à au moins un skill (`SkillID` non vide). */
  templet: Map<string, { factor: number; count: number; owned: boolean }>;
  /** `BuffTemplet` par BuffID (première ligne) — classement des index. */
  buffs: Map<string, ClipKitBuff>;
  /** `ToolTipGroupTemplet` : groupe → ids de tooltip membres (conditions `*_HAS_BUFF`). */
  tooltipGroups: Map<string, string[]>;
}

/** Ordre ordinal — la sortie est canonique et committée (cf. characters.ts). */
const ord = (x: string, y: string): number => (x < y ? -1 : x > y ? 1 : 0);

export function buildClipIndex(): ClipIndex {
  const raw = JSON.parse(readFileSync(EVENTS_PATH, 'utf8')) as Record<string, CharAnimEntry>;
  const templet = new Map<string, { factor: number; count: number; owned: boolean }>();
  for (const d of loadTable('CharacterDamageTemplet')) {
    const max = num(d.MaxHitCount);
    templet.set(d.ID, {
      factor: num(d.DamageFactor),
      count: max > 0 ? max : 1,
      owned: splitCsv(d.SkillID).length > 0,
    });
  }
  const buffs = new Map<string, ClipKitBuff>();
  for (const b of loadTable('BuffTemplet')) {
    if (buffs.has(b.BuffID)) continue;
    const callers = splitCsv(b.CallerSkillType).filter((c) => c !== 'SKT_ALL');
    buffs.set(b.BuffID, {
      type: b.Type ?? '',
      callers,
      createType: b.BuffCreateType ?? '',
      callerDamageIds: splitCsv(b.CallerDamageID),
      targetType: b.TargetType ?? '',
      ...(b.BuffConditionType && b.BuffConditionType !== 'NONE'
        ? { conditionType: b.BuffConditionType }
        : {}),
      ...(b.BuffConditionValue ? { conditionValue: b.BuffConditionValue } : {}),
      ...(b.ToolTipID ? { tooltipId: b.ToolTipID } : {}),
    });
  }
  const tooltipGroups = new Map<string, string[]>();
  for (const g of loadTable('ToolTipGroupTemplet'))
    tooltipGroups.set(g.ID, splitCsv(g.ToolTipMember));
  return { chars: new Map(Object.entries(raw)), templet, buffs, tooltipGroups };
}

/**
 * Tous les templets joués par un clip de l'animator `modelId` (vide quand le
 * perso n'a pas d'entrée dans anim-events.json).
 */
export function carrierTemplets(index: ClipIndex, modelId: string): Set<string> {
  const out = new Set<string>();
  const entry = index.chars.get(modelId);
  for (const seq of Object.values(entry?.clips ?? {}))
    for (const e of seq) {
      const id = e.split(',')[0].trim();
      if (id) out.add(id);
    }
  for (const list of Object.values(entry?.effects ?? {})) for (const e of list) out.add(e.id);
  return out;
}

/** Templets joués par un clip, dans l'ordre du temps : ses `EventAttackStart`,
 *  et les effets qui frappent (au templet connu de la table). */
function clipTemplets(index: ClipIndex, entry: CharAnimEntry, name: string): string[] {
  const starts = (entry.clips[name] ?? []).map((e) => e.split(',')[0].trim()).filter(Boolean);
  const effects = (entry.effects?.[name] ?? []).filter((e) => index.templet.has(e.id));
  const at = (n: number): string[] => effects.filter((e) => e.after === n).map((e) => e.id);
  return [...starts.flatMap((id, i) => [...at(i), id]), ...at(starts.length)];
}

/** Le perso qui PORTE le skill : son id, son animator, son origine de fusion. */
export interface ClipCarrier {
  id: string;
  /** `ModelID` — clé de anim-events.json. */
  model: string;
  /** `CharacterFusionTemplet.CharacterID` d'un fusionné — l'identité du client. */
  originId?: string;
}

/** Le skill à résoudre : colonnes du `CharacterSkillTemplet` et buffs de ses niveaux. */
export interface ClipSkill {
  id: string;
  /** `SkillType` (`SKT_*`) — croisé avec `CallerSkillType` des buffs du kit. */
  type: string;
  triggerCsv?: string;
  triggerSkipCsv?: string;
  /** `BuffID` de tous ses niveaux (dédoublonnés) — la preuve `selfMet` s'y lit. */
  buffIds: string[];
}

/** Écart relatif à partir duquel une animation passée au clip commun est servie. */
const COMMON_SKIP_MIN_GAP = 0.01;

const VARIANT_KEYS = ['base', 'second', 'third'] as const;

/**
 * Résout les variantes d'un skill depuis ses triggers d'animator, le kit de
 * son porteur et ses hits (cf. l'en-tête). `kitBuffIds` = `BuffID` des
 * niveaux de TOUS les skills du porteur : le buff qui choisit l'index 1 du
 * burst 1 de Sterope vit sur son S1.
 */
export function resolveSkillClips(
  index: ClipIndex,
  carrier: ClipCarrier,
  skill: ClipSkill,
  kitBuffIds: Iterable<string>,
  hits: { id: string; chain: string }[],
): SkillClipsResult {
  // Sans jointure (`hits` vide), le skill n'a que ses clips : la règle du
  // clip de base étranger s'applique d'elle-même (lot A82, cf. l'en-tête).
  const entry = index.chars.get(carrier.model);
  if (!entry) return {};

  const chains = new Map<string, Set<string>>();
  const chainOfId = new Map<string, string>();
  for (const h of hits) {
    const c = chains.get(h.chain);
    if (c) c.add(h.id);
    else chains.set(h.chain, new Set([h.id]));
    chainOfId.set(h.id, h.chain);
  }
  const unresolved = new Set<string>();
  const flagChainsOf = (templetIds: string[]): void => {
    for (const [chain, ids] of chains)
      if (templetIds.some((t) => ids.has(t))) unresolved.add(chain);
  };
  const flagClip = (clip: DamageSkillClip | undefined): void => {
    if (clip) flagChainsOf(clip.events.map((e) => e.id));
  };
  const warn = (msg: string): void => {
    console.warn(`damage/clips: skill ${skill.id} (${carrier.id}) — ${msg}`);
  };

  // Le clip à events d'un trigger : aucun (undefined), un, ou plusieurs
  // (états alternatifs : on ne choisit pas, chaînes marquées). Le clip d'un
  // index du skill lui appartient sans condition de templet (cf. l'en-tête).
  const clipOf = (trigger: string): DamageSkillClip | undefined => {
    const withEvents = (entry.triggers[trigger] ?? []).filter(
      (n) => clipTemplets(index, entry, n).length,
    );
    if (withEvents.length > 1) {
      flagChainsOf(withEvents.flatMap((n) => clipTemplets(index, entry, n)));
      return undefined;
    }
    return withEvents.length ? clipNamed(withEvents[0]) : undefined;
  };
  const clipNamed = (name: string, common = false): DamageSkillClip | undefined => {
    const seq = clipTemplets(index, entry, name);
    // Un templet hors table rend le clip incalculable.
    if (seq.some((t) => !index.templet.has(t))) {
      flagChainsOf(seq);
      return undefined;
    }
    // Templets COMMUNS seulement (sans SkillID) : à aucun skill, sauf
    // l'animation passée que l'appelant demande (`common`).
    if (!common && !seq.some((t) => index.templet.get(t)!.owned)) return undefined;
    return {
      name,
      events: seq.map((tid) => {
        const t = index.templet.get(tid)!;
        return { id: tid, factor: t.factor, count: t.count };
      }),
    };
  };

  /** Clip skip de templets communs, quand il change le total de `full`. */
  const commonSkipOf = (trigger: string, full: DamageSkillClip): DamageSkillClip | undefined => {
    const names = (entry.triggers[trigger] ?? []).filter(
      (n) => clipTemplets(index, entry, n).length,
    );
    const clip = names.length === 1 ? clipNamed(names[0], true) : undefined;
    const total = (c: DamageSkillClip): number =>
      c.events.reduce((sum, e) => sum + e.factor * e.count, 0);
    if (!clip || !total(clip)) return undefined;
    return Math.abs(total(clip) - total(full)) >= total(full) * COMMON_SKIP_MIN_GAP
      ? clip
      : undefined;
  };

  // Buffs du kit d'un type donné qui visent ce skill (`CallerSkillType`).
  const kit = [...new Set(kitBuffIds)].sort(ord);
  const kitOf = (type: string, byCaller: boolean): string[] =>
    kit.filter((id) => {
      const b = index.buffs.get(id);
      return b?.type === type && (!byCaller || !b.callers.length || b.callers.includes(skill.type));
    });
  const isAme = carrier.id === AME_CHARACTER_ID || carrier.originId === AME_CHARACTER_ID;

  // `selfMet` : le clip de base pose lui-même la condition d'un buff additif
  // (cf. l'en-tête). Conditions lues : `TARGET_HAS_BUFF` (buff créé sur
  // l'ennemi) et `OWNER_HAS_BUFF` (sur le lanceur) ; les autres (`TARGET_IS_BOSS`,
  // `*_HAS_NOT_BUFF`) ne se posent pas par un hit.
  const selfMet = (base: DamageSkillClip, additiveIds: string[]): boolean => {
    const baseTemplets = new Set(base.events.map((e) => e.id));
    for (const aid of additiveIds) {
      const a = index.buffs.get(aid);
      if (!a?.conditionType || a.conditionValue === undefined) continue;
      const onTarget = a.conditionType === 'TARGET_HAS_BUFF';
      if (!onTarget && a.conditionType !== 'OWNER_HAS_BUFF') continue;
      const members = index.tooltipGroups.get(a.conditionValue) ?? [a.conditionValue];
      for (const bid of skill.buffIds) {
        const b = index.buffs.get(bid);
        if (!b || b.createType !== 'DAMAGE' || b.tooltipId === undefined) continue;
        if (!b.callerDamageIds.some((d) => baseTemplets.has(d))) continue;
        if (!members.includes(b.tooltipId)) continue;
        const side = onTarget ? b.targetType.startsWith('ENEMY') : b.targetType === 'ME';
        if (side) return true;
      }
    }
    return false;
  };

  const triggers = splitCsv(skill.triggerCsv ?? '');
  const skips = splitCsv(skill.triggerSkipCsv ?? '');
  const variants: DamageClipVariant[] = [];
  // Un index ≥ 1 qu'aucun buff du kit ne choisit n'est jamais joué : son clip
  // n'est même pas lu (celui de Vera S1 porte des templets hors table).
  const chosen = (i: number): boolean =>
    i === 0 ||
    isAme ||
    (i === 1 &&
      (kitOf(SECOND_TRIGGER_TYPE, true).length > 0 || kitOf(ADDITIVE_TYPE, true).length > 0));
  for (let i = 0; i < triggers.length; i++) {
    if (!chosen(i)) continue;
    const trigger = triggers[i];
    const clip = clipOf(trigger);
    const skipTrigger = skips[i];
    const skipClip =
      skipTrigger !== undefined
        ? (clipOf(skipTrigger) ?? (clip && commonSkipOf(skipTrigger, clip)))
        : undefined;
    if (!clip && !skipClip) continue; // index sans clip à events (Ame S3, index 0)

    let gate: DamageClipVariant['gate'];
    let additiveIds: string[] | undefined;
    if (i === 0) {
      // Index 0 : la base, sans condition.
    } else if (isAme) {
      if (i === 1) gate = { type: 'BT_2000065_A', buffIds: kitOf('BT_2000065_A', false) };
      else if (i === 2) gate = { type: 'BT_2000065_B', buffIds: kitOf('BT_2000065_B', false) };
    } else if (i === 1) {
      const second = kitOf(SECOND_TRIGGER_TYPE, true);
      const additive = kitOf(ADDITIVE_TYPE, true);
      if (second.length && additive.length) {
        flagClip(clip);
        flagClip(skipClip);
        warn(
          `index 1 (${trigger}) : ${SECOND_TRIGGER_TYPE} et ${ADDITIVE_TYPE} dans le kit, non tranché`,
        );
        continue;
      }
      if (second.length) gate = { type: SECOND_TRIGGER_TYPE, buffIds: second };
      else if (additive.length) additiveIds = additive;
    }

    if (additiveIds) {
      // Suite additionnelle : le client pose `TriggerNameSecond` (jamais son
      // skip) depuis l'EventAdditiveAttack du clip de base — sur chaque
      // variante d'index 0 dont le clip porte l'event.
      const carriers = variants.filter(
        (v) =>
          !v.gate && v.clip.name in (entry.additive ?? {}) && entry.additive![v.clip.name].length,
      );
      if (!clip || !carriers.length) {
        flagClip(clip);
        flagClip(skipClip);
        warn(
          clip
            ? `suite ${trigger} sous ${ADDITIVE_TYPE} sans EventAdditiveAttack dans le clip de base`
            : `suite ${trigger} sous ${ADDITIVE_TYPE} sans clip à events`,
        );
        continue;
      }
      for (const v of carriers) {
        v.additive = {
          clip,
          buffIds: additiveIds,
          ...(selfMet(v.clip, additiveIds) ? { selfMet: true as const } : {}),
        };
      }
      continue;
    }

    const key = i === 0 ? VARIANT_KEYS[0] : gate ? VARIANT_KEYS[i] : undefined;
    if (key === undefined) continue; // Ame, au-delà de l'index 2
    if (clip) variants.push({ key, trigger, ...(gate ? { gate } : {}), clip });
    if (skipClip && skipTrigger !== undefined)
      variants.push({
        key: `${key}-skip`,
        trigger: skipTrigger,
        ...(gate ? { gate } : {}),
        clip: skipClip,
      });
  }
  // Clip enchaîné par l'animator : toujours joué, sa propre cascade.
  for (const v of variants) {
    const name = entry.next?.[v.clip.name];
    if (name === undefined) continue;
    const clip = clipNamed(name);
    if (!clip) continue;
    if (v.additive) {
      flagClip(v.clip);
      warn(`${v.clip.name} : clip enchaîné ET suite additionnelle, non tranché`);
      continue;
    }
    v.additive = { clip, buffIds: [], selfMet: true };
  }
  if (!variants.length && !unresolved.size) return {};

  // Couverture par chaîne. Partielle : le clip de base fait foi, le reste de la
  // chaîne n'est pas joué (cf. l'en-tête) ; sans clip de base, elle n'est PAS
  // servie en facteur partiel. Une chaîne sans aucun event garde le fallback.
  const hasBase = variants.some((v) => v.key === VARIANT_KEYS[0]);
  const partial: string[] = [];
  const covered = new Set<string>();
  for (const v of variants)
    for (const c of [v.clip, v.additive?.clip]) for (const e of c?.events ?? []) covered.add(e.id);
  for (const [chain, ids] of chains) {
    const seen = [...ids].filter((t) => covered.has(t)).length;
    if (seen === 0 || seen === ids.size) continue;
    if (hasBase) partial.push(...[...ids].filter((t) => !covered.has(t)));
    else unresolved.add(chain);
  }
  // Un clip dont les events du skill sont TOUS en chaînes irrésolues n'est
  // pas servi (le fallback § 12.4 les porte) ; un clip étranger au skill
  // (aucun de ses templets — Regina, Dahlia, Ame S3) reste.
  const playable = (c: DamageSkillClip): boolean => {
    const own = c.events.filter((e) => chainOfId.has(e.id));
    return !own.length || own.some((e) => !unresolved.has(chainOfId.get(e.id)!));
  };
  const resolved = variants
    .filter((v) => playable(v.clip))
    .map((v) => (v.additive && !playable(v.additive.clip) ? { ...v, additive: undefined } : v))
    .map((v) =>
      v.additive
        ? v
        : { key: v.key, trigger: v.trigger, ...(v.gate ? { gate: v.gate } : {}), clip: v.clip },
    );

  // Clip de base étranger à la jointure (cf. l'en-tête) : les hits du skill
  // sont les templets que ses clips jouent.
  const base = resolved.find((v) => v.key === VARIANT_KEYS[0]);
  const foreign =
    resolved.length > 0 &&
    !unresolved.size &&
    !(base ? [base] : resolved).some((v) => v.clip.events.some((e) => chainOfId.has(e.id)));
  const clipHitTemplets = foreign
    ? [
        ...new Set(
          resolved.flatMap((v) =>
            [v.clip, v.additive?.clip].flatMap((c) => c?.events.map((e) => e.id) ?? []),
          ),
        ),
      ]
    : undefined;
  // Sans jointure ni clip de base : rien à servir, le skill reste
  // `hitsUnresolved` (characters.ts).
  if (!hits.length && !clipHitTemplets) return {};
  // Clip de base propre (cf. l'en-tête) : les chaînes de la jointure
  // qu'aucun clip ne joue n'ont pas d'état.
  const unplayedChains =
    base !== undefined && !foreign && !unresolved.size
      ? [...chains].filter(([, ids]) => ![...ids].some((t) => covered.has(t))).map(([c]) => c)
      : [];
  // Clip de base propre (cf. l'en-tête) : un templet que ses clips jouent
  // mais que `SkillID` rattache à un AUTRE skill entre dans les hits — les
  // templets communs (sans SkillID) n'appartiennent à aucun skill.
  const sharedTemplets =
    base !== undefined && !foreign && !unresolved.size
      ? [...covered].filter((t) => !chainOfId.has(t) && index.templet.get(t)?.owned)
      : [];

  return {
    ...(resolved.length ? { variants: resolved } : {}),
    ...(unresolved.size ? { clipsUnresolvedChains: [...unresolved].sort(ord) } : {}),
    ...(clipHitTemplets ? { clipHitTemplets } : {}),
    ...(unplayedChains.length ? { unplayedChains: unplayedChains.sort(ord) } : {}),
    ...(partial.length && !unresolved.size && !foreign
      ? { unplayedTemplets: partial.sort(ord) }
      : {}),
    ...(sharedTemplets.length ? { sharedTemplets: sharedTemplets.sort(ord) } : {}),
  };
}
