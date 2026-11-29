/**
 * Le guide se REND dans les six langues, ses DEUX onglets compris : SegmentedTabs
 * n'affiche que l'onglet actif, donc le glossaire se rend par `buildGuide`.
 * parse-text y tourne en STRICT : une balise morte, un nom officiel de mode
 * absent du glossaire ou une icône de set manquante jettent — au build de prod
 * seulement, sans ce test (la gate de dev ne fait pas de build). Les jetons
 * `{…}` des définitions (filtre, rôles, chiffres du recrutement) doivent tous
 * être remplacés au rendu.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LANGS } from '@/lib/i18n/config';
import { getT } from '@/i18n';
import { getRecruitKind } from '@/lib/data/recruit';
import { getUnlockEntry } from '@/lib/data/unlock-content';
import TerminologyGuide, { buildGuide } from './index';

const text = (html: string): string => html.replace(/<[^>]+>/g, '');

/** Aucun jeton ni balise en clair dans un rendu. */
function expectNoRawTokens(html: string): void {
  expect(html).not.toMatch(/\{[a-zA-Z0-9]+\}/);
  expect(html).not.toMatch(/\{[A-Z-]+\//);
}

describe('terminology — rendu', () => {
  it.each(LANGS)('%s : la page se rend, deux onglets, TL;DR en dix points', async (lang) => {
    const html = renderToStaticMarkup(await TerminologyGuide({ lang }));
    // La barre d'onglets, et le TL;DR (premier onglet) rendu par le serveur.
    expect(html).toContain('role="tablist"');
    expect(html.match(/role="tab"/g)).toHaveLength(2);
    expect(html.match(/<li /g)).toHaveLength(10);
    expectNoRawTokens(html);
  });

  it.each(LANGS)('%s : le glossaire se rend, sections et termes compris', async (lang) => {
    const { glossary } = await buildGuide(lang);
    const html = renderToStaticMarkup(<>{glossary}</>);
    for (const id of [
      'combat',
      'stats',
      'gear',
      'heroes',
      'recruitment',
      'roles',
      'content',
      'community-slang',
    ]) {
      expect(html, id).toContain(`<section id="${id}"`);
    }
    // Combat 20 + Stats 14 + Gear 12 + Heroes 8 + Recruitment 10 + Roles 9 +
    // Content 8 + Community slang 6 termes.
    expect(html.match(/<dt /g)).toHaveLength(87);
    // Le tableau « ailleurs → dans Outerplane » : dix rangées sous l'en-tête.
    expect(html.match(/<tr /g)).toHaveLength(10);
    expectNoRawTokens(html);
  });

  it('les chiffres du recrutement et les noms du jeu viennent de la donnée', async () => {
    const info = getRecruitKind('pickup');
    const featured = info.rates.find((rate) => rate.featured)?.percent ?? 0;

    const en = text(renderToStaticMarkup(<>{(await buildGuide('en')).glossary}</>));
    expect(en).toContain(`guaranteed within ${info.pity?.every} recruits`);
    expect(en).toContain(`${featured}% for the featured hero alone`);
    expect(en).toContain(`A recruit costs ${info.price1} Ether`);
    expect(en).toContain(`${getRecruitKind('premium').price1} on the Premium banner`);
    // Le TL;DR cite la garantie lui aussi.
    const tldr = text(renderToStaticMarkup(<>{(await buildGuide('en')).tldr}</>));
    expect(tldr).toContain(`guaranteed within ${info.pity?.every} recruits`);

    // Le séparateur décimal suit la langue de la page.
    const fr = text(renderToStaticMarkup(<>{(await buildGuide('fr')).glossary}</>));
    expect(fr).toContain(`${featured.toLocaleString('fr')} % pour le héros vedette`);
    // « Recruit » et « Sweep » portent le nom de l'écran du jeu : en anglais il
    // redit le terme et la ligne se tait, en japonais il diffère et s'affiche.
    const jp = text(renderToStaticMarkup(<>{(await buildGuide('jp')).glossary}</>));
    for (const type of ['BATTLE_SWEEP', 'MAIN_MENU_RECRUIT']) {
      expect(jp, type).toContain(getUnlockEntry(type)?.lockScreenName?.jp);
    }
    expect(en).not.toContain('In game: Sweep');
  });

  it('les rôles de l’intro des rôles sont ceux du filtre de la liste des héros', async () => {
    for (const lang of LANGS) {
      const t = await getT(lang);
      const html = text(renderToStaticMarkup(<>{(await buildGuide(lang)).glossary}</>));
      for (const key of [
        'filters.roles.dps',
        'filters.roles.support',
        'filters.roles.sustain',
      ] as const) {
        expect(html, `${lang} ${key}`).toContain(t(key));
      }
    }
  });

  // Les définitions du recrutement disent des règles EN TOUTES LETTRES (« twice
  // at most », « once per Demiurge hero », « without limit », « Rate Up or
  // Limited ») : si `recruit.json` bouge, ce test tombe et le texte se relit.
  it('les règles de recrutement écrites en prose tiennent dans recruit.json', () => {
    const rateUp = getRecruitKind('pickup');
    const limited = getRecruitKind('limited');
    const custom = getRecruitKind('custom');
    const premium = getRecruitKind('premium');
    const featured = (kind: typeof rateUp) => kind.rates.find((rate) => rate.featured)?.percent;
    const threeStar = (kind: typeof rateUp) =>
      kind.rates
        .filter((rate) => rate.featured || rate.titleKey.endsWith('_TITLE_03'))
        .reduce((sum, rate) => sum + rate.percent, 0);

    // « Rate Up or Limited » : mêmes taux 3★, même garantie, deux fois au plus.
    expect(featured(limited)).toBe(featured(rateUp));
    expect(threeStar(limited)).toBe(threeStar(rateUp));
    expect(rateUp.pity?.max).toBe(2);
    expect(limited.pity).toEqual(rateUp.pity);
    // Premium : une fois par héros Demiurge ; Custom : sans plafond.
    expect(premium.pity).toEqual({ every: rateUp.pity?.every, max: 1 });
    expect(custom.pity).toEqual({ every: rateUp.pity?.every, max: null });
    // Dimensional Supply tire du gear, sans garantie ; un x10 Rate Up garantit un 2★.
    expect(getRecruitKind('equipment').pity).toBeUndefined();
    expect(rateUp.rates.some((rate) => rate.percent > 0 && rate.confirmPercent === 0)).toBe(true);
    // « A recruit costs {price} Ether » : même prix hors Premium.
    for (const kind of [custom, limited, getRecruitKind('equipment')]) {
      expect(kind.price1, kind.kind).toBe(rateUp.price1);
    }
  });
});
