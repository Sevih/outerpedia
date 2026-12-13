/**
 * Accès aux CONDITIONS DE DÉBLOCAGE (`data/generated/unlock-content.json`).
 * Donnée générée → import statique figé (même choix que characters.ts).
 */
import type { StoryMode, UnlockEntry } from '@contracts';
import type { Lang } from '@/lib/i18n/config';
import { lRec } from '@/lib/i18n/localize';
import unlockData from '@data/generated/unlock-content.json';

const ENTRIES = (unlockData as { entries: UnlockEntry[] }).entries;

// Plusieurs lignes ContentLockTemplet peuvent partager un ContentType : la
// PREMIÈRE gagne, comme dans le jeu (`CTempletManager.GetContentLock` rend la
// première trouvée). Le générateur garde l'ordre de la table (tri stable).
let byType: Map<string, UnlockEntry> | undefined;

/** Entrée de déblocage d'un ContentType (`WORLD_BOSS`, `PVE_TOWER`…). */
export function getUnlockEntry(contentType: string): UnlockEntry | undefined {
  if (!byType) {
    byType = new Map();
    for (const e of ENTRIES) if (!byType.has(e.contentType)) byType.set(e.contentType, e);
  }
  return byType.get(contentType);
}

// --- Condition de déblocage en texte (tag `{U/<ContentType>}`) ---------------

/** Guillemets d'un titre de stage, comme dans les guides de chaque langue. */
const QUOTES: Record<Lang, [string, string]> = {
  en: ['"', '"'],
  fr: ['« ', ' »'],
  es: ['«', '»'],
  jp: ['「', '」'],
  kr: ['「', '」'],
  zh: ['「', '」'],
};

/** jp et zh collent le titre au code du stage ; les autres langues l'espacent. */
const GLUE: Record<Lang, string> = { en: ' ', fr: ' ', es: ' ', jp: '', kr: ' ', zh: '' };

/**
 * Noms des deux campagnes (patch 21/07), transcrits des chaînes de quête du jeu
 * (SYS_GUIDE_QUEST_ORIGIN_* : « Clear Origin Story 1-4 ») ; en fr, « Histoire
 * d'origine » (sevih, 13/12, R-083). Seule source : le guide Unlocking Content
 * les reprend pour ses libellés de mode (R-084). Le texte de la condition ne les
 * dit que quand une condition en histoire et une en origine coexistent : sinon
 * deux « S1-1-3 » se suivraient sans qu'on sache lequel est lequel (R-081).
 */
export const STORY_MODE_NAMES: Record<StoryMode, Record<Lang, string>> = {
  story: { en: 'Story', jp: 'ストーリー', kr: '스토리', zh: '剧情', fr: 'Story', es: 'Historia' },
  origin: {
    en: 'Origin Story',
    jp: 'オリジンストーリー',
    kr: '오리진 스토리',
    zh: '起源剧情',
    fr: "Histoire d'origine",
    es: 'Historia de Origen',
  },
};

/** Parenthèses du mode : pleine largeur et collées en jp et zh. */
const modeNote = (name: string, lang: Lang) =>
  lang === 'jp' || lang === 'zh' ? `（${name}）` : ` (${name})`;

/** Plusieurs lignes de condition = l'une OU l'autre (comme le guide Unlocking Content). */
const OR: Record<Lang, string> = {
  en: ' or ',
  fr: ' ou ',
  es: ' o ',
  jp: ' または ',
  kr: ' 또는 ',
  zh: ' 或 ',
};

/**
 * Condition de déblocage d'un ContentType en texte, dans la langue de la page :
 * le code du stage puis son titre officiel entre les guillemets de la langue
 * (« S1H-1-5 "Gustav, Once Again" »). Plusieurs conditions se lisent « A ou B ».
 * Un stage sans code rend son titre seul. Quand des conditions en histoire et en
 * origine coexistent, chacune dit son mode entre parenthèses (« S1-1-3 "Securing
 * Parts (2)" (Story) or S1-1-3 "A Knight Appears" (Origin Story) »).
 * `undefined` : ContentType inconnu ou
 * sans condition lisible (le tag s'affiche alors en rouge).
 */
export function unlockConditionText(contentType: string, lang: Lang): string | undefined {
  const entry = getUnlockEntry(contentType.trim());
  if (!entry) return undefined;
  const [open, close] = QUOTES[lang];
  const mixed = new Set(entry.requirements.map((r) => r.mode).filter(Boolean)).size > 1;
  const parts = entry.requirements
    .map((r) => {
      const name = lRec(r.dungeonName, lang);
      const title = name ? `${open}${name}${close}` : '';
      const text = r.stage && title ? `${r.stage}${GLUE[lang]}${title}` : (r.stage ?? title);
      return text && mixed && r.mode ? text + modeNote(STORY_MODE_NAMES[r.mode][lang], lang) : text;
    })
    .filter(Boolean);
  return parts.length ? parts.join(OR[lang]) : undefined;
}
