import type { Outcome } from './common';
import { TRANSLATE_DEPS, translateNotes } from './gear-reco';
import { commitPaths } from './git';
import { confirmTranslations } from './late-texts';

type Translated = Awaited<ReturnType<typeof translateNotes>>;

/** Ce dont « Traduire » dépend, injecté : le traducteur, la liste des retards, git. */
export interface TranslateTextsDeps {
  translate: (texts: string[]) => Promise<Translated>;
  /** Les fichiers à committer quand des retards sortent de la liste. */
  confirm: typeof confirmTranslations;
  commitPaths: (paths: string[], message: string) => Outcome;
}

export const TRANSLATE_TEXTS_DEPS: TranslateTextsDeps = {
  translate: (texts) => translateNotes(texts, TRANSLATE_DEPS),
  confirm: confirmTranslations,
  commitPaths,
};

/**
 * « Traduire », tel que la route le rend : les traductions (`translateNotes`), et
 * la liste des textes à retraduire vidée de ceux qui reviennent à l'identique, dans
 * un commit à elle — la page n'aura rien à enregistrer pour eux. `committed` : ce
 * commit a été tenté, son journal suit celui du glossaire.
 */
export async function translateTexts(
  texts: string[],
  deps: TranslateTextsDeps = TRANSLATE_TEXTS_DEPS,
): Promise<Translated & { committed?: boolean }> {
  const out = await deps.translate(texts);
  if ('error' in out) return out;
  const done = deps.confirm(texts, out.results);
  if (!done.length) return out;
  const commit = deps.commitPaths(done, 'chore(quick): textes à retraduire');
  return { ...out, committed: true, glossary: [...(out.glossary ?? []), ...commit.log] };
}
