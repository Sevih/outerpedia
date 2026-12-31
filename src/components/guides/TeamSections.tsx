import type { LocalizedText } from '@contracts';
import { getT } from '@/i18n';
import type { Lang } from '@/lib/i18n/config';
import { lRec } from '@/lib/i18n/localize';
import { parseText } from '@/lib/parse-text';
import { TeamSlots } from '@/components/guides/TeamSlots';

type LText = LocalizedText & { en: string };

interface TeamSection {
  title?: LText;
  slots: string[][];
  note?: LText;
}

/**
 * Équipes d'un guide : `versions/<clé>/teams.json` (World Boss, Joint Challenge)
 * ou clé `teams` d'un `content.json` (Chaos Rift). Forme courte `{ slots }` = une
 * équipe sans titre.
 */
export interface GuideTeams {
  slots?: string[][];
  note?: LText;
  sections?: TeamSection[];
}

const teamSections = (teams: GuideTeams | undefined): TeamSection[] =>
  teams?.sections ??
  (teams?.slots ? [{ slots: teams.slots, ...(teams.note ? { note: teams.note } : {}) }] : []);

/** Un carrousel par équipe (`TeamSlots`), rien sans équipe. */
export async function TeamSections({ teams, lang }: { teams?: GuideTeams; lang: Lang }) {
  const t = await getT(lang);
  return teamSections(teams).map((s, i) => (
    <TeamSlots
      key={i}
      title={
        s.title
          ? `${t('guides.team_selector')} — ${lRec(s.title, lang) || s.title.en}`
          : t('guides.team_selector')
      }
      lang={lang}
      slots={s.slots}
      note={s.note ? parseText(lRec(s.note, lang), { lang, t, strict: true }) : undefined}
      labels={{
        prev: t('guides.team.prev_option'),
        next: t('guides.team.next_option'),
      }}
    />
  ));
}
