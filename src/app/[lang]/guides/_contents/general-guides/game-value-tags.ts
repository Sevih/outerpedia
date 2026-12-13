/**
 * Contrôle des tags `{V/clé}` (valeurs du jeu, registre `game-values.ts`) des
 * guides écrits en module TS (`labels.ts`, `content.ts`) : ni `guides.test.ts`
 * ni la parité des balises ne lisent ces fichiers. Utilisé par les tests des
 * guides ; jamais importé par une page.
 */
import { LANGS } from '@/lib/i18n/config';
import { checkText } from '@/lib/parse-text';

type Texts = Record<string, Partial<Record<(typeof LANGS)[number], string>>>;

const vTags = (s: string | undefined): string[] => (s?.match(/\{V\/[^}]+\}/g) ?? []).sort();

/**
 * Fautes des tags V de `texts` : clé absente du registre, ou tags différents
 * d'une langue à l'autre (un chiffre resté tapé dans une traduction). Vide
 * quand tout va bien.
 */
export function gameValueTagIssues(texts: Texts): string[] {
  const issues: string[] = [];
  for (const [id, text] of Object.entries(texts)) {
    const ref = vTags(text.en);
    if (LANGS.every((l) => vTags(text[l]).length === 0)) continue;
    for (const lang of LANGS) {
      const tags = vTags(text[lang]);
      if (tags.join() !== ref.join())
        issues.push(`${id}.${lang} : ${tags.join()} ≠ en ${ref.join()}`);
      for (const c of checkText(tags.join(' '))) {
        if (!c.ok) issues.push(`${id}.${lang} : ${c.tag} (${c.reason ?? 'inconnu'})`);
      }
    }
  }
  return issues;
}
