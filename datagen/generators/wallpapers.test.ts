/**
 * Invariants du générateur wallpapers sur `wallpapers.json` committé. Le
 * générateur est un SCAN fs + lecture d'en-têtes PNG (pas de cœur pur isolable),
 * mais sa vraie LOGIQUE — l'éclatement de `Full` par préfixe et le tri stable —
 * est directement vérifiable sur la sortie servie.
 *
 * Tourne SANS `.gamedata` (rien n'appelle buildWallpapers).
 */
import { describe, expect, it } from 'vitest';
import wallpapersData from '../../data/generated/wallpapers.json';
import { stampSince, type WallpapersData, type Wallpaper } from './wallpapers';

const data = wallpapersData as WallpapersData;
/** Emotes suit l'ordre NATUREL du numéro (`_9` avant `_10`), les autres l'ordre lexical. */
const natural = new Intl.Collator('en', { numeric: true });
const before = (cat: string, a: string, b: string): boolean =>
  cat === 'Emotes' ? natural.compare(a, b) < 0 : a < b;

describe('wallpapers.json — invariants de catalogue', () => {
  it('catégories éditoriales toujours présentes', () => {
    expect(Array.isArray(data.Outerpedia)).toBe(true);
    expect(data.HeroFullArt?.length ?? 0).toBeGreaterThan(0);
  });

  it('chaque entrée bien formée (f non vide, w/h numériques ≥ 0) et triée par f', () => {
    // Deux segments par catégorie : les entrées VIVANTES (sortie du générateur,
    // triées par f), puis les ARCHIVÉES (`retired`) — versions `@n` émises par
    // le générateur, puis entrées retenues par `promote` dans l'ordre du validé.
    // Jamais une vivante après une archivée ; le segment archivé n'est pas trié
    // (deux provenances), mais chaque stem y est unique.
    const bad: string[] = [];
    for (const [cat, list] of Object.entries(data)) {
      let prev = '';
      let inArchive = false;
      const seen = new Set<string>();
      for (const w of list as Wallpaper[]) {
        if (!w.f) bad.push(`${cat} : entrée sans f`);
        if (seen.has(w.f)) bad.push(`${cat}/${w.f} : doublon`);
        seen.add(w.f);
        if (!(typeof w.w === 'number' && w.w >= 0)) bad.push(`${cat}/${w.f} : w ${w.w}`);
        if (!(typeof w.h === 'number' && w.h >= 0)) bad.push(`${cat}/${w.f} : h ${w.h}`);
        if (w.retired) inArchive = true;
        else if (inArchive) bad.push(`${cat}/${w.f} : vivante après une archivée`);
        else if (prev && before(cat, w.f, prev)) bad.push(`${cat} : ${prev} > ${w.f} (non trié)`);
        prev = w.f;
      }
    }
    expect(bad).toEqual([]);
  });

  it('éclatement de Full par préfixe : Events/Scenario/Others cohérents', () => {
    const starts = (cat: string, prefix: string): boolean =>
      (data[cat] ?? []).every((w) => w.f.startsWith(prefix));
    expect(starts('Full:Events', 'T_Event')).toBe(true);
    expect(starts('Full:Scenario', 'T_Scenario')).toBe(true);
    expect(
      (data['Full:Others'] ?? []).every(
        (w) => !w.f.startsWith('T_Event') && !w.f.startsWith('T_Scenario'),
      ),
    ).toBe(true);
  });

  it('HeroFullArt : full-arts perso réutilisés (IMG_<id>)', () => {
    expect(data.HeroFullArt.every((w) => w.f.startsWith('IMG_'))).toBe(true);
  });
});

describe('stampSince — le patch qui a apporté une entrée', () => {
  const w = (f: string, extra: Partial<Wallpaper> = {}): Wallpaper => ({ f, w: 1, h: 1, ...extra });

  it('inconnue du promu → version en cours ; connue → sa version, ou aucune', () => {
    const out = stampSince(
      { Banner: [w('old'), w('prev'), w('fresh')] },
      { Banner: [w('old'), w('prev', { since: '1.11.801' })] },
      '1.11.902',
    );
    expect(out.Banner).toEqual([
      w('old'),
      w('prev', { since: '1.11.801' }),
      w('fresh', { since: '1.11.902' }),
    ]);
  });

  it('un rebuild après promotion, puis un hotfix, ne redatent rien', () => {
    const promoted = stampSince({ Art: [w('a'), w('b')] }, { Art: [w('a')] }, '1.11.902');
    expect(stampSince({ Art: [w('a'), w('b')] }, promoted, '1.11.904')).toEqual(promoted);
  });

  it('un changement de catégorie ou un retour après retrait n’est pas une nouveauté', () => {
    const out = stampSince(
      { 'Full:Events': [w('moved'), w('back')] },
      { 'Full:Events': [w('back', { retired: true })], 'Full:Others': [w('moved')] },
      '1.11.902',
    );
    expect(out['Full:Events']).toEqual([w('moved'), w('back')]);
  });

  it('remplacée en place sous le même nom → version en cours, une seule fois', () => {
    const promoted = { 'Full:Others': [w('T_IntroCG', { since: '1.11.902' }), w('other')] };
    const next = [w('T_IntroCG'), w('other'), w('T_IntroCG@1', { retired: true })];
    const out = stampSince({ 'Full:Others': next }, promoted, '1.12.001');
    expect(out['Full:Others']).toEqual([
      w('T_IntroCG', { since: '1.12.001' }),
      w('other'),
      w('T_IntroCG@1', { retired: true }),
    ]);
    // Promu, l'archive est connue : les builds suivants ne redatent plus.
    expect(stampSince({ 'Full:Others': next }, out, '1.12.101')).toEqual(out);
  });

  it('ni Outerpedia, ni archive, ni catégorie que le promu n’a pas, ni build sans version', () => {
    const data = { Outerpedia: [w('x')], Cutin: [w('c@1', { retired: true })], Emotes: [w('e')] };
    expect(stampSince(data, { Outerpedia: [w('o')], Cutin: [w('c')] }, '1.11.902')).toEqual(data);
    expect(stampSince({ Art: [w('n')] }, { Art: [w('a')] }, undefined).Art).toEqual([w('n')]);
  });
});
