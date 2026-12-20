/**
 * Générateur SOLVER — `damage-nodes.json` : les nœuds du compte (geas) et du héros
 * (Personal Gift) qui s'ajoutent au TAUX DE DÉGÂTS d'un coup et ne sont pas sur la
 * fiche. Ajout du 20/12/2026, `schema` inchangé.
 *
 * Lecture :
 *   - clé = id du nœud, comme `geasByNode` et `personal-gift.json` ;
 *   - `values` = ‰ par niveau, `values[0]` = niveau 1. Le niveau REMPLACE le
 *     précédent ; deux nœuds s'ajoutent ;
 *   - `hero` = héros servis (absent = tous) ;
 *   - `when` (absent = toujours) : `advantage` = le héros a l'avantage d'élément,
 *     `boss` = la cible est un boss, `break` = elle est en Break ;
 *   - Personal Gift : niveaux propres à chaque héros, PvE seulement.
 *
 * `launch` (ajout du 21/12/2026, demande de gear-solver), indexé comme `geas` : les
 * nœuds dont un niveau pose un buff au LANCEMENT de l'attaque, pour le compte « par
 * buff de l'équipe » (`BT_DMG_OWNER_TEAM_BUFF` lit `GetBuffList` : tout buff non neutre
 * aux tours restants > 0, sans exiger d'infobulle ; règle du site, mesurée sur
 * H. Dianne). `buff` = BuffID sans son niveau, `hero` et `when: advantage` comme
 * ci-dessus. Le client ajoute un exemplaire par nœud pris
 * (`GetAwakeningBuffTempletList`) : deux nœuds au même buff comptent deux fois s'il se
 * cumule (`IsIDOverlap`, Awakening_Element_Dark_Light_ACCURACY : 67 et 69, 87 et 93),
 * une fois sinon (Awakening_Element_Normal_ACCURACY, un seul nœud par élément). Retenus : `SKILL_START`, buff, sur le
 * héros, au moins un tour, sûr, pas `ON_HIT_OVER`, toutes attaques.
 *
 * Pas ici : les stats de fiche (`IOT_STAT`), les réductions de dégâts, les bonus
 * réservés aux attaques en chaîne, l'arbre `ADVENTURE_LICENSE`, que le client
 * n'applique plus (`CCharacterData.CheckNodeApply`).
 *
 * Une condition ou une portée non prévues jettent : les taire fausserait le calcul.
 */
import { CLASS_ENUM } from '../../src/lib/damage/passives';
import type { DamageAwakeningNode, DamageGrowthData } from '../damage/growth';
import { buffRowAtLevel } from '../lib/buff';
import { cetOfValue } from '../lib/enums';
import { num, type Row } from '../lib/tables';

export interface DamageNode {
  values: number[];
  hero?: { element?: string; class?: string };
  when?: 'advantage' | 'boss' | 'break';
}

export interface LaunchNode {
  buff: string;
  hero?: { element?: string; class?: string };
  when?: 'advantage';
}

export interface DamageNodesFile {
  geas: Record<string, DamageNode>;
  launch: Record<string, LaunchNode>;
  personalGift: Record<string, DamageNode>;
}

/** Type de buff → condition qu'il porte en lui-même. */
const DAMAGE_TYPES: Record<string, DamageNode['when']> = {
  BT_DMG: undefined,
  BT_DMG_TO_BOSS: 'boss',
  BT_DMG_TARGET_BREAK: 'break',
};

const CONDITIONS: Record<string, DamageNode['when']> = {
  ATTACKER_ELEMENT_WIN: 'advantage',
  TARGET_BREAK: 'break',
};

function heroOf(n: DamageAwakeningNode): DamageNode['hero'] {
  if (n.applyType === 'AAT_NONE') return undefined;
  if (n.applyType === 'AAT_ELEMENTAL') return { element: cetOfValue(String(n.applyTypeValue)) };
  const cls = Object.keys(CLASS_ENUM).find((c) => CLASS_ENUM[c] === n.applyTypeValue);
  if (n.applyType === 'AAT_CLASS' && cls) return { class: cls };
  throw new Error(`damage-nodes : nœud ${n.id}, portée ${n.applyType} ${n.applyTypeValue}`);
}

function whenOf(n: DamageAwakeningNode, b: Row): DamageNode['when'] {
  const own = DAMAGE_TYPES[b.Type ?? ''];
  const condition = b.BuffConditionType ?? '';
  if (!condition || condition === 'NONE') return own;
  if (own || !CONDITIONS[condition])
    throw new Error(`damage-nodes : nœud ${n.id}, condition ${condition} sur ${b.Type}`);
  return CONDITIONS[condition];
}

/** Un nœud, ou `undefined` s'il n'ajoute rien au taux de dégâts. */
export function damageNodeOf(
  n: DamageAwakeningNode,
  buffs: Map<string, Row[]>,
): DamageNode | undefined {
  if (n.groupType === 'ADVENTURE_LICENSE') return undefined;
  const rows = n.levels.map((l, i) => {
    if (l.level !== i + 1) throw new Error(`damage-nodes : nœud ${n.id}, niveaux troués`);
    return l.buffId ? buffRowAtLevel(buffs, l.buffId, 1) : undefined;
  });
  const hits = rows.filter((b) => b && (b.Type ?? '') in DAMAGE_TYPES) as Row[];
  if (!hits.length) return undefined;
  if (hits.length !== rows.length)
    throw new Error(`damage-nodes : nœud ${n.id}, niveaux de natures différentes`);
  // Réservé aux chaînes (`SKT_STRIKE_*`) : hors des attaques que le fichier sert.
  if (hits.every((b) => (b.CallerSkillType ?? '').split(',').every((s) => /^SKT_STRIKE_/.test(s))))
    return undefined;
  const conditions = new Set(hits.map((b) => whenOf(n, b)));
  const served = hits.every((b) => b.CallerSkillType === 'SKT_ALL' && b.TargetType === 'ME');
  if (conditions.size !== 1 || !served)
    throw new Error(`damage-nodes : nœud ${n.id}, niveaux ou attaques non prévus`);
  const [when] = conditions;
  const hero = heroOf(n);
  return {
    values: hits.map((b) => num(b.Value)),
    ...(hero ? { hero } : {}),
    ...(when ? { when } : {}),
  };
}

/** Le buff qu'un nœud pose au lancement, ou `undefined` s'il n'en pose pas. */
export function launchNodeOf(
  n: DamageAwakeningNode,
  buffs: Map<string, Row[]>,
): LaunchNode | undefined {
  if (n.groupType === 'ADVENTURE_LICENSE') return undefined;
  const rows = n.levels.map((l) => (l.buffId ? buffRowAtLevel(buffs, l.buffId, 1) : undefined));
  const hits = rows.filter(
    (b) => b?.BuffCreateType === 'SKILL_START' && b.BuffDebuffType === 'BUFF',
  ) as Row[];
  if (!hits.length) return undefined;
  const sure = (b: Row): boolean =>
    hits.length === rows.length &&
    b.TargetType === 'ME' &&
    b.CallerSkillType === 'SKT_ALL' &&
    num(b.TurnDuration) >= 1 &&
    num(b.CreateRate) >= 1000 &&
    b.BuffRemoveType !== 'ON_HIT_OVER';
  if (!hits.every(sure))
    throw new Error(`damage-nodes : nœud ${n.id}, buff de lancement non prévu`);
  const bases = new Set(hits.map((b, i) => b.BuffID.replace(new RegExp(`_${i + 1}$`), '')));
  const conditions = new Set(hits.map((b) => b.BuffConditionType || 'NONE'));
  const [buff] = bases;
  const [condition] = conditions;
  if (bases.size !== 1 || buff === hits[0].BuffID || conditions.size !== 1)
    throw new Error(`damage-nodes : nœud ${n.id}, niveaux de lancement différents`);
  if (condition !== 'NONE' && condition !== 'ATTACKER_ELEMENT_WIN')
    throw new Error(`damage-nodes : nœud ${n.id}, condition ${condition} au lancement`);
  const hero = heroOf(n);
  return {
    buff,
    ...(hero ? { hero } : {}),
    ...(condition === 'ATTACKER_ELEMENT_WIN' ? { when: 'advantage' as const } : {}),
  };
}

export function buildDamageNodes(
  growth: Pick<DamageGrowthData, 'awakening' | 'personalGift'>,
  buffs: Map<string, Row[]>,
): DamageNodesFile {
  const of = (nodes: DamageAwakeningNode[]): Record<string, DamageNode> =>
    Object.fromEntries(
      nodes.flatMap((n) => {
        const node = damageNodeOf(n, buffs);
        return node ? [[n.id, node] as const] : [];
      }),
    );
  const launch = Object.fromEntries(
    growth.awakening.flatMap((n) => {
      const node = launchNodeOf(n, buffs);
      return node ? [[n.id, node] as const] : [];
    }),
  );
  if (growth.personalGift.some((n) => launchNodeOf(n, buffs)))
    throw new Error('damage-nodes : un Personal Gift pose un buff au lancement, à servir');
  return { geas: of(growth.awakening), launch, personalGift: of(growth.personalGift) };
}
