import { Camera } from './Camera';
import { CollisionSystem } from './CollisionSystem';
import { GAME_CONFIG } from './config';
import { updateEnemyAI } from './EnemyAI';
import { InputManager } from './InputManager';
import { WorldItem } from './Items';
import { createPrototypeMap } from './Map';
import { Player } from './Player';
import { Slime } from './Slime';
import {
  onSlimeDeploy,
  resetFireballIdCounter,
  SlimeBehaviorContext,
  updateFriendlySlime,
} from './SlimeTypes';
import { SpriteAtlas } from './Sprites';
import {
  CircleBody,
  FireballProjectile,
  HudSnapshot,
  ItemKind,
  MoatPuddle,
  ReactionEntry,
  SlimeKind,
  SpawnPoint,
  StaticObstacle,
  StunPulse,
  Vec2,
  WallBarrier,
} from './types';

export interface GameCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onReactionAdded: (entry: ReactionEntry) => void;
  onReactionsCleared: () => void;
}

export class Game {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private callbacks: GameCallbacks;

  readonly sprites = new SpriteAtlas();
  private camera = new Camera(GAME_CONFIG.worldWidth, GAME_CONFIG.worldHeight);
  private collision = new CollisionSystem();
  readonly input: InputManager;

  private player!: Player;
  private spawnPoints: SpawnPoint[] = [];
  private staticObstacles: StaticObstacle[] = [];
  private items: WorldItem[] = [];
  private slimes: Slime[] = [];
  private wallBarrier: WallBarrier | null = null;
  private moatPuddle: MoatPuddle | null = null;
  private fireballs: FireballProjectile[] = [];
  private stunPulses: StunPulse[] = [];

  // Drop / throw target aiming state
  private isAiming = false;
  private aimMode: 'desktop' | 'mobile' = 'desktop';
  private aimOffset: Vec2 = { x: 80, y: 0 }; // offset relative to player, strictly <= maxAimDistance

  // Status feedback toast (brief plain text on HUD)
  private statusMessage: string | null = null;
  private statusTimer = 0;

  // Reactions log sequence
  private nextReactionId = 1;

  // Loop lifecycle
  private running = false;
  private rafId: number | null = null;
  private lastTimestamp = 0;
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

    this.initWorld();
    this.handleResize();
    window.addEventListener('resize', this.handleResize);
    void this.sprites.load().then(() => {
      if (!this.destroyed && !this.running) {
        this.render();
      }
    });
  }

  private initWorld(): void {
    resetFireballIdCounter();
    this.collision.reset();

    const map = createPrototypeMap();
    this.player = new Player(map.playerSpawn.x, map.playerSpawn.y);
    this.spawnPoints = map.spawnPoints;
    this.staticObstacles = map.staticObstacles;
    this.items = map.items;
    this.slimes = map.slimes;
    this.wallBarrier = null;
    this.moatPuddle = null;
    this.fireballs = [];
    this.stunPulses = [];
    this.isAiming = false;
    this.aimOffset = { x: 80, y: 0 };
    this.nextReactionId = 1;
    this.statusMessage = null;
    this.statusTimer = 0;
    this.input.clearHeldState();
    this.camera.centerOn(this.player.x, this.player.y);
    this.callbacks.onReactionsCleared();
    this.emitHud();
  }

  start(): void {
    this.initWorld();
    this.running = true;
    this.lastTimestamp = performance.now();
    this.loop(this.lastTimestamp);
  }

  restart(): void {
    this.initWorld();
    if (!this.running) {
      this.running = true;
      this.lastTimestamp = performance.now();
      this.loop(this.lastTimestamp);
    }
  }

  stop(): void {
    this.running = false;
    this.isAiming = false;
    this.input.clearHeldState();
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  spawnEnemyAtNextPad(): void {
    if (!this.running) return;
    const enemyPads = this.spawnPoints.filter((p) => p.kind === 'enemy');
    if (enemyPads.length === 0) return;
    const pad = enemyPads[this.slimes.filter((s) => s.isEnemy).length % enemyPads.length];
    this.slimes.push(new Slime(SlimeKind.Gray, pad.x, pad.y, true));
    this.notify(`Spawned Gray Slime at ${pad.label}.`);
    this.emitHud();
  }

  destroy(): void {
    this.destroyed = true;
    this.stop();
    window.removeEventListener('resize', this.handleResize);
    this.input.destroy();
  }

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
    if (this.player.isCarrying) return null;

    let bestDist = GAME_CONFIG.pickupRadius;
    let bestItem: WorldItem | undefined;
    let bestSlime: Slime | undefined;

    for (const slime of this.slimes) {
      if (!slime.canBePickedUp()) continue;
      const dist = Math.hypot(slime.x - this.player.x, slime.y - this.player.y) - slime.radius * 0.4;
      if (dist <= bestDist) {
        bestDist = dist;
        bestSlime = slime;
        bestItem = undefined;
      }
    }

    for (const item of this.items) {
      if (!item.canBePickedUp()) continue;
      const dist = Math.hypot(item.x - this.player.x, item.y - this.player.y) - item.radius * 0.4;
      if (dist <= bestDist) {
        bestDist = dist;
        bestItem = item;
        bestSlime = undefined;
      }
    }

    if (bestSlime) {
      return { slime: bestSlime, dist: bestDist, label: bestSlime.displayName };
    }
    if (bestItem) {
      return { item: bestItem, dist: bestDist, label: bestItem.displayName };
    }
    return null;
  }

  private handlePickUp(): void {
    if (!this.running || this.player.isCarrying) return;
    const candidate = this.findClosestPickable();
    if (!candidate) return;

    if (candidate.slime) {
      this.player.pickUpSlime(candidate.slime);
      this.notify(`Picked up ${candidate.slime.displayName}.`);
    } else if (candidate.item) {
      this.player.pickUpItem(candidate.item);
      this.notify(`Picked up ${candidate.item.displayName}.`);
    }
    this.emitHud();
  }

  private handleToggleDesktopAim(): void {
    if (!this.running || !this.player.isCarrying) {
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
    if (!this.running || !this.isAiming || !this.player.isCarrying) return;
    this.updateDesktopAimOffset(screenX, screenY);
    this.executeDropAtAim();
  }

  private handleStartMobileAim(): void {
    if (!this.running || !this.player.isCarrying) return;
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
    if (!this.running || !this.isAiming || this.aimMode !== 'mobile') return;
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
      x: Math.max(margin, Math.min(GAME_CONFIG.worldWidth - margin, rawX)),
      y: Math.max(margin, Math.min(GAME_CONFIG.worldHeight - margin, rawY)),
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
    return {
      player: this.player,
      slimes: this.slimes,
      setWallBarrier: (x, y, sourceSlimeId, radius) => {
        // Only one Wall Slime barrier can exist at a time; replaces previous
        this.wallBarrier = {
          id: 'wall_barrier_active',
          x: Math.max(radius, Math.min(GAME_CONFIG.worldWidth - radius, x)),
          y: Math.max(radius, Math.min(GAME_CONFIG.worldHeight - radius, y)),
          radius,
          sourceSlimeId,
        };
      },
      setMoatPuddle: (x, y, sourceSlimeId) => {
        // Only one Moat Slime puddle can exist at a time; replaces previous
        const r = GAME_CONFIG.moatPuddleRadius;
        this.moatPuddle = {
          id: 'moat_puddle_active',
          x: Math.max(r * 0.5, Math.min(GAME_CONFIG.worldWidth - r * 0.5, x)),
          y: Math.max(r * 0.5, Math.min(GAME_CONFIG.worldHeight - r * 0.5, y)),
          radius: r,
          sourceSlimeId,
        };
      },
      spawnFireball: (projectile) => {
        this.fireballs.push(projectile);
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

  private recordReaction(slimeA: Slime, slimeB: Slime): void {
    const entry: ReactionEntry = {
      id: this.nextReactionId++,
      slimeA: slimeA.displayName,
      slimeB: slimeB.displayName,
      text: `Reaction: ${slimeA.displayName} + ${slimeB.displayName}`,
    };
    this.callbacks.onReactionAdded(entry);
  }

  private handleItemLanded(item: WorldItem): void {
    if (item.kind === ItemKind.Sigil && item.sigilSlimeKind && !item.consumed) {
      item.consumed = true;
      // Spawn friendly slime awaiting pickup & deployment per 5-step activation procedure
      const summoned = new Slime(item.sigilSlimeKind, item.x, item.y, false);
      this.slimes.push(summoned);
      this.notify(`Summoned ${summoned.displayName}! Pick it up and drop it to activate.`);
    }
  }

  private loop = (timestamp: number): void => {
    if (!this.running || this.destroyed) return;
    const rawDt = (timestamp - this.lastTimestamp) / 1000;
    this.lastTimestamp = timestamp;
    // Clamp delta time to maintain collision stability across tab switches
    const dt = Math.min(0.05, Math.max(0.0001, rawDt));

    this.update(dt);
    this.render();

    this.rafId = requestAnimationFrame(this.loop);
  };

  private update(dt: number): void {
    if (this.statusTimer > 0) {
      this.statusTimer = Math.max(0, this.statusTimer - dt);
      if (this.statusTimer === 0) {
        this.statusMessage = null;
      }
    }

    // Cancel aiming if player lost carried object (e.g. forced drop of Curnocopia)
    if (this.isAiming && !this.player.isCarrying) {
      this.isAiming = false;
    }

    if (this.isAiming && this.aimMode === 'desktop' && this.input.hasMousePosition) {
      this.updateDesktopAimOffset(this.input.mouseScreen.x, this.input.mouseScreen.y);
    }

    // 1. Apply puddle speed modifiers from centralized CollisionSystem
    const collisionWorld = {
      player: this.player,
      slimes: this.slimes,
      items: this.items,
      staticObstacles: this.staticObstacles,
      wallBarrier: this.wallBarrier,
      moatPuddle: this.moatPuddle,
      fireballs: this.fireballs,
      onReaction: (a: Slime, b: Slime) => this.recordReaction(a, b),
      onFireballDetonate: (x: number, y: number, stunRadius: number) => {
        this.stunPulses.push({
          x,
          y,
          radius: stunRadius,
          remaining: GAME_CONFIG.stunPulseVisualDuration,
          duration: GAME_CONFIG.stunPulseVisualDuration,
        });
      },
      onForcedDropCurnocopia: () => {
        this.isAiming = false;
        this.notify('Gray Slime bumped you — dropped the Curnocopia!');
      },
      onSlimeGrown: (slime: Slime, item: WorldItem, deltaRadius: number) => {
        if (deltaRadius > 0.05) {
          this.notify(
            `${slime.displayName} ate ${item.displayName}! Radius: ${Math.round(slime.radius)}`,
          );
        } else {
          this.notify(`${slime.displayName} is already at max size!`);
        }
      },
    };
    this.collision.applyEnvironmentModifiers(collisionWorld);

    // 2. Player movement input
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

    // 3. Enemy AI (pursue Curnocopia with obstacle avoidance around solid circles)
    const avoidanceObstacles: CircleBody[] = [
      ...this.staticObstacles,
      ...this.items.filter((i) => i.blocksMovement),
    ];
    updateEnemyAI(this.slimes, this.getCurnocopiaPosition(), avoidanceObstacles);

    // 4. Friendly slime autonomous behaviors
    const behaviorCtx = this.getBehaviorContext();
    for (const slime of this.slimes) {
      updateFriendlySlime(dt, slime, behaviorCtx);
    }

    // 5. Integrate slime motion and run onSlimeDeploy when throw arcs finish landing
    for (const slime of this.slimes) {
      const wasProjectile = slime.isProjectile;
      const landed = slime.updateMotion(dt);
      if (landed) {
        if (wasProjectile) {
          this.collision.checkLandingReactions(slime, collisionWorld);
        }
        onSlimeDeploy(slime, behaviorCtx);
      }
    }

    // 6. Integrate item throw arcs and process landed Sigils
    for (const item of this.items) {
      const landed = item.update(dt);
      if (landed) {
        this.handleItemLanded(item);
      }
    }

    // 7. Advance fireball projectiles
    for (const fb of this.fireballs) {
      if (!fb.alive) continue;
      const dx = fb.vx * dt;
      const dy = fb.vy * dt;
      fb.x += dx;
      fb.y += dy;
      fb.traveled += Math.hypot(dx, dy);
    }

    // 8. Resolve all circular collisions centrally
    this.collision.resolve(dt, collisionWorld);

    // 9. Remove consumed items, finished fireballs, expired stun rings
    this.items = this.items.filter((i) => !i.consumed);
    this.fireballs = this.fireballs.filter((f) => f.alive);
    for (const pulse of this.stunPulses) {
      pulse.remaining -= dt;
    }
    this.stunPulses = this.stunPulses.filter((p) => p.remaining > 0);

    // 10. Camera tracks player clamped inside finite map bounds
    this.camera.centerOn(this.player.x, this.player.y, dt);

    // 11. Throttled HUD update for React overlay
    this.hudSyncTimer += dt;
    if (this.hudSyncTimer >= 0.08) {
      this.hudSyncTimer = 0;
      this.emitHud();
    }
  }

  private emitHud(): void {
    const pickable = this.findClosestPickable();
    let enemyCount = 0;
    let friendlyCount = 0;
    for (const s of this.slimes) {
      if (s.isEnemy) enemyCount++;
      else friendlyCount++;
    }

    this.callbacks.onHudUpdate({
      holdingLabel: this.player.holdingLabel,
      holdingHint: this.player.holdingHint,
      holdingKind: this.player.carriedSlime
        ? 'slime'
        : this.player.carriedItem
          ? 'item'
          : 'none',
      canPickUpLabel: pickable ? pickable.label : null,
      isAiming: this.isAiming,
      flightTimer: this.player.flightTimer,
      isActivelyFlying: this.player.isActivelyFlying,
      isHoldingCurnocopia: this.player.isHoldingCurnocopia,
      enemyCount,
      friendlyCount,
      statusMessage: this.statusMessage,
    });
  }

  // ===================== RENDERING (Bare-Bones Readable Prototype) =====================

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

  private drawLabel(text: string, x: number, y: number, color = '#18181b', bgAlpha = 0.78): void {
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

  private render(): void {
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // Outer backdrop beyond finite world boundaries
    ctx.fillStyle = '#3f3f46';
    ctx.fillRect(0, 0, this.cssWidth, this.cssHeight);

    ctx.save();
    ctx.translate(-Math.round(this.camera.x), -Math.round(this.camera.y));

    this.renderFloorAndBounds();
    this.renderSpawnPads();
    this.renderMoatPuddle();
    this.renderStunPulses();
    this.renderStaticObstacles();
    this.renderWallBarrier();
    this.renderItems();
    this.renderSlimes();
    this.renderFireballs();
    this.renderPlayer();
    this.renderPickupHint();
    this.renderPointerMoveTarget();
    this.renderAimOverlay();

    ctx.restore();

    this.renderOffscreenCurnocopiaArrow();
  }

  private renderFloorAndBounds(): void {
    const ctx = this.ctx;
    const w = GAME_CONFIG.worldWidth;
    const h = GAME_CONFIG.worldHeight;
    const grid = GAME_CONFIG.gridSize;

    ctx.fillStyle = '#eef0e8';
    ctx.fillRect(0, 0, w, h);

    // Bare-bones coordinate reference grid
    ctx.strokeStyle = '#dcdfd3';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = grid; x < w; x += grid) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
    }
    for (let y = grid; y < h; y += grid) {
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.stroke();

    // Visible finite map boundary
    ctx.strokeStyle = '#18181b';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, w - 6, h - 6);
  }

  private renderSpawnPads(): void {
    const ctx = this.ctx;
    for (const pad of this.spawnPoints) {
      ctx.save();
      ctx.strokeStyle =
        pad.kind === 'enemy'
          ? 'rgba(220, 38, 38, 0.35)'
          : pad.kind === 'curnocopia'
            ? 'rgba(180, 83, 9, 0.45)'
            : 'rgba(37, 99, 235, 0.35)';
      ctx.fillStyle =
        pad.kind === 'enemy'
          ? 'rgba(220, 38, 38, 0.06)'
          : pad.kind === 'curnocopia'
            ? 'rgba(245, 158, 11, 0.1)'
            : 'rgba(37, 99, 235, 0.06)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(pad.x, pad.y, 40, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = 'rgba(24, 24, 27, 0.55)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(pad.label, pad.x, pad.y + 44);
      ctx.restore();
    }
  }

  private renderMoatPuddle(): void {
    if (!this.moatPuddle) return;
    const { x, y, radius } = this.moatPuddle;
    const ctx = this.ctx;

    ctx.save();
    ctx.fillStyle = 'rgba(74, 139, 224, 0.24)';
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    this.sprites.draw(ctx, 'moatPuddle', x, y, radius * 1.65, '#4a8be0', {
      alpha: 0.78,
      widthOverride: radius * 1.68,
      heightOverride: radius * 0.58,
    });

    this.drawDashedCircle(x, y, radius, GAME_CONFIG.hitboxFriendlyColor, 2, [8, 6]);
    this.drawLabel('Moat Puddle (slow)', x, y + radius + 4, '#1d4ed8');
  }

  private renderStunPulses(): void {
    const ctx = this.ctx;
    for (const pulse of this.stunPulses) {
      const alpha = Math.max(0, pulse.remaining / pulse.duration);
      ctx.save();
      ctx.fillStyle = `rgba(245, 158, 11, ${0.22 * alpha})`;
      ctx.beginPath();
      ctx.arc(pulse.x, pulse.y, pulse.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      this.drawDashedCircle(
        pulse.x,
        pulse.y,
        pulse.radius,
        `rgba(217, 119, 6, ${alpha})`,
        2.5,
        [6, 4],
      );
      this.drawLabel('STUN AoE', pulse.x, pulse.y - 8, '#92400e', 0.85 * alpha);
    }
  }

  private renderStaticObstacles(): void {
    for (const obs of this.staticObstacles) {
      this.sprites.draw(this.ctx, 'obstacle', obs.x, obs.y, obs.radius * 1.85, '#7c4a21');
      this.drawDashedCircle(obs.x, obs.y, obs.radius, GAME_CONFIG.hitboxFriendlyColor);
    }
  }

  private renderWallBarrier(): void {
    if (!this.wallBarrier) return;
    const b = this.wallBarrier;
    this.sprites.draw(this.ctx, 'wallSlimeGray', b.x, b.y, b.radius * 2.0, '#9ca3af');
    this.drawDashedCircle(b.x, b.y, b.radius, GAME_CONFIG.hitboxFriendlyColor, 2.5, [6, 4]);
    this.drawLabel('Wall Barrier', b.x, b.y + b.radius + 4, '#334155');
  }

  private renderItems(): void {
    for (const item of this.items) {
      if (item.carried) continue;

      if (item.kind === ItemKind.Curnocopia) {
        this.ctx.save();
        this.ctx.fillStyle = 'rgba(250, 204, 21, 0.24)';
        this.ctx.beginPath();
        this.ctx.arc(item.x, item.y, item.radius + 7, 0, Math.PI * 2);
        this.ctx.fill();
        this.ctx.restore();
      }

      if (item.badgeColor) {
        // Subtle color ring inside sigil hitbox to distinguish each slime's sigil quickly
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
        item.spriteKey,
        item.x,
        item.y - item.visualHeight,
        item.radius * 1.95,
        item.fallbackColor,
      );

      this.drawDashedCircle(item.x, item.y, item.radius, GAME_CONFIG.hitboxFriendlyColor);

      if (item.kind === ItemKind.Sigil) {
        this.drawLabel(item.displayName, item.x, item.y + item.radius + 4, item.badgeColor ?? '#18181b');
      } else if (item.kind === ItemKind.Curnocopia) {
        this.drawLabel('CURNOCOPIA', item.x, item.y + item.radius + 5, '#92400e');
      } else if (item.kind !== ItemKind.Stone) {
        this.drawLabel(item.displayName, item.x, item.y + item.radius + 3, '#18181b', 0.72);
      } else {
        this.drawLabel('Stone', item.x, item.y + item.radius + 3, '#44403c', 0.6);
      }
    }
  }

  private renderSlimes(): void {
    for (const slime of this.slimes) {
      if (slime.carried) continue;

      // Fireball Slime detection range hint (very faint ring when deployed)
      if (slime.kind === SlimeKind.Fireball && slime.deployed && !slime.inThrowArc) {
        this.drawDashedCircle(
          slime.x,
          slime.y,
          GAME_CONFIG.fireballRange,
          'rgba(37, 99, 235, 0.16)',
          1,
          [8, 8],
        );
      }

      const drawY = slime.y - slime.visualHeight;
      this.sprites.draw(
        this.ctx,
        slime.spriteKey,
        slime.x,
        drawY,
        slime.radius * 2.05,
        slime.fallbackColor,
      );

      // Visible debug circular hitbox: RED for enemies, BLUE for friendly entities
      const hitboxColor = slime.isEnemy
        ? GAME_CONFIG.hitboxEnemyColor
        : GAME_CONFIG.hitboxFriendlyColor;
      this.drawDashedCircle(slime.x, slime.y, slime.radius, hitboxColor);

      // Status text above slime
      if (slime.isStunned) {
        this.drawLabel(`STUN ${slime.stunTimer.toFixed(1)}s`, slime.x, drawY - slime.radius - 18, '#b45309');
      } else if (slime.squeezingWall) {
        this.drawLabel('SQUEEZING', slime.x, drawY - slime.radius - 18, '#dc2626');
      } else if (slime.isCharging) {
        this.drawLabel('CHARGE', slime.x, drawY - slime.radius - 18, '#9a3412');
      } else if (slime.isPinkyBouncing) {
        this.drawLabel(`BOUNCE (${slime.bouncesRemaining})`, slime.x, drawY - slime.radius - 18, '#a21caf');
      }

      // Identity label below slime
      let label = slime.displayName;
      if (!slime.isEnemy && !slime.deployed && !slime.inThrowArc) {
        label = `${slime.displayName} (pick up)`;
      } else if (slime.growthCount > 0) {
        label = `${slime.displayName} (r:${Math.round(slime.radius)})`;
      }
      this.drawLabel(
        label,
        slime.x,
        slime.y + slime.radius + 4,
        slime.isEnemy ? '#b91c1c' : '#1d4ed8',
      );
    }
  }

  private renderFireballs(): void {
    for (const fb of this.fireballs) {
      const angle = Math.atan2(fb.vy, fb.vx) + Math.PI;
      this.sprites.draw(this.ctx, 'fireball', fb.x, fb.y, fb.radius * 2.4, '#dc2626', {
        rotation: angle,
      });
      this.drawDashedCircle(fb.x, fb.y, fb.radius, GAME_CONFIG.hitboxFriendlyColor);
    }
  }

  private renderPlayer(): void {
    const p = this.player;
    const lift = p.isActivelyFlying ? 18 : 0;

    if (p.isActivelyFlying) {
      this.ctx.save();
      this.ctx.fillStyle = 'rgba(2, 132, 199, 0.22)';
      this.ctx.beginPath();
      this.ctx.arc(p.x, p.y, p.radius + 5, 0, Math.PI * 2);
      this.ctx.fill();
      this.ctx.restore();
    }

    this.sprites.draw(this.ctx, 'player', p.x, p.y - lift, p.radius * 2.15, '#1f2937');
    this.drawDashedCircle(p.x, p.y, p.radius, GAME_CONFIG.hitboxFriendlyColor, 2.2);

    // Draw carried object above player's head
    if (p.carriedItem) {
      this.sprites.draw(
        this.ctx,
        p.carriedItem.spriteKey,
        p.x,
        p.y - p.radius - 20 - lift,
        Math.min(44, p.carriedItem.radius * 1.75),
        p.carriedItem.fallbackColor,
      );
    } else if (p.carriedSlime) {
      this.sprites.draw(
        this.ctx,
        p.carriedSlime.spriteKey,
        p.x,
        p.y - p.radius - 22 - lift,
        Math.min(58, p.carriedSlime.radius * 1.6),
        p.carriedSlime.fallbackColor,
      );
    }

    if (p.isActivelyFlying) {
      this.drawLabel(
        `FLYING ${p.flightTimer.toFixed(1)}s`,
        p.x,
        p.y - p.radius - 58 - lift,
        '#0369a1',
      );
    } else if (p.flightTimer > 0) {
      this.drawLabel(
        `FLIGHT READY ${p.flightTimer.toFixed(1)}s`,
        p.x,
        p.y - p.radius - 42,
        '#0369a1',
      );
    }

    this.drawLabel('Player', p.x, p.y + p.radius + 4, '#1d4ed8');
  }

  private renderPickupHint(): void {
    const candidate = this.findClosestPickable();
    if (!candidate) return;
    const target = candidate.slime ?? candidate.item;
    if (!target) return;

    this.ctx.save();
    this.ctx.strokeStyle = '#16a34a';
    this.ctx.lineWidth = 2.5;
    this.ctx.beginPath();
    this.ctx.arc(target.x, target.y, target.radius + 6, 0, Math.PI * 2);
    this.ctx.stroke();
    this.ctx.restore();
  }

  private renderPointerMoveTarget(): void {
    if (!this.input.isPointerMoveActive() || !this.input.hasMousePosition) return;
    const pt = this.camera.screenToWorld(this.input.mouseScreen.x, this.input.mouseScreen.y);
    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = 'rgba(37, 99, 235, 0.55)';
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

    // Allowed maximum drop / throw radius
    ctx.save();
    ctx.fillStyle = 'rgba(37, 99, 235, 0.05)';
    ctx.beginPath();
    ctx.arc(p.x, p.y, maxDist, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    this.drawDashedCircle(p.x, p.y, maxDist, 'rgba(37, 99, 235, 0.65)', 2, [8, 6]);

    // Optional footprint preview for Moat and Wall slimes
    if (p.carriedSlime?.kind === SlimeKind.Moat) {
      this.drawDashedCircle(
        target.x,
        target.y,
        GAME_CONFIG.moatPuddleRadius,
        'rgba(74, 139, 224, 0.45)',
        1.5,
        [6, 6],
      );
    } else if (p.carriedSlime?.kind === SlimeKind.Wall) {
      const r = Math.max(GAME_CONFIG.wallBarrierRadius, p.carriedSlime.radius + 10);
      this.drawDashedCircle(target.x, target.y, r, 'rgba(71, 85, 105, 0.55)', 1.5, [5, 5]);
    }

    // Aim line
    ctx.save();
    ctx.strokeStyle = '#1d4ed8';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(target.x, target.y);
    ctx.stroke();
    ctx.setLineDash([]);

    // Circular targeting marker
    const markerRadius = p.carriedSlime?.radius ?? p.carriedItem?.radius ?? 20;
    ctx.fillStyle = 'rgba(37, 99, 235, 0.2)';
    ctx.beginPath();
    ctx.arc(target.x, target.y, markerRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#1d4ed8';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Crosshair center dot
    ctx.fillStyle = '#1d4ed8';
    ctx.beginPath();
    ctx.arc(target.x, target.y, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const actionText =
      p.carriedSlime?.kind === SlimeKind.Pinky
        ? 'THROW PINKY'
        : p.carriedItem?.kind === ItemKind.Sigil
          ? 'SUMMON HERE'
          : 'DROP HERE';
    this.drawLabel(actionText, target.x, target.y + markerRadius + 6, '#1d4ed8', 0.9);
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
    const iy = Math.max(76, Math.min(this.cssHeight - 76, cy + Math.sin(angle) * (cy - 76)));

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
    this.drawLabel('Curnocopia', ix, iy + 13, '#92400e', 0.85);
  }
}
