/**
 * Note de l'infiltration dans le panneau cible : elle dit que l'adv appliquée
 * (celle du nœud seul) monte tant que des nœuds liés restent à nettoyer — pour
 * une cible qui porte `advLinked`, et pour elle seule.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  AdvLinkedNote,
  ApplyChancePair,
  BossChipNotes,
  ContentRulesNote,
  UNCHECKED_RULES_MODES,
  UNCOUNTED_RULES_MODES,
} from './ui';
import { getEncounters } from '@/lib/data/encounters';

const LABEL = 'Higher while linked nodes remain uncleared';

describe('AdvLinkedNote', () => {
  it('rendue pour une cible à nœuds liés', () => {
    const html = renderToStaticMarkup(<AdvLinkedNote target={{ advLinked: true }} label={LABEL} />);
    expect(html).toContain(LABEL);
  });

  it('absente pour une autre cible', () => {
    expect(renderToStaticMarkup(<AdvLinkedNote target={{}} label={LABEL} />)).toBe('');
  });
});

/** Une chip que le boss rend sans effet le dit sous les chips. */
describe('BossChipNotes', () => {
  const props = {
    chips: [
      { key: 't_def', name: 'Increased Defense' },
      { key: 't_res', name: 'Increased Resilience' },
    ],
    labels: {
      same: '{buff}: once',
      refused: '{buff}: not counted',
      replaces: '{buff}: instead',
    },
  };
  it('nomme chaque chip concernée, et elle seule', () => {
    const html = renderToStaticMarkup(<BossChipNotes {...props} states={{ t_def: 'same' }} />);
    expect(html).toContain('Increased Defense: once');
    expect(html).not.toContain('Resilience');
    expect(
      renderToStaticMarkup(<BossChipNotes {...props} states={{ t_res: 'refused' }} />),
    ).toContain('Increased Resilience: not counted');
  });
  it('rien sans chip concernée', () => {
    expect(renderToStaticMarkup(<BossChipNotes {...props} states={undefined} />)).toBe('');
  });
});

/** Avertissement des contenus dont les règles ne sont pas encore comptées. */
describe('ContentRulesNote', () => {
  const labels = { label: '{mode}: too high', uncheckedLabel: '{mode}: not checked' };

  it('nomme un contenu dont les règles ne sont pas comptées', () => {
    // L'ensemble est vide depuis le 22/12 (Very Hard et Chaos Rift comptés) :
    // on y place un mode le temps du test.
    const modes = UNCOUNTED_RULES_MODES as Set<string>;
    const forced = !modes.has('raid_2');
    if (forced) modes.add('raid_2');
    try {
      expect(
        renderToStaticMarkup(
          <ContentRulesNote target={{ modeSlug: 'raid_2', mode: 'Raid' }} {...labels} />,
        ),
      ).toContain('Raid: too high');
    } finally {
      if (forced) modes.delete('raid_2');
    }
  });

  // Mesurés en jeu : Dimensional Singularity de E à EX+ (21/12), Very Hard 10-5
  // et Chaos Rift tier 1 (22/12).
  it.each(['monad_battle_2', 'origin_very_hard', 'chaos_rift'])(
    'plus de note pour %s, mesuré en jeu',
    (modeSlug) => {
      expect(
        renderToStaticMarkup(<ContentRulesNote target={{ modeSlug, mode: 'X' }} {...labels} />),
      ).toBe('');
    },
  );

  it('un contenu compté mais pas contrôlé en jeu a sa propre note', () => {
    // Un mode placé le temps du test garde la branche `uncheckedLabel` couverte
    // même si l'ensemble se vide (R-285).
    const modes = UNCHECKED_RULES_MODES as Set<string>;
    const forced = UNCHECKED_RULES_MODES.has('raid_2') ? [] : ['raid_2'];
    for (const m of forced) modes.add(m);
    try {
      for (const m of UNCHECKED_RULES_MODES)
        expect(
          renderToStaticMarkup(
            <ContentRulesNote target={{ modeSlug: m, mode: 'X' }} {...labels} />,
          ),
        ).toContain('X: not checked');
    } finally {
      for (const m of forced) modes.delete(m);
    }
  });

  it('absent pour un autre contenu et sans cible', () => {
    expect(
      renderToStaticMarkup(
        <ContentRulesNote target={{ modeSlug: 'raid_2', mode: 'Raid' }} {...labels} />,
      ),
    ).toBe('');
    expect(renderToStaticMarkup(<ContentRulesNote target={null} {...labels} />)).toBe('');
  });

  it('ne vise que des modes qui existent', () => {
    const modes = new Set(Object.values(getEncounters()).map((e) => e.mode));
    for (const m of [...UNCOUNTED_RULES_MODES, ...UNCHECKED_RULES_MODES])
      expect(modes).toContain(m);
    for (const m of UNCHECKED_RULES_MODES) expect(UNCOUNTED_RULES_MODES).not.toContain(m);
  });
});

/**
 * Pose des débuffs dans la carte cible : l'EFF de l'attaquant (désactivée sans
 * attaquant) face à la RES de la cible — saisie en manuel, valeur de combat
 * du spawn en preset.
 */
describe('ApplyChancePair', () => {
  const base = {
    title: 'Debuff landing: EFF vs RES',
    note: 'Only the DOT lines use it today.',
    attackerLabel: 'Attacker',
    targetLabel: 'Target',
    effLabel: 'Effectiveness',
    resLabel: 'Resilience',
  };
  const noop = () => {};

  it('rend les deux libellés et la note', () => {
    const html = renderToStaticMarkup(
      <ApplyChancePair
        {...base}
        eff={{ value: '120', set: noop, disabled: false }}
        res={{ mode: 'input', value: '80', set: noop }}
      />,
    );
    for (const s of [base.title, base.note, base.effLabel, base.resLabel, 'Attacker', 'Target'])
      expect(html).toContain(s);
    expect(html).toContain('value="120"');
  });

  it('EFF désactivée et vide sans attaquant', () => {
    const html = renderToStaticMarkup(
      <ApplyChancePair
        {...base}
        eff={{ value: '120', set: noop, disabled: true }}
        res={{ mode: 'input', value: '80', set: noop }}
      />,
    );
    expect(html).toMatch(/<input[^>]*disabled=""[^>]*value=""/);
    expect(html).not.toContain('value="120"');
  });

  it('RES en saisie en manuel, en texte avec infobulle en preset', () => {
    const manual = renderToStaticMarkup(
      <ApplyChancePair
        {...base}
        eff={{ value: '', set: noop, disabled: false }}
        res={{ mode: 'input', value: '80', set: noop }}
      />,
    );
    expect(manual.match(/<input/g)).toHaveLength(2);
    expect(manual).toContain('value="80"');

    const preset = renderToStaticMarkup(
      <ApplyChancePair
        {...base}
        eff={{ value: '', set: noop, disabled: false }}
        res={{ mode: 'value', text: '250', title: 'Sheet: 200' }}
      />,
    );
    expect(preset.match(/<input/g)).toHaveLength(1);
    expect(preset).toContain('>250<');
    expect(preset).toContain('title="Sheet: 200"');
  });
});
