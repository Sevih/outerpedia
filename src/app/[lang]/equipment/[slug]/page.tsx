import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { LANGUAGES, normalizeLang } from '@/lib/i18n/config';
import { getT, type TranslationKey } from '@/i18n';
import { createPageMetadata, buildUrl } from '@/lib/seo';
import { img } from '@/lib/images';
import JsonLd from '@/components/seo/JsonLd';
import { localePath } from '@/lib/navigation';
import {
  BackLink,
  EquipmentDetail,
  type DetailLabels,
} from '@/components/equipment/EquipmentDetail';
import { ChaosDetail } from '@/components/equipment/ChaosDetail';
import { getEquipmentDetail } from '@/lib/data/equipment-detail';
import { shopSourceLabel } from '@/lib/data/equipment';

// Aucune fiche rendue au build : elles se rendent À LA DEMANDE au premier hit
// puis sont cachées 24 h (`revalidate`) — choix de build assumé, c'est le
// modèle qu'ont suivi les étages de tour (commit c38561f). Le sitemap et
// /llms.txt les listent quand même : le crawl déclenche la 1re génération.
// `generateStaticParams` vide est la condition de Next pour cet ISR à la
// demande (doc de `generateStaticParams`, « paths at runtime ») : SANS lui, la
// route est dynamique, rendue à chaque requête en `private, no-store`. Préféré
// à `dynamic = 'force-static'`, qui rendrait vide un `headers()` ajouté plus
// tard au lieu de faire basculer la route (visible au build). `dynamicParams`
// reste à true : un slug jamais visité se génère au premier hit, un slug
// inconnu tombe sur `notFound()`. Le cache vit en mémoire
// (`isrFlushToDisk: false`, `next.config.ts`) et repart à chaque redémarrage.
export function generateStaticParams() {
  return [];
}

export const revalidate = 86400;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: string; slug: string }>;
}): Promise<Metadata> {
  const { lang: raw, slug } = await params;
  const lang = normalizeLang(raw);
  const t = await getT(lang);
  const model = getEquipmentDetail(slug, lang);
  if (!model) return {};
  return createPageMetadata({
    lang,
    path: `/equipment/${slug}`,
    // Nom + type localisé (« Cursed Sword — Outerplane Weapon ») : un nom seul
    // faisait un title trop court (audit Sitebulb 20/07, pages générées).
    title: `${model.name}${t('page.equipment.title_suffix', {
      type: t(`page.equipment.kind.${model.kind}` as TranslationKey),
    })}`,
    description: t('page.equipment.meta_description', { name: model.name }),
    // Icône de l'item en PNG (aperçus Discord/OG) — propriété et taille inchangées.
    // Chaos (Reactor / Module) : pas de PNG d'item publié, carte OG par défaut.
    ...(model.chaos
      ? {}
      : {
          ogImage: model.eeCharacterId
            ? img.eePng(model.eeCharacterId)
            : img.equipmentPng(model.icon),
          ogImageSize: { width: 150, height: 150 },
        }),
  });
}

export default async function EquipmentDetailPage({
  params,
}: {
  params: Promise<{ lang: string; slug: string }>;
}) {
  const { lang: raw, slug } = await params;
  const lang = normalizeLang(raw);
  const t = await getT(lang);
  const model = getEquipmentDetail(slug, lang);
  if (!model) notFound();

  // Libellés de boutique traduits (le modèle porte les slugs bruts).
  if (model.source) {
    const parts = [
      ...(model.source.shops ?? []).map((s) => shopSourceLabel(s, t)),
      ...(model.source.label ? [model.source.label] : []),
    ];
    model.source.label = parts.length ? parts.join(' · ') : undefined;
  }

  if (model.chaos) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-6 md:px-6">
        <JsonLd
          data={{
            '@context': 'https://schema.org',
            '@type': 'Thing',
            name: model.name,
            url: buildUrl(lang, `/equipment/${slug}`),
          }}
        />
        <BackLink href={localePath(lang, '/equipment')} label={t('equip.detail.back')} />
        <ChaosDetail
          model={model}
          labels={{
            kind: t(`page.equipment.kind.${model.kind}` as TranslationKey),
            line: t('equip.chaos.line'),
            fixed: t('equip.chaos.fixed'),
            random: t('equip.chaos.random'),
            element: t('equip.filter.element'),
            grade: t('equip.detail.grade'),
            range: t('equip.detail.minmax'),
            lv: t('page.character.skill.level'),
          }}
        />
      </div>
    );
  }

  const labels: DetailLabels = {
    back: t('equip.detail.back'),
    configure: t('equip.detail.configure'),
    enhancement: t('equip.detail.enhancement'),
    breakthrough: t('equip.detail.breakthrough'),
    reforge: t('equip.detail.reforge'),
    available: t('equip.detail.available'),
    ascend: t('equip.detail.ascend'),
    ascended: t('equip.detail.ascended'),
    needs10: t('equip.detail.needs10'),
    mainStat: t('equip.detail.mainstat'),
    mainStats: t('equip.detail.mainstats'),
    substats: t('equip.detail.substats'),
    effect: t('equip.detail.effect'),
    setEffects: t('equip.detail.set_effects'),
    source: t('equip.detail.source'),
    recommendedBy: t('equip.detail.recommended_by'),
    ascension: t('equip.detail.ascension'),
    bonus15: t('equip.detail.bonus15'),
    priority: t('equip.detail.priority'),
    unlock: t('equip.ee.unlock'),
    upgrade: t('equip.ee.upgrade'),
    owner: t('equip.detail.owner'),
    singularitySuffix: t('equip.detail.singularity_suffix'),
    andMore: t('equip.detail.and_more'),
    activationCost: t('equip.detail.activation_cost'),
    stepCosts: t('equip.detail.step_costs'),
    gold: t('tools.hero-tracker.gold'),
    substatsRange: t('equip.detail.minmax'),
    step: t('equip.detail.step'),
    grade: t('equip.detail.grade'),
    pieces: {
      helmet: t('equip.detail.piece.helmet'),
      armor: t('equip.detail.piece.armor'),
      gloves: t('equip.detail.piece.gloves'),
      shoes: t('equip.detail.piece.shoes'),
    },
  };

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Thing',
    name: model.name,
    url: buildUrl(lang, `/equipment/${slug}`),
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 md:px-6">
      <JsonLd data={jsonLd} />
      <BackLink href={localePath(lang, '/equipment')} label={labels.back} />
      <EquipmentDetail model={model} labels={labels} locale={LANGUAGES[lang].htmlLang} />
    </div>
  );
}
