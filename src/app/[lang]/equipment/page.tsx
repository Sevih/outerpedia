import type { Metadata } from 'next';
import { normalizeLang, type Lang } from '@/lib/i18n/config';
import { getT, type TranslationKey } from '@/i18n';
import { lRec } from '@/lib/i18n/localize';
import { createPageMetadata, buildItemListJsonLd, buildUrl } from '@/lib/seo';
import JsonLd from '@/components/seo/JsonLd';
import { EquipmentBrowser, type BrowserLabels } from '@/components/equipment/EquipmentBrowser';
import { EquipmentIndex } from '@/components/equipment/EquipmentIndex';
import type { EERow, EffectLine, GearRow, RowSource, SetRow } from '@/components/equipment/cards';
import {
  getAmuletFamilies,
  slugifyEquipment,
  getEEViews,
  getSetViews,
  getTalismanFamilies,
  getWeaponFamilies,
  passiveEffects,
  resolvePassives,
  shopSourceLabel,
  withClassSuffix,
  type GearFamily,
  type ResolvedSource,
} from '@/lib/data/equipment';
import type { PassiveRef } from '@contracts';
import { characterDisplayName, getCharacter, slugForId } from '@/lib/data/characters';
import { mergeStatusEffects } from '@/lib/data/effects';
import { getChaosTabView, getGemsTabView } from '@/lib/data/equipment-detail';

export const revalidate = 86400;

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
    path: '/equipment',
    title: t('page.equipments.title'),
    description: t('page.equipments.description'),
  });
}

function toRowSource(
  source: ResolvedSource | undefined,
  lang: Lang,
  t: Awaited<ReturnType<typeof getT>>,
): RowSource | undefined {
  if (!source) return undefined;
  return {
    bosses: source.bosses.map((b) => ({
      id: b.id,
      name: lRec(b.name, lang) || b.name.en,
      icon: b.icon,
      element: b.element,
    })),
    // Boutiques STRUCTURÉES (slug + libellé) : le browser en fait des pills à
    // icône, la SourceLine des cartes les rend avec leur sprite.
    shops: source.shops.map((s) => ({ slug: s, label: shopSourceLabel(s, t) })),
    label: source.label,
  };
}

/**
 * Pill + lignes d'effet depuis les paliers de passif, GROUPÉES par niveau
 * (une seule ligne « Lv.10 » portant tous ses textes) :
 *   - gear (arme/amulette) : texte au reforge max, une ligne sans label ;
 *   - talisman : Lv.1, puis Lv.10 = montée en valeurs + effet additionnel ;
 *   - ee : Lv.1, puis Lv.10 (remplace le premier — `IsAdd` de la table).
 */
function passiveView(
  refs: PassiveRef[],
  lang: Lang,
  kind: 'gear' | 'talisman' | 'ee',
): { passive?: GearRow['passive']; effects: EffectLine[] } {
  const tiers = resolvePassives(refs, lang);
  if (!tiers.length) return { effects: [] };
  const t1 = tiers[0];
  const groups = new Map<string, string[]>();
  const add = (label: string, text: string) => {
    const list = groups.get(label) ?? [];
    // Certains 2es paliers reprennent le MÊME template aux mêmes valeurs
    // (simple montée chiffrée déjà affichée) : pas de ligne en double.
    if (!list.includes(text)) list.push(text);
    groups.set(label, list);
  };
  if (kind === 'gear') {
    add('', t1.last ?? t1.first);
  } else if (kind === 'talisman') {
    add('Lv.1', t1.first);
    if (t1.last) add('Lv.10', t1.last);
  } else {
    add('Lv.1', t1.last ?? t1.first);
  }
  for (const t of tiers.slice(1)) add(`Lv.${t.level}`, t.last ?? t.first);
  const effects = [...groups.entries()].map(([label, texts]) => ({
    label: label || undefined,
    texts,
  }));
  return { passive: { name: t1.name, icon: t1.icon }, effects };
}

function toGearRows(
  f: GearFamily,
  lang: Lang,
  kind: 'gear' | 'talisman',
  t: Awaited<ReturnType<typeof getT>>,
): GearRow[] {
  const base = {
    grade: f.grade,
    stars: f.stars,
    mainStats: f.mainStats,
    source: toRowSource(f.source, lang, t),
    mode: f.mode,
  };
  // Famille multi-classes (Briareos/Gorgon : 5 objets distincts en jeu) : UNE
  // carte par variante — sa tuile, son passif, son nom suffixé, son slug —
  // comme les 5 entrées séparées de l'ancien site.
  if (f.classPassives)
    return f.classPassives.map((v) => {
      const name = withClassSuffix(f.name, v.classLimit);
      return {
        ...base,
        id: `${f.id}:${v.classLimit}`,
        slug: v.slug,
        name: lRec(name, lang) || name.en,
        icon: v.icon,
        classLimits: [v.classLimit],
        // Chaque variante a SON pool de mains (Briareos/Gorgon) — pas l'union
        // de famille du `base`.
        mainStats: v.mainStats,
        ...passiveView(v.passives, lang, kind),
      };
    });
  return [
    {
      ...base,
      id: f.id,
      slug: f.slug,
      name: lRec(f.name, lang) || f.name.en,
      icon: f.icon,
      classLimits: f.classLimits,
      ...passiveView(f.passives, lang, kind),
    },
  ];
}

export default async function EquipmentPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang: raw } = await params;
  const lang = normalizeLang(raw);
  const t = await getT(lang);

  const weapons = getWeaponFamilies().flatMap((f) => toGearRows(f, lang, 'gear', t));
  const amulets = getAmuletFamilies().flatMap((f) => toGearRows(f, lang, 'gear', t));
  const talismans = getTalismanFamilies().flatMap((f) => toGearRows(f, lang, 'talisman', t));
  const sets: SetRow[] = getSetViews(lang).map((s) => {
    const last = s.tiers[s.tiers.length - 1];
    return {
      id: s.id,
      slug: s.slug,
      name: lRec(s.name, lang) || s.name.en,
      setIcon: s.icon,
      pieceIcons: Object.values(s.pieceIcons),
      p2: last?.p2 ?? s.tiers[0]?.p2,
      p4: last?.p4 ?? s.tiers[0]?.p4,
      source: toRowSource(s.source, lang, t),
    };
  });
  const ee: EERow[] = getEEViews()
    .map((e): EERow | null => {
      const c = getCharacter(e.characterId);
      if (!c) return null;
      // Chips buff/debuff des passifs (comme les skills), statuts résolus.
      const chipEffects = passiveEffects(e.passives);
      return {
        ...(chipEffects.length
          ? { chips: { effects: chipEffects, statuses: mergeStatusEffects({}, chipEffects, lang) } }
          : {}),
        itemId: e.itemId,
        slug: slugifyEquipment(e.name.en),
        characterId: e.characterId,
        charName: characterDisplayName(c, lang),
        charSlug: slugForId(e.characterId) ?? e.characterId,
        element: c.element,
        classType: c.class,
        name: lRec(e.name, lang) || e.name.en,
        grade: e.grade,
        star: e.star,
        mainStats: e.mainStats,
        effects: passiveView(e.passives, lang, 'ee').effects,
        rank: e.rank,
        rank10: e.rank10,
        trustLevel: e.trustLevel,
      };
    })
    .filter((r): r is EERow => Boolean(r))
    .sort((a, b) => a.charName.localeCompare(b.charName));

  // Équipement Chaos (patch 1.4.23) : Reactors, Modules ; gemmes et Astral Prisms.
  const chaos = getChaosTabView(lang, { atRandom: t('equip.chaos.atRandom') });
  const gems = getGemsTabView(lang, (content) =>
    t(`equip.chaos.content.${content}` as TranslationKey),
  );

  // Slug → libellé via les clés `sys.*` (même helper que characters/page.tsx).
  const optionMap = (values: Array<string | undefined>, prefix: string) =>
    Object.fromEntries(
      [...new Set(values.filter((v): v is string => Boolean(v)))].map((v) => [
        v,
        t(`${prefix}.${v}` as TranslationKey),
      ]),
    );

  const labels: BrowserLabels = {
    tabs: {
      weapons: t('equip.tab.weapons'),
      amulets: t('equip.tab.accessories'),
      sets: t('equip.tab.sets'),
      talismans: t('equip.tab.talismans'),
      ee: t('equip.tab.ee'),
      chaos: t('equip.tab.chaos'),
      gems: t('equip.tab.gems'),
    },
    gems: {
      gems: t('equip.tab.gems'),
      stage: t('equip.gems.stage'),
      // Textes du jeu (TextSystem), cités tels quels dans les six langues.
      prisms: {
        title: t('equip.chaos.prisms'),
        guide: t('equip.prisms.guide'),
        durability: t('equip.prisms.durability'),
        chain2: t('equip.prisms.chain2'),
        chain3: t('equip.prisms.chain3'),
        mergeTitle: t('equip.prisms.mergeTitle'),
        merge: t('equip.prisms.merge'),
        rerollTitle: t('equip.prisms.rerollTitle'),
        reroll: t('equip.prisms.reroll'),
      },
    },
    search: t('equip.filter.search'),
    clear: t('common.clear'),
    class: t('equip.filter.class'),
    element: t('equip.filter.element'),
    source: t('equip.filter.source'),
    mainStat: t('equip.detail.mainstat'),
    level: t('equip.filter.level'),
    type: t('equip.filter.type'),
    all: t('equip.filter.all'),
    starAria: t('aria.star_rarity'),
    unlock: t('equip.ee.unlock'),
    upgrade: t('equip.ee.upgrade'),
    // Slug → libellé localisé pour les VALEURS des selects (même pattern que
    // CharactersBrowser) — construit sur les valeurs réellement présentes.
    options: {
      element: optionMap(
        [
          ...ee.map((r) => r.element),
          ...gems.prisms.series.flatMap((s) => s.items.map((it) => it.element)),
        ],
        'sys.element',
      ),
      class: optionMap(
        [
          ...[...weapons, ...amulets, ...talismans, ...chaos].flatMap((r) => r.classLimits),
          ...ee.map((r) => r.classType),
        ],
        'sys.class',
      ),
    },
  };

  const itemList = buildItemListJsonLd({
    name: t('page.equipments.title'),
    url: buildUrl(lang, '/equipment'),
    itemListOrder: 'Unordered',
    items: [...weapons, ...amulets, ...talismans, ...sets, ...chaos]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((r) => ({ name: r.name, url: buildUrl(lang, `/equipment/${r.slug}`) })),
  });

  return (
    <div className="mx-auto max-w-7xl space-y-5 px-4 py-6">
      <JsonLd data={itemList} />
      {/* En-tête centré, comme les autres listes (headings fit-content → mx-auto). */}
      <div className="text-center">
        <h1 className="text-content-strong mx-auto text-2xl font-bold">
          {t('page.equipments.title')}
        </h1>
        <p className="text-content-muted text-sm">{t('page.equipments.description')}</p>
      </div>
      <EquipmentBrowser
        weapons={weapons}
        amulets={amulets}
        sets={sets}
        talismans={talismans}
        ee={ee}
        chaos={chaos}
        gems={gems}
        labels={labels}
      />
      <EquipmentIndex
        lang={lang}
        title={t('equip.index')}
        groups={[
          { label: labels.tabs.weapons, items: weapons },
          { label: labels.tabs.amulets, items: amulets },
          { label: labels.tabs.sets, items: sets },
          { label: labels.tabs.talismans, items: talismans },
          { label: labels.tabs.ee, items: ee },
          { label: labels.tabs.chaos, items: chaos },
        ]}
      />
    </div>
  );
}
