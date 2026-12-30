import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BuffModal } from './components/BuffModal';
import { CompanionPicker } from './components/CompanionPicker';
import { LobbyBrowser, LobbyChoice, LobbyWaitOverlay } from './components/LobbyScreens';
import { MainMenu } from './components/MainMenu';
import { MobileControls } from './components/MobileControls';
import { OpeningDraftModal } from './components/OpeningDraftModal';
import { SlimiopediaModal } from './components/SlimiopediaModal';
import { FRIENDLY_SLIME_KINDS, MAP_OPTIONS, resolveMapId, SLIME_CONFIGS } from './game/config';
import { Game } from './game/Game';
import { LobbyManager } from './game/LobbyManager';
import {
  BuffCategory,
  CompanionPickRequest,
  GameMode,
  HudSnapshot,
  ItemKind,
  LobbyInfo,
  MapId,
  MergedEventCard,
  OpeningCard,
  OpeningDraftStage,
  ScreenState,
  SlimeKind,
} from './game/types';

const INITIAL_HUD: HudSnapshot = {
  gameMode: GameMode.Normal,
  activeMapId: MapId.Plains,
  isPracticeMode: false,
  practiceSlimeKind: null,
  matchPhase: 'playing',
  lobbyWaitRemaining: 0,
  openingDraftStage: OpeningDraftStage.None,
  holdingLabel: null,
  holdingHint: null,
  holdingKind: 'none',
  canPickUpLabel: null,
  isAiming: false,
  flightTimer: 0,
  isActivelyFlying: false,
  isHoldingCurnocopia: false,
  fireBelleCharge: null,
  playerCount: 1,
  friendlyCount: 0,
  enemyCount: 0,
  populationProtected: true,
  waveNumber: 0,
  waveCountdown: 30,
  waveInterval: 30,
  nextWaveBaseSpawn: 3,
  nextWaveModifierDelta: 0,
  nextWaveFinalSpawn: 3,
  enemyStats: {
    sizeText: '1',
    speedText: '3',
    knockbackText: '1',
  },
  waveAnnouncement: null,
  curnocopiaPresent: false,
  curnocopiaHealth: 100,
  curnocopiaMaxHealth: 100,
  curnocopiaDamagePerHit: 5,
  curnocopiaDepleted: false,
  buffScore: 0,
  activeEffects: [],
  statusMessage: null,
  paused: false,
};

function detectTouchOrCompact(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(pointer: coarse)').matches || window.innerWidth <= 1024;
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const gameRef = useRef<Game | null>(null);
  const lobbyMgrRef = useRef<LobbyManager | null>(null);

  const [screen, setScreen] = useState<ScreenState>(ScreenState.Menu);
  const [selectedMapId, setSelectedMapId] = useState<MapId>(MapId.Random);
  const [slimiopediaOpen, setSlimiopediaOpen] = useState(false);

  const [lobbies, setLobbies] = useState<LobbyInfo[]>([]);
  const [activeLobbyId, setActiveLobbyId] = useState<string | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [buffChoices, setBuffChoices] = useState<MergedEventCard[] | null>(null);
  const [companionRequest, setCompanionRequest] = useState<CompanionPickRequest | null>(null);
  const [openingDraft, setOpeningDraft] = useState<{
    stage: OpeningDraftStage;
    cards: OpeningCard[];
  }>({ stage: OpeningDraftStage.None, cards: [] });
  const [showTouchControls, setShowTouchControls] = useState<boolean>(() => detectTouchOrCompact());

  const activeLobby = useMemo(
    () => (activeLobbyId ? lobbies.find((l) => l.id === activeLobbyId) ?? null : null),
    [lobbies, activeLobbyId],
  );

  useEffect(() => {
    const mgr = new LobbyManager();
    lobbyMgrRef.current = mgr;
    const unsub = mgr.subscribe((list) => setLobbies(list));
    return () => {
      unsub();
      mgr.destroy();
      lobbyMgrRef.current = null;
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const game = new Game(canvas, {
      onHudUpdate: (snapshot) => setHud(snapshot),
      onBuffDraftReady: (choices) => setBuffChoices(choices),
      onCompanionPickRequired: (req) => setCompanionRequest(req),
      onOpeningDraftReady: (stage, cards) => setOpeningDraft({ stage, cards }),
    });
    gameRef.current = game;

    return () => {
      game.destroy();
      gameRef.current = null;
    };
  }, []);

  // Sync cross-tab lobby player count & start vote into the live Game instance
  useEffect(() => {
    if (!activeLobby || screen !== ScreenState.Playing) return;
    gameRef.current?.setLobbyState(activeLobby.playerIds.length);
    if (activeLobby.started && hud.matchPhase === 'lobby_wait') {
      gameRef.current?.beginOpeningDraft();
    }
  }, [activeLobby, screen, hud.matchPhase]);

  const clearModals = useCallback(() => {
    setBuffChoices(null);
    setCompanionRequest(null);
    setOpeningDraft({ stage: OpeningDraftStage.None, cards: [] });
  }, []);

  const handleOpenLobbyChoice = useCallback(() => {
    setSlimiopediaOpen(false);
    setScreen(ScreenState.LobbyChoice);
  }, []);

  const handleStartDebug = useCallback(() => {
    clearModals();
    setSlimiopediaOpen(false);
    lobbyMgrRef.current?.leaveCurrentLobby();
    setActiveLobbyId(null);
    const resolved = resolveMapId(selectedMapId);
    setScreen(ScreenState.Playing);
    gameRef.current?.startDebug(resolved);
  }, [selectedMapId, clearModals]);

  const handleCreateLobby = useCallback(() => {
    const mgr = lobbyMgrRef.current;
    if (!mgr) return;
    clearModals();
    const lobby = mgr.createLobby(selectedMapId);
    setActiveLobbyId(lobby.id);
    setScreen(ScreenState.Playing);
    gameRef.current?.startMatch(lobby.resolvedMapId, lobby.playerIds.length);
  }, [selectedMapId, clearModals]);

  const handleJoinLobby = useCallback(
    (lobbyId: string) => {
      const mgr = lobbyMgrRef.current;
      if (!mgr) return;
      const lobby = mgr.joinLobby(lobbyId);
      if (!lobby) return;
      clearModals();
      setActiveLobbyId(lobby.id);
      setScreen(ScreenState.Playing);
      gameRef.current?.startMatch(lobby.resolvedMapId, lobby.playerIds.length);
      if (lobby.started) {
        gameRef.current?.beginOpeningDraft();
      }
    },
    [clearModals],
  );

  const handleStartOrVoteLobby = useCallback(() => {
    const mgr = lobbyMgrRef.current;
    if (!mgr || !activeLobbyId) {
      gameRef.current?.beginOpeningDraft();
      return;
    }
    const result = mgr.toggleStartVote(activeLobbyId);
    if (result.started) {
      gameRef.current?.beginOpeningDraft();
    }
  }, [activeLobbyId]);

  const handlePracticeSlime = useCallback(
    (kind: SlimeKind) => {
      clearModals();
      setSlimiopediaOpen(false);
      lobbyMgrRef.current?.leaveCurrentLobby();
      setActiveLobbyId(null);
      setScreen(ScreenState.Playing);
      gameRef.current?.startPractice(kind);
    },
    [clearModals],
  );

  const handleRestart = useCallback(() => {
    clearModals();
    gameRef.current?.restart();
  }, [clearModals]);

  const handleMenu = useCallback(() => {
    clearModals();
    lobbyMgrRef.current?.leaveCurrentLobby();
    setActiveLobbyId(null);
    gameRef.current?.stop();
    setScreen(ScreenState.Menu);
  }, [clearModals]);

  const handleSelectBuff = useCallback((cardId: string) => {
    setBuffChoices(null);
    gameRef.current?.applyMergedEventCard(cardId);
  }, []);

  const handleConfirmCompanions = useCallback((kinds: SlimeKind[]) => {
    setCompanionRequest(null);
    gameRef.current?.confirmCompanionPicks(kinds);
  }, []);

  const handleSelectOpeningCard = useCallback((cardId: string) => {
    gameRef.current?.selectOpeningCard(cardId);
  }, []);

  const isDebug = hud.gameMode === GameMode.Debug;
  const activeMapLabel = MAP_OPTIONS.find((m) => m.id === hud.activeMapId)?.label ?? hud.activeMapId;
  const nextModText =
    hud.nextWaveModifierDelta === 0
      ? ''
      : hud.nextWaveModifierDelta > 0
        ? ` (+${hud.nextWaveModifierDelta})`
        : ` (${hud.nextWaveModifierDelta})`;

  const localPlayerId = lobbyMgrRef.current?.localPlayerId ?? '';
  const voteCount = activeLobby
    ? activeLobby.voteStartIds.filter((id) => activeLobby.playerIds.includes(id)).length
    : 0;
  const hasVoted = activeLobby ? activeLobby.voteStartIds.includes(localPlayerId) : false;

  return (
    <div className="relative h-full w-full overflow-hidden bg-neutral-800">
      <canvas ref={canvasRef} className="game-canvas" />

      {screen === ScreenState.Menu && (
        <MainMenu
          selectedMapId={selectedMapId}
          onSelectMap={setSelectedMapId}
          onPlay={handleOpenLobbyChoice}
          onDebug={handleStartDebug}
          onOpenSlimiopedia={() => setSlimiopediaOpen(true)}
        />
      )}

      {screen === ScreenState.LobbyChoice && (
        <LobbyChoice
          selectedMapId={selectedMapId}
          onCreateLobby={handleCreateLobby}
          onOpenJoinBrowser={() => setScreen(ScreenState.LobbyBrowser)}
          onBack={() => setScreen(ScreenState.Menu)}
        />
      )}

      {screen === ScreenState.LobbyBrowser && (
        <LobbyBrowser
          lobbies={lobbies}
          onJoin={handleJoinLobby}
          onCreateInstead={handleCreateLobby}
          onBack={() => setScreen(ScreenState.LobbyChoice)}
        />
      )}

      {slimiopediaOpen && (
        <SlimiopediaModal
          onSelectSlime={handlePracticeSlime}
          onClose={() => setSlimiopediaOpen(false)}
        />
      )}

      {screen === ScreenState.Playing && (
        <>
          {/* Top Bar */}
          <div className="pointer-events-none fixed inset-x-0 top-0 z-20 flex flex-wrap items-center justify-between gap-2 p-2.5">
            <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
              <span className="border-2 border-neutral-900 bg-white/95 px-2.5 py-1 text-xs font-black tracking-tight text-neutral-900">
                SLIME BROS 3000
              </span>
              <span className="border-2 border-neutral-900 bg-neutral-100 px-2 py-1 text-xs font-bold text-neutral-900 uppercase">
                {hud.isPracticeMode ? 'Practice Plains' : activeMapLabel}
              </span>
              <button
                type="button"
                onClick={handleRestart}
                className="cursor-pointer border-2 border-neutral-900 bg-white/95 px-2 py-1 text-xs font-bold text-neutral-900 hover:bg-neutral-200"
              >
                Restart
              </button>
              <button
                type="button"
                onClick={handleMenu}
                className="cursor-pointer border-2 border-neutral-900 bg-white/95 px-2 py-1 text-xs font-bold text-neutral-900 hover:bg-neutral-200"
              >
                Menu
              </button>
              {hud.isPracticeMode && (
                <button
                  type="button"
                  onClick={() => {
                    handleMenu();
                    setSlimiopediaOpen(true);
                  }}
                  className="cursor-pointer border-2 border-neutral-900 bg-emerald-200 px-2 py-1 text-xs font-bold text-emerald-950 hover:bg-emerald-300"
                >
                  Slimiopedia
                </button>
              )}
              {!hud.isPracticeMode && hud.matchPhase === 'playing' && (
                <span className="border-2 border-neutral-900 bg-white/95 px-2 py-1 text-xs font-bold text-neutral-900">
                  {hud.waveNumber === 0 ? 'Wave 1' : `Wave ${hud.waveNumber}`} · {Math.ceil(hud.waveCountdown)}s
                </span>
              )}
            </div>

            <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
              {!hud.isPracticeMode && (
                <button
                  type="button"
                  onClick={() => gameRef.current?.toggleGameMode()}
                  className={`cursor-pointer border-2 border-neutral-900 px-2.5 py-1 text-xs font-bold uppercase ${
                    isDebug ? 'bg-amber-400 text-neutral-900' : 'bg-white/95 text-neutral-900 hover:bg-neutral-200'
                  }`}
                >
                  Mode: {isDebug ? 'Debug' : 'Normal'}
                </button>
              )}
              {isDebug && (
                <button
                  type="button"
                  onClick={() => setShowTouchControls((prev) => !prev)}
                  className={`cursor-pointer border-2 border-neutral-900 px-2 py-1 text-xs font-bold ${
                    showTouchControls ? 'bg-blue-600 text-white' : 'bg-white/95 text-neutral-900 hover:bg-neutral-200'
                  }`}
                >
                  Touch: {showTouchControls ? 'ON' : 'OFF'}
                </button>
              )}
            </div>
          </div>

          {/* Wave / Opening battle cry banner */}
          {hud.waveAnnouncement && (
            <div className="pointer-events-none fixed left-1/2 top-14 z-20 max-w-[92vw] -translate-x-1/2 border-2 border-neutral-900 bg-amber-300 px-5 py-1.5 text-center text-sm sm:text-base font-black text-neutral-900 shadow-[4px_4px_0px_0px_#18181b]">
              {hud.waveAnnouncement}
            </div>
          )}

          {/* Lobby 30-second wait overlay */}
          {hud.matchPhase === 'lobby_wait' && !hud.isPracticeMode && (
            <LobbyWaitOverlay
              lobbyName={activeLobby?.name ?? 'Lobby'}
              mapId={activeLobby?.resolvedMapId ?? hud.activeMapId}
              playerCount={activeLobby?.playerIds.length ?? hud.playerCount}
              maxPlayers={activeLobby?.maxPlayers ?? 6}
              waitRemaining={hud.lobbyWaitRemaining}
              voteCount={voteCount}
              hasVoted={hasVoted}
              onStartOrVote={handleStartOrVoteLobby}
              onLeave={handleMenu}
            />
          )}

          {/* Fire Belle — Fireall Charging Bar HUD */}
          {hud.fireBelleCharge && (
            <div className="pointer-events-none fixed bottom-20 left-1/2 z-20 w-72 -translate-x-1/2 border-2 border-neutral-900 bg-white/95 p-2 shadow-[4px_4px_0px_0px_#18181b]">
              <div className="mb-1 flex items-center justify-between text-[11px] font-black uppercase">
                <span className="text-orange-700">Fire Belle — Fireall</span>
                <span className="text-neutral-900">
                  {hud.fireBelleCharge.current.toFixed(1)}s / {hud.fireBelleCharge.max.toFixed(0)}s
                </span>
              </div>
              <div className="h-3 w-full border border-neutral-900 bg-neutral-200">
                <div
                  className="h-full transition-[width] duration-75"
                  style={{
                    width: `${Math.min(100, (hud.fireBelleCharge.current / hud.fireBelleCharge.max) * 100)}%`,
                    backgroundColor:
                      hud.fireBelleCharge.current / hud.fireBelleCharge.max > 0.78
                        ? '#dc2626'
                        : hud.fireBelleCharge.current / hud.fireBelleCharge.max > 0.4
                          ? '#f97316'
                          : '#facc15',
                  }}
                />
              </div>
              <div className="mt-1 text-[10px] text-neutral-600 text-center">
                Might {hud.fireBelleCharge.size} · Radius {Math.round(hud.fireBelleCharge.estimatedFormulaRadius)}px · Auto-stuns ALL at max
              </div>
            </div>
          )}

          {/* Normal Mode: minimal essential HUD */}
          {!isDebug && (
            <div className="pointer-events-none fixed left-2.5 top-14 z-10 flex max-w-xs flex-col gap-1">
              {(hud.curnocopiaPresent || hud.buffScore > 0) && (
                <div className="border-2 border-neutral-900 bg-white/90 px-2.5 py-1 text-[11px] font-bold flex gap-3">
                  {hud.curnocopiaPresent && !hud.isPracticeMode && (
                    <span className="text-amber-800">
                      Curnocopia: {hud.curnocopiaHealth}/{hud.curnocopiaMaxHealth}
                    </span>
                  )}
                  {hud.isPracticeMode && hud.practiceSlimeKind && (
                    <span className="text-emerald-800">
                      Testing: {SLIME_CONFIGS[hud.practiceSlimeKind].displayName}
                    </span>
                  )}
                  {hud.buffScore > 0 && (
                    <span className="text-emerald-700">Score: {hud.buffScore}</span>
                  )}
                </div>
              )}
              {hud.flightTimer > 0 && (
                <div className="border-2 border-sky-700 bg-sky-50/95 px-2.5 py-1 text-xs font-bold text-sky-900">
                  {hud.isActivelyFlying
                    ? `Flight: ${hud.flightTimer.toFixed(1)}s`
                    : `Flight Ready: ${hud.flightTimer.toFixed(1)}s`}
                </div>
              )}
              {hud.canPickUpLabel && !hud.holdingLabel && (
                <div className="border-2 border-neutral-900 bg-white/90 px-2 py-0.5 text-[11px] font-bold text-neutral-900">
                  Space: Pick up {hud.canPickUpLabel}
                </div>
              )}
            </div>
          )}

          {/* Debug Mode: full stats, +25% enemy stat distribution, lobby controls, and quick spawner */}
          {isDebug && (
            <div className="pointer-events-none fixed left-2.5 top-14 z-10 flex max-w-[275px] flex-col gap-1.5">
              <div className="pointer-events-auto border-2 border-neutral-900 bg-white/95 px-2.5 py-1.5 text-[11px] space-y-0.5 shadow-[2px_2px_0px_0px_#18181b]">
                <div className="flex justify-between">
                  <span className="text-neutral-700">W{hud.waveNumber + 1} Spawn:</span>
                  <span className="font-bold text-neutral-900">{hud.nextWaveFinalSpawn}{nextModText}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-neutral-700">Friendly Pop:</span>
                  <span className={`font-bold ${hud.populationProtected ? 'text-blue-700' : 'text-amber-700'}`}>
                    {hud.friendlyCount}/{hud.playerCount} {hud.populationProtected ? '(Protected)' : '(Vulnerable)'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-neutral-700">Enemies:</span>
                  <span className="font-bold text-red-700">{hud.enemyCount}</span>
                </div>
                <div className="border-t border-neutral-200 pt-0.5 text-[10px] text-red-800 font-bold">
                  Gray Rolls — Might: {hud.enemyStats.sizeText} · Spd: {hud.enemyStats.speedText}
                </div>
                <div className="border-t border-neutral-200 pt-0.5 text-[10px] text-purple-800 font-bold">
                  Boxes: Blue/Red = Hitbox · Purple = Hurtbox
                </div>
                <div className="flex justify-between">
                  <span className="text-neutral-700">Curnocopia HP:</span>
                  <span className="font-bold text-amber-800">{hud.curnocopiaHealth}/{hud.curnocopiaMaxHealth}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-neutral-700">Event Score:</span>
                  <span className="font-bold text-emerald-700">{hud.buffScore}</span>
                </div>

                <div className="mt-1.5 flex items-center justify-between border-t border-neutral-200 pt-1">
                  <span className="font-bold">Players: {hud.playerCount}</span>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => gameRef.current?.setPlayerCount(hud.playerCount - 1)}
                      className="cursor-pointer border border-neutral-800 px-1.5 font-bold hover:bg-neutral-200"
                    >
                      −
                    </button>
                    <button
                      type="button"
                      onClick={() => gameRef.current?.setPlayerCount(hud.playerCount + 1)}
                      className="cursor-pointer border border-neutral-800 px-1.5 font-bold hover:bg-neutral-200"
                    >
                      +
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1 pt-1">
                  <button
                    type="button"
                    onClick={() => gameRef.current?.triggerBuffDraft()}
                    className="cursor-pointer border border-amber-700 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-900"
                  >
                    Event Draft
                  </button>
                  <button
                    type="button"
                    onClick={() => gameRef.current?.triggerNextWaveNow()}
                    className="cursor-pointer border border-red-800 bg-red-50 px-1.5 py-0.5 text-[10px] font-bold text-red-900"
                  >
                    Next Wave
                  </button>
                  <button
                    type="button"
                    onClick={() => gameRef.current?.shrinkOneFriendlyForTest()}
                    className="cursor-pointer border border-blue-800 bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-blue-900"
                  >
                    -1 Ally Might
                  </button>
                  <button
                    type="button"
                    onClick={() => gameRef.current?.clearAllEntities()}
                    className="cursor-pointer border border-neutral-800 bg-neutral-100 px-1.5 py-0.5 text-[10px] font-bold"
                  >
                    Clear
                  </button>
                </div>
              </div>

              <div className="pointer-events-auto border-2 border-neutral-900 bg-white/95 p-2 text-[10px] shadow-[2px_2px_0px_0px_#18181b]">
                <div className="mb-1 font-black uppercase text-neutral-900">Debug Spawn</div>
                <div className="flex flex-wrap gap-1">
                  <button type="button" onClick={() => gameRef.current?.spawnDebugItem(ItemKind.Curnocopia)} className="cursor-pointer border border-amber-700 bg-amber-50 px-1.5 py-0.5 font-bold">Curnocopia</button>
                  <button type="button" onClick={() => gameRef.current?.spawnDebugItem(ItemKind.Watermelon)} className="cursor-pointer border border-green-700 bg-green-50 px-1.5 py-0.5 font-bold">Watermelon (+1)</button>
                  <button type="button" onClick={() => gameRef.current?.spawnDebugItem(ItemKind.Lime)} className="cursor-pointer border border-lime-700 bg-lime-50 px-1.5 py-0.5 font-bold">Lime (−1)</button>
                  <button type="button" onClick={() => gameRef.current?.spawnDebugItem(ItemKind.Stone)} className="cursor-pointer border border-neutral-600 bg-neutral-100 px-1.5 py-0.5 font-bold">Wall Block</button>
                  <button type="button" onClick={() => gameRef.current?.spawnDebugEnemy()} className="cursor-pointer border border-red-700 bg-red-50 px-1.5 py-0.5 font-bold text-red-900">Gray Slime</button>
                </div>
                <div className="mt-1 flex flex-wrap gap-1 border-t border-neutral-200 pt-1">
                  {FRIENDLY_SLIME_KINDS.map((kind) => (
                    <button
                      key={kind}
                      type="button"
                      onClick={() => gameRef.current?.spawnDebugFriendly(kind)}
                      className="cursor-pointer border border-blue-700 bg-blue-50 px-1.5 py-0.5 font-bold text-blue-900"
                    >
                      {SLIME_CONFIGS[kind].displayName}
                    </button>
                  ))}
                </div>
              </div>

              {hud.activeEffects.length > 0 && (
                <div className="flex flex-col gap-0.5">
                  {hud.activeEffects.map((eff) => (
                    <div
                      key={eff.id}
                      className={`border px-2 py-0.5 text-[10px] font-bold ${
                        eff.category === BuffCategory.Friendly
                          ? 'border-blue-700 bg-blue-50/95 text-blue-900'
                          : 'border-red-700 bg-red-50/95 text-red-900'
                      }`}
                    >
                      {eff.label}
                      {eff.kind === 'timer' && eff.remaining !== undefined ? ` (${eff.remaining}s)` : ''}
                      {eff.kind === 'wave' && eff.remaining !== undefined ? ` (${eff.remaining}w left)` : ''}
                    </div>
                  ))}
                </div>
              )}

              {hud.statusMessage && (
                <div className="border border-neutral-800 bg-neutral-900/90 px-2 py-1 text-[11px] text-white">
                  {hud.statusMessage}
                </div>
              )}
            </div>
          )}

          {/* Mobile virtual controls */}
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

          {/* 3-Stage Opening Draft Modal */}
          <OpeningDraftModal
            stage={openingDraft.stage}
            cards={openingDraft.cards}
            onSelect={handleSelectOpeningCard}
          />

          {buffChoices && (
            <BuffModal
              choices={buffChoices}
              waveNumber={hud.waveNumber}
              onSelect={handleSelectBuff}
            />
          )}

          {companionRequest && (
            <CompanionPicker
              request={companionRequest}
              onConfirm={handleConfirmCompanions}
            />
          )}

          {hud.curnocopiaDepleted && (
            <div className="fixed inset-0 z-40 flex items-center justify-center bg-neutral-950/65 p-4">
              <div className="w-full max-w-sm border-2 border-neutral-900 bg-white p-6 text-center shadow-[6px_6px_0px_0px_#18181b]">
                <h2 className="text-2xl font-black text-red-700 uppercase">Curnocopia Depleted</h2>
                <p className="mt-2 text-xs text-neutral-700">
                  Reached Wave {hud.waveNumber} · Event Score {hud.buffScore}
                </p>
                <button
                  type="button"
                  onClick={handleRestart}
                  className="mt-4 cursor-pointer border-2 border-neutral-900 bg-blue-600 px-8 py-2 text-sm font-bold text-white uppercase hover:bg-blue-700"
                >
                  Restart
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
