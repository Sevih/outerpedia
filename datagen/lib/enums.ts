/**
 * Primitive #4 (amorce) — normalisation des enums du jeu.
 *
 * Les valeurs d'enum du jeu sont préfixées par un namespace (`ST_`, `IG_`,
 * `OAT_`, `ITS_`…). On les transforme en slug lisible en retirant ce préfixe,
 * SANS table en dur : un nouvel enum est normalisé automatiquement.
 */

/**
 * Slug d'un enum : retire `stripSegments` segments de tête (séparés par `_`),
 * puis minuscule.
 *   slugEnum('ST_ATK')              → 'atk'
 *   slugEnum('IG_UNIQUE')           → 'unique'
 *   slugEnum('ITS_EQUIP_WEAPON', 2) → 'weapon'
 */
export function slugEnum(v: string | undefined, stripSegments = 1): string {
  if (!v) return '';
  const parts = v.split('_');
  const tail = parts.slice(stripSegments).join('_');
  return (tail || v).toLowerCase();
}

/**
 * `CHARACTER_ELEMENT_TYPE` du client, dans l'ordre de l'enum (dump il2cpp) :
 * l'indice est la valeur entière que portent les tables (`BuffConditionValue`
 * d'une condition `TARGET_ELEMENT` / `OWNER_ELEMENT`). Une cellule vide vaut 0
 * (le parseur omet les zéros) : `CET_EARTH`.
 */
export const CHARACTER_ELEMENT_TYPE = [
  'CET_EARTH',
  'CET_WATER',
  'CET_FIRE',
  'CET_LIGHT',
  'CET_DARK',
];

/**
 * Élément (`CET_*` brut) d'une valeur entière de table. Lève hors de l'enum.
 * C'est la valeur qui fait foi, pas le nom d'un buff : en 1.4.23 les buffs
 * `BID_CHAOS_REACTOR_ELEMENT_DARK_*` portent CET_LIGHT et les `…_LIGHT_*`
 * CET_DARK, et le client applique et affiche la condition (`CBuff`,
 * `CUtilUI.GetStatTypeBuffText`).
 */
export function cetOfValue(v: string | undefined): string {
  const i = v == null || v === '' ? 0 : Number(v);
  const cet = Number.isInteger(i) ? CHARACTER_ELEMENT_TYPE[i] : undefined;
  if (!cet) throw new Error(`élément hors de CHARACTER_ELEMENT_TYPE : ${v}`);
  return cet;
}
