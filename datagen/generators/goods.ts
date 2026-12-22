/**
 * Générateur — MONNAIES / ressources (« goods »).
 *
 * La plupart des monnaies (Gold, Free Ether, tickets…) n'ont PAS de ligne item :
 * elles vivent dans `TextSystem` sous des clés `SYS_ASSET_*` (auto) ; les rares
 * hors convention (Stamina…) sont listées dans `EXTRA_GOODS`. On résout leur
 * icône par trois voies, du plus fiable au plus faible :
 *   1. la ligne `ItemTemplet` de même NameID, si elle existe (icône + grade
 *      garantis — ex. Ether = SYS_ASSET_CRISTAL → TI_Item_Cristal) ;
 *   2. sinon le choix du CLIENT (`assetIconNames` : le sprite que le jeu affiche
 *      pour cette monnaie, impossible à déduire de la clé) ;
 *   3. sinon la CONVENTION `SYS_ASSET_<X>` → `TI_Item_<TitleCase(X)>`, mais
 *      seulement si le fichier existe VRAIMENT dans les assets extraits
 *      (`.gamedata/extracted/…`) — donc jamais d'icône fantôme.
 * Sans correspondance, l'icône reste vide (rendue 🪙 côté admin).
 *
 * NB : une icône n'est SERVIE en dev qu'une fois collectée (`pnpm assets:collect`),
 * comme tous les autres assets.
 */
import { readdirSync } from 'node:fs';
import { ITEM_SPRITE_DIR } from '../assets/source';
import { assetIconNames, assetTypeKeys } from '../lib/dump';
import { fileStamp, loadTable } from '../lib/tables';
import { hasText, langDict } from '../lib/text';
import type { LangDict } from '../lib/lang';
import { slugEnum } from '../lib/enums';

export interface Goods {
  name: LangDict;
  desc?: LangDict;
  icon: string;
  grade: string;
}

const NON_ASSET = /(TOOLTIP|TITLE|DESC|POPUP|BTN|GUIDE|NOTICE|MSG|CHANGE)/;

const SPRITE_DIR = ITEM_SPRITE_DIR;

// Empreinte mtime du DOSSIER : elle bouge à l'ajout/retrait d'entrées — et le
// cache ne tient que la LISTE des noms, c'est exactement le signal qu'il faut
// (une ré-extraction qui ajoute des sprites invalide ; un fichier réécrit à
// l'identique ne change rien au contenu du cache). Modèle `curatedKeyCache`.
let iconIndex: { data: Map<string, string>; stamp: string } | null = null;
/** minuscule → vrai nom de fichier d'icône (sans extension). */
function icons(): Map<string, string> {
  const stamp = fileStamp(SPRITE_DIR);
  if (iconIndex && iconIndex.stamp === stamp) return iconIndex.data;
  const m = new Map<string, string>();
  try {
    for (const f of readdirSync(SPRITE_DIR)) {
      if (!f.toLowerCase().endsWith('.png')) continue;
      const n = f.replace(/\.png$/i, '');
      m.set(n.toLowerCase(), n);
    }
  } catch {
    /* assets pas encore extraits */
  }
  iconIndex = { data: m, stamp };
  return m;
}

/**
 * Candidats de nom d'icône pour une monnaie `SYS_ASSET_<REST>` : le REST en
 * TitleCase, plus deux variantes de numéro final (zéro-padé sur 2 chiffres, et
 * dé-padé) — les assets nomment le suffixe des deux façons (`_1` vs `_01`),
 * l'asset réel tranche ensuite. Pur (aucun accès disque), testable isolément.
 */
export function iconNameCandidates(part: string): string[] {
  const rest = part
    .split('_')
    .map((w) => (w ? w[0] + w.slice(1).toLowerCase() : w))
    .join('_');
  return [
    rest,
    rest.replace(/_(\d+)$/, (_m, d: string) => '_' + d.padStart(2, '0')),
    rest.replace(/_0*(\d+)$/, '_$1'),
  ];
}

/** Sprite choisi par le client, s'il est dans les assets extraits ('' sinon). */
function clientIcon(sprite: string | undefined): string {
  return (sprite && icons().get(sprite.toLowerCase())) || '';
}

/** Convention `<REST>` → `TI_Item_<TitleCase(REST)>`, vérifiée contre les assets réels. */
function conventionIcon(part: string): string {
  const set = icons();
  for (const c of iconNameCandidates(part)) {
    const hit = set.get(`ti_item_${c.toLowerCase()}`);
    if (hit) return hit;
  }
  return '';
}

export function buildGoods(): Record<string, Goods> {
  const textRows = loadTable('TextSystem');
  const textById = new Map(textRows.map((r) => [r.ID, r]));

  // Icône/grade/DescID des monnaies qui possèdent une ligne item (par NameID).
  const backed = new Map<string, { icon: string; grade: string; descId?: string }>();
  for (const r of loadTable('ItemTemplet')) {
    if (r.NameID?.startsWith('SYS_ASSET_') && r.IconName)
      backed.set(r.NameID, { icon: r.IconName, grade: slugEnum(r.ItemGrade), descId: r.DescID });
  }

  const clientIcons = assetIconNames();

  /** Construit une entrée goods : nom (ligne texte) + desc (1er candidat) + icône. */
  const make = (id: string, rest: string, descIds: (string | undefined)[]): Goods | null => {
    const r = textById.get(id);
    if (!r) return null;
    const b = backed.get(id);
    let desc: LangDict | undefined;
    for (const dc of descIds) {
      const dr = dc ? textById.get(dc) : undefined;
      if (dr) {
        const d = langDict(dr);
        if (hasText(d)) {
          desc = d;
          break;
        }
      }
    }
    const g: Goods = {
      name: langDict(r),
      icon: b?.icon ?? (clientIcon(clientIcons.get(id)) || conventionIcon(rest)),
      grade: b?.grade ?? 'normal',
    };
    if (desc) g.desc = desc;
    return g;
  };

  const out: Record<string, Goods> = {};

  // 1) Auto : toutes les clés SYS_ASSET_* (hors libellés d'UI).
  for (const r of textRows) {
    const id = r.ID;
    if (!id?.startsWith('SYS_ASSET_') || NON_ASSET.test(id)) continue;
    const en = (r.English ?? '').trim();
    if (!en) continue;
    // HEURISTIQUE « ceci est un NOM de monnaie, pas une phrase d'UI » : les
    // clés SYS_ASSET_* mélangent noms et textes d'interface que NON_ASSET ne
    // filtre pas tous. Un nom est court (≤ 40 car.), tient sur une ligne
    // (pas de \n) et ne se termine pas par un point (une phrase, si).
    // Les clés ADOSSÉES à une ligne item y échappent : l'évidence table prime
    // sur la forme du texte. Vérifié 2026-07-16 : l'heuristique n'écarte
    // aujourd'hui AUCUNE clé réelle — garde-fou purement prophylactique.
    if (!backed.has(id) && (en.length > 40 || en.includes('\\n') || en.endsWith('.'))) continue;
    const rest = id.slice('SYS_ASSET_'.length);
    const g = make(id, rest, [
      backed.get(id)?.descId,
      `SYS_DISC_${rest}`,
      `SYS_DISC_ASSET_${rest}`,
    ]);
    if (g) out[id] = g;
  }

  // Les monnaies hors `SYS_ASSET_*` (Stamina…) s'ajoutent via la couche curée
  // (création depuis l'admin Editor › Item), pas en dur ici.
  return out;
}

/**
 * Glossaire `assetTypes` : id NUMÉRIQUE de monnaie → clé du catalogue.
 *
 * Les tables de récompense référencent les monnaies par un id d'enum
 * (`RIT_ASSET` + TypeID 33), mais AUCUNE table du client ne porte ce mapping :
 * il vit dans le code (`enum ASSET_TYPE { AT_IRREGULAR_CHASE_1 = 33, … }`),
 * que l'extraction a déjà dumpé. On le LIT là — la convention `AT_<X>` ↔
 * `SYS_ASSET_<X>` est ensuite vérifiée contre le catalogue réel : seules les
 * correspondances qui existent sortent (l'enum a ses fantômes, comme
 * `AT_CRYSTAL` face à la clé texte `SYS_ASSET_CRISTAL`).
 */
export function buildAssetTypes(goods: Record<string, Goods>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [id, key] of assetTypeKeys()) {
    if (goods[key]) out[id] = key;
  }
  if (!Object.keys(out).length) {
    throw new Error('buildAssetTypes : aucun ASSET_TYPE ne correspond au catalogue goods');
  }
  return out;
}
