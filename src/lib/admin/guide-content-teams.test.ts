import { describe, expect, it } from 'vitest';
import { fromContentDraft, guideSpec, toContentDraft, type RawContent } from './guide-draft';

/** Les équipes d'un guide Chaos Rift (`teams` de `content.json`). */
describe('chaos-rift — la clé `teams` de content.json', () => {
  const spec = guideSpec('chaos-rift')!;
  const content = {
    intro: { en: 'Intro' },
    tips: [{ en: 'Tip' }],
    teams: { sections: [{ title: { en: 'Team A' }, slots: [['Aer'], ['Bryn', 'Caren']] }] },
    videos: [],
  } as unknown as RawContent;

  it('survit à un enregistrement', () => {
    const draft = toContentDraft(spec, { dungeons: ['1'] }, content);
    expect(fromContentDraft(spec, draft, content)).toMatchObject({
      teams: (content as { teams: unknown }).teams,
    });
  });

  it('se lit en équipes titrées, et une équipe ajoutée s’écrit à la suite', () => {
    const draft = toContentDraft(spec, { dungeons: ['1'] }, content);
    expect(draft.versions[0].teams).toEqual([
      { title: { en: 'Team A' }, slots: [['Aer'], ['Bryn', 'Caren']] },
    ]);
    draft.versions[0].teams.push({ title: { en: 'Team B' }, slots: [['Stella'], []] });
    expect(fromContentDraft(spec, draft, content)).toMatchObject({
      teams: {
        sections: [
          { title: { en: 'Team A' }, slots: [['Aer'], ['Bryn', 'Caren']] },
          { title: { en: 'Team B' }, slots: [['Stella']] },
        ],
      },
    });
  });

  it('une équipe seule sans titre reste sous `sections` ; la forme courte du fichier est gardée', () => {
    const write = (teams: unknown) => {
      const file = { intro: { en: 'Intro' }, teams } as unknown as RawContent;
      return fromContentDraft(spec, toContentDraft(spec, { dungeons: ['1'] }, file), file);
    };
    const long = { sections: [{ slots: [['Aer']] }] };
    const short = { slots: [['Aer']] };
    expect(write(long)).toMatchObject({ teams: long });
    expect(write(short)).toMatchObject({ teams: short });
    const draft = toContentDraft(spec, { dungeons: ['1'] }, undefined);
    draft.versions[0].teams = [{ slots: [['Aer']] }];
    expect(fromContentDraft(spec, draft)).toMatchObject({ teams: long });
  });

  it('retirée à l’écran, la clé s’en va', () => {
    const draft = toContentDraft(spec, { dungeons: ['1'] }, content);
    draft.versions[0].teams = [];
    expect(fromContentDraft(spec, draft, content)).not.toHaveProperty('teams');
  });

  it('un guide sans éditeur d’équipes (adventure) garde celles écrites à la main', () => {
    const adventure = guideSpec('adventure')!;
    const draft = toContentDraft(adventure, { dungeons: ['1'] }, content);
    expect(fromContentDraft(adventure, draft, content)).toMatchObject({
      teams: (content as { teams: unknown }).teams,
    });
  });

  it('absente du fichier, elle n’est pas créée', () => {
    const plain = { intro: { en: 'Intro' } } as RawContent;
    const draft = toContentDraft(spec, { dungeons: ['1'] }, plain);
    expect(fromContentDraft(spec, draft, plain)).not.toHaveProperty('teams');
  });
});
