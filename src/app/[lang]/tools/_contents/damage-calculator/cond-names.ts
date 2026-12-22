/**
 * Références d'EFFETS résolues pour l'UI du calculateur : nom + icône +
 * description localisés depuis le glossaire des effets, pour
 *  - les buffs référencés par les conditions `*_HAS_[NOT_]BUFF*`
 *    (`conditionValue` = GROUPE d'effets du jeu) — la coche de mécanique rend
 *    « Target has <tag Bleeding> » au lieu d'un nom en texte plat (Sevih
 *    22/08/2026, remplace le « : Burned » du 18/08) ;
 *  - les DoT posés par les skills (`tooltipId` du templet de buff, un EFFET)
 *    — la ligne DoT de la table Résultat porte l'icône.
 *
 * Deux espaces de numéros : le groupe 51 est « Fierce Offensive » (Notia),
 * l'effet 51 « Buff Duration Reduction ». Les conditions ont donc leurs propres
 * clés (`condRefKey`), et un groupe se nomme par ses membres (`tooltipGroups`).
 *
 * Le PRÉDICAT (quelles conditions référencent un buff, sentinelles 9996..9999
 * exclues) vit dans le moteur (`conditionBuffRef`, gear.ts) : même décision
 * ici (collecte) et côté client (rendu). La résolution passe par le glossaire
 * des effets, id direct PUIS pont `effectByTooltip` (« 66 » → Cooldown
 * Increase — revue 18/08/2026). Id sans entrée (marqueur technique au NameID
 * vide, ex. 4089002 des Irréguliers) : absent de la map, le client montre
 * l'id brut — jamais un nom inventé.
 */
import { conditionBuffRef } from '@/lib/damage/gear';
import type { DamageBuffsData } from '@/lib/damage/inputs';
import { lRec } from '@/lib/i18n/localize';
import type { Lang } from '@/lib/i18n/config';
import type { DcEffectRef } from './contracts';

export interface CondNameGlossary {
  effects: Record<
    string,
    {
      name: Partial<Record<string, string>>;
      desc?: Partial<Record<string, string>>;
      icon?: string;
      isDebuff?: boolean;
    }
  >;
  effectByTooltip: Record<string, string>;
}

/** Clé, dans la map, de l'effet nommé par une condition (`conditionBuffRef`). */
export const condRefKey = (group: string): string => `cond:${group}`;

export function buildEffectRefs(
  buffs: DamageBuffsData,
  gloss: CondNameGlossary,
  lang: Lang,
): Record<string, DcEffectRef> {
  const out: Record<string, DcEffectRef> = {};
  const refOf = (id: string): DcEffectRef | undefined => {
    const eff = gloss.effects[id] ?? gloss.effects[gloss.effectByTooltip[id]];
    if (!eff) return undefined;
    const name = lRec(eff.name, lang) || eff.name.en;
    if (!name) return undefined;
    return {
      name,
      icon: eff.icon ?? '',
      desc: (eff.desc ? lRec(eff.desc, lang) || eff.desc.en : '') ?? '',
      debuff: eff.isDebuff === true,
    };
  };
  const add = (id: string): void => {
    const ref = out[id] ?? refOf(id);
    if (ref !== undefined) out[id] = ref;
  };
  // Groupe absent de `tooltipGroups` = réduit à son propre id. Le numéro ne vaut
  // un nom que s'il est membre de son groupe ; sinon, ce sont les membres.
  const addCond = (group: string): void => {
    const key = condRefKey(group);
    if (out[key] !== undefined) return;
    const members = (buffs.tooltipGroups?.[group] ?? [group]).map(String);
    const own = members.includes(group) ? refOf(group) : undefined;
    const byName = new Map(
      members.flatMap((m) => {
        const ref = refOf(m);
        return ref ? [[ref.name, ref] as const] : [];
      }),
    );
    const refs = own ? [own] : [...byName.values()];
    if (refs.length === 1) out[key] = refs[0];
    // Plusieurs effets au choix (Kuro : une baisse de stat) : tous leurs noms.
    else if (refs.length > 1)
      out[key] = {
        name: refs.map((r) => r.name).join(' / '),
        icon: '',
        desc: '',
        debuff: refs.every((r) => r.debuff),
      };
  };
  for (const rows of Object.values(buffs.buffs)) {
    for (const r of rows) {
      const condRef = conditionBuffRef(r.conditionType, r.conditionValue);
      if (condRef !== undefined) addCond(condRef);
      // Tout `ToolTipID` porté par une ligne : DoT (ligne Résultat) ET procs
      // dynamiques déclarables (steppers de stacks — « Pilgrimage —
      // <tag Penetration Up> +30 % », 23/08/2026). Borné par le glossaire :
      // seuls les ids qui y résolvent entrent dans la map.
      if (r.tooltipId !== undefined) add(String(r.tooltipId));
    }
  }
  // « Fixed Damage » (statut 75) : tag des pertes de PV (§ 14.5), dont
  // les lignes reverse-heal ne portent aucun ToolTipID.
  add('75');
  // Détonation (§ 14.6) : pied de la table Résultat.
  add('56');
  return out;
}
