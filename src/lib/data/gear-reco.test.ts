/**
 * Palier des bonus de set (M9, décision de Sevih du 15/10/2026) : le BUTIN
 * montre le palier de base, celui qu'on farme ; les RECOS de build montrent le
 * palier enchanté (percée 4), MARQUÉ. Attendus lus dans `sets.json` (premier
 * et dernier palier), jamais recopiés — les valeurs entre parenthèses sont
 * celles du jour, pour le lecteur.
 */
import { describe, expect, it } from 'vitest';
import type { GearBuild } from '@contracts';
import { makeT } from '@/i18n';
import en from '@/i18n/locales/en';
import { getEquipmentSets } from '@/lib/data/equipment-sets';
import { setEffectText } from '@/lib/data/equipment';
import {
  loadGearPresets,
  loadGearReco,
  resolveGearBuilds,
  resolveLootSet,
} from '@/lib/data/gear-reco';

const T = makeT(en);
const SETS = getEquipmentSets();
/** Texte d'un bonus au premier (`0`) ou au dernier (`-1`) palier. */
const text = (id: string, piece: '2p' | '4p', at: 0 | -1): string | undefined => {
  const tiers = SETS[id].tiers;
  return setEffectText(tiers[at === 0 ? 0 : tiers.length - 1][piece] ?? null, 'en');
};

describe('gear-reco — palier des bonus de set', () => {
  it('butin : palier de base (Speed sans 2P, Attack 30/20)', () => {
    const speed = resolveLootSet('13', 'en')!;
    expect(text('13', '2p', 0)).toBeUndefined();
    expect(speed.effect.effect2).toBeUndefined();
    expect(speed.effect.effect4).toBe(text('13', '4p', 0));
    const attack = resolveLootSet('1', 'en')!;
    expect(attack.effect.effect2).toBe(text('1', '2p', 0)); // Attack +30%
    expect(attack.effect.effect4).toBe(text('1', '4p', 0)); // Attack +20%
    expect(text('1', '2p', 0)).not.toBe(text('1', '2p', -1));
  });

  it('reco : palier enchanté', () => {
    const [build] = resolveGearBuilds(
      [{ sets: [{ pieces: [{ set: '1', count: 4 }] }] }],
      loadGearPresets(),
      'en',
      T,
    );
    const [attack] = build.setEffects;
    expect(attack.effect2).toBe(text('1', '2p', -1)); // Attack +35%
    expect(attack.effect4).toBe(text('1', '4p', -1)); // Attack +25%
  });
});

describe('gear-reco — mains curées EFF / RES', () => {
  // EFF et RES se distinguent de EFF% / RES% (A58) ; les mains EFF/RES du jeu
  // sont toutes PLATES (gants, bottes, accessoires), donc les `mainStat` curés
  // « EFF » / « RES » trouvent toujours leur valeur max.
  it('chaque main curée EFF ou RES a sa valeur max', () => {
    const presets = loadGearPresets();
    const missing: string[] = [];
    let checked = 0;
    for (const [charId, builds] of Object.entries(loadGearReco())) {
      for (const b of resolveGearBuilds(builds, presets, 'en', T)) {
        for (const item of [...b.weapons, ...b.amulets]) {
          if (item.unresolved) continue;
          const wanted = (item.mainStat ?? '').split('/').map((s) => s.trim());
          for (const k of wanted.filter((s) => s === 'EFF' || s === 'RES')) {
            checked++;
            if (!item.mainStatMax?.[k]) missing.push(`${charId} ${b.name} ${item.id} ${k}`);
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
    expect(missing).toEqual([]);
  });
});

describe('gear-reco — pièces Chaos', () => {
  const presets = { talismans: {}, sets: {}, substats: {} };

  it('Reactor : tuile du Legendary à lignes tirées, priorité telle que curée', () => {
    const [b] = resolveGearBuilds(
      [{ reactor: 'ELEM DMG UP%>ATK%=CHD' } as GearBuild],
      presets,
      'en',
      T,
    );
    expect(b.reactor?.prio).toBe('ELEM DMG UP%>ATK%=CHD');
    expect(b.reactor?.item).toMatchObject({
      slug: 'chaos-reactor-legendary',
      grade: 'unique',
      name: 'Chaos Reactor',
    });
    expect(b.reactor?.item.iconSrc).toMatch(/\/images\/items\/TI_Reactor_Attack\.webp$/);
  });

  it('Module : Legendary de la classe des effets, effets dans l’ordre au rang max', () => {
    const [b] = resolveGearBuilds(
      [{ module: ['UO_MODULE_MAGE_02', 'UO_MODULE_MAGE_01'] } as GearBuild],
      presets,
      'fr',
      T,
    );
    expect(b.module?.item).toMatchObject({
      slug: 'chaos-module-mage-legendary',
      classType: 'mage',
    });
    expect(b.module?.effects.map((e) => e.effect)).toEqual([
      'UO_MODULE_MAGE_02',
      'UO_MODULE_MAGE_01',
    ]);
    // Texte du jeu localisé, valeur du rang le plus fort.
    expect(b.module?.effects[1].desc).toContain('50%');
    expect(b.module?.effects[1].desc).toMatch(/zone/);
    expect(b.module?.effects.every((e) => !e.unresolved && e.icon)).toBe(true);
  });

  it('effet inconnu : signalé, sans faire tomber le build', () => {
    const [b] = resolveGearBuilds([{ module: ['UO_NOPE'] } as GearBuild], presets, 'en', T);
    expect(b.module?.item).toBeUndefined();
    expect(b.module?.effects).toEqual([{ effect: 'UO_NOPE', desc: 'UO_NOPE', unresolved: true }]);
  });

  it('Reactor : chaîne relue normalisée (espaces autour de > et =)', () => {
    const [b] = resolveGearBuilds(
      [{ reactor: ' ATK%  > CHD = DMG UP% ' } as GearBuild],
      presets,
      'en',
      T,
    );
    expect(b.reactor?.prio).toBe('ATK%>CHD=DMG UP%');
  });

  it('build sans pièces Chaos : ni reactor ni module', () => {
    const [b] = resolveGearBuilds([{}], presets, 'en', T);
    expect(b.reactor).toBeUndefined();
    expect(b.module).toBeUndefined();
  });
});
