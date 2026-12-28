/**
 * Contrat de l'APERÇU de l'onglet « Gear reco » de `pnpm quick`, de bout en
 * bout : `previewGearBuilds` appelle `previewGearReco`, l'aperçu de l'admin —
 * donc le résolveur de la fiche perso —, et `previewHtml` (`ui/gear-view.mjs`)
 * rend ce qu'il en sort.
 *
 * UN FICHIER À PART, parce que l'aperçu de l'admin est gardé par `IS_DEV`
 * (`NODE_ENV === 'development'`), faux sous vitest : la garde est remplacée
 * ICI, comme `env.ts` la lève dans le processus de quick. Elle ne l'est pas
 * dans `actions.test.ts`, où elle reste le filet des stores qui écrivent. Rien
 * n'écrit ici : l'aperçu ne fait que lire le fichier des recos, jamais à des
 * coordonnées figées.
 */
import { describe, expect, it, vi } from 'vitest';
import { loadGearPresets, loadGearReco } from '@/lib/data/gear-reco';
import { gearRecoState, previewGearBuilds } from './actions';
import { gearBuildName } from './actions/gear-reco';
import { previewHtml } from './ui/gear-view.mjs';

vi.mock('@/lib/admin/guard', () => ({ IS_DEV: true }));

describe('previewGearBuilds — l’aperçu, résolu par le site', () => {
  const reco = loadGearReco();
  const [id, builds] = Object.entries(reco).find(([, list]) => list.some((b) => b.note)) ?? [];
  const ok = async (list: unknown, lang: unknown) => {
    const out = await previewGearBuilds(list, lang);
    if ('error' in out) throw new Error(out.error);
    return out;
  };

  it('les builds d’un perso : un build résolu chacun, les libellés dans la langue', async () => {
    expect(id).toBeTruthy();
    const [en, fr] = [await ok(builds, 'en'), await ok(builds, 'fr')];
    expect(en.builds.map((b) => b.name)).toEqual(
      builds?.map((b) => gearBuildName(b, loadGearPresets())),
    );
    expect(fr.builds).toHaveLength(builds?.length ?? 0);
    expect(Object.values(en.labels).every(Boolean)).toBe(true);
    expect(fr.labels).not.toEqual(en.labels);
    // Les pièces du fichier sont toutes connues ; la note sort en segments.
    for (const b of en.builds) {
      expect([...b.weapons, ...b.amulets, ...b.talismans].filter((p) => p.unresolved)).toEqual([]);
      expect(b.talismans.every((p) => !p.id.startsWith('$'))).toBe(true);
    }
    expect(en.builds.some((b) => b.noteSegments.length > 0)).toBe(true);
    // Une langue inconnue, ou absente : celle de repli.
    expect((await ok(builds, 'zz')).labels).toEqual(en.labels);
    expect((await ok(builds, undefined)).labels).toEqual(en.labels);
  });

  it('une balise que le site ne résout pas sort en segment `unknown`', async () => {
    const out = await ok([{ note: { en: 'a {B/nope} b\\nc {E/fire}' } }], 'en');
    expect(out.builds[0].noteSegments).toEqual([
      { t: 'text', s: 'a ' },
      { t: 'unknown', s: '{B/nope}' },
      { t: 'text', s: ' b' },
      { t: 'br' },
      { t: 'text', s: 'c ' },
      expect.objectContaining({ t: 'icon', color: 'text-fire' }),
    ]);
  });

  it('tolérant : un id inconnu, un preset absent, un nom vide sont résolus tels quels', async () => {
    const out = await ok(
      [
        {
          weapons: [{ id: 'nope', mainStat: 'ATK%' }],
          talismans: ['$nope'],
          sets: [{ preset: 'nope' }, { pieces: [{ set: 'nope', count: 4 }] }],
          substats: '$nope',
        },
      ],
      'en',
    );
    const [b] = out.builds;
    expect(b.weapons).toEqual([{ id: 'nope', name: 'nope', mainStat: 'ATK%', unresolved: true }]);
    expect(b.talismans).toEqual([{ id: '$nope', name: '$nope', unresolved: true }]);
    expect(b.sets).toEqual([[], [{ id: 'nope', name: 'nope', count: 4 }]]);
    expect(b.setEffects).toEqual([]);
    // Aucun build : rien à résoudre, les libellés quand même.
    expect((await ok([], 'en')).builds).toEqual([]);
  });

  it('ce que rend la route se rend tel quel : les builds réels d’un perso', async () => {
    const env = {
      imgBase: 'https://img.test',
      esc: (v: unknown) =>
        String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'),
    };
    const [, builds] = Object.entries(loadGearReco()).find(([, list]) =>
      list.some((b) => b.note && (b.sets?.length ?? 0) > 0),
    ) ?? ['', []];
    const out = await previewGearBuilds(builds, 'en');
    if ('error' in out) throw new Error(out.error);
    expect(out.builds.length).toBeGreaterThan(0);
    for (const b of out.builds) {
      const html = previewHtml(env, b, out.labels, gearRecoState().statIcons);
      expect(html, b.name).toContain('class="pv-row');
      expect(html, b.name).not.toContain('pv-unknown');
      expect(html, b.name).not.toContain('pv-bad');
      expect(html, b.name).not.toContain('undefined');
      // Chaque pièce garde son dossier d'icône (`equipment`), la 2e comme la 1re.
      expect(html, b.name).not.toMatch(/images\/\d+\//);
    }
  });

  it('Réacteur et Module : tuiles, lignes dans l’ordre, effets au rang max, libellés traduits', async () => {
    const env = {
      imgBase: 'https://img.test',
      esc: (v: unknown) =>
        String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'),
    };
    const build = {
      name: 'Chaos',
      reactor: 'ELEM DMG UP%>ATK%=CHD',
      module: ['UO_MODULE_ATTACKER_02', 'UO_MODULE_NOPE'],
    };
    const state = gearRecoState();
    const render = async (lang: string) => {
      const out = await previewGearBuilds([build], lang);
      if ('error' in out) throw new Error(out.error);
      return {
        labels: out.labels,
        html: previewHtml(
          env,
          out.builds[0],
          out.labels,
          state.statIcons,
          state.chaos.reactorIcons,
        ),
      };
    };
    const en = await render('en');
    expect(en.html).toContain(`<span class="pv-lbl">${en.labels.reactor}</span>`);
    expect(en.html).toContain(`<span class="pv-lbl">${en.labels.module}</span>`);
    // Les deux tuiles, sous images/items ; l'ordre des lignes, ELEM avec ses éléments.
    expect(en.html.match(/images\/items\/TI_(Reactor|Module)_\w+\.webp/g)).toHaveLength(2);
    expect(en.html).toContain('IG_Turn_Element_Dark');
    expect(en.html).toContain(`title="${en.labels.reactorElem}"`);
    expect(en.html.indexOf('>ATK%<')).toBeLessThan(en.html.indexOf('>CHD<'));
    // L'effet au rang le plus fort, l'id inconnu en rouge.
    expect(en.html).toContain('Increases Dual Attack damage by');
    expect(en.html).toContain('50%');
    expect(en.html).toContain('class="pv-bad"');
    expect(en.html).not.toContain('undefined');
    const fr = await render('fr');
    expect(fr.labels.reactor).not.toBe(en.labels.reactor);
    expect(fr.html).toContain(`<span class="pv-lbl">${fr.labels.reactor}</span>`);
  });

  it('l’ordre des rangées est celui de la page Équipement : set avant talisman, puis Chaos', async () => {
    const env = { imgBase: 'https://img.test', esc: (v: unknown) => String(v) };
    const full = Object.values(loadGearReco())
      .flat()
      .find(
        (b) =>
          b.weapons?.length &&
          b.amulets?.length &&
          b.talismans?.length &&
          b.sets?.length &&
          b.substats &&
          b.note,
      );
    expect(full).toBeTruthy();
    const out = await previewGearBuilds(
      [{ ...full, reactor: 'ATK%>CHD', module: ['UO_MODULE_ATTACKER_01'] }],
      'en',
    );
    if ('error' in out) throw new Error(out.error);
    const state = gearRecoState();
    const html = previewHtml(
      env,
      out.builds[0],
      out.labels,
      state.statIcons,
      state.chaos.reactorIcons,
    );
    const rows = [...html.matchAll(/<span class="pv-lbl">([^<]*)<\/span>/g)].map((m) => m[1]);
    const l = out.labels;
    expect(rows).toEqual([
      l.weapon,
      l.amulet,
      l.set,
      l.talisman,
      l.reactor,
      l.module,
      l.substatPrio,
      l.note,
    ]);
    // Un filet entre deux groupes : [arme + accessoire] | set | talisman | [Réacteur + Module].
    const divided = [...html.matchAll(/<div class="pv-row([^"]*)"><span class="pv-lbl">([^<]*)</g)]
      .filter((m) => m[1].includes('pv-div'))
      .map((m) => m[2]);
    expect(divided).toEqual([l.set, l.talisman, l.reactor]);
    // La tuile du Talisman, réduite (32 px) ; l'arme garde 44 px.
    const tal = html.slice(html.indexOf(`>${l.talisman}<`), html.indexOf(`>${l.reactor}<`));
    expect(tal).toContain('class="pv-item sm"');
    expect(tal).toContain('width:32px;height:32px');
    expect(tal).not.toContain('width:44px');
    expect(html.slice(0, html.indexOf(`>${l.amulet}<`))).toContain('width:44px;height:44px');

    // Sans Réacteur, le Module prend le filet ; la première rangée n'en a jamais.
    const alone = await previewGearBuilds(
      [{ name: 'x', talismans: full?.talismans, module: ['UO_MODULE_ATTACKER_01'] }],
      'en',
    );
    if ('error' in alone) throw new Error(alone.error);
    const html2 = previewHtml(env, alone.builds[0], l, state.statIcons, state.chaos.reactorIcons);
    expect(html2).toContain(`<div class="pv-row"><span class="pv-lbl">${l.talisman}</span>`);
    expect(html2).toContain(`<div class="pv-row pv-div"><span class="pv-lbl">${l.module}</span>`);
  });
});
