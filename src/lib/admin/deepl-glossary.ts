/**
 * Les glossaires DeepL de l'auto-traduction : un par paire EN→langue, créés
 * sur le compte DeepL de sevih depuis `translate-glossary.ts`, et recréés quand
 * le contenu change (accord de sevih du 11/12, R-031 : ce contenu, rien
 * d'autre sur le compte).
 *
 * Nommés `outerpedia-quick en-<langue> <empreinte>` : on ne lit, ne réutilise
 * et ne supprime QUE les glossaires qui portent ce préfixe — jamais un autre
 * glossaire du compte. Rien n'est gardé sur le disque : la liste du compte
 * fait foi, l'identifiant est mémoïsé dans le process.
 */
import {
  GLOSSARY_LANGS,
  glossaryTsv,
  type Glossary,
  type GlossaryLang,
} from '@/lib/admin/translate-glossary';

export const GLOSSARY_PREFIX = 'outerpedia-quick';

/** Codes de langue des glossaires DeepL (minuscules, `zh` = chinois simplifié). */
const DEEPL_GLOSSARY_LANG: Record<GlossaryLang, string> = {
  jp: 'ja',
  kr: 'ko',
  zh: 'zh',
  fr: 'fr',
  es: 'es',
};

/** Le nom d'un de nos glossaires : préfixe, paire, empreinte du contenu. */
export const glossaryName = (lang: GlossaryLang, hash: string): string =>
  `${GLOSSARY_PREFIX} en-${DEEPL_GLOSSARY_LANG[lang]} ${hash}`;

/** Le préfixe des glossaires d'une paire, toutes empreintes confondues. */
const pairPrefix = (lang: GlossaryLang): string =>
  `${GLOSSARY_PREFIX} en-${DEEPL_GLOSSARY_LANG[lang]} `;

interface DeeplGlossaryInfo {
  glossary_id: string;
  name: string;
}

export interface GlossarySync {
  /** L'identifiant DeepL du glossaire de chaque langue prête. */
  ids: Partial<Record<GlossaryLang, string>>;
  /** Ce qui s'est passé : créations, suppressions, échecs. */
  log: string[];
}

type Fetch = typeof fetch;

/** Les synchronisations en cours ou faites, par compte et contenu. */
const synced = new Map<string, Promise<GlossarySync>>();

/**
 * Les glossaires de `glossary` sur le compte : réutilisés s'ils existent à
 * cette empreinte, créés sinon — et les nôtres d'une empreinte périmée,
 * supprimés après la création. Une paire en échec n'a pas d'identifiant : sa
 * traduction part sans glossaire, et la prochaine retentera.
 */
export function syncDeeplGlossaries(
  host: string,
  key: string,
  glossary: Glossary,
  fetchFn: Fetch = fetch,
): Promise<GlossarySync> {
  const memo = `${host}|${key.slice(-6)}|${glossary.hash}`;
  const hit = synced.get(memo);
  if (hit) return hit;
  const run = doSync(host, key, glossary, fetchFn).then((out) => {
    // Un échec ne reste pas en mémoire : la traduction suivante retente.
    if (GLOSSARY_LANGS.some((l) => !out.ids[l])) synced.delete(memo);
    return out;
  });
  synced.set(memo, run);
  return run;
}

/** Vide la mémoire des synchronisations (tests). */
export const forgetDeeplGlossaries = (): void => synced.clear();

async function doSync(
  host: string,
  key: string,
  glossary: Glossary,
  fetchFn: Fetch,
): Promise<GlossarySync> {
  const auth = { Authorization: `DeepL-Auth-Key ${key}` };
  const log: string[] = [];
  const ids: GlossarySync['ids'] = {};

  let mine: DeeplGlossaryInfo[];
  try {
    const res = await fetchFn(`${host}/v2/glossaries`, { headers: auth });
    if (!res.ok) throw new Error(`HTTP ${res.status} : ${await res.text()}`);
    const data = (await res.json()) as { glossaries?: DeeplGlossaryInfo[] };
    mine = (data.glossaries ?? []).filter((g) => g.name.startsWith(`${GLOSSARY_PREFIX} `));
  } catch (e) {
    return { ids, log: [`glossaires DeepL illisibles : ${e instanceof Error ? e.message : e}`] };
  }

  for (const lang of GLOSSARY_LANGS) {
    const name = glossaryName(lang, glossary.hash);
    const found = mine.find((g) => g.name === name);
    if (found) {
      ids[lang] = found.glossary_id;
      continue;
    }
    if (!glossary.entries[lang].length) continue;
    try {
      const res = await fetchFn(`${host}/v2/glossaries`, {
        method: 'POST',
        headers: { ...auth, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          source_lang: 'en',
          target_lang: DEEPL_GLOSSARY_LANG[lang],
          entries: glossaryTsv(glossary.entries[lang]),
          entries_format: 'tsv',
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} : ${await res.text()}`);
      const made = (await res.json()) as DeeplGlossaryInfo;
      ids[lang] = made.glossary_id;
      log.push(`glossaire ${lang} créé (${glossary.entries[lang].length} termes).`);
    } catch (e) {
      log.push(`glossaire ${lang} non créé : ${e instanceof Error ? e.message : e}`);
      continue;
    }
    // Les nôtres de la même paire, d'une empreinte périmée : remplacés.
    for (const old of mine.filter((g) => g.name.startsWith(pairPrefix(lang)) && g.name !== name)) {
      try {
        const res = await fetchFn(`${host}/v2/glossaries/${encodeURIComponent(old.glossary_id)}`, {
          method: 'DELETE',
          headers: auth,
        });
        if (!res.ok && res.status !== 404) throw new Error(`HTTP ${res.status}`);
        log.push(`ancien glossaire ${lang} supprimé (${old.name}).`);
      } catch (e) {
        log.push(
          `ancien glossaire ${lang} non supprimé (${old.name}) : ${e instanceof Error ? e.message : e}`,
        );
      }
    }
  }
  return { ids, log };
}
