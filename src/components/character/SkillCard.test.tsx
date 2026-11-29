// @vitest-environment happy-dom
/**
 * Badge de SOURCE d'une chip de carte de skill (B79), en rendu statique : le
 * badge et son infobulle (`title`), et l'atténuation selon le palier de
 * transcendance choisi dans le `TranscendTierProvider` de la fiche.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SkillCard, type CardSkill } from './SkillCard';
import { TranscendTierProvider } from './detail/TranscendTierContext';
import type { ChipSourceView, StatusMap } from './EffectChips';

const STATUSES: StatusMap = {
  crit: { name: 'Increased Critical Damage', isDebuff: false, desc: 'Crit DMG up.' },
  curse: { name: 'Cursed', isDebuff: true, desc: 'Takes damage.' },
};
const SKILL: CardSkill = {
  id: 's2',
  name: 'Bite',
  maxLevel: 1,
  levels: [{ level: 1 }],
  effects: [
    { family: 'dot', category: 'debuff', tooltip: 'curse' },
    { family: 'stat', category: 'buff', tooltip: 'crit', source: { kind: 'transcend', level: 3 } },
  ],
};
const SOURCES: ChipSourceView = {
  labels: { 'transcend:3': { badge: '5★', tip: 'Unlocked at Transcendence 5★' } },
  // Trois paliers : passif niveau 1, 2 puis 3.
  gates: [1, 2, 3].map((skillLevel) => ({ skillLevel, burst2: true, burst3: skillLevel >= 3 })),
};
const LABELS = { cooldown: 'CD', wgr: 'WGR', level: 'Lv.', enhancement: 'Enhancement' };

function render(tier?: number) {
  const card = <SkillCard skill={SKILL} statuses={STATUSES} labels={LABELS} sources={SOURCES} />;
  const host = document.createElement('div');
  host.innerHTML = renderToStaticMarkup(
    tier === undefined ? (
      card
    ) : (
      <TranscendTierProvider initial={tier}>{card}</TranscendTierProvider>
    ),
  );
  return host;
}

/** La pill d'une chip (par son nom affiché). */
const pillOf = (host: HTMLElement, name: string) =>
  [...host.querySelectorAll('button > span')].find((n) => n.textContent?.startsWith(name));

describe('SkillCard — badge de source des chips', () => {
  it('badge `5★` avec son infobulle sur la chip de transcendance, rien sur la chip du skill', () => {
    const host = render();
    const badge = pillOf(host, 'Increased Critical Damage')?.querySelector('[title]');
    expect(badge?.textContent).toBe('5★');
    expect(badge?.getAttribute('title')).toBe('Unlocked at Transcendence 5★');
    expect(pillOf(host, 'Cursed')?.querySelector('[title]')).toBeNull();
  });

  it('atténuée sous le palier qui la débloque, pleine à partir de lui', () => {
    expect(pillOf(render(1), 'Increased Critical Damage')?.className).toContain('opacity-40');
    expect(pillOf(render(2), 'Increased Critical Damage')?.className).not.toContain('opacity-40');
    // La chip du skill lui-même ne s'atténue jamais.
    expect(pillOf(render(0), 'Cursed')?.className).not.toContain('opacity-40');
  });

  it('hors provider (palier inconnu) : rien n’est atténué', () => {
    expect(pillOf(render(), 'Increased Critical Damage')?.className).not.toContain('opacity-40');
  });

  it('deux réfs au même libellé : une seule chip, sans badge si l’une vient du skill', () => {
    const skill: CardSkill = {
      ...SKILL,
      effects: [
        { family: 'stat', category: 'buff', tooltip: 'crit', source: { kind: 'ee', level: 1 } },
        { family: 'stat', category: 'buff', tooltip: 'crit2' },
      ],
    };
    const statuses = { ...STATUSES, crit2: STATUSES.crit };
    const sources = { ...SOURCES, labels: { 'ee:1': { badge: 'EE', tip: 'From the EE' } } };
    const html = (effects: CardSkill['effects']) => {
      const host = document.createElement('div');
      host.innerHTML = renderToStaticMarkup(
        <SkillCard
          skill={{ ...skill, effects }}
          statuses={statuses}
          labels={LABELS}
          sources={sources}
        />,
      );
      return host;
    };
    // Seule, la chip d'EE porte son badge…
    expect(html(skill.effects!.slice(0, 1)).querySelector('[title]')?.textContent).toBe('EE');
    // …doublée par la même chip venue du skill, elle le perd.
    const host = html(skill.effects);
    expect(host.querySelectorAll('button > span')).toHaveLength(1);
    expect(host.querySelector('[title]')).toBeNull();
  });
});
