/**
 * Glossaire de BUFFS DE CONTENU (patch 1.4.23) : les buffs que le jeu pose sur
 * les ennemis d'un contenu, hors de leur kit — tiers et effets de boss du Chaos
 * Rift (`chaos-rift.json`), Regional Resonance du Story Very Hard
 * (`very-hard.json`). Chaque buff est lu à son niveau 1 : le client les charge
 * tous par `GetBuffTemplet(id, 1)` (`CSkillManager.SetChaosRift*`,
 * `CDungeonScene.CreateAreaBuff`).
 */
import { formatStatValue, statSlug } from './stats';
import { bool, num, splitCsv, type Row } from './tables';

export interface ContentBuff {
  /** Type de mécanique du jeu (`BT_STAT`, `BT_KILL_UNDER_HP_RATE`…). */
  type: string;
  /** Stat visée (slug canonique de `statScales`), pour un buff de stat. */
  stat?: string;
  /** Mode d'application : `add` (OAT_ADD), `rate` (OAT_RATE). */
  applying?: string;
  /** Valeur brute du jeu (per-mille pour les taux). */
  value?: number;
  /** Valeur lisible d'un buff de stat (« +200% »). */
  display?: string;
  /** Ne se dissipe pas (`IsIgnoreInterruption`). */
  irremovable?: true;
  /**
   * Déclencheur, quand le buff n'est pas un passif permanent : moment de pose
   * (`BuffCreateType`) et skills qui le déclenchent (`CallerSkillType`).
   */
  trigger?: { create: string; skills: string[] };
}

const APPLYING: Record<string, string> = { OAT_ADD: 'add', OAT_RATE: 'rate' };

/** Un buff du jeu (lignes de `BuffTemplet` d'un `BuffID`) → entrée du glossaire. */
export function contentBuffOf(id: string, rows: Row[] | undefined): ContentBuff {
  const row = rows?.find((r) => num(r.Level) === 1) ?? rows?.[0];
  if (!row) throw new Error(`content-buffs : buff ${id} absent de BuffTemplet`);
  const out: ContentBuff = { type: row.Type ?? '' };
  const stat = statSlug(row.StatType);
  if (stat) out.stat = stat;
  const applying = APPLYING[row.ApplyingType ?? ''];
  if (applying) out.applying = applying;
  const value = num(row.Value);
  if (value) out.value = value;
  if (stat && value) {
    const shown = formatStatValue(row.ApplyingType ?? '', value, stat);
    out.display = value > 0 ? `+${shown}` : shown;
  }
  if (bool(row.IsIgnoreInterruption)) out.irremovable = true;
  const create = row.BuffCreateType ?? '';
  const skills = splitCsv(row.CallerSkillType);
  if (create && create !== 'PASSIVE') out.trigger = { create, skills };
  else if (skills.length && !(skills.length === 1 && skills[0] === 'SKT_ALL'))
    out.trigger = { create: create || 'PASSIVE', skills };
  return out;
}
