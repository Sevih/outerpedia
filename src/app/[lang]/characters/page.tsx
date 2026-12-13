import type { Metadata } from 'next';
import { LANGUAGES, normalizeLang, type Lang } from '@/lib/i18n/config';
import { getT, type TFunction, type TranslationKey } from '@/i18n';
import { createPageMetadata, buildItemListJsonLd, buildUrl } from '@/lib/seo';
import JsonLd from '@/components/seo/JsonLd';
import {
  CharactersBrowser,
  type CharacterRow,
  type CharactersBrowserLabels,
} from '@/components/character/CharactersBrowser';
import {
  characterBaseName,
  characterNamePrefix,
  characterSearchNames,
  getCharacterListItems,
  joinDisplayName,
  slugForId,
} from '@/lib/data/characters';
import { releaseDateOf } from '@/lib/data/character-release';
import { characterScaling } from '@/lib/data/damage-scaling';
import { characterTags, loadCuratedCharacters } from '@/lib/data/curated';
import { loadSearchAliases } from '@/lib/data/search-aliases';
import { loadShortNames } from '@/lib/data/short-names';
import { sortTags, tagLabel, tagsInGroup } from '@/lib/data/tags';
import type { TagGroup } from '@contracts';
import { lRec } from '@/lib/i18n/localize';
import { buildEffectGroups, canonicalizeKeys } from '@/lib/data/effect-filters';
import { img } from '@/lib/images';
import { STAT_ICON } from '@/lib/stats';
import { getGlossaries } from '@/lib/data/glossaries';

export const revalidate = 86400;

/**
 * La famille de tags qui a sa propre case de filtre (cf. `buildLabels`). Une
 * seule existe : `limited` = festival + seasonal + collab.
 */
const LIMITED_GROUP: TagGroup = 'limited';

/** chainType (donnée) → clé de libellé i18n. */
const CHAIN_LABEL: Record<string, string> = {
  start: 'starter',
  join: 'companion',
  finish: 'finisher',
};

/** Sources de skill filtrables (ordre d'affichage) → clé i18n. */
const SKILL_SOURCES: { value: string; labelKey: TranslationKey }[] = [
  { value: 's1', labelKey: 'page.character.skill.type.s1' },
  { value: 's2', labelKey: 'page.character.skill.type.s2' },
  { value: 'ultimate', labelKey: 'characters.filters.sources.skill3' },
  { value: 'chainPassive', labelKey: 'characters.filters.sources.chainPassive' },
  { value: 'fusionPassive', labelKey: 'characters.filters.sources.fusionPassive' },
  { value: 'dualAttack', labelKey: 'characters.filters.sources.dualAttack' },
  { value: 'exclusiveEquip', labelKey: 'equip.tab.ee' },
];

/** Ordre canonique des stats de bonus d'équipe (ordre historique conservé). */
const TEAM_BONUS_ORDER = [
  'SPD',
  'ATK',
  'HP',
  'DEF',
  'CHD',
  'CHC',
  'DMG UP%',
  'DMG RED%',
  'PEN%',
  'EFF',
  'RES',
  'LS',
];

/** Libellés localisés des gifts (present_0X → nom), depuis le glossaire. */
const GIFT_NAMES: Record<string, Record<string, string>> = getGlossaries().gifts ?? {};

/** Sous-classes (code → nom, description), depuis le glossaire du jeu. */
const SUB_CLASSES = getGlossaries().subClasses;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: string }>;
}): Promise<Metadata> {
  const { lang: raw } = await params;
  const lang = normalizeLang(raw);
  const t = await getT(lang);
  return createPageMetadata({
    lang,
    path: '/characters',
    title: t('page.characters.title'),
    description: t('page.characters.description'),
  });
}

function buildRows(lang: Lang): CharacterRow[] {
  const curated = loadCuratedCharacters();
  const aliases = loadSearchAliases();
  const shorts = loadShortNames();
  return getCharacterListItems().map((c) => {
    return {
      id: c.id,
      slug: slugForId(c.id) ?? c.id,
      name: characterBaseName(c, lang),
      prefix: characterNamePrefix(c, lang),
      shortName: lRec(shorts[c.id] ?? {}, lang) || undefined,
      searchNames: characterSearchNames(c, aliases[c.id]),
      element: c.element,
      class: c.class,
      subClass: c.subClass ?? null,
      scaling: characterScaling(c.id),
      rarity: c.rarity,
      chainType: c.chainType,
      gift: c.gift,
      role: curated[c.id]?.role,
      isFusion: c.isFusion,
      // Tags DÉRIVÉS DU JEU + le seul tag humain (`free`, curé).
      tags: characterTags(c, curated),
      // Effets repliés sur leurs clés CANONIQUES ici (serveur) — le client ne
      // fait plus que de l'appartenance d'ensemble (glossaires hors bundle).
      buff: canonicalizeKeys('buff', c.buff),
      debuff: canonicalizeKeys('debuff', c.debuff),
      effectsBySource: c.effectsBySource
        ? Object.fromEntries(
            Object.entries(c.effectsBySource).map(([src, v]) => [
              src,
              {
                buff: canonicalizeKeys('buff', v.buff),
                debuff: canonicalizeKeys('debuff', v.debuff),
              },
            ]),
          )
        : undefined,
      teamBonuses: c.teamBonuses,
      releaseDate: releaseDateOf(c.id),
    };
  });
}

/**
 * Libellés du browser (client) pré-traduits côté serveur — même pattern que la
 * page équipement (aucun contexte i18n ici, tout passe par props). Les maps
 * d'options sont dérivées des valeurs réellement présentes.
 */
function buildLabels(rows: CharacterRow[], lang: Lang, t: TFunction): CharactersBrowserLabels {
  const optionMap = (values: Array<string | undefined>, prefix: string) =>
    Object.fromEntries(
      [...new Set(values.filter((v): v is string => Boolean(v)))].map((v) => [
        v,
        t(`${prefix}.${v}` as TranslationKey),
      ]),
    );

  const chainMap = Object.fromEntries(
    [...new Set(rows.map((r) => r.chainType).filter((v): v is string => Boolean(v)))].map((v) => [
      v,
      t(`characters.chains.${CHAIN_LABEL[v] ?? v}` as TranslationKey),
    ]),
  );
  const giftMap = Object.fromEntries(
    [...new Set(rows.map((r) => r.gift).filter((v): v is string => Boolean(v)))].map((v) => [
      v,
      GIFT_NAMES[v]?.[lang] ?? GIFT_NAMES[v]?.en ?? v,
    ]),
  );
  // Le libellé vient du GLOSSAIRE (`data/curated/tags.json`), pas d'un
  // titlecase du slug : celui-ci affichait « Limited » là où la fiche du perso,
  // qui lit le glossaire, affichait « Festival Units » — deux noms pour un même
  // tag selon la page, et jamais traduit.
  const presentTags = new Set(rows.flatMap((r) => r.tags));
  const tagMap = Object.fromEntries([...presentTags].map((tg) => [tg, tagLabel(tg, lang)]));

  // Sous-classes présentes, nommées par le glossaire (comme la fiche perso).
  // Ordre alphabétique du libellé localisé : le glossaire n'en porte aucun
  // (ses entrées suivent l'ordre de rencontre dans les tables de monstres).
  const subClassMap = Object.fromEntries(
    [...new Set(rows.map((r) => r.subClass).filter((v): v is string => Boolean(v)))].map((v) => [
      v,
      lRec(SUB_CLASSES[v]?.name, lang) || v,
    ]),
  );
  const subClassOrder = Object.keys(subClassMap).sort((a, b) =>
    subClassMap[a].localeCompare(subClassMap[b], LANGUAGES[lang].htmlLang),
  );
  const subClassIcons = Object.fromEntries(subClassOrder.map((v) => [v, img.subClass(v)]));
  // Stat de base des dégâts : ATK / HP / DEF (abréviations du jeu), icône de
  // stat, seulement les valeurs présentes (pas de pilule morte).
  const presentScaling = new Set(rows.map((r) => r.scaling));
  const scaling = (
    [
      { value: 'atk', label: t('filters.scaling.atk'), stat: 'ATK' },
      { value: 'hp', label: t('filters.scaling.hp'), stat: 'HP' },
      { value: 'def', label: t('filters.scaling.def'), stat: 'DEF' },
    ] as const
  )
    .filter((o) => presentScaling.has(o.value))
    .map((o) => ({ value: o.value, label: o.label, icon: img.statIcon(STAT_ICON[o.stat]) }));
  const tagIcons = Object.fromEntries([...presentTags].map((tg) => [tg, img.tag(tg)]));

  /**
   * Une case de plus que de tags : la FAMILLE `limited` (festival + seasonal +
   * collab). Le joueur cherche « les limitées » d'un seul geste, là où le jeu
   * ne connaît que trois bannières ; sans elle il devait cocher trois cases et
   * penser à passer la logique en OU.
   *
   * Elle vit ICI et pas dans le glossaire : `data/curated/tags.json` définit
   * les tags que des PERSOS portent (son test le vérifie dans les deux sens) —
   * aucun perso n'est taggé `limited`, c'est un agrégat d'affichage. Le
   * glossaire dit de QUOI la famille est faite (`TagDef.group`), le libellé de
   * la case est éditorial comme les autres libellés de filtre. Sans icône :
   * le sprite du jeu (`CM_Recruit_Tag_Fes`) ne représente que le festival, le
   * poser sur la famille rejouerait la confusion qu'on vient de lever.
   */
  const groupTags = tagsInGroup('limited').filter((tg) => presentTags.has(tg));
  if (groupTags.length) tagMap[LIMITED_GROUP] = t('characters.filters.tag_group.limited');
  // Ordre canonique du glossaire (celui des badges de carte), la famille
  // ouvrant ses propres membres — et non un tri alphabétique sur des slugs que
  // le lecteur ne voit jamais.
  const tagOrder = sortTags([...presentTags]).flatMap((tg) =>
    tg === groupTags[0] ? [LIMITED_GROUP, tg] : [tg],
  );

  // ── Filtres d'effets / bonus (options dérivées des agrégats canoniques) ──
  const buffGroups = buildEffectGroups(
    'buff',
    new Set(rows.flatMap((r) => r.buff ?? [])),
    lang,
    (cat) => t(`characters.effectsGroups.buff.${cat}` as TranslationKey),
  );
  const debuffGroups = buildEffectGroups(
    'debuff',
    new Set(rows.flatMap((r) => r.debuff ?? [])),
    lang,
    (cat) => t(`characters.effectsGroups.debuff.${cat}` as TranslationKey),
  );
  // Sources réellement présentes (pas de pill morte), dans l'ordre canonique.
  const presentSources = new Set(rows.flatMap((r) => Object.keys(r.effectsBySource ?? {})));
  const sources = SKILL_SOURCES.filter((s) => presentSources.has(s.value)).map((s) => ({
    value: s.value,
    label: t(s.labelKey),
  }));
  // Bonus d'équipe présents, triés canoniquement, avec icône de stat.
  const presentBonuses = new Set(rows.flatMap((r) => r.teamBonuses ?? []));
  const teamBonus = TEAM_BONUS_ORDER.filter((v) => presentBonuses.has(v)).map((v) => ({
    value: v,
    label: v,
    icon: STAT_ICON[v] ? img.statIcon(STAT_ICON[v]) : undefined,
  }));

  return {
    bar: {
      searchPlaceholder: t('characters.filters.search_placeholder'),
      clear: t('common.clear'),
      elements: t('filters.elements'),
      classes: t('filters.classes'),
      rarity: t('filters.rarity'),
      filtersTitle: t('characters.filters.title'),
      advanced: t('characters.filters.advanced'),
      starAria: t('aria.star_rarity'),
    },
    panel: {
      tabCombat: t('characters.filters.tab.combat'),
      tabEffects: t('characters.filters.tab.effects'),
      tabBonus: t('characters.filters.tab.bonus'),
      tabTags: t('characters.filters.tab.tags'),
      chains: t('characters.filters.chains'),
      roles: t('characters.filters.roles'),
      subClasses: t('filters.subclasses'),
      scaling: t('filters.scaling'),
      gifts: t('characters.filters.gifts'),
      teamBonus: t('characters.filters.teamBonus'),
      tags: t('characters.filters.tab.tags'),
      matchLogic: t('characters.filters.match_logic'),
      buffs: t('characters.filters.buffs'),
      debuffs: t('characters.filters.debuffs'),
      filterBySource: t('characters.filters.sources.filterBySource'),
      unique: t('characters.filters.unique'),
    },
    strip: {
      count: t('characters.filters.count'),
      emptyHint: t('characters.filters.empty_hint'),
      remove: t('common.remove'),
      reset: t('characters.filters.reset'),
      copy: t('characters.filters.copy'),
      copied: t('common.copied'),
      sort: t('characters.sort.label'),
      sortName: t('characters.sort.name'),
      sortRelease: t('characters.sort.release'),
      sortReverse: t('characters.sort.reverse'),
    },
    drawer: {
      advanced: t('characters.filters.advanced'),
      reset: t('characters.filters.reset'),
      close: t('characters.filters.close'),
      matches: t('characters.filters.count'),
    },
    sidebar: { advanced: t('characters.filters.advanced'), reset: t('characters.filters.reset') },
    noMatch: t('characters.filters.no_match'),
    reset: t('characters.filters.reset'),
    options: {
      element: optionMap(
        rows.map((r) => r.element),
        'sys.element',
      ),
      class: optionMap(
        rows.map((r) => r.class),
        'sys.class',
      ),
      subClass: subClassMap,
      role: optionMap(
        rows.map((r) => r.role),
        'filters.roles',
      ),
      chain: chainMap,
      gift: giftMap,
      tag: tagMap,
    },
    subClassOrder,
    subClassIcons,
    scaling,
    tagIcons,
    tagOrder,
    tagGroups: groupTags.length ? { [LIMITED_GROUP]: groupTags } : {},
    effects: { buff: buffGroups, debuff: debuffGroups, sources, teamBonus },
  };
}

export default async function CharactersPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang: raw } = await params;
  const lang = normalizeLang(raw);
  const t = await getT(lang);
  const rows = buildRows(lang);

  const itemList = buildItemListJsonLd({
    name: t('page.characters.title'),
    url: buildUrl(lang, '/characters'),
    itemListOrder: 'Unordered',
    // Nom COMPLET (titre inclus) : les rangées portent le nom NU, et deux entrées
    // d'URLs différentes ne peuvent pas s'appeler toutes les deux « Ame ».
    items: [...rows]
      .map((r) => ({
        name: joinDisplayName(r.prefix, r.name),
        url: buildUrl(lang, `/characters/${r.slug}`),
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  });

  return (
    // Gabarit historique : pleine largeur (pas de max-w), en-tête centré, doubles paddings
    // (outer px-4/md:px-6 + inner px-2/md:px-4 côté browser) — parité exacte.
    <div className="px-4 py-6 md:px-6">
      <JsonLd data={itemList} />
      <h1 className="text-content-strong mx-auto text-center text-3xl font-bold">
        {t('page.characters.title')}
      </h1>
      <p className="text-content-muted mt-2 mb-4 text-center text-sm">
        {t('page.characters.description')}
      </p>
      <CharactersBrowser rows={rows} labels={buildLabels(rows, lang, t)} />
    </div>
  );
}
