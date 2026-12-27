import { readFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { makeT } from '@/i18n';
import en from '@/i18n/locales/en';
import es from '@/i18n/locales/es';
import fr from '@/i18n/locales/fr';
import jp from '@/i18n/locales/jp';
import kr from '@/i18n/locales/kr';
import zh from '@/i18n/locales/zh';
import { displayedTextIssues, type DisplayedTextIssue } from '@/lib/admin/displayed-text';
import { LANGS } from '@/lib/i18n/config';

const T = {
  en: makeT(en),
  es: makeT(es),
  fr: makeT(fr),
  jp: makeT(jp),
  kr: makeT(kr),
  zh: makeT(zh),
};

/** Ce que relit `displayed-text.test.ts` : lui refuse, ici on ne fait qu'avertir. */
const isRead = (path: string): boolean =>
  path.endsWith('.json') &&
  (path.startsWith('src/app/[lang]/guides/_contents/') || path.startsWith('data/curated/')) &&
  path !== 'data/curated/changelog.json';

const SHOWN = 5;

const say = (i: DisplayedTextIssue): string =>
  i.kind === 'particle'
    ? `« ${i.found} » → « ${i.expected} »`
    : i.kind === 'undecided'
      ? `particule au choix « ${i.found} »`
      : `mot répété « ${i.found.trim()} »`;

function collect(node: unknown, where: string, out: string[]): void {
  if (node === null || typeof node !== 'object') return;
  const rec = node as Record<string, unknown>;
  if (typeof rec.en === 'string')
    for (const lang of LANGS) {
      const text = rec[lang];
      if (typeof text !== 'string') continue;
      for (const i of displayedTextIssues(text, lang, T[lang]))
        out.push(`${lang} ${say(i)} (${where})`);
    }
  for (const [key, value] of Object.entries(rec)) collect(value, `${where} ${key}`, out);
}

/**
 * Les textes qu'on vient d'enregistrer et que les tests refuseront une fois
 * poussés : mot répété à côté d'une puce, particule coréenne mal accordée ou
 * laissée au choix. UNE ligne, parce que le journal replié ne montre que la
 * dernière ; vide quand tout va bien. N'empêche jamais rien.
 */
export function textWarning(paths: string[], cwd = '.'): string[] {
  const found: string[] = [];
  for (const path of paths.filter(isRead)) {
    try {
      collect(JSON.parse(readFileSync(resolve(cwd, path), 'utf8')), basename(path, '.json'), found);
    } catch {
      // Fichier supprimé par l'enregistrement, ou illisible : rien à relire.
    }
  }
  if (!found.length) return [];
  const more = found.length - SHOWN;
  return [
    `attention, enregistré mais les tests refuseront ${found.length > 1 ? `ces ${found.length} textes` : 'ce texte'} : ` +
      found.slice(0, SHOWN).join(' ; ') +
      (more > 0 ? ` ; et ${more} de plus` : ''),
  ];
}
