import { ChevronDown, ChevronUp } from 'lucide-react';
import { ReactionEntry } from '../game/types';

interface ReactionWindowProps {
  reactions: ReactionEntry[];
  isOpen: boolean;
  onToggle: () => void;
  onClear: () => void;
}

export function ReactionWindow({ reactions, isOpen, onToggle, onClear }: ReactionWindowProps) {
  return (
    <div className="pointer-events-auto fixed right-3 top-14 z-20 w-64 sm:w-72 border-2 border-neutral-900 bg-white/95 text-xs shadow-[3px_3px_0px_0px_#18181b]">
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full cursor-pointer items-center justify-between bg-neutral-900 px-2.5 py-1.5 font-bold text-white uppercase"
      >
        <span>Reactions ({reactions.length})</span>
        {isOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
      </button>

      {isOpen && (
        <div className="p-2">
          {reactions.length === 0 ? (
            <p className="py-2 text-neutral-500">
              Throw a friendly slime at another slime to record a reaction.
            </p>
          ) : (
            <>
              <div className="max-h-44 overflow-y-auto space-y-1 pr-1">
                {reactions.map((entry, idx) => (
                  <div
                    key={entry.id}
                    className={`border px-2 py-1 ${
                      idx === 0
                        ? 'border-blue-600 bg-blue-50 font-bold text-blue-950'
                        : 'border-neutral-200 bg-neutral-50 text-neutral-800'
                    }`}
                  >
                    {entry.text}
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={onClear}
                className="mt-2 w-full cursor-pointer border border-neutral-400 bg-neutral-100 py-1 text-[11px] font-bold text-neutral-800 uppercase hover:bg-neutral-200"
              >
                Clear Log
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
