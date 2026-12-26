/**
 * MANIFEST des assets — « de quelles images la donnée a-t-elle besoin ? »
 *
 * Dérivé de `data/generated/*` : chaque entité déclare ses besoins. La SOURCE
 * est l'extraction du JEU (`.gamedata/extracted/images`, noms de sprites =
 * clés stables) — sauf l'ÉDITORIAL qui n'existe pas en jeu (drapeaux, image
 * OG, BD…) et vit dans `data/editorial` (versionné, hérité de l'ancien site).
 *
 * Quatre genres de demandes :
 *   - `image`      : trouver le sprite du jeu (candidats = basenames) → webp ;
 *   - `face-icon`  : COMPOSÉE depuis le portrait + layout Unity (cf. face-icon.ts) ;
 *   - `piece-icon` : COMPOSÉE — pièce de héros, portrait masqué + cadre + halo
 *     (cf. piece-icon.ts) ;
 *   - `editorial`  : copie telle quelle depuis `data/editorial` (hors jeu).
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { STAT_ICON } from '../../src/lib/stats';
import { rankBadgeSprite } from '../../src/lib/ranks';
import { LANGUAGES } from '../../src/lib/i18n/config';
import { MISSING_ITEM_ICONS as ITEM_ICON_BLACKLIST } from '../lib/item-blacklist';
import {
  GUIDE_CATEGORIES,
  categoryArt,
  type GuideCategorySlug,
} from '../../src/lib/data/guide-categories';
import {
  guideBossMonster,
  listGuides,
  readGuideVersionFile,
  type Guide,
} from '../../src/lib/data/guides';
import type { ChaosRiftFile, QuirksData } from '../contracts';
import { buildItemCatalog } from '../generators/item-catalog';
import { listHeroFullArt } from './hero-full-art';
import { loadCuratedEffects } from '../curated/effects';
import { effectIconCandidates } from '../lib/effects';
import { readCuratedJson } from '../lib/json';
import { resolveClass } from '../lib/class';
import { slugEnum } from '../lib/enums';
import { ITEM_SPRITE_DIR } from './source';

import { loadTable, tablesStamp } from '../lib/tables';
import { loadTextIndex } from '../lib/text';
import { isSyncthingFile } from '../../scripts/syncthing-file.mjs';

export type AssetRequest =
  | {
      kind: 'image';
      key: string;
      candidates: string[];
      domain: string;
      /** Copie depuis `data/editorial` si aucun sprite du jeu ne matche (icônes wiki). */
      editorialFallback?: string;
      /**
       * WebP SANS PERTE au lieu du q90 par défaut. Réservé aux textures qu'un
       * shader AMPLIFIE : celles de l'effet animé du portrait passent par
       * `_MainStrength = 70`, où une erreur de quantification de 1/255 ressort à
       * ~0,27 à l'écran — du banding franc sur un dégradé. Coût mesuré sur les
       * huit textures de `_Demi` : 384 Ko contre 71.
       */
      lossless?: boolean;
    }
  | { kind: 'face-icon'; key: string; id: string; domain: string }
  | {
      /** Icône de PIÈCE de héros, composée portrait+masque+cadre (cf. piece-icon.ts). */
      kind: 'piece-icon';
      key: string;
      id: string;
      /** Variante halo (`Image_Fx` du slot — pièces « rares »). */
      fx?: boolean;
      domain: string;
    }
  | { kind: 'editorial'; key: string; source: string; domain: string };

type Dict = Record<string, Record<string, unknown>>;
const load = (p: string): Dict =>
  JSON.parse(readFileSync(resolve('data/generated', p), 'utf8')) as Dict;

/**
 * Les textures de l'effet animé du portrait, telles que `extract-portrait-fx.py`
 * les a listées. Table absente = extraction jamais lancée : aucune demande, pas
 * une erreur — comme les événements curés plus haut.
 */
function portraitFxTextures(): Record<string, unknown> {
  // `readCuratedJson` : absent → rien à collecter ; JSON cassé → LÈVE (avant,
  // un fichier corrompu vidait le manifeste de ces textures sans un mot).
  return (
    readCuratedJson<{ textures?: Record<string, unknown> }>('datagen/assets/portrait-fx.json')
      ?.textures ?? {}
  );
}

const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/**
 * Visuels déclarés par les ÉVÉNEMENTS communautaires (`data/curated/events.json`,
 * écrit par l'admin). Lecture directe du fichier : le module de données publique
 * lit au runtime depuis R2, ce qui n'a aucun sens dans une collecte d'assets.
 * Fichier absent (jamais aucun événement) = aucune demande, pas une erreur.
 */
interface CuratedEvent {
  cover?: string;
  blocks?: { kind: string; src?: string }[];
}
function curatedEvents(): CuratedEvent[] {
  const data = readCuratedJson<unknown>('data/curated/events.json');
  return Array.isArray(data) ? (data as CuratedEvent[]) : [];
}
/** Bannières d'événement (dédupliquées) — elles ont aussi une variante PNG. */
const eventCovers = (): string[] => [
  ...new Set(curatedEvents().flatMap((e) => (e.cover ? [e.cover] : []))),
];
/** Tous les visuels d'événement : bannières + images posées dans le contenu. */
const eventImageSources = (): string[] => [
  ...new Set([
    ...eventCovers(),
    ...curatedEvents().flatMap((e) =>
      (e.blocks ?? []).flatMap((b) => (b.kind === 'image' && b.src ? [b.src] : [])),
    ),
  ]),
];

/**
 * FaceIconID d'une ligne CharacterTemplet (paresseux, une passe) — certains
 * skins pointent le visage d'un frère au lieu du leur (cf. boucle apparences).
 * Empreinte mtime : un refresh des tables (process admin long-running) doit
 * invalider l'index, comme partout (modèle `curatedKeyCache`).
 */
let faceIconIndex: { data: Map<string, string>; stamp: string } | undefined;
function faceIconOf(id: string): string | undefined {
  const stamp = tablesStamp(['CharacterTemplet']);
  if (!faceIconIndex || faceIconIndex.stamp !== stamp) {
    const data = new Map<string, string>();
    for (const r of loadTable('CharacterTemplet')) {
      if (r.ID && r.FaceIconID) data.set(r.ID, r.FaceIconID);
    }
    faceIconIndex = { data, stamp };
  }
  return faceIconIndex.data.get(id);
}

/**
 * Source d'une FORME DE COMBAT : l'unité dont elle sort (`CharacterChangeTemplet`,
 * 2010129 → 2010130 à la mort de Demiurge Saeran). Paresseux, même empreinte.
 * L'auto-référence est ignorée, et une transformation RÉCIPROQUE (Demiurge Luna,
 * 2010119 ↔ 2010120 : chacun est la forme de l'autre) n'a pas de « source »
 * absolue — l'appelant tranche sur un autre critère, cf. `appearanceFace`.
 */
let formSourceIndex: { data: Map<string, string>; stamp: string } | undefined;
function formSourceOf(id: string): string | undefined {
  const stamp = tablesStamp(['CharacterChangeTemplet']);
  if (!formSourceIndex || formSourceIndex.stamp !== stamp) {
    const data = new Map<string, string>();
    for (const r of loadTable('CharacterChangeTemplet')) {
      if (r.ID && r.ChangeCharacterID && r.ChangeCharacterID !== r.ID)
        data.set(r.ChangeCharacterID, r.ID);
    }
    formSourceIndex = { data, stamp };
  }
  return formSourceIndex.data.get(id);
}

/**
 * Visage d'une apparence. RÈGLE DU JEU : une forme de combat n'a PAS de visage
 * à elle — l'UI montre celui de l'unité dont elle sort. Aucun `CT_` de forme
 * n'est livré dans les bundles, ni pour la base (2000130, 2000120) ni pour le
 * skin (2010130, 2010120) ; seul `IG_Turn_` existe par forme.
 *
 * Le jeu ENCODE parfois l'emprunt (2010120 → FaceIconID 2010119) — on le suit
 * alors tel quel. Quand la ligne s'auto-référence (2010130 → 2010130), c'est le
 * lien de transformation qui donne le propriétaire du visage ; sans ce repli,
 * on réclamerait un `CT_2010130` que le jeu ne livre pas.
 *
 * Cœur PUR (testable sans `.gamedata`) : `resolveAppearanceFace`.
 */
export function resolveAppearanceFace(
  app: string,
  faceOf: (id: string) => string | undefined,
  formSourceOf: (id: string) => string | undefined,
): string {
  const face = faceOf(app) ?? app;
  if (face !== app) return face; // emprunt déclaré par la table
  const src = formSourceOf(app);
  // UN seul saut : la transformation de Demiurge Luna est réciproque, remonter
  // en boucle tournerait en rond sans jamais désigner de propriétaire.
  return src ? (faceOf(src) ?? src) : app;
}

const appearanceFace = (app: string): string =>
  resolveAppearanceFace(app, faceIconOf, formSourceOf);

/** Besoins d'UN personnage (réutilisé par le manifest global ET l'intégration). */
export function characterAssetRequests(
  c: Record<string, unknown>,
  skillIcons: string[],
): AssetRequest[] {
  const id = String(c.id);
  const out: AssetRequest[] = [
    {
      kind: 'image',
      key: `images/characters/portrait/CT_${id}.webp`,
      candidates: [`CT_${id}`],
      domain: 'characters',
    },
    {
      kind: 'image',
      key: `images/characters/full/IMG_${id}.webp`,
      candidates: [`IMG_${id}`],
      domain: 'characters',
    },
    {
      kind: 'face-icon',
      key: `images/characters/faceicon/FI_${id}.webp`,
      id,
      domain: 'characters',
    },
    // Variante PNG : og:image de la fiche perso (aperçus Discord/OG).
    {
      kind: 'face-icon',
      key: `images/characters/faceicon/FI_${id}.png`,
      id,
      domain: 'characters',
    },
    {
      kind: 'image',
      key: `images/characters/atb/IG_Turn_${id}.webp`,
      candidates: [`IG_Turn_${id}`],
      domain: 'characters',
    },
    // Pièce de héros (« Pieces of {0} ») — item qui n'a AUCUN sprite en jeu :
    // l'icône se compose (portrait masqué + cadre + halo), cf. piece-icon.ts.
    // Deux variantes comme le jeu : halo éteint (défaut du prefab) et allumé
    // (`m_PieceRareObj`, pièces rares) — quel héros est « rare » est une donnée
    // curée côté site, pas dérivable des tables : on produit les deux, le rendu
    // choisit. Par PERSO de base uniquement : une pièce est une ressource par
    // id de perso (pas d'item, pas de pièce par skin).
    {
      kind: 'piece-icon',
      key: `images/characters/piece/PI_${id}.webp`,
      id,
      domain: 'characters',
    },
    {
      kind: 'piece-icon',
      key: `images/characters/piece/PI_${id}_Fx.webp`,
      id,
      fx: true,
      domain: 'characters',
    },
  ];
  if (c.ee) {
    out.push({
      kind: 'image',
      key: `images/characters/ee/${id}.webp`,
      candidates: [`TI_Equipment_EX_${id}`],
      domain: 'characters',
    });
    // Variante PNG : og:image de la page détail de l'EE.
    out.push({
      kind: 'image',
      key: `images/characters/ee/${id}.png`,
      candidates: [`TI_Equipment_EX_${id}`],
      domain: 'characters',
    });
  }
  if (c.chainType && c.element) {
    const name = `Skill_ChainPassive_${cap(String(c.element))}_${cap(String(c.chainType))}`;
    out.push({
      kind: 'image',
      key: `images/characters/chain/${name}.webp`,
      candidates: [name],
      domain: 'characters',
    });
  }
  for (const icon of skillIcons) {
    out.push({
      kind: 'image',
      key: `images/characters/skills/${icon}.webp`,
      candidates: [icon],
      domain: 'skills',
    });
  }
  // SKINS/APPARENCES (20X…/27X…) : chacun a ses PROPRES CT_/FI_/IG_Turn_ — et
  // les boss « personnages » réutilisent souvent le FaceIconID d'un skin
  // (MonsterTemplet.FaceIconID = 2010004…) : sans ça, FI_<skin> ne serait
  // jamais produit et l'affichage tape dans le vide.
  // SAUF que les FORMES DE COMBAT n'ont PAS de visage à elles (2010120, 2010130 :
  // aucun CT_/FI_ dans les bundles) — elles empruntent celui de l'unité dont
  // elles sortent. On résout donc CT_/FI_ par `appearanceFace` au lieu de la
  // convention `_<id>` ; le dédup par clé fusionne les requêtes des jumeaux.
  // IG_Turn_<id> reste par id : ces sprites-là existent bien par forme.
  for (const app of (c.appearances as string[] | undefined) ?? []) {
    const face = appearanceFace(app);
    out.push(
      {
        kind: 'image',
        key: `images/characters/portrait/CT_${face}.webp`,
        candidates: [`CT_${face}`],
        domain: 'characters',
      },
      {
        kind: 'face-icon',
        key: `images/characters/faceicon/FI_${face}.webp`,
        id: face,
        domain: 'characters',
      },
      {
        kind: 'image',
        key: `images/characters/atb/IG_Turn_${app}.webp`,
        candidates: [`IG_Turn_${app}`],
        domain: 'characters',
      },
    );
  }
  // Full arts des skins (modèles de costume dont le rendu existe — flag `art`),
  // et le visage PROPRE du costume : le tier list maker l'affiche par `model`,
  // alors que la boucle ci-dessus suit l'emprunt de la table. Les deux
  // divergent pour Cheeky Moon Bunny Luna (2030119 → visage de 2020120), dont
  // le jeu livre pourtant un `CT_`. Clés dédupliquées par le manifest.
  for (const cos of (c.costumes as Record<string, unknown>[] | undefined) ?? []) {
    const model = String(cos.model ?? '0');
    if (model !== '0' && model !== id)
      out.push(
        {
          kind: 'image',
          key: `images/characters/portrait/CT_${model}.webp`,
          candidates: [`CT_${model}`],
          domain: 'characters',
        },
        {
          kind: 'face-icon',
          key: `images/characters/faceicon/FI_${model}.webp`,
          id: model,
          domain: 'characters',
        },
      );
    const models = [
      cos.art ? String(cos.model) : null,
      cos.fusionArt ? String(cos.fusionModel) : null,
    ];
    for (const m of models) {
      if (!m || m === '0' || m === id) continue;
      out.push({
        kind: 'image',
        key: `images/characters/full/IMG_${m}.webp`,
        candidates: [`IMG_${m}`],
        domain: 'characters',
      });
    }
  }
  return out;
}

/** Icônes des skills d'un perso (depuis le catalogue skills). */
export function skillIconsOf(c: Record<string, unknown>, skills: Dict): string[] {
  const ids = (c.skills as string[]) ?? [];
  return ids.map((sid) => skills[sid]?.icon).filter((i): i is string => Boolean(i));
}

/**
 * Vignette de boss `MT_<icon>` sous `images/ui/boss/` — LA fabrique de ces clés
 * (monstres, boss des sources d'équipement), pour qu'elles ne s'écrivent qu'ici.
 */
function bossIconRequest(icon: string, domain: string, ext: 'webp' | 'png' = 'webp'): AssetRequest {
  return {
    kind: 'image',
    key: `images/ui/boss/MT_${icon}.${ext}`,
    candidates: [`MT_${icon}`],
    domain,
  };
}

export interface MonsterAssetOptions {
  /** Domaine du rapport de collecte (défaut `ui` ; `guides` pour les boss de guides). */
  domain?: string;
  /** Variante PNG (og:image d'un guide de boss, aperçus Discord/OG). */
  png?: boolean;
}

/**
 * Besoins d'UN monstre (réutilisé par le manifest global ET le staging restreint
 * de `stage-entities.ts`) : sa vignette `MT_<icon>` — webp, plus le PNG quand
 * `png`. Rien sans icône, ni pour une icône « 2… » : c'est un modèle de perso,
 * dont la face icon relève du domaine perso. Les calques PARTAGÉS de la vignette
 * (cadres, classes, éléments) et les icônes de skills ne dépendent pas d'un
 * monstre : ils restent aux blocs du manifest.
 */
export function monsterAssetRequests(
  m: { icon?: unknown },
  opts: MonsterAssetOptions = {},
): AssetRequest[] {
  const { icon } = m;
  if (typeof icon !== 'string' || !icon || icon.startsWith('2')) return [];
  const domain = opts.domain ?? 'ui';
  const out = [bossIconRequest(icon, domain)];
  if (opts.png) out.push(bossIconRequest(icon, domain, 'png'));
  return out;
}

/**
 * Tuile d'équipement sous `images/equipment/` — webp, plus la variante PNG
 * (og:image des pages détail, aperçus Discord/OG) quand `og`. Icône absente →
 * rien. Sert aussi aux icônes qui partagent ce namespace sans être un
 * équipement (matériaux d'ascension).
 */
function equipmentIconRequests(icon: unknown, og = false): AssetRequest[] {
  if (typeof icon !== 'string' || !icon) return [];
  const request = (ext: 'webp' | 'png'): AssetRequest => ({
    kind: 'image',
    key: `images/equipment/${icon}.${ext}`,
    candidates: [icon],
    domain: 'equipment',
  });
  return og ? [request('webp'), request('png')] : [request('webp')];
}

export interface EquipmentAssetOptions {
  /** Variante PNG de la tuile (og:image) — les objets qui ont une page détail. */
  og?: boolean;
  /**
   * Catalogue des passifs (`equipment/passives.json`) : fourni, les icônes des
   * passifs DE CET objet (`passives[].id`) suivent sa tuile.
   */
  passives?: Record<string, { icon?: unknown } | undefined>;
}

/**
 * Besoins d'UN équipement — arme, amulette, talisman, pièce d'armure, EE ou
 * set (réutilisé par le manifest global ET le staging restreint de
 * `stage-entities.ts`) : sa tuile, puis les icônes de ses passifs si le
 * catalogue est fourni.
 */
export function equipmentAssetRequests(
  it: Record<string, unknown>,
  opts: EquipmentAssetOptions = {},
): AssetRequest[] {
  const out = equipmentIconRequests(it.icon, opts.og);
  if (opts.passives) {
    for (const ref of (it.passives as { id: string }[] | undefined) ?? [])
      out.push(...equipmentIconRequests(opts.passives[ref.id]?.icon));
  }
  return out;
}

/** Icônes des sprites d'items du jeu (`TI_*`), sans les copies de Syncthing. */
export function itemSpriteIcons(dir = ITEM_SPRITE_DIR): string[] {
  return readdirSync(dir)
    .filter((f) => /^TI_.*\.png$/i.test(f) && !isSyncthingFile(f))
    .map((f) => f.replace(/\.png$/i, ''));
}

/** Screenshots d'un guide : FICHIERS seulement, sans les copies de Syncthing. */
export function guideShots(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .filter((f) => f.isFile() && !isSyncthingFile(f.name))
    .map((f) => f.name);
}

export function buildAssetManifest(): AssetRequest[] {
  const characters = load('characters.json');
  const skills = load('skills.json');
  const glossaries = load('glossaries.json') as unknown as {
    elements: Record<string, unknown>;
    classes: Record<string, unknown>;
    subClasses: Record<string, unknown>;
    effects: Record<string, { icon?: string }>;
    geas?: Record<string, { icon?: string }>;
  };

  const out: AssetRequest[] = [];
  const seen = new Set<string>();
  const push = (r: AssetRequest) => {
    if (!seen.has(r.key)) {
      seen.add(r.key);
      out.push(r);
    }
  };
  const pushAll = (requests: AssetRequest[]) => {
    for (const r of requests) push(r);
  };

  // --- Personnages (+ leurs skills) ------------------------------------------
  for (const c of Object.values(characters)) {
    for (const r of characterAssetRequests(c, skillIconsOf(c, skills))) push(r);
  }

  // --- HeroFullArt (page /wallpapers) : illustrations réutilisées -------------
  // La catégorie HeroFullArt réutilise les full-arts perso (`img.full`), mais
  // son set (cf. `listHeroFullArt`) dépasse les persos JOUABLES : arts
  // alternatifs `IMG_<id>_NN` et arts de PNJ (`IMG_3000032`) que la boucle
  // ci-dessus ne demande pas. On les héberge ici sous le MÊME namespace/clé —
  // `push()` dédoublonne, donc seuls ces extras s'ajoutent (jamais deux copies
  // d'un sprite de base déjà demandé). Sans ça, ces entrées 404 sur R2.
  for (const { f } of listHeroFullArt())
    push({
      kind: 'image',
      key: `images/characters/full/${f}.webp`,
      candidates: [f],
      domain: 'characters',
    });

  // --- Effet ANIMÉ du portrait (`CUICharacterThumbnail.m_EffectHolder`) -------
  // Les textures que le shader du jeu fait défiler. Elles ne sont PAS dans le pool
  // général : `datagen:extract images` exclut explicitement `T_FX_*`, et ces
  // fichiers-là sont posés par `extract-portrait-fx.py`, qui ne sort QUE celles
  // dont les matériaux des effets rendus ont besoin. La liste vient donc de
  // `portrait-fx.json` — jamais d'un dossier balayé, sinon on pousserait les 34
  // textures du bundle pour n'en servir huit.
  for (const name of Object.keys(portraitFxTextures()))
    push({
      kind: 'image',
      key: `images/characters/portrait-fx/${name}.webp`,
      candidates: [name],
      domain: 'characters',
      lossless: true,
    });

  // --- Glossaires UI : éléments / classes / sous-classes ---------------------
  // Les icônes élément/classe du site = celles de l'ordre de tour du jeu
  // (IG_Turn_*), pas les CM_* (autres contextes d'UI).
  for (const el of Object.keys(glossaries.elements))
    push({
      kind: 'image',
      key: `images/ui/elem/IG_Turn_Element_${cap(el)}.webp`,
      candidates: [`IG_Turn_Element_${cap(el)}`],
      domain: 'ui',
    });
  // La pastille « sans élément » de l'Universal Tower (06/10/2026) : le jeu n'a
  // pas de IG_Turn_Element_* neutre, le menu de la tour porte un CM_* — pris tel
  // quel, sous son nom (pas une sixième « élément » du glossaire).
  push({
    kind: 'image',
    key: 'images/ui/elem/CM_Element_Neutral.webp',
    candidates: ['CM_Element_Neutral'],
    domain: 'ui',
  });
  // Le slug canonique diffère de l'enum du jeu (striker↔Attacker, healer↔Priest) ;
  // les sprites portent le nom d'ENUM → la clé reste au slug, candidats = enum.
  // L'inverse est DÉRIVÉ de `resolveClass` (même règle que persos/équipement)
  // sur les enums réellement présents dans les tables — pas de paire en dur.
  const classEnum: Record<string, string> = {};
  {
    const tsys = loadTextIndex('TextSystem');
    for (const r of loadTable('CharacterTemplet')) {
      const raw = slugEnum(r.Class); // CCT_ATTACKER → attacker
      if (!raw || raw === 'none') continue;
      const { slug } = resolveClass(raw, tsys);
      // Seuls les slugs canoniques ≠ enum ont besoin d'un candidat d'enum.
      if (slug !== raw && !(slug in classEnum)) classEnum[slug] = cap(raw);
    }
  }
  // Paires [slug affiché, enum du sprite] réutilisées par les vignettes MT_/CT_.
  const classSprites = Object.keys(glossaries.classes).map(
    (cl) => [cap(cl), classEnum[cl] ?? cap(cl)] as const,
  );
  for (const cl of Object.keys(glossaries.classes))
    push({
      kind: 'image',
      key: `images/ui/class/IG_Turn_Class_${cap(cl)}.webp`,
      candidates: [
        `IG_Turn_Class_${cap(cl)}`,
        ...(classEnum[cl] ? [`IG_Turn_Class_${classEnum[cl]}`] : []),
      ],
      domain: 'ui',
    });
  for (const sc of Object.keys(glossaries.subClasses))
    push({
      kind: 'image',
      key: `images/ui/class/CM_Sub_Class_${cap(sc)}.webp`,
      candidates: [`CM_Sub_Class_${cap(sc)}`],
      domain: 'ui',
    });

  // --- Effets : icône de base + replis de nommage ----------------------------
  // Extraits (glossaire) + CRÉATIONS curées (mécaniques sans texte en jeu —
  // leurs icônes sont de vrais sprites du jeu), via le loader partagé du curé.
  // Priorité aux sprites SC_* (icône nue) — les IG_* portent un cadre noir
  // opaque et ne servent qu'en repli.
  for (const e of [...Object.values(glossaries.effects), ...Object.values(loadCuratedEffects())]) {
    if (!e.icon) continue;
    push({
      kind: 'image',
      key: `images/ui/effect/${e.icon}.webp`,
      candidates: effectIconCandidates(e.icon),
      domain: 'effects',
      editorialFallback: `ui/effect/${e.icon}.webp`,
    });
  }

  // --- Geas du guild raid : une icône par famille (glossaire `geas`) ----------
  // Sprites `GD_Geis_*` (dossier `at_guildruntime`), collectés data-driven depuis
  // le pool — un seul namespace `ui/geas`, jamais de sprite recopié à la main.
  for (const g of Object.values(glossaries.geas ?? {})) {
    if (!g.icon) continue;
    push({
      kind: 'image',
      key: `images/ui/geas/${g.icon}.webp`,
      candidates: [g.icon],
      domain: 'ui',
    });
  }
  // Cadres de fond par grade (1..3) — la bordure d'intensité d'un geas.
  for (const grade of [1, 2, 3]) {
    push({
      kind: 'image',
      key: `images/ui/geas/GD_Slot_Bg_0${grade}.webp`,
      candidates: [`GD_Slot_Bg_0${grade}`],
      domain: 'ui',
    });
  }

  // --- Nœuds de quirk (Awakening) : glyphes + cadre hexagonal du main ---------
  // Chaque nœud du guide `quirk` porte un glyphe blanc (`CM_Gift_*Node_*`) posé
  // sur un disque sombre teinté par sa couleur de jeu ; le main node reprend le
  // cadre hexagonal `CM_Gift_MainNode_Bg`. On collecte les glyphes RÉELLEMENT
  // référencés par `quirks.json` (namespace unique `ui/quirk`).
  {
    const quirks = load('quirks.json') as unknown as QuirksData;
    const icons = new Set<string>(['CM_Gift_MainNode_Bg']);
    for (const c of quirks.categories)
      for (const tr of c.trees) for (const n of tr.nodes) if (n.icon) icons.add(n.icon);
    for (const icon of [...icons].sort())
      push({
        kind: 'image',
        key: `images/ui/quirk/${icon}.webp`,
        candidates: [icon],
        domain: 'ui',
      });
  }

  // --- Icônes illustratives du guide « Stats & Combat » ----------------------
  // Bouton d'ordre de tour + skills de champ d'arène (exemples du guide). La
  // flèche de priorité (`SC_Buff_Effect_Increase_Priority`) est déjà dans
  // `ui/effect`, on ne la redéclare pas.
  for (const icon of ['IG_Menu_Btn_Action', 'Skill_PVP_LeagueBuff_01', 'Skill_PVP_Penalty'])
    push({
      kind: 'image',
      key: `images/ui/combat/${icon}.webp`,
      candidates: [icon],
      domain: 'ui',
    });

  // --- UI de l'attaque en chaîne (outil team-planner) -------------------------
  // Slot d'équipe vide, cercle de sélection, masque de colonne d'ordre de
  // chaîne, fonds d'icônes d'effet (bleu buff / rouge debuff / gris désactivé)
  // — servis par `img.skillchain`, namespace unique ui/skillchain. Repli pool
  // hérité : `T_FX_SkillChain_Mask` est une texture de VFX absente des bundles
  // qu'on extrait — l'ancien pool (même chemin relatif) porte les six sprites.
  for (const icon of [
    'TI_Slot_Empty',
    'T_Tame_Select',
    'T_FX_SkillChain_Mask',
    'SC_Whole_Blue_Bg',
    'SC_Whole_Red_Bg',
    'SC_Whole_Disable',
  ])
    push({
      kind: 'image',
      key: `images/ui/skillchain/${icon}.webp`,
      candidates: [icon],
      domain: 'ui',
      editorialFallback: `ui/skillchain/${icon}.webp`,
    });

  // --- Domaine équipement : pages /equipment ---------------------------------
  // Familles AFFICHABLES (grade unique aux paliers hauts), pièces de sets,
  // icônes de sets/passifs, cadres de rareté, boss des sources curées.
  {
    const tables = {
      weapon: load('equipment/weapon.json'),
      accessory: load('equipment/accessory.json'),
      talisman: load('equipment/talisman.json'),
      helmet: load('equipment/helmet.json'),
      armor: load('equipment/armor.json'),
      gloves: load('equipment/gloves.json'),
      shoes: load('equipment/shoes.json'),
      ee: load('equipment/ee.json'),
    };
    const passives = load('equipment/passives.json') as Record<string, { icon?: string }>;
    // Les demandes d'UN objet viennent de `equipmentAssetRequests` (la même
    // fonction que le staging restreint) ; `og` = variante PNG, og:image des
    // pages détail équipement (aperçus Discord/OG).
    const pushOgItem = (it: Record<string, unknown>) =>
      pushAll(equipmentAssetRequests(it, { og: true }));
    // Objets dont les icônes de passifs sont demandées — posées APRÈS toutes
    // les tuiles (plus bas), dans l'ordre où les objets sont rencontrés ici.
    const withPassives: Record<string, unknown>[] = [];
    const collectPassives = (it: Record<string, unknown>) => withPassives.push(it);
    // Familles de wiki (la règle d'affichabilité vit dans families.json).
    const families = load('equipment/families.json') as unknown as Record<
      'weapon' | 'accessory' | 'talisman',
      { topId: string; ids: string[]; wiki: boolean }[]
    >;
    for (const slot of ['weapon', 'accessory', 'talisman'] as const) {
      for (const f of families[slot]) {
        if (!f.wiki) continue;
        const top = tables[slot][f.topId];
        // PNG og pour TOUS les membres du palier max, pas que la tête : les
        // familles multi-classes (Briareos/Gorgon) publient une fiche PAR
        // variante, chacune sa tuile (push() dédoublonne les icônes partagées).
        for (const id of f.ids) {
          const it = tables[slot][id];
          if (it.star !== top.star) continue;
          pushOgItem(it);
          // Passifs de CHAQUE variante (Briareos/Gorgon en ont un par classe).
          collectPassives(it);
        }
      }
    }
    // EE : tous ; pièces d'armure des sets : paliers hauts (icônes partagées).
    for (const it of Object.values(tables.ee)) collectPassives(it);
    for (const slot of ['helmet', 'armor', 'gloves', 'shoes'] as const) {
      for (const it of Object.values(tables[slot])) {
        if (it.grade === 'unique' && Number(it.star) >= 6) pushOgItem(it);
      }
    }
    // TOUTES les icônes d'équipement (webp) : les sprites sont des tuiles de
    // TIER partagées (petit ensemble distinct malgré des milliers de pièces), à
    // disposition pour toute référence hors pages détail — ex. les équipements
    // vendus en shop (guide shop-priorities). Les pages détail ont EN PLUS la
    // variante PNG (og:image) via pushOgItem ci-dessus ; push() dédoublonne.
    for (const slot of [
      'weapon',
      'accessory',
      'talisman',
      'helmet',
      'armor',
      'gloves',
      'shoes',
      'ee',
    ] as const) {
      for (const it of Object.values(tables[slot])) pushAll(equipmentAssetRequests(it));
    }
    for (const s of Object.values(load('equipment/sets.json'))) pushAll(equipmentAssetRequests(s));
    // Icônes des passifs : la tuile de l'objet, déjà posée, est dédoublonnée.
    for (const it of withPassives) pushAll(equipmentAssetRequests(it, { passives }));
    // Icônes de stats du jeu (table unique STAT_ICON — src/lib/stats) + icône
    // du Combat Power (fiche perso).
    for (const sprite of new Set([...Object.values(STAT_ICON), 'CM_Icon_Power']))
      push({
        kind: 'image',
        key: `images/ui/stat/${sprite}.webp`,
        candidates: [sprite],
        domain: 'ui',
      });
    // Cadres de rareté des tuiles d'items + étoile singularity (détail à venir).
    for (const frame of ['Normal', 'Magic', 'Rare', 'Unique', 'Singularity'])
      push({
        kind: 'image',
        key: `images/ui/bg/TI_Slot_${frame}.webp`,
        candidates: [`TI_Slot_${frame}`],
        domain: 'ui',
      });
    // Matériaux d'ascension Singularity (coûts de la page détail), relance comprise
    // (guide Gear).
    {
      const enh = load('equipment/enhance.json') as unknown as {
        singularity: {
          activation: { materials: { icon: string }[] };
          steps: { materials: { icon: string }[] }[];
          reroll: { materials: { icon: string }[] };
        };
      };
      for (const m of [
        ...enh.singularity.activation.materials,
        ...enh.singularity.steps.flatMap((s) => s.materials),
        ...enh.singularity.reroll.materials,
      ])
        pushAll(equipmentIconRequests(m.icon));
    }
    // Boss des sources d'obtention (résolus par le build depuis le curé).
    // `icon` = FaceIconID BRUT (même convention que monsters.json) — le
    // préfixe sprite `MT_` s'applique ici, comme au rendu.
    for (const b of Object.values(load('equipment/bosses.json'))) {
      if (typeof b.icon === 'string' && b.icon) push(bossIconRequest(b.icon, 'ui'));
    }
  }

  // --- Gear reco : icônes des équipements réellement recommandés -------------
  // Collecte CIBLÉE : uniquement les ids référencés par la couche curée
  // (gear-reco + presets), pas les ~850 items du jeu. Curés absents → rien à
  // collecter ; curé CASSÉ → lève (un seul `catch` avalait les deux, ET les
  // quatre tables generated lues juste après).
  const reco = readCuratedJson<
    Record<
      string,
      {
        weapons?: { id: string }[];
        amulets?: { id: string }[];
        talismans?: string[];
        sets?: { preset?: string; pieces?: { set: string }[] }[];
      }[]
    >
  >('data/curated/gear-reco.json');
  const presets = readCuratedJson<{
    talismans: Record<string, string[]>;
    sets: Record<string, { set: string }[]>;
  }>('data/curated/gear-presets.json');
  if (reco && presets) {
    const equip = (file: string) =>
      JSON.parse(readFileSync(resolve(`data/generated/equipment/${file}`), 'utf8')) as Record<
        string,
        { icon?: string }
      >;
    const tables = {
      weapons: equip('weapon.json'),
      amulets: equip('accessory.json'),
      talismans: equip('talisman.json'),
    };
    const setsTable = equip('sets.json');
    const wanted: Record<keyof typeof tables, Set<string>> = {
      weapons: new Set(),
      amulets: new Set(),
      talismans: new Set(),
    };
    const wantedSets = new Set<string>();
    for (const ids of Object.values(presets.talismans)) ids.forEach((i) => wanted.talismans.add(i));
    for (const combo of Object.values(presets.sets)) combo.forEach((p) => wantedSets.add(p.set));
    for (const builds of Object.values(reco))
      for (const b of builds) {
        b.weapons?.forEach((w) => wanted.weapons.add(w.id));
        b.amulets?.forEach((a) => wanted.amulets.add(a.id));
        b.talismans?.forEach((tl) => !tl.startsWith('$') && wanted.talismans.add(tl));
        b.sets?.forEach((c) => c.pieces?.forEach((p) => wantedSets.add(p.set)));
      }
    for (const [kind, ids] of Object.entries(wanted) as [keyof typeof tables, Set<string>][])
      for (const id of ids) pushAll(equipmentAssetRequests(tables[kind][id] ?? {}));
    for (const id of wantedSets) {
      const icon = setsTable[id]?.icon;
      if (icon)
        push({
          kind: 'image',
          key: `images/ui/effect/${icon}.webp`,
          candidates: [icon],
          domain: 'ui',
        });
    }
  }

  // --- UI statique de la fiche perso (apparence portée de l'ancien site) -----
  // Traits de titres, étoiles, onglets d'évolution, rangs, bursts, stats…
  const UI_SPRITES: Array<[dir: string, names: string[]]> = [
    [
      'common',
      [
        'CM_Result_Victory_Bg',
        'CM_Result_Victory_Line',
        'CM_Gradation_Bg',
        'CM_Gauge_CharacterInfo',
        'CM_Gauge_AccountInfo',
        'CM_Desc_Bg',
      ],
    ],
    [
      'star',
      [
        'CM_icon_star_y',
        'CM_Character_Thumbnail_Star_Slot',
        'CM_Star_Singularity',
        // Étoiles de transcendance (couleurs déclarées par le jeu).
        'CM_icon_star_w',
        'CM_icon_star_o',
        'CM_icon_star_r',
        'CM_icon_star_v',
        // PORTRAIT (`CUICharacterLongThumbnail`, cf. src/components/character/Portrait).
        // L'étoile ÉTEINTE de son rail vertical : le portrait montre six
        // emplacements en creux et allume ceux qui sont acquis, là où la vignette
        // carrée n'affiche que les étoiles allumées. `_B` n'est pas `_w` — le
        // prefab pointe bien ce sprite-ci.
        'CM_icon_star_B',
        // Le voile de `SetDim` (état grisé), aux dimensions exactes du cadre.
        'CM_Character_Thumbnail_Dim',
      ],
    ],
    ['evo', ['CM_Evolution_Tab', 'CM_Evolution_Tab_Select']],
    // NB : les rangs `IG_Event_Rank_*` NE sont PAS collectés ici. Les sprites du
    // jeu sont minuscules ; Sevih a upscalé/retravaillé les siens pour l'ancien
    // site. On les ramène donc en éditorial depuis ce pool (voir plus bas).
    [
      'skills',
      ['CM_Skill_Icon_Burst', 'IG_Button_Burst_01', 'IG_Button_Burst_02', 'IG_Button_Burst_03'],
    ],
    [
      // Chaîne (fiche perso) + les 5 icônes du menu principal (contrat
      // src/lib/nav.ts — mêmes sprites que sur l'ancien site).
      'nav',
      [
        'IG_Chain_Arrow',
        'CM_EtcMenu_Colleague',
        'CM_EtcMenu_Inventory',
        'CM_Mission_Icon_Daily',
        'CM_EtcMenu_Setting',
        'CM_EtcMenu_Character_Book',
      ],
    ],
    [
      // Sprites de la carte Monad Gate : 11 icônes de nœud + le trait de liaison
      // et l'anneau de nœud (rendu des cartes de route, `img.monad`).
      'monad',
      [
        ...Array.from(
          { length: 11 },
          (_, i) => `CM_Monad_Node_Icon_${String(i + 1).padStart(2, '0')}`,
        ),
        'CM_Monad_Box_Line',
        'CM_Monad_Node_Circle',
      ],
    ],
    [
      'effect',
      [
        'CM_Stat_Icon_ATK',
        'CM_Stat_Icon_DEF',
        'CM_Stat_Icon_HP',
        'CM_Stat_Icon_SPEED',
        'CM_Stat_Icon_CRITICAL',
        'CM_Stat_Icon_CRITICAL_DMG',
        'CM_Stat_Icon_CHANCE',
        'CM_Stat_Icon_RESIST',
        'CM_Stat_Icon_DMG_INCREASE',
        'CM_Stat_Icon_ENEMY_DMG_REDUCE',
      ],
    ],
  ];
  for (const [dir, names] of UI_SPRITES)
    for (const name of names)
      push({
        kind: 'image',
        key: `images/ui/${dir}/${name}.webp`,
        candidates: [name],
        domain: 'ui',
      });
  // Cartes de persos : badges de recrutement — SOURCE ÉDITORIALE EXCLUSIVE
  // (`candidates: []` → jamais l'extraction du jeu, cf. `data/editorial/`).
  //
  // POURQUOI (constat Sevih 2026-07-21) : le jeu ne porte que 3 des 5 sprites
  // (Seasonal/Premium/Fes ; Collab et Free n'existent pas côté client). Les
  // prendre du jeu quand ils s'y trouvent donnait une SÉRIE DÉPAREILLÉE — trois
  // badges au sprite du jeu, deux au visuel wiki, côte à côte sur la même
  // carte. Les cinq viennent donc du pool éditorial, versionné dans le repo :
  // même série, et plus rien à aller chercher ailleurs (le repli hérité ne
  // résolvait d'ailleurs PAS ici — il n'y porte que des .png quand la copie
  // éditoriale est brute, sans conversion).
  for (const name of [
    'CM_Recruit_Tag_Collab',
    'CM_Recruit_Tag_Seasonal',
    'CM_Recruit_Tag_Premium',
    'CM_Recruit_Tag_Free',
    'CM_Recruit_Tag_Fes',
  ])
    push({
      kind: 'image',
      key: `images/ui/recruit/${name}.webp`,
      candidates: [],
      domain: 'ui',
      editorialFallback: `ui/recruit/${name}.webp`,
    });
  push({
    kind: 'image',
    key: 'images/ui/tags/CT_Core_Icon.webp',
    candidates: ['CT_Core_Icon'],
    domain: 'ui',
    editorialFallback: 'ui/tags/CT_Core_Icon.webp',
  });
  // Bannière BOSS des portraits de cible (damage calculator).
  push({
    kind: 'image',
    key: 'images/ui/tags/MT_Boss.webp',
    candidates: ['MT_Boss'],
    domain: 'ui',
    editorialFallback: 'ui/tags/MT_Boss.webp',
  });
  // Boutons de bannière du guide « Banners & Mileage » — DATA-DRIVEN : les
  // sprites (BannerImageName) sortent de recruit.json, même namespace que les
  // badges (un sprite de recrutement = ui/recruit, jamais de copie éditoriale).
  // Repli hérité : le dossier banner de l'ancien guide porte les mêmes sprites.
  const recruit = load('recruit.json') as unknown as { kinds: Array<{ bannerImage?: string }> };
  for (const { bannerImage } of recruit.kinds) {
    if (!bannerImage) continue;
    push({
      kind: 'image',
      key: `images/ui/recruit/${bannerImage}.webp`,
      candidates: [bannerImage],
      domain: 'ui',
      editorialFallback: `guides/general-guides/banner/${bannerImage}.webp`,
    });
  }
  push({
    kind: 'image',
    key: 'images/items/CM_Goods_Gold.webp',
    candidates: ['CM_Goods_Gold'],
    domain: 'ui',
  });
  // Progress tracker : boutons d'action (réglages / export / reset / atelier)…
  for (const name of [
    'CM_Agit_Facility',
    'CM_Agit_Retention',
    'CM_Guild_Management',
    'CM_Agit_Crafting',
  ])
    push({
      kind: 'image',
      key: `images/ui/nav/${name}.webp`,
      candidates: [name],
      domain: 'ui',
    });
  // … + la monnaie de guilde (en-têtes de la hiérarchie boutique de l'outil ;
  // les autres monnaies sont déjà là via le catalogue d'items).
  push({
    kind: 'image',
    key: 'images/items/CM_Goods_Guild_Coin.webp',
    candidates: ['CM_Goods_Guild_Coin'],
    domain: 'ui',
  });
  // Monstres RÉFÉRENCÉS par une rencontre — TOUS types confondus, dédupliqués
  // par icône. Deux consommateurs : le pool des boss du tier-list-maker
  // (`type: 'boss'`, même règle que son wrapper) et le picker de cible du
  // damage calculator, qui liste depuis le 06/08/2026 les VAGUES complètes
  // des stages d'histoire — chaque renfort (`type: 'monster'`) a son portrait,
  // sinon 404 (`MT_4041041`, remarque Sevih). Icône « 2… » = modèle de perso
  // (face icon, dédupliquée par clé avec le domaine perso) ; sinon vignette
  // MT_ sous le namespace boss existant (même clé que guides/sources — jamais
  // deux copies).
  {
    const monsters = load('monsters.json') as Record<string, { type?: string; icon?: string }>;
    const encounters = load('encounters.json') as Record<string, { monsters?: { id: string }[] }>;
    const referenced = new Set<string>();
    for (const enc of Object.values(encounters))
      for (const mo of enc.monsters ?? []) referenced.add(mo.id);
    const seenBossIcons = new Set<string>();
    for (const [mid, m] of Object.entries(monsters)) {
      if (!m.icon || !referenced.has(mid) || seenBossIcons.has(m.icon)) continue;
      seenBossIcons.add(m.icon);
      if (m.icon.startsWith('2'))
        push({
          kind: 'face-icon',
          key: `images/characters/faceicon/FI_${m.icon}.webp`,
          id: m.icon,
          domain: 'characters',
        });
      else pushAll(monsterAssetRequests(m));
    }
    // Fonds des vignettes MONSTRE (at_thumbnailmonsterruntime) : Normal / Magic
    // / Rare, posés SOUS le portrait (`img.monsterSlotByType`), même namespace
    // que les vignettes qu'ils encadrent.
    for (const frame of ['Normal', 'Magic', 'Rare'])
      push({
        kind: 'image',
        key: `images/ui/boss/MT_Slot_${frame}.webp`,
        candidates: [`MT_Slot_${frame}`],
        domain: 'ui',
      });
    // Les AUTRES calques de la vignette monstre du jeu (prefab
    // `prefabs/ui/uimonsterthumbnail`, rendu par `Thumbnail`) : ombre du bas,
    // vignetage, étoile de rareté.
    //
    // Élément et classe viennent d'ICI et pas de `images/ui/elem|class` : le jeu
    // a DEUX jeux de sprites distincts (les `IG_Turn_*` de l'ordre de tour que
    // sert le reste du site, et les `MT_*` de la vignette). Ce ne sont pas des
    // copies — rendus différents, et `MT_Element_Light` ne fait même pas la même
    // taille (43×45 contre 41×44). La vignette porte donc les siens ; c'est le
    // prefab qui dimensionne chaque boîte au sprite qu'il attend.
    // NB : pas de `MT_Slot_Level_Box`. Le prefab lui assigne bien ce sprite,
    // mais avec `m_Color.a = 0` et un CanvasRenderer qui cull les meshes
    // transparents — il n'est jamais dessiné. Le niveau tient sur ses effets de
    // texte (Outline + Shadow), pas sur une plaque.
    for (const sprite of [
      'MT_Slot_Bottom',
      'MT_Slot_Star',
      'CT_Slot_Dim_2', // vignetage — le prefab MONSTRE pointe bien le sprite CT_
      ...['Fire', 'Water', 'Earth', 'Light', 'Dark'].map((e) => `MT_Element_${e}`),
    ])
      push({
        kind: 'image',
        key: `images/ui/boss/${sprite}.webp`,
        candidates: [sprite],
        domain: 'ui',
      });
    // Classes : la CLÉ porte le slug canonique du site, le CANDIDAT l'enum du
    // jeu — mêmes paires (`classSprites`) que `images/ui/class/IG_Turn_Class_*`
    // plus haut, pour que `img.klass`-style `cap(slug)` marche sans table de
    // traduction au rendu.
    for (const [slug, enumName] of classSprites)
      push({
        kind: 'image',
        key: `images/ui/boss/MT_Class_${slug}.webp`,
        candidates: [`MT_Class_${enumName}`],
        domain: 'ui',
      });
    // Les MÊMES calques pour la vignette de PERSONNAGE (prefab
    // `prefabs/ui/uicharacterthumbnail`, at_thumbnailcharacterruntime) : le jeu
    // n'a qu'un composant (`CUICharacterThumbnail`) habillé de deux familles de
    // sprites, et `Thumbnail` rend les deux.
    //
    // Le fond vient ici de la RARETÉ (Magic / Rare / Unique, `m_BGObjects`
    // indexé sur le BasicStar) là où le monstre le prend du type — deux règles,
    // deux familles, un seul composant.
    //
    // Le namespace `ui/boss/` porte donc désormais des sprites de PERSO, ce que
    // son nom ne dit pas : il est historique (il a d'abord servi les portraits
    // `MT_<icon>`) et il garde tous les calques de vignette au même endroit,
    // `CT_Slot_Dim_2` compris — que le prefab MONSTRE utilise déjà. Le renommer
    // en `ui/thumbnail/` laisserait autant d'orphelins sur R2 (le push ne
    // supprime rien : `rclone delete` est un geste manuel), donc c'est un
    // ménage à décider pour lui-même, pas un effet de bord d'un rendu.
    //
    // `CT_Slot_Bottom` et `MT_Slot_Bottom` sont identiques OCTET POUR OCTET, de
    // même que `CT_Slot_Unique` et `MT_Slot_Rare` : on les collecte quand même.
    // D'abord parce que l'égalité des bitmaps ne fait pas l'égalité des rendus —
    // le `m_Border` du CT_Slot_Bottom vaut 28 et celui du MT_ zéro, donc l'un se
    // découpe en 9-slice quand l'autre s'étire, et ça ne se voit dans AUCUN des
    // deux fichiers. Ensuite parce qu'un renvoi implicite d'une famille à
    // l'autre casserait en biais le jour où le jeu en retouche un seul.
    //
    // NB : ni `CT_Slot_Level_Bg` (même piège que `MT_Slot_Level_Box` : alpha 0 +
    // cull, jamais dessiné), ni `CT_Slot_Dim` (124×124 — c'est `m_DimImage`,
    // l'état grisé allumé par `SetDim`, pas le vignetage fixe), ni `CT_Slot_Box`
    // (le `DefaultBG`, lui aussi à alpha 0).
    for (const sprite of [
      ...['Magic', 'Rare', 'Unique'].map((f) => `CT_Slot_${f}`),
      'CT_Slot_Bottom',
      'CT_Slot_Boss',
      ...['Fire', 'Water', 'Earth', 'Light', 'Dark'].map((e) => `CT_Element_${e}`),
      // Badge « synchronisé » du PORTRAIT (`m_SynchroObj`, 34×34) — présent dans
      // le seul habillage `mainPage`, cf. src/components/character/Portrait.
      'CT_Sync_Icon',
    ])
      push({
        kind: 'image',
        key: `images/ui/boss/${sprite}.webp`,
        candidates: [sprite],
        domain: 'ui',
      });
    for (const [slug, enumName] of classSprites)
      push({
        kind: 'image',
        key: `images/ui/boss/CT_Class_${slug}.webp`,
        candidates: [`CT_Class_${enumName}`],
        domain: 'ui',
      });
  }
  // Catalogue d'items UNIFIÉ : TOUTES les icônes déclarées (items + monnaies +
  // costumes + overrides/créations curés) sous le namespace `images/items/`. Un
  // item est référençable partout (fiches perso, cadeaux, rewards de promo-codes,
  // outils admin…). Collecter à la source (le catalogue = donnée, pas les 11k
  // sprites du jeu) évite les 404 ; les icônes sans sprite remontent au rapport.
  for (const icon of new Set(
    Object.values(buildItemCatalog())
      .map((e) => e.icon)
      .filter((i): i is string => Boolean(i) && !ITEM_ICON_BLACKLIST.has(i)),
  ))
    push({
      kind: 'image',
      key: `images/items/${icon}.webp`,
      candidates: [icon],
      domain: 'items',
    });
  // TOUS les sprites d'items du jeu (`TI_*`), y compris ceux pas encore
  // rattachés à un item : l'admin (Editor › Item) les liste comme « à rentrer »
  // et doit pouvoir les prévisualiser.
  try {
    for (const icon of itemSpriteIcons()) {
      push({
        kind: 'image',
        key: `images/items/${icon}.webp`,
        candidates: [icon],
        domain: 'items',
      });
    }
  } catch {
    /* sprites pas extraits */
  }

  // --- Guides : icônes de catégories + icônes des meta.json ------------------
  // Namespace UNIQUE `images/ui/guides/` (dédoublonné par clé — un sprite
  // partagé par N guides n'est stocké qu'une fois). Collecte DATA-DRIVEN :
  // catégories déclarées + scan des guides — jamais de liste manuelle. Les
  // visuels de boss ne passent PAS ici (référencés par `bossId`, namespace
  // boss existant) pour ne pas dupliquer un sprite entre namespaces.
  //
  // LES ICÔNES DE CATÉGORIE VIENNENT DU POOL ÉDITORIAL, PAS DE L'EXTRACTION.
  //
  // Ce sont des icônes de MENU, et le jeu remanie ses menus : il a déjà réutilisé
  // `CM_Adventure_Cooperation`, `CM_Adventure_WorldBoss` et
  // `CM_Adventure_MonadGate` pour des vignettes de décor de 224×140 là où
  // c'étaient des icônes de ~80 px. Extraites telles quelles, elles donnaient des
  // paysages en guise d'icônes de menu sur /guides — et le sprite ÉTANT présent,
  // `editorialFallback` (qui ne se déclenche qu'en cas d'absence) ne voyait rien.
  //
  // Une liste d'exceptions aurait dérivé au premier remaniement suivant : c'est
  // une course qu'on ne gagne pas. Le pool éditorial est FIGÉ (hérité de
  // l'ancien site, rapatrié dans `data/editorial` le 22/07) et ces douze y sont
  // toutes — c'est notre chrome de navigation, pas de la donnée de jeu, et il n'a
  // aucune raison de suivre les refontes d'UI de l'éditeur.
  // Entrée ajoutée depuis le gel, pour le Chaos Rift (1.4.23), qui n'a AUCUN
  // glyphe de menu : `CM_Irregular_Annihilate` (sceau 176×176 de
  // `outgame/re_common`, converti tel quel en webp q90), choisie par sevih le
  // 11/12/2026.
  //
  // Même règle pour les BANNIÈRES des guides (`T_Banner_*` du meta.json) : toute
  // icône que le pool possède vient de l'UI déjà validée à l'écran, pas d'une
  // clé de sprite qu'on espère encore intacte côté jeu. L'extraction ne sert
  // que pour ce qu'un pool figé ne PEUT pas avoir : les bannières du contenu
  // sorti après le gel.
  const guides = listGuides();
  const editorialPool = resolve('data/editorial');
  for (const icon of new Set(Object.values(GUIDE_CATEGORIES).map((c) => c.icon)))
    push({
      kind: 'editorial',
      key: `images/ui/guides/${icon}.webp`,
      source: `guides/${icon}.webp`,
      domain: 'guides',
    });
  // L'ART de vue d'une catégorie (fond de carte irregular…) suit la même règle
  // que les icônes de meta : le pool hérité s'il l'a, l'extraction pour l'inédit.
  const categoryArts = Object.keys(GUIDE_CATEGORIES).flatMap(
    (slug) => categoryArt(slug as GuideCategorySlug) ?? [],
  );
  // Cartes promotion (adventure-license) : l'icône du meta est la face
  // VERROUILLÉE (`*_Lock`) ; la face révélée (`*_Open`) s'en dérive et se
  // collecte avec — la vue retourne la carte, il lui faut les deux sprites.
  const guideIcons = guides
    .map((g) => g.icon)
    .flatMap((icon) => (icon.endsWith('_Lock') ? [icon, icon.replace(/_Lock$/, '_Open')] : [icon]));
  // Bannières de l'écran Teams de gear-solver (`solver/team-bosses.json`, ajout
  // du 16/12/2026) : même namespace que les icônes de guides, pour qu'un World
  // Boss ou un raid SANS guide ait aussi la sienne sur R2. Fichier absent avant
  // sa promotion : rien à collecter. Les icônes de mode sont celles des
  // catégories, déjà poussées ci-dessus.
  const teamBossesPath = resolve('data/generated/solver/team-bosses.json');
  const teamBanners = existsSync(teamBossesPath)
    ? (
        JSON.parse(readFileSync(teamBossesPath, 'utf8')) as {
          modes: { bosses: { image: string }[] }[];
        }
      ).modes
        .flatMap((m) => m.bosses.map((b) => b.image))
        .filter((p) => p.startsWith('ui/guides/'))
        .map((p) => p.slice('ui/guides/'.length))
    : [];
  for (const icon of new Set([...guideIcons, ...categoryArts, ...teamBanners])) {
    const pooled = existsSync(resolve(editorialPool, `guides/${icon}.webp`));
    push(
      pooled
        ? {
            kind: 'editorial',
            key: `images/ui/guides/${icon}.webp`,
            source: `guides/${icon}.webp`,
            domain: 'guides',
          }
        : {
            kind: 'image',
            key: `images/ui/guides/${icon}.webp`,
            candidates: [icon],
            domain: 'guides',
          },
    );
  }
  // Variante PNG : og:image des guides SANS boss ni ogImage explicite — leur
  // carte de partage est l'icône du meta (cf. generateMetadata de la page
  // détail), et les aperçus Discord/OG digèrent mal le WebP (même règle que
  // faceicon/EE/boss). EXACTEMENT le sous-ensemble que la page utilise — même
  // prédicat qu'elle (`guideBossMonster`, qui dérive aussi le boss de phase 2
  // des guild raids sans `bossId`) : un guide à boss partage le portrait du
  // boss, un ogImage explicite prime — pas de PNG orphelin sur R2 pour eux.
  // Même résolution de source que le webp ; la conversion webp(pool)→png vit
  // dans stage.ts (branche `editorial`).
  for (const icon of new Set(
    guides.filter((g) => !guideBossMonster(g) && !g.ogImage).map((g) => g.icon),
  )) {
    const pooled = existsSync(resolve(editorialPool, `guides/${icon}.webp`));
    push(
      pooled
        ? {
            kind: 'editorial',
            key: `images/ui/guides/${icon}.png`,
            source: `guides/${icon}.webp`,
            domain: 'guides',
          }
        : {
            kind: 'image',
            key: `images/ui/guides/${icon}.png`,
            candidates: [icon],
            domain: 'guides',
          },
    );
  }
  // SCREENSHOTS ÉDITORIAUX des guides (`data/editorial/guides/<slug>/…`) —
  // visuels qui n'existent pas dans le jeu (captures de roadmap, schémas…).
  // Collecte par SCAN du pool : déposer un fichier suffit, aucune liste à
  // tenir. Clé publique = `images/guides/<slug>/<fichier>` (cf. `img.guideShot`).
  {
    const pool = resolve('data/editorial/guides');
    if (existsSync(pool)) {
      for (const dir of readdirSync(pool, { withFileTypes: true })) {
        if (!dir.isDirectory()) continue;
        // Fichiers seulement : un sous-dossier (ex. `general-guides/banner/`,
        // sprites servis par leur `editorialFallback`) n'est pas un screenshot.
        for (const shot of guideShots(resolve(pool, dir.name))) {
          push({
            kind: 'editorial',
            key: `images/guides/${dir.name}/${shot}`,
            source: `guides/${dir.name}/${shot}`,
            domain: 'guides',
          });
        }
      }
    }
  }
  // --- Chaos Rift (guides) : icônes d'effets de boss et vignettes de boss -----
  // DATA-DRIVEN depuis `chaos-rift.json` : `bossBuffs[].icon` (sprites
  // `CM_Chaos_Lift_Buff_Icon_Red_*` de re_common ; le `_Blue` n'est référencé
  // par aucun effet) et `choices[].image` (`ChaosDungeonButtonImg`, textures
  // `T_Chaos_Lift_*` de texture/chaoslift). Namespace propre
  // `images/ui/chaos-rift/{buff,boss}/` (clés convenues avec guides le 10/12) :
  // la vignette n'est pas le portrait `MT_*` du namespace boss. Les 11 vignettes
  // existent AUSSI sous `images/ui/guides/` (icône du meta de chaque guide, lue
  // par le site) : doublon gardé exprès, 299 Ko. Cette copie-ci sert Gear Solver
  // (`solver/team-bosses.json`), y compris pour un boss qui n'a pas de guide.
  {
    const chaos = load('chaos-rift.json') as unknown as ChaosRiftFile;
    for (const icon of new Set(chaos.bossBuffs.map((b) => b.icon)))
      push({
        kind: 'image',
        key: `images/ui/chaos-rift/buff/${icon}.webp`,
        candidates: [icon],
        domain: 'guides',
      });
    const images = Object.values(chaos.groups).flatMap((g) =>
      g.waves.flatMap((w) => w.choices.flatMap((c) => c.image ?? [])),
    );
    for (const image of new Set(images))
      push({
        kind: 'image',
        key: `images/ui/chaos-rift/boss/${image}.webp`,
        candidates: [image],
        domain: 'guides',
      });
  }
  // --- Very Hard (guides) : icône Regional Resonance des cartes de stage ------
  // Sprite FIXE de l'UI (`CM_Story_Icon_Resonance`, 54×54, re_common) : aucune
  // table ne le cite, d'où une entrée nommée et non dérivée de `very-hard.json`.
  // Namespace `images/ui/very-hard/`, même famille que `chaos-rift/` (demande de
  // sevih du 11/12/2026, clé proposée par guides).
  push({
    kind: 'image',
    key: 'images/ui/very-hard/CM_Story_Icon_Resonance.webp',
    candidates: ['CM_Story_Icon_Resonance'],
    domain: 'guides',
  });
  // Boss liés aux guides (`meta.json` → bossId, convention : le boss COURANT) :
  // portrait sous le namespace boss EXISTANT (même clé que les sources
  // d'équipement → jamais deux copies) + icônes de ses skills sous le
  // namespace skills commun aux personnages. Icône commençant par « 2 » =
  // modèle de perso réutilisé → face icon déjà produite par le domaine perso.
  {
    const monsters = load('monsters.json') as Record<
      string,
      { icon?: string; skills?: string[] } | undefined
    >;
    const monsterSkills = load('monster-skills.json') as Record<
      string,
      { icon?: string } | undefined
    >;
    for (const g of guides) {
      // Guild raid sans `bossId` : son boss de phase 2, dérivé, est sa carte de
      // partage et sa vignette de journal (`guideBossMonster`) — PNG compris.
      const shared = g.bossId ? undefined : guideBossMonster(g);
      if (shared) pushAll(monsterAssetRequests(shared, { domain: 'guides', png: true }));
      if (!g.bossId) continue;
      const m = monsters[g.bossId];
      if (!m) continue;
      // Variante PNG : og:image du guide de boss (aperçus Discord/OG), même
      // convention que les faceicons de persos et les EE. Tirée UNIQUEMENT ici,
      // pour les boss qu'un guide couvre — la bibliothèque Singularity affiche
      // aussi des boss sans guide, qui n'ont donc pas de carte à partager.
      pushAll(monsterAssetRequests(m, { domain: 'guides', png: true }));
      for (const sid of m.skills ?? []) {
        const icon = monsterSkills[sid]?.icon;
        if (icon)
          push({
            kind: 'image',
            key: `images/characters/skills/${icon}.webp`,
            candidates: [icon],
            domain: 'guides',
          });
      }
    }
  }

  // VARIANTES DE DIFFICULTÉ des boss de guides : les panneaux de rencontre
  // affichent TOUT le groupe de combat (ligues du world boss, stages…), et
  // chaque variante a son PROPRE kit — souvent avec des icônes qui
  // n'appartiennent à aucun personnage (Skill_Second_2100090 : le S2 de la
  // Dahlia de ligue Hard, 4086020). Collecte data-driven, DEUX sources de
  // groupes de combat (`encounters.group`) → monstres → portrait + skills :
  //   - les groupes atteints par les SPAWNS du bossId du guide ;
  //   - les groupes que le guide DÉCLARE lui-même et qu'aucun spawn du bossId
  //     n'atteint : `meta.group` (modes permanents) et les groupes des
  //     `config.json` de version (guild raid : subA/subB/main). Le boss
  //     principal d'un guild raid ne spawne QUE dans `main` — sans cette source,
  //     les SOUS-BOSS (leurs vignettes `MT_` + icônes de skills) tombent en 404.
  // On ne retient d'un config.json que les chaînes qui SONT des groupes connus
  // d'encounters — jamais un nom de champ en dur (les `videos` et autres valeurs
  // passent au travers du filtre).
  {
    const monsters = load('monsters.json') as Record<
      string,
      { icon?: string; skills?: string[]; spawns?: Array<{ dungeon: string }> } | undefined
    >;
    const monsterSkills = load('monster-skills.json') as Record<
      string,
      { icon?: string } | undefined
    >;
    const encounters = load('encounters.json') as Record<
      string,
      { group?: string; monsters?: Array<{ id: string }> } | undefined
    >;
    const groupMonsters = new Map<string, Set<string>>();
    const groupOf = new Map<string, string>();
    for (const [did, d] of Object.entries(encounters)) {
      if (!d?.group) continue;
      groupOf.set(did, d.group);
      const set = groupMonsters.get(d.group) ?? new Set<string>();
      for (const dm of d.monsters ?? []) set.add(dm.id);
      groupMonsters.set(d.group, set);
    }
    // Groupes DÉCLARÉS par un guide (hors spawns du bossId) : `meta.group` +
    // valeurs des `config.json` de version qui sont de vrais groupes connus.
    const declaredGroups = (g: Guide): string[] => {
      const found = new Set<string>();
      if (g.group && groupMonsters.has(g.group)) found.add(g.group);
      for (const v of g.versions) {
        const cfg = readGuideVersionFile<Record<string, unknown>>(g, v.key, 'config.json');
        if (!cfg) continue;
        for (const val of Object.values(cfg))
          if (typeof val === 'string' && groupMonsters.has(val)) found.add(val);
      }
      return [...found];
    };
    for (const g of guides) {
      const variants = new Set<string>();
      for (const s of g.bossId ? (monsters[g.bossId]?.spawns ?? []) : []) {
        const grp = groupOf.get(s.dungeon);
        if (grp) for (const id of groupMonsters.get(grp) ?? []) variants.add(id);
      }
      for (const grp of declaredGroups(g))
        for (const id of groupMonsters.get(grp) ?? []) variants.add(id);
      for (const id of variants) {
        const m = monsters[id];
        if (!m) continue;
        pushAll(monsterAssetRequests(m, { domain: 'guides' }));
        for (const sid of m.skills ?? []) {
          const icon = monsterSkills[sid]?.icon;
          if (icon)
            push({
              kind: 'image',
              key: `images/characters/skills/${icon}.webp`,
              candidates: [icon],
              domain: 'guides',
            });
        }
      }
    }
  }

  // MONSTRES DES TOURS (Skyward Tower) : le guide de tour rend un panneau de
  // boss (`BossCard` → portrait + kit) par étage, et n'importe quel étage est
  // atteignable (sous-route `[floor]`). Ces monstres n'ont PAS de `group`
  // d'encounters (`towers.json` porte sa propre mécanique étages/vagues) : ni le
  // bloc `bossId` ni le bloc variantes ne les voit — d'où les 404 de portraits
  // (`MT_4151015`, Deformed Inferior Core du very hard). Collecte DATA-DRIVEN :
  // tous les ids de monstres cités dans les compositions d'étages — `waves`
  // (formations successives) ET `encounters` (pools alternatifs : les 20 étages
  // very hard ne stockent leurs monstres QUE là) → portrait + icônes de skills,
  // mêmes namespaces/dédup que les blocs de boss ci-dessus.
  {
    const monsters = load('monsters.json') as Record<
      string,
      { icon?: string; skills?: string[] } | undefined
    >;
    const monsterSkills = load('monster-skills.json') as Record<
      string,
      { icon?: string } | undefined
    >;
    type TowerFormations = Array<Array<{ id: string }>>;
    const towers = load('towers.json') as unknown as Record<
      string,
      { floors?: Array<{ waves?: TowerFormations; encounters?: TowerFormations }> } | undefined
    >;
    const ids = new Set<string>();
    for (const tower of Object.values(towers))
      for (const floor of tower?.floors ?? [])
        for (const wave of [...(floor.waves ?? []), ...(floor.encounters ?? [])])
          for (const unit of wave) ids.add(unit.id);
    for (const id of ids) {
      const m = monsters[id];
      if (!m) continue;
      // Icône commençant par « 2 » = modèle de perso réutilisé → face icon déjà
      // produite par le domaine perso (même règle que les blocs de boss).
      pushAll(monsterAssetRequests(m, { domain: 'guides' }));
      for (const sid of m.skills ?? []) {
        const icon = monsterSkills[sid]?.icon;
        if (icon)
          push({
            kind: 'image',
            key: `images/characters/skills/${icon}.webp`,
            candidates: [icon],
            domain: 'guides',
          });
      }
    }
  }

  // Boss de la ROTATION Dimensional Singularity : la vue de catégorie les
  // affiche tous (bibliothèque), y compris ceux qu'aucun guide ne couvre encore
  // — ils ne seraient donc jamais collectés par le bloc `bossId` ci-dessus.
  // Collecte DATA-DRIVEN depuis `singularity.json`, sous le namespace boss
  // EXISTANT et avec la même clé (`MT_<icon>`) : un boss déjà tiré par un guide
  // ou par une source d'équipement n'est PAS stocké une seconde fois.
  //
  // On ne collecte PAS les sprites `MT_/T_Singularity_*` que porte la table :
  // ce sont d'autres visuels du MÊME boss. La vignette de boss suffit, et un
  // second visuel par boss serait exactement le doublon qu'on refuse.
  {
    const monsters = load('monsters.json') as Record<string, { icon?: string } | undefined>;
    const rotation = load('singularity.json') as unknown as {
      groups: { bosses: { monsters: string[]; thumbnail?: string; banner?: string }[] }[];
    };
    const bosses = rotation.groups.flatMap((g) => g.bosses);
    for (const id of new Set(bosses.flatMap((b) => b.monsters)))
      pushAll(monsterAssetRequests(monsters[id] ?? {}, { domain: 'guides' }));
    // Art DÉDIÉ du mode (bannière large + avatar rond), nommé par la table
    // elle-même : on ne fabrique aucun nom de fichier. Sprites distincts du
    // portrait `MT_<icon>` ci-dessus (cadrages différents), donc pas des
    // doublons — namespace unique `images/ui/singularity/`.
    for (const sprite of new Set(
      bosses.flatMap((b) => [b.thumbnail, b.banner].filter((s): s is string => Boolean(s))),
    ))
      push({
        kind: 'image',
        key: `images/ui/singularity/${sprite}.webp`,
        candidates: [sprite],
        domain: 'guides',
      });
  }

  // Badges de PALIER de combat (`CM_Event_Rank_*`) : collectés depuis les
  // paliers RÉELS des donjons, jamais depuis une liste écrite à la main — un
  // palier ajouté par un patch amène donc son sprite tout seul.
  {
    const encounters = load('encounters.json') as unknown as Record<
      string,
      { ranks?: { name?: string }[] }
    >;
    const names = new Set(
      Object.values(encounters).flatMap((d) =>
        (d.ranks ?? []).map((r) => r.name).filter((n): n is string => Boolean(n)),
      ),
    );
    for (const name of names) {
      const sprite = rankBadgeSprite(name);
      push({
        kind: 'image',
        key: `images/ui/rank/${sprite}.webp`,
        candidates: [sprite],
        domain: 'ui',
      });
    }
  }

  // --- Événements communautaires : bannières et visuels de contenu -----------
  // Collecte DATA-DRIVEN du curé (`cover` d'un événement, `src` d'un bloc image) :
  // ajouter un événement en admin suffit, aucune liste à tenir ici. Sources
  // ÉDITORIALES par nature (aucun sprite du jeu ne décrit un concours vidéo) →
  // pool `data/editorial/events/…`, ancien pool en repli. La variante PNG sert
  // de carte de partage (Discord/OG digèrent mal le WebP, même règle qu'ailleurs).
  for (const src of eventImageSources()) {
    const rel = src.replace(/^\/images\//, '');
    push({ kind: 'editorial', key: `images/${rel}`, source: rel, domain: 'events' });
  }
  for (const cover of eventCovers()) {
    const rel = cover.replace(/^\/images\//, '');
    push({
      kind: 'editorial',
      key: `images/${rel.replace(/\.webp$/i, '.png')}`,
      source: rel,
      domain: 'events',
    });
  }

  // --- Éditorial (n'existe pas en jeu) : drapeaux + OG -----------------------
  // Un drapeau par langue du site, lu dans `LANGUAGES` (le sélecteur affiche
  // `img.flag(LANGUAGES[lang].flag)`) : la liste écrite en dur ici avait oublié
  // personne jusqu'à l'espagnol — elle ne pouvait que finir par oublier.
  for (const flag of new Set(Object.values(LANGUAGES).map((l) => l.flag)))
    push({
      kind: 'editorial',
      key: `images/ui/flags/${flag}.svg`,
      source: `ui/flags/${flag}.svg`,
      domain: 'editorial',
    });
  push({
    kind: 'editorial',
    key: 'images/ui/og_default.jpg',
    source: 'ui/og_default.jpg',
    domain: 'editorial',
  });
  // Fond de page du site (artwork retravaillé, hors extraction).
  push({
    kind: 'editorial',
    key: 'images/background_compressed.webp',
    source: 'background_compressed.webp',
    domain: 'editorial',
  });
  // Bannière du bandeau d'accueil + icône Discord (chrome du site, hors extraction).
  push({
    kind: 'editorial',
    key: 'images/croped_banner.webp',
    source: 'croped_banner.webp',
    domain: 'editorial',
  });
  // Ses largeurs servies (`img.homeBanner`) : l'original fait 5120 px et 435 Ko.
  for (const w of [1280, 1920, 2560])
    push({
      kind: 'editorial',
      key: `images/croped_banner-${w}.webp`,
      source: `croped_banner-${w}.webp`,
      domain: 'editorial',
    });
  push({
    kind: 'editorial',
    key: 'images/discord.webp',
    source: 'discord.webp',
    domain: 'editorial',
  });
  // Rangs `IG_Event_Rank_*` (glyphe de la landing tierlist, `img.rank`) : les
  // sprites bruts du jeu sont minuscules — on prend les versions upscalées que
  // Sevih a retravaillées pour l'ancien site, pas celles de l'extraction.
  for (const r of ['SSS', 'SS', 'S', 'A', 'B', 'C', 'D'])
    push({
      kind: 'editorial',
      key: `images/ui/rank/IG_Event_Rank_${r}.webp`,
      source: `ui/rank/IG_Event_Rank_${r}.webp`,
      domain: 'editorial',
    });
  // Icônes du widget Daily Buff de l'accueil (retravaillées pour le wiki).
  for (const buff of [
    'TI_Item_Event_Gold',
    'TI_Item_Event_User_Exp',
    'TI_Item_Event_DayWeek_Open',
    'TI_Item_Event_Boss_Reward_000',
    'EBT_CHAR_PIECE_DROP',
    'kate-workshop',
    'story-survey',
  ])
    push({
      kind: 'editorial',
      key: `images/ui/buffs/${buff}.webp`,
      source: `ui/buffs/${buff}.webp`,
      domain: 'editorial',
    });
  // Avatars des contributeurs (page /contributors) — collecte DATA-DRIVEN depuis
  // le curé : chaque `avatar` référencé, une seule fois.
  const contributors = JSON.parse(
    readFileSync(resolve('data/curated/contributors.json'), 'utf8'),
  ) as { avatar: string }[];
  for (const avatar of new Set(contributors.map((c) => c.avatar)))
    push({
      kind: 'editorial',
      key: `images/contributors/${avatar}.webp`,
      source: `contributors/${avatar}.webp`,
      domain: 'editorial',
    });
  // Icônes des outils (landing /tools) — collecte DATA-DRIVEN depuis l'index curé.
  // L'`icon` porte son sous-dossier (`nav/CM_…`) : `images/ui/<icon>.webp`.
  const toolIndex = JSON.parse(
    readFileSync(resolve('data/curated/tools/_index.json'), 'utf8'),
  ) as Record<string, { icon: string }>;
  for (const icon of new Set(Object.values(toolIndex).map((t) => t.icon))) {
    // La plupart des icônes d'outil sont des visuels wiki (pool éditorial), mais
    // pas toutes : le hero-tracker reprend un sprite du JEU (`CM_EtcMenu_Colleague`,
    // menu principal). Même résolution que les guides — pool d'abord, extraction
    // ensuite — sinon la variante PNG réclame au pool une source qui n'y est pas.
    const pooled = existsSync(resolve(editorialPool, `ui/${icon}.webp`));
    const sprite = icon.split('/').pop() as string;
    // Variante PNG en plus du webp : og:image des pages d'outil (`/<slug>` sert
    // l'icône de la landing en carte de partage — Discord/OG digèrent mal le
    // WebP, même règle que guides/faceicon/EE). Tout l'index (pas le seul
    // sous-ensemble porté) : le registre des slugs portés vit côté `src/app`, le
    // lire d'ici inverserait la doctrine des contrats — et chaque outil finira porté.
    for (const ext of ['webp', 'png'])
      push(
        pooled
          ? {
              kind: 'editorial',
              key: `images/ui/${icon}.${ext}`,
              source: `ui/${icon}.webp`,
              domain: 'editorial',
            }
          : {
              kind: 'image',
              key: `images/ui/${icon}.${ext}`,
              candidates: [sprite],
              domain: 'editorial',
            },
      );
  }
  // Icônes de tags (créées pour le wiki).
  for (const tag of [
    'premium',
    'festival',
    'seasonal',
    'collab',
    'free',
    'ignore-defense',
    'core-fusion',
  ])
    push({
      kind: 'editorial',
      key: `images/ui/tags/${tag}.webp`,
      source: `ui/tags/${tag}.webp`,
      domain: 'editorial',
    });
  // Icônes de nav éditoriales PvE/PvP — cibles recommandées des guides de
  // reviews (« Premium & Limited »).
  for (const nav of ['pve', 'pvp'])
    push({
      kind: 'editorial',
      key: `images/ui/nav/${nav}.webp`,
      source: `ui/nav/${nav}.webp`,
      domain: 'editorial',
    });

  // Icônes d'onglets de shop (guide « Shop Purchase Priorities ») : une par
  // shop, y compris les non dérivés (supply/rico/event/resource) et les monnaies
  // sans icône en table (world boss, joint challenge). Sprites éditoriaux hérités.
  for (const shop of [
    'guild',
    'supply',
    'rico',
    'event',
    'joint',
    'friend',
    'arena',
    'stars',
    'worldboss',
    'survey',
    'resource',
  ])
    push({
      kind: 'editorial',
      key: `images/ui/shop/${shop}.webp`,
      source: `ui/shop_${shop}.webp`,
      domain: 'editorial',
    });

  return out;
}
