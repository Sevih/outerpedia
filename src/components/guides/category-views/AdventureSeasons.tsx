import { getT, type TFunction } from '@/i18n';
import type { Lang } from '@/lib/i18n/config';
import { lRec } from '@/lib/i18n/localize';
import { localePath } from '@/lib/navigation';
import { img } from '@/lib/images';
import type { LocalizedText } from '@contracts';
import { listGuides, type Guide } from '@/lib/data/guides';
import { getVeryHard, veryHardStageOf } from '@/lib/data/very-hard';
import { encountersOfIds, storyFamilyOf } from '@/lib/data/encounters';
import { getMonster, monsterThumb } from '@/lib/data/monsters';
import { EmptyCategory } from './EmptyCategory';
import { AdventureGrid, type SeasonSection, type StageCard } from './AdventureGrid';
import { VeryHardInfo } from './VeryHardInfo';
import type { CategoryViewProps } from './types';

/**
 * Vue ADVENTURE : une section par SAISON, une carte par stage guidé
 * — l'art de la zone en fond, le boss révélé à la demande (cf. `AdventureGrid`).
 *
 * Tout se lit dans le meta et la donnée du jeu. La saison et l'épisode viennent
 * d'`order` (exigé par la catégorie) — surtout PAS d'`encounters.season`, qui
 * numérote des blocs d'histoire et non les saisons du jeu (la S2 y vaut 2 pour
 * les épisodes 1-5 et 3 pour les 6-10). La ZONE vient du donjon le plus DUR de
 * `meta.dungeons` — celui pour lequel le guide est écrit. On tenait la même
 * page avec un `area_name.json` curé à la main et une carte boss générée dans un
 * `guide-boss-map.json` : deux fichiers qui doublonnaient une donnée que le jeu
 * nous donne déjà.
 */
export default async function AdventureSeasons({ lang, category, guides }: CategoryViewProps) {
  const t = await getT(lang);

  // Deux onglets : Normal / Hard (l'histoire guidée jusqu'ici) et Very Hard
  // (patch 1.4.23). Le partage se lit sur le donjon le plus DUR du guide : un
  // stage origin_very_hard va dans l'onglet Very Hard. L'onglet Very Hard
  // s'affiche même sans guide (décision de sevih du 10/12). Disposition du hub
  // Chaos Rift (sevih, 11/12 14:16) : les cartes d'abord, `hidden` comprises
  // (grises, sans lien, avec le bandeau), le mode et sa Regional Resonance en bas.
  const [, story] = partition(guides, isVeryHardGuide);
  const veryHard = veryHardGuides(category);
  if (story.length === 0 && veryHard.length === 0 && !SHOW_EMPTY_VERY_HARD) {
    return <EmptyCategory lang={lang} />;
  }

  const sectionsOf = (list: Guide[]): SeasonSection[] =>
    // `listGuidesByCategory` a déjà trié sur `order` (croissant) et `Map.groupBy`
    // préserve l'ordre d'insertion : saisons et cartes sont donc déjà en place.
    [...Map.groupBy(list, (g) => seasonOf(g))].map(([season, stages]) => ({
      season,
      label: t('guides.adventure.season', { n: season }),
      stages: stages.map((g) => stageCard(g, lang, t)),
    }));

  const tabs = [
    {
      key: 'story',
      label: `${t('guides.difficulty.normal')} / ${t('guides.difficulty.hard')}`,
      sections: sectionsOf(story),
    },
    ...(veryHard.length > 0 || SHOW_EMPTY_VERY_HARD
      ? [
          {
            key: 'very-hard',
            label: t('guides.difficulty.very_hard'),
            footer: <VeryHardInfo lang={lang} />,
            sections: sectionsOf(veryHard),
            emptyText: t('guides.adventure.very_hard_soon'),
            pendingBanner: lRec(PENDING_BANNER, lang),
          },
        ]
      : []),
  ];

  return (
    <AdventureGrid
      tabs={tabs}
      labels={{
        reveal: t('guides.adventure.spoiler'),
        hide: t('guides.adventure.spoiler_free'),
      }}
    />
  );
}

/**
 * L'onglet Very Hard s'affiche-t-il avant son premier guide visible ? Oui
 * (sevih, 10/12 10:43) : il montre le mode et la Regional Resonance.
 */
const SHOW_EMPTY_VERY_HARD = true;

const PENDING_BANNER: LocalizedText & { en: string } = {
  en: 'Very Hard guides are being written. Greyed-out stages will open once their guide is ready.',
  jp: 'ベリーハードの攻略ガイドは現在作成中です。グレー表示のステージは、ガイドの完成後に閲覧できるようになります。',
  kr: '베리 하드 공략은 현재 작성 중입니다. 회색으로 표시된 스테이지는 공략이 완성되면 열람할 수 있습니다.',
  zh: '极难攻略正在撰写中。灰色显示的关卡将在攻略完成后开放查看。',
  fr: 'Les guides Très difficile sont en cours de rédaction. Les stages grisés s’ouvriront quand leur guide sera prêt.',
  es: 'Las guías de Muy difícil están en redacción. Las fases en gris se abrirán cuando su guía esté lista.',
};

/** Icône de Regional Resonance du jeu (collectée par datagen). */
const RESONANCE_ICON = img.asset('/images/ui/very-hard/CM_Story_Icon_Resonance.webp');

/**
 * Guides Very Hard de l'onglet : TOUS, `hidden` compris (carte grise), en dev
 * comme en production — la règle du hub Chaos Rift. Même tri que
 * `listGuidesByCategory` sur `order`, puis le slug.
 */
export function veryHardGuides(category: string, all: Guide[] = listGuides()): Guide[] {
  return all
    .filter((g) => g.category === category && (g.hidden ? veryHardDraft(g) : isVeryHardGuide(g)))
    .sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity) || a.slug.localeCompare(b.slug));
}

/**
 * Un brouillon caché (créé dans quick) peut avoir un meta incomplet : sa carte
 * grise est sautée, avec un avertissement au build, au lieu de faire tomber la
 * page (R-039). Un guide PUBLIÉ incomplet continue de lever : c'est une erreur.
 *
 * D'abord le classement, puis la complétude (R-043) : un brouillon Normal / Hard
 * incomplet n'a rien à faire dans cet onglet et ne doit pas l'annoncer. Un
 * donjon inconnu empêche de classer : l'avertissement le dit sans parler de
 * Very Hard.
 */
function veryHardDraft(g: Guide): boolean {
  const at = `« ${g.category}/${g.slug} »`;
  let vh: boolean;
  try {
    vh = isVeryHardGuide(g);
  } catch {
    console.warn(
      `AdventureSeasons : brouillon caché ${at}, donjon inconnu (${g.dungeons?.join(', ')}), ignoré.`,
    );
    return false;
  }
  if (!vh) return false;
  const issue = !g.bossId
    ? 'sans bossId'
    : g.order === undefined
      ? 'sans order'
      : !getMonster(g.bossId)
        ? `monstre ${g.bossId} absent de monsters.json`
        : unknownDungeon(g.dungeons!);
  if (!issue) return true;
  console.warn(`AdventureSeasons : brouillon caché ${at} ${issue}, carte Very Hard sautée.`);
  return false;
}

/** `stageCard` lit TOUS les donjons du meta ; le classement, seulement le dernier. */
function unknownDungeon(dungeons: string[]): string | undefined {
  try {
    encountersOfIds(dungeons);
    return undefined;
  } catch {
    return `donjon inconnu (${dungeons.join(', ')})`;
  }
}

/** Le guide traite-t-il un stage Very Hard (son donjon le plus dur) ? */
function isVeryHardGuide(guide: Guide): boolean {
  const last = guide.dungeons?.at(-1);
  if (!last) return false;
  const ref = encountersOfIds([last])[0].ref;
  return storyFamilyOf(ref.mode)?.difficulty === 'very_hard';
}

function partition<T>(list: T[], pred: (x: T) => boolean): [T[], T[]] {
  const yes: T[] = [];
  const no: T[] = [];
  for (const x of list) (pred(x) ? yes : no).push(x);
  return [yes, no];
}

/** `order` = saison × 100 + épisode (cf. `GuideMeta.order`). */
function seasonOf(guide: Guide): number {
  return Math.floor(requireOrder(guide) / 100);
}

function requireOrder(guide: Guide): number {
  // `requires: ['order']` au scan — le garde reste pour un appel hors catégorie.
  if (guide.order === undefined) {
    throw new Error(
      `AdventureSeasons : « ${guide.category}/${guide.slug} » sans order dans son meta ` +
        `(saison × 100 + épisode — c'est lui qui range la carte dans sa saison).`,
    );
  }
  return guide.order;
}

/** Une carte de stage : le meta pour l'art et le boss, le donjon pour le reste. */
export function stageCard(guide: Guide, lang: Lang, t: TFunction): StageCard {
  const at = `${guide.category}/${guide.slug}`;
  if (!guide.dungeons?.length || !guide.bossId) {
    throw new Error(`AdventureSeasons : « ${at} » sans dungeons/bossId dans son meta.`);
  }
  // Le dernier donjon déclaré est le plus DUR : c'est celui que le guide traite,
  // donc celui qui nomme la carte (`encountersOfIds` jette sur un id inconnu).
  const ladder = encountersOfIds(guide.dungeons);
  const dungeon = ladder[ladder.length - 1].ref;
  const monster = getMonster(guide.bossId);
  if (!monster) {
    throw new Error(
      `AdventureSeasons : monstre « ${guide.bossId} » (${at}) absent de ` +
        `data/generated/monsters.json — à extraire/valider dans quick (Données › Extraction › Monstres).`,
    );
  }

  return {
    slug: guide.slug,
    href: localePath(lang, `/guides/${guide.category}/${guide.slug}`),
    episode: t('guides.adventure.episode', { n: requireOrder(guide) % 100 }),
    // La zone porte le nom que le joueur lit sur sa carte du monde ; le titre du
    // guide (« S3 Hard : Fatal ») le nommerait par son boss — c'est le spoiler
    // qu'on vient justement de mettre derrière un bouton.
    area: (dungeon.area ? lRec(dungeon.area, lang) : '') || lRec(guide.title, lang),
    src: img.guideIcon(guide.icon),
    boss: { name: lRec(monster.name, lang) || monster.name.en, thumb: monsterThumb(monster) },
    ...(guide.hidden
      ? { pending: true }
      : guide.updating
        ? { updatingText: t('page.guide.updating_badge') }
        : {}),
    ...resonanceOf(guide.dungeons[guide.dungeons.length - 1]!, lang),
  };
}

/** La Regional Resonance d'un stage Very Hard (rien pour un stage Normal / Hard). */
function resonanceOf(dungeon: string, lang: Lang): Pick<StageCard, 'resonance'> {
  const vh = veryHardStageOf(dungeon);
  if (!vh) return {};
  return {
    resonance: {
      icon: RESONANCE_ICON,
      title: lRec(getVeryHard().title, lang),
      area: lRec(vh.area.name, lang),
      lines: vh.area.buffs.map((b) => lRec(b.desc, lang)),
    },
  };
}
