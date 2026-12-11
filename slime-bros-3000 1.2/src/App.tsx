import { useCallback, useEffect, useRef, useState } from 'react';
import { MainMenu } from './components/MainMenu';
import { MobileControls } from './components/MobileControls';
import { ReactionWindow } from './components/ReactionWindow';
import { Game } from './game/Game';
import { HudSnapshot, ReactionEntry, ScreenState } from './game/types';

const INITIAL_HUD: HudSnapshot = {
  holdingLabel: null,
  holdingHint: null,
  holdingKind: 'none',
  canPickUpLabel: null,
  isAiming: false,
  flightTimer: 0,
  isActivelyFlying: false,
  isHoldingCurnocopia: false,
  enemyCount: 0,
  friendlyCount: 0,
  statusMessage: null,
};

function detectTouchOrCompact(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(pointer: coarse)').matches || window.innerWidth <= 1024;
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const gameRef = useRef<Game | null>(null);

  const [screen, setScreen] = useState<ScreenState>(ScreenState.Menu);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [reactions, setReactions] = useState<ReactionEntry[]>([]);
  const [reactionsOpen, setReactionsOpen] = useState(false);
  const [showTouchControls, setShowTouchControls] = useState<boolean>(() => detectTouchOrCompact());

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const game = new Game(canvas, {
      onHudUpdate: (snapshot) => setHud(snapshot),
      onReactionAdded: (entry) => {
        setReactions((prev) => [entry, ...prev].slice(0, 50));
        setReactionsOpen(true);
      },
      onReactionsCleared: () => {
        setReactions([]);
        setReactionsOpen(false);
      },
    });
    gameRef.current = game;

    return () => {
      game.destroy();
      gameRef.current = null;
    };
  }, []);

  const handlePlay = useCallback(() => {
    setScreen(ScreenState.Playing);
    gameRef.current?.start();
  }, []);

  const handleRestart = useCallback(() => {
    gameRef.current?.restart();
  }, []);

  const handleMenu = useCallback(() => {
    gameRef.current?.stop();
    setScreen(ScreenState.Menu);
  }, []);

  const handleSpawnEnemy = useCallback(() => {
    gameRef.current?.spawnEnemyAtNextPad();
  }, []);

  return (
    <div className="relative h-full w-full overflow-hidden bg-neutral-700">
      <canvas ref={canvasRef} className="game-canvas" />

      {screen === ScreenState.Menu && <MainMenu onPlay={handlePlay} />}

      {screen === ScreenState.Playing && (
        <>
          {/* Minimal bare-bones top bar */}
          <div className="pointer-events-none fixed inset-x-0 top-0 z-20 flex flex-wrap items-center justify-between gap-2 p-2.5">
            <div className="pointer-events-auto flex items-center gap-1.5">
              <span className="border-2 border-neutral-900 bg-white/95 px-2.5 py-1 text-xs font-black tracking-tight text-neutral-900">
                SLIME BROS 3000
              </span>
              <button
                type="button"
                onClick={handleRestart}
                className="cursor-pointer border-2 border-neutral-900 bg-white/95 px-2.5 py-1 text-xs font-bold text-neutral-900 hover:bg-neutral-200"
              >
                Restart
              </button>
              <button
                type="button"
                onClick={handleMenu}
                className="cursor-pointer border-2 border-neutral-900 bg-white/95 px-2.5 py-1 text-xs font-bold text-neutral-900 hover:bg-neutral-200"
              >
                Menu
              </button>
              <button
                type="button"
                onClick={handleSpawnEnemy}
                className="cursor-pointer border-2 border-red-800 bg-red-50/95 px-2.5 py-1 text-xs font-bold text-red-900 hover:bg-red-100"
              >
                + Gray Slime
              </button>
            </div>

            <div className="pointer-events-auto flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowTouchControls((prev) => !prev)}
                className={`cursor-pointer border-2 border-neutral-900 px-2.5 py-1 text-xs font-bold ${
                  showTouchControls ? 'bg-blue-600 text-white' : 'bg-white/95 text-neutral-900 hover:bg-neutral-200'
                }`}
              >
                Touch UI: {showTouchControls ? 'ON' : 'OFF'}
              </button>
            </div>
          </div>

          {/* Holding / interaction prompt bar (top-left under toolbar) */}
          <div className="pointer-events-none fixed left-2.5 top-13 z-10 flex max-w-xs sm:max-w-sm flex-col gap-1">
            {hud.holdingLabel ? (
              <div className="border-2 border-blue-700 bg-white/95 px-2.5 py-1.5 text-xs">
                <div className="font-bold text-blue-900">
                  Holding: {hud.holdingLabel}
                </div>
                <div className="text-[11px] text-neutral-700">
                  {hud.isAiming
                    ? 'Aim inside blue circle — Left Click to drop, Esc to cancel'
                    : 'Press C (or drag Drop/Aim) to target drop location'}
                </div>
                {hud.holdingHint && (
                  <div className="mt-0.5 text-[10px] text-neutral-500">{hud.holdingHint}</div>
                )}
              </div>
            ) : hud.canPickUpLabel ? (
              <div className="border-2 border-green-700 bg-white/95 px-2.5 py-1 text-xs font-bold text-green-900">
                Press Space / Pick Up: {hud.canPickUpLabel}
              </div>
            ) : null}

            {hud.flightTimer > 0 && (
              <div className="border-2 border-sky-700 bg-sky-50/95 px-2.5 py-1 text-xs font-bold text-sky-900">
                {hud.isActivelyFlying
                  ? `Flight Active: ${hud.flightTimer.toFixed(1)}s (ignoring obstacles)`
                  : `Flight Armed: ${hud.flightTimer.toFixed(1)}s — pick up Curnocopia`}
              </div>
            )}

            {hud.statusMessage && (
              <div className="border border-neutral-800 bg-neutral-900/85 px-2.5 py-1 text-[11px] text-white">
                {hud.statusMessage}
              </div>
            )}
          </div>

          {/* Collapsible Slime Interaction Reactions window */}
          <ReactionWindow
            reactions={reactions}
            isOpen={reactionsOpen}
            onToggle={() => setReactionsOpen((prev) => !prev)}
            onClear={() => setReactions([])}
          />

          {/* Compact hitbox legend when touch controls are hidden */}
          {!showTouchControls && (
            <div className="pointer-events-none fixed bottom-2.5 left-2.5 z-10 border border-neutral-800/70 bg-white/85 px-2.5 py-1 text-[11px] text-neutral-800">
              <span className="font-bold text-blue-700">Blue dashed</span>: Friendly hitbox ·{' '}
              <span className="font-bold text-red-600">Red dashed</span>: Enemy hitbox ·{' '}
              <span className="font-bold">WASD/Hold Click</span> Move ·{' '}
              <span className="font-bold">Space</span> Pick Up ·{' '}
              <span className="font-bold">C</span> Aim/Drop
            </div>
          )}

          {/* Translucent mobile virtual joysticks & interaction controls */}
          <MobileControls
            visible={showTouchControls}
            isCarrying={hud.holdingKind !== 'none'}
            canPickUp={hud.canPickUpLabel !== null && hud.holdingKind === 'none'}
            isAiming={hud.isAiming}
            onMoveStick={(nx, ny) => gameRef.current?.input.setMoveStick(nx, ny)}
            onPickUp={() => gameRef.current?.input.triggerPickup()}
            onAimStart={() => gameRef.current?.input.startAimStick()}
            onAimMove={(nx, ny) => gameRef.current?.input.updateAimStick(nx, ny)}
            onAimRelease={() => gameRef.current?.input.releaseAimStick()}
            onAimCancel={() => gameRef.current?.input.cancelAimStick()}
          />
        </>
      )}
    </div>
  );
}
