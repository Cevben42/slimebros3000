import { useEffect, useRef } from 'react';
import { ALL_SLIME_KINDS, SLIME_CONFIGS } from '../game/config';
import { SpriteAtlas } from '../game/Sprites';
import { SlimeKind, SpriteKey } from '../game/types';

interface SlimiopediaModalProps {
  onSelectSlime: (kind: SlimeKind) => void;
  onClose: () => void;
}

const SLIME_PREVIEW_SPRITE: Record<SlimeKind, SpriteKey> = {
  [SlimeKind.Wall]: 'wallIdle',
  [SlimeKind.Moat]: 'moatIdle',
  [SlimeKind.Fireball]: 'fireballIdle',
  [SlimeKind.Flying]: 'flyingIdle',
  [SlimeKind.BigBaga]: 'bigBagaIdle',
  [SlimeKind.CiceroIV]: 'ciceroIdle',
  [SlimeKind.Pinky]: 'pinkyIdle',
  [SlimeKind.Gray]: 'grayAngry',
};

function SlimeThumb({ kind }: { kind: SlimeKind }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const atlas = new SpriteAtlas();
    let cancelled = false;
    void atlas.load().then(() => {
      if (cancelled) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      atlas.draw(ctx, SLIME_PREVIEW_SPRITE[kind], 28, 28, 42, SLIME_CONFIGS[kind].fallbackColor);
    });
    return () => {
      cancelled = true;
    };
  }, [kind]);

  return <canvas ref={ref} width={56} height={56} className="pixelated shrink-0" />;
}

export function SlimiopediaModal({ onSelectSlime, onClose }: SlimiopediaModalProps) {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-neutral-950/70 p-4">
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col border-2 border-neutral-900 bg-white p-5 shadow-[6px_6px_0px_0px_#18181b]">
        <div className="flex items-center justify-between border-b-2 border-neutral-900 pb-3">
          <div>
            <h2 className="text-2xl font-black uppercase text-neutral-900">Slimiopedia</h2>
            <p className="text-xs text-neutral-600">
              Click any slime to practice with it on a small grassy Plains arena.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer border-2 border-neutral-900 bg-neutral-100 px-3 py-1 text-xs font-bold uppercase hover:bg-neutral-200"
          >
            Close
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-2.5 overflow-y-auto sm:grid-cols-2">
          {ALL_SLIME_KINDS.map((kind) => {
            const cfg = SLIME_CONFIGS[kind];
            return (
              <button
                key={kind}
                type="button"
                onClick={() => onSelectSlime(kind)}
                className="flex cursor-pointer items-center gap-3 border-2 border-neutral-900 bg-neutral-50 p-2.5 text-left transition-colors hover:bg-emerald-50"
              >
                <div className="flex h-14 w-14 items-center justify-center border border-neutral-300 bg-white">
                  <SlimeThumb kind={kind} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-black text-neutral-900">
                      {cfg.displayName}
                    </span>
                    <span
                      className={`text-[10px] font-black uppercase ${
                        cfg.isEnemy ? 'text-red-700' : 'text-blue-700'
                      }`}
                    >
                      {cfg.isEnemy ? 'Enemy' : 'Friendly'}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] leading-snug text-neutral-600">
                    {cfg.shortHint}
                  </div>
                  <div className="mt-1 text-[10px] font-bold uppercase text-emerald-700">
                    Click to Practice →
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
