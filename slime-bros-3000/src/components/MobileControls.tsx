import React, { useRef, useState } from 'react';

interface MobileControlsProps {
  visible: boolean;
  isCarrying: boolean;
  canPickUp: boolean;
  isAiming: boolean;
  onMoveStick: (nx: number, ny: number) => void;
  onPickUp: () => void;
  onAimStart: () => void;
  onAimMove: (nx: number, ny: number) => void;
  onAimRelease: () => void;
  onAimCancel: () => void;
}

const STICK_MAX_RADIUS = 40;

export function MobileControls({
  visible,
  isCarrying,
  canPickUp,
  isAiming,
  onMoveStick,
  onPickUp,
  onAimStart,
  onAimMove,
  onAimRelease,
  onAimCancel,
}: MobileControlsProps) {
  const moveBaseRef = useRef<HTMLDivElement | null>(null);
  const moveKnobRef = useRef<HTMLDivElement | null>(null);
  const movePointerId = useRef<number | null>(null);
  const [moveActive, setMoveActive] = useState(false);

  const aimBaseRef = useRef<HTMLDivElement | null>(null);
  const aimKnobRef = useRef<HTMLDivElement | null>(null);
  const aimPointerId = useRef<number | null>(null);
  const [aimStickActive, setAimStickActive] = useState(false);

  if (!visible) return null;

  const setKnobOffset = (el: HTMLDivElement | null, dx: number, dy: number) => {
    if (!el) return;
    el.style.transform = `translate(${dx}px, ${dy}px)`;
  };

  const computeOffset = (base: HTMLDivElement, clientX: number, clientY: number) => {
    const rect = base.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const rawX = clientX - cx;
    const rawY = clientY - cy;
    const dist = Math.hypot(rawX, rawY);
    if (dist > STICK_MAX_RADIUS && dist > 0.001) {
      const clampedX = (rawX / dist) * STICK_MAX_RADIUS;
      const clampedY = (rawY / dist) * STICK_MAX_RADIUS;
      return { dx: clampedX, dy: clampedY, nx: clampedX / STICK_MAX_RADIUS, ny: clampedY / STICK_MAX_RADIUS };
    }
    return { dx: rawX, dy: rawY, nx: rawX / STICK_MAX_RADIUS, ny: rawY / STICK_MAX_RADIUS };
  };

  const handleMoveDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (movePointerId.current !== null || !moveBaseRef.current) return;
    movePointerId.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    setMoveActive(true);
    const { dx, dy, nx, ny } = computeOffset(moveBaseRef.current, e.clientX, e.clientY);
    setKnobOffset(moveKnobRef.current, dx, dy);
    onMoveStick(nx, ny);
  };

  const handleMoveDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (e.pointerId !== movePointerId.current || !moveBaseRef.current) return;
    const { dx, dy, nx, ny } = computeOffset(moveBaseRef.current, e.clientX, e.clientY);
    setKnobOffset(moveKnobRef.current, dx, dy);
    onMoveStick(nx, ny);
  };

  const handleMoveUp = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (e.pointerId !== movePointerId.current) return;
    movePointerId.current = null;
    setMoveActive(false);
    setKnobOffset(moveKnobRef.current, 0, 0);
    onMoveStick(0, 0);
  };

  const handleAimDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (!isCarrying || aimPointerId.current !== null || !aimBaseRef.current) return;
    aimPointerId.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    setAimStickActive(true);
    onAimStart();
    const { dx, dy, nx, ny } = computeOffset(aimBaseRef.current, e.clientX, e.clientY);
    setKnobOffset(aimKnobRef.current, dx, dy);
    onAimMove(nx, ny);
  };

  const handleAimDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (e.pointerId !== aimPointerId.current || !aimBaseRef.current) return;
    const { dx, dy, nx, ny } = computeOffset(aimBaseRef.current, e.clientX, e.clientY);
    setKnobOffset(aimKnobRef.current, dx, dy);
    onAimMove(nx, ny);
  };

  const handleAimUp = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (e.pointerId !== aimPointerId.current) return;
    aimPointerId.current = null;
    setAimStickActive(false);
    setKnobOffset(aimKnobRef.current, 0, 0);
    onAimRelease();
  };

  const handleAimCancel = (e: React.PointerEvent<HTMLButtonElement | HTMLDivElement>) => {
    e.stopPropagation();
    aimPointerId.current = null;
    setAimStickActive(false);
    setKnobOffset(aimKnobRef.current, 0, 0);
    onAimCancel();
  };

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex items-end justify-between p-4 sm:p-6">
      {/* Left side: Translucent movement joystick */}
      <div
        ref={moveBaseRef}
        onPointerDown={handleMoveDown}
        onPointerMove={handleMoveDrag}
        onPointerUp={handleMoveUp}
        onPointerCancel={handleMoveUp}
        className={`pointer-events-auto relative flex h-28 w-28 sm:h-32 sm:w-32 touch-none items-center justify-center rounded-full border-2 ${
          moveActive
            ? 'border-blue-700/80 bg-blue-600/20'
            : 'border-neutral-900/45 bg-neutral-900/15'
        }`}
        aria-label="Movement joystick"
      >
        <div
          ref={moveKnobRef}
          className="h-12 w-12 rounded-full border-2 border-neutral-900/70 bg-white/75"
        />
        <span className="pointer-events-none absolute -top-5 text-[10px] font-bold uppercase text-neutral-900/70">
          Move
        </span>
      </div>

      {/* Right side: Pick Up button and Drop/Aim virtual joystick */}
      <div className="pointer-events-none flex items-end gap-3 sm:gap-4">
        {isAiming && (
          <button
            type="button"
            onPointerDown={handleAimCancel}
            className="pointer-events-auto mb-2 h-11 cursor-pointer touch-none rounded-full border-2 border-red-800/70 bg-red-600/75 px-3 text-xs font-bold uppercase text-white"
          >
            Cancel
          </button>
        )}

        <button
          type="button"
          onPointerDown={(e) => {
            e.stopPropagation();
            onPickUp();
          }}
          disabled={!canPickUp}
          className={`pointer-events-auto mb-2 flex h-18 w-18 sm:h-20 sm:w-20 cursor-pointer touch-none flex-col items-center justify-center rounded-full border-2 text-center text-[11px] font-bold uppercase leading-tight ${
            canPickUp
              ? 'border-green-800/85 bg-green-600/70 text-white active:scale-95'
              : 'border-neutral-900/30 bg-neutral-900/10 text-neutral-700/50'
          }`}
          aria-label="Pick up nearby object"
        >
          Pick Up
        </button>

        <div
          ref={aimBaseRef}
          onPointerDown={handleAimDown}
          onPointerMove={handleAimDrag}
          onPointerUp={handleAimUp}
          onPointerCancel={handleAimCancel}
          className={`pointer-events-auto relative flex h-28 w-28 sm:h-32 sm:w-32 touch-none items-center justify-center rounded-full border-2 ${
            aimStickActive
              ? 'border-blue-800/90 bg-blue-600/30'
              : isCarrying
                ? 'border-blue-800/70 bg-blue-600/20'
                : 'border-neutral-900/30 bg-neutral-900/10'
          }`}
          aria-label="Drop and aim joystick"
        >
          <div
            ref={aimKnobRef}
            className={`flex h-14 w-14 items-center justify-center rounded-full border-2 text-center text-[10px] font-bold uppercase leading-tight ${
              isCarrying
                ? 'border-blue-900/80 bg-blue-600/80 text-white'
                : 'border-neutral-700/40 bg-white/50 text-neutral-600/60'
            }`}
          >
            Drop / Aim
          </div>
          <span className="pointer-events-none absolute -top-5 text-[10px] font-bold uppercase text-neutral-900/70">
            {isCarrying ? 'Drag & Release' : 'Empty'}
          </span>
        </div>
      </div>
    </div>
  );
}
