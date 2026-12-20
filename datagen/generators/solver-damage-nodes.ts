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

export interface DamageNodesFile {
  geas: Record<string, DamageNode>;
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
  return { geas: of(growth.awakening), personalGift: of(growth.personalGift) };
}
