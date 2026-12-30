import { OpeningCard, OpeningDraftStage } from '../game/types';

interface OpeningDraftModalProps {
  stage: OpeningDraftStage;
  cards: OpeningCard[];
  onSelect: (cardId: string) => void;
}

export function OpeningDraftModal({ stage, cards, onSelect }: OpeningDraftModalProps) {
  if (stage === OpeningDraftStage.None || cards.length === 0) return null;

  const heading =
    stage === OpeningDraftStage.PickSlime
      ? 'Step 1 of 3 — Choose Your Starting Slime'
      : stage === OpeningDraftStage.PickEnemyStat
        ? 'Step 2 of 3 — Empower the Gray Slimes'
        : 'Step 3 of 3 — Choose Your Opening Event';

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-neutral-950/75 p-4">
      <div className="w-full max-w-2xl border-2 border-neutral-900 bg-white p-6 shadow-[6px_6px_0px_0px_#18181b]">
        <div className="text-center">
          <div className="text-xs font-black uppercase tracking-widest text-blue-700">
            Opening Draft
          </div>
          <h2 className="mt-1 text-xl sm:text-2xl font-black uppercase text-neutral-900">
            {heading}
          </h2>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {cards.map((card) => {
            if (stage === OpeningDraftStage.PickSlime) {
              // Strictly halved vertical cards: top half = slime name ONLY, bottom half = "+1 Wild Slime"
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => onSelect(card.id)}
                  className="flex h-44 cursor-pointer flex-col overflow-hidden border-2 border-neutral-900 bg-white transition-transform hover:-translate-y-1 shadow-[3px_3px_0px_0px_#18181b]"
                >
                  <div className="flex flex-1 w-full items-center justify-center border-b-2 border-neutral-900 bg-blue-50 px-3">
                    <span className="text-lg font-black text-blue-950 text-center">
                      {card.title}
                    </span>
                  </div>
                  <div className="flex flex-1 w-full items-center justify-center bg-red-50 px-3">
                    <span className="text-sm font-black uppercase tracking-wide text-red-800 text-center">
                      {card.bottomText ?? '+1 Gray Slime'}
                    </span>
                  </div>
                </button>
              );
            }

            const isEnemyStep = stage === OpeningDraftStage.PickEnemyStat;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => onSelect(card.id)}
                className={`flex h-40 cursor-pointer flex-col items-center justify-center border-2 border-neutral-900 p-4 text-center transition-transform hover:-translate-y-1 shadow-[3px_3px_0px_0px_#18181b] ${
                  isEnemyStep ? 'bg-red-50 hover:bg-red-100' : 'bg-emerald-50 hover:bg-emerald-100'
                }`}
              >
                <span
                  className={`text-base font-black ${
                    isEnemyStep ? 'text-red-900' : 'text-emerald-950'
                  }`}
                >
                  {card.title}
                </span>
                {card.subtitle && (
                  <span className="mt-2 text-xs font-bold text-neutral-700">{card.subtitle}</span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
