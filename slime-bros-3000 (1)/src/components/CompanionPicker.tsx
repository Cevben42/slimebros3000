import { useState } from 'react';
import { FRIENDLY_SLIME_KINDS, SLIME_CONFIGS } from '../game/config';
import { CompanionPickRequest, SlimeKind } from '../game/types';

interface CompanionPickerProps {
  request: CompanionPickRequest;
  onConfirm: (selectedKinds: SlimeKind[]) => void;
}

export function CompanionPicker({ request, onConfirm }: CompanionPickerProps) {
  const [selected, setSelected] = useState<SlimeKind[]>([]);

  const addKind = (kind: SlimeKind) => {
    setSelected((prev) => {
      if (prev.length >= request.count) return prev;
      return [...prev, kind];
    });
  };

  const removeAt = (idx: number) => {
    setSelected((prev) => prev.filter((_, i) => i !== idx));
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-neutral-950/65 p-4">
      <div className="w-full max-w-2xl border-2 border-neutral-900 bg-white p-5 shadow-[6px_6px_0px_0px_#18181b]">
        <div className="mb-3 text-center">
          <div className="text-[11px] font-bold uppercase tracking-widest text-blue-700">
            {request.sourceName}
          </div>
          <h2 className="text-xl font-black text-neutral-900 uppercase">
            Select {request.count} Friendly Slime{request.count > 1 ? 's' : ''}
          </h2>
          <p className="text-xs text-neutral-600">
            Selected: {selected.length} / {request.count}
          </p>
        </div>

        {/* Selected slots */}
        <div className="mb-4 flex flex-wrap justify-center gap-2 min-h-9">
          {selected.length === 0 ? (
            <span className="text-xs text-neutral-400">Click slime buttons below to add</span>
          ) : (
            selected.map((kind, idx) => (
              <button
                key={`${kind}-${idx}`}
                type="button"
                onClick={() => removeAt(idx)}
                className="cursor-pointer border border-blue-700 bg-blue-50 px-2.5 py-1 text-xs font-bold text-blue-900 hover:bg-red-50 hover:border-red-600 hover:text-red-800"
              >
                {SLIME_CONFIGS[kind].displayName} ×
              </button>
            ))
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {FRIENDLY_SLIME_KINDS.map((kind) => {
            const cfg = SLIME_CONFIGS[kind];
            const disabled = selected.length >= request.count;
            return (
              <button
                key={kind}
                type="button"
                disabled={disabled}
                onClick={() => addKind(kind)}
                className={`cursor-pointer border-2 p-2 text-left text-xs transition-colors ${
                  disabled
                    ? 'border-neutral-300 bg-neutral-100 text-neutral-400 cursor-not-allowed'
                    : 'border-neutral-800 bg-neutral-50 hover:border-blue-600 hover:bg-blue-50'
                }`}
              >
                <div className="font-bold text-neutral-900">{cfg.displayName}</div>
                <div className="mt-0.5 text-[10px] text-neutral-600 leading-tight">
                  Size {cfg.baseSize} · {cfg.shortHint}
                </div>
              </button>
            );
          })}
        </div>

        <div className="mt-4 flex justify-center">
          <button
            type="button"
            disabled={selected.length < request.count}
            onClick={() => onConfirm(selected)}
            className={`cursor-pointer border-2 border-neutral-900 px-8 py-2 text-sm font-bold uppercase ${
              selected.length >= request.count
                ? 'bg-blue-600 text-white hover:bg-blue-700'
                : 'bg-neutral-200 text-neutral-500 cursor-not-allowed'
            }`}
          >
            Spawn Selected ({selected.length}/{request.count})
          </button>
        </div>
      </div>
    </div>
  );
}
