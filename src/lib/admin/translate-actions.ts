'use server';

/**
 * Server action d'AUTO-TRADUCTION éditoriale (admin) : traduit une prose EN vers
 * les langues du site en PRÉSERVANT les fragments à ne jamais traduire — tags
 * inline `{…}` (déjà localisés au rendu par `parse-text`), balises
 * `<color=…>`/`</color>`, cible d'un lien markdown `[libellé](cible)` (le
 * libellé, lui, se traduit) et sauts de ligne `\n`.
 *
 * Deux moteurs, bascule automatique :
 *   1. DeepL (primaire) — quota gratuit « Developer » (1 M caractères one-shot).
 *   2. Claude Haiku (fallback) — quand DeepL renvoie 456 (quota épuisé).
 * On brûle le gratuit d'abord ; le jour où il est vide, ça continue en Haiku
 * (centimes) sans intervention. `provider` indique lequel a servi.
 *
 * Correctness : les tags portent une clé EN et sont re-localisés par `parseText`
 * (le JP voit le nom JP d'Alice). On ne les traduit donc PAS : on les extrait, on
 * traduit la prose seule, on réinsère. DeepL utilise son mode XML `ignore_tags`
 * (robuste) ; Haiku reçoit des marqueurs `⟦n⟧` qu'on lui demande de préserver.
 *
 * Garde `IS_DEV` : outil local. Clés `DEEPL_API_KEY` / `ANTHROPIC_API_KEY`
 * (env / SOPS).
 */
import { type Lang } from '@/lib/i18n/config';
import { IS_DEV } from '@/lib/admin/guard';
import { syncDeeplGlossaries } from '@/lib/admin/deepl-glossary';
import {
  glossaryTermsIn,
  loadGlossary,
  type Glossary,
  type GlossaryLang,
} from '@/lib/admin/translate-glossary';

type Target = Exclude<Lang, 'en'>;
type Translations = Partial<Record<Lang, string>>;

// Fragments préservés LITTÉRALEMENT : tags inline complets + balises couleur
// (ouvrante/fermante) + CIBLE d'un lien markdown (`](…)` jusqu'à la parenthèse
// fermante : journal du site et événements, B77). Le TEXTE entre `<color>` et
// `</color>` est, lui, traduit, comme le libellé d'un lien `[…]`.
const PROTECT = /\{[^}]+\}|<\/?color[^>]*>|\]\([^)\n]*\)/gi;

// --- DeepL ---------------------------------------------------------------------

const DEEPL_LANG: Record<Target, string> = { jp: 'JA', kr: 'KO', zh: 'ZH', fr: 'FR', es: 'ES' };

class DeeplQuotaError extends Error {}

const xmlEscape = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const xmlUnescape = (s: string) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');

/**
 * Construit le payload XML DeepL en un passage : la prose est échappée XML, chaque
 * fragment protégé devient une balise VIDE `<x i="n"/>` (ignorée par DeepL). Le
 * rang vit dans un attribut, jamais dans le texte : un `<x>2</x>` faisait lire
 * « 2 » à DeepL, qui accordait la prose au chiffre (R-032 : « {E/Water}e option »,
 * « {E/Water}つ », « {D/…}点伤害 »).
 */
function toDeeplXml(text: string): { xml: string; tokens: string[] } {
  const tokens: string[] = [];
  let xml = '';
  let last = 0;
  for (const m of text.matchAll(PROTECT)) {
    const at = m.index ?? 0;
    if (at > last) xml += xmlEscape(text.slice(last, at));
    const i = tokens.length;
    tokens.push(m[0]);
    xml += `<x i="${i}"/>`;
    last = at + m[0].length;
  }
  if (last < text.length) xml += xmlEscape(text.slice(last));
  return { xml, tokens };
}

/** Une balise de `toDeeplXml` telle que DeepL la rend : vide, ou ouverte et refermée. */
const DEEPL_PLACEHOLDER = /<x\s+i=["'](\d+)["']\s*(?:\/>|>\s*<\/x>)/g;

async function translateDeepL(
  texts: string[],
  tgt: Target[],
  key: string,
  glossary: Glossary | null,
): Promise<{ results: Translations[]; note: string[] }> {
  const host = key.endsWith(':fx') ? 'https://api-free.deepl.com' : 'https://api.deepl.com';
  const prepared = texts.map(toDeeplXml);
  const results: Translations[] = texts.map(() => ({}));
  // Les noms propres du jeu, imposés par un glossaire par paire (R-031).
  const sync = glossary ? await syncDeeplGlossaries(host, key, glossary) : null;
  const note = sync ? [...sync.log, glossaryNote(glossary, tgt, sync.ids)] : [];

  // Un appel par langue cible (DeepL ne traduit que vers une langue à la fois).
  for (const l of tgt) {
    const res = await fetch(`${host}/v2/translate`, {
      method: 'POST',
      headers: { Authorization: `DeepL-Auth-Key ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: prepared.map((p) => p.xml),
        source_lang: 'EN',
        target_lang: DEEPL_LANG[l],
        tag_handling: 'xml',
        ignore_tags: ['x'],
        ...(sync?.ids[l] ? { glossary_id: sync.ids[l] } : {}),
      }),
    });
    if (res.status === 456) throw new DeeplQuotaError('Quota DeepL épuisé');
    if (!res.ok) throw new Error(`DeepL ${res.status} : ${await res.text()}`);
    const data = (await res.json()) as { translations: { text: string }[] };
    data.translations.forEach((tr, i) => {
      // Déséchappe la prose PUIS réinsère les tags bruts (qui contiennent des `<>`).
      const restored = xmlUnescape(tr.text).replace(
        DEEPL_PLACEHOLDER,
        (_, n: string) => prepared[i].tokens[Number(n)] ?? '',
      );
      results[i][l] = restored;
    });
  }
  return { results, note };
}

// --- Claude Haiku --------------------------------------------------------------

const LANG_NAMES: Record<Target, string> = {
  jp: '日本語 (Japanese)',
  kr: '한국어 (Korean)',
  zh: '中文 (Simplified Chinese)',
  fr: 'Français (French)',
  es: 'Español (Spanish)',
};

/** Masque les fragments protégés par des marqueurs `⟦n⟧` (préservés par le modèle). */
function maskBracket(text: string): { masked: string; tokens: string[] } {
  const tokens: string[] = [];
  const masked = text.replace(PROTECT, (m) => {
    const i = tokens.length;
    tokens.push(m);
    return `⟦${i}⟧`;
  });
  return { masked, tokens };
}

async function translateHaiku(
  texts: string[],
  tgt: Target[],
  key: string,
  glossary: Glossary | null,
): Promise<{ results: Translations[]; note: string[] }> {
  const masked = texts.map(maskBracket);
  const payload = masked.map((m, i) => ({ id: i, text: m.masked }));
  // Les noms propres du jeu présents dans les textes, avec leur traduction
  // officielle (R-031) : le glossaire de DeepL, rappelé au modèle.
  const terms = glossary
    ? glossaryTermsIn(
        glossary,
        masked.map((m) => m.masked),
        tgt as GlossaryLang[],
      ).slice(0, HAIKU_TERMS)
    : [];
  const system =
    'Tu traduis des notes éditoriales concises d’un wiki de jeu mobile (Outerplane). ' +
    'Traduis depuis l’anglais vers les langues demandées, avec un ton bref de guide de jeu. ' +
    'RÈGLE ABSOLUE : conserve chaque marqueur ⟦n⟧ et chaque saut de ligne littéral \\n EXACTEMENT ' +
    'tel quel et à la même place — ne les traduis pas, ne les réordonne pas, ne les supprime pas. ' +
    (terms.length
      ? 'NOMS PROPRES DU JEU : quand un de ces termes anglais apparaît, emploie EXACTEMENT sa traduction ' +
        `officielle dans chaque langue : ${JSON.stringify(terms)}. `
      : '') +
    'Réponds UNIQUEMENT par un objet JSON, sans aucun texte autour.';
  const user =
    `Langues cibles : ${tgt.map((l) => `${l} = ${LANG_NAMES[l]}`).join(', ')}.\n` +
    'Pour chaque entrée, renvoie ses traductions.\n' +
    'Format STRICT : {"0": {"jp":"…","kr":"…"}, "1": {…}} — une clé par id, une sous-clé par code langue.\n\n' +
    `Entrées :\n${JSON.stringify(payload)}`;

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' }, // prettier-ignore
    body: JSON.stringify({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 4096,
      system,
      messages: [{ role: 'user', content: user }],
    }),
  });
  if (!res.ok) throw new Error(`Anthropic ${res.status} : ${await res.text()}`);
  const data = (await res.json()) as { content?: { text?: string }[] };
  const raw = data.content?.[0]?.text ?? '';
  const slice = raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1);
  let parsed: Record<string, Record<string, string>>;
  try {
    parsed = JSON.parse(slice) as Record<string, Record<string, string>>;
  } catch {
    throw new Error('Non-JSON model response — retry');
  }
  const results = texts.map((_, i) => {
    const out: Translations = {};
    const row = parsed[String(i)] ?? {};
    const restore = (s: string) =>
      s.replace(/⟦(\d+)⟧/g, (_, n) => masked[i].tokens[Number(n)] ?? '');
    for (const l of tgt) if (typeof row[l] === 'string') out[l] = restore(row[l]);
    return out;
  });
  return {
    results,
    note: glossary
      ? [
          `glossaire du jeu : ${terms.length} nom${terms.length > 1 ? 's' : ''} propre${terms.length > 1 ? 's' : ''} rappelé${terms.length > 1 ? 's' : ''} à Haiku.`,
        ]
      : [],
  };
}

/** Combien de noms propres le prompt de Haiku reçoit au plus. */
const HAIKU_TERMS = 150;

/** La ligne du journal : le glossaire appliqué, langue par langue. */
function glossaryNote(
  glossary: Glossary | null,
  tgt: readonly Target[],
  ids: Partial<Record<GlossaryLang, string>>,
): string {
  if (!glossary) return '';
  const on = tgt.filter((l) => ids[l]);
  const off = tgt.filter((l) => !ids[l]);
  const n = glossary.entries.jp.length;
  return on.length
    ? `glossaire du jeu (${n} noms propres) appliqué en ${on.join(', ')}${off.length ? ` ; pas en ${off.join(', ')}` : ''}.`
    : 'glossaire du jeu non appliqué : la traduction part sans lui.';
}

// --- Point d'entrée : DeepL puis fallback Haiku ---------------------------------

/**
 * Traduit chaque `texts[i]` (EN) vers les `targets` (hors `en`). Retour aligné
 * sur l'entrée. `provider` = moteur ayant servi (`deepl`, `haiku`, ou `none`).
 * DeepL d'abord ; sur quota épuisé (456), bascule Haiku si sa clé est présente.
 */
export async function autoTranslate(texts: string[], targets: Lang[]): Promise<Translated> {
  // Les blancs du bord (un `\n\n` final saisi) ne partent pas au moteur, qui
  // les perd ou en ajoute (R-032) : chaque traduction reprend ceux de l'anglais.
  const edges = texts.map((t) => {
    const core = t.trim();
    const at = core ? t.indexOf(core) : t.length;
    return { lead: t.slice(0, at), core, trail: t.slice(at + core.length) };
  });
  const out = await translateCores(
    edges.map((e) => e.core),
    targets,
  );
  return {
    ...out,
    results: out.results.map((tr, i) => {
      const { lead, trail } = edges[i];
      const wrapped: Translations = {};
      for (const [l, v] of Object.entries(tr) as [Lang, string][])
        wrapped[l] = `${lead}${v.trim()}${trail}`;
      return wrapped;
    }),
  };
}

/**
 * Ce que rend la traduction : un dict par texte, le moteur, et le journal du
 * glossaire des noms propres (créé, appliqué, ou pourquoi il ne l'est pas).
 */
interface Translated {
  results: Translations[];
  provider: 'deepl' | 'haiku' | 'none';
  glossary?: string[];
}

/** `autoTranslate` sur des textes sans blancs au bord. */
async function translateCores(texts: string[], targets: Lang[]): Promise<Translated> {
  const empty = { results: texts.map(() => ({}) as Translations), provider: 'none' as const };
  if (!IS_DEV) return empty;
  const tgt = targets.filter((l): l is Target => l !== 'en');
  if (!texts.length || !tgt.length) return empty;

  const deeplKey = (process.env.DEEPL_API_KEY ?? process.env.DEEPL_API)?.trim();
  const anthropicKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (!deeplKey && !anthropicKey)
    throw new Error('No key (DEEPL_API_KEY or ANTHROPIC_API_KEY) in .env.local / SOPS.');

  // Le glossaire des noms propres du jeu : illisible (pas de `.gamedata`), la
  // traduction part sans lui, et le dit.
  const loaded = loadGlossary();
  const glossary = 'glossary' in loaded ? loaded.glossary : null;
  const unread = 'error' in loaded ? [`glossaire du jeu illisible : ${loaded.error}`] : [];
  const haiku = async (): Promise<Translated> => {
    const out = await translateHaiku(texts, tgt, anthropicKey ?? '', glossary);
    return { results: out.results, provider: 'haiku', glossary: [...unread, ...out.note] };
  };

  if (deeplKey) {
    try {
      const out = await translateDeepL(texts, tgt, deeplKey, glossary);
      return {
        results: out.results,
        provider: 'deepl',
        glossary: [...unread, ...out.note].filter(Boolean),
      };
    } catch (e) {
      if (!(e instanceof DeeplQuotaError)) throw e;
      if (!anthropicKey)
        throw new Error('DeepL quota exhausted (1 M) — add ANTHROPIC_API_KEY to switch to Haiku.'); // prettier-ignore
      return haiku();
    }
  }
  if (anthropicKey) return haiku();
  throw new Error('No key (DEEPL_API_KEY or ANTHROPIC_API_KEY) in .env.local / SOPS.');
}
