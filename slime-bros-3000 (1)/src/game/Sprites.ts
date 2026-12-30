import { SlimeKind, SpriteKey } from './types';

export const SPRITE_SHEET_V2_URL = '/assets/aistudio/Slime_Bros_3000.2_f785f030.png';
export const SPRITE_SHEET_V1_URL = '/assets/aistudio/Slime_Bros_3000_ea95cdbd.png';

interface SpriteRect {
  sheet: 'v1' | 'v2';
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

const SPRITE_RECTS: Record<SpriteKey, SpriteRect> = {
  // === V2 Sprite Sheet (1024x1024) ===
  moatIdle: { sheet: 'v2', sx: 8, sy: 16, sw: 112, sh: 100 },
  moatSad: { sheet: 'v2', sx: 136, sy: 12, sw: 112, sh: 72 },
  moatPuddle: { sheet: 'v2', sx: 264, sy: 8, sw: 240, sh: 236 },
  bigBagaIdle: { sheet: 'v2', sx: 520, sy: 64, sw: 240, sh: 172 },
  bigBagaAlt: { sheet: 'v2', sx: 776, sy: 40, sw: 240, sh: 192 },
  fireballIdle: { sheet: 'v2', sx: 20, sy: 144, sw: 88, sh: 88 },
  fireballFire: { sheet: 'v2', sx: 144, sy: 144, sw: 88, sh: 88 },
  pinkyIdle: { sheet: 'v2', sx: 24, sy: 296, sw: 84, sh: 68 },
  pinkySplat: { sheet: 'v2', sx: 144, sy: 288, sw: 92, sh: 56 },
  pinkyFlyUp: { sheet: 'v2', sx: 276, sy: 280, sw: 84, sh: 72 },
  pinkyFlySide: { sheet: 'v2', sx: 392, sy: 276, sw: 84, sh: 84 },
  wallIdle: { sheet: 'v2', sx: 520, sy: 300, sw: 112, sh: 68 },
  wallHurt: { sheet: 'v2', sx: 656, sy: 296, sw: 100, sh: 56 },
  flyingIdle: { sheet: 'v2', sx: 776, sy: 272, sw: 108, sh: 92 },
  flyingSpin: { sheet: 'v2', sx: 908, sy: 264, sw: 104, sh: 112 },
  grayAngry: { sheet: 'v2', sx: 8, sy: 408, sw: 112, sh: 80 },
  grayShock: { sheet: 'v2', sx: 136, sy: 416, sw: 108, sh: 72 },
  grayTall: { sheet: 'v2', sx: 260, sy: 400, sw: 116, sh: 104 },
  grayCalm: { sheet: 'v2', sx: 400, sy: 412, sw: 100, sh: 92 },
  wallBarrier: { sheet: 'v2', sx: 524, sy: 424, sw: 232, sh: 68 },
  ciceroIdle: { sheet: 'v2', sx: 792, sy: 400, sw: 76, sh: 92 },
  ciceroCharge: { sheet: 'v2', sx: 920, sy: 404, sw: 76, sh: 88 },
  playerIdle: { sheet: 'v2', sx: 32, sy: 524, sw: 64, sh: 96 },
  playerWalk1: { sheet: 'v2', sx: 144, sy: 528, sw: 96, sh: 92 },
  playerWalk2: { sheet: 'v2', sx: 264, sy: 528, sw: 96, sh: 92 },
  playerHold: { sheet: 'v2', sx: 416, sy: 528, sw: 64, sh: 104 },
  playerStun: { sheet: 'v2', sx: 536, sy: 532, sw: 80, sh: 100 },
  lime: { sheet: 'v2', sx: 656, sy: 548, sw: 92, sh: 60 },
  watermelon: { sheet: 'v2', sx: 780, sy: 520, sw: 104, sh: 112 },
  stone: { sheet: 'v2', sx: 12, sy: 672, sw: 108, sh: 68 },
  curnocopiaFull: { sheet: 'v2', sx: 268, sy: 656, sw: 240, sh: 232 },
  curnocopiaDamaged: { sheet: 'v2', sx: 520, sy: 656, sw: 244, sh: 232 },
  stunSwirl: { sheet: 'v2', sx: 784, sy: 656, sw: 100, sh: 100 },

  // === Retained V1 Sprite Sheet (sigil & fireball projectile only; cherries & brown obstacle removed) ===
  sigil: { sheet: 'v1', sx: 8, sy: 392, sw: 88, sh: 112 },
  fireball: { sheet: 'v1', sx: 232, sy: 368, sw: 88, sh: 80 },
};

export const SLIME_SPRITE_MAP: Record<SlimeKind, SpriteKey> = {
  [SlimeKind.Wall]: 'wallIdle',
  [SlimeKind.Moat]: 'moatIdle',
  [SlimeKind.Fireball]: 'fireballIdle',
  [SlimeKind.Flying]: 'flyingIdle',
  [SlimeKind.BigBaga]: 'bigBagaIdle',
  [SlimeKind.CiceroIV]: 'ciceroIdle',
  [SlimeKind.Pinky]: 'pinkyIdle',
  [SlimeKind.Gray]: 'grayAngry',
};

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

export class SpriteAtlas {
  private sprites: Partial<Record<SpriteKey, HTMLCanvasElement>> = {};
  private loaded = false;

  async load(): Promise<void> {
    const [imgV2, imgV1] = await Promise.all([
      loadImage(SPRITE_SHEET_V2_URL),
      loadImage(SPRITE_SHEET_V1_URL),
    ]);

    const keys = Object.keys(SPRITE_RECTS) as SpriteKey[];
    for (const key of keys) {
      const rect = SPRITE_RECTS[key];
      const source = rect.sheet === 'v2' ? imgV2 : imgV1;
      if (!source) continue;

      const canvas = document.createElement('canvas');
      canvas.width = rect.sw;
      canvas.height = rect.sh;
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(source, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, rect.sw, rect.sh);
      this.sprites[key] = canvas;
    }

    this.loaded = Boolean(imgV2 || imgV1);
  }

  isLoaded(): boolean {
    return this.loaded;
  }

  draw(
    ctx: CanvasRenderingContext2D,
    key: SpriteKey,
    cx: number,
    cy: number,
    size: number,
    fallbackColor: string,
    options?: {
      rotation?: number;
      alpha?: number;
      widthOverride?: number;
      heightOverride?: number;
      flipX?: boolean;
      flipY?: boolean;
      scaleX?: number;
      scaleY?: number;
    },
  ): void {
    const sprite = this.sprites[key];
    ctx.save();
    if (options?.alpha !== undefined) {
      ctx.globalAlpha = options.alpha;
    }
    ctx.translate(cx, cy);
    if (options?.rotation) {
      ctx.rotate(options.rotation);
    }
    const sx = (options?.flipX ? -1 : 1) * (options?.scaleX ?? 1);
    const sy = (options?.flipY ? -1 : 1) * (options?.scaleY ?? 1);
    if (sx !== 1 || sy !== 1) {
      ctx.scale(sx, sy);
    }
    if (sprite) {
      ctx.imageSmoothingEnabled = false;
      const scale = size / Math.max(sprite.width, sprite.height);
      const dw = options?.widthOverride ?? sprite.width * scale;
      const dh = options?.heightOverride ?? sprite.height * scale;
      ctx.drawImage(sprite, -dw / 2, -dh / 2, dw, dh);
    } else {
      ctx.fillStyle = fallbackColor;
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#111827';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();
  }
}
