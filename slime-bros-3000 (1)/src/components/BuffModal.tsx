import { BuffRarity, MergedEventCard } from '../game/types';

interface BuffModalProps {
  choices: MergedEventCard[];
  waveNumber: number;
  onSelect: (cardId: string) => void;
}

const RARITY_STYLES: Record<BuffRarity, { badge: string; border: string }> = {
  [BuffRarity.Common]: {
    badge: 'bg-neutral-800 text-white',
    border: 'border-neutral-900 hover:border-blue-600',
  },
  [BuffRarity.Uncommon]: {
    badge: 'bg-emerald-700 text-white',
    border: 'border-emerald-800 hover:border-emerald-500',
  },
  [BuffRarity.Rare]: {
    badge: 'bg-amber-600 text-white',
    border: 'border-amber-700 hover:border-amber-400',
  },
};

export function BuffModal({ choices, waveNumber, onSelect }: BuffModalProps) {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-neutral-950/65 p-3 sm:p-6">
      <div className="w-full max-w-5xl border-2 border-neutral-900 bg-[#f6f7f2] p-4 sm:p-6 shadow-[6px_6px_0px_0px_#18181b]">
        <div className="mb-4 text-center">
          <div className="text-[11px] font-bold uppercase tracking-widest text-neutral-600">
            Wave {waveNumber} · Event Draft
          </div>
          <h2 className="text-xl sm:text-2xl font-black text-neutral-900 uppercase">
            Choose One Event Card
          </h2>
          <p className="text-xs text-neutral-600">
            Every card applies both the Friendly (top) and Gray Slime (bottom) events.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          {choices.map((card) => {
            const style = RARITY_STYLES[card.rarity];
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => onSelect(card.id)}
                className={`flex cursor-pointer flex-col overflow-hidden border-2 bg-white text-left transition-transform hover:-translate-y-0.5 active:translate-y-0 shadow-[3px_3px_0px_0px_#18181b] ${style.border}`}
              >
                {/* Rarity header */}
                <div className="flex items-center justify-between border-b-2 border-neutral-900 bg-neutral-100 px-3 py-1.5 text-[10px] font-bold uppercase">
                  <span className={`px-1.5 py-0.5 ${style.badge}`}>
                    {card.rarity} · {card.score} pt{card.score > 1 ? 's' : ''}
                  </span>
                  <span className="text-neutral-600">Up + Down</span>
                </div>

                {/* Top Half: Friendly (UP) Event */}
                <div className="flex flex-1 flex-col justify-between border-b-2 border-neutral-900 bg-emerald-50/75 p-3">
                  <div>
                    <div className="text-[10px] font-black uppercase tracking-wider text-emerald-800">
                      ▲ Friendly Event
                    </div>
                    <div className="mt-0.5 text-sm sm:text-base font-black text-emerald-950">
                      {card.up.name}
                    </div>
                    <p className="mt-1 text-xs text-neutral-700 leading-snug">
                      {card.up.description}
                    </p>
                  </div>
                  <div className="mt-2 flex items-center justify-between text-[10px] font-bold text-emerald-900">
                    <span>{card.up.effectText}</span>
                    <span className="text-emerald-700">{card.up.durationText}</span>
                  </div>
                </div>

                {/* Bottom Half: Unfriendly (DOWN) Event */}
                <div className="flex flex-1 flex-col justify-between bg-red-50/80 p-3">
                  <div>
                    <div className="text-[10px] font-black uppercase tracking-wider text-red-800">
                      ▼ Unfriendly Event
                    </div>
                    <div className="mt-0.5 text-sm sm:text-base font-black text-red-950">
                      {card.down.name}
                    </div>
                    <p className="mt-1 text-xs text-neutral-700 leading-snug">
                      {card.down.description}
                    </p>
                  </div>
                  <div className="mt-2 flex items-center justify-between text-[10px] font-bold text-red-900">
                    <span>{card.down.effectText}</span>
                    <span className="text-red-700">{card.down.durationText}</span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
