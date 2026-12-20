/**
 * Personal Gift et équipement Chaos de l'attaquant : ce que sa fiche ne montre
 * pas (lib chaos-growth.ts). Le joueur lit les valeurs en jeu et les recopie :
 * niveau des deux nœuds qui pèsent sur le coup, option du Chaos Module,
 * prismes. Les prismes n'agissent que dans leur contenu, la saisie n'apparaît
 * que contre une cible de ce contenu.
 */
import { GameText } from '@/components/ui/GameText';
import { PERSONAL_GIFT_MAX, PRISM_SLOTS } from '@/lib/damage/chaos-growth';
import type { ChaosPick, DcChaos, DcLabels } from './contracts';
import { Card, Eyebrow, SELECT_CLASS, Stepper, wellClass } from './ui';

const PER_PIECE = PRISM_SLOTS / 2;

export function ChaosGrowthCards({
  data,
  heroId,
  cls,
  showPrisms,
  pick,
  onChange,
  labels: L,
}: {
  data: DcChaos;
  heroId: string;
  cls: string;
  showPrisms: boolean;
  pick: ChaosPick;
  onChange: (next: ChaosPick) => void;
  labels: DcLabels['chaos'];
}) {
  const modules = data.modules[cls] ?? [];
  const infusion = data.infusion[heroId];
  const setAscension = (slot: number, code: string) =>
    onChange({ ...pick, ascension: pick.ascension.map((a, i) => (i === slot ? code : a)) });
  const setPrism = (slot: number, code: string) =>
    onChange({ ...pick, prisms: pick.prisms.map((p, i) => (i === slot ? code : p)) });
  return (
    <>
      <Card title={L.personalGift}>
        <div className="grid gap-1.5">
          {data.gift.map((g) => (
            <div key={g.key} className={`${wellClass} flex items-center gap-2 p-2`}>
              <GameText
                text={g.texts[Math.max(1, pick.gift[g.key]) - 1] ?? ''}
                className={`text-2xs min-w-0 flex-1 leading-relaxed ${pick.gift[g.key] ? 'text-content-muted' : 'text-content-subtle opacity-60'}`}
              />
              <Stepper
                value={pick.gift[g.key]}
                min={0}
                max={PERSONAL_GIFT_MAX}
                onChange={(v) => onChange({ ...pick, gift: { ...pick.gift, [g.key]: v } })}
                format={(v) => `Lv ${v}`}
                className="shrink-0"
              />
            </div>
          ))}
          {infusion !== undefined && (
            <label
              className={`${wellClass} text-2xs flex cursor-pointer items-center gap-2 p-2 ${pick.infusion ? 'text-content-muted' : 'text-content-subtle'}`}
            >
              <input
                type="checkbox"
                checked={pick.infusion}
                onChange={() => onChange({ ...pick, infusion: !pick.infusion })}
                className="accent-accent h-3.5 w-3.5 cursor-pointer"
              />
              <span>
                {L.infusion} · {infusion}
                <span className="text-content-subtle block">{L.infusionTeam}</span>
              </span>
            </label>
          )}
        </div>
      </Card>

      <Card title={L.ascension}>
        {[L.weapon, L.accessory].map((piece, slot) => {
          const code = pick.ascension[slot];
          const effect = data.ascension.find((o) => o.values.some((v) => v.code === code));
          return (
            <div key={slot} className="space-y-1">
              <Eyebrow>{piece}</Eyebrow>
              <div className={effect ? 'grid grid-cols-[minmax(0,1fr)_7rem] gap-1.5' : ''}>
                <select
                  value={effect?.key ?? ''}
                  onChange={(e) =>
                    setAscension(
                      slot,
                      data.ascension.find((o) => o.key === e.target.value)?.values[0].code ?? '',
                    )
                  }
                  className={`${SELECT_CLASS} min-w-0`}
                  aria-label={`${L.ascension} · ${piece}`}
                >
                  <option value="">—</option>
                  {data.ascension.map((o) => (
                    <option key={o.key} value={o.key}>
                      {o.label}
                    </option>
                  ))}
                </select>
                {effect && (
                  <select
                    value={code}
                    onChange={(e) => setAscension(slot, e.target.value)}
                    className={SELECT_CLASS}
                    aria-label={`${L.ascension} · ${piece} (%)`}
                  >
                    {effect.values.map((v) => (
                      <option key={v.code} value={v.code}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>
          );
        })}
      </Card>

      {(modules.length > 0 || showPrisms) && (
        <Card title={L.title}>
          {modules.length > 0 && (
            <label className="block space-y-1">
              <Eyebrow>{L.module}</Eyebrow>
              <select
                value={pick.module ?? ''}
                onChange={(e) => onChange({ ...pick, module: e.target.value || null })}
                className={`${SELECT_CLASS} w-full min-w-0`}
              >
                <option value="">—</option>
                {modules.map((m) => (
                  <option key={m.code} value={m.code}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {showPrisms &&
            [L.reactor, L.module].map((piece, row) => (
              <div key={row} className="space-y-1">
                <Eyebrow>{`${L.prisms} · ${piece}`}</Eyebrow>
                <div className="grid grid-cols-3 gap-1.5">
                  {Array.from({ length: PER_PIECE }, (_, i) => {
                    const slot = row * PER_PIECE + i;
                    return (
                      <select
                        key={slot}
                        value={pick.prisms[slot]}
                        onChange={(e) => setPrism(slot, e.target.value)}
                        className={`${SELECT_CLASS} w-full min-w-0`}
                        aria-label={`${L.prisms} · ${piece} ${i + 1}`}
                      >
                        <option value="">—</option>
                        {data.prisms.map((p) => (
                          <option key={p.code} value={p.code}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                    );
                  })}
                </div>
              </div>
            ))}
        </Card>
      )}
    </>
  );
}
