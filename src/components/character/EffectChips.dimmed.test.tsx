import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { EffectChip } from './EffectChips';

const classes = (skillLevel: number) =>
  /class="([^"]*rounded-md[^"]*)"/
    .exec(
      renderToStaticMarkup(
        <EffectChip
          effect={{
            family: 'stat',
            category: 'buff',
            label: 'x',
            source: { kind: 'transcend', level: 3 },
          }}
          statuses={{}}
          sources={{ labels: { 'transcend:3': { badge: '3★', tip: '' } } }}
          gate={{ skillLevel, burst2: false, burst3: false }}
        />,
      ),
    )?.[1]
    .split(/\s+/);

it('une chip verrouillée est grisée et garde son fond', () => {
  expect(classes(2)).toEqual(expect.arrayContaining(['bg-buff-bg', 'opacity-40']));
  expect(classes(3)).toContain('bg-buff-bg');
  expect(classes(3)).not.toContain('opacity-40');
});
