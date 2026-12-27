import type { Lang } from '@/lib/i18n/config';
import { getT } from '@/i18n';
import { ShareButtons } from '@/components/ui/ShareButtons';
import { GameText } from '@/components/ui/GameText';
import { ImmunityBadges } from '@/components/character/EffectChips';
import type { BossImmunityView } from '@/lib/data/boss-view';
import { FullArtCarousel, type FullArt } from './FullArtCarousel';

export interface OverviewBadge {
  label: string;
  /** Icône (tag éditorial) — absent pour le badge rôle. */
  iconSrc?: string;
  /** Classe de fond (badge rôle). */
  bgClass?: string;
}

export interface OverviewProps {
  hex: string;
  /** Id de BASE du perso — la clé du choix de portrait (réglages du site). */
  charId: string;
  fullArts: FullArt[];
  /** Badge type d'unité (premium/festival/…), si taggé. */
  unitTag: OverviewBadge | null;
  /** Badge rôle (dps/support/sustain), si curé. */
  roleTag: OverviewBadge | null;
  /** Épithète affichée en eyebrow (nickname), si le jeu la préfixe. */
  prefix: string | null;
  name: string;
  /** Suffixe sr-only du h1 (SEO). */
  srSuffix: string;
  rarity: number;
  element: { label: string; iconSrc: string; textClass: string };
  klass: { label: string; iconSrc: string };
  subClass: { label: string; iconSrc: string } | null;
  starSrc: string;
  /** Paires label → valeur (VA, anniversaire, taille, poids). */
  meta: Array<[string, string]>;
  story: string | null;
  /** Immunités propres du perso (`resolveImmunities`) — vide pour la plupart. */
  immunities: BossImmunityView[];
  /** Buffs que le jeu refuse à ce héros. */
  refusedBuffs: BossImmunityView[];
  lang: Lang;
}

/**
 * Ligne « Immunités » du header : les icônes des boss (`ImmunityBadges`), sous
 * rareté/élément/classe. Rien quand le perso n'en a pas — le cas de presque tout
 * le roster.
 */
export function OverviewImmunities({
  label,
  immunities,
  lang,
}: {
  label: string;
  immunities: BossImmunityView[];
  lang: Lang;
}) {
  if (!immunities.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <span className="text-2xs font-mono tracking-[0.14em] text-zinc-200 uppercase">{label}</span>
      <ImmunityBadges immunities={immunities} lang={lang} />
    </div>
  );
}

/**
 * Header « héros » de la fiche (porté tel quel) : art en pied + badges + nom
 * monumental (dernière lettre à l'accent élément) + rareté/élément/classe +
 * méta profil + histoire.
 */
export async function OverviewSection(p: OverviewProps) {
  const t = await getT(p.lang);
  return (
    <section
      id="overview"
      className="relative scroll-mt-24"
      style={{
        background: `radial-gradient(ellipse 60% 70% at 28% 45%, ${p.hex}16 0%, transparent 68%)`,
      }}
    >
      <div className="mx-auto grid max-w-330 grid-cols-1 gap-8 px-4 py-8 md:px-6 lg:grid-cols-[360px_1fr] lg:gap-14 lg:px-8 lg:py-14">
        <FullArtCarousel
          items={p.fullArts}
          charId={p.charId}
          hex={p.hex}
          strings={{
            prev: t('aria.prev_art'),
            next: t('aria.next_art'),
            show: t('aria.show_art'),
            usePortrait: t('settings.use_portrait'),
            inUse: t('settings.portrait_in_use'),
          }}
        />

        {/* Colonne méta */}
        <div className="flex min-w-0 flex-col gap-5 lg:pt-3">
          <div className="flex flex-wrap items-center gap-2">
            {p.unitTag && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/5 px-3 py-1 text-sm ring-1 ring-white/10">
                {p.unitTag.iconSrc && (
                  <img src={p.unitTag.iconSrc} alt="" aria-hidden width={16} height={16} />
                )}
                {p.unitTag.label}
              </span>
            )}
            {p.roleTag && (
              <span
                className={`inline-flex items-center rounded-full px-3 py-1 text-sm text-white ring-1 ring-white/10 ${p.roleTag.bgClass ?? ''}`}
              >
                {p.roleTag.label}
              </span>
            )}
            <span className="ml-auto">
              <ShareButtons
                title={p.prefix ? `${p.prefix} ${p.name}` : p.name}
                lang={p.lang}
                strings={{
                  shareOn: t('share.on'),
                  copyLink: t('share.copy_link'),
                  copied: t('common.copied'),
                }}
              />
            </span>
          </div>

          <div>
            {p.prefix && (
              <div
                className="mb-2 font-mono text-xs font-medium tracking-[0.28em] uppercase lg:mb-3 lg:text-[13px] lg:tracking-[0.3em]"
                style={{ color: p.hex }}
              >
                {p.prefix}
              </div>
            )}
            <h1 className="font-game text-5xl leading-[0.95] font-bold tracking-tight text-zinc-100 lg:text-7xl">
              {p.name.slice(0, -1)}
              <span style={{ color: p.hex, textShadow: `0 0 32px ${p.hex}55` }}>
                {p.name.slice(-1)}
              </span>
              <span className="sr-only">{p.srSuffix}</span>
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <span className="inline-flex items-center gap-0.5">
              {[...Array(p.rarity)].map((_, i) => (
                <img key={i} src={p.starSrc} alt="" aria-hidden width={20} height={20} />
              ))}
              {/* Une phrase pour la rangée entière : un `alt` par étoile ferait
                  annoncer « star » autant de fois que la rareté. */}
              <span className="sr-only">{t('aria.star_rarity', { rarity: p.rarity })}</span>
            </span>
            <span className="h-4.5 w-px bg-white/15" />
            <span
              className={`inline-flex items-center gap-1.5 text-sm font-medium ${p.element.textClass}`}
            >
              <img src={p.element.iconSrc} alt="" aria-hidden width={22} height={22} />
              {p.element.label}
            </span>
            <span className="inline-flex items-center gap-1.5 text-sm text-zinc-200">
              <img src={p.klass.iconSrc} alt="" aria-hidden width={22} height={22} />
              {p.klass.label}
            </span>
            {p.subClass && (
              <span className="inline-flex items-center gap-1.5 text-sm text-zinc-400">
                <img src={p.subClass.iconSrc} alt="" aria-hidden width={22} height={22} />
                {p.subClass.label}
              </span>
            )}
          </div>

          <OverviewImmunities
            label={t('guides.boss_display.immunities')}
            immunities={p.immunities}
            lang={p.lang}
          />
          <OverviewImmunities
            label={t('page.character.refused_buffs')}
            immunities={p.refusedBuffs}
            lang={p.lang}
          />

          {p.meta.length > 0 && (
            <div className="flex flex-wrap gap-x-8 gap-y-3 border-y border-white/6 py-3.5">
              {p.meta.map(([label, value]) => (
                <div key={label}>
                  <div className="text-2xs font-mono tracking-[0.14em] text-zinc-200 uppercase">
                    {label}
                  </div>
                  <div className="mt-0.5 text-sm text-zinc-200">{value}</div>
                </div>
              ))}
            </div>
          )}

          {p.story && (
            <GameText
              text={p.story}
              className="max-w-2xl text-sm leading-relaxed whitespace-pre-line text-zinc-300"
            />
          )}
        </div>
      </div>
    </section>
  );
}
