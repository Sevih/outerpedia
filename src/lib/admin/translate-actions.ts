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
 * Noms propres du jeu (R-031, `translate-glossary.ts`) : DeepL reçoit le nom
 * officiel de la langue cible dans une balise ignorée, Haiku la liste dans son
 * prompt.
 *
 * Garde `IS_DEV` : outil local. Clés `DEEPL_API_KEY` / `ANTHROPIC_API_KEY`
 * (env / SOPS).
 */
import { type Lang } from '@/lib/i18n/config';
import { IS_DEV } from '@/lib/admin/guard';
import { resolveInlineBatch } from '@/lib/admin/inline-preview';
import { fixKoreanParticles } from '@/lib/admin/korean-particles';
import { getGlossaries } from '@/lib/data/glossaries';
import type { InlineSegment } from '@/lib/parse-text';
import {
  agreeFeminine,
  glossaryMatcher,
  glossaryTermsIn,
  loadGlossary,
  type Glossary,
  type GlossaryLang,
  type GlossaryMatcher,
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

/** Un guide entier part en un appel : large, mais une panne ne laisse pas « Traduire » suspendu. */
const TRANSLATE_TIMEOUT_MS = 90_000;

const xmlEscape = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const xmlUnescape = (s: string) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');

/** Ce que DeepL lit à la place des fragments d'un texte, dans une langue cible. */
interface XmlCtx {
  /** Le libellé d'un tag dans la langue cible (`''` : balise vide). */
  label: (fragment: string) => string;
  /** Les noms propres du jeu à imposer, ou `null`. */
  names: GlossaryMatcher | null;
}

const NO_CTX: XmlCtx = { label: () => '', names: null };

/**
 * Construit le payload XML DeepL en un passage : la prose est échappée XML, chaque
 * fragment protégé devient une balise `<x i="n">` (ignorée par DeepL). Le rang vit
 * dans un attribut, jamais dans le texte : un `<x>2</x>` faisait lire « 2 » à
 * DeepL, qui accordait la prose au chiffre (R-032 : « {E/Water}e option »,
 * « {E/Water}つ », « {D/…}点伤害 »).
 *
 * La balise d'un tag porte son libellé dans la langue cible (« 감전 » pour
 * `{D/BT_DOT_LIGHTNING}`) : vide, DeepL y voyait une case à remplir par une
 * quantité (« hits {D/…} targets » → kr « {D/…}개의 대상 », zh « {D/…}个目标 »,
 * R-032 bis, essais du 11/12). Un nom propre du jeu repéré dans la prose part de
 * même, avec sa traduction officielle, qui revient telle quelle.
 */
function toDeeplXml(text: string, ctx: XmlCtx = NO_CTX): DeeplXml {
  const tokens: string[] = [];
  const names: DeeplXml['names'] = [];
  let xml = '';
  const put = (token: string, shown: string) => {
    xml += shown ? `<x i="${tokens.length}">${xmlEscape(shown)}</x>` : `<x i="${tokens.length}"/>`;
    tokens.push(token);
  };
  // `from` : où `s` commence dans `text`. Un terme en tête de phrase prend sa majuscule.
  const prose = (s: string, from: number) => {
    let last = 0;
    for (const m of ctx.names ? s.matchAll(ctx.names.re) : []) {
      const at = m.index ?? 0;
      const found = ctx.names?.lookup(m[0]);
      if (!found) continue;
      const first = /(?:^|[.!?\n])\s*$/.test(text.slice(0, from + at));
      const official = first ? found[0].toUpperCase() + found.slice(1) : found;
      if (at > last) xml += xmlEscape(s.slice(last, at));
      names.push({ i: tokens.length, en: m[0] });
      put(official, official);
      last = at + m[0].length;
    }
    if (last < s.length) xml += xmlEscape(s.slice(last));
  };
  let last = 0;
  for (const m of text.matchAll(PROTECT)) {
    const at = m.index ?? 0;
    if (at > last) prose(text.slice(last, at), last);
    put(m[0], ctx.label(m[0]));
    last = at + m[0].length;
  }
  if (last < text.length) prose(text.slice(last), last);
  return { xml, tokens, names };
}

/** Le payload d'un texte : le XML, les fragments par rang, les noms imposés et leur rang. */
interface DeeplXml {
  xml: string;
  tokens: string[];
  names: Array<{ i: number; en: string }>;
}

/** Une balise de `toDeeplXml` telle que DeepL la rend : vide, ou ouverte et refermée. */
const DEEPL_PLACEHOLDER = /<x\s+i=["'](\d+)["']\s*(?:\/>|>[^<]*<\/x>)/g;

/**
 * Une marque de pluriel collée derrière une balise. DeepL lit le libellé d'un
 * tag comme un nom commun (« Double attaque ») et, ne pouvant pas toucher au
 * contenu d'une balise ignorée, colle l'accord juste après : fr « des
 * {D/BT_WG_DMG}s », « d'{B/DUAL_ATTACK}s ». Un tag est un mot entier : rien ne
 * s'y colle en fr ni en es. Derrière une autre balise (nom propre imposé,
 * `</color>`, cible de lien), la lettre est du texte et reste (R-045).
 */
const GLUED_PLURAL = /(<x\s+i=["'](\d+)["']\s*(?:\/>|>[^<]*<\/x>))(?:es|s|x)(?![\p{L}\p{N}])/gu;
const PLURAL_LANGS: ReadonlySet<Target> = new Set(['fr', 'es']);

/** Le mot collé devant une balise, entier : pas la fin d'un mot à trait d'union. */
const WORD_BEFORE = /(?<![\p{L}\p{N}-])(\p{L}+)\s+(?=<x\s+i=["'](\d+)["'])/gu;

/** Le libellé lisible d'un tag résolu, comme le site l'affiche. */
function segmentLabel(seg: InlineSegment | undefined): string {
  if (!seg) return '';
  if (seg.t === 'effect' || seg.t === 'icon') return seg.label;
  if (seg.t === 'item' || seg.t === 'stat') return seg.name;
  return '';
}

/**
 * Les libellés des tags `{…}` des textes, dans une langue : ceux que le site
 * affichera (`''` : tag mort, couleur, lien). Le libellé MONTRÉ à DeepL en est
 * un sous-ensemble (`shownLabel`) ; celui-ci reste le mot du tag, auquel une
 * particule coréenne s'accorde.
 */
async function tagLabels(texts: string[], lang: Target): Promise<(fragment: string) => string> {
  const tags = [...new Set(texts.flatMap((t) => t.match(/\{[^}]+\}/g) ?? []))];
  if (!tags.length) return () => '';
  const segs = await resolveInlineBatch(tags, lang);
  const elements = getGlossaries().elements;
  const labels = new Map(
    tags.map((tag, i) => {
      // Un élément prend le terme du jeu (« 수속성 ») : le libellé court du site
      // (« 수 ») se lit « nombre » en kr, et DeepL écrivait « {E/Water}가지 ».
      const element = /^\{E\/([^}|]+)\}$/.exec(tag)?.[1]?.trim().toLowerCase();
      const label = element
        ? (elements[element]?.[lang]?.trim() ?? '')
        : segs[i]?.length === 1
          ? segmentLabel(segs[i][0]).trim()
          : '';
      return [tag, label];
    }),
  );
  return (fragment) => labels.get(fragment) ?? '';
}

/** Le libellé montré à DeepL : vide avec un chiffre, qui se lirait comme une quantité (R-032). */
const shownLabel =
  (label: (fragment: string) => string) =>
  (fragment: string): string => {
    const l = label(fragment);
    return /\d/.test(l) ? '' : l;
  };

async function translateDeepL(
  texts: string[],
  tgt: Target[],
  key: string,
  glossary: Glossary | null,
): Promise<{ results: Translations[]; note: string[] }> {
  const host = key.endsWith(':fx') ? 'https://api-free.deepl.com' : 'https://api.deepl.com';
  const results: Translations[] = texts.map(() => ({}));
  const imposed = new Set<string>();
  const refused: string[] = [];
  const retried: string[] = [];

  // Un appel par langue cible (DeepL ne traduit que vers une langue à la fois) :
  // libellés des tags et noms propres sont ceux de la langue.
  /** Un appel DeepL pour une langue : le XML rendu de chaque texte. */
  const call = async (l: Target, xmls: string[]): Promise<string[]> => {
    const res = await fetch(`${host}/v2/translate`, {
      method: 'POST',
      headers: { Authorization: `DeepL-Auth-Key ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: xmls,
        source_lang: 'EN',
        target_lang: DEEPL_LANG[l],
        tag_handling: 'xml',
        ignore_tags: ['x'],
      }),
      signal: AbortSignal.timeout(TRANSLATE_TIMEOUT_MS),
    });
    if (res.status === 456) throw new DeeplQuotaError('Quota DeepL épuisé');
    if (!res.ok) throw new Error(`DeepL ${res.status} : ${await res.text()}`);
    const data = (await res.json()) as { translations: { text: string }[] };
    return data.translations.map((tr) => tr.text);
  };

  for (const l of tgt) {
    const names = glossary ? glossaryMatcher(glossary, l) : null;
    const labelOf = await tagLabels(texts, l);
    const ctx: XmlCtx = { label: shownLabel(labelOf), names };
    let prepared = texts.map((t) => toDeeplXml(t, ctx));
    for (const p of prepared) for (const n of p.names) imposed.add(n.en);
    let out = await call(
      l,
      prepared.map((p) => p.xml),
    );

    // Une balise qui ne revient pas : DeepL a coupé ou avalé la fin du texte
    // (kr de Deckard, 11/12 : la sortie s'arrêtait sur « 페이탈는 », la balise
    // « 부활 불가 » et la fin de phrase perdues). Le texte repart une fois sans
    // les libellés des tags ; toujours incomplet, sa traduction est refusée, et
    // le journal nomme ce qui manque (R-042 pour un nom).
    const lostIn = (i: number) => {
      const back = new Set([...out[i].matchAll(DEEPL_PLACEHOLDER)].map((m) => Number(m[1])));
      return prepared[i].tokens.map((_, n) => n).filter((n) => !back.has(n));
    };
    const retry = texts.map((_, i) => i).filter((i) => out[i] !== undefined && lostIn(i).length);
    if (retry.length) {
      const bare: XmlCtx = { label: () => '', names };
      const again = retry.map((i) => toDeeplXml(texts[i], bare));
      const second = await call(
        l,
        again.map((p) => p.xml),
      );
      prepared = prepared.slice();
      out = out.slice();
      retry.forEach((i, k) => {
        prepared[i] = again[k];
        out[i] = second[k];
      });
      retried.push(`${l} : ${plural(retry.length, 'texte')} relancé${retry.length > 1 ? 's' : ''} sans libellés (balise perdue).`); // prettier-ignore
    }

    out.forEach((text, i) => {
      const lost = lostIn(i);
      if (lost.length) {
        const what = lost.map(
          (n) => prepared[i].names.find((x) => x.i === n)?.en ?? prepared[i].tokens[n],
        );
        refused.push(
          `${l}, texte ${i + 1} : DeepL a perdu ${[...new Set(what)].map((e) => `« ${e} »`).join(', ')} — traduction refusée.`,
        );
        return;
      }
      // kr : la particule collée derrière un nom ou un libellé s'accorde à son
      // mot, que DeepL ne lit pas dans la balise (« 람다은 » → « 람다는 ») ;
      // derrière un tag à balise vide, au libellé que le site affichera.
      const tokenOf = (n: number) => prepared[i].tokens[n] ?? '';
      const agreed =
        l === 'kr'
          ? fixKoreanParticles(
              text,
              (n) => /^<\/color/i.test(tokenOf(n)),
              (n) => (tokenOf(n).startsWith('{') ? labelOf(tokenOf(n)) : ''),
            )
          : text;
      // Déséchappe la prose PUIS réinsère les tags bruts (qui contiennent des `<>`).
      const unglued = PLURAL_LANGS.has(l)
        ? agreed.replace(GLUED_PLURAL, (all, tag: string, n: string) =>
            prepared[i].tokens[Number(n)]?.startsWith('{') ? tag : all,
          )
        : agreed;
      // fr, es : le mot collé devant un terme imposé féminin s'y accorde.
      const named = new Set(prepared[i].names.map((x) => x.i));
      const gendered = unglued.replace(WORD_BEFORE, (all, word: string, n: string) =>
        named.has(Number(n)) ? (agreeFeminine(word, tokenOf(Number(n)), l) ?? all) : all,
      );
      results[i][l] = xmlUnescape(gendered).replace(
        DEEPL_PLACEHOLDER,
        (_, n: string) => prepared[i].tokens[Number(n)] ?? '',
      );
    });
  }
  const note = [
    ...(glossary
      ? [`noms propres du jeu : ${imposed.size} imposé${imposed.size > 1 ? 's' : ''} avec la traduction officielle.`] // prettier-ignore
      : []),
    ...retried,
    ...refused,
  ];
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
  // Une réponse porte toutes les langues de tous ses textes : un gros onglet part en
  // plusieurs envois, chacun sous le plafond de la réponse.
  const batches: string[][] = [[]];
  let size = 0;
  for (const text of texts) {
    const cost = text.length * tgt.length;
    if (size + cost > HAIKU_BATCH_CHARS && batches.at(-1)!.length) {
      batches.push([]);
      size = 0;
    }
    batches.at(-1)!.push(text);
    size += cost;
  }
  const results: Translations[] = [];
  const note = new Set<string>();
  for (const batch of batches) {
    const out = await translateHaikuBatch(batch, tgt, key, glossary);
    results.push(...out.results);
    for (const line of out.note) note.add(line);
  }
  return { results, note: [...note] };
}

/** Un envoi à Haiku : les textes d'un paquet, toutes leurs langues. */
async function translateHaikuBatch(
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
      max_tokens: HAIKU_MAX_TOKENS,
      system,
      messages: [{ role: 'user', content: user }],
    }),
    signal: AbortSignal.timeout(TRANSLATE_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Anthropic ${res.status} : ${await res.text()}`);
  const data = (await res.json()) as { content?: { text?: string }[]; stop_reason?: string };
  if (data.stop_reason === 'max_tokens')
    throw new Error('Texte trop long pour la traduction de secours : le couper en deux.');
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

/** Le plafond d'une réponse, et les caractères (textes × langues) d'un envoi qui y tient. */
const HAIKU_MAX_TOKENS = 16_000;
const HAIKU_BATCH_CHARS = 9_000;

/** Combien de noms propres le prompt de Haiku reçoit au plus. */
const HAIKU_TERMS = 150;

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
 * Ce que rend la traduction : un dict par texte, le moteur, et le journal des
 * noms propres du jeu (combien imposés, ou pourquoi aucun).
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
        glossary: [...unread, ...out.note],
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

/** « 1 texte », « 2 textes ». */
function plural(n: number, word: string): string {
  return `${n} ${word}${n > 1 ? 's' : ''}`;
}
