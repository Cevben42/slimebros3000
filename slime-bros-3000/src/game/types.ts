export enum ScreenState {
  Menu = 'menu',
  Playing = 'playing',
}

export enum SlimeKind {
  Wall = 'wall',
  Moat = 'moat',
  Fireball = 'fireball',
  Flying = 'flying',
  BigBaga = 'big_baga',
  CiceroIV = 'cicero_iv',
  Pinky = 'pinky',
  Gray = 'gray',
}

export enum ItemKind {
  Curnocopia = 'curnocopia',
  Sigil = 'sigil',
  Lime = 'lime',
  Cherries = 'cherries',
  Stone = 'stone',
}

export interface Vec2 {
  x: number;
  y: number;
}

export interface CircleBody {
  id: string;
  x: number;
  y: number;
  radius: number;
}

export interface StaticObstacle extends CircleBody {
  label: string;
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
}

export interface SpawnPoint {
  x: number;
  y: number;
  label: string;
  kind: 'player' | 'curnocopia' | 'enemy';
}

export interface ReactionEntry {
  id: number;
  slimeA: string;
  slimeB: string;
  text: string;
}

export interface HudSnapshot {
  holdingLabel: string | null;
  holdingHint: string | null;
  holdingKind: 'none' | 'item' | 'slime';
  canPickUpLabel: string | null;
  isAiming: boolean;
  flightTimer: number;
  isActivelyFlying: boolean;
  isHoldingCurnocopia: boolean;
  enemyCount: number;
  friendlyCount: number;
  statusMessage: string | null;
}

export type SpriteKey =
  | 'wallSlime'
  | 'wallSlimeGray'
  | 'moatSlime'
  | 'fireballSlime'
  | 'flyingSlime'
  | 'bigBaga'
  | 'ciceroIV'
  | 'pinky'
  | 'graySlime'
  | 'player'
  | 'curnocopia'
  | 'stone'
  | 'sigil'
  | 'cherries'
  | 'fireball'
  | 'lime'
  | 'obstacle'
  | 'moatPuddle';
