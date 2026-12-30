import { useEffect, useRef, useState } from 'react';
import { MAP_OPTIONS } from '../game/config';
import { SpriteAtlas } from '../game/Sprites';
import { MapId, SpriteKey } from '../game/types';

interface MainMenuProps {
  selectedMapId: MapId;
  onSelectMap: (mapId: MapId) => void;
  onPlay: () => void;
  onDebug: () => void;
  onOpenSlimiopedia: () => void;
}

const PREVIEW_SPRITES: SpriteKey[] = [
  'playerIdle',
  'curnocopiaFull',
  'wallIdle',
  'moatIdle',
  'fireballIdle',
  'flyingSpin',
  'bigBagaIdle',
  'ciceroIdle',
  'pinkyIdle',
  'grayAngry',
  'watermelon',
  'lime',
];

export function MainMenu({
  selectedMapId,
  onSelectMap,
  onPlay,
  onDebug,
  onOpenSlimiopedia,
}: MainMenuProps) {
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [mapMenuOpen, setMapMenuOpen] = useState(false);

  const selectedMapLabel = MAP_OPTIONS.find((m) => m.id === selectedMapId)?.label ?? 'Random';

  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const atlas = new SpriteAtlas();
    let cancelled = false;

    void atlas.load().then(() => {
      if (cancelled) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const slot = canvas.width / PREVIEW_SPRITES.length;
      PREVIEW_SPRITES.forEach((key, idx) => {
        const size = key === 'bigBagaIdle' || key === 'curnocopiaFull' ? 40 : 32;
        atlas.draw(ctx, key, slot * idx + slot / 2, canvas.height / 2, size, '#52525b');
      });
    });

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#4e9645] p-4">
      <div className="w-full max-w-xl border-2 border-neutral-900 bg-white p-6 sm:p-8 text-center shadow-[6px_6px_0px_0px_#18181b]">
        <h1 className="text-3xl sm:text-5xl font-black tracking-tight text-neutral-900">
          SLIME BROS 3000
        </h1>

        <div className="my-5 flex justify-center overflow-hidden border border-neutral-300 bg-[#f6f7f2] py-2">
          <canvas
            ref={previewCanvasRef}
            width={520}
            height={58}
            className="pixelated max-w-full h-auto"
          />
        </div>

        {/* Play (+ map dropdown arrow), Debug Mode below, Slimiopedia below */}
        <div className="mx-auto flex w-full max-w-xs flex-col items-stretch gap-2.5">
          <div className="relative flex">
            <button
              type="button"
              onClick={onPlay}
              className="flex-1 cursor-pointer border-2 border-neutral-900 bg-blue-600 px-6 py-3 text-lg font-black tracking-wider text-white uppercase transition-colors hover:bg-blue-700 active:translate-y-0.5"
            >
              Play
            </button>
            <button
              type="button"
              aria-label="Select Map"
              title={`Map: ${selectedMapLabel}`}
              onClick={() => setMapMenuOpen((prev) => !prev)}
              className="cursor-pointer border-2 border-l-0 border-neutral-900 bg-blue-700 px-4 py-3 text-base font-black text-white transition-colors hover:bg-blue-800"
            >
              ▾
            </button>

            {mapMenuOpen && (
              <div className="absolute left-0 right-0 top-full z-40 mt-1 border-2 border-neutral-900 bg-white text-left shadow-[4px_4px_0px_0px_#18181b]">
                {MAP_OPTIONS.map((opt) => {
                  const active = opt.id === selectedMapId;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        onSelectMap(opt.id);
                        setMapMenuOpen(false);
                      }}
                      className={`block w-full cursor-pointer border-b border-neutral-200 px-3 py-2 text-left last:border-b-0 ${
                        active ? 'bg-blue-50 font-black text-blue-800' : 'hover:bg-neutral-100 text-neutral-900'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs uppercase">
                        <span>{opt.label}</span>
                        {active && <span className="text-[10px]">SELECTED</span>}
                      </div>
                      <div className="text-[10px] font-normal text-neutral-600">{opt.description}</div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="-mt-1 text-[11px] font-bold text-neutral-600">
            Map: <span className="text-neutral-900 uppercase">{selectedMapLabel}</span>
          </div>

          <button
            type="button"
            onClick={onDebug}
            className="cursor-pointer border-2 border-neutral-900 bg-neutral-100 px-6 py-2.5 text-sm font-bold tracking-wider text-neutral-900 uppercase transition-colors hover:bg-neutral-200 active:translate-y-0.5"
          >
            Debug Mode
          </button>

          <button
            type="button"
            onClick={onOpenSlimiopedia}
            className="cursor-pointer border-2 border-neutral-900 bg-emerald-100 px-6 py-2.5 text-sm font-bold tracking-wider text-emerald-950 uppercase transition-colors hover:bg-emerald-200 active:translate-y-0.5"
          >
            Slimiopedia
          </button>
        </div>

        <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3 text-left text-xs text-neutral-800 border-t border-neutral-200 pt-4">
          <div className="border border-neutral-200 bg-neutral-50 p-3">
            <div className="font-bold text-neutral-900 mb-1.5 uppercase">Controls</div>
            <ul className="space-y-1">
              <li><span className="font-bold">WASD / Arrows</span> or <span className="font-bold">Hold Click</span>: Move</li>
              <li><span className="font-bold">Space</span>: Pick up nearby object</li>
              <li><span className="font-bold">C</span>: Toggle drop/aim mode</li>
              <li><span className="font-bold">Left Click / Escape</span>: Confirm / Cancel</li>
            </ul>
          </div>
          <div className="border border-neutral-200 bg-neutral-50 p-3">
            <div className="font-bold text-neutral-900 mb-1.5 uppercase">Maps & Hazards</div>
            <ul className="space-y-1">
              <li><span className="font-bold">River:</span> Branching blue river slows entities</li>
              <li><span className="font-bold">Plains:</span> Open grass swaying in the wind</li>
              <li><span className="font-bold">Islands:</span> Ocean & bridges link islands</li>
              <li><span className="font-bold">Geyser Land:</span> Hot springs slow; geysers knock up & stun</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
