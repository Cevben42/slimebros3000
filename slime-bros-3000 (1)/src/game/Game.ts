import { Camera } from './Camera';
import { CollisionSystem } from './CollisionSystem';
import {
  FRIENDLY_SLIME_KINDS,
  GAME_CONFIG,
  getFireBelleExplosionRadiusPx,
  getFireBelleMaxCharge,
} from './config';
import { updateEnemyAI } from './EnemyAI';
import { InputManager } from './InputManager';
import { WorldItem } from './Items';
import { createMatchMap, createPracticeMap } from './Map';
import { Player } from './Player';
import { Slime } from './Slime';
import {
  onSlimeDeploy,
  resetFireballIdCounter,
  SlimeBehaviorContext,
  updateFriendlySlime,
} from './SlimeTypes';
import { SpriteAtlas } from './Sprites';
import { findRandomLandPosition, renderTerrainGrid, TerrainGrid } from './TerrainMap';
import {
  ActiveBuffSummary,
  BuffCategory,
  BuffDefinition,
  CircleBody,
  CompanionPickRequest,
  EnemyPersonality,
  FireallExplosion,
  FireballProjectile,
  FireBelleChargeHud,
  GameMode,
  HudSnapshot,
  ImpactTeam,
  ItemKind,
  KnockbackRing,
  MapId,
  MergedEventCard,
  MoatPuddle,
  OpeningCard,
  OpeningDraftStage,
  PlayableMapId,
  SlimeKind,
  SpawnPoint,
  StunPulse,
  Vec2,
  WallBarrier,
  WaveSpawnModifier,
} from './types';
import {
  calculateFinalWaveSpawn,
  consumeWaveModifiers,
  createDefaultEnemyProbabilities,
  drawMergedEventCards,
  drawOpeningSlimeChoices,
  EnemyVariantProbabilities,
  evaluateFriendlySizeReduction,
  formatEnemyStatDistribution,
  getOpeningEnemyStatCards,
  getOpeningPlayerBuffCards,
  rollEnemyPersonality,
  rollEnemyStat,
} from './WaveAndBuffSystem';

export interface GameCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onBuffDraftReady: (choices: MergedEventCard[]) => void;
  onCompanionPickRequired: (request: CompanionPickRequest) => void;
  onOpeningDraftReady: (stage: OpeningDraftStage, cards: OpeningCard[]) => void;
}

export class Game {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private callbacks: GameCallbacks;

  readonly sprites = new SpriteAtlas();
  private camera = new Camera(GAME_CONFIG.worldWidth, GAME_CONFIG.worldHeight);
  private collision = new CollisionSystem();
  readonly input: InputManager;

  // Game mode: Normal by default (no debug hitboxes, hurtboxes, labels, or test buttons)
  private gameMode: GameMode = GameMode.Normal;
  private activeMapId: PlayableMapId = MapId.Plains;
  private isPracticeMode = false;
  private practiceSlimeKind: SlimeKind | null = null;
  private matchPhase: 'lobby_wait' | 'opening_draft' | 'playing' = 'playing';
  private lobbyWaitRemaining = 0;
  private openingDraftStage: OpeningDraftStage = OpeningDraftStage.None;
  private openingCards: OpeningCard[] = [];

  private terrain!: TerrainGrid;
  private player!: Player;
  private spawnPoints: SpawnPoint[] = [];
  private items: WorldItem[] = [];
  private slimes: Slime[] = [];
  private wallBarrier: WallBarrier | null = null;
  private moatPuddle: MoatPuddle | null = null;
  private fireballs: FireballProjectile[] = [];
  private explosions: FireallExplosion[] = [];
  private knockbackRings: KnockbackRing[] = [];
  private stunPulses: StunPulse[] = [];
  private nextExplosionId = 1;
  private nextKnockbackRingId = 1;

  // Lobby population state
  private playerCount = 1;

  // Wave & timed arena spawn state
  private waveNumber = 0;
  private waveCountdown = GAME_CONFIG.waveIntervalSeconds;
  private foodSpawnTimer = GAME_CONFIG.foodSpawnIntervalSeconds;
  private wallSpawnTimer = GAME_CONFIG.wallSpawnIntervalSeconds;
  private waveModifiers: WaveSpawnModifier[] = [];
  private waveAnnouncement: string | null = null;
  private waveAnnouncementTimer = 0;
  private nextModId = 1;

  // Curnocopia health & guard state
  private curnocopiaHealth = GAME_CONFIG.curnocopiaMaxHealth;
  private curnocopiaDamageReduction = 0;
  private curnocopiaDepleted = false;

  // Event & modifier state (merged Up/Down cards per wave)
  private buffScore = 0;
  private friendlySpeedBonusGlobal = 0;
  private friendlyKnockbackBonusGlobal = 0;
  private friendlyStunReductionSeconds = 0;
  private friendlyPickupRadiusMult = 1;
  private nextFriendlyMightBonus = 0;
  private protectiveInstinctActive = false;
  private friendlySpeedMultGlobal = 1;
  private weakeningTouchActive = false;
  private enemyJumpFrequencyMult = 1;
  private enemyMinMightNew = 1;
  private enemyMightBonusNew = 0;
  private enemySpeedBonusNew = 0;
  private heavyGravityTimer = 0;
  private disorganizedDefenseTimer = 0;
  private rapidGrowthTimer = 0;
  private naturalResilienceTimer = 0;
  private acceleratedEvolutionTimer = 0;
  private enemyKnockbackBonusNew = 0;
  private hungryMigrationActive = false;
  private nextFoodSpawnReduction = 0;
  private enemyProbs: EnemyVariantProbabilities = createDefaultEnemyProbabilities();
  private activeDraftChoices: MergedEventCard[] | null = null;
  private pendingCompanionPick: CompanionPickRequest | null = null;

  // Drop / throw target aiming state
  private isAiming = false;
  private aimMode: 'desktop' | 'mobile' = 'desktop';
  private aimOffset: Vec2 = { x: 80, y: 0 };

  // Brief status message
  private statusMessage: string | null = null;
  private statusTimer = 0;

  // Loop lifecycle
  private running = false;
  private rafId: number | null = null;
  private lastTimestamp = 0;
  private elapsedTime = 0;
  private hudSyncTimer = 0;
  private dpr = 1;
  private cssWidth = 800;
  private cssHeight = 600;
  private destroyed = false;

  constructor(canvas: HTMLCanvasElement, callbacks: GameCallbacks) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not acquire 2D canvas context');
    }
    this.ctx = ctx;
    this.callbacks = callbacks;

    this.input = new InputManager(canvas, {
      onPickUpPressed: () => this.handlePickUp(),
      onToggleAimPressed: () => this.handleToggleDesktopAim(),
      onCancelAimPressed: () => this.cancelAim(),
      onConfirmDesktopDrop: (sx, sy) => this.handleConfirmDesktopDrop(sx, sy),
      onStartMobileAim: () => this.handleStartMobileAim(),
      onUpdateMobileAim: (nx, ny) => this.handleUpdateMobileAim(nx, ny),
      onReleaseMobileAim: () => this.handleReleaseMobileAim(),
      onCancelMobileAim: () => this.cancelAim(),
      isAiming: () => this.isAiming,
    });

    this.initMatchWorld(MapId.Plains, 1, false);
    this.handleResize();
    window.addEventListener('resize', this.handleResize);
    void this.sprites.load().then(() => {
      if (!this.destroyed && !this.running) {
        this.render();
      }
    });
  }

  private get isDebug(): boolean {
    return this.gameMode === GameMode.Debug;
  }

  private get worldWidth(): number {
    return this.terrain ? this.terrain.worldWidth : GAME_CONFIG.worldWidth;
  }

  private get worldHeight(): number {
    return this.terrain ? this.terrain.worldHeight : GAME_CONFIG.worldHeight;
  }

  private get isPaused(): boolean {
    return (
      this.matchPhase === 'opening_draft' ||
      this.activeDraftChoices !== null ||
      this.pendingCompanionPick !== null ||
      this.curnocopiaDepleted
    );
  }

  private get aliveFriendlyCount(): number {
    let n = 0;
    for (const s of this.slimes) {
      if (!s.isEnemy && !s.despawned) n++;
    }
    return n;
  }

  private get aliveEnemyCount(): number {
    let n = 0;
    for (const s of this.slimes) {
      if (s.isEnemy && !s.despawned) n++;
    }
    return n;
  }

  private get hasCurnocopia(): boolean {
    if (this.player.isHoldingCurnocopia) return true;
    return this.items.some((i) => i.kind === ItemKind.Curnocopia);
  }

  private get currentCurnocopiaDamagePerHit(): number {
    return Math.max(0, GAME_CONFIG.curnocopiaBaseDamagePerEnemy - this.curnocopiaDamageReduction);
  }

  private resetCommonState(): void {
    resetFireballIdCounter();
    this.collision.reset();

    this.wallBarrier = null;
    this.moatPuddle = null;
    this.fireballs = [];
    this.explosions = [];
    this.knockbackRings = [];
    this.stunPulses = [];
    this.nextExplosionId = 1;
    this.nextKnockbackRingId = 1;
    this.isAiming = false;
    this.aimOffset = { x: 80, y: 0 };
    this.statusMessage = null;
    this.statusTimer = 0;

    this.waveNumber = 0;
    this.waveCountdown = GAME_CONFIG.waveIntervalSeconds;
    this.foodSpawnTimer = GAME_CONFIG.foodSpawnIntervalSeconds;
    this.wallSpawnTimer = GAME_CONFIG.wallSpawnIntervalSeconds;
    this.waveModifiers = [];
    this.waveAnnouncement = null;
    this.waveAnnouncementTimer = 0;
    this.nextModId = 1;

    this.curnocopiaHealth = GAME_CONFIG.curnocopiaMaxHealth;
    this.curnocopiaDamageReduction = 0;
    this.curnocopiaDepleted = false;

    this.buffScore = 0;
    this.friendlySpeedBonusGlobal = 0;
    this.friendlyKnockbackBonusGlobal = 0;
    this.friendlyStunReductionSeconds = 0;
    this.friendlyPickupRadiusMult = 1;
    this.nextFriendlyMightBonus = 0;
    this.protectiveInstinctActive = false;
    this.friendlySpeedMultGlobal = 1;
    this.weakeningTouchActive = false;
    this.enemyJumpFrequencyMult = 1;
    this.enemyMinMightNew = 1;
    this.enemyMightBonusNew = 0;
    this.enemySpeedBonusNew = 0;
    this.heavyGravityTimer = 0;
    this.disorganizedDefenseTimer = 0;
    this.rapidGrowthTimer = 0;
    this.naturalResilienceTimer = 0;
    this.acceleratedEvolutionTimer = 0;
    this.enemyKnockbackBonusNew = 0;
    this.hungryMigrationActive = false;
    this.nextFoodSpawnReduction = 0;
    this.enemyProbs = createDefaultEnemyProbabilities();
    this.activeDraftChoices = null;
    this.pendingCompanionPick = null;
    this.openingDraftStage = OpeningDraftStage.None;
    this.openingCards = [];
    this.callbacks.onOpeningDraftReady(OpeningDraftStage.None, []);

    this.input.clearHeldState();
  }

  private applyGeneratedMap(map: ReturnType<typeof createMatchMap>): void {
    this.terrain = map.terrain;
    this.camera = new Camera(map.width, map.height);
    this.camera.resize(this.cssWidth, this.cssHeight);
    this.player = new Player(map.playerSpawn.x, map.playerSpawn.y);
    this.spawnPoints = map.spawnPoints;
    this.items = map.items;
    this.slimes = map.slimes;
    this.camera.centerOn(this.player.x, this.player.y);
  }

  private initMatchWorld(mapId: PlayableMapId, playerCount: number, isDebugMode: boolean): void {
    this.resetCommonState();
    this.isPracticeMode = false;
    this.practiceSlimeKind = null;
    this.activeMapId = mapId;
    this.playerCount = Math.max(1, Math.min(GAME_CONFIG.lobbyMaxPlayers, playerCount));
    this.gameMode = isDebugMode ? GameMode.Debug : GameMode.Normal;

    const map = createMatchMap(mapId);
    this.applyGeneratedMap(map);

    if (isDebugMode) {
      this.matchPhase = 'playing';
      this.lobbyWaitRemaining = 0;
    } else {
      this.matchPhase = 'lobby_wait';
      this.lobbyWaitRemaining = GAME_CONFIG.lobbyWaitDurationSeconds;
    }

    this.emitHud();
  }

  // ==================== PUBLIC ENTRYPOINTS ====================

  /** Starts a normal lobby match with Curnocopia dead center, random player spawn, and 30s wait. */
  startMatch(mapId: PlayableMapId, playerCount = 1): void {
    this.initMatchWorld(mapId, playerCount, false);
    this.running = true;
    this.lastTimestamp = performance.now();
    this.loop(this.lastTimestamp);
  }

  /** Starts immediate Debug sandbox mode on the selected map (no lobby wait or opening draft). */
  startDebug(mapId: PlayableMapId): void {
    this.initMatchWorld(mapId, 1, true);
    this.running = true;
    this.lastTimestamp = performance.now();
    this.loop(this.lastTimestamp);
  }

  /** Starts compact grassy Plains Slimiopedia practice arena with the selected slime. */
  startPractice(slimeKind: SlimeKind): void {
    this.resetCommonState();
    this.isPracticeMode = true;
    this.practiceSlimeKind = slimeKind;
    this.activeMapId = MapId.Plains;
    this.gameMode = GameMode.Normal;
    this.matchPhase = 'playing';
    this.lobbyWaitRemaining = 0;

    const map = createPracticeMap(slimeKind);
    this.applyGeneratedMap(map);
    this.running = true;
    this.lastTimestamp = performance.now();
    this.loop(this.lastTimestamp);
    this.emitHud();
  }

  /** Transitions from the 30s lobby wait into the 3-stage opening card draft. */
  beginOpeningDraft(): void {
    if (!this.running || this.isPracticeMode || this.matchPhase !== 'lobby_wait') return;
    this.lobbyWaitRemaining = 0;
    this.matchPhase = 'opening_draft';
    this.openingDraftStage = OpeningDraftStage.PickSlime;
    this.openingCards = drawOpeningSlimeChoices();
    this.input.clearHeldState();
    this.callbacks.onOpeningDraftReady(this.openingDraftStage, this.openingCards);
    this.emitHud();
  }

  /** Updates synced player count while sitting in lobby wait. */
  setLobbyState(playerCount: number, waitRemaining?: number): void {
    this.playerCount = Math.max(1, Math.min(GAME_CONFIG.lobbyMaxPlayers, playerCount));
    if (waitRemaining !== undefined && this.matchPhase === 'lobby_wait') {
      this.lobbyWaitRemaining = Math.max(0, waitRemaining);
    }
    this.emitHud();
  }

  /** Handles selection of a card in the 3-stage opening draft sequence. */
  selectOpeningCard(cardId: string): void {
    const card = this.openingCards.find((c) => c.id === cardId);
    if (!card) return;

    if (this.openingDraftStage === OpeningDraftStage.PickSlime) {
      // Spawn chosen friendly slime near the player at Size 1
      if (card.slimeKind) {
        this.spawnFriendlySlime(card.slimeKind, 1);
      }
      // Also adds +1 Wild Slime to the starting wave pool
      this.waveModifiers.push({
        id: `mod_${this.nextModId++}`,
        sourceName: `${card.title} (+1 Wild)`,
        delta: 1,
        remainingWaves: 1,
        targetWave: 1,
      });

      // Advance to Stage 2: Enemy Stat Cards
      this.openingDraftStage = OpeningDraftStage.PickEnemyStat;
      this.openingCards = getOpeningEnemyStatCards();
      this.callbacks.onOpeningDraftReady(this.openingDraftStage, this.openingCards);
      this.emitHud();
      return;
    }

    if (this.openingDraftStage === OpeningDraftStage.PickEnemyStat) {
      if (card.id === 'open_enemy_size') {
        this.enemyProbs.sizeBuffSteps += 1;
      } else if (card.id === 'open_enemy_speed') {
        this.enemyProbs.speedBuffSteps += 1;
      } else if (card.id === 'open_enemy_knockback') {
        this.enemyProbs.knockbackBuffSteps += 1;
      }

      // Advance to Stage 3: Player Buff Cards
      this.openingDraftStage = OpeningDraftStage.PickPlayerBuff;
      this.openingCards = getOpeningPlayerBuffCards();
      this.callbacks.onOpeningDraftReady(this.openingDraftStage, this.openingCards);
      this.emitHud();
      return;
    }

    if (this.openingDraftStage === OpeningDraftStage.PickPlayerBuff) {
      if (card.id === 'open_player_speed') {
        this.player.speedStatBonus += 1;
      } else if (card.id === 'open_decrease_stun') {
        this.player.stunReductionStacks += 1;
        this.friendlyStunReductionSeconds += 0.6;
      } else if (card.id === 'open_decrease_enemy_speed') {
        this.enemyProbs.speedBuffSteps -= 1;
      }

      // Complete Opening Draft -> Start Wave 1 with dramatic banner!
      this.openingDraftStage = OpeningDraftStage.None;
      this.openingCards = [];
      this.matchPhase = 'playing';
      this.callbacks.onOpeningDraftReady(OpeningDraftStage.None, []);

      this.waveNumber = 1;
      this.waveCountdown = GAME_CONFIG.waveIntervalSeconds;
      this.foodSpawnTimer = GAME_CONFIG.foodSpawnIntervalSeconds;
      this.wallSpawnTimer = GAME_CONFIG.wallSpawnIntervalSeconds;
      this.spawnWave(1, false);
      this.waveAnnouncement = 'PROTECT THE CURNOCOPIA!! THE SLIMES ARE HUNGRY';
      this.waveAnnouncementTimer = 5.0;
      this.emitHud();
    }
  }

  restart(): void {
    if (this.isPracticeMode && this.practiceSlimeKind) {
      this.startPractice(this.practiceSlimeKind);
      return;
    }
    this.initMatchWorld(this.activeMapId, this.playerCount, this.isDebug);
    if (!this.running) {
      this.running = true;
      this.lastTimestamp = performance.now();
      this.loop(this.lastTimestamp);
    }
  }

  stop(): void {
    this.running = false;
    this.isAiming = false;
    this.activeDraftChoices = null;
    this.pendingCompanionPick = null;
    this.openingDraftStage = OpeningDraftStage.None;
    this.openingCards = [];
    this.input.clearHeldState();
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  destroy(): void {
    this.destroyed = true;
    this.stop();
    window.removeEventListener('resize', this.handleResize);
    this.input.destroy();
  }

  // ==================== PUBLIC CONTROLS & MODE ====================

  setGameMode(mode: GameMode): void {
    this.gameMode = mode;
    this.emitHud();
  }

  toggleGameMode(): void {
    this.gameMode = this.gameMode === GameMode.Normal ? GameMode.Debug : GameMode.Normal;
    this.emitHud();
  }

  setPlayerCount(nextCount: number): void {
    this.playerCount = Math.max(1, Math.min(GAME_CONFIG.lobbyMaxPlayers, Math.floor(nextCount)));
    this.notify(
      `Lobby players set to ${this.playerCount}. Friendly pop: ${this.aliveFriendlyCount}/${this.playerCount}.`,
    );
    this.emitHud();
  }

  triggerBuffDraft(): void {
    if (!this.running || this.curnocopiaDepleted || this.pendingCompanionPick) return;
    this.isAiming = false;
    this.input.clearHeldState();
    const choices = drawMergedEventCards(3);
    this.activeDraftChoices = choices;
    this.callbacks.onBuffDraftReady(choices);
    this.emitHud();
  }

  triggerNextWaveNow(): void {
    if (!this.running || this.curnocopiaDepleted) return;
    this.advanceToNextWave(false);
    this.emitHud();
  }

  shrinkOneFriendlyForTest(): void {
    const friendly = this.slimes.find((s) => !s.isEnemy && !s.despawned);
    if (!friendly) {
      this.notify('No friendly slimes on the map to shrink.');
      this.emitHud();
      return;
    }
    this.applyFriendlySizeLoss(friendly, 1);
    this.emitHud();
  }

  spawnDebugItem(kind: ItemKind, sigilSlimeKind?: SlimeKind): void {
    const angle = Math.random() * Math.PI * 2;
    const dist = kind === ItemKind.Curnocopia ? 95 : 70 + Math.random() * 55;
    const x = Math.max(50, Math.min(this.worldWidth - 50, this.player.x + Math.cos(angle) * dist));
    const y = Math.max(50, Math.min(this.worldHeight - 50, this.player.y + Math.sin(angle) * dist));
    if (kind === ItemKind.Curnocopia && this.hasCurnocopia) {
      this.notify('Curnocopia is already on the map.');
      this.emitHud();
      return;
    }
    const item = new WorldItem(kind, x, y, sigilSlimeKind);
    this.items.push(item);
    this.notify(`Spawned ${item.displayName}.`);
    this.emitHud();
  }

  spawnDebugFriendly(kind: SlimeKind): void {
    const s = this.spawnFriendlySlime(kind);
    this.notify(`Spawned ${s.displayName}.`);
    this.emitHud();
  }

  spawnDebugEnemy(): void {
    const s = this.spawnWildSlime();
    this.notify(`Spawned ${s.displayName} [${s.personality}] M:${s.might} Spd:${s.speedStat}`);
    this.emitHud();
  }

  clearAllEntities(): void {
    this.player.carriedItem = null;
    this.player.carriedSlime = null;
    this.player.carriedBrenard = null;
    this.isAiming = false;
    this.items = [];
    this.slimes = [];
    this.wallBarrier = null;
    this.moatPuddle = null;
    this.fireballs = [];
    this.explosions = [];
    this.knockbackRings = [];
    this.stunPulses = [];
    this.notify('Cleared all entities.');
    this.emitHud();
  }

  // ==================== FIRE BELLE — FIREALL AUTO-EXPLOSION ====================

  private triggerFireallExplosion(
    fireBelle: Slime,
    chargeDuration: number,
    originX = this.player.x,
    originY = this.player.y,
    isMaxCharge = false,
  ): void {
    const maxRadius = getFireBelleExplosionRadiusPx(fireBelle.getImpactRadius(), chargeDuration);

    const ex = originX;
    const ey = originY;

    if (this.player.carriedSlime?.id === fireBelle.id) {
      this.player.carriedSlime = null;
      this.isAiming = false;
    }
    fireBelle.carried = false;
    fireBelle.x = ex;
    fireBelle.y = ey;
    fireBelle.fireBelleCharge = 0;
    fireBelle.pendingFireBelleCharge = 0;
    fireBelle.fireAnimTimer = 0.8;
    fireBelle.pickupCooldown = 0.65;
    fireBelle.deployed = true;

    const knockbackStrength = Math.max(
      fireBelle.getImpactPushVelocity(),
      GAME_CONFIG.fireBelleExplosionKnockback + fireBelle.knockbackBonus * 50,
    );
    this.explosions.push({
      id: `fireall_${this.nextExplosionId++}`,
      x: ex,
      y: ey,
      currentRadius: 12,
      maxRadius,
      formulaRadius: maxRadius / GAME_CONFIG.fireBelleFormulaPxScale,
      elapsed: 0,
      duration: GAME_CONFIG.fireBelleExplosionDuration,
      knockbackStrength,
      stunDuration: GAME_CONFIG.fireBelleExplosionStunDuration,
      hitIds: new Set<string>([fireBelle.id]),
    });
    this.spawnKnockbackRing(ex, ey, maxRadius, '#f97316', 0.6);

    // At max charge, explodes at the player and stuns EVERYTHING (friendly + enemy + player).
    // Otherwise triggers friendly Impact scaling with charge radius.
    this.triggerImpact(
      ex,
      ey,
      maxRadius,
      knockbackStrength,
      isMaxCharge ? 'neutral' : 'friendly',
      fireBelle.id,
      undefined,
      GAME_CONFIG.fireBelleExplosionStunDuration,
      isMaxCharge,
    );

    if (isMaxCharge) {
      this.player.applyStun(GAME_CONFIG.fireBelleExplosionStunDuration);
      this.notify(`FIREALL MAX! Stunned everything (${Math.round(maxRadius)}px)`);
    } else {
      this.notify(`FIREALL! Radius ${Math.round(maxRadius)}px`);
    }
  }

  /**
   * Team-separated Impact shockwave:
   * - 'friendly' (green): knocks back, stuns, and reduces Might of ENEMIES only.
   * - 'hostile' (red): knocks back, stuns, and reduces Might of FRIENDLIES only.
   * - 'neutral' (white): knocks back, stuns, and reduces Might of BOTH friendlies and enemies (Wall, Curnocopia, thrown Gray Slime).
   * Non-slime walls (ItemKind.Stone) take damage from any Impact (excluding their own landing).
   * Rock Fellow wall form and Puddlio puddle form are immune to Impact.
   */
  private triggerImpact(
    x: number,
    y: number,
    radius: number,
    strength: number,
    team: ImpactTeam,
    sourceSlimeId?: string,
    sourceItemId?: string,
    stunDuration = GAME_CONFIG.impactStunDuration,
    stunAllOnly = false,
  ): void {
    const ringColor =
      team === 'friendly'
        ? GAME_CONFIG.impactFriendlyColor
        : team === 'hostile'
          ? GAME_CONFIG.impactHostileColor
          : GAME_CONFIG.impactNeutralColor;
    this.spawnKnockbackRing(x, y, radius, ringColor, 0.5);

    const targets = [...this.slimes];
    for (const slime of targets) {
      // Rock Fellow (wall form) and Puddlio (puddle form) are immune to Impact.
      if (
        slime.carried ||
        slime.despawned ||
        slime.id === sourceSlimeId ||
        (!stunAllOnly && (slime.isWallForm || slime.isPuddleForm))
      ) {
        continue;
      }

      // Friendly impact skips friendlies; hostile impact skips enemies; neutral affects both.
      if (!stunAllOnly) {
        if (team === 'friendly' && !slime.isEnemy) continue;
        if (team === 'hostile' && slime.isEnemy) continue;
      }

      const dx = slime.x - x;
      const dy = slime.y - y;
      const dist = Math.hypot(dx, dy);
      const hitRadius = radius + (slime.hurtboxRadius ?? slime.radius);
      if (dist <= hitRadius) {
        const nx = dist > 0.001 ? dx / dist : 1;
        const ny = dist > 0.001 ? dy / dist : 0;
        slime.applyKnockback(nx * strength, ny * strength);
        slime.applyStun(stunDuration);
        if (!stunAllOnly) {
          if (slime.isEnemy) {
            this.applyEnemySizeLoss(slime, 1, 'Impact');
          } else {
            this.applyFriendlySizeLoss(slime, 1, 'Impact');
          }
        }
      }
    }

    // Damage non-slime walls (ItemKind.Stone) caught in the Impact area
    for (const item of this.items) {
      if (item.kind !== ItemKind.Stone || item.carried || item.consumed || item.id === sourceItemId) {
        continue;
      }
      const dist = Math.hypot(item.x - x, item.y - y);
      const hitRadius = radius + (item.hurtboxRadius ?? item.radius);
      if (dist <= hitRadius) {
        const broke = item.takeWallDamage(GAME_CONFIG.impactWallDamage);
        if (broke) {
          this.notify('A wall broke from Impact!');
        }
      }
    }
  }

  private spawnKnockbackRing(
    x: number,
    y: number,
    radius: number,
    color: string,
    duration = 0.42,
  ): void {
    this.knockbackRings.push({
      id: `kb_${this.nextKnockbackRingId++}`,
      x,
      y,
      radius: Math.max(16, radius),
      elapsed: 0,
      duration,
      color,
    });
  }

  // ==================== MERGED EVENT CARD APPLICATION (60 EVENTS) ====================

  applyMergedEventCard(cardId: string): void {
    const card = this.activeDraftChoices?.find((c) => c.id === cardId);
    this.activeDraftChoices = null;
    if (!card) {
      this.emitHud();
      return;
    }

    this.buffScore += card.score;
    this.applySingleEvent(card.up);
    this.applySingleEvent(card.down);
    this.notify(`Event: ${card.up.name} + ${card.down.name}`);
    this.emitHud();
  }

  /** Kept for compatibility if called directly with a merged card ID. */
  applyBuff(cardId: string): void {
    this.applyMergedEventCard(cardId);
  }

  private spawnItemNearPlayer(kind: ItemKind): void {
    const angle = Math.random() * Math.PI * 2;
    const dist = 54 + Math.random() * 44;
    const x = Math.max(48, Math.min(this.worldWidth - 48, this.player.x + Math.cos(angle) * dist));
    const y = Math.max(48, Math.min(this.worldHeight - 48, this.player.y + Math.sin(angle) * dist));
    this.items.push(new WorldItem(kind, x, y));
  }

  private spawnFoodNearCurnocopia(kind: ItemKind, count: number): void {
    const curno = this.getCurnocopiaPosition();
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = 62 + Math.random() * 58;
      const x = Math.max(48, Math.min(this.worldWidth - 48, curno.x + Math.cos(angle) * dist));
      const y = Math.max(48, Math.min(this.worldHeight - 48, curno.y + Math.sin(angle) * dist));
      this.items.push(new WorldItem(kind, x, y));
    }
  }

  private applySingleEvent(def: BuffDefinition): void {
    const nextWave = this.waveNumber + 1;
    const curnoPos = this.getCurnocopiaPosition();

    switch (def.id) {
      // ---------- COMMON UPS (15) ----------
      case 'common_up_friendly_reinforcement':
        this.spawnRandomFriendlySlime();
        break;
      case 'common_up_growing_friends':
        for (const s of this.slimes) {
          if (!s.isEnemy && !s.despawned) s.setMight(s.might + 1);
        }
        break;
      case 'common_up_reduced_variance':
        this.enemyProbs.sizeBuffSteps -= 1;
        break;
      case 'common_up_watermelon_delivery':
        this.spawnItemNearPlayer(ItemKind.Watermelon);
        break;
      case 'common_up_lime_delivery':
        this.spawnItemNearPlayer(ItemKind.Lime);
        break;
      case 'common_up_players_pace':
        this.player.speedStatBonus += 1;
        break;
      case 'common_up_curnocopia_recovery':
        this.curnocopiaHealth = Math.min(GAME_CONFIG.curnocopiaMaxHealth, this.curnocopiaHealth + 10);
        break;
      case 'common_up_quick_recovery':
        this.friendlyStunReductionSeconds += 1;
        break;
      case 'common_up_extra_padding':
        this.player.extraPaddingSeconds += 0.25;
        break;
      case 'common_up_slime_magnet':
        this.friendlyPickupRadiusMult += 0.2;
        break;
      case 'common_up_heavy_friends':
        this.nextFriendlyMightBonus += 1;
        break;
      case 'common_up_food_rush':
        this.spawnFoodNearCurnocopia(ItemKind.Watermelon, 2);
        break;
      case 'common_up_protective_instinct':
        this.protectiveInstinctActive = true;
        break;
      case 'common_up_second_wind':
        for (const s of this.slimes) {
          if (!s.isEnemy && !s.despawned) s.stunTimer = 0;
        }
        break;
      case 'common_up_lucky_find':
        this.spawnItemNearPlayer(Math.random() < 0.5 ? ItemKind.Watermelon : ItemKind.Lime);
        break;

      // ---------- COMMON DOWNS (15) ----------
      case 'common_down_gray_reinforcement':
        for (let i = 0; i < Math.max(1, this.waveNumber); i++) {
          this.spawnWildSlime();
        }
        break;
      case 'common_down_increased_variance':
        this.enemyProbs.sizeBuffSteps += 1;
        break;
      case 'common_down_disruption':
        this.player.speedStatBonus -= 1;
        break;
      case 'common_down_food_shortage': {
        let removed = 0;
        for (const item of this.items) {
          if (removed >= 2) break;
          if (item.kind === ItemKind.Watermelon && !item.carried && !item.consumed) {
            item.consumed = true;
            removed++;
          }
        }
        break;
      }
      case 'common_down_swift_threat':
        this.enemySpeedBonusNew += 1;
        break;
      case 'common_down_heavy_impact':
        this.enemyMightBonusNew += 1;
        break;
      case 'common_down_player_fatigue':
        this.player.stunBonusSeconds += 0.5;
        break;
      case 'common_down_lime_rain':
        this.spawnFoodNearCurnocopia(ItemKind.Lime, 2);
        break;
      case 'common_down_hungry_migration':
        this.enemyProbs.personalityWeights[EnemyPersonality.Hungry] += 25;
        break;
      case 'common_down_hostile_migration':
        this.enemyProbs.personalityWeights[EnemyPersonality.Hostile] += 25;
        break;
      case 'common_down_slippery_ground':
        this.player.slipperyTimer = Math.max(this.player.slipperyTimer, 10);
        break;
      case 'common_down_crowded_field':
        for (let i = 0; i < 3; i++) {
          const angle = Math.random() * Math.PI * 2;
          const dist = 135 + Math.random() * 65;
          const ax = Math.max(40, Math.min(this.worldWidth - 40, this.player.x + Math.cos(angle) * dist));
          const ay = Math.max(40, Math.min(this.worldHeight - 40, this.player.y + Math.sin(angle) * dist));
          this.spawnWildSlime({ x: ax, y: ay });
        }
        break;
      case 'common_down_heavy_atmosphere':
        this.friendlySpeedMultGlobal = Math.max(0.35, this.friendlySpeedMultGlobal * 0.8);
        break;
      case 'common_down_weakening_touch':
        this.weakeningTouchActive = true;
        break;
      case 'common_down_bad_timing':
        this.waveCountdown = Math.max(1, this.waveCountdown - 5);
        break;

      // ---------- UNCOMMON UPS (10) ----------
      case 'uncommon_up_choose_companion':
        this.pendingCompanionPick = { count: 1, sourceName: def.name };
        this.callbacks.onCompanionPickRequired(this.pendingCompanionPick);
        break;
      case 'uncommon_up_cowardly_migration':
        for (const s of this.slimes) {
          if (s.isEnemy && !s.despawned) s.personality = EnemyPersonality.Coward;
        }
        break;
      case 'uncommon_up_lazy_migration':
        for (const s of this.slimes) {
          if (s.isEnemy && !s.despawned) s.personality = EnemyPersonality.Lazy;
        }
        break;
      case 'uncommon_up_mass_celebration':
        this.player.knockUp(210);
        for (const s of this.slimes) {
          if (!s.carried && !s.despawned && !s.isWallForm && !s.isPuddleForm) s.knockUp(210);
        }
        for (const it of this.items) {
          if (!it.carried && !it.consumed) it.knockUp(190);
        }
        break;
      case 'uncommon_up_powerful_friends':
        for (const s of this.slimes) {
          if (!s.isEnemy && !s.despawned) s.setMight(s.might + 2);
        }
        break;
      case 'uncommon_up_slime_festival':
        this.spawnFoodNearCurnocopia(ItemKind.Watermelon, 3);
        this.spawnFoodNearCurnocopia(ItemKind.Lime, 3);
        break;
      case 'uncommon_up_emergency_formation':
        for (const s of this.slimes) {
          if (!s.isEnemy && !s.despawned && !s.carried) {
            const angle = Math.random() * Math.PI * 2;
            const dist = 56 + Math.random() * 44;
            s.x = Math.max(48, Math.min(this.worldWidth - 48, curnoPos.x + Math.cos(angle) * dist));
            s.y = Math.max(48, Math.min(this.worldHeight - 48, curnoPos.y + Math.sin(angle) * dist));
          }
        }
        break;
      case 'uncommon_up_second_army':
        this.spawnRandomFriendlySlime();
        this.spawnRandomFriendlySlime();
        break;
      case 'uncommon_up_rejuvenation':
        for (const s of this.slimes) {
          if (!s.isEnemy && !s.despawned) s.stunTimer = 0;
        }
        this.curnocopiaHealth = Math.min(GAME_CONFIG.curnocopiaMaxHealth, this.curnocopiaHealth + 25);
        break;
      case 'uncommon_up_lucky_bounce':
        for (const f of this.slimes) {
          if (f.isEnemy || f.despawned || f.carried) continue;
          f.knockUp(250);
          for (const e of this.slimes) {
            if (!e.isEnemy || e.despawned || e.carried) continue;
            const dx = e.x - f.x;
            const dy = e.y - f.y;
            const d = Math.hypot(dx, dy);
            if (d < 160 && d > 0.001) {
              e.applyKnockback((dx / d) * 320, (dy / d) * 320);
            }
          }
        }
        break;

      // ---------- UNCOMMON DOWNS (10) ----------
      case 'uncommon_down_hungry_migration':
        for (const s of this.slimes) {
          if (s.isEnemy && !s.despawned) s.personality = EnemyPersonality.Hungry;
        }
        break;
      case 'uncommon_down_hostile_migration':
        for (const s of this.slimes) {
          if (s.isEnemy && !s.despawned) s.personality = EnemyPersonality.Hostile;
        }
        break;
      case 'uncommon_down_increased_aggression':
        this.enemyJumpFrequencyMult *= 1.45;
        break;
      case 'uncommon_down_gray_evolution':
        this.enemyMightBonusNew += 2;
        break;
      case 'uncommon_down_unlucky_landing':
        this.player.applyStun(1.0);
        break;
      case 'uncommon_down_sudden_reinforcement':
        for (let i = 0; i < 5; i++) {
          const angle = Math.random() * Math.PI * 2;
          const dist = 130 + Math.random() * 75;
          const ax = Math.max(40, Math.min(this.worldWidth - 40, this.player.x + Math.cos(angle) * dist));
          const ay = Math.max(40, Math.min(this.worldHeight - 40, this.player.y + Math.sin(angle) * dist));
          this.spawnWildSlime({ x: ax, y: ay });
        }
        break;
      case 'uncommon_down_food_corruption':
        for (let i = 0; i < this.items.length; i++) {
          const it = this.items[i];
          if (it.kind === ItemKind.Watermelon && !it.carried && !it.consumed) {
            this.items[i] = new WorldItem(ItemKind.Lime, it.x, it.y);
          }
        }
        break;
      case 'uncommon_down_heavy_gravity':
        this.heavyGravityTimer = Math.max(this.heavyGravityTimer, 15);
        break;
      case 'uncommon_down_disorganized_defense':
        this.disorganizedDefenseTimer = Math.max(this.disorganizedDefenseTimer, 12);
        break;
      case 'uncommon_down_forced_migration': {
        const corners = [
          { x: 96, y: 96 },
          { x: this.worldWidth - 96, y: 96 },
          { x: 96, y: this.worldHeight - 96 },
          { x: this.worldWidth - 96, y: this.worldHeight - 96 },
        ];
        const corner = corners[Math.floor(Math.random() * corners.length)];
        for (const s of this.slimes) {
          if (!s.isEnemy && !s.despawned && !s.carried) {
            const dx = corner.x - s.x;
            const dy = corner.y - s.y;
            const d = Math.hypot(dx, dy);
            if (d > 1) s.applyKnockback((dx / d) * 440, (dy / d) * 440);
          }
        }
        break;
      }

      // ---------- RARE UPS (5) ----------
      case 'rare_up_slime_army':
        this.pendingCompanionPick = { count: 3, sourceName: def.name };
        this.callbacks.onCompanionPickRequired(this.pendingCompanionPick);
        break;
      case 'rare_up_curnocopia_miracle': {
        this.curnocopiaHealth = GAME_CONFIG.curnocopiaMaxHealth;
        const curno = this.items.find((i) => i.kind === ItemKind.Curnocopia);
        if (curno) curno.sizeScaleBonus += 0.25;
        break;
      }
      case 'rare_up_grand_celebration':
        this.player.knockUp(320);
        for (const s of this.slimes) {
          if (!s.carried && !s.despawned && !s.isWallForm && !s.isPuddleForm) {
            if (!s.isEnemy) s.setMight(s.might + 3);
            s.knockUp(320);
          }
        }
        for (const it of this.items) {
          if (!it.carried && !it.consumed) it.knockUp(280);
        }
        break;
      case 'rare_up_natures_blessing':
        for (const s of this.slimes) {
          if (!s.isEnemy && !s.despawned) s.setMight(s.might + 2);
        }
        this.spawnFoodItems(ItemKind.Watermelon, 10);
        break;
      case 'rare_up_time_reversal':
        for (const s of this.slimes) {
          if (!s.isEnemy && !s.despawned) s.setMight(Math.max(1, s.waveStartMight));
        }
        this.curnocopiaHealth = GAME_CONFIG.curnocopiaMaxHealth;
        break;

      // ---------- RARE DOWNS (5) ----------
      case 'rare_down_colossal_threat':
        this.spawnWildSlime({
          sizeOverride: 10,
          knockbackStatOverride: 10,
          isColossal: true,
        });
        break;
      case 'rare_down_gravity_collapse': {
        const pullY = this.worldHeight - 80;
        const pdy = pullY - this.player.y;
        this.player.y = Math.min(pullY, this.player.y + Math.max(0, pdy * 0.65));
        for (const s of this.slimes) {
          if (!s.despawned && !s.carried && !s.isWallForm) {
            s.y = Math.min(pullY, s.y + Math.max(0, (pullY - s.y) * 0.72));
          }
        }
        for (const it of this.items) {
          if (
            !it.carried &&
            !it.consumed &&
            it.kind !== ItemKind.Curnocopia &&
            it.kind !== ItemKind.Stone
          ) {
            it.y = Math.min(pullY, it.y + Math.max(0, (pullY - it.y) * 0.72));
          }
        }
        break;
      }
      case 'rare_down_overwhelming_horde':
        this.waveModifiers.push({
          id: `mod_${this.nextModId++}`,
          sourceName: def.name,
          delta: 10,
          sizeBonus: 2,
          remainingWaves: 1,
          targetWave: nextWave,
        });
        break;
      case 'rare_down_natural_disaster':
        for (const s of [...this.slimes]) {
          if (!s.isEnemy && !s.despawned) {
            this.applyFriendlySizeLoss(s, 2, 'Natural Disaster');
          }
        }
        if (!this.isPracticeMode) {
          this.curnocopiaHealth = Math.max(0, this.curnocopiaHealth - 30);
          if (this.curnocopiaHealth === 0) {
            this.curnocopiaDepleted = true;
            this.notify('The Curnocopia was depleted! Click Restart to play again.');
          }
        }
        break;
      case 'rare_down_world_of_giants':
        this.enemyMinMightNew = Math.max(this.enemyMinMightNew, 5);
        break;
    }
  }

  confirmCompanionPicks(kinds: SlimeKind[]): void {
    const req = this.pendingCompanionPick;
    this.pendingCompanionPick = null;
    if (req && kinds.length > 0) {
      const names: string[] = [];
      for (const kind of kinds.slice(0, req.count)) {
        const slime = this.spawnFriendlySlime(kind);
        names.push(slime.displayName);
      }
      this.notify(`${req.sourceName}: Spawned ${names.join(', ')}.`);
    }
    this.emitHud();
  }

  // ==================== SPAWNING HELPERS ====================

  private findSafeSpawnPosition(margin = 70): Vec2 {
    const curnoPos = this.getCurnocopiaPosition();
    const minPlayerDistSq = GAME_CONFIG.spawnClearanceFromPlayer ** 2;
    const minFriendlyDistSq = GAME_CONFIG.spawnClearanceFromFriendly ** 2;
    const minCurnoDistSq = GAME_CONFIG.spawnClearanceFromCurnocopia ** 2;

    for (let attempt = 0; attempt < 60; attempt++) {
      const x = margin + Math.random() * (this.worldWidth - margin * 2);
      const y = margin + Math.random() * (this.worldHeight - margin * 2);

      if ((x - this.player.x) ** 2 + (y - this.player.y) ** 2 < minPlayerDistSq) continue;
      if (this.hasCurnocopia && (x - curnoPos.x) ** 2 + (y - curnoPos.y) ** 2 < minCurnoDistSq) continue;

      let blocked = false;
      for (const s of this.slimes) {
        if (s.despawned || s.carried) continue;
        if (!s.isEnemy && (x - s.x) ** 2 + (y - s.y) ** 2 < minFriendlyDistSq) {
          blocked = true;
          break;
        }
      }
      if (!blocked) return { x, y };
    }

    return findRandomLandPosition(this.terrain, { margin, avoid: [curnoPos], minAvoidDist: 160 });
  }

  private spawnWildSlime(opts?: {
    x?: number;
    y?: number;
    sizeOverride?: number;
    speedStatOverride?: number;
    knockbackStatOverride?: number;
    isElite?: boolean;
    isColossal?: boolean;
    waveSizeBonus?: number;
  }): Slime {
    const pos =
      opts?.x !== undefined && opts?.y !== undefined
        ? { x: opts.x, y: opts.y }
        : this.findSafeSpawnPosition();

    const personality = rollEnemyPersonality(this.enemyProbs);
    const rolledMight =
      opts?.sizeOverride ??
      rollEnemyStat(GAME_CONFIG.enemyBaseSize, this.enemyProbs.sizeBuffSteps) + this.enemyMightBonusNew;
    const rolledSpeed =
      opts?.speedStatOverride ??
      rollEnemyStat(GAME_CONFIG.enemyBaseSpeedStat, this.enemyProbs.speedBuffSteps) + this.enemySpeedBonusNew;
    const rolledKb =
      opts?.knockbackStatOverride ??
      rollEnemyStat(GAME_CONFIG.enemyBaseKnockbackStat, this.enemyProbs.knockbackBuffSteps) +
        this.enemyKnockbackBonusNew;

    const totalMight = Math.min(
      GAME_CONFIG.maxMight,
      Math.max(this.enemyMinMightNew, rolledMight + (opts?.waveSizeBonus ?? 0)),
    );

    const slime = new Slime(SlimeKind.Gray, pos.x, pos.y, {
      initiallyDeployed: true,
      sizeOverride: totalMight,
      speedStatOverride: rolledSpeed,
      knockbackStatOverride: rolledKb,
      personality,
      isElite: opts?.isElite,
      isColossal: opts?.isColossal,
    });
    this.slimes.push(slime);
    return slime;
  }

  private spawnFriendlySlime(kind: SlimeKind, sizeOverride?: number): Slime {
    const angle = Math.random() * Math.PI * 2;
    const dist = 68 + Math.random() * 34;
    const x = Math.max(48, Math.min(this.worldWidth - 48, this.player.x + Math.cos(angle) * dist));
    const y = Math.max(48, Math.min(this.worldHeight - 48, this.player.y + Math.sin(angle) * dist));
    const baseMight = sizeOverride ?? 1;
    const finalMight = baseMight + this.nextFriendlyMightBonus;
    this.nextFriendlyMightBonus = 0;
    const slime = new Slime(kind, x, y, {
      initiallyDeployed: kind === SlimeKind.CiceroIV,
      sizeOverride: finalMight,
      speedBonus: this.friendlySpeedBonusGlobal,
      knockbackBonus: this.friendlyKnockbackBonusGlobal,
    });
    this.slimes.push(slime);
    return slime;
  }

  private spawnRandomFriendlySlime(): Slime {
    const kind = FRIENDLY_SLIME_KINDS[Math.floor(Math.random() * FRIENDLY_SLIME_KINDS.length)];
    return this.spawnFriendlySlime(kind);
  }

  private spawnFoodItems(kind: ItemKind, count: number): void {
    for (let i = 0; i < count; i++) {
      const pos = findRandomLandPosition(this.terrain, { margin: 72 });
      this.items.push(new WorldItem(kind, pos.x, pos.y));
    }
  }

  private spawnConstructionWall(): void {
    const pos = findRandomLandPosition(this.terrain, {
      margin: 82,
      avoid: [this.getCurnocopiaPosition()],
      minAvoidDist: 96,
    });
    this.items.push(new WorldItem(ItemKind.Stone, pos.x, pos.y));
  }

  private spawnWave(waveNum: number, offerBuffDraft: boolean): void {
    const calc = calculateFinalWaveSpawn(waveNum, this.waveModifiers);
    this.waveModifiers = consumeWaveModifiers(waveNum, this.waveModifiers);

    for (let i = 0; i < calc.finalCount; i++) {
      this.spawnWildSlime({ waveSizeBonus: calc.sizeBonus });
    }

    this.waveAnnouncement =
      calc.finalCount === 0
        ? `WAVE ${waveNum} — No Gray Slimes spawned!`
        : `WAVE ${waveNum} — ${calc.finalCount} Gray Slimes${calc.sizeBonus > 0 ? ` (+${calc.sizeBonus} Might)` : ''}`;
    this.waveAnnouncementTimer = GAME_CONFIG.waveAnnouncementDuration;

    if (offerBuffDraft && !this.curnocopiaDepleted) {
      this.triggerBuffDraft();
    }
  }

  private advanceToNextWave(offerBuffDraft: boolean): void {
    // Snapshot Might at start of wave for Time Reversal event
    for (const s of this.slimes) {
      if (!s.isEnemy && !s.despawned) {
        s.waveStartMight = s.might;
      }
    }
    this.waveNumber += 1;
    this.waveCountdown = GAME_CONFIG.waveIntervalSeconds;
    this.spawnWave(this.waveNumber, offerBuffDraft);
  }

  // ==================== SIZE LOSS (ENEMY BUMP OR LIME) ====================

  private applyFriendlySizeLoss(slime: Slime, amount: number, sourceLabel = 'Enemy'): void {
    const outcome = evaluateFriendlySizeReduction(slime.size, amount, {
      playerCount: this.playerCount,
      friendlyCount: this.aliveFriendlyCount,
      naturalResilienceActive: this.naturalResilienceTimer > 0,
    });

    switch (outcome.type) {
      case 'blocked_resilience':
        this.notify(`Natural Resilience protected ${slime.displayName}!`);
        break;
      case 'shrunk':
        slime.setSize(outcome.newSize);
        slime.hurtFlashTimer = 0.45;
        this.notify(`${slime.displayName} shrank from ${sourceLabel} (S:${slime.size}).`);
        break;
      case 'protected': {
        slime.setSize(1);
        slime.hurtFlashTimer = outcome.stunDuration;
        const stun = Math.max(0.5, outcome.stunDuration - this.friendlyStunReductionSeconds);
        slime.applyStun(stun);
        this.notify(
          `${slime.displayName} protected (${this.aliveFriendlyCount}/${this.playerCount}) — Size 1 & stunned ${stun.toFixed(1)}s`,
        );
        break;
      }
      case 'despawn':
        slime.despawned = true;
        if (this.player.carriedSlime?.id === slime.id) {
          this.player.carriedSlime = null;
          if (!this.player.isCarrying) this.isAiming = false;
        }
        if (this.player.carriedBrenard?.id === slime.id) {
          this.player.carriedBrenard = null;
          if (!this.player.isCarrying) this.isAiming = false;
        }
        this.slimes = this.slimes.filter((s) => !s.despawned);
        this.notify(`${slime.displayName} reached Size 0 and despawned!`);
        break;
    }
  }

  private applyEnemySizeLoss(slime: Slime, amount: number, sourceLabel = 'Lime'): void {
    const next = slime.size - amount;
    if (next <= 0) {
      slime.despawned = true;
      this.slimes = this.slimes.filter((s) => !s.despawned);
      this.notify(`${slime.displayName} shrank to Size 0 and despawned!`);
    } else {
      slime.setSize(next);
      slime.hurtFlashTimer = 0.45;
      this.notify(`${slime.displayName} shrank from ${sourceLabel} (S:${slime.size}).`);
    }
  }

  // ==================== INPUT & AIMING ====================

  private handleResize = (): void => {
    const parent = this.canvas.parentElement;
    this.cssWidth = parent ? parent.clientWidth : window.innerWidth;
    this.cssHeight = parent ? parent.clientHeight : window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.canvas.width = Math.max(1, Math.round(this.cssWidth * this.dpr));
    this.canvas.height = Math.max(1, Math.round(this.cssHeight * this.dpr));
    this.camera.resize(this.cssWidth, this.cssHeight);
    if (this.player) {
      this.camera.centerOn(this.player.x, this.player.y);
    }
  };

  private notify(message: string): void {
    this.statusMessage = message;
    this.statusTimer = 3.2;
  }

  private findClosestPickable(): { item?: WorldItem; slime?: Slime; dist: number; label: string } | null {
    if (this.player.hasPrimaryCargo || this.player.isStunned) return null;

    const basePickupRadius = this.player.getPickupRadius();
    let bestEdgeDist = Infinity;
    let bestItem: WorldItem | undefined;
    let bestSlime: Slime | undefined;

    for (const slime of this.slimes) {
      if (!slime.canBePickedUp()) continue;
      if (slime.kind === SlimeKind.Flying && this.player.isHoldingBrenard) continue;
      const targetRadius = slime.isPuddleForm
        ? Math.max(slime.radius, slime.puddlioPuddleRadius * 0.55)
        : slime.radius;
      const pickupRange =
        basePickupRadius * (slime.isEnemy ? 1 : this.friendlyPickupRadiusMult);
      const centerDist = Math.hypot(slime.x - this.player.x, slime.y - this.player.y);
      const edgeDist = centerDist - targetRadius;
      if (edgeDist <= pickupRange && edgeDist < bestEdgeDist) {
        bestEdgeDist = edgeDist;
        bestSlime = slime;
        bestItem = undefined;
      }
    }

    for (const item of this.items) {
      if (!item.canBePickedUp()) continue;
      const centerDist = Math.hypot(item.x - this.player.x, item.y - this.player.y);
      const edgeDist = centerDist - item.radius;
      if (edgeDist <= basePickupRadius && edgeDist < bestEdgeDist) {
        bestEdgeDist = edgeDist;
        bestItem = item;
        bestSlime = undefined;
      }
    }

    if (bestSlime) return { slime: bestSlime, dist: bestEdgeDist, label: bestSlime.displayName };
    if (bestItem) return { item: bestItem, dist: bestEdgeDist, label: bestItem.displayName };
    return null;
  }

  private handlePickUp(): void {
    if (!this.running || this.isPaused || this.player.hasPrimaryCargo) return;
    const candidate = this.findClosestPickable();
    if (!candidate) return;

    if (candidate.slime) {
      const s = candidate.slime;
      s.isWallForm = false;
      s.isPuddleForm = false;
      s.summonDropTimer = 0;
      s.isJumpingFromAI = false;
      if (s.isFireBelle) {
        s.fireBelleCharge = 0;
      }
      if (!this.player.pickUpSlime(s)) return;
      if (s.isEnemy) {
        this.player.enemyHoldTimer = GAME_CONFIG.enemyHoldMaxSeconds;
        this.notify(`Holding ${s.displayName}! Throw in ${GAME_CONFIG.enemyHoldMaxSeconds.toFixed(0)}s or get stunned!`);
      } else if (s.kind === SlimeKind.CiceroIV) {
        this.player.enemyHoldTimer = 0;
        this.triggerImpact(
          this.player.x,
          this.player.y,
          s.getImpactRadius(),
          s.getImpactPushVelocity(),
          'friendly',
          s.id,
        );
        this.notify('Julius IV pickup Impact!');
      } else if (s.kind === SlimeKind.Flying) {
        this.notify('Holding Brenard — faster & ignoring collisions! You can carry 1 item/slime too.');
      } else if (s.isFireBelle) {
        this.player.enemyHoldTimer = 0;
        this.notify(`Charging Fireall (0/${s.fireBelleMaxCharge.toFixed(0)}s) — put down to explode!`);
      } else {
        this.player.enemyHoldTimer = 0;
        this.notify(`Picked up ${s.displayName}.`);
      }
    } else if (candidate.item) {
      candidate.item.summonDropTimer = 0;
      this.player.enemyHoldTimer = 0;
      if (!this.player.pickUpItem(candidate.item)) return;
      this.notify(`Picked up ${candidate.item.displayName}.`);
    }
    this.emitHud();
  }

  private handleToggleDesktopAim(): void {
    if (!this.running || this.isPaused || !this.player.isCarrying) {
      this.isAiming = false;
      return;
    }
    if (this.isAiming) {
      this.isAiming = false;
    } else {
      this.isAiming = true;
      this.aimMode = 'desktop';
      if (this.input.hasMousePosition) {
        this.updateDesktopAimOffset(this.input.mouseScreen.x, this.input.mouseScreen.y);
      } else {
        this.aimOffset = { x: 96, y: 0 };
      }
    }
    this.emitHud();
  }

  private updateDesktopAimOffset(screenX: number, screenY: number): void {
    const worldPt = this.camera.screenToWorld(screenX, screenY);
    const dx = worldPt.x - this.player.x;
    const dy = worldPt.y - this.player.y;
    const dist = Math.hypot(dx, dy);
    const maxDist = this.player.maxAimDistance;
    if (dist > maxDist && dist > 0.001) {
      this.aimOffset.x = (dx / dist) * maxDist;
      this.aimOffset.y = (dy / dist) * maxDist;
    } else {
      this.aimOffset.x = dx;
      this.aimOffset.y = dy;
    }
  }

  private handleConfirmDesktopDrop(screenX: number, screenY: number): void {
    if (!this.running || this.isPaused || !this.isAiming || !this.player.isCarrying) return;
    this.updateDesktopAimOffset(screenX, screenY);
    this.executeDropAtAim();
  }

  private handleStartMobileAim(): void {
    if (!this.running || this.isPaused || !this.player.isCarrying) return;
    this.isAiming = true;
    this.aimMode = 'mobile';
    this.aimOffset = { x: 0, y: 0 };
    this.emitHud();
  }

  private handleUpdateMobileAim(nx: number, ny: number): void {
    if (!this.isAiming || this.aimMode !== 'mobile') return;
    const maxDist = this.player.maxAimDistance;
    const len = Math.hypot(nx, ny);
    const clampedLen = Math.min(1, len);
    if (len > 0.001) {
      this.aimOffset.x = (nx / len) * clampedLen * maxDist;
      this.aimOffset.y = (ny / len) * clampedLen * maxDist;
    } else {
      this.aimOffset.x = 0;
      this.aimOffset.y = 0;
    }
  }

  private handleReleaseMobileAim(): void {
    if (!this.running || this.isPaused || !this.isAiming || this.aimMode !== 'mobile') return;
    if (this.player.isCarrying) {
      this.executeDropAtAim();
    } else {
      this.isAiming = false;
    }
  }

  private cancelAim(): void {
    if (!this.isAiming) return;
    this.isAiming = false;
    this.emitHud();
  }

  private getClampedAimWorldPos(): Vec2 {
    const rawX = this.player.x + this.aimOffset.x;
    const rawY = this.player.y + this.aimOffset.y;
    const margin = 16;
    return {
      x: Math.max(margin, Math.min(this.worldWidth - margin, rawX)),
      y: Math.max(margin, Math.min(this.worldHeight - margin, rawY)),
    };
  }

  private executeDropAtAim(): void {
    const target = this.getClampedAimWorldPos();
    const released = this.player.releaseCarriedTo(target.x, target.y);
    this.isAiming = false;

    if (released.slime && released.slime.isPinkyBouncing) {
      this.notify('Threw Pinky projectile!');
    }
    this.emitHud();
  }

  private getBehaviorContext(): SlimeBehaviorContext {
    const gravityMult = this.heavyGravityTimer > 0 ? 0.7 : 1;
    return {
      player: this.player,
      slimes: this.slimes,
      curnocopiaPos: this.getCurnocopiaPosition(),
      protectiveInstinctActive: this.protectiveInstinctActive,
      disorganizedTimer: this.disorganizedDefenseTimer,
      friendlySpeedMult: this.friendlySpeedMultGlobal * gravityMult,
      setWallBarrier: (x, y, sourceSlimeId, radius) => {
        this.wallBarrier = {
          id: 'wall_barrier_active',
          x: Math.max(radius, Math.min(this.worldWidth - radius, x)),
          y: Math.max(radius, Math.min(this.worldHeight - radius, y)),
          radius,
          hurtboxRadius: radius + 4,
          sourceSlimeId,
        };
      },
      setMoatPuddle: (x, y, sourceSlimeId) => {
        const src = this.slimes.find((s) => s.id === sourceSlimeId);
        const r = src ? src.puddlioPuddleRadius : GAME_CONFIG.moatPuddleRadius;
        this.moatPuddle = {
          id: 'moat_puddle_active',
          x: Math.max(r * 0.5, Math.min(this.worldWidth - r * 0.5, x)),
          y: Math.max(r * 0.5, Math.min(this.worldHeight - r * 0.5, y)),
          radius: r,
          hurtboxRadius: r,
          sourceSlimeId,
        };
      },
      spawnFireball: (projectile) => {
        this.fireballs.push(projectile);
      },
      triggerImpact: (x, y, radius, strength, team, sourceSlimeId) => {
        this.triggerImpact(x, y, radius, strength, team, sourceSlimeId);
      },
      notify: (msg) => this.notify(msg),
    };
  }

  private getCurnocopiaPosition(): Vec2 {
    if (this.player.isHoldingCurnocopia) {
      return { x: this.player.x, y: this.player.y };
    }
    const curno = this.items.find((i) => i.kind === ItemKind.Curnocopia);
    if (curno) {
      return { x: curno.x, y: curno.y };
    }
    return { x: this.player.x, y: this.player.y };
  }

  private handleItemLanded(item: WorldItem): void {
    if (item.kind === ItemKind.Sigil && item.sigilSlimeKind && !item.consumed) {
      item.consumed = true;
      const summoned = new Slime(item.sigilSlimeKind, item.x, item.y, {
        initiallyDeployed: false,
        speedBonus: this.friendlySpeedBonusGlobal,
        knockbackBonus: this.friendlyKnockbackBonusGlobal,
      });
      this.slimes.push(summoned);
      this.notify(`Summoned ${summoned.displayName}! Pick it up and drop it to activate.`);
    } else if (item.kind === ItemKind.Curnocopia) {
      this.triggerImpact(
        item.x,
        item.y,
        item.getImpactRadius(),
        GAME_CONFIG.curnocopiaImpactPushDistance * GAME_CONFIG.slimeKnockbackDamping,
        'neutral',
        undefined,
        item.id,
      );
      this.notify('Curnocopia neutral impact!');
    } else if (item.kind === ItemKind.Stone) {
      this.triggerImpact(
        item.x,
        item.y,
        item.getImpactRadius(),
        GAME_CONFIG.stoneImpactPushDistance * GAME_CONFIG.slimeKnockbackDamping,
        'neutral',
        undefined,
        item.id,
      );
      this.notify('Wall neutral impact!');
    }
  }

  // ==================== MAIN GAME LOOP ====================

  private loop = (timestamp: number): void => {
    if (!this.running || this.destroyed) return;
    const rawDt = (timestamp - this.lastTimestamp) / 1000;
    this.lastTimestamp = timestamp;
    const dt = Math.min(0.05, Math.max(0.0001, rawDt));

    if (!this.isPaused) {
      this.elapsedTime += dt;
      this.update(dt);
    }
    this.render();

    this.rafId = requestAnimationFrame(this.loop);
  };

  private update(dt: number): void {
    if (this.rapidGrowthTimer > 0) this.rapidGrowthTimer = Math.max(0, this.rapidGrowthTimer - dt);
    if (this.naturalResilienceTimer > 0) this.naturalResilienceTimer = Math.max(0, this.naturalResilienceTimer - dt);
    if (this.acceleratedEvolutionTimer > 0) {
      this.acceleratedEvolutionTimer = Math.max(0, this.acceleratedEvolutionTimer - dt);
    }
    if (this.heavyGravityTimer > 0) {
      this.heavyGravityTimer = Math.max(0, this.heavyGravityTimer - dt);
    }
    if (this.disorganizedDefenseTimer > 0) {
      this.disorganizedDefenseTimer = Math.max(0, this.disorganizedDefenseTimer - dt);
    }
    this.player.globalSpeedMult = this.heavyGravityTimer > 0 ? 0.7 : 1;

    if (this.statusTimer > 0) {
      this.statusTimer = Math.max(0, this.statusTimer - dt);
      if (this.statusTimer === 0) this.statusMessage = null;
    }

    if (this.waveAnnouncementTimer > 0) {
      this.waveAnnouncementTimer = Math.max(0, this.waveAnnouncementTimer - dt);
      if (this.waveAnnouncementTimer === 0) this.waveAnnouncement = null;
    }

    // Lobby wait countdown -> Opening Draft
    if (this.matchPhase === 'lobby_wait') {
      this.lobbyWaitRemaining = Math.max(0, this.lobbyWaitRemaining - dt);
      if (this.lobbyWaitRemaining <= 0) {
        this.beginOpeningDraft();
        return;
      }
    }

    // Active match waves and timed Food (10s) & Wall (20s) spawns
    if (this.matchPhase === 'playing' && !this.isPracticeMode) {
      if (!this.isDebug) {
        this.waveCountdown -= dt;
        if (this.waveCountdown <= 0) {
          this.advanceToNextWave(this.waveNumber >= 1);
        }

        // Food (Watermelon or Lime, 50/50) every ~10 seconds
        this.foodSpawnTimer -= dt;
        if (this.foodSpawnTimer <= 0) {
          this.foodSpawnTimer = GAME_CONFIG.foodSpawnIntervalSeconds;
          if (this.nextFoodSpawnReduction > 0) {
            this.nextFoodSpawnReduction = Math.max(0, this.nextFoodSpawnReduction - 1);
          } else {
            const foodKind = Math.random() < 0.5 ? ItemKind.Watermelon : ItemKind.Lime;
            this.spawnFoodItems(foodKind, 1);
          }
        }

        // Construction Wall (Stone block) every 20 seconds
        this.wallSpawnTimer -= dt;
        if (this.wallSpawnTimer <= 0) {
          this.wallSpawnTimer = GAME_CONFIG.wallSpawnIntervalSeconds;
          this.spawnConstructionWall();
        }
      }
    }

    // Carried slime timers: Fire Belle charge, Brenard flight timer, Enemy 2s struggle timer
    const heldSlime = this.player.carriedSlime;
    if (heldSlime && heldSlime.isFireBelle) {
      const maxCharge = getFireBelleMaxCharge(heldSlime.might);
      heldSlime.fireBelleCharge = Math.min(maxCharge, heldSlime.fireBelleCharge + dt);
      if (heldSlime.fireBelleCharge >= maxCharge) {
        this.triggerFireallExplosion(heldSlime, maxCharge, this.player.x, this.player.y, true);
      }
    }
    if (heldSlime && heldSlime.isEnemy) {
      this.player.enemyHoldTimer = Math.max(0, this.player.enemyHoldTimer - dt);
      if (this.player.enemyHoldTimer <= 0) {
        heldSlime.skipNextLandingImpact = true;
        this.player.releaseCarriedTo(this.player.x, this.player.y);
        this.isAiming = false;
        this.player.applyStun();
        this.notify('Gray Slime broke free! You got stunned.');
      }
    } else {
      this.player.enemyHoldTimer = 0;
    }

    // Update expanding Fireall explosion rings
    for (const exp of this.explosions) {
      exp.elapsed += dt;
      const t = Math.min(1, exp.elapsed / exp.duration);
      const eased = 1 - Math.pow(1 - t, 3);
      exp.currentRadius = Math.max(12, exp.maxRadius * eased);
    }

    if (this.isAiming && !this.player.isCarrying) {
      this.isAiming = false;
    }
    if (this.isAiming && this.aimMode === 'desktop' && this.input.hasMousePosition) {
      this.updateDesktopAimOffset(this.input.mouseScreen.x, this.input.mouseScreen.y);
    }

    const collisionWorld = {
      terrain: this.terrain,
      player: this.player,
      slimes: this.slimes,
      items: this.items,
      wallBarrier: this.wallBarrier,
      moatPuddle: this.moatPuddle,
      fireballs: this.fireballs,
      explosions: this.explosions,
      friendlyGrowthMult: this.rapidGrowthTimer > 0 ? 2 : 1,
      enemyGrowthMult: this.acceleratedEvolutionTimer > 0 ? 2 : 1,
      onReaction: () => {
        // Reactions temporarily removed
      },
      onFireballDetonate: (x: number, y: number, stunRadius: number) => {
        this.stunPulses.push({
          x,
          y,
          radius: stunRadius,
          remaining: GAME_CONFIG.stunPulseVisualDuration,
          duration: GAME_CONFIG.stunPulseVisualDuration,
          label: 'STUN AoE',
        });
      },
      onForcedDropCurnocopia: () => {
        this.isAiming = false;
        this.notify('Gray Slime bumped you — dropped the Curnocopia!');
      },
      onCurnocopiaHit: () => {
        if (this.isPracticeMode) return;
        const dmg = this.currentCurnocopiaDamagePerHit;
        if (dmg <= 0) return;
        this.curnocopiaHealth = Math.max(0, this.curnocopiaHealth - dmg);
        if (this.curnocopiaHealth === 0) {
          this.curnocopiaDepleted = true;
          this.notify('The Curnocopia was depleted! Click Restart to play again.');
        }
      },
      onCurnocopiaHealed: (item: WorldItem, amount: number) => {
        this.curnocopiaHealth = Math.min(
          GAME_CONFIG.curnocopiaMaxHealth,
          this.curnocopiaHealth + amount,
        );
        this.notify(
          `${item.displayName} healed Curnocopia +${amount} HP (${this.curnocopiaHealth}/${GAME_CONFIG.curnocopiaMaxHealth})!`,
        );
      },
      onFriendlySlimeShrunkByEnemy: (friendly: Slime) => {
        if (this.weakeningTouchActive) {
          this.applyFriendlySizeLoss(friendly, 1, 'Gray Slime');
        }
      },
      onSlimeShrunkByLime: (slime: Slime) => {
        const shrink = Math.abs(GAME_CONFIG.limeSizeDelta);
        if (slime.isEnemy) {
          this.applyEnemySizeLoss(slime, shrink);
        } else {
          this.applyFriendlySizeLoss(slime, shrink, 'Lime');
        }
      },
      onSlimeGrown: (slime: Slime, item: WorldItem, deltaRadius: number) => {
        if (deltaRadius > 0.05) {
          this.notify(`${slime.displayName} ate ${item.displayName}! Might: ${slime.might}`);
        } else {
          this.notify(`${slime.displayName} is already at max Might (${slime.maxMight})!`);
        }
      },
      onKnockback: (x: number, y: number, radius: number, color: string) => {
        this.spawnKnockbackRing(x, y, radius, color);
      },
      onImpact: (
        x: number,
        y: number,
        radius: number,
        strength: number,
        team: ImpactTeam,
        sourceSlimeId?: string,
        sourceItemId?: string,
      ) => {
        this.triggerImpact(x, y, radius, strength, team, sourceSlimeId, sourceItemId);
      },
    };
    this.collision.applyEnvironmentModifiers(collisionWorld);

    // Player movement
    let move = this.input.getDirectionalMove();
    if (move.x === 0 && move.y === 0 && this.input.isPointerMoveActive()) {
      const targetWorld = this.camera.screenToWorld(
        this.input.mouseScreen.x,
        this.input.mouseScreen.y,
      );
      const dx = targetWorld.x - this.player.x;
      const dy = targetWorld.y - this.player.y;
      const dist = Math.hypot(dx, dy);
      if (dist > GAME_CONFIG.pointerMoveStopDist) {
        move = { x: dx / dist, y: dy / dist };
      }
    }
    this.player.update(dt, move.x, move.y);

    // Enemy AI
    const avoidanceObstacles: CircleBody[] = this.items.filter((i) => i.blocksMovement);
    updateEnemyAI({
      dt,
      slimes: this.slimes,
      player: this.player,
      items: this.items,
      curnocopiaPos: this.getCurnocopiaPosition(),
      solidObstacles: avoidanceObstacles,
      hungryMigrationActive: this.hungryMigrationActive,
      jumpFrequencyMult: this.enemyJumpFrequencyMult,
      worldWidth: this.worldWidth,
      worldHeight: this.worldHeight,
    });
    if (this.heavyGravityTimer > 0) {
      for (const s of this.slimes) {
        if (s.isEnemy && !s.despawned) {
          s.speedMultiplier *= 0.7;
        }
      }
    }

    // Friendly slime behaviors
    const behaviorCtx = this.getBehaviorContext();
    for (const slime of this.slimes) {
      updateFriendlySlime(dt, slime, behaviorCtx);
    }

    // Integrate slime motion & check deploy / jump / landing triggers
    for (const slime of [...this.slimes]) {
      if (slime.despawned) continue;
      const landed = slime.updateMotion(dt);

      // Brenard timer reached zero while carried -> drop Brenard & stun player (keep extra cargo if any)
      if (
        slime.kind === SlimeKind.Flying &&
        this.player.carriedBrenard?.id === slime.id &&
        slime.brenardTimer <= 0
      ) {
        this.player.releaseBrenardAtFeet();
        if (!this.player.isCarrying) this.isAiming = false;
        this.player.applyStun();
        this.notify('Brenard ran out of flight! You dropped him and got stunned.');
        continue;
      }

      // Enemy autonomous jump landing triggers hostile (red) Impact
      if (slime.landedFromJump && !slime.despawned) {
        this.triggerImpact(
          slime.x,
          slime.y,
          slime.getImpactRadius(),
          slime.getImpactPushVelocity(),
          'hostile',
          slime.id,
        );
      }

      if (landed) {
        const skipImpact = slime.skipNextLandingImpact;
        slime.skipNextLandingImpact = false;
        if (slime.isFireBelle && slime.pendingFireBelleCharge > 0) {
          const charge = slime.pendingFireBelleCharge;
          slime.pendingFireBelleCharge = 0;
          this.triggerFireallExplosion(slime, charge, slime.x, slime.y);
        } else {
          onSlimeDeploy(slime, behaviorCtx);
          // Throwing a Gray Slime ALWAYS triggers a NEUTRAL (white) Impact on landing.
          // Friendly slimes trigger friendly (green) Impact at Might > 1, except Puddlio puddle form.
          // Both Rock Fellow near & far throws trigger Impact.
          if (
            !skipImpact &&
            !slime.isPuddleForm &&
            (slime.isEnemy || slime.might > 1) &&
            !slime.despawned
          ) {
            this.triggerImpact(
              slime.x,
              slime.y,
              slime.getImpactRadius(),
              slime.getImpactPushVelocity(),
              slime.isEnemy ? 'neutral' : 'friendly',
              slime.id,
            );
          }
        }
      }
    }

    // Integrate item arcs & knock-ups
    for (const item of this.items) {
      const landed = item.update(dt);
      if (landed) {
        this.handleItemLanded(item);
      }
    }

    // Advance fireballs
    for (const fb of this.fireballs) {
      if (!fb.alive) continue;
      const dx = fb.vx * dt;
      const dy = fb.vy * dt;
      fb.x += dx;
      fb.y += dy;
      fb.traveled += Math.hypot(dx, dy);
    }

    // Resolve all circular collisions centrally
    this.collision.resolve(dt, collisionWorld);

    // Cleanup finished items, slimes, fireballs, explosions, stun pulses
    this.items = this.items.filter((i) => !i.consumed);
    this.slimes = this.slimes.filter((s) => !s.despawned);
    this.fireballs = this.fireballs.filter((f) => f.alive);
    this.explosions = this.explosions.filter((e) => e.elapsed < e.duration);
    for (const ring of this.knockbackRings) ring.elapsed += dt;
    this.knockbackRings = this.knockbackRings.filter((r) => r.elapsed < r.duration);
    for (const pulse of this.stunPulses) pulse.remaining -= dt;
    this.stunPulses = this.stunPulses.filter((p) => p.remaining > 0);

    // Camera tracking clamped strictly inside dynamic world boundaries
    this.camera.centerOn(this.player.x, this.player.y, dt);

    this.hudSyncTimer += dt;
    if (this.hudSyncTimer >= 0.06) {
      this.hudSyncTimer = 0;
      this.emitHud();
    }
  }

  private buildActiveEffects(): ActiveBuffSummary[] {
    const effects: ActiveBuffSummary[] = [];
    if (this.rapidGrowthTimer > 0) {
      effects.push({
        id: 'rapid_growth',
        label: '2× Friendly Growth',
        remaining: Math.ceil(this.rapidGrowthTimer),
        kind: 'timer',
        category: BuffCategory.Friendly,
      });
    }
    if (this.naturalResilienceTimer > 0) {
      effects.push({
        id: 'natural_resilience',
        label: 'No Size Loss',
        remaining: Math.ceil(this.naturalResilienceTimer),
        kind: 'timer',
        category: BuffCategory.Friendly,
      });
    }
    if (this.acceleratedEvolutionTimer > 0) {
      effects.push({
        id: 'accel_evo',
        label: '2× Enemy Growth',
        remaining: Math.ceil(this.acceleratedEvolutionTimer),
        kind: 'timer',
        category: BuffCategory.Enemy,
      });
    }
    if (this.hungryMigrationActive) {
      effects.push({
        id: 'hungry_migration',
        label: 'Hungry Migration',
        kind: 'stat',
        category: BuffCategory.Enemy,
      });
    }
    if (this.heavyGravityTimer > 0) {
      effects.push({
        id: 'heavy_gravity',
        label: 'Heavy Gravity (-30% Speed)',
        remaining: Math.ceil(this.heavyGravityTimer),
        kind: 'timer',
        category: BuffCategory.Enemy,
      });
    }
    if (this.disorganizedDefenseTimer > 0) {
      effects.push({
        id: 'disorganized_defense',
        label: 'Disorganized Defense',
        remaining: Math.ceil(this.disorganizedDefenseTimer),
        kind: 'timer',
        category: BuffCategory.Enemy,
      });
    }
    if (this.player.slipperyTimer > 0) {
      effects.push({
        id: 'slippery_ground',
        label: 'Slippery Ground',
        remaining: Math.ceil(this.player.slipperyTimer),
        kind: 'timer',
        category: BuffCategory.Enemy,
      });
    }
    for (const mod of this.waveModifiers) {
      const sign = mod.delta >= 0 ? `+${mod.delta}` : `${mod.delta}`;
      effects.push({
        id: mod.id,
        label: `${mod.sourceName}: ${sign}${mod.sizeBonus ? ` (+${mod.sizeBonus} Might)` : ''}`,
        remaining: mod.remainingWaves,
        kind: 'wave',
        category: mod.delta > 0 ? BuffCategory.Enemy : BuffCategory.Friendly,
      });
    }
    return effects;
  }

  private getFireBelleChargeHud(): FireBelleChargeHud | null {
    const held = this.player.carriedSlime;
    if (!held || !held.isFireBelle) return null;
    const max = getFireBelleMaxCharge(held.might);
    const radiusPx = getFireBelleExplosionRadiusPx(held.getImpactRadius(), held.fireBelleCharge);
    return {
      current: held.fireBelleCharge,
      max,
      size: held.might,
      estimatedFormulaRadius: radiusPx,
    };
  }

  private emitHud(): void {
    const pickable = this.findClosestPickable();
    const friendlyCount = this.aliveFriendlyCount;
    const enemyCount = this.aliveEnemyCount;
    const nextWaveNum = this.waveNumber + 1;
    const nextCalc = calculateFinalWaveSpawn(nextWaveNum, this.waveModifiers);

    this.callbacks.onHudUpdate({
      gameMode: this.gameMode,
      activeMapId: this.activeMapId,
      isPracticeMode: this.isPracticeMode,
      practiceSlimeKind: this.practiceSlimeKind,
      matchPhase: this.matchPhase,
      lobbyWaitRemaining: this.lobbyWaitRemaining,
      openingDraftStage: this.openingDraftStage,
      holdingLabel: this.player.holdingLabel,
      holdingHint: this.player.holdingHint,
      holdingKind:
        this.player.carriedSlime || this.player.carriedBrenard
          ? 'slime'
          : this.player.carriedItem
            ? 'item'
            : 'none',
      canPickUpLabel: pickable ? pickable.label : null,
      isAiming: this.isAiming,
      flightTimer: this.player.flightTimer,
      isActivelyFlying: this.player.isActivelyFlying,
      isHoldingCurnocopia: this.player.isHoldingCurnocopia,
      fireBelleCharge: this.getFireBelleChargeHud(),
      playerCount: this.playerCount,
      friendlyCount,
      enemyCount,
      populationProtected: friendlyCount <= this.playerCount,
      waveNumber: this.waveNumber,
      waveCountdown: Math.max(0, this.waveCountdown),
      waveInterval: GAME_CONFIG.waveIntervalSeconds,
      nextWaveBaseSpawn: nextCalc.baseCount,
      nextWaveModifierDelta: nextCalc.modifierDelta,
      nextWaveFinalSpawn: nextCalc.finalCount,
      enemyStats: {
        sizeText: formatEnemyStatDistribution(GAME_CONFIG.enemyBaseSize, this.enemyProbs.sizeBuffSteps),
        speedText: formatEnemyStatDistribution(GAME_CONFIG.enemyBaseSpeedStat, this.enemyProbs.speedBuffSteps),
        knockbackText: formatEnemyStatDistribution(
          GAME_CONFIG.enemyBaseKnockbackStat,
          this.enemyProbs.knockbackBuffSteps,
        ),
      },
      waveAnnouncement: this.waveAnnouncement,
      curnocopiaPresent: this.hasCurnocopia,
      curnocopiaHealth: this.curnocopiaHealth,
      curnocopiaMaxHealth: GAME_CONFIG.curnocopiaMaxHealth,
      curnocopiaDamagePerHit: this.currentCurnocopiaDamagePerHit,
      curnocopiaDepleted: this.curnocopiaDepleted,
      buffScore: this.buffScore,
      activeEffects: this.buildActiveEffects(),
      statusMessage: this.statusMessage,
      paused: this.isPaused,
    });
  }

  // ===================== RENDERING =====================

  private drawDashedCircle(
    x: number,
    y: number,
    radius: number,
    color: string,
    lineWidth = GAME_CONFIG.hitboxLineWidth,
    dash: [number, number] = GAME_CONFIG.hitboxDash,
  ): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  /** Renders BOTH hitbox (blue/red dashed) and hurtbox (purple dotted) in Debug mode. */
  private drawDebugBoxes(body: CircleBody, hitboxColor: string): void {
    this.drawDashedCircle(body.x, body.y, body.radius, hitboxColor);
    const hurtR = body.hurtboxRadius ?? body.radius + 4;
    if (hurtR !== body.radius) {
      this.drawDashedCircle(body.x, body.y, hurtR, GAME_CONFIG.hurtboxColor, 1.5, GAME_CONFIG.hurtboxDash);
    }
  }

  /** White animated squiggly line beneath entities standing in water, ocean, hot spring, or moat puddle. */
  private drawWaterSquiggle(x: number, y: number, radius: number): void {
    const ctx = this.ctx;
    const halfW = Math.max(14, radius * 0.95);
    const waveY = y + Math.max(8, radius * 0.48);
    const segments = 6;
    const step = (halfW * 2) / segments;
    const amp = 3.2;

    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.94)';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i <= segments; i++) {
      const px = x - halfW + i * step;
      const py = waveY + Math.sin(this.elapsedTime * 6.5 + i * 1.6 + x * 0.08) * amp;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.restore();
  }

  /** Small dark oval shadow staying on the ground beneath knocked-up or airborne entities. */
  private drawGroundShadow(x: number, y: number, radius: number, height: number): void {
    const scale = Math.max(0.45, 1 - height / 140);
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = `rgba(15, 23, 42, ${Math.max(0.18, 0.42 * scale)})`;
    ctx.beginPath();
    ctx.ellipse(x, y + Math.max(8, radius * 0.55), radius * 0.65 * scale, radius * 0.28 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawLabel(text: string, x: number, y: number, color = '#18181b', bgAlpha = 0.8): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.font = 'bold 11px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const width = ctx.measureText(text).width + 8;
    const height = 15;
    ctx.fillStyle = `rgba(255, 255, 255, ${bgAlpha})`;
    ctx.fillRect(Math.round(x - width / 2), Math.round(y), Math.round(width), height);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y + 2);
    ctx.restore();
  }

  private renderStunSwirl(x: number, y: number): void {
    this.sprites.draw(this.ctx, 'stunSwirl', x, y, 26, '#18181b', {
      rotation: this.elapsedTime * 5.2,
    });
  }

  private render(): void {
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    ctx.fillStyle = '#27272a';
    ctx.fillRect(0, 0, this.cssWidth, this.cssHeight);

    ctx.save();
    ctx.translate(-Math.round(this.camera.x), -Math.round(this.camera.y));

    this.renderTerrainAndBounds();
    if (this.isDebug) {
      this.renderSpawnPads();
    }
    this.renderMoatPuddle();
    this.renderKnockbackRings();
    this.renderStunPulses();
    this.renderFireallExplosions();
    this.renderWallBarrier();
    this.renderItems();
    this.renderSlimes();
    this.renderFireballs();
    this.renderPlayer();
    this.renderFireBelleChargeBar();
    this.renderPickupHint();
    this.renderPointerMoveTarget();
    this.renderAimOverlay();

    ctx.restore();

    if (this.hasCurnocopia) {
      this.renderOffscreenCurnocopiaArrow();
    }
  }

  private renderTerrainAndBounds(): void {
    renderTerrainGrid(
      this.ctx,
      this.terrain,
      this.camera.x,
      this.camera.y,
      this.cssWidth,
      this.cssHeight,
      this.elapsedTime,
      this.isDebug,
    );

    this.ctx.strokeStyle = '#18181b';
    this.ctx.lineWidth = 6;
    this.ctx.strokeRect(3, 3, this.worldWidth - 6, this.worldHeight - 6);
  }

  private renderSpawnPads(): void {
    const ctx = this.ctx;
    for (const pad of this.spawnPoints) {
      ctx.save();
      ctx.strokeStyle = 'rgba(37, 99, 235, 0.55)';
      ctx.fillStyle = 'rgba(37, 99, 235, 0.1)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(pad.x, pad.y, 44, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      this.drawLabel(pad.label, pad.x, pad.y + 48, '#1d4ed8');
    }
  }

  private renderMoatPuddle(): void {
    // Draw any Puddlio slimes in puddle form beneath other entities
    for (const s of this.slimes) {
      if (!s.isPuddleForm || s.carried || s.despawned) continue;
      const r = s.puddlioPuddleRadius;
      this.sprites.draw(this.ctx, 'moatPuddle', s.x, s.y, r * 2.05, '#4a8be0', {
        alpha: 0.78,
      });
      this.drawSlimeSizeBadge(s.might, s.x, s.y - 26);
      if (this.isDebug) {
        this.drawDashedCircle(s.x, s.y, r, GAME_CONFIG.hitboxFriendlyColor);
        this.drawLabel(`Puddlio puddle (M:${s.might})`, s.x, s.y + r + 4, '#1d4ed8');
      }
    }

    if (!this.moatPuddle) return;
    const { x, y, radius } = this.moatPuddle;
    this.sprites.draw(this.ctx, 'moatPuddle', x, y, radius * 2.05, '#4a8be0', {
      alpha: 0.72,
    });
    if (this.isDebug) {
      this.drawDebugBoxes(this.moatPuddle, GAME_CONFIG.hitboxFriendlyColor);
      this.drawLabel('Puddlio Puddle (slow)', x, y + radius + 4, '#1d4ed8');
    }
  }

  /** Renders ground knockback & Impact range circles in BOTH Normal and Debug modes. */
  private renderKnockbackRings(): void {
    const ctx = this.ctx;
    for (const ring of this.knockbackRings) {
      const progress = Math.min(1, ring.elapsed / ring.duration);
      const alpha = Math.max(0, 1 - progress);
      const eased = 1 - Math.pow(1 - progress, 3);
      const currentR = Math.max(12, ring.radius * eased);
      const isWhite = ring.color.toLowerCase() === '#ffffff';

      ctx.save();
      ctx.globalAlpha = (isWhite ? 0.2 : 0.16) * alpha;
      ctx.fillStyle = ring.color;
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, ring.radius, 0, Math.PI * 2);
      ctx.fill();

      // Subtle dark halo behind white impact rings so they read crisply on all terrains
      if (isWhite) {
        ctx.globalAlpha = 0.45 * alpha;
        ctx.strokeStyle = '#18181b';
        ctx.lineWidth = 5;
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.arc(ring.x, ring.y, ring.radius, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Exact outer range ring
      ctx.globalAlpha = 0.9 * alpha;
      ctx.strokeStyle = ring.color;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, ring.radius, 0, Math.PI * 2);
      ctx.stroke();

      // Expanding pulse wave ring
      ctx.setLineDash([]);
      ctx.globalAlpha = 0.95 * alpha;
      ctx.lineWidth = 3.8 * (1 - progress * 0.55);
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, currentR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  private renderStunPulses(): void {
    const ctx = this.ctx;
    for (const pulse of this.stunPulses) {
      const alpha = Math.max(0, pulse.remaining / pulse.duration);
      ctx.save();
      ctx.fillStyle = `rgba(245, 158, 11, ${0.24 * alpha})`;
      ctx.beginPath();
      ctx.arc(pulse.x, pulse.y, pulse.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = `rgba(234, 88, 12, ${alpha})`;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.restore();
      if (this.isDebug && pulse.label) {
        this.drawLabel(pulse.label, pulse.x, pulse.y - 8, '#92400e', 0.85 * alpha);
      }
    }
  }

  private renderFireallExplosions(): void {
    const ctx = this.ctx;
    for (const exp of this.explosions) {
      const progress = Math.min(1, exp.elapsed / exp.duration);
      const alpha = Math.max(0, 1 - progress);

      ctx.save();
      ctx.fillStyle = `rgba(249, 115, 22, ${0.32 * alpha})`;
      ctx.beginPath();
      ctx.arc(exp.x, exp.y, exp.currentRadius, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = `rgba(220, 38, 38, ${0.95 * alpha})`;
      ctx.lineWidth = 6 * (1 - progress * 0.5);
      ctx.beginPath();
      ctx.arc(exp.x, exp.y, exp.currentRadius, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = `rgba(253, 224, 71, ${0.85 * alpha})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(exp.x, exp.y, exp.currentRadius * 0.72, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  private renderWallBarrier(): void {
    if (!this.wallBarrier) return;
    const b = this.wallBarrier;
    this.sprites.draw(this.ctx, 'wallBarrier', b.x, b.y, b.radius * 2.35, '#a47551');
    if (this.isDebug) {
      this.drawDebugBoxes(b, GAME_CONFIG.hitboxFriendlyColor);
      this.drawLabel('Wall Barrier', b.x, b.y + b.radius + 4, '#78350f');
    }
  }

  private renderItems(): void {
    const healthRatio = this.curnocopiaHealth / GAME_CONFIG.curnocopiaMaxHealth;
    for (const item of this.items) {
      if (item.carried) continue;
      const lift = item.visualHeight + item.zHeight + item.summonHeight;

      if (lift > 1) {
        this.drawGroundShadow(item.x, item.y, item.radius, lift);
      }

      if (item.kind === ItemKind.Curnocopia) {
        this.ctx.save();
        this.ctx.fillStyle = 'rgba(250, 204, 21, 0.24)';
        this.ctx.beginPath();
        this.ctx.arc(item.x, item.y, item.radius + 7, 0, Math.PI * 2);
        this.ctx.fill();
        this.ctx.restore();
      }

      if (item.badgeColor) {
        this.ctx.save();
        this.ctx.fillStyle = item.badgeColor;
        this.ctx.globalAlpha = 0.22;
        this.ctx.beginPath();
        this.ctx.arc(item.x, item.y, item.radius - 2, 0, Math.PI * 2);
        this.ctx.fill();
        this.ctx.restore();
      }

      this.sprites.draw(
        this.ctx,
        item.getSpriteKey(healthRatio),
        item.x,
        item.y - lift,
        item.getDrawSize(),
        item.fallbackColor,
      );

      if (item.inWater && lift <= 1) {
        this.drawWaterSquiggle(item.x, item.y, item.radius);
      }

      if (this.isDebug) {
        this.drawDebugBoxes(item, GAME_CONFIG.hitboxFriendlyColor);
        this.drawLabel(item.displayName, item.x, item.y + item.radius + 6, item.badgeColor ?? '#18181b');
      }

      if (item.kind === ItemKind.Curnocopia) {
        const barW = 56;
        const barH = 7;
        const bx = item.x - barW / 2;
        const by = item.y - item.radius - 15 - lift;
        this.ctx.fillStyle = '#18181b';
        this.ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
        this.ctx.fillStyle = '#e5e7eb';
        this.ctx.fillRect(bx, by, barW, barH);
        this.ctx.fillStyle = healthRatio > 0.55 ? '#16a34a' : healthRatio > 0.25 ? '#d97706' : '#dc2626';
        this.ctx.fillRect(bx, by, Math.round(barW * Math.max(0, healthRatio)), barH);
      } else if (item.kind === ItemKind.Stone && item.maxHealth > 0) {
        const wallRatio = Math.max(0, item.health / item.maxHealth);
        const barW = 46;
        const barH = 6;
        const bx = item.x - barW / 2;
        const by = item.y - item.radius - 12 - lift;
        this.ctx.fillStyle = '#18181b';
        this.ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
        this.ctx.fillStyle = '#e5e7eb';
        this.ctx.fillRect(bx, by, barW, barH);
        this.ctx.fillStyle = wallRatio > 0.5 ? '#a8a29e' : wallRatio > 0.25 ? '#d97706' : '#dc2626';
        this.ctx.fillRect(bx, by, Math.round(barW * wallRatio), barH);
      }
    }
  }

  private renderSlimes(): void {
    for (const slime of this.slimes) {
      if (slime.carried || slime.despawned || slime.isPuddleForm) continue;

      // Red dash line when Julius IV charges toward an enemy
      if (slime.isCharging) {
        const ctx = this.ctx;
        ctx.save();
        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = 4;
        ctx.setLineDash([10, 6]);
        ctx.beginPath();
        ctx.moveTo(slime.x, slime.y);
        ctx.lineTo(slime.chargeTargetX, slime.chargeTargetY);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(220, 38, 38, 0.35)';
        ctx.beginPath();
        ctx.arc(slime.chargeTargetX, slime.chargeTargetY, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      const lift = slime.visualHeight + slime.zHeight + slime.summonHeight;
      if (lift > 1) {
        this.drawGroundShadow(slime.x, slime.y, slime.radius, lift);
      }

      const drawY = slime.y - lift;
      let scaleX = 1;
      let scaleY = 1;
      if (slime.usesSquishAnimation && !slime.isStunned && !slime.isWallForm && lift <= 1) {
        const phase = this.elapsedTime * 4.2 + slime.x * 0.02 + slime.y * 0.01;
        const wave = Math.sin(phase) * 0.06;
        scaleX = 1 + wave;
        scaleY = 1 - wave;
      }

      const spriteKey = slime.getSpriteKey(this.elapsedTime);
      const isPinkySide = slime.isPinky && spriteKey === 'pinkyFlySide';
      const isPinkyUp = slime.isPinky && spriteKey === 'pinkyFlyUp';
      const isWallForm = slime.kind === SlimeKind.Wall && slime.isWallForm;
      const drawSize = isWallForm
        ? Math.max(GAME_CONFIG.wallBarrierRadius, slime.radius + 14) * 2.35
        : slime.getDrawSize();
      const wallRotation = isWallForm && slime.wallOrientation === 'vertical' ? Math.PI / 2 : 0;

      this.sprites.draw(
        this.ctx,
        spriteKey,
        slime.x,
        drawY,
        drawSize,
        slime.fallbackColor,
        {
          rotation: wallRotation,
          scaleX,
          scaleY,
          flipX: slime.kind === SlimeKind.CiceroIV ? slime.facingLeft : isPinkySide && slime.pinkyBounceFlipX,
          flipY: isPinkyUp && slime.pinkyBounceFlipY,
        },
      );

      if (slime.inWater && lift <= 1 && !isWallForm) {
        this.drawWaterSquiggle(slime.x, slime.y, slime.radius);
      }

      // Brenard idle recharge timer bar displayed directly on Brenard
      const topY = drawY - (isWallForm ? Math.max(22, slime.radius + 8) : drawSize * 0.42);
      if (slime.kind === SlimeKind.Flying) {
        const ratio = Math.max(0, Math.min(1, slime.brenardTimer / slime.brenardMaxHoldSeconds));
        const barW = 42;
        const barH = 6;
        const bx = slime.x - barW / 2;
        const by = topY - 12;
        this.ctx.fillStyle = '#18181b';
        this.ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
        this.ctx.fillStyle = '#e5e7eb';
        this.ctx.fillRect(bx, by, barW, barH);
        this.ctx.fillStyle = ratio > 0.45 ? '#9333ea' : '#f59e0b';
        this.ctx.fillRect(bx, by, Math.round(barW * ratio), barH);
      }

      // Show gameplay Might number (not sprite size) above every friendly slime
      if (!slime.isEnemy) {
        const badgeOffsetY = slime.kind === SlimeKind.Flying ? topY - 26 : topY - 10;
        this.drawSlimeSizeBadge(slime.might, slime.x, badgeOffsetY);
      }

      if (this.isDebug) {
        const hitboxColor = slime.isEnemy
          ? GAME_CONFIG.hitboxEnemyColor
          : GAME_CONFIG.hitboxFriendlyColor;
        this.drawDebugBoxes(slime, hitboxColor);

        let label = `${slime.displayName} M:${slime.might}`;
        if (slime.isEnemy) {
          label = `${slime.personality !== EnemyPersonality.Neutral ? `[${slime.personality}] ` : ''}M:${slime.might} Spd:${slime.speedStat}`;
        }
        this.drawLabel(
          label,
          slime.x,
          slime.y + slime.radius + 6,
          slime.isEnemy ? '#b91c1c' : '#1d4ed8',
        );
      }

      if (slime.isStunned) {
        this.renderStunSwirl(slime.x, topY - (slime.isEnemy ? 12 : 28));
      }
    }
  }

  private renderFireballs(): void {
    for (const fb of this.fireballs) {
      const angle = Math.atan2(fb.vy, fb.vx) + Math.PI;
      this.sprites.draw(this.ctx, 'fireball', fb.x, fb.y, fb.radius * 2.4, '#dc2626', {
        rotation: angle,
      });
      if (this.isDebug) {
        this.drawDebugBoxes(fb, GAME_CONFIG.hitboxFriendlyColor);
      }
    }
  }

  private renderPlayer(): void {
    const p = this.player;
    const lift = (p.isActivelyFlying ? 18 : 0) + p.zHeight;
    const healthRatio = this.curnocopiaHealth / GAME_CONFIG.curnocopiaMaxHealth;

    if (lift > 1) {
      this.drawGroundShadow(p.x, p.y, p.radius, lift);
    }

    if (p.isActivelyFlying) {
      this.ctx.save();
      this.ctx.fillStyle = 'rgba(2, 132, 199, 0.25)';
      this.ctx.beginPath();
      this.ctx.arc(p.x, p.y, p.radius + 5, 0, Math.PI * 2);
      this.ctx.fill();
      this.ctx.restore();
    }

    this.sprites.draw(this.ctx, p.getSpriteKey(), p.x, p.y - lift, p.getDrawSize(), '#1f2937', {
      flipX: p.facingLeft && !p.isCarrying && !p.isStunned,
    });

    if (p.inWater && lift <= 1) {
      this.drawWaterSquiggle(p.x, p.y, p.radius);
    }

    if (this.isDebug) {
      this.drawDebugBoxes(p, GAME_CONFIG.hitboxFriendlyColor);
    }

    if (p.carriedBrenard) {
      const bSize = p.carriedBrenard.getDrawSize();
      const bxOffset = p.hasPrimaryCargo ? (p.facingLeft ? 28 : -28) : 0;
      const byOffset = p.hasPrimaryCargo
        ? p.y - p.radius - 10 - lift
        : p.y - p.radius - Math.max(22, bSize * 0.42) - lift;
      this.sprites.draw(
        this.ctx,
        p.carriedBrenard.getSpriteKey(this.elapsedTime),
        p.x + bxOffset,
        byOffset,
        bSize,
        p.carriedBrenard.fallbackColor,
      );
    }

    if (p.carriedItem) {
      const heldSize = p.carriedItem.getDrawSize();
      this.sprites.draw(
        this.ctx,
        p.carriedItem.getSpriteKey(healthRatio),
        p.x,
        p.y - p.radius - Math.max(20, heldSize * 0.36) - lift,
        heldSize,
        p.carriedItem.fallbackColor,
      );
    } else if (p.carriedSlime) {
      // Exact same sprite size as on the ground (never resized when picked up!)
      const heldSize = p.carriedSlime.getDrawSize();
      const pinkyBounce = p.carriedSlime.isPinky
        ? Math.abs(Math.sin(this.elapsedTime * 11)) * 10
        : 0;
      this.sprites.draw(
        this.ctx,
        p.carriedSlime.getSpriteKey(this.elapsedTime),
        p.x,
        p.y - p.radius - Math.max(22, heldSize * 0.42) - lift - pinkyBounce,
        heldSize,
        p.carriedSlime.fallbackColor,
      );

      // Enemy slime 2s struggle countdown timer directly on the player sprite
      if (p.carriedSlime.isEnemy) {
        const ratio = Math.max(0, Math.min(1, p.enemyHoldTimer / GAME_CONFIG.enemyHoldMaxSeconds));
        const barW = 54;
        const barH = 8;
        const bx = p.x - barW / 2;
        const by = p.y - p.radius - 12 - lift;
        this.ctx.fillStyle = '#18181b';
        this.ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
        this.ctx.fillStyle = '#e5e7eb';
        this.ctx.fillRect(bx, by, barW, barH);
        this.ctx.fillStyle = '#dc2626';
        this.ctx.fillRect(bx, by, Math.round(barW * ratio), barH);
        this.drawLabel(`${p.enemyHoldTimer.toFixed(1)}s`, p.x, by - 16, '#991b1b', 0.9);
      }
    }

    // Brenard carry countdown timer directly on the player sprite (stacks neatly if also holding an enemy)
    if (p.carriedBrenard) {
      const ratio = Math.max(
        0,
        Math.min(1, p.carriedBrenard.brenardTimer / p.carriedBrenard.brenardMaxHoldSeconds),
      );
      const barW = 54;
      const barH = 8;
      const stackOffset = p.carriedSlime?.isEnemy ? 20 : 0;
      const bx = p.x - barW / 2;
      const by = p.y - p.radius - 12 - lift - stackOffset;
      this.ctx.fillStyle = '#18181b';
      this.ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
      this.ctx.fillStyle = '#e5e7eb';
      this.ctx.fillRect(bx, by, barW, barH);
      this.ctx.fillStyle = ratio > 0.35 ? '#9333ea' : '#dc2626';
      this.ctx.fillRect(bx, by, Math.round(barW * ratio), barH);
      this.drawLabel(`${p.carriedBrenard.brenardTimer.toFixed(1)}s`, p.x, by - 16, '#581c87', 0.9);
    }

    if (p.isStunned) {
      this.renderStunSwirl(p.x, p.y - p.radius - 16 - lift);
    }

    if (this.isDebug) {
      this.drawLabel('Player', p.x, p.y + p.radius + 6, '#1d4ed8');
    }
  }

  private renderFireBelleChargeBar(): void {
    const held = this.player.carriedSlime;
    if (!held || !held.isFireBelle) return;

    const max = getFireBelleMaxCharge(held.might);
    const ratio = Math.max(0, Math.min(1, held.fireBelleCharge / max));
    const previewPx = getFireBelleExplosionRadiusPx(held.getImpactRadius(), held.fireBelleCharge);

    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = `rgba(249, 115, 22, ${0.35 + ratio * 0.45})`;
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.arc(this.player.x, this.player.y, previewPx, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    const barW = 74;
    const barH = 10;
    const bx = this.player.x - barW / 2;
    const by = this.player.y - this.player.radius - 76 - this.player.zHeight;

    ctx.fillStyle = '#18181b';
    ctx.fillRect(bx - 2, by - 2, barW + 4, barH + 4);
    ctx.fillStyle = '#27272a';
    ctx.fillRect(bx, by, barW, barH);
    ctx.fillStyle = ratio > 0.78 ? '#dc2626' : ratio > 0.4 ? '#f97316' : '#facc15';
    ctx.fillRect(bx, by, Math.round(barW * ratio), barH);
  }

  private renderPickupHint(): void {
    const candidate = this.findClosestPickable();
    if (!candidate) return;
    const target = candidate.slime ?? candidate.item;
    if (!target) return;

    this.ctx.save();
    this.ctx.strokeStyle = '#ffffff';
    this.ctx.lineWidth = 2.5;
    this.ctx.beginPath();
    this.ctx.arc(target.x, target.y, target.radius + 5, 0, Math.PI * 2);
    this.ctx.stroke();
    this.ctx.restore();
  }

  private renderPointerMoveTarget(): void {
    if (!this.input.isPointerMoveActive() || !this.input.hasMousePosition) return;
    const pt = this.camera.screenToWorld(this.input.mouseScreen.x, this.input.mouseScreen.y);
    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private renderAimOverlay(): void {
    if (!this.isAiming || !this.player.isCarrying) return;
    const p = this.player;
    const maxDist = p.maxAimDistance;
    const target = this.getClampedAimWorldPos();
    const ctx = this.ctx;

    ctx.save();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.beginPath();
    ctx.arc(p.x, p.y, maxDist, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    this.drawDashedCircle(p.x, p.y, maxDist, 'rgba(255, 255, 255, 0.78)', 2, [8, 6]);

    const isWallSlime = p.carriedSlime?.kind === SlimeKind.Wall;
    const isPuddlio = p.carriedSlime?.kind === SlimeKind.Moat;
    const isPinky = p.carriedSlime?.isPinky ?? false;
    const throwDist = Math.hypot(target.x - p.x, target.y - p.y);
    const isNearThrow = maxDist > 0 ? throwDist / maxDist < 0.5 : true;

    // Pinky cursor shows a directional arrow instead of a radius circle!
    if (isPinky) {
      const aimAngle = Math.atan2(target.y - p.y, target.x - p.x);
      const arrowLen = Math.max(48, Math.min(maxDist, throwDist));
      const tipX = p.x + Math.cos(aimAngle) * arrowLen;
      const tipY = p.y + Math.sin(aimAngle) * arrowLen;
      const headLen = 18;
      ctx.save();
      ctx.strokeStyle = '#f472b6';
      ctx.fillStyle = '#f472b6';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(tipX, tipY);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(tipX, tipY);
      ctx.lineTo(tipX - Math.cos(aimAngle - 0.45) * headLen, tipY - Math.sin(aimAngle - 0.45) * headLen);
      ctx.lineTo(tipX - Math.cos(aimAngle + 0.45) * headLen, tipY - Math.sin(aimAngle + 0.45) * headLen);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return;
    }

    // Both Puddlio (near = puddle) and Rock Fellow (far = wall) use the 50% threshold circle!
    const willFormWall = isWallSlime && !isNearThrow;
    if (isPuddlio || isWallSlime) {
      this.drawDashedCircle(
        p.x,
        p.y,
        maxDist * 0.5,
        isPuddlio && isNearThrow
          ? 'rgba(56, 189, 248, 0.95)'
          : willFormWall
            ? 'rgba(253, 230, 138, 0.95)'
            : 'rgba(255, 255, 255, 0.6)',
        2,
        [5, 5],
      );
    }

    ctx.save();
    ctx.strokeStyle =
      isNearThrow && isPuddlio ? '#38bdf8' : willFormWall ? '#fde68a' : '#ffffff';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(target.x, target.y);
    ctx.stroke();
    ctx.setLineDash([]);

    // Impact radius preview circle centered at the aimed cursor for all non-Pinky entities
    const heldEntity = p.carriedSlime ?? p.carriedItem ?? p.carriedBrenard;
    let impactPreviewRadius = heldEntity ? heldEntity.getImpactRadius() : 24;
    if (willFormWall && p.carriedSlime) {
      const wallDraw = Math.max(
        GAME_CONFIG.wallBarrierRadius,
        p.carriedSlime.wallImpactSize * GAME_CONFIG.spritePxPerSize,
      );
      impactPreviewRadius = wallDraw * GAME_CONFIG.impactRadiusMultiplier;
    } else if (isPuddlio && isNearThrow && p.carriedSlime) {
      impactPreviewRadius = p.carriedSlime.puddlioPuddleRadius;
    } else if (p.carriedSlime?.isFireBelle) {
      impactPreviewRadius = getFireBelleExplosionRadiusPx(
        p.carriedSlime.getImpactRadius(),
        p.carriedSlime.fireBelleCharge,
      );
    }

    if (willFormWall) {
      // Show oriented castle wall barrier line preview matching aim direction
      const aimDx = target.x - p.x;
      const aimDy = target.y - p.y;
      const isVertical = Math.abs(aimDx) >= Math.abs(aimDy);
      const barrierRadius = Math.max(GAME_CONFIG.wallBarrierRadius, (p.carriedSlime?.radius ?? 20) + 14);
      const wallLen = barrierRadius * 2.35;
      const wallThick = Math.max(24, barrierRadius * 0.68);
      const rectW = isVertical ? wallThick : wallLen;
      const rectH = isVertical ? wallLen : wallThick;

      ctx.fillStyle = 'rgba(164, 117, 81, 0.35)';
      ctx.strokeStyle = '#fde68a';
      ctx.lineWidth = 3;
      ctx.fillRect(target.x - rectW / 2, target.y - rectH / 2, rectW, rectH);
      ctx.strokeRect(target.x - rectW / 2, target.y - rectH / 2, rectW, rectH);

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      if (isVertical) {
        ctx.moveTo(target.x, target.y - wallLen / 2);
        ctx.lineTo(target.x, target.y + wallLen / 2);
      } else {
        ctx.moveTo(target.x - wallLen / 2, target.y);
        ctx.lineTo(target.x + wallLen / 2, target.y);
      }
      ctx.stroke();
    } else {
      const markerRadius = heldEntity?.radius ?? 20;
      ctx.fillStyle = isPuddlio && isNearThrow ? 'rgba(56, 189, 248, 0.28)' : 'rgba(255, 255, 255, 0.25)';
      ctx.beginPath();
      ctx.arc(target.x, target.y, markerRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = isPuddlio && isNearThrow ? '#38bdf8' : '#ffffff';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
    ctx.restore();

    // Dashed Impact radius ring at the aimed cursor position
    const ringColor =
      isPuddlio && isNearThrow
        ? 'rgba(56, 189, 248, 0.92)'
        : p.carriedSlime?.isFireBelle
          ? 'rgba(249, 115, 22, 0.9)'
          : p.carriedSlime?.isEnemy || p.carriedItem
            ? 'rgba(255, 255, 255, 0.9)'
            : 'rgba(34, 197, 94, 0.9)';
    this.drawDashedCircle(target.x, target.y, impactPreviewRadius, ringColor, 2.2, [6, 5]);

    if (isPuddlio) {
      this.drawLabel(
        isNearThrow ? 'NEAR (<50%) — PUDDLE' : 'FAR (≥50%) — NO PUDDLE',
        target.x,
        target.y + 30,
        isNearThrow ? '#0369a1' : '#52525b',
        0.92,
      );
    } else if (isWallSlime) {
      this.drawLabel(
        willFormWall ? 'FAR (≥50%) — WALL' : 'NEAR (<50%) — NO WALL',
        target.x,
        target.y + 30,
        willFormWall ? '#92400e' : '#52525b',
        0.92,
      );
    }
  }

  private drawSlimeSizeBadge(size: number, x: number, y: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.font = 'bold 14px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#18181b';
    ctx.strokeText(String(size), x, y);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(String(size), x, y);
    ctx.restore();
  }

  private renderOffscreenCurnocopiaArrow(): void {
    const pos = this.getCurnocopiaPosition();
    const screen = this.camera.worldToScreen(pos.x, pos.y);
    const pad = 28;
    if (
      screen.x >= pad &&
      screen.x <= this.cssWidth - pad &&
      screen.y >= pad &&
      screen.y <= this.cssHeight - pad
    ) {
      return;
    }

    const cx = this.cssWidth / 2;
    const cy = this.cssHeight / 2;
    const angle = Math.atan2(screen.y - cy, screen.x - cx);
    const ix = Math.max(40, Math.min(this.cssWidth - 40, cx + Math.cos(angle) * (cx - 48)));
    const iy = Math.max(88, Math.min(this.cssHeight - 80, cy + Math.sin(angle) * (cy - 88)));

    const ctx = this.ctx;
    ctx.save();
    ctx.translate(ix, iy);
    ctx.rotate(angle);
    ctx.fillStyle = '#d97706';
    ctx.strokeStyle = '#18181b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(12, 0);
    ctx.lineTo(-8, -8);
    ctx.lineTo(-4, 0);
    ctx.lineTo(-8, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}
