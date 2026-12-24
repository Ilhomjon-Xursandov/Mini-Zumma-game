import { SoundEngine } from './audio';
import { LEVELS, TrackPath } from './tracks';
import {
  ActiveEffects,
  BonusCoin,
  Bullet,
  FloatingText,
  GameState,
  HudSnapshot,
  LevelConfig,
  MARBLE_PALETTES,
  MARBLE_RADIUS,
  MARBLE_SPACING,
  Marble,
  MarbleColor,
  POWERUP_META,
  Particle,
  PowerUpType,
  VIRTUAL_HEIGHT,
  VIRTUAL_WIDTH,
} from './types';

const STORAGE_KEY = 'mini_zumma_save_v1';
const BULLET_SPEED = 940;
const SHOOT_COOLDOWN = 0.2;
const MAX_LIVES = 3;

interface SaveData {
  highScore: number;
  unlockedLevel: number;
  muted: boolean;
}

function loadSave(): SaveData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { highScore: 0, unlockedLevel: 0, muted: false };
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    return {
      highScore: typeof parsed.highScore === 'number' && parsed.highScore >= 0 ? parsed.highScore : 0,
      unlockedLevel:
        typeof parsed.unlockedLevel === 'number' && parsed.unlockedLevel >= 0
          ? Math.min(LEVELS.length - 1, Math.floor(parsed.unlockedLevel))
          : 0,
      muted: Boolean(parsed.muted),
    };
  } catch {
    return { highScore: 0, unlockedLevel: 0, muted: false };
  }
}

function persistSave(data: SaveData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // ignore storage quota / privacy errors
  }
}

export class ZumaEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private onHudUpdate: (snapshot: HudSnapshot) => void;
  private sound: SoundEngine;
  private bgImage: HTMLImageElement;
  private bgLoaded = false;

  private rafId: number | null = null;
  private lastTimestamp = 0;
  private hudEmitAccum = 0;
  private globalTime = 0;

  private state: GameState = 'TITLE_MENU';
  private save: SaveData;

  private levelIndex = 0;
  private level: LevelConfig = LEVELS[0];
  private track: TrackPath = new TrackPath(LEVELS[0].controlPoints);

  private score = 0;
  private levelScore = 0;
  private levelTimeSec = 0;
  private levelBonus = 0;
  private lives = MAX_LIVES;
  private comboBest = 1;

  private nextMarbleId = 1;
  private marbles: Marble[] = [];
  private spawnedTotal = 0;
  private clearedCount = 0;
  private spawningDone = false;
  private introActive = true;
  private zumaAnnounced = false;
  private powerUpSpawnCooldown = 11;
  private coinSpawnCooldown = 14;
  private coin: BonusCoin | null = null;

  private shooterAngle = -Math.PI / 2;
  private currentColor: MarbleColor = 'ruby';
  private nextColor: MarbleColor = 'turquoise';
  private swapAnim = 0; // 0..1 transition
  private recoil = 0; // 0..1 kickback
  private shootCooldown = 0;
  private pointerX = VIRTUAL_WIDTH / 2;
  private pointerY = VIRTUAL_HEIGHT / 2 - 140;

  private bullets: Bullet[] = [];
  private particles: Particle[] = [];
  private floatingTexts: FloatingText[] = [];
  private effects: ActiveEffects = { reverse: 0, slow: 0, accuracy: 0 };

  private shakeTime = 0;
  private shakeStrength = 0;
  private hitPause = 0;

  // Gap pullback chain tracking
  private pendingComboChain = 0;
  private lastCollapseIndex = -1;

  // Loss / Win transition animations
  private pitSwallowActive = false;
  private pitSwallowTimer = 0;
  private winTrailActive = false;
  private winTrailDist = 0;
  private winTrailTimer = 0;

  // Precomputed track path cache for offscreen speed
  private trackOutlineCanvas: HTMLCanvasElement;

  constructor(
    canvas: HTMLCanvasElement,
    onHudUpdate: (snapshot: HudSnapshot) => void,
    bgImageUrl: string
  ) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Canvas 2D context is not available.');
    }
    this.ctx = context;
    this.onHudUpdate = onHudUpdate;

    this.save = loadSave();
    this.sound = new SoundEngine(this.save.muted);

    this.trackOutlineCanvas = document.createElement('canvas');
    this.trackOutlineCanvas.width = VIRTUAL_WIDTH;
    this.trackOutlineCanvas.height = VIRTUAL_HEIGHT;

    this.bgImage = new Image();
    this.bgImage.crossOrigin = 'anonymous';
    this.bgImage.onload = () => {
      this.bgLoaded = true;
    };
    this.bgImage.src = bgImageUrl;

    this.setupLevel(0, false);
    this.emitHud(true);
  }

  public start(): void {
    if (this.rafId !== null) return;
    this.lastTimestamp = performance.now();
    const tick = (now: number) => {
      const rawDt = (now - this.lastTimestamp) / 1000;
      this.lastTimestamp = now;
      const dt = Math.min(0.05, Math.max(0.001, rawDt));

      this.update(dt);
      this.render();

      this.hudEmitAccum += dt;
      if (this.hudEmitAccum >= 0.08) {
        this.hudEmitAccum = 0;
        this.emitHud(false);
      }
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public startNewGame(startLevelIndex = 0): void {
    this.sound.unlock();
    this.score = 0;
    this.lives = MAX_LIVES;
    this.comboBest = 1;
    this.setupLevel(Math.max(0, Math.min(LEVELS.length - 1, startLevelIndex)), true);
    this.state = 'PLAYING';
    this.sound.playSwap();
    this.emitHud(true);
  }

  public restartCurrentLevel(): void {
    this.sound.unlock();
    this.score = Math.max(0, this.score - this.levelScore);
    this.lives = MAX_LIVES;
    this.setupLevel(this.levelIndex, true);
    this.state = 'PLAYING';
    this.sound.playSwap();
    this.emitHud(true);
  }

  public nextLevel(): void {
    this.sound.unlock();
    if (this.levelIndex + 1 < LEVELS.length) {
      this.setupLevel(this.levelIndex + 1, true);
      this.state = 'PLAYING';
      this.sound.playSwap();
    } else {
      this.state = 'VICTORY';
      this.sound.playLevelWin();
    }
    this.emitHud(true);
  }

  public returnToTitle(): void {
    this.state = 'TITLE_MENU';
    this.setupLevel(0, false);
    this.emitHud(true);
  }

  public togglePause(): void {
    if (this.state === 'PLAYING') {
      this.state = 'PAUSED';
      this.emitHud(true);
    } else if (this.state === 'PAUSED') {
      this.state = 'PLAYING';
      this.lastTimestamp = performance.now();
      this.emitHud(true);
    }
  }

  public toggleMute(): void {
    this.sound.unlock();
    this.save.muted = this.sound.toggleMute();
    persistSave(this.save);
    this.emitHud(true);
  }

  public swapShooterColors(): void {
    if (this.state !== 'PLAYING' || this.pitSwallowActive || this.winTrailActive) return;
    this.sound.unlock();
    const tmp = this.currentColor;
    this.currentColor = this.nextColor;
    this.nextColor = tmp;
    this.swapAnim = 1;
    this.sound.playSwap();
  }

  public handlePointerMove(clientX: number, clientY: number): void {
    const pt = this.clientToVirtual(clientX, clientY);
    this.pointerX = pt.x;
    this.pointerY = pt.y;
    const dx = pt.x - this.level.shooter.x;
    const dy = pt.y - this.level.shooter.y;
    if (Math.hypot(dx, dy) > 8) {
      this.shooterAngle = Math.atan2(dy, dx);
    }
  }

  public handlePointerShoot(clientX: number, clientY: number): void {
    if (this.state !== 'PLAYING' || this.pitSwallowActive || this.winTrailActive) return;
    this.sound.unlock();
    const pt = this.clientToVirtual(clientX, clientY);
    this.pointerX = pt.x;
    this.pointerY = pt.y;
    const dx = pt.x - this.level.shooter.x;
    const dy = pt.y - this.level.shooter.y;
    const distFromCenter = Math.hypot(dx, dy);

    // Clicking directly on the turret swaps colors
    if (distFromCenter < 34) {
      this.swapShooterColors();
      return;
    }

    this.shooterAngle = Math.atan2(dy, dx);
    this.fireBullet();
  }

  public fireCurrentAngle(): void {
    if (this.state !== 'PLAYING' || this.pitSwallowActive || this.winTrailActive) return;
    this.sound.unlock();
    this.fireBullet();
  }

  private clientToVirtual(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return { x: VIRTUAL_WIDTH / 2, y: VIRTUAL_HEIGHT / 2 };
    }
    return {
      x: ((clientX - rect.left) / rect.width) * VIRTUAL_WIDTH,
      y: ((clientY - rect.top) / rect.height) * VIRTUAL_HEIGHT,
    };
  }

  private setupLevel(index: number, resetTimers: boolean): void {
    this.levelIndex = index;
    this.level = LEVELS[index];
    this.track = new TrackPath(this.level.controlPoints);
    this.prerenderTrack();

    this.marbles = [];
    this.bullets = [];
    this.particles = [];
    this.floatingTexts = [];
    this.coin = null;
    this.effects = { reverse: 0, slow: 0, accuracy: 0 };
    this.levelScore = 0;
    this.levelTimeSec = 0;
    this.levelBonus = 0;
    this.spawnedTotal = 0;
    this.clearedCount = 0;
    this.spawningDone = false;
    this.introActive = true;
    this.zumaAnnounced = false;
    this.pendingComboChain = 0;
    this.lastCollapseIndex = -1;
    this.pitSwallowActive = false;
    this.pitSwallowTimer = 0;
    this.winTrailActive = false;
    this.winTrailTimer = 0;
    this.shakeTime = 0;
    this.hitPause = 0;
    this.shootCooldown = resetTimers ? 0.25 : 0;
    this.powerUpSpawnCooldown = 9 + Math.random() * 5;
    this.coinSpawnCooldown = 13 + Math.random() * 7;

    // Seed initial marble chain positioned neatly behind/at start
    const initial = this.level.initialCount;
    for (let i = 0; i < initial; i++) {
      const color = this.pickInitialColor(i);
      const dist = i * MARBLE_SPACING - (initial - 1) * MARBLE_SPACING;
      this.marbles.push({
        id: this.nextMarbleId++,
        color,
        dist: resetTimers ? dist : 140 + i * MARBLE_SPACING,
        visualOffset: 0,
        scale: 1,
        powerUp: null,
        powerUpTimer: 0,
        flash: 0,
      });
      this.spawnedTotal++;
    }

    // Put a friendly preview on Title Menu with one gleaming power-up marble
    if (!resetTimers && this.marbles.length > 8) {
      this.marbles[Math.floor(this.marbles.length * 0.65)].powerUp = 'bomb';
      this.marbles[Math.floor(this.marbles.length * 0.35)].powerUp = 'reverse';
    }

    this.currentColor = this.pickShooterColor();
    this.nextColor = this.pickShooterColor();
    if (this.nextColor === this.currentColor && this.level.colors.length > 1) {
      this.nextColor = this.pickShooterColor(this.currentColor);
    }
    this.shooterAngle = -Math.PI / 2;
  }

  private prerenderTrack(): void {
    const tctx = this.trackOutlineCanvas.getContext('2d');
    if (!tctx) return;
    tctx.clearRect(0, 0, VIRTUAL_WIDTH, VIRTUAL_HEIGHT);

    const pts = this.track.samples;
    if (pts.length < 2) return;

    const tracePath = () => {
      tctx.beginPath();
      tctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) {
        tctx.lineTo(pts[i].x, pts[i].y);
      }
    };

    tctx.lineCap = 'round';
    tctx.lineJoin = 'round';

    // Outer carved stone shadow halo
    tracePath();
    tctx.strokeStyle = 'rgba(4, 9, 13, 0.72)';
    tctx.lineWidth = MARBLE_RADIUS * 2 + 24;
    tctx.stroke();

    // Raised carved limestone rim
    tracePath();
    tctx.strokeStyle = '#5c4b37';
    tctx.lineWidth = MARBLE_RADIUS * 2 + 16;
    tctx.stroke();

    // Inner bevel highlight
    tracePath();
    tctx.strokeStyle = '#8b7152';
    tctx.lineWidth = MARBLE_RADIUS * 2 + 10;
    tctx.stroke();

    // Deep recessed groove floor
    tracePath();
    tctx.strokeStyle = '#18242e';
    tctx.lineWidth = MARBLE_RADIUS * 2 + 4;
    tctx.stroke();

    // Subtle dark inner center track channel
    tracePath();
    tctx.strokeStyle = '#0f1820';
    tctx.lineWidth = 14;
    tctx.stroke();

    // Directional brass-tinted chevron dashes along the floor
    tctx.save();
    tctx.strokeStyle = 'rgba(217, 165, 76, 0.25)';
    tctx.lineWidth = 2.2;
    tctx.lineCap = 'round';
    for (let d = 56; d < this.track.totalLength - 48; d += 76) {
      const s = this.track.getPointAt(d);
      tctx.save();
      tctx.translate(s.x, s.y);
      tctx.rotate(s.angle);
      tctx.beginPath();
      tctx.moveTo(-5, -6);
      tctx.lineTo(3, 0);
      tctx.lineTo(-5, 6);
      tctx.stroke();
      tctx.restore();
    }
    tctx.restore();
  }

  private pickInitialColor(index: number): MarbleColor {
    const palette = this.level.colors;
    // Create enjoyable natural pairs (avoiding auto-3-matches at spawn)
    if (index >= 1 && Math.random() < 0.36) {
      const prev = this.marbles[index - 1]?.color;
      const prev2 = this.marbles[index - 2]?.color;
      if (prev && prev !== prev2) {
        return prev;
      }
    }
    const candidates = palette.filter((c) => {
      if (index < 2) return true;
      return !(this.marbles[index - 1]?.color === c && this.marbles[index - 2]?.color === c);
    });
    return candidates[Math.floor(Math.random() * candidates.length)] ?? palette[0];
  }

  private pickNextChainColor(): MarbleColor {
    const palette = this.level.colors;
    const tail = this.marbles[0];
    const tail2 = this.marbles[1];
    if (tail && Math.random() < 0.42 && tail.color !== tail2?.color) {
      return tail.color;
    }
    const candidates = palette.filter(
      (c) => !(tail?.color === c && tail2?.color === c)
    );
    return candidates[Math.floor(Math.random() * candidates.length)] ?? palette[0];
  }

  private pickShooterColor(avoid?: MarbleColor): MarbleColor {
    const present = new Set<MarbleColor>();
    for (const m of this.marbles) {
      present.add(m.color);
    }
    const pool = present.size > 0 ? Array.from(present) : this.level.colors;
    const filtered = avoid && pool.length > 1 ? pool.filter((c) => c !== avoid) : pool;
    return filtered[Math.floor(Math.random() * filtered.length)] ?? this.level.colors[0];
  }

  private ensureValidShooterColors(): void {
    if (this.marbles.length === 0) return;
    const present = new Set(this.marbles.map((m) => m.color));
    if (!present.has(this.currentColor)) {
      this.currentColor = this.pickShooterColor();
    }
    if (!present.has(this.nextColor)) {
      this.nextColor = this.pickShooterColor(this.currentColor);
    }
  }

  private fireBullet(): void {
    if (this.shootCooldown > 0) return;
    const muzzleDist = 36;
    const x = this.level.shooter.x + Math.cos(this.shooterAngle) * muzzleDist;
    const y = this.level.shooter.y + Math.sin(this.shooterAngle) * muzzleDist;

    this.bullets.push({
      x,
      y,
      vx: Math.cos(this.shooterAngle) * BULLET_SPEED,
      vy: Math.sin(this.shooterAngle) * BULLET_SPEED,
      color: this.currentColor,
      trail: [{ x, y }],
    });

    this.recoil = 1;
    this.shootCooldown = SHOOT_COOLDOWN;
    this.currentColor = this.nextColor;
    this.nextColor = this.pickShooterColor();
    this.sound.playShoot();
  }

  private update(dt: number): void {
    this.globalTime += dt;

    // Screen shake decay
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
    }
    if (this.recoil > 0) {
      this.recoil = Math.max(0, this.recoil - dt * 5.8);
    }
    if (this.swapAnim > 0) {
      this.swapAnim = Math.max(0, this.swapAnim - dt * 6.5);
    }

    // Gentle living animation on Title Menu
    if (this.state === 'TITLE_MENU') {
      this.shooterAngle = Math.sin(this.globalTime * 0.45) * 0.85 - Math.PI / 2;
      for (const m of this.marbles) {
        m.dist += 18 * dt;
        if (m.dist > this.track.totalLength - 180) {
          m.dist -= this.track.totalLength - 280;
        }
      }
      this.marbles.sort((a, b) => a.dist - b.dist);
      this.updateParticles(dt);
      return;
    }

    if (this.state !== 'PLAYING') {
      this.updateParticles(dt);
      this.updateFloatingTexts(dt);
      return;
    }

    // Brief hitstop on big combos / bombs for crisp juice
    if (this.hitPause > 0) {
      this.hitPause = Math.max(0, this.hitPause - dt);
      this.updateParticles(dt * 0.4);
      this.updateFloatingTexts(dt);
      return;
    }

    if (this.shootCooldown > 0) {
      this.shootCooldown = Math.max(0, this.shootCooldown - dt);
    }

    // Active effects countdown
    if (this.effects.reverse > 0) this.effects.reverse = Math.max(0, this.effects.reverse - dt);
    if (this.effects.slow > 0) this.effects.slow = Math.max(0, this.effects.slow - dt);
    if (this.effects.accuracy > 0) this.effects.accuracy = Math.max(0, this.effects.accuracy - dt);

    // Handle victory sparkle trail race to the pit
    if (this.winTrailActive) {
      this.winTrailDist += 980 * dt;
      this.winTrailTimer += dt;
      const pt = this.track.getPointAt(Math.min(this.winTrailDist, this.track.totalLength));
      this.spawnSparkles(pt.x, pt.y, '#ffd86b', 3);

      if (this.winTrailDist >= this.track.totalLength) {
        this.winTrailActive = false;
        this.finishLevelWin();
      }
      this.updateParticles(dt);
      this.updateFloatingTexts(dt);
      return;
    }

    // Handle losing a life (marbles rapidly sucked into pit)
    if (this.pitSwallowActive) {
      this.pitSwallowTimer += dt;
      const suckSpeed = 760;
      for (const m of this.marbles) {
        m.dist += suckSpeed * dt;
      }
      while (this.marbles.length > 0 && this.marbles[this.marbles.length - 1].dist >= this.track.totalLength) {
        const gone = this.marbles.pop()!;
        const p = this.track.getPointAt(this.track.totalLength);
        this.spawnMarbleBurst(p.x, p.y, gone.color, 5);
      }

      if (this.pitSwallowTimer > 0.65 || this.marbles.length === 0) {
        this.pitSwallowActive = false;
        this.lives--;
        if (this.lives <= 0) {
          this.saveHighScore();
          this.state = 'GAME_OVER';
          this.emitHud(true);
        } else {
          // Recover gracefully with a fresh safe pushback
          this.recoverAfterLifeLoss();
          this.emitHud(true);
        }
      }
      this.updateParticles(dt);
      this.updateFloatingTexts(dt);
      return;
    }

    this.levelTimeSec += dt;

    // 1. Update bullets (with sub-stepping so fast bullets never tunnel)
    this.updateBullets(dt);

    // 2. Update marble chain movement, gap attraction, and spawning
    this.updateChain(dt);

    // 3. Update bonus coin
    this.updateCoin(dt);

    // 4. Update particles & floating texts
    this.updateParticles(dt);
    this.updateFloatingTexts(dt);
  }

  private recoverAfterLifeLoss(): void {
    this.bullets = [];
    this.effects = { reverse: 0, slow: 0, accuracy: 0 };
    this.introActive = false;

    const respawnCount = Math.min(12, Math.max(8, this.marbles.length));
    this.marbles = [];
    for (let i = 0; i < respawnCount; i++) {
      this.marbles.push({
        id: this.nextMarbleId++,
        color: this.pickInitialColor(i),
        dist: 40 + i * MARBLE_SPACING,
        visualOffset: 0,
        scale: 1,
        powerUp: null,
        powerUpTimer: 0,
        flash: 0,
      });
    }
    this.ensureValidShooterColors();
    this.addFloatingText(
      this.level.shooter.x,
      this.level.shooter.y - 68,
      `Qolgan jon: ${this.lives}`,
      'Qayta urinib koʻring!',
      '#fbbf24',
      1.15
    );
  }

  private updateBullets(dt: number): void {
    const subSteps = 4;
    const subDt = dt / subSteps;

    for (let bi = this.bullets.length - 1; bi >= 0; bi--) {
      const b = this.bullets[bi];
      let hit = false;

      for (let s = 0; s < subSteps; s++) {
        b.x += b.vx * subDt;
        b.y += b.vy * subDt;

        // Check bonus coin hit
        if (this.coin) {
          const dCoin = Math.hypot(b.x - this.coin.x, b.y - this.coin.y);
          if (dCoin <= MARBLE_RADIUS + this.coin.radius) {
            this.collectCoin();
            this.bullets.splice(bi, 1);
            hit = true;
            break;
          }
        }

        // Check collision with chain marbles
        let closestIdx = -1;
        let closestDist = Infinity;
        for (let mi = 0; mi < this.marbles.length; mi++) {
          const m = this.marbles[mi];
          if (m.dist < -MARBLE_RADIUS) continue;
          const pos = this.track.getPointAt(m.dist);
          const d = Math.hypot(b.x - pos.x, b.y - pos.y);
          if (d < MARBLE_RADIUS * 1.88 && d < closestDist) {
            closestDist = d;
            closestIdx = mi;
          }
        }

        if (closestIdx !== -1) {
          this.insertBulletAt(b, closestIdx);
          this.bullets.splice(bi, 1);
          hit = true;
          break;
        }
      }

      if (!hit) {
        b.trail.push({ x: b.x, y: b.y });
        if (b.trail.length > 7) b.trail.shift();

        // Remove if off-screen
        if (
          b.x < -60 ||
          b.x > VIRTUAL_WIDTH + 60 ||
          b.y < -60 ||
          b.y > VIRTUAL_HEIGHT + 60
        ) {
          this.bullets.splice(bi, 1);
        }
      }
    }
  }

  private insertBulletAt(bullet: Bullet, hitIdx: number): void {
    const hitMarble = this.marbles[hitIdx];
    const hitSample = this.track.getPointAt(hitMarble.dist);
    const tx = Math.cos(hitSample.angle);
    const ty = Math.sin(hitSample.angle);
    const dx = bullet.x - hitSample.x;
    const dy = bullet.y - hitSample.y;
    const dot = dx * tx + dy * ty;

    // Positive dot means bullet landed closer to the front (pit side)
    const insertIdx = dot >= 0 ? hitIdx + 1 : hitIdx;
    const insertDist = dot >= 0 ? hitMarble.dist + MARBLE_SPACING * 0.52 : hitMarble.dist - MARBLE_SPACING * 0.25;

    const newMarble: Marble = {
      id: this.nextMarbleId++,
      color: bullet.color,
      dist: Math.max(0, insertDist),
      visualOffset: 0,
      scale: 0.72,
      powerUp: null,
      powerUpTimer: 0,
      flash: 0.8,
    };

    this.marbles.splice(insertIdx, 0, newMarble);

    // Smoothly enforce spacing forward so neighbor slides out crisply
    for (let i = insertIdx; i < this.marbles.length - 1; i++) {
      const minNext = this.marbles[i].dist + MARBLE_SPACING;
      if (this.marbles[i + 1].dist < minNext) {
        this.marbles[i + 1].dist = minNext;
      }
    }
    // Also nudge behind slightly if inserting at 0
    if (insertIdx > 0) {
      const minCurr = this.marbles[insertIdx - 1].dist + MARBLE_SPACING;
      if (this.marbles[insertIdx].dist < minCurr) {
        const push = minCurr - this.marbles[insertIdx].dist;
        for (let i = insertIdx; i < this.marbles.length; i++) {
          this.marbles[i].dist += push;
        }
      }
    }

    this.sound.playInsert();
    const pos = this.track.getPointAt(newMarble.dist);
    this.spawnSparkles(pos.x, pos.y, MARBLE_PALETTES[newMarble.color].light, 4);

    // Immediately check for 3+ color match
    this.pendingComboChain = 1;
    const matched = this.checkAndPopMatch(insertIdx, 1);
    if (!matched) {
      this.pendingComboChain = 0;
    }
  }

  private checkAndPopMatch(centerIdx: number, combo: number): boolean {
    if (centerIdx < 0 || centerIdx >= this.marbles.length) return false;
    const targetColor = this.marbles[centerIdx].color;

    let left = centerIdx;
    while (left > 0) {
      const prev = this.marbles[left - 1];
      const curr = this.marbles[left];
      if (
        prev.color === targetColor &&
        curr.dist - prev.dist <= MARBLE_SPACING + 4.5
      ) {
        left--;
      } else {
        break;
      }
    }

    let right = centerIdx;
    while (right < this.marbles.length - 1) {
      const curr = this.marbles[right];
      const next = this.marbles[right + 1];
      if (
        next.color === targetColor &&
        next.dist - curr.dist <= MARBLE_SPACING + 4.5
      ) {
        right++;
      } else {
        break;
      }
    }

    const count = right - left + 1;
    if (count < 3) return false;

    const removed = this.marbles.splice(left, count);
    this.clearedCount += removed.length;

    // Average pop position for floating text
    let sumX = 0;
    let sumY = 0;
    const triggeredPowerUps: { type: PowerUpType; x: number; y: number }[] = [];

    for (const m of removed) {
      const p = this.track.getPointAt(m.dist);
      sumX += p.x;
      sumY += p.y;
      this.spawnMarbleBurst(p.x, p.y, m.color, 11);
      if (m.powerUp) {
        triggeredPowerUps.push({ type: m.powerUp, x: p.x, y: p.y });
      }
    }
    const cx = sumX / removed.length;
    const cy = sumY / removed.length;

    // Score calculation with generous combo multipliers
    const basePts = removed.length * 100 + (removed.length > 3 ? (removed.length - 3) * 150 : 0);
    const totalPts = basePts * combo;
    this.addScore(totalPts);
    this.comboBest = Math.max(this.comboBest, combo);

    this.sound.playMatch(combo);
    if (combo >= 2 || removed.length >= 4) {
      this.triggerShake(combo >= 3 ? 7 : 4, 0.16);
      this.hitPause = 0.032;
    }

    const label =
      combo >= 4
        ? `Ajoyib! x${combo}`
        : combo === 3
          ? `Ustoz! x3`
          : combo === 2
            ? `Zoʻr! x2`
            : `+${totalPts}`;
    const sublabel = combo >= 2 ? `+${totalPts}` : undefined;
    this.addFloatingText(
      cx,
      cy - 10,
      label,
      sublabel,
      combo >= 2 ? '#ffd166' : MARBLE_PALETTES[targetColor].light,
      combo >= 2 ? 1.25 : 1.0
    );

    // Shockwave ring
    this.particles.push({
      x: cx,
      y: cy,
      vx: 0,
      vy: 0,
      size: MARBLE_RADIUS * 1.4,
      color: MARBLE_PALETTES[targetColor].light,
      life: 0.28,
      maxLife: 0.28,
      gravity: 0,
      ring: true,
    });

    // Execute any power-ups contained inside the match
    for (const pu of triggeredPowerUps) {
      this.activatePowerUp(pu.type, pu.x, pu.y);
    }

    this.lastCollapseIndex = left;
    this.ensureValidShooterColors();
    this.checkWinOrZumaState(cx, cy);
    return true;
  }

  private activatePowerUp(type: PowerUpType, x: number, y: number): void {
    this.sound.playPowerUp();
    if (type === 'bomb') {
      this.sound.playBomb();
      this.triggerShake(11, 0.34);
      this.hitPause = 0.05;
      const blastRadius = 132;

      // Glowing fire shockwave
      this.particles.push({
        x,
        y,
        vx: 0,
        vy: 0,
        size: blastRadius * 0.28,
        color: '#ff924c',
        life: 0.42,
        maxLife: 0.42,
        gravity: 0,
        ring: true,
      });

      const survivors: Marble[] = [];
      let blastedCount = 0;
      const chainPowerUps: { type: PowerUpType; x: number; y: number }[] = [];

      for (const m of this.marbles) {
        const p = this.track.getPointAt(m.dist);
        if (Math.hypot(p.x - x, p.y - y) <= blastRadius) {
          blastedCount++;
          this.clearedCount++;
          this.spawnMarbleBurst(p.x, p.y, m.color, 10);
          if (m.powerUp && m.powerUp !== 'bomb') {
            chainPowerUps.push({ type: m.powerUp, x: p.x, y: p.y });
          }
        } else {
          survivors.push(m);
        }
      }
      this.marbles = survivors;
      if (blastedCount > 0) {
        const pts = blastedCount * 150;
        this.addScore(pts);
        this.addFloatingText(x, y - 24, 'Bomba!', `+${pts}`, '#ff924c', 1.35);
      }
      for (const cp of chainPowerUps) {
        this.activatePowerUp(cp.type, cp.x, cp.y);
      }
      this.ensureValidShooterColors();
    } else if (type === 'reverse') {
      this.effects.reverse = 3.2;
      this.addFloatingText(x, y - 24, 'Orqaga!', '3 soniya', '#7dd3fc', 1.2);
    } else if (type === 'slow') {
      this.effects.slow = 6.5;
      this.addFloatingText(x, y - 24, 'Sekinlatish!', '6 soniya', '#bef264', 1.2);
    } else if (type === 'accuracy') {
      this.effects.accuracy = 11;
      this.addFloatingText(x, y - 24, 'Aniq nishon!', 'Lazer yoqildi', '#fde047', 1.2);
    }
  }

  private updateChain(dt: number): void {
    // Spawn new marbles from entrance until target reached
    if (!this.spawningDone && this.spawnedTotal < this.level.targetMarbles) {
      if (this.marbles.length === 0 || this.marbles[0].dist >= MARBLE_SPACING) {
        const spawnDist = this.marbles.length > 0 ? this.marbles[0].dist - MARBLE_SPACING : 0;
        this.marbles.unshift({
          id: this.nextMarbleId++,
          color: this.pickNextChainColor(),
          dist: spawnDist,
          visualOffset: 0,
          scale: 1,
          powerUp: null,
          powerUpTimer: 0,
          flash: 0,
        });
        this.spawnedTotal++;
      }
    } else if (!this.spawningDone) {
      this.spawningDone = true;
      if (!this.zumaAnnounced) {
        this.zumaAnnounced = true;
        this.sound.playZumaComplete();
        this.addFloatingText(
          this.level.shooter.x,
          this.level.shooter.y - 78,
          'Oxirgi sharlar!',
          'Maydonni tozalang',
          '#ffd166',
          1.3
        );
      }
    }

    // Periodically enchant an active marble with a helpful power-up
    this.powerUpSpawnCooldown -= dt;
    if (this.powerUpSpawnCooldown <= 0 && this.marbles.length >= 6) {
      this.powerUpSpawnCooldown = 12 + Math.random() * 6;
      const candidates = this.marbles.filter((m) => !m.powerUp && m.dist > 60 && m.dist < this.track.totalLength - 140);
      if (candidates.length > 0) {
        const chosen = candidates[Math.floor(Math.random() * candidates.length)];
        const types: PowerUpType[] = ['bomb', 'reverse', 'slow', 'accuracy'];
        chosen.powerUp = types[Math.floor(Math.random() * types.length)];
        chosen.powerUpTimer = 15;
        chosen.flash = 1;
      }
    }

    // Check win state if chain is empty
    if (this.marbles.length === 0) {
      if (this.spawningDone) {
        this.startWinTrail(0);
      }
      return;
    }

    // Intro roll-in speed check
    if (this.introActive) {
      const lead = this.marbles[this.marbles.length - 1];
      if (lead && lead.dist >= this.level.introDistance) {
        this.introActive = false;
      }
    }

    // Determine effective push speed of the trailing segment
    let moveSpeed = this.level.baseSpeed;
    if (this.introActive) {
      moveSpeed = this.level.introSpeed;
    } else if (this.effects.reverse > 0) {
      moveSpeed = -125;
    } else if (this.effects.slow > 0) {
      moveSpeed = this.level.baseSpeed * 0.34;
    } else if (this.spawningDone) {
      moveSpeed = this.level.baseSpeed * 0.92;
    }

    // Advance trailing marble
    this.marbles[0].dist += moveSpeed * dt;
    if (this.marbles[0].dist < 0 && this.effects.reverse > 0) {
      this.marbles[0].dist = 0;
    }

    // Push forward tightly-packed segments from tail -> head
    for (let i = 0; i < this.marbles.length - 1; i++) {
      const back = this.marbles[i];
      const front = this.marbles[i + 1];
      const gap = front.dist - back.dist;

      if (gap < MARBLE_SPACING) {
        front.dist = back.dist + MARBLE_SPACING;
      } else if (gap > MARBLE_SPACING + 1.5 && this.effects.reverse > 0) {
        // Reverse pulls every marble softly backward too
        front.dist -= 125 * dt;
        if (front.dist - back.dist < MARBLE_SPACING) {
          front.dist = back.dist + MARBLE_SPACING;
        }
      }
    }

    // Magnetic gap pullback when matching colors face each other across a gap!
    let seamToCheck = -1;
    for (let i = this.marbles.length - 2; i >= 0; i--) {
      const back = this.marbles[i];
      const front = this.marbles[i + 1];
      const gap = front.dist - back.dist;

      if (gap > MARBLE_SPACING + 1.2 && back.color === front.color) {
        const pullSpeed = 290;
        // Pull the front segment backward toward the back segment
        const pull = Math.min(gap - MARBLE_SPACING, pullSpeed * dt);
        for (let j = i + 1; j < this.marbles.length; j++) {
          if (j > i + 1 && this.marbles[j].dist - this.marbles[j - 1].dist > MARBLE_SPACING + 1.5) {
            break;
          }
          this.marbles[j].dist -= pull;
        }
        // Check collision seam
        if (front.dist - back.dist <= MARBLE_SPACING + 1.2) {
          front.dist = back.dist + MARBLE_SPACING;
          seamToCheck = i;
          this.sound.playInsert();
          break;
        }
      }
    }

    if (seamToCheck !== -1) {
      this.pendingComboChain = Math.max(2, this.pendingComboChain + 1);
      const popped = this.checkAndPopMatch(seamToCheck, this.pendingComboChain);
      if (!popped) {
        this.pendingComboChain = 0;
      }
      if (this.marbles.length === 0) return;
    }

    // Update per-marble subtle visual animations
    for (const m of this.marbles) {
      if (m.scale < 1) {
        m.scale = Math.min(1, m.scale + dt * 5);
      }
      if (m.flash > 0) {
        m.flash = Math.max(0, m.flash - dt * 2.5);
      }
      if (m.powerUp && m.powerUpTimer > 0) {
        m.powerUpTimer -= dt;
        if (m.powerUpTimer <= 0) {
          m.powerUp = null;
        }
      }
    }

    // Check if the leading marble reached the sinkhole pit
    const lead = this.marbles[this.marbles.length - 1];
    if (lead && lead.dist >= this.track.totalLength - 8) {
      this.pitSwallowActive = true;
      this.pitSwallowTimer = 0;
      this.sound.playDangerLose();
      this.triggerShake(13, 0.45);
    }
  }

  private updateCoin(dt: number): void {
    if (this.coin) {
      this.coin.life -= dt;
      this.coin.pulse += dt * 4.5;
      if (this.coin.life <= 0) {
        this.coin = null;
      }
      return;
    }

    this.coinSpawnCooldown -= dt;
    if (this.coinSpawnCooldown <= 0) {
      this.coinSpawnCooldown = 16 + Math.random() * 10;
      const pos = this.findSafeCoinSpot();
      if (pos) {
        this.coin = {
          x: pos.x,
          y: pos.y,
          radius: 19,
          life: 9,
          maxLife: 9,
          pulse: 0,
        };
      }
    }
  }

  private findSafeCoinSpot(): { x: number; y: number } | null {
    for (let attempt = 0; attempt < 24; attempt++) {
      const x = 190 + Math.random() * (VIRTUAL_WIDTH - 380);
      const y = 130 + Math.random() * (VIRTUAL_HEIGHT - 260);
      if (Math.hypot(x - this.level.shooter.x, y - this.level.shooter.y) < 120) continue;

      let clear = true;
      for (let d = 0; d < this.track.totalLength; d += 34) {
        const pt = this.track.getPointAt(d);
        if (Math.hypot(x - pt.x, y - pt.y) < 42) {
          clear = false;
          break;
        }
      }
      if (clear) return { x, y };
    }
    return null;
  }

  private collectCoin(): void {
    if (!this.coin) return;
    const { x, y } = this.coin;
    this.coin = null;
    this.addScore(500);
    this.sound.playCoin();
    this.spawnSparkles(x, y, '#ffd86b', 18);
    this.addFloatingText(x, y - 14, '+500', 'Oltin tanga!', '#fde047', 1.3);
  }

  private checkWinOrZumaState(lastX: number, lastY: number): void {
    if (this.spawningDone && this.marbles.length === 0 && !this.winTrailActive) {
      // Find approximate dist of last cleared point
      let bestDist = this.track.totalLength * 0.4;
      let bestD = Infinity;
      for (let d = 0; d < this.track.totalLength; d += 24) {
        const pt = this.track.getPointAt(d);
        const distSq = (pt.x - lastX) ** 2 + (pt.y - lastY) ** 2;
        if (distSq < bestD) {
          bestD = distSq;
          bestDist = d;
        }
      }
      this.startWinTrail(bestDist);
    }
  }

  private startWinTrail(startDist: number): void {
    this.winTrailActive = true;
    this.winTrailDist = startDist;
    this.winTrailTimer = 0;
    this.sound.playLevelWin();
  }

  private finishLevelWin(): void {
    const timeBonus = Math.max(200, Math.round((150 - Math.min(130, this.levelTimeSec)) * 12));
    this.levelBonus = timeBonus + this.lives * 300;
    this.addScore(this.levelBonus);

    if (this.levelIndex + 1 > this.save.unlockedLevel && this.levelIndex + 1 < LEVELS.length) {
      this.save.unlockedLevel = this.levelIndex + 1;
    }
    this.saveHighScore();

    if (this.levelIndex + 1 >= LEVELS.length) {
      this.state = 'VICTORY';
    } else {
      this.state = 'ROUND_SUMMARY';
    }
    this.emitHud(true);
  }

  private addScore(points: number): void {
    this.score += points;
    this.levelScore += points;
    if (this.score > this.save.highScore) {
      this.save.highScore = this.score;
    }
  }

  private saveHighScore(): void {
    if (this.score > this.save.highScore) {
      this.save.highScore = this.score;
    }
    persistSave(this.save);
  }

  private triggerShake(strength: number, duration: number): void {
    this.shakeStrength = Math.max(this.shakeStrength, strength);
    this.shakeTime = Math.max(this.shakeTime, duration);
  }

  private spawnMarbleBurst(x: number, y: number, color: MarbleColor, count: number): void {
    const pal = MARBLE_PALETTES[color];
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 75 + Math.random() * 210;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 35,
        size: 3 + Math.random() * 5,
        color: i % 3 === 0 ? pal.light : pal.base,
        life: 0.35 + Math.random() * 0.25,
        maxLife: 0.6,
        gravity: 340,
      });
    }
  }

  private spawnSparkles(x: number, y: number, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 40 + Math.random() * 140;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 2.2 + Math.random() * 3.2,
        color,
        life: 0.26 + Math.random() * 0.22,
        maxLife: 0.48,
        gravity: 90,
      });
    }
  }

  private addFloatingText(
    x: number,
    y: number,
    text: string,
    subtext: string | undefined,
    color: string,
    scale = 1
  ): void {
    this.floatingTexts.push({
      x: Math.max(90, Math.min(VIRTUAL_WIDTH - 90, x)),
      y: Math.max(54, Math.min(VIRTUAL_HEIGHT - 44, y)),
      vy: -44,
      text,
      subtext,
      color,
      life: 1.05,
      maxLife: 1.05,
      scale,
    });
  }

  private updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      if (p.ring) {
        p.size += 260 * dt;
      } else {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += p.gravity * dt;
        p.vx *= 0.985;
      }
    }
  }

  private updateFloatingTexts(dt: number): void {
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.life -= dt;
      ft.y += ft.vy * dt;
      ft.vy *= 0.96;
      if (ft.life <= 0) {
        this.floatingTexts.splice(i, 1);
      }
    }
  }

  private emitHud(force: boolean): void {
    const lead = this.marbles[this.marbles.length - 1];
    const dangerRatio =
      lead && this.track.totalLength > 0
        ? Math.max(0, Math.min(1, lead.dist / this.track.totalLength))
        : 0;
    const progress =
      this.level.targetMarbles > 0
        ? Math.min(1, this.clearedCount / this.level.targetMarbles)
        : 0;

    void force;
    this.onHudUpdate({
      state: this.state,
      score: this.score,
      highScore: this.save.highScore,
      levelIndex: this.levelIndex,
      levelCount: LEVELS.length,
      levelName: this.level.name,
      lives: this.lives,
      maxLives: MAX_LIVES,
      progress,
      spawningDone: this.spawningDone,
      chainRemaining: this.marbles.length,
      dangerRatio,
      comboBest: this.comboBest,
      levelScore: this.levelScore,
      levelTimeSec: this.levelTimeSec,
      levelBonus: this.levelBonus,
      unlockedLevel: this.save.unlockedLevel,
      activeEffects: { ...this.effects },
      muted: this.sound.isMuted(),
    });
  }

  // ==================== RENDERING ====================

  private render(): void {
    const ctx = this.ctx;
    ctx.save();

    // Subtle micro screen shake
    if (this.shakeTime > 0) {
      const intensity = this.shakeStrength * (this.shakeTime / 0.35);
      const sx = (Math.random() - 0.5) * intensity * 2;
      const sy = (Math.random() - 0.5) * intensity * 2;
      ctx.translate(sx, sy);
    }

    // 1. Courtyard stone backdrop
    if (this.bgLoaded) {
      ctx.drawImage(this.bgImage, 0, 0, VIRTUAL_WIDTH, VIRTUAL_HEIGHT);
      // Very subtle warm vignette to focus attention on the carved track
      const vig = ctx.createRadialGradient(
        VIRTUAL_WIDTH / 2,
        VIRTUAL_HEIGHT / 2,
        210,
        VIRTUAL_WIDTH / 2,
        VIRTUAL_HEIGHT / 2,
        720
      );
      vig.addColorStop(0, 'rgba(15, 25, 34, 0.08)');
      vig.addColorStop(1, 'rgba(6, 11, 16, 0.45)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, VIRTUAL_WIDTH, VIRTUAL_HEIGHT);
    } else {
      const grad = ctx.createRadialGradient(
        VIRTUAL_WIDTH / 2,
        VIRTUAL_HEIGHT / 2,
        80,
        VIRTUAL_WIDTH / 2,
        VIRTUAL_HEIGHT / 2,
        760
      );
      grad.addColorStop(0, '#1c2d39');
      grad.addColorStop(1, '#0e1820');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, VIRTUAL_WIDTH, VIRTUAL_HEIGHT);
    }

    // 2. Sculpted stone track groove
    ctx.drawImage(this.trackOutlineCanvas, 0, 0);

    // 3. Entrance archway & sinkhole portal
    const startPt = this.track.getPointAt(0);
    const endPt = this.track.getPointAt(this.track.totalLength);
    this.drawEntranceTunnel(ctx, startPt.x, startPt.y, startPt.angle);

    const lead = this.marbles[this.marbles.length - 1];
    const danger = lead ? Math.max(0, (lead.dist / this.track.totalLength - 0.65) / 0.35) : 0;
    this.drawSinkholePortal(ctx, endPt.x, endPt.y, danger);

    // 4. Aiming laser / guide line behind turret & marbles
    if (this.state === 'PLAYING' && !this.pitSwallowActive && !this.winTrailActive) {
      this.drawAimGuide(ctx);
    }

    // 5. Bonus golden coin
    if (this.coin) {
      this.drawBonusCoin(ctx, this.coin);
    }

    // 6. Active marbles along track
    for (const m of this.marbles) {
      if (m.dist < -MARBLE_RADIUS * 1.4 || m.dist > this.track.totalLength + MARBLE_RADIUS) continue;
      const sample = this.track.getPointAt(m.dist);
      this.drawMarble(ctx, sample.x, sample.y, m.color, MARBLE_RADIUS * m.scale, m.dist / MARBLE_RADIUS, m.powerUp, m.flash);
    }

    // 7. Flying bullets with subtle luminous trails
    for (const b of this.bullets) {
      if (b.trail.length > 1) {
        for (let i = 0; i < b.trail.length - 1; i++) {
          const alpha = ((i + 1) / b.trail.length) * 0.42;
          ctx.beginPath();
          ctx.arc(b.trail[i].x, b.trail[i].y, MARBLE_RADIUS * (0.28 + (i / b.trail.length) * 0.5), 0, Math.PI * 2);
          ctx.fillStyle = hexToRgba(MARBLE_PALETTES[b.color].light, alpha);
          ctx.fill();
        }
      }
      this.drawMarble(ctx, b.x, b.y, b.color, MARBLE_RADIUS * 0.96, this.globalTime * 14, null, 0.25);
    }

    // 8. Central carved brass-and-lapis turret shooter
    this.drawShooterTurret(ctx);

    // 9. Particles & shockwave rings
    this.drawParticles(ctx);

    // 10. Floating combo / score callouts
    this.drawFloatingTexts(ctx);

    // 11. Subtle danger edge pulse when marbles near sinkhole
    if (this.state === 'PLAYING' && danger > 0.25) {
      const pulse = (Math.sin(this.globalTime * 8) * 0.5 + 0.5) * danger * 0.26;
      ctx.strokeStyle = `rgba(239, 68, 68, ${pulse.toFixed(3)})`;
      ctx.lineWidth = 14;
      ctx.strokeRect(7, 7, VIRTUAL_WIDTH - 14, VIRTUAL_HEIGHT - 14);
    }

    ctx.restore();
  }

  private drawEntranceTunnel(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);

    // Recessed cave opening
    ctx.beginPath();
    ctx.arc(0, 0, MARBLE_RADIUS + 11, Math.PI * 0.42, Math.PI * 1.58);
    ctx.lineTo(10, -MARBLE_RADIUS - 11);
    ctx.lineTo(10, MARBLE_RADIUS + 11);
    ctx.closePath();
    ctx.fillStyle = '#070d12';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#c89b4f';
    ctx.stroke();

    // Small turquoise keystone gem
    ctx.beginPath();
    ctx.arc(-MARBLE_RADIUS - 4, 0, 5, 0, Math.PI * 2);
    ctx.fillStyle = '#2dd4bf';
    ctx.fill();

    ctx.restore();
  }

  private drawSinkholePortal(ctx: CanvasRenderingContext2D, x: number, y: number, danger: number): void {
    const pulse = Math.sin(this.globalTime * (3 + danger * 9)) * 0.5 + 0.5;
    ctx.save();
    ctx.translate(x, y);

    // Danger glow halo
    const haloRadius = 38 + danger * 16 + pulse * 6;
    const halo = ctx.createRadialGradient(0, 0, 12, 0, 0, haloRadius);
    if (danger > 0.1) {
      halo.addColorStop(0, `rgba(220, 38, 38, ${(0.3 + danger * 0.42).toFixed(3)})`);
      halo.addColorStop(1, 'rgba(220, 38, 38, 0)');
    } else {
      halo.addColorStop(0, 'rgba(217, 155, 56, 0.22)');
      halo.addColorStop(1, 'rgba(217, 155, 56, 0)');
    }
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, haloRadius, 0, Math.PI * 2);
    ctx.fill();

    // Ornate carved brass octagon ring
    ctx.beginPath();
    const outerR = 30;
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 + Math.PI / 8;
      const px = Math.cos(a) * outerR;
      const py = Math.sin(a) * outerR;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = '#3a2c1f';
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = danger > 0.25 ? '#ef4444' : '#d4a34a';
    ctx.stroke();

    // Dark abyssal whirlpool center
    const pit = ctx.createRadialGradient(0, 0, 3, 0, 0, 23);
    pit.addColorStop(0, '#020406');
    pit.addColorStop(0.65, '#0b1016');
    pit.addColorStop(1, danger > 0.2 ? '#5a1010' : '#2c2217');
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.fillStyle = pit;
    ctx.fill();

    // Rotating subtle crescent teeth inside pit
    ctx.save();
    ctx.rotate(this.globalTime * (1.2 + danger * 3.8));
    ctx.strokeStyle = danger > 0.2 ? 'rgba(248, 113, 113, 0.72)' : 'rgba(229, 181, 92, 0.55)';
    ctx.lineWidth = 2.2;
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2);
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, 0.9);
      ctx.stroke();
    }
    ctx.restore();

    ctx.restore();
  }

  private drawAimGuide(ctx: CanvasRenderingContext2D): void {
    const sx = this.level.shooter.x;
    const sy = this.level.shooter.y;
    const dirX = Math.cos(this.shooterAngle);
    const dirY = Math.sin(this.shooterAngle);
    const isAccuracy = this.effects.accuracy > 0;
    const maxLen = isAccuracy ? 620 : 210;

    // Raycast against chain marbles for landing preview
    let hitDist = maxLen;
    let hitPoint: { x: number; y: number } | null = null;
    for (let step = 42; step <= maxLen; step += 8) {
      const rx = sx + dirX * step;
      const ry = sy + dirY * step;
      for (const m of this.marbles) {
        if (m.dist < 0) continue;
        const p = this.track.getPointAt(m.dist);
        if (Math.hypot(rx - p.x, ry - p.y) < MARBLE_RADIUS * 1.75) {
          hitDist = step;
          hitPoint = { x: rx, y: ry };
          break;
        }
      }
      if (hitPoint) break;
    }

    const pal = MARBLE_PALETTES[this.currentColor];
    ctx.save();
    const dotStep = isAccuracy ? 16 : 22;
    for (let d = 46; d < hitDist; d += dotStep) {
      const px = sx + dirX * d;
      const py = sy + dirY * d;
      const fade = 1 - d / (maxLen * 1.05);
      ctx.beginPath();
      ctx.arc(px, py, isAccuracy ? 3.2 : 2.5, 0, Math.PI * 2);
      ctx.fillStyle = hexToRgba(pal.light, Math.max(0.18, fade * (isAccuracy ? 0.85 : 0.45)));
      ctx.fill();
    }

    if (hitPoint && isAccuracy) {
      ctx.beginPath();
      ctx.arc(hitPoint.x, hitPoint.y, MARBLE_RADIUS * 0.9, 0, Math.PI * 2);
      ctx.strokeStyle = pal.light;
      ctx.lineWidth = 2.2;
      ctx.setLineDash([5, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  private drawShooterTurret(ctx: CanvasRenderingContext2D): void {
    const { x, y } = this.level.shooter;
    const kick = this.recoil * 9;

    ctx.save();
    ctx.translate(x, y);

    // Pedestal ambient shadow
    ctx.beginPath();
    ctx.arc(0, 6, 49, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.fill();

    // Fixed carved stone octagonal base
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 + Math.PI / 8;
      const r = 46;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = '#253542';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#9e7c47';
    ctx.stroke();

    // Rotating turret body
    ctx.rotate(this.shooterAngle);
    ctx.translate(-kick, 0);

    // Golden brass snout / launch nozzle
    ctx.beginPath();
    ctx.moveTo(14, -17);
    ctx.lineTo(40, -12);
    ctx.lineTo(40, 12);
    ctx.lineTo(14, 17);
    ctx.closePath();
    const snoutGrad = ctx.createLinearGradient(14, -17, 14, 17);
    snoutGrad.addColorStop(0, '#f3c669');
    snoutGrad.addColorStop(0.5, '#b88635');
    snoutGrad.addColorStop(1, '#6f4c14');
    ctx.fillStyle = snoutGrad;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#3b2507';
    ctx.stroke();

    // Ornamental lotus wings (styled Samarkand medallion)
    ctx.beginPath();
    ctx.arc(0, 0, 35, 0, Math.PI * 2);
    const bodyGrad = ctx.createRadialGradient(-8, -8, 6, 0, 0, 36);
    bodyGrad.addColorStop(0, '#e5b864');
    bodyGrad.addColorStop(0.52, '#8b6529');
    bodyGrad.addColorStop(1, '#3b2a14');
    ctx.fillStyle = bodyGrad;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#f8dfa4';
    ctx.stroke();

    // Lapis inlay cheek arcs
    ctx.fillStyle = '#155e75';
    ctx.beginPath();
    ctx.arc(-2, -19, 8.5, 0, Math.PI * 2);
    ctx.arc(-2, 19, 8.5, 0, Math.PI * 2);
    ctx.fill();

    // Glowing eye gems reflecting current active marble color
    const curPal = MARBLE_PALETTES[this.currentColor];
    ctx.fillStyle = curPal.light;
    ctx.beginPath();
    ctx.arc(10, -18, 4.2, 0, Math.PI * 2);
    ctx.arc(10, 18, 4.2, 0, Math.PI * 2);
    ctx.fill();

    // Swap interpolation offsets
    const swapWave = Math.sin(this.swapAnim * Math.PI);
    const activeX = 24 - swapWave * 16;
    const nextX = -15 + swapWave * 18;

    // Active loaded marble inside mouth chamber
    this.drawMarble(ctx, activeX, 0, this.currentColor, MARBLE_RADIUS * 0.94, 0, null, swapWave * 0.4);

    // Back socket bezel for Next marble
    ctx.beginPath();
    ctx.arc(-15, 0, 13.5, 0, Math.PI * 2);
    ctx.fillStyle = '#0f1720';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#d4a34a';
    ctx.stroke();

    // Next marble preview gem on turret back
    this.drawMarble(ctx, nextX, 0, this.nextColor, 10.5, 0, null, swapWave * 0.4);

    ctx.restore();
  }

  private drawMarble(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    color: MarbleColor,
    radius: number,
    rollAngle: number,
    powerUp: PowerUpType | null,
    flash: number
  ): void {
    const pal = MARBLE_PALETTES[color];
    ctx.save();
    ctx.translate(x, y);

    // Contact shadow on track
    ctx.beginPath();
    ctx.arc(1.5, 3.5, radius * 1.02, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
    ctx.fill();

    // Glossy ceramic sphere radial shading
    const grad = ctx.createRadialGradient(
      -radius * 0.34,
      -radius * 0.36,
      radius * 0.12,
      0,
      0,
      radius
    );
    grad.addColorStop(0, pal.light);
    grad.addColorStop(0.45, pal.base);
    grad.addColorStop(1, pal.dark);

    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();

    // Subtle crisp outline for high contrast
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = powerUp ? '#fde047' : 'rgba(10, 14, 18, 0.55)';
    ctx.stroke();

    // Rotating color-blind-friendly geometric emblem inside marble
    ctx.save();
    ctx.rotate(rollAngle);
    ctx.strokeStyle = hexToRgba(pal.glyph, 0.72);
    ctx.fillStyle = hexToRgba(pal.glyph, 0.72);
    ctx.lineWidth = 1.8;
    const gR = radius * 0.38;

    if (powerUp) {
      // Special pulsing golden medallion rune
      ctx.rotate(-rollAngle);
      const puMeta = POWERUP_META[powerUp];
      const pulse = Math.sin(this.globalTime * 7) * 0.5 + 0.5;
      ctx.beginPath();
      ctx.arc(0, 0, radius * (1.06 + pulse * 0.12), 0, Math.PI * 2);
      ctx.strokeStyle = hexToRgba(puMeta.color, 0.65 + pulse * 0.3);
      ctx.lineWidth = 2.4;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, 0, radius * 0.56, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(12, 18, 24, 0.85)';
      ctx.fill();

      ctx.strokeStyle = puMeta.color;
      ctx.fillStyle = puMeta.color;
      ctx.lineWidth = 2.2;
      if (powerUp === 'bomb') {
        // 8-point burst spark
        for (let i = 0; i < 8; i++) {
          const a = (i * Math.PI) / 4;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * 2.5, Math.sin(a) * 2.5);
          ctx.lineTo(Math.cos(a) * 7.5, Math.sin(a) * 7.5);
          ctx.stroke();
        }
      } else if (powerUp === 'reverse') {
        // Left-pointing rewind double chevron
        ctx.beginPath();
        ctx.moveTo(4.5, -5);
        ctx.lineTo(-0.5, 0);
        ctx.lineTo(4.5, 5);
        ctx.moveTo(-0.5, -5);
        ctx.lineTo(-5.5, 0);
        ctx.lineTo(-0.5, 5);
        ctx.stroke();
      } else if (powerUp === 'slow') {
        // Hourglass shape
        ctx.beginPath();
        ctx.moveTo(-4.5, -5);
        ctx.lineTo(4.5, -5);
        ctx.lineTo(-4.5, 5);
        ctx.lineTo(4.5, 5);
        ctx.closePath();
        ctx.stroke();
      } else {
        // Crosshair
        ctx.beginPath();
        ctx.arc(0, 0, 5, 0, Math.PI * 2);
        ctx.moveTo(-7.5, 0);
        ctx.lineTo(7.5, 0);
        ctx.moveTo(0, -7.5);
        ctx.lineTo(0, 7.5);
        ctx.stroke();
      }
    } else if (color === 'ruby') {
      // Diamond
      ctx.beginPath();
      ctx.moveTo(0, -gR);
      ctx.lineTo(gR, 0);
      ctx.lineTo(0, gR);
      ctx.lineTo(-gR, 0);
      ctx.closePath();
      ctx.stroke();
    } else if (color === 'turquoise') {
      // Ring + dot
      ctx.beginPath();
      ctx.arc(0, 0, gR * 0.85, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, gR * 0.28, 0, Math.PI * 2);
      ctx.fill();
    } else if (color === 'amber') {
      // Triangle
      ctx.beginPath();
      ctx.moveTo(0, -gR);
      ctx.lineTo(gR * 0.92, gR * 0.72);
      ctx.lineTo(-gR * 0.92, gR * 0.72);
      ctx.closePath();
      ctx.stroke();
    } else if (color === 'emerald') {
      // Plus / 4-point star
      ctx.beginPath();
      ctx.moveTo(0, -gR);
      ctx.lineTo(0, gR);
      ctx.moveTo(-gR, 0);
      ctx.lineTo(gR, 0);
      ctx.stroke();
    } else {
      // Square frame
      ctx.strokeRect(-gR * 0.68, -gR * 0.68, gR * 1.36, gR * 1.36);
    }
    ctx.restore();

    // Specular glaze crescent highlight
    ctx.beginPath();
    ctx.ellipse(-radius * 0.34, -radius * 0.36, radius * 0.28, radius * 0.16, -0.65, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.56)';
    ctx.fill();

    // White impact flash
    if (flash > 0) {
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255, 255, 255, ${(flash * 0.48).toFixed(3)})`;
      ctx.fill();
    }

    ctx.restore();
  }

  private drawBonusCoin(ctx: CanvasRenderingContext2D, coin: BonusCoin): void {
    const scaleX = Math.max(0.28, Math.abs(Math.cos(coin.pulse * 0.75)));
    const fade = coin.life < 2 ? coin.life / 2 : 1;

    ctx.save();
    ctx.translate(coin.x, coin.y);
    ctx.globalAlpha = fade;

    // Warm golden aura
    const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, coin.radius * 1.9);
    glow.addColorStop(0, 'rgba(250, 204, 21, 0.5)');
    glow.addColorStop(1, 'rgba(250, 204, 21, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, coin.radius * 1.9, 0, Math.PI * 2);
    ctx.fill();

    // Spinning gold coin disc
    ctx.scale(scaleX, 1);
    const disc = ctx.createRadialGradient(-4, -5, 2, 0, 0, coin.radius);
    disc.addColorStop(0, '#fff7c2');
    disc.addColorStop(0.5, '#f5b82e');
    disc.addColorStop(1, '#9c6200');
    ctx.beginPath();
    ctx.arc(0, 0, coin.radius, 0, Math.PI * 2);
    ctx.fillStyle = disc;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#613b00';
    ctx.stroke();

    // Center diamond star
    ctx.fillStyle = '#fff9db';
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(7, 0);
    ctx.lineTo(0, 8);
    ctx.lineTo(-7, 0);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  private drawParticles(ctx: CanvasRenderingContext2D): void {
    for (const p of this.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      if (p.ring) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1.2, alpha * 5);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.4 + alpha * 0.6), 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawFloatingTexts(ctx: CanvasRenderingContext2D): void {
    for (const ft of this.floatingTexts) {
      const alpha = Math.min(1, (ft.life / ft.maxLife) * 1.6);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(ft.x, ft.y);
      ctx.scale(ft.scale, ft.scale);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      ctx.font = '700 20px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(7, 13, 18, 0.9)';
      ctx.strokeText(ft.text, 0, 0);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, 0, 0);

      if (ft.subtext) {
        ctx.font = '600 13px "JetBrains Mono", monospace';
        ctx.lineWidth = 3;
        ctx.strokeText(ft.subtext, 0, 20);
        ctx.fillStyle = '#f8f5ec';
        ctx.fillText(ft.subtext, 0, 20);
      }
      ctx.restore();
    }
  }
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = parseInt(full, 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
}
