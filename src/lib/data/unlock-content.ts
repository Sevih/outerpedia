/**
 * Accès aux CONDITIONS DE DÉBLOCAGE (`data/generated/unlock-content.json`).
 * Donnée générée → import statique figé (même choix que characters.ts).
 */
import type { StoryMode, UnlockEntry, UnlockRequirement } from '@contracts';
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
 * « Finir tel Floor de tel mode », tournure des missions du jeu
 * (SYS_MISSION_FIRSTCLEAR_DMTOWER_* : « Clear Skyward Tower 10F », « Terminer
 * Tour Skyward 10F »). Le Floor et le mode viennent des données.
 */
const CLEAR_FLOOR: Record<Lang, (floor: string, mode: string) => string> = {
  en: (floor, mode) => `Clear ${floor} of ${mode}`,
  fr: (floor, mode) => `Terminer le ${floor} de « ${mode} »`,
  es: (floor, mode) => `Supera el ${floor} de ${mode}`,
  jp: (floor, mode) => `${mode}の${floor}をクリア`,
  kr: (floor, mode) => `${mode} ${floor} 클리어`,
  zh: (floor, mode) => `通关${mode}${floor}`,
};

/** Stage cité par un `lockText`, dans toutes les langues : « [3-8. Tree of Sephirot] ». */
const CITES_STAGE = /\d+-\d+/;

/** Floor requis en texte ; '' quand le donjon n'en finit pas un, ou sans nom. */
function floorText(r: UnlockRequirement, lang: Lang): string {
  if (!r.floor) return '';
  const entry = getUnlockEntry(r.floor.contentType);
  const mode = lRec(entry?.officialName ?? entry?.lockScreenName, lang);
  const floor = lRec(r.floor.name, lang);
  return mode && floor ? CLEAR_FLOOR[lang](floor, mode) : '';
}

/**
 * Condition de déblocage d'un ContentType en texte, dans la langue de la page :
 * le code du stage puis son titre officiel entre les guillemets de la langue
 * (« S1H-1-5 "Gustav, Once Again" »). Plusieurs conditions se lisent « A ou B ».
 * Un stage sans code rend son titre seul. Quand des conditions en histoire et en
 * origine coexistent, chacune dit son mode entre parenthèses (« S1-1-3 "Securing
 * Parts (2)" (Story) or S1-1-3 "A Knight Appears" (Origin Story) »).
 *
 * Deux cas où le donjon de la table ne dit pas la condition au joueur :
 *  - `floor` (IRREGULAR_CHASE) : le Floor à finir, pas la coordonnée du nœud ;
 *  - un `lockText` qui ne cite AUCUN stage : c'est lui qui énonce la condition
 *    (PVE_TOWER_HARD : finir Skyward Tower 100F, alors que la table pointe
 *    S1-3-11, R-184 ; ADVENTURE_LICENSE : son scénario de lobby « Monad Gate:
 *    Epilogue 2 »). On rend la phrase de l'écran de verrouillage, sans son point
 *    final, le tag se lisant au milieu d'une phrase. Un `lockText` qui cite un
 *    stage est ignoré : il ne donne que la première des conditions.
 *
 * `undefined` : ContentType inconnu ou sans condition lisible (le tag s'affiche
 * alors en rouge).
 */
export function unlockConditionText(contentType: string, lang: Lang): string | undefined {
  const entry = getUnlockEntry(contentType.trim());
  if (!entry) return undefined;
  const lock = lRec(entry.lockText, lang).trim();
  if (lock && !CITES_STAGE.test(lock)) return lock.replace(/[.。]$/, '');
  const [open, close] = QUOTES[lang];
  const mixed = new Set(entry.requirements.map((r) => r.mode).filter(Boolean)).size > 1;
  const parts = entry.requirements
    .map((r) => {
      const floor = floorText(r, lang);
      if (floor) return floor;
      const name = lRec(r.dungeonName, lang);
      const title = name ? `${open}${name}${close}` : '';
      const text = r.stage && title ? `${r.stage}${GLUE[lang]}${title}` : (r.stage ?? title);
      return text && mixed && r.mode ? text + modeNote(STORY_MODE_NAMES[r.mode][lang], lang) : text;
    })
    .filter(Boolean);
  return parts.length ? parts.join(OR[lang]) : undefined;
}
