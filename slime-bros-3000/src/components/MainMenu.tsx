import { useEffect, useRef } from 'react';
import { SpriteAtlas } from '../game/Sprites';
import { SpriteKey } from '../game/types';

interface MainMenuProps {
  onPlay: () => void;
}

const PREVIEW_SPRITES: SpriteKey[] = [
  'player',
  'curnocopia',
  'wallSlime',
  'moatSlime',
  'fireballSlime',
  'flyingSlime',
  'bigBaga',
  'ciceroIV',
  'pinky',
  'graySlime',
];

export function MainMenu({ onPlay }: MainMenuProps) {
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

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
        const size = key === 'bigBaga' ? 48 : 34;
        atlas.draw(ctx, key, slot * idx + slot / 2, canvas.height / 2, size, '#52525b');
      });
    });

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#eef0e8] p-4">
      <div className="w-full max-w-xl border-2 border-neutral-900 bg-white p-6 sm:p-8 text-center shadow-[6px_6px_0px_0px_#18181b]">
        <h1 className="text-3xl sm:text-5xl font-black tracking-tight text-neutral-900">
          SLIME BROS 3000
        </h1>
        <p className="mt-2 text-xs sm:text-sm text-neutral-600 uppercase tracking-widest">
          Gameplay Prototype
        </p>

        <div className="my-5 flex justify-center overflow-hidden border border-neutral-300 bg-[#f6f7f2] py-2">
          <canvas
            ref={previewCanvasRef}
            width={480}
            height={60}
            className="pixelated max-w-full h-auto"
          />
        </div>

        <button
          type="button"
          onClick={onPlay}
          className="cursor-pointer border-2 border-neutral-900 bg-blue-600 px-10 py-3 text-lg font-bold tracking-wider text-white uppercase transition-colors hover:bg-blue-700 active:translate-y-0.5"
        >
          Play
        </button>

        <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3 text-left text-xs text-neutral-800 border-t border-neutral-200 pt-4">
          <div className="border border-neutral-200 bg-neutral-50 p-3">
            <div className="font-bold text-neutral-900 mb-1.5 uppercase">Desktop Controls</div>
            <ul className="space-y-1">
              <li><span className="font-bold">WASD / Arrows</span> or <span className="font-bold">Hold Click</span>: Move</li>
              <li><span className="font-bold">Space</span>: Pick up nearby object</li>
              <li><span className="font-bold">C</span>: Toggle drop/aim mode</li>
              <li><span className="font-bold">Mouse + Left Click</span>: Aim &amp; confirm drop</li>
              <li><span className="font-bold">Escape</span>: Cancel drop mode</li>
            </ul>
          </div>
          <div className="border border-neutral-200 bg-neutral-50 p-3">
            <div className="font-bold text-neutral-900 mb-1.5 uppercase">Mobile Controls</div>
            <ul className="space-y-1">
              <li><span className="font-bold">Left Joystick</span>: Move in any direction</li>
              <li><span className="font-bold">Pick Up</span>: Grab closest object / slime</li>
              <li><span className="font-bold">Hold &amp; Drag Drop/Aim</span>: Aim target marker</li>
              <li><span className="font-bold">Release Drop/Aim</span>: Drop / throw at marker</li>
              <li className="text-neutral-600 pt-0.5">Blue = Friendly hitbox · Red = Enemy hitbox</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
