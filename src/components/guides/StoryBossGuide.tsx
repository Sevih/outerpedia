import type { LocalizedText } from '@contracts';
import { getT } from '@/i18n';
import { lRec } from '@/lib/i18n/localize';
import { parseText, type ParseCtx } from '@/lib/parse-text';
import { guideShareImage, readGuideFile, type GuideContentProps } from '@/lib/data/guides';
import {
  bossWaveMonsters,
  encounterLabel,
  encountersOfIds,
  pickMonsters,
} from '@/lib/data/encounters';
import { BossEncounters } from '@/components/guides/BossEncounters';
import { TacticalTips } from '@/components/guides/TacticalTips';
import { RecommendedCharacters } from '@/components/guides/RecommendedCharacters';
import { TeamSections, type GuideTeams } from '@/components/guides/TeamSections';
import { GameText } from '@/components/ui/GameText';
import { MultiVideoEmbed, type VideoItem } from '@/components/ui/MultiVideoEmbed';
import { VideoJsonLd } from '@/components/seo/VideoJsonLd';
import { getVeryHard, veryHardStageOf } from '@/lib/data/very-hard';
import { getMonster } from '@/lib/data/monsters';
import type { Lang } from '@/lib/i18n/config';

type LText = LocalizedText & { en: string };

/** Contenu éditorial d'un guide de stage d'histoire (`content.json`). */
export interface StoryGuideContent {
  intro: LText;
  /**
   * Ce que le stage a de particulier À SAVOIR AVANT le combat — en pratique, le
   * stage jumeau que le guide couvre aussi (« vaut aussi pour S2 Hard 5-9 »).
   * Il se lit AVANT le boss, pas au milieu des conseils : il change le périmètre
   * de ce qu'on lit. Une note unique OU plusieurs paragraphes (rétro-compatible).
   */
  note?: LText | LText[];
  tips?: LText[];
  recommended?: { characters: string[]; reason?: LText }[];
  /** Équipes en carrousel (Chaos Rift), comme les World Boss. */
  teams?: GuideTeams;
  /** Vidéos de combat (Very Hard, Chaos Rift), le lecteur des autres guides de boss. */
  videos?: VideoItem[];
}

/**
 * RENDU PARTAGÉ d'un guide de STAGE D'HISTOIRE — intro, boss aux deux modes
 * (Story Normal / Story Hard), conseils, personnages recommandés.
 *
 * Les 20 anciens guides adventure étaient ISOMORPHES : aucun n'avait de section
 * en propre, seul variait le NOMBRE de blocs. Ils vivaient pourtant en 20 TSX
 * qui recopiaient chacun la même mécanique — et surtout, cinq d'entre eux
 * câblaient à la main les comparses du boss (Sterope, Maxie, Roxie, Vlada) dans
 * un `MinionDisplay` piloté par un `useState` synchronisé sur le sélecteur de
 * version, avec deux API concurrentes selon le guide. Ici, les comparses sont
 * simplement les autres monstres de la VAGUE DU BOSS (`bossWaveMonsters`) : ils
 * viennent de la donnée, ils suivent le mode tout seuls, et un guide n'est plus
 * que `meta.json` + `content.json` — lu ICI (`readGuideFile`, comme TowerGuide),
 * l'`index.tsx` du guide n'étant qu'un re-export d'une ligne, identique dans
 * toute la famille. Les deux stages que cette règle ne sert pas
 * (Alpha combat une vague avant Leo ; Maxwell traîne un clone et un orbe muets)
 * désignent leurs monstres dans le meta — une DONNÉE, pas un cas dans le code.
 *
 * Le combat vient des `dungeons` du META : l'histoire n'a pas de `group` (cf.
 * `encountersOfIds`). Le mode le plus dur ouvre par défaut — c'est pour lui que
 * les conseils sont écrits, et le bandeau le dit.
 *
 * STRICT : un `content.json` absent, un donjon, un tag ou un nom de perso
 * inconnu JETTE (build SSG cassé), comme partout ailleurs dans les guides.
 */
export async function StoryBossGuide({ lang, guide }: GuideContentProps) {
  const t = await getT(lang);
  const ctx: ParseCtx = { lang, t, strict: true };
  const at = `${guide.category}/${guide.slug}`;

  if (!guide.dungeons?.length) {
    throw new Error(`${at} : « dungeons » manquant dans meta.json (guide de stage d'histoire).`);
  }
  const content = readGuideFile<StoryGuideContent>(guide, 'content.json');
  if (!content) {
    throw new Error(
      `${at} : content.json manquant (guide de stage d'histoire — cf. StoryBossGuide).`,
    );
  }

  // Les conseils sont écrits pour le mode le plus dur — le dire, comme partout :
  // le lecteur qui bascule sur Normal doit savoir que ce qu'il lit dessous ne
  // parle pas de son combat.
  const encounters = encountersOfIds(guide.dungeons);
  const target = encounterLabel(encounters[encounters.length - 1].ref, lang, t);

  // Le guide peut DÉSIGNER ses monstres quand la vague du boss ne dit pas le
  // combat (cf. `GuideMeta.monsters`). Un id qui ne tombe dans AUCUN donjon est
  // une carte qui disparaîtrait sans un bruit : on casse le build à la place.
  const chosen = guide.monsters;
  if (chosen) {
    for (const id of chosen) {
      if (!encounters.some((e) => e.monsters.some((m) => m.id === id))) {
        throw new Error(
          `${at} : monstre « ${id} » (meta.monsters) absent des donjons du guide ` +
            `(${guide.dungeons.join(', ')}).`,
        );
      }
    }
  }

  return (
    <>
      {/* Du contenu éditorial, pas une légende : même encre que le reste du guide. */}
      <p className="text-content text-sm leading-relaxed">
        {parseText(lRec(content.intro, lang), ctx)}
      </p>

      {(() => {
        const notes = content.note
          ? Array.isArray(content.note)
            ? content.note
            : [content.note]
          : [];
        return notes.length ? (
          <div className="border-highlight space-y-1 border-l-2 py-1 pl-3">
            {notes.map((n, i) => (
              <p key={i} className="text-content text-sm italic">
                {parseText(lRec(n, lang), ctx)}
              </p>
            ))}
          </div>
        ) : null;
      })()}

      <VeryHardResonance dungeon={guide.dungeons[guide.dungeons.length - 1]} lang={lang} />

      <BossEncounters
        dungeons={guide.dungeons}
        lang={lang}
        monsters={chosen ? (e) => pickMonsters(e, chosen) : bossWaveMonsters}
      />

      {content.tips?.length ? (
        <>
          <p className="text-content text-xs italic">
            {t('guides.difficulty.tips_for', { difficulty: target })}
          </p>
          <TacticalTips
            title={t('guides.tips.tactical')}
            tips={content.tips.map((tip) => parseText(lRec(tip, lang), ctx))}
          />
        </>
      ) : null}

      {content.recommended?.length ? (
        <RecommendedCharacters
          title={t('guides.recommended.title')}
          lang={lang}
          groups={content.recommended.map((g) => ({
            characters: g.characters,
            reason: g.reason ? parseText(lRec(g.reason, lang), ctx) : undefined,
          }))}
        />
      ) : null}

      <TeamSections teams={content.teams} lang={lang} />

      {content.videos?.length ? (
        <section className="space-y-2">
          <h2 className="text-content-strong text-xl font-bold">{t('guides.combat_footage')}</h2>
          <MultiVideoEmbed byLabel={t('video.by')} videos={content.videos} />
          <VideoJsonLd videos={content.videos} thumbnail={guideShareImage(guide)} />
        </section>
      ) : null}
    </>
  );
}

const RESONANCE_TARGET: LText = {
  en: 'Applies to:',
  jp: '適用対象：',
  kr: '적용 대상:',
  zh: '适用对象：',
  fr: "S'applique à :",
  es: 'Se aplica a:',
};

/**
 * La REGIONAL RESONANCE d'un stage Very Hard (patch 1.4.23) : les effets de sa
 * région et le monstre qui les reçoit, lus dans `very-hard.json` — textes du
 * jeu. Rien pour un stage qui n'est pas Very Hard : les guides Normal / Hard
 * ne changent pas.
 */
export function VeryHardResonance({ dungeon, lang }: { dungeon: string; lang: Lang }) {
  const vh = veryHardStageOf(dungeon);
  if (!vh) return null;
  const names = vh.stage.buffed.map((id) => {
    const m = getMonster(id);
    if (!m)
      throw new Error(`very-hard : monstre « ${id} » (stage ${dungeon}) absent de monsters.json.`);
    return lRec(m.name, lang) || m.name.en;
  });
  return (
    <section className="border-line-subtle bg-surface-raised rounded-xl border p-3 text-sm">
      <h3 className="text-content-strong font-bold">
        {lRec(getVeryHard().title, lang)}
        <span className="text-content-muted ml-2 text-xs font-normal">
          {lRec(vh.area.name, lang)}
        </span>
      </h3>
      <ul className="mt-1 space-y-0.5">
        {vh.area.buffs.map((b) => (
          <li key={b.buff}>
            <GameText text={lRec(b.desc, lang)} className="text-xs" />
          </li>
        ))}
      </ul>
      <p className="text-content-muted mt-1 text-xs">
        {lRec(RESONANCE_TARGET, lang)} {names.join(', ')}
      </p>
    </section>
  );
}
