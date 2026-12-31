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

  it('absente du fichier, elle n’est pas créée', () => {
    const plain = { intro: { en: 'Intro' } } as RawContent;
    const draft = toContentDraft(spec, { dungeons: ['1'] }, plain);
    expect(fromContentDraft(spec, draft, plain)).not.toHaveProperty('teams');
  });
});
