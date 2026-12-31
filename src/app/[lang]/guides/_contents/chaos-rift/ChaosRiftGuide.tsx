import { StoryBossGuide } from '@/components/guides/StoryBossGuide';
import { TacticalTips } from '@/components/guides/TacticalTips';
import type { GuideContentProps } from '@/lib/data/guides';
import { getT } from '@/i18n';
import { lRec } from '@/lib/i18n/localize';
import { parseText } from '@/lib/parse-text';
import advice from './advice.json';

/**
 * Guide d'un boss du Chaos Rift : le cadre de conseils COMMUN à tous les boss
 * (`advice.json`, un seul fichier), puis le guide du boss. Ce qui vaut pour tous
 * s'écrit là, pas dans les `content.json`.
 */
export async function ChaosRiftGuide(props: GuideContentProps) {
  const { lang } = props;
  const t = await getT(lang);
  return (
    <>
      <TacticalTips
        title={lRec(advice.title, lang)}
        tips={advice.tips.map((tip) => parseText(lRec(tip, lang), { lang, t, strict: true }))}
      />
      <StoryBossGuide {...props} />
    </>
  );
}
