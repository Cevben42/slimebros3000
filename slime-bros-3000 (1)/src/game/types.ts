export enum ScreenState {
  Menu = 'menu',
  LobbyChoice = 'lobby_choice',
  LobbyBrowser = 'lobby_browser',
  Playing = 'playing',
}

export enum GameMode {
  Normal = 'normal',
  Debug = 'debug',
}

export enum MapId {
  Random = 'random',
  River = 'river',
  Plains = 'plains',
  Islands = 'islands',
  GeyserLand = 'geyser_land',
}

export type PlayableMapId = Exclude<MapId, MapId.Random>;

export enum OpeningDraftStage {
  None = 'none',
  PickSlime = 'pick_slime',
  PickEnemyStat = 'pick_enemy_stat',
  PickPlayerBuff = 'pick_player_buff',
}

export enum SlimeKind {
  Wall = 'wall',
  Moat = 'moat',
  Fireball = 'fireball', // Fire Belle (Fireall)
  Flying = 'flying',
  BigBaga = 'big_baga',
  CiceroIV = 'cicero_iv',
  Pinky = 'pinky',
  Gray = 'gray',
}

export enum ItemKind {
  Curnocopia = 'curnocopia',
  Sigil = 'sigil',
  Lime = 'lime', // Reduces Size (-1)
  Watermelon = 'watermelon', // Increases Size (+2)
  Stone = 'stone', // Construction wall block
}

export enum EnemyPersonality {
  Neutral = 'neutral',
  Hungry = 'hungry',
  Hostile = 'hostile',
  Coward = 'coward',
  Lazy = 'lazy',
}

export enum BuffRarity {
  Common = 'common',
  Uncommon = 'uncommon',
  Rare = 'rare',
}

export enum BuffCategory {
  Friendly = 'friendly',
  Enemy = 'enemy',
}

export interface BuffDefinition {
  id: string;
  name: string;
  rarity: BuffRarity;
  score: number;
  category: BuffCategory;
  description: string;
  effectText: string;
  durationText: string;
  scopeText: string;
}

export interface MergedEventCard {
  id: string;
  rarity: BuffRarity;
  score: number;
  up: BuffDefinition;
  down: BuffDefinition;
}

export interface OpeningCard {
  id: string;
  stage: OpeningDraftStage;
  title: string;
  bottomText?: string; // Used for halved Step 1 cards ("+1 Wild Slime")
  subtitle?: string;
  slimeKind?: SlimeKind;
}

export interface WaveSpawnModifier {
  id: string;
  sourceName: string;
  delta: number;
  remainingWaves: number;
  sizeBonus?: number;
  targetWave?: number;
}

export interface LobbyInfo {
  id: string;
  name: string;
  mapId: MapId;
  resolvedMapId: PlayableMapId;
  playerIds: string[];
  voteStartIds: string[];
  maxPlayers: number;
  started: boolean;
  waitRemaining: number;
  updatedAt: number;
}

export interface Vec2 {
  x: number;
  y: number;
}

export type ImpactTeam = 'friendly' | 'hostile' | 'neutral';

export interface CircleBody {
  id: string;
  x: number;
  y: number;
  radius: number; // Hitbox radius
  hurtboxRadius?: number; // Hurtbox radius (distinct from hitbox for clarity & combat checks)
}

export interface WallBarrier extends CircleBody {
  sourceSlimeId: string;
}

export interface MoatPuddle extends CircleBody {
  sourceSlimeId: string;
}

export interface FireballProjectile extends CircleBody {
  vx: number;
  vy: number;
  traveled: number;
  maxDistance: number;
  stunRadius: number;
  stunDuration: number;
  sourceSlimeId: string;
  alive: boolean;
}

export interface StunPulse {
  x: number;
  y: number;
  radius: number;
  remaining: number;
  duration: number;
  label?: string;
}

export interface FireallExplosion {
  id: string;
  x: number;
  y: number;
  currentRadius: number;
  maxRadius: number;
  formulaRadius: number;
  elapsed: number;
  duration: number;
  knockbackStrength: number;
  stunDuration: number;
  hitIds: Set<string>;
}

export interface KnockbackRing {
  id: string;
  x: number;
  y: number;
  radius: number;
  elapsed: number;
  duration: number;
  color: string;
}

export interface SpawnPoint {
  x: number;
  y: number;
  label: string;
  kind: 'player' | 'curnocopia';
}

export interface ReactionEntry {
  id: number;
  slimeA: string;
  slimeB: string;
  text: string;
}

export interface CompanionPickRequest {
  count: number;
  sourceName: string;
}

export interface ActiveBuffSummary {
  id: string;
  label: string;
  remaining?: number;
  kind: 'timer' | 'wave' | 'stat';
  category: BuffCategory;
}

export interface FireBelleChargeHud {
  current: number;
  max: number;
  size: number;
  estimatedFormulaRadius: number;
}

export interface EnemyStatDisplay {
  sizeText: string;
  speedText: string;
  knockbackText: string;
}

export interface HudSnapshot {
  gameMode: GameMode;
  activeMapId: PlayableMapId;
  isPracticeMode: boolean;
  practiceSlimeKind: SlimeKind | null;
  matchPhase: 'lobby_wait' | 'opening_draft' | 'playing';
  lobbyWaitRemaining: number;
  openingDraftStage: OpeningDraftStage;
  holdingLabel: string | null;
  holdingHint: string | null;
  holdingKind: 'none' | 'item' | 'slime';
  canPickUpLabel: string | null;
  isAiming: boolean;
  flightTimer: number;
  isActivelyFlying: boolean;
  isHoldingCurnocopia: boolean;
  fireBelleCharge: FireBelleChargeHud | null;
  playerCount: number;
  friendlyCount: number;
  enemyCount: number;
  populationProtected: boolean;
  waveNumber: number;
  waveCountdown: number;
  waveInterval: number;
  nextWaveBaseSpawn: number;
  nextWaveModifierDelta: number;
  nextWaveFinalSpawn: number;
  enemyStats: EnemyStatDisplay;
  waveAnnouncement: string | null;
  curnocopiaPresent: boolean;
  curnocopiaHealth: number;
  curnocopiaMaxHealth: number;
  curnocopiaDamagePerHit: number;
  curnocopiaDepleted: boolean;
  buffScore: number;
  activeEffects: ActiveBuffSummary[];
  statusMessage: string | null;
  paused: boolean;
}

export type SpriteKey =
  | 'moatIdle'
  | 'moatSad'
  | 'moatPuddle'
  | 'bigBagaIdle'
  | 'bigBagaAlt'
  | 'fireballIdle'
  | 'fireballFire'
  | 'pinkyIdle'
  | 'pinkySplat'
  | 'pinkyFlyUp'
  | 'pinkyFlySide'
  | 'wallIdle'
  | 'wallHurt'
  | 'wallBarrier'
  | 'flyingIdle'
  | 'flyingSpin'
  | 'grayAngry'
  | 'grayShock'
  | 'grayTall'
  | 'grayCalm'
  | 'ciceroIdle'
  | 'ciceroCharge'
  | 'playerIdle'
  | 'playerWalk1'
  | 'playerWalk2'
  | 'playerHold'
  | 'playerStun'
  | 'lime'
  | 'watermelon'
  | 'stone'
  | 'curnocopiaFull'
  | 'curnocopiaDamaged'
  | 'stunSwirl'
  | 'sigil'
  | 'fireball';
