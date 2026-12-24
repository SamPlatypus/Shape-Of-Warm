import { TapestryAudio } from './audio';
import {
  clamp,
  dist,
  findSelfClosedLoop,
  isCircleEnclosed,
  lerp,
  polygonCentroid,
  screenToWorld,
  simplifyTrailForVisual,
} from './geometry';
import {
  applyCoherenceDamage,
  evaluateChapterProgress,
  evaluateClosedLoop,
  getChapterDef,
  loadPersistedProgress,
  MAX_COHERENCE,
  savePersistedProgress,
} from './rules';
import type {
  ChapterDef,
  DissolverHazard,
  EchoPendulum,
  FriendSpark,
  GamePhase,
  HudSnapshot,
  Point,
  RunStats,
  TapestryNode,
  TrailPoint,
} from './types';

interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  drag: number;
  kind: 'spark' | 'petal' | 'ring';
}

interface RippleRing {
  active: boolean;
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: string;
  lineWidth: number;
}

interface FloatingLabel {
  active: boolean;
  x: number;
  y: number;
  vy: number;
  text: string;
  subtext: string;
  color: string;
  life: number;
  maxLife: number;
}

interface MistCloud {
  x: number;
  y: number;
  radius: number;
  vx: number;
  vy: number;
  hue: 'warm' | 'cool';
  alpha: number;
}

interface AmbientMote {
  x: number;
  y: number;
  size: number;
  speed: number;
  phase: number;
  alpha: number;
}

interface LoopFlash {
  active: boolean;
  poly: Point[];
  centroid: Point;
  life: number;
  maxLife: number;
  color: string;
  accent: string;
}

export interface EngineCallbacks {
  onHudChange: (snapshot: HudSnapshot) => void;
  onRunEnd: (stats: RunStats) => void;
  onBreathUpdate: (breath: number, isPausing: boolean) => void;
  onComboUpdate: (combo: number) => void;
}

const MAX_PARTICLES = 280;
const MAX_RIPPLES = 18;
const MAX_LABELS = 14;
const MAX_TRAIL_POINTS = 96;
const TRAIL_SAMPLE_DIST = 11;
const TRAIL_MAX_AGE = 2.65;

export class ShapeOfWarmEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private tapestryCanvas: HTMLCanvasElement;
  private tapestryCtx: CanvasRenderingContext2D;
  private grainCanvas: HTMLCanvasElement;
  private bgCanvas: HTMLCanvasElement;
  private bgPauseCanvas: HTMLCanvasElement;
  private warmMistSprite: HTMLCanvasElement;
  private coolMistSprite: HTMLCanvasElement;
  private warmHaloSprite: HTMLCanvasElement;
  private coolHaloSprite: HTMLCanvasElement;
  private echoHaloSprite: HTMLCanvasElement;
  private sanctuaryAuraSprite: HTMLCanvasElement;
  private titleActive = true;
  private audio: TapestryAudio;
  private callbacks: EngineCallbacks;

  private rafId: number | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private lastTimestamp = 0;
  private width = 1280;
  private height = 720;
  private dpr = 1;

  // Game state
  private phase: GamePhase = 'title';
  private simTime = 0;
  private wallTime = 0;
  private hitstopTimer = 0;
  private trauma = 0;
  private beatDelayTimer = 0;
  private pendingOutcome: 'victory' | 'gameover' | null = null;

  private score = 0;
  private bestScore = 0;
  private highestChapter = 0;
  private coherence = MAX_COHERENCE;
  private invulnTimer = 0;
  private hurtFlashTimer = 0;
  private crackedFlashTimer = 0;

  private chapterIndex = 0;
  private chapterNodes = 0;
  private totalNodes = 0;
  private loopsClosed = 0;
  private keyLocksMatched = 0;
  private currentCombo = 0;
  private maxCombo = 0;
  private comboDecayTimer = 0;
  private elapsedSeconds = 0;
  private endlessMode = false;
  private bannerTick = 0;

  // Player / Lens
  private playerX = 640;
  private playerY = 360;
  private playerVx = 0;
  private playerVy = 0;
  private playerScaleX = 1;
  private playerScaleY = 1;
  private playerAngle = 0;
  private trail: TrailPoint[] = [];
  private usedPauseDuringTrail = false;
  private markedNodeIds = new Set<number>();

  // The Pause (Sanctuary)
  private breath = 1.0;
  private pauseRequestedByKey = false;
  private pauseRequestedByPointer = false;
  private pauseRequestedByButton = false;
  private pauseFactor = 0; // 0 = flowing, 1 = deep sanctuary stillness

  // Friend Spark (Chapter 4+)
  private friend: FriendSpark = {
    active: false,
    x: 420,
    y: 360,
    vx: 0,
    vy: 0,
    trail: [],
    targetNodeId: null,
    resonancePulse: 0,
  };

  // Entities
  private nextEntityId = 1;
  private nextPairId = 1;
  private nodes: TapestryNode[] = [];
  private hazards: DissolverHazard[] = [];
  private pendulums: EchoPendulum[] = [];
  private mistClouds: MistCloud[] = [];
  private motes: AmbientMote[] = [];

  // Pooled FX
  private particles: Particle[] = [];
  private particleCursor = 0;
  private ripples: RippleRing[] = [];
  private rippleCursor = 0;
  private labels: FloatingLabel[] = [];
  private labelCursor = 0;
  private loopFlash: LoopFlash = {
    active: false,
    poly: [],
    centroid: { x: 0, y: 0 },
    life: 0,
    maxLife: 0.7,
    color: '#F4B878',
    accent: '#7FA8A6',
  };

  // Input state
  private keysHeld = new Set<string>();
  private pointerActive = false;
  private pointerTarget: Point | null = null;
  private pointerFollowGrace = 0;

  // Bindings for clean disposal
  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;
  private boundBlur: () => void;
  private boundVisibility: () => void;
  private boundPointerMove: (e: PointerEvent) => void;
  private boundPointerDown: (e: PointerEvent) => void;
  private boundPointerUp: (e: PointerEvent) => void;
  private boundContextMenu: (e: MouseEvent) => void;

  constructor(canvas: HTMLCanvasElement, callbacks: EngineCallbacks) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not initialize 2D canvas context.');
    }
    this.ctx = ctx;

    this.tapestryCanvas = document.createElement('canvas');
    const tCtx = this.tapestryCanvas.getContext('2d');
    if (!tCtx) {
      throw new Error('Could not initialize offscreen tapestry canvas.');
    }
    this.tapestryCtx = tCtx;

    this.grainCanvas = this.createGrainTexture();
    this.bgCanvas = document.createElement('canvas');
    this.bgPauseCanvas = document.createElement('canvas');
    this.warmMistSprite = this.createMistSprite('warm');
    this.coolMistSprite = this.createMistSprite('cool');
    this.warmHaloSprite = this.createHaloSprite('rgba(232, 152, 94, 0.42)');
    this.coolHaloSprite = this.createHaloSprite('rgba(127, 168, 166, 0.42)');
    this.echoHaloSprite = this.createHaloSprite('rgba(247, 224, 178, 0.46)');
    this.sanctuaryAuraSprite = this.createHaloSprite('rgba(127, 168, 166, 0.24)');
    this.callbacks = callbacks;

    const persisted = loadPersistedProgress();
    this.bestScore = persisted.bestScore;
    this.highestChapter = persisted.highestChapter;
    this.audio = new TapestryAudio(persisted.muted);

    this.initPools();
    this.initAtmosphere();

    this.boundKeyDown = this.handleKeyDown.bind(this);
    this.boundKeyUp = this.handleKeyUp.bind(this);
    this.boundBlur = this.clearHeldInputs.bind(this);
    this.boundVisibility = () => {
      if (document.hidden) this.clearHeldInputs();
    };
    this.boundPointerMove = this.handlePointerMove.bind(this);
    this.boundPointerDown = this.handlePointerDown.bind(this);
    this.boundPointerUp = this.handlePointerUp.bind(this);
    this.boundContextMenu = (e: MouseEvent) => {
      if (this.phase === 'playing') e.preventDefault();
    };

    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    window.addEventListener('blur', this.boundBlur);
    document.addEventListener('visibilitychange', this.boundVisibility);

    this.canvas.addEventListener('pointermove', this.boundPointerMove);
    this.canvas.addEventListener('pointerdown', this.boundPointerDown);
    window.addEventListener('pointerup', this.boundPointerUp);
    this.canvas.addEventListener('contextmenu', this.boundContextMenu);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.canvas);
    this.resize();
    this.seedTitleShowcase();
    this.emitHud();
  }

  private initPools(): void {
    this.particles = Array.from({ length: MAX_PARTICLES }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      life: 0,
      maxLife: 1,
      size: 2,
      color: '#F4B878',
      drag: 0.96,
      kind: 'spark',
    }));
    this.ripples = Array.from({ length: MAX_RIPPLES }, () => ({
      active: false,
      x: 0,
      y: 0,
      radius: 0,
      maxRadius: 120,
      life: 0,
      maxLife: 0.8,
      color: '#F4B878',
      lineWidth: 2,
    }));
    this.labels = Array.from({ length: MAX_LABELS }, () => ({
      active: false,
      x: 0,
      y: 0,
      vy: -24,
      text: '',
      subtext: '',
      color: '#EFE6D5',
      life: 0,
      maxLife: 1.1,
    }));
  }

  private createGrainTexture(): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = 160;
    c.height = 160;
    const g = c.getContext('2d');
    if (!g) return c;
    g.fillStyle = 'rgba(255,255,255,0)';
    g.fillRect(0, 0, c.width, c.height);

    // Delicate woven linen warp & weft lines
    g.strokeStyle = 'rgba(239, 230, 213, 0.025)';
    g.lineWidth = 1;
    for (let x = 0; x < c.width; x += 6) {
      g.beginPath();
      g.moveTo(x + 0.5, 0);
      g.lineTo(x + 0.5, c.height);
      g.stroke();
    }
    for (let y = 0; y < c.height; y += 6) {
      g.beginPath();
      g.moveTo(0, y + 0.5);
      g.lineTo(c.width, y + 0.5);
      g.stroke();
    }
    // Subtle organic fiber specks
    for (let i = 0; i < 180; i++) {
      const px = Math.random() * c.width;
      const py = Math.random() * c.height;
      const a = 0.012 + Math.random() * 0.02;
      g.fillStyle = i % 2 === 0 ? `rgba(239,230,213,${a})` : `rgba(8,14,18,${a * 1.4})`;
      g.fillRect(px, py, 2, 1);
    }
    return c;
  }

  private createMistSprite(hue: 'warm' | 'cool'): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = 160;
    c.height = 160;
    const g = c.getContext('2d');
    if (!g) return c;
    const grad = g.createRadialGradient(80, 80, 0, 80, 80, 80);
    if (hue === 'warm') {
      grad.addColorStop(0, 'rgba(217, 152, 94, 1)');
      grad.addColorStop(1, 'rgba(13, 21, 27, 0)');
    } else {
      grad.addColorStop(0, 'rgba(110, 158, 160, 1)');
      grad.addColorStop(1, 'rgba(13, 21, 27, 0)');
    }
    g.fillStyle = grad;
    g.fillRect(0, 0, 160, 160);
    return c;
  }

  private createHaloSprite(rgbaInner: string): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = 96;
    c.height = 96;
    const g = c.getContext('2d');
    if (!g) return c;
    const grad = g.createRadialGradient(48, 48, 2, 48, 48, 48);
    grad.addColorStop(0, rgbaInner);
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 96, 96);
    return c;
  }

  private bakeBackgroundLayer(target: HTMLCanvasElement, w: number, h: number, pauseTint: boolean): void {
    target.width = w;
    target.height = h;
    const g = target.getContext('2d');
    if (!g) return;
    const bg = g.createRadialGradient(
      w * 0.52,
      h * 0.45,
      Math.min(w, h) * 0.05,
      w * 0.5,
      h * 0.5,
      Math.max(w, h) * 0.78
    );
    if (pauseTint) {
      bg.addColorStop(0, '#13242E');
      bg.addColorStop(0.55, '#0D171F');
      bg.addColorStop(1, '#070C10');
    } else {
      bg.addColorStop(0, '#162730');
      bg.addColorStop(0.55, '#0D161C');
      bg.addColorStop(1, '#080E12');
    }
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);

    const pat = g.createPattern(this.grainCanvas, 'repeat');
    if (pat) {
      g.fillStyle = pat;
      g.fillRect(0, 0, w, h);
    }
  }

  private initAtmosphere(): void {
    this.mistClouds = [
      { x: 0.22, y: 0.28, radius: 340, vx: 0.008, vy: 0.003, hue: 'cool', alpha: 0.14 },
      { x: 0.78, y: 0.68, radius: 380, vx: -0.007, vy: -0.004, hue: 'warm', alpha: 0.12 },
      { x: 0.52, y: 0.2, radius: 290, vx: 0.005, vy: 0.006, hue: 'warm', alpha: 0.09 },
      { x: 0.18, y: 0.78, radius: 310, vx: 0.006, vy: -0.005, hue: 'cool', alpha: 0.12 },
    ];
    this.motes = Array.from({ length: 48 }, () => ({
      x: Math.random(),
      y: Math.random(),
      size: 1.0 + Math.random() * 2.0,
      speed: 0.004 + Math.random() * 0.009,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.15 + Math.random() * 0.35,
    }));
  }

  private seedTitleShowcase(): void {
    this.playerX = this.width * 0.68;
    this.playerY = this.height * 0.5;
    this.trail = [];
    this.nodes = [];
    this.hazards = [];
    this.pendulums = [];
    this.tapestryCtx.clearRect(0, 0, this.tapestryCanvas.width, this.tapestryCanvas.height);
  }

  public start(): void {
    if (this.rafId !== null) return;
    this.lastTimestamp = performance.now();
    const tick = (now: number) => {
      const rawDt = (now - this.lastTimestamp) / 1000;
      this.lastTimestamp = now;
      const dt = Math.min(Math.max(rawDt, 0), 0.05);
      this.update(dt);
      if (this.phase !== 'paused') {
        this.render();
      }
      this.rafId = window.requestAnimationFrame(tick);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  public dispose(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.resizeObserver?.disconnect();
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    window.removeEventListener('blur', this.boundBlur);
    document.removeEventListener('visibilitychange', this.boundVisibility);
    this.canvas.removeEventListener('pointermove', this.boundPointerMove);
    this.canvas.removeEventListener('pointerdown', this.boundPointerDown);
    window.removeEventListener('pointerup', this.boundPointerUp);
    this.canvas.removeEventListener('contextmenu', this.boundContextMenu);
    this.audio.dispose();
  }

  public resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(320, Math.floor(rect.width || window.innerWidth));
    const h = Math.max(240, Math.floor(rect.height || window.innerHeight));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    if (w === this.width && h === this.height && dpr === this.dpr && this.canvas.width > 0) {
      return;
    }

    // Preserve woven tapestry layer across resizes
    let backup: HTMLCanvasElement | null = null;
    if (this.tapestryCanvas.width > 0 && this.tapestryCanvas.height > 0) {
      backup = document.createElement('canvas');
      backup.width = this.tapestryCanvas.width;
      backup.height = this.tapestryCanvas.height;
      backup.getContext('2d')?.drawImage(this.tapestryCanvas, 0, 0);
    }

    this.width = w;
    this.height = h;
    this.dpr = dpr;

    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    this.tapestryCanvas.width = Math.floor(w * dpr);
    this.tapestryCanvas.height = Math.floor(h * dpr);
    this.tapestryCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (backup) {
      this.tapestryCtx.drawImage(backup, 0, 0, w, h);
    }

    this.playerX = clamp(this.playerX, 40, w - 40);
    this.playerY = clamp(this.playerY, 40, h - 40);

    // Pre-bake full static dusk + linen weave backgrounds on resize
    this.bakeBackgroundLayer(this.bgCanvas, w, h, false);
    this.bakeBackgroundLayer(this.bgPauseCanvas, w, h, true);
  }

  public setTitleImageActive(active: boolean): void {
    this.titleActive = active;
  }

  public startNewGame(startChapter = 0, endless = false, unlockAudio = true): void {
    if (unlockAudio) {
      this.audio.unlock();
    }
    this.clearHeldInputs();
    this.phase = 'playing';
    this.endlessMode = endless;
    this.chapterIndex = clamp(startChapter, 0, Math.max(this.highestChapter, startChapter));
    this.score = 0;
    this.coherence = MAX_COHERENCE;
    this.invulnTimer = 0;
    this.hurtFlashTimer = 0;
    this.crackedFlashTimer = 0;
    this.chapterNodes = 0;
    this.totalNodes = 0;
    this.loopsClosed = 0;
    this.keyLocksMatched = 0;
    this.currentCombo = 0;
    this.maxCombo = 0;
    this.comboDecayTimer = 0;
    this.elapsedSeconds = 0;
    this.breath = 1.0;
    this.pauseFactor = 0;
    this.hitstopTimer = 0;
    this.trauma = 0;
    this.pendingOutcome = null;
    this.beatDelayTimer = 0;
    this.bannerTick++;

    this.playerX = this.width * 0.5;
    this.playerY = this.height * 0.5;
    this.playerVx = 0;
    this.playerVy = 0;
    this.trail = [];
    this.markedNodeIds.clear();
    this.usedPauseDuringTrail = false;
    this.pointerTarget = null;
    this.pointerFollowGrace = 0;

    this.tapestryCtx.clearRect(0, 0, this.width, this.height);
    for (const p of this.particles) p.active = false;
    for (const r of this.ripples) r.active = false;
    for (const l of this.labels) l.active = false;
    this.loopFlash.active = false;

    this.populateChapter(getChapterDef(this.chapterIndex), true);
    this.canvas.focus?.();
    this.emitHud();
  }

  public continueEndless(): void {
    this.audio.unlock();
    this.clearHeldInputs();
    this.endlessMode = true;
    this.phase = 'playing';
    this.chapterIndex = this.chapterIndex + 1;
    this.chapterNodes = 0;
    this.pendingOutcome = null;
    this.beatDelayTimer = 0;
    this.bannerTick++;
    this.populateChapter(getChapterDef(this.chapterIndex), false);
    this.emitHud();
  }

  public togglePause(): void {
    if (this.phase === 'playing') {
      this.render();
      this.phase = 'paused';
      this.clearHeldInputs();
      this.audio.silenceAll();
      this.emitHud();
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
      this.clearHeldInputs();
      this.canvas.focus?.();
      this.emitHud();
    }
  }

  public returnToTitle(): void {
    this.clearHeldInputs();
    this.audio.silenceAll();
    this.phase = 'title';
    this.pendingOutcome = null;
    this.seedTitleShowcase();
    this.emitHud();
  }

  public toggleMute(): boolean {
    const next = this.audio.toggleMute();
    savePersistedProgress({ muted: next });
    this.emitHud();
    return next;
  }

  public setSanctuaryButtonHeld(held: boolean): void {
    this.audio.unlock();
    this.pauseRequestedByButton = held;
  }

  public exportTapestryPng(): void {
    const out = document.createElement('canvas');
    out.width = this.width;
    out.height = this.height;
    const g = out.getContext('2d');
    if (!g) return;

    // Paint rich dusk background
    const bg = g.createRadialGradient(
      this.width * 0.5,
      this.height * 0.45,
      40,
      this.width * 0.5,
      this.height * 0.5,
      Math.max(this.width, this.height) * 0.72
    );
    bg.addColorStop(0, '#162730');
    bg.addColorStop(0.55, '#0E1820');
    bg.addColorStop(1, '#080E12');
    g.fillStyle = bg;
    g.fillRect(0, 0, this.width, this.height);

    // Subtle astrolabe frame
    g.strokeStyle = 'rgba(201, 164, 106, 0.16)';
    g.lineWidth = 1;
    g.beginPath();
    g.arc(this.width * 0.5, this.height * 0.5, Math.min(this.width, this.height) * 0.42, 0, Math.PI * 2);
    g.stroke();

    // Composite player's woven tapestry layer
    g.drawImage(this.tapestryCanvas, 0, 0, this.width, this.height);

    // Subtle woven signature
    g.fillStyle = 'rgba(239, 230, 213, 0.65)';
    g.font = '500 18px Georgia, serif';
    g.fillText('Shape of Warm', 32, this.height - 34);
    g.fillStyle = 'rgba(169, 181, 184, 0.58)';
    g.font = '400 12px sans-serif';
    g.fillText(
      `Score ${Math.round(this.score)} · ${this.loopsClosed} loops woven · ${this.totalNodes} seeds harmonized`,
      32,
      this.height - 16
    );

    const link = document.createElement('a');
    link.download = 'shape-of-warm-tapestry.png';
    link.href = out.toDataURL('image/png');
    link.click();
  }

  private clearHeldInputs(): void {
    this.keysHeld.clear();
    this.pointerActive = false;
    this.pauseRequestedByKey = false;
    this.pauseRequestedByPointer = false;
    this.pauseRequestedByButton = false;
  }

  private handleKeyDown(e: KeyboardEvent): void {
    const code = e.code;
    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space'
    ) {
      e.preventDefault();
    }

    this.audio.unlock();

    if (this.phase === 'title') {
      if (code === 'Enter' || code === 'Space') {
        this.startNewGame(0, false);
      }
      return;
    }

    if (code === 'KeyM' && !e.repeat) {
      this.toggleMute();
      return;
    }

    if (this.phase === 'playing' || this.phase === 'paused') {
      if ((code === 'Escape' || code === 'KeyP') && !e.repeat) {
        this.togglePause();
        return;
      }
    }

    if (this.phase === 'playing') {
      if (code === 'KeyR' && !e.repeat) {
        this.startNewGame(this.chapterIndex, this.endlessMode);
        return;
      }
      if (code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight') {
        this.pauseRequestedByKey = true;
      }
      if (code === 'KeyC' && !e.repeat) {
        this.tryManualCloseLoop();
      }
      this.keysHeld.add(code);
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    const code = e.code;
    this.keysHeld.delete(code);
    if (code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight') {
      this.pauseRequestedByKey =
        this.keysHeld.has('Space') ||
        this.keysHeld.has('ShiftLeft') ||
        this.keysHeld.has('ShiftRight');
    }
  }

  private handlePointerMove(e: PointerEvent): void {
    if (this.phase !== 'playing') return;
    const rect = this.canvas.getBoundingClientRect();
    this.pointerTarget = screenToWorld(e.clientX, e.clientY, rect);
    this.pointerFollowGrace = 0.25;
  }

  private handlePointerDown(e: PointerEvent): void {
    this.audio.unlock();
    if (this.phase !== 'playing') return;
    const rect = this.canvas.getBoundingClientRect();
    this.pointerTarget = screenToWorld(e.clientX, e.clientY, rect);
    this.pointerActive = true;
    this.pointerFollowGrace = 0.3;
    if (e.button === 2) {
      this.pauseRequestedByPointer = true;
    }
  }

  private handlePointerUp(e: PointerEvent): void {
    this.pointerActive = false;
    if (e.button === 2) {
      this.pauseRequestedByPointer = false;
    }
  }

  private populateChapter(ch: ChapterDef, clearExisting: boolean): void {
    if (clearExisting) {
      this.nodes = [];
      this.hazards = [];
      this.pendulums = [];
    } else {
      // Keep gentle remaining nodes so transition feels continuous
      this.nodes = this.nodes.filter((n) => !n.harmonized);
      this.hazards = this.hazards.filter((h) => h.state !== 'dissolve');
    }

    for (let i = 0; i < ch.spawnHeart; i++) this.spawnNode('heart');
    for (let i = 0; i < ch.spawnLattice; i++) this.spawnNode('lattice');
    for (let i = 0; i < ch.keyLockPairs; i++) this.spawnKeyLockPair();
    for (let i = 0; i < ch.echoCount; i++) this.spawnNode('echo');

    while (this.hazards.length < ch.dissolverCount) {
      this.spawnHazard();
    }
    while (this.pendulums.length < ch.pendulumCount) {
      this.spawnPendulum();
    }

    this.friend.active = ch.friendActive;
    if (ch.friendActive && this.friend.trail.length === 0) {
      this.friend.x = clamp(this.playerX - 180, 90, this.width - 90);
      this.friend.y = clamp(this.playerY - 60, 90, this.height - 90);
    }
  }

  private safeSpawnPosition(minPlayerDist = 135): Point {
    const padX = Math.min(110, this.width * 0.14);
    const padY = Math.min(105, this.height * 0.15);
    const usableW = Math.max(120, this.width - padX * 2);
    const usableH = Math.max(120, this.height - padY * 2);

    for (let attempt = 0; attempt < 24; attempt++) {
      const p = {
        x: padX + Math.random() * usableW,
        y: padY + Math.random() * usableH,
      };
      if (dist(p, { x: this.playerX, y: this.playerY }) < minPlayerDist) continue;
      let crowded = false;
      for (const n of this.nodes) {
        if (!n.harmonized && dist(p, n) < 62) {
          crowded = true;
          break;
        }
      }
      if (!crowded) return p;
    }
    return { x: padX + usableW * Math.random(), y: padY + usableH * Math.random() };
  }

  private spawnNode(kind: TapestryNode['kind'], pairId?: number, pos?: Point): TapestryNode {
    const p = pos ?? this.safeSpawnPosition(kind === 'echo' ? 150 : 105);
    const ch = getChapterDef(this.chapterIndex);
    const node: TapestryNode = {
      id: this.nextEntityId++,
      kind,
      x: p.x,
      y: p.y,
      vx: 0,
      vy: 0,
      radius: kind === 'echo' ? 21 : kind === 'key' || kind === 'lock' ? 18 : 16,
      phase: Math.random() * Math.PI * 2,
      pairId,
      birthTime: this.simTime,
      harmonized: false,
      harmonizeAnim: 0,
      markPulse: 0,
      driftOriginX: p.x,
      driftOriginY: p.y,
      driftAmpX: (18 + Math.random() * 28) * ch.driftSpeed,
      driftAmpY: (16 + Math.random() * 26) * ch.driftSpeed,
      driftFreq: 0.45 + Math.random() * 0.55,
    };
    this.nodes.push(node);
    return node;
  }

  private spawnKeyLockPair(): void {
    const pairId = this.nextPairId++;
    const p1 = this.safeSpawnPosition(120);
    // Keep pair separated enough to feel rewarding to align via The Pause
    const angle = Math.random() * Math.PI * 2;
    const distance = 115 + Math.random() * 110;
    const p2 = {
      x: clamp(p1.x + Math.cos(angle) * distance, 95, this.width - 95),
      y: clamp(p1.y + Math.sin(angle) * distance, 95, this.height - 95),
    };
    this.spawnNode('key', pairId, p1);
    this.spawnNode('lock', pairId, p2);
  }

  private spawnHazard(): void {
    const p = this.safeSpawnPosition(210);
    this.hazards.push({
      id: this.nextEntityId++,
      x: p.x,
      y: p.y,
      vx: (Math.random() - 0.5) * 40,
      vy: (Math.random() - 0.5) * 40,
      radius: 16,
      angle: Math.random() * Math.PI * 2,
      state: 'patrol',
      stateTimer: 1.8 + Math.random() * 1.8,
      targetX: p.x,
      targetY: p.y,
      dissolveAnim: 0,
      hitFlash: 0,
    });
  }

  private spawnPendulum(): void {
    const p = this.safeSpawnPosition(190);
    this.pendulums.push({
      id: this.nextEntityId++,
      x: p.x,
      y: p.y,
      radius: 22,
      cycleTimer: Math.random() * 3.5,
      cyclePeriod: 5.0 + Math.random() * 1.6,
      rippleActive: false,
      rippleRadius: 22,
      rippleMaxRadius: 195,
      windupActive: false,
    });
  }

  private spawnParticles(
    x: number,
    y: number,
    count: number,
    color: string,
    speedMin: number,
    speedMax: number,
    kind: Particle['kind'] = 'spark'
  ): void {
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
      const a = Math.random() * Math.PI * 2;
      const spd = speedMin + Math.random() * (speedMax - speedMin);
      p.active = true;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(a) * spd;
      p.vy = Math.sin(a) * spd;
      p.life = 0;
      p.maxLife = 0.45 + Math.random() * 0.55;
      p.size = kind === 'petal' ? 3.5 + Math.random() * 2.5 : 1.8 + Math.random() * 2.6;
      p.color = color;
      p.drag = kind === 'petal' ? 0.94 : 0.955;
      p.kind = kind;
    }
  }

  private spawnRipple(
    x: number,
    y: number,
    maxRadius: number,
    color: string,
    lineWidth = 2,
    maxLife = 0.85
  ): void {
    const r = this.ripples[this.rippleCursor];
    this.rippleCursor = (this.rippleCursor + 1) % MAX_RIPPLES;
    r.active = true;
    r.x = x;
    r.y = y;
    r.radius = 12;
    r.maxRadius = maxRadius;
    r.life = 0;
    r.maxLife = maxLife;
    r.color = color;
    r.lineWidth = lineWidth;
  }

  private spawnLabel(x: number, y: number, text: string, subtext: string, color: string): void {
    const l = this.labels[this.labelCursor];
    this.labelCursor = (this.labelCursor + 1) % MAX_LABELS;
    l.active = true;
    l.x = clamp(x, 80, this.width - 80);
    l.y = clamp(y, 60, this.height - 60);
    l.vy = -30;
    l.text = text;
    l.subtext = subtext;
    l.color = color;
    l.life = 0;
    l.maxLife = 1.15;
  }

  private update(dt: number): void {
    this.wallTime += dt;

    // Gentle atmosphere always breathes
    for (const c of this.mistClouds) {
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      if (c.x < -0.15) c.x = 1.15;
      if (c.x > 1.15) c.x = -0.15;
      if (c.y < -0.15) c.y = 1.15;
      if (c.y > 1.15) c.y = -0.15;
    }
    for (const m of this.motes) {
      m.y -= m.speed * dt;
      m.x += Math.sin(this.wallTime * 0.4 + m.phase) * 0.002 * dt;
      if (m.y < -0.02) {
        m.y = 1.02;
        m.x = Math.random();
      }
    }

    // Decay camera trauma & hitstop in real dt
    this.trauma = Math.max(0, this.trauma - dt * 1.9);
    this.hurtFlashTimer = Math.max(0, this.hurtFlashTimer - dt);
    this.crackedFlashTimer = Math.max(0, this.crackedFlashTimer - dt);
    this.invulnTimer = Math.max(0, this.invulnTimer - dt);

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      this.updateFx(dt);
      return;
    }

    if (this.phase === 'title') {
      // Serene orbiting showcase around the right-side tapestry centerpiece
      this.playerX = this.width * 0.67 + Math.cos(this.wallTime * 0.45) * 46;
      this.playerY = this.height * 0.5 + Math.sin(this.wallTime * 0.9) * 28;
      this.playerAngle = this.wallTime * 0.6;
      this.updateFx(dt);
      return;
    }

    if (this.phase !== 'playing') {
      this.updateFx(dt);
      return;
    }

    // Victory / defeat brief final beat before freezing modal snapshot
    if (this.pendingOutcome) {
      this.beatDelayTimer -= dt;
      this.updateFx(dt);
      if (this.beatDelayTimer <= 0) {
        const outcome = this.pendingOutcome;
        this.pendingOutcome = null;
        this.finalizeRun(outcome);
      }
      return;
    }

    this.elapsedSeconds += dt;

    // Handle The Pause (Sanctuary) Breath meter
    const wantsPause =
      (this.pauseRequestedByKey ||
        this.pauseRequestedByPointer ||
        this.pauseRequestedByButton) &&
      this.breath > 0.04;

    const targetPause = wantsPause ? 1 : 0;
    const prevPausing = this.pauseFactor > 0.35;
    this.pauseFactor = lerp(this.pauseFactor, targetPause, Math.min(1, dt * 8.5));
    const isPausing = this.pauseFactor > 0.35;

    if (wantsPause) {
      this.breath = Math.max(0, this.breath - dt * 0.28);
      this.usedPauseDuringTrail = true;
    } else {
      this.breath = Math.min(1, this.breath + dt * 0.2);
    }

    if (prevPausing !== isPausing) {
      this.audio.setPauseDrone(isPausing);
      this.emitHud();
    }
    this.callbacks.onBreathUpdate(this.breath, isPausing);

    const timeScale = lerp(1.0, 0.1, this.pauseFactor);
    const simDt = dt * timeScale;
    this.simTime += simDt;

    // Combo decay timer pauses gently during Sanctuary
    if (this.currentCombo > 0) {
      this.comboDecayTimer -= simDt;
      if (this.comboDecayTimer <= 0) {
        this.currentCombo = 0;
        this.callbacks.onComboUpdate(0);
      }
    }

    // Player moves at full responsive speed even inside The Pause!
    this.updatePlayer(dt, isPausing);
    this.updateNodes(dt, simDt, isPausing);
    this.updatePendulums(simDt);
    this.updateHazards(dt, simDt, isPausing);
    this.updateFriend(dt, isPausing);
    this.updateFx(dt);
    this.maintainNodePopulation();
  }

  private updatePlayer(dt: number, isPausing: boolean): void {
    const ch = getChapterDef(this.chapterIndex);
    let moveX = 0;
    let moveY = 0;
    if (this.keysHeld.has('KeyA') || this.keysHeld.has('ArrowLeft')) moveX -= 1;
    if (this.keysHeld.has('KeyD') || this.keysHeld.has('ArrowRight')) moveX += 1;
    if (this.keysHeld.has('KeyW') || this.keysHeld.has('ArrowUp')) moveY -= 1;
    if (this.keysHeld.has('KeyS') || this.keysHeld.has('ArrowDown')) moveY += 1;

    const keyboardDriving = moveX !== 0 || moveY !== 0;
    const maxSpeed = isPausing ? 345 : 395;

    if (keyboardDriving) {
      const mag = Math.hypot(moveX, moveY) || 1;
      const targetVx = (moveX / mag) * maxSpeed;
      const targetVy = (moveY / mag) * maxSpeed;
      this.playerVx = lerp(this.playerVx, targetVx, Math.min(1, dt * 13));
      this.playerVy = lerp(this.playerVy, targetVy, Math.min(1, dt * 13));
      this.pointerTarget = null;
    } else if (this.pointerTarget && (this.pointerActive || this.pointerFollowGrace > 0)) {
      this.pointerFollowGrace = Math.max(0, this.pointerFollowGrace - dt);
      const dx = this.pointerTarget.x - this.playerX;
      const dy = this.pointerTarget.y - this.playerY;
      const d = Math.hypot(dx, dy);
      if (d > 4) {
        const pull = Math.min(maxSpeed, d * 9.5);
        this.playerVx = lerp(this.playerVx, (dx / d) * pull, Math.min(1, dt * 16));
        this.playerVy = lerp(this.playerVy, (dy / d) * pull, Math.min(1, dt * 16));
      } else {
        this.playerVx *= 0.8;
        this.playerVy *= 0.8;
      }
    } else {
      const damp = Math.exp(-8.5 * dt);
      this.playerVx *= damp;
      this.playerVy *= damp;
    }

    this.playerX = clamp(this.playerX + this.playerVx * dt, 24, this.width - 24);
    this.playerY = clamp(this.playerY + this.playerVy * dt, 24, this.height - 24);

    // Squash-and-stretch subtly tuned to speed
    const speed = Math.hypot(this.playerVx, this.playerVy);
    const stretch = clamp(speed / 950, 0, 0.22);
    this.playerScaleX = lerp(this.playerScaleX, 1 + stretch, Math.min(1, dt * 12));
    this.playerScaleY = lerp(this.playerScaleY, 1 - stretch * 0.65, Math.min(1, dt * 12));
    if (speed > 20) {
      this.playerAngle = Math.atan2(this.playerVy, this.playerVx);
    } else {
      this.playerAngle += dt * 0.4;
    }

    // Age & prune trail
    const trailAgeRate = isPausing ? 0.16 : 1.0;
    for (let i = this.trail.length - 1; i >= 0; i--) {
      this.trail[i].age += dt * trailAgeRate;
      if (this.trail[i].age > TRAIL_MAX_AGE) {
        this.trail.splice(i, 1);
      }
    }

    // Sample new trail point
    const last = this.trail[this.trail.length - 1];
    if (!last || dist({ x: this.playerX, y: this.playerY }, last) >= TRAIL_SAMPLE_DIST) {
      this.trail.push({
        x: this.playerX,
        y: this.playerY,
        age: 0,
        isPauseTrail: isPausing,
      });
      if (this.trail.length > MAX_TRAIL_POINTS) {
        this.trail.shift();
      }

      // Check subtle brush chimes near nodes
      for (const n of this.nodes) {
        if (!n.harmonized && dist({ x: this.playerX, y: this.playerY }, n) < n.radius + 26) {
          if (!this.markedNodeIds.has(n.id)) {
            this.markedNodeIds.add(n.id);
            n.markPulse = 1;
            this.audio.playNodeMark(this.markedNodeIds.size);
          }
        }
      }

      // Detect self-closed loop!
      const closedPoly = findSelfClosedLoop(this.trail, 6, 700);
      if (closedPoly) {
        this.resolveClosedLoop(closedPoly);
      }
    }

    // Ensure ch driftSpeed reference stays active without unused var warning
    if (ch.index < 0) return;
  }

  private tryManualCloseLoop(): void {
    if (this.trail.length < 6) return;
    const poly = this.trail.map((pt) => ({ x: pt.x, y: pt.y }));
    this.resolveClosedLoop(poly);
  }

  private resolveClosedLoop(poly: Point[]): void {
    const centroid = polygonCentroid(poly);

    const enclosedNodes = this.nodes.filter(
      (n) => !n.harmonized && isCircleEnclosed(n, n.radius, poly)
    );
    const enclosedHazards = this.hazards.filter(
      (h) => h.state !== 'dissolve' && isCircleEnclosed(h, h.radius, poly)
    );

    const friendAssisted =
      this.friend.active &&
      (isCircleEnclosed(this.friend, 42, poly) ||
        dist(this.friend, centroid) < 165);

    const evalRes = evaluateClosedLoop({
      enclosedNodes,
      enclosedHazards,
      currentCombo: this.currentCombo,
      usedPauseHarmony: this.usedPauseDuringTrail || this.pauseFactor > 0.25,
      friendAssisted,
      currentCoherence: this.coherence,
      maxCoherence: MAX_COHERENCE,
    });

    // Always show graceful ring feedback even for empty loops
    if (evalRes.nodeCount === 0 && evalRes.hazardsHarmonized === 0) {
      this.spawnRipple(centroid.x, centroid.y, 70, 'rgba(169, 181, 184, 0.35)', 1.5, 0.5);
      this.audio.playEmptyLoop();
      this.trail = [{ x: this.playerX, y: this.playerY, age: 0, isPauseTrail: this.pauseFactor > 0.35 }];
      this.markedNodeIds.clear();
      this.usedPauseDuringTrail = false;
      return;
    }

    // Capture nodes with dissolve animation
    const hasKeyLock = evalRes.keyLockMatches > 0;
    for (const n of enclosedNodes) {
      n.harmonized = true;
      n.harmonizeAnim = 0.01;
      const pColor =
        n.kind === 'heart' || n.kind === 'key'
          ? '#F4B878'
          : n.kind === 'echo'
          ? '#EFE6D5'
          : '#7FA8A6';
      this.spawnParticles(n.x, n.y, 12, pColor, 45, 165, 'petal');
    }

    // Harmonize caught hazards into golden stardust!
    for (const h of enclosedHazards) {
      h.state = 'dissolve';
      h.dissolveAnim = 0.01;
      h.hitFlash = 1;
      this.spawnParticles(h.x, h.y, 22, '#F4B878', 70, 220, 'spark');
      this.spawnRipple(h.x, h.y, 110, '#F4B878', 2.4, 0.7);
    }

    // Score & progression updates
    this.score += evalRes.scoreGain;
    if (this.score > this.bestScore) {
      this.bestScore = this.score;
      savePersistedProgress({ bestScore: this.bestScore });
    }
    this.loopsClosed++;
    this.chapterNodes += evalRes.nodeCount;
    this.totalNodes += evalRes.nodeCount;
    this.keyLocksMatched += evalRes.keyLockMatches;
    this.currentCombo = evalRes.comboNext;
    this.maxCombo = Math.max(this.maxCombo, this.currentCombo);
    this.comboDecayTimer = 6.2;

    if (evalRes.restoresCoherence) {
      this.coherence = Math.min(MAX_COHERENCE, this.coherence + 1);
    }

    // Refill breath slightly as reward for closing a meaningful loop
    this.breath = Math.min(1, this.breath + 0.16 + evalRes.nodeCount * 0.05);

    if (evalRes.friendAssisted) {
      this.friend.resonancePulse = 1;
    }

    // Weight-scaled juice: hitstop, decaying camera shake, chord audio, permanent tapestry weave
    const isHeavy = evalRes.nodeCount >= 2 || hasKeyLock || evalRes.hazardsHarmonized > 0;
    this.hitstopTimer = isHeavy ? 0.045 : 0.025;
    this.trauma = Math.min(1, this.trauma + (isHeavy ? 0.34 : 0.16));

    this.audio.playLoopClosed(evalRes.nodeCount, hasKeyLock, this.currentCombo);
    this.spawnRipple(
      centroid.x,
      centroid.y,
      isHeavy ? 175 : 120,
      hasKeyLock ? '#F7D294' : '#E8985E',
      hasKeyLock ? 3 : 2,
      0.85
    );

    const simplified = simplifyTrailForVisual(poly, 56);
    const mainColor = hasKeyLock ? '#F2C97D' : evalRes.friendAssisted ? '#E8C69B' : '#E8985E';
    const accentColor = '#7FA8A6';

    this.loopFlash = {
      active: true,
      poly: simplified,
      centroid,
      life: 0,
      maxLife: 0.72,
      color: mainColor,
      accent: accentColor,
    };

    // Permanently weave this loop into the offscreen tapestry keepsake!
    this.stampTapestryWeave(simplified, centroid, enclosedNodes, mainColor, accentColor, hasKeyLock, evalRes.friendAssisted);

    // Floating feedback label
    let sub = '';
    if (hasKeyLock) sub = 'Key & Lock Resonance';
    else if (evalRes.hazardsHarmonized > 0) sub = 'Wisp Harmonized';
    else if (evalRes.friendAssisted) sub = 'Woven Together';
    else if (evalRes.nodeCount >= 3) sub = `${evalRes.nodeCount}-Seed Chord`;
    else if (this.usedPauseDuringTrail) sub = 'Pause Harmony';
    this.spawnLabel(centroid.x, centroid.y - 6, `+${evalRes.scoreGain}`, sub, mainColor);

    // Reset trail cleanly from current lens position
    this.trail = [{ x: this.playerX, y: this.playerY, age: 0, isPauseTrail: this.pauseFactor > 0.35 }];
    this.markedNodeIds.clear();
    this.usedPauseDuringTrail = false;

    // Check chapter clear / Victory
    const chDef = getChapterDef(this.chapterIndex);
    const progress = evaluateChapterProgress({
      chapterIndex: this.chapterIndex,
      chapterNodes: this.chapterNodes,
      goalNodes: chDef.goalNodes,
      endlessMode: this.endlessMode,
    });

    if (progress.storyVictory) {
      this.highestChapter = Math.max(this.highestChapter, this.chapterIndex);
      savePersistedProgress({ highestChapter: this.highestChapter });
      this.audio.playVictoryChord();
      this.spawnParticles(this.width * 0.5, this.height * 0.5, 48, '#F7D294', 60, 290, 'petal');
      this.spawnRipple(this.width * 0.5, this.height * 0.5, Math.max(this.width, this.height) * 0.55, '#F2C97D', 3, 1.4);
      this.pendingOutcome = 'victory';
      this.beatDelayTimer = 0.65;
    } else if (progress.chapterCleared) {
      this.chapterIndex = progress.nextChapterIndex;
      this.chapterNodes = 0;
      if (!this.endlessMode && this.chapterIndex > this.highestChapter) {
        this.highestChapter = this.chapterIndex;
        savePersistedProgress({ highestChapter: this.highestChapter });
      }
      this.bannerTick++;
      this.audio.playChapterClear();
      this.spawnRipple(centroid.x, centroid.y, 260, '#7FA8A6', 2.5, 1.2);
      this.populateChapter(getChapterDef(this.chapterIndex), false);
    }

    this.callbacks.onComboUpdate(this.currentCombo);
    this.emitHud();
  }

  private stampTapestryWeave(
    poly: Point[],
    centroid: Point,
    nodes: TapestryNode[],
    mainColor: string,
    accentColor: string,
    hasKeyLock: boolean,
    hasFriendBonus: boolean
  ): void {
    const g = this.tapestryCtx;
    g.save();

    // Soft translucent silk fill
    g.beginPath();
    poly.forEach((p, idx) => {
      if (idx === 0) g.moveTo(p.x, p.y);
      else g.lineTo(p.x, p.y);
    });
    g.closePath();
    g.fillStyle = hasKeyLock ? 'rgba(242, 201, 125, 0.055)' : 'rgba(232, 152, 94, 0.036)';
    g.fill();

    // Outer stitched filament
    g.strokeStyle = hasKeyLock ? 'rgba(242, 201, 125, 0.32)' : 'rgba(201, 164, 106, 0.22)';
    g.lineWidth = hasKeyLock ? 1.8 : 1.1;
    g.setLineDash(hasFriendBonus ? [] : [5, 5]);
    g.stroke();
    g.setLineDash([]);

    // Sacred geometry radial spokes linking centroid to captured node coordinates
    g.strokeStyle = hasKeyLock ? 'rgba(242, 201, 125, 0.28)' : 'rgba(127, 168, 166, 0.22)';
    g.lineWidth = 1;
    for (const n of nodes) {
      g.beginPath();
      g.moveTo(centroid.x, centroid.y);
      g.lineTo(n.x, n.y);
      g.stroke();

      // Delicate woven leaf-seed imprint at node position
      g.beginPath();
      g.arc(n.x, n.y, 4.5, 0, Math.PI * 2);
      g.fillStyle = n.kind === 'heart' || n.kind === 'key' ? 'rgba(232, 152, 94, 0.35)' : 'rgba(127, 168, 166, 0.35)';
      g.fill();
      g.beginPath();
      g.arc(n.x, n.y, 11, 0, Math.PI * 2);
      g.strokeStyle = 'rgba(239, 230, 213, 0.14)';
      g.stroke();
    }

    // Center mandala knot
    const knotR = hasKeyLock ? 12 : 7;
    g.beginPath();
    g.arc(centroid.x, centroid.y, knotR, 0, Math.PI * 2);
    g.strokeStyle = mainColor;
    g.globalAlpha = 0.28;
    g.stroke();
    g.beginPath();
    g.arc(centroid.x, centroid.y, knotR * 0.45, 0, Math.PI * 2);
    g.fillStyle = accentColor;
    g.globalAlpha = 0.32;
    g.fill();

    g.restore();
  }

  private updateNodes(dt: number, simDt: number, isPausing: boolean): void {
    const sanctuaryRadius = 210;

    for (let i = this.nodes.length - 1; i >= 0; i--) {
      const n = this.nodes[i];
      if (n.harmonized) {
        n.harmonizeAnim += dt * 3.1;
        if (n.harmonizeAnim >= 1) {
          this.nodes.splice(i, 1);
        }
        continue;
      }

      n.markPulse = Math.max(0, n.markPulse - dt * 2.2);

      // Gentle sinusoidal drift around mist origin
      const t = this.simTime * n.driftFreq + n.phase;
      const targetX = n.driftOriginX + Math.sin(t) * n.driftAmpX;
      const targetY = n.driftOriginY + Math.cos(t * 0.85) * n.driftAmpY;

      n.vx += (targetX - n.x) * 2.2 * simDt;
      n.vy += (targetY - n.y) * 2.2 * simDt;

      // During The Pause, nodes inside Sanctuary drift softly toward alignment
      if (isPausing) {
        const dPlayer = dist(n, { x: this.playerX, y: this.playerY });
        if (dPlayer < sanctuaryRadius && dPlayer > 48) {
          const pull = (1 - dPlayer / sanctuaryRadius) * 22 * dt;
          const angle = Math.atan2(this.playerY - n.y, this.playerX - n.x);
          n.driftOriginX = lerp(n.driftOriginX, this.playerX - Math.cos(angle) * 65, dt * 0.65);
          n.driftOriginY = lerp(n.driftOriginY, this.playerY - Math.sin(angle) * 65, dt * 0.65);
          n.x += Math.cos(angle) * pull;
          n.y += Math.sin(angle) * pull;
        }
      }

      n.vx *= Math.exp(-3.2 * simDt);
      n.vy *= Math.exp(-3.2 * simDt);
      n.x = clamp(n.x + n.vx * simDt, 46, this.width - 46);
      n.y = clamp(n.y + n.vy * simDt, 46, this.height - 46);
    }
  }

  private updatePendulums(simDt: number): void {
    for (const p of this.pendulums) {
      p.cycleTimer += simDt;
      p.windupActive = p.cycleTimer >= p.cyclePeriod - 0.85 && p.cycleTimer < p.cyclePeriod;

      if (p.cycleTimer >= p.cyclePeriod) {
        p.cycleTimer = 0;
        p.rippleActive = true;
        p.rippleRadius = p.radius;
      }

      if (p.rippleActive) {
        const prevR = p.rippleRadius;
        p.rippleRadius += 125 * simDt;
        // Gently push unharmonized nodes outward on ripple ring crest
        for (const n of this.nodes) {
          if (n.harmonized) continue;
          const d = dist(p, n);
          if (d >= prevR - 10 && d <= p.rippleRadius + 10) {
            const ang = Math.atan2(n.y - p.y, n.x - p.x);
            n.vx += Math.cos(ang) * 90;
            n.vy += Math.sin(ang) * 90;
          }
        }
        if (p.rippleRadius >= p.rippleMaxRadius) {
          p.rippleActive = false;
        }
      }
    }
  }

  private updateHazards(dt: number, simDt: number, isPausing: boolean): void {
    const ch = getChapterDef(this.chapterIndex);
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const h = this.hazards[i];
      h.hitFlash = Math.max(0, h.hitFlash - dt * 5);

      if (h.state === 'dissolve') {
        h.dissolveAnim += dt * 2.8;
        if (h.dissolveAnim >= 1) {
          this.hazards.splice(i, 1);
          // Respawn cleanly later via maintain loop
        }
        continue;
      }

      h.angle += (h.state === 'windup' ? 5.2 : 1.5) * simDt;
      h.stateTimer -= simDt;

      if (h.state === 'patrol') {
        const toPlayerAngle = Math.atan2(this.playerY - h.y, this.playerX - h.x);
        const speed = ch.dissolverSpeed * 0.34;
        h.vx = lerp(h.vx, Math.cos(toPlayerAngle) * speed, Math.min(1, simDt * 1.4));
        h.vy = lerp(h.vy, Math.sin(toPlayerAngle) * speed, Math.min(1, simDt * 1.4));
        h.x = clamp(h.x + h.vx * simDt, 36, this.width - 36);
        h.y = clamp(h.y + h.vy * simDt, 36, this.height - 36);

        if (h.stateTimer <= 0 && dist(h, { x: this.playerX, y: this.playerY }) < 390) {
          h.state = 'windup';
          h.stateTimer = 0.68; // Clear audible + visual windup telegraph
          h.targetX = this.playerX;
          h.targetY = this.playerY;
          if (!isPausing) this.audio.playHazardTelegraph();
        }
      } else if (h.state === 'windup') {
        h.targetX = lerp(h.targetX, this.playerX, simDt * 2.5);
        h.targetY = lerp(h.targetY, this.playerY, simDt * 2.5);
        h.vx *= 0.9;
        h.vy *= 0.9;
        if (h.stateTimer <= 0) {
          h.state = 'lunge';
          h.stateTimer = 0.55;
          const ang = Math.atan2(h.targetY - h.y, h.targetX - h.x);
          h.vx = Math.cos(ang) * ch.dissolverSpeed * 2.0;
          h.vy = Math.sin(ang) * ch.dissolverSpeed * 2.0;
        }
      } else if (h.state === 'lunge') {
        h.x = clamp(h.x + h.vx * simDt, 32, this.width - 32);
        h.y = clamp(h.y + h.vy * simDt, 32, this.height - 32);
        if (h.stateTimer <= 0) {
          h.state = 'recover';
          h.stateTimer = 1.25;
        }
      } else if (h.state === 'recover') {
        h.vx *= Math.exp(-3 * simDt);
        h.vy *= Math.exp(-3 * simDt);
        h.x = clamp(h.x + h.vx * simDt, 32, this.width - 32);
        h.y = clamp(h.y + h.vy * simDt, 32, this.height - 32);
        if (h.stateTimer <= 0) {
          h.state = 'patrol';
          h.stateTimer = 2.0 + Math.random() * 1.4;
        }
      }

      // Check collision with player when NOT inside deep Pause sanctuary & not invulnerable
      if (
        !isPausing &&
        this.invulnTimer <= 0 &&
        dist(h, { x: this.playerX, y: this.playerY }) < h.radius + 14
      ) {
        this.onPlayerHit(h);
      }
    }
  }

  private onPlayerHit(source: DissolverHazard): void {
    const res = applyCoherenceDamage(this.coherence, 1);
    this.coherence = res.next;
    this.invulnTimer = 1.45;
    this.hurtFlashTimer = 0.35;
    this.crackedFlashTimer = 0.55;
    this.hitstopTimer = 0.055;
    this.trauma = Math.min(1, this.trauma + 0.55);
    this.currentCombo = 0;
    source.hitFlash = 1;
    source.state = 'recover';
    source.stateTimer = 1.6;

    // Knockback away from source
    const ang = Math.atan2(this.playerY - source.y, this.playerX - source.x);
    this.playerVx = Math.cos(ang) * 320;
    this.playerVy = Math.sin(ang) * 320;
    source.vx = -Math.cos(ang) * 160;
    source.vy = -Math.sin(ang) * 160;

    // Snip loose tail cleanly
    this.trail = [{ x: this.playerX, y: this.playerY, age: 0, isPauseTrail: false }];
    this.markedNodeIds.clear();

    this.audio.playHurt();
    this.spawnParticles(this.playerX, this.playerY, 20, '#C46875', 60, 210, 'spark');
    this.spawnRipple(this.playerX, this.playerY, 130, '#C46875', 2.6, 0.65);

    this.callbacks.onComboUpdate(0);
    this.emitHud();

    if (res.defeated) {
      this.audio.playDefeatSting();
      this.pendingOutcome = 'gameover';
      this.beatDelayTimer = 0.6;
    }
  }

  private updateFriend(dt: number, isPausing: boolean): void {
    if (!this.friend.active) return;
    this.friend.resonancePulse = Math.max(0, this.friend.resonancePulse - dt * 1.5);

    // Friend gracefully orbits opposite the player or gently gravitates toward nearest key/node
    let targetX = this.playerX + Math.cos(this.wallTime * 0.65 + Math.PI) * 115;
    let targetY = this.playerY + Math.sin(this.wallTime * 0.65 + Math.PI) * 95;

    let closest: TapestryNode | null = null;
    let bestD = 260;
    for (const n of this.nodes) {
      if (n.harmonized) continue;
      const d = dist(n, { x: this.playerX, y: this.playerY });
      if (d < bestD && d > 55) {
        bestD = d;
        closest = n;
      }
    }
    if (closest) {
      targetX = lerp(targetX, closest.x, 0.55);
      targetY = lerp(targetY, closest.y, 0.55);
    }

    const rate = isPausing ? 2.4 : 3.2;
    this.friend.vx = lerp(this.friend.vx, (targetX - this.friend.x) * rate, Math.min(1, dt * 4));
    this.friend.vy = lerp(this.friend.vy, (targetY - this.friend.y) * rate, Math.min(1, dt * 4));
    this.friend.x = clamp(this.friend.x + this.friend.vx * dt, 36, this.width - 36);
    this.friend.y = clamp(this.friend.y + this.friend.vy * dt, 36, this.height - 36);

    const last = this.friend.trail[this.friend.trail.length - 1];
    if (!last || dist(this.friend, last) > 10) {
      this.friend.trail.push({ x: this.friend.x, y: this.friend.y });
      if (this.friend.trail.length > 22) this.friend.trail.shift();
    }
  }

  private maintainNodePopulation(): void {
    const ch = getChapterDef(this.chapterIndex);
    const activeNodes = this.nodes.filter((n) => !n.harmonized);
    if (activeNodes.length < 4) {
      this.spawnNode(Math.random() < 0.55 ? 'heart' : 'lattice');
      this.spawnNode('lattice');
      if (ch.keyLockPairs > 0) {
        const hasKey = activeNodes.some((n) => n.kind === 'key');
        const hasLock = activeNodes.some((n) => n.kind === 'lock');
        if (!hasKey || !hasLock) this.spawnKeyLockPair();
      }
    }

    // Ensure at least one echo node appears in chapters that feature them
    if (ch.echoCount > 0 && activeNodes.every((n) => n.kind !== 'echo') && Math.random() < 0.015) {
      this.spawnNode('echo');
    }

    // Gently keep hazards replenished to chapter budget
    const activeHazards = this.hazards.filter((h) => h.state !== 'dissolve').length;
    if (activeHazards < ch.dissolverCount && Math.random() < 0.008) {
      this.spawnHazard();
    }
  }

  private updateFx(dt: number): void {
    for (const p of this.particles) {
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.pow(p.drag, dt * 60);
      p.vy *= Math.pow(p.drag, dt * 60);
    }

    for (const r of this.ripples) {
      if (!r.active) continue;
      r.life += dt;
      if (r.life >= r.maxLife) {
        r.active = false;
        continue;
      }
      const progress = r.life / r.maxLife;
      const eased = 1 - Math.pow(1 - progress, 3);
      r.radius = 12 + (r.maxRadius - 12) * eased;
    }

    for (const l of this.labels) {
      if (!l.active) continue;
      l.life += dt;
      l.y += l.vy * dt;
      l.vy *= Math.pow(0.95, dt * 60);
      if (l.life >= l.maxLife) {
        l.active = false;
      }
    }

    if (this.loopFlash.active) {
      this.loopFlash.life += dt;
      if (this.loopFlash.life >= this.loopFlash.maxLife) {
        this.loopFlash.active = false;
      }
    }
  }

  private finalizeRun(outcome: 'victory' | 'gameover'): void {
    const isNewBest = this.score >= this.bestScore && this.score > 0;
    if (this.score > this.bestScore) {
      this.bestScore = this.score;
      savePersistedProgress({ bestScore: this.bestScore });
    }
    this.phase = outcome;
    this.audio.silenceAll();
    const ch = getChapterDef(this.chapterIndex);
    this.emitHud();
    this.callbacks.onRunEnd({
      outcome,
      score: Math.round(this.score),
      bestScore: Math.round(this.bestScore),
      chapterReached: this.chapterIndex + 1,
      chapterRoman: ch.roman,
      chapterTitle: ch.title,
      totalNodes: this.totalNodes,
      loopsClosed: this.loopsClosed,
      keyLocksMatched: this.keyLocksMatched,
      maxCombo: this.maxCombo,
      elapsedSeconds: Math.round(this.elapsedSeconds),
      endlessMode: this.endlessMode,
      isNewBest,
    });
  }

  private emitHud(): void {
    const ch = getChapterDef(this.chapterIndex);
    this.callbacks.onHudChange({
      phase: this.phase,
      score: Math.round(this.score),
      bestScore: Math.round(this.bestScore),
      coherence: this.coherence,
      maxCoherence: MAX_COHERENCE,
      crackedFlash: this.crackedFlashTimer > 0,
      chapterIndex: this.chapterIndex,
      chapterRoman: ch.roman,
      chapterTitle: ch.title,
      chapterSubtitle: ch.subtitle,
      chapterNodes: this.chapterNodes,
      chapterGoal: ch.goalNodes,
      totalNodes: this.totalNodes,
      loopsClosed: this.loopsClosed,
      keyLocksMatched: this.keyLocksMatched,
      maxCombo: this.maxCombo,
      currentCombo: this.currentCombo,
      elapsedSeconds: Math.round(this.elapsedSeconds),
      endlessMode: this.endlessMode,
      highestChapter: this.highestChapter,
      isPausedByHold: this.pauseFactor > 0.35,
      friendActive: this.friend.active,
      muted: this.audio.isMuted(),
      bannerTick: this.bannerTick,
    });
  }

  private render(): void {
    const g = this.ctx;
    const w = this.width;
    const h = this.height;

    // Skip redundant canvas draws when opaque Title artwork covers the viewport
    if (this.phase === 'title' && this.titleActive) {
      return;
    }

    g.save();

    // Decaying trauma shake
    if (this.trauma > 0.001) {
      const shake = this.trauma * this.trauma * 7.5;
      g.translate((Math.random() * 2 - 1) * shake, (Math.random() * 2 - 1) * shake);
    }

    // 1. Pre-baked dusk + linen weave canvas (single blit)
    g.drawImage(this.pauseFactor > 0.15 ? this.bgPauseCanvas : this.bgCanvas, 0, 0, w, h);

    // 2. Drifting atmospheric mist clouds (cached offscreen sprites)
    for (const c of this.mistClouds) {
      const cx = c.x * w;
      const cy = c.y * h;
      g.globalAlpha = c.alpha;
      g.drawImage(
        c.hue === 'warm' ? this.warmMistSprite : this.coolMistSprite,
        cx - c.radius,
        cy - c.radius,
        c.radius * 2,
        c.radius * 2
      );
    }
    g.globalAlpha = 1;

    // 4. Slow celestial astrolabe geometry rings
    this.renderAstrolabeRings(g, w, h);

    // 5. Floating dust motes
    for (const m of this.motes) {
      const pulse = 0.7 + Math.sin(this.wallTime * 1.4 + m.phase) * 0.3;
      g.fillStyle = `rgba(239, 230, 213, ${m.alpha * pulse})`;
      g.beginPath();
      g.arc(m.x * w, m.y * h, m.size, 0, Math.PI * 2);
      g.fill();
    }

    // 6. Permanently woven player tapestry layer
    if (this.phase !== 'title') {
      g.drawImage(this.tapestryCanvas, 0, 0, w, h);
    }

    // 7. Pause sanctuary overlay aura + Ley-Lines connecting Key/Lock pairs
    if (this.phase === 'playing' || this.phase === 'paused') {
      if (this.pauseFactor > 0.02) {
        this.renderSanctuaryLens(g);
      }
      this.renderFirstLoopHint(g);
      this.renderKeyLockLeyLines(g);
      this.renderLoopFlash(g);
      this.renderPendulums(g);
      this.renderNodes(g);
      this.renderHazards(g);
      this.renderFriend(g);
      this.renderTrail(g);
      this.renderPlayer(g);
      this.renderRipples(g);
      this.renderParticles(g);
      this.renderLabels(g);
    }

    // Subtle damage vignette flash
    if (this.hurtFlashTimer > 0) {
      const a = clamp(this.hurtFlashTimer / 0.35, 0, 1) * 0.32;
      const vg = g.createRadialGradient(w * 0.5, h * 0.5, Math.min(w, h) * 0.28, w * 0.5, h * 0.5, Math.max(w, h) * 0.65);
      vg.addColorStop(0, 'rgba(196, 104, 117, 0)');
      vg.addColorStop(1, `rgba(196, 104, 117, ${a})`);
      g.fillStyle = vg;
      g.fillRect(0, 0, w, h);
    }

    // Low coherence subtle warm warning rim
    if (this.phase === 'playing' && this.coherence === 1) {
      const pulse = 0.08 + Math.sin(this.wallTime * 3.2) * 0.04;
      const vg = g.createRadialGradient(w * 0.5, h * 0.5, Math.min(w, h) * 0.34, w * 0.5, h * 0.5, Math.max(w, h) * 0.66);
      vg.addColorStop(0, 'rgba(196, 104, 117, 0)');
      vg.addColorStop(1, `rgba(196, 104, 117, ${pulse})`);
      g.fillStyle = vg;
      g.fillRect(0, 0, w, h);
    }

    g.restore();
  }

  private renderAstrolabeRings(g: CanvasRenderingContext2D, w: number, h: number): void {
    const cx = w * 0.5;
    const cy = h * 0.5;
    const minSide = Math.min(w, h);
    g.save();
    g.translate(cx, cy);

    g.strokeStyle = 'rgba(201, 164, 106, 0.075)';
    g.lineWidth = 1;
    g.beginPath();
    g.arc(0, 0, minSide * 0.36, 0, Math.PI * 2);
    g.stroke();

    g.strokeStyle = 'rgba(127, 168, 166, 0.065)';
    g.setLineDash([4, 12]);
    g.rotate(this.simTime * 0.03);
    g.beginPath();
    g.arc(0, 0, minSide * 0.48, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);

    // Delicate cardinal hairlines
    g.strokeStyle = 'rgba(239, 230, 213, 0.04)';
    g.beginPath();
    g.moveTo(-minSide * 0.52, 0);
    g.lineTo(minSide * 0.52, 0);
    g.moveTo(0, -minSide * 0.52);
    g.lineTo(0, minSide * 0.52);
    g.stroke();
    g.restore();
  }

  private renderFirstLoopHint(g: CanvasRenderingContext2D): void {
    if (this.loopsClosed > 0 || this.chapterIndex > 0) return;
    const firstNode = this.nodes.find((n) => !n.harmonized);
    if (!firstNode) return;
    const pulse = 0.25 + Math.sin(this.wallTime * 2.4) * 0.1;
    g.save();
    g.strokeStyle = `rgba(242, 201, 125, ${pulse})`;
    g.lineWidth = 1.25;
    g.setLineDash([5, 7]);
    g.beginPath();
    g.arc(firstNode.x, firstNode.y, 44, this.wallTime * 0.5, this.wallTime * 0.5 + Math.PI * 2);
    g.stroke();
    g.setLineDash([]);
    g.restore();
  }

  private renderSanctuaryLens(g: CanvasRenderingContext2D): void {
    const p = this.pauseFactor;
    const r = 210 * (0.65 + 0.35 * p);
    g.save();
    // Subtle dark stillness tint outside sanctuary
    g.fillStyle = `rgba(7, 12, 16, ${p * 0.34})`;
    g.fillRect(0, 0, this.width, this.height);

    // Fast cached aura sprite (zero per-frame gradient allocation)
    g.globalAlpha = p;
    g.drawImage(this.sanctuaryAuraSprite, this.playerX - r, this.playerY - r, r * 2, r * 2);
    g.globalAlpha = 1;

    // Brass sanctuary ring
    g.strokeStyle = `rgba(242, 201, 125, ${p * 0.55})`;
    g.lineWidth = 1.4;
    g.setLineDash([8, 8]);
    g.beginPath();
    g.arc(this.playerX, this.playerY, r, this.wallTime * 0.3, this.wallTime * 0.3 + Math.PI * 2);
    g.stroke();
    g.setLineDash([]);

    g.strokeStyle = `rgba(127, 168, 166, ${p * 0.38})`;
    g.lineWidth = 1;
    g.beginPath();
    g.arc(this.playerX, this.playerY, r * 0.72, 0, Math.PI * 2);
    g.stroke();
    g.restore();
  }

  private renderKeyLockLeyLines(g: CanvasRenderingContext2D): void {
    const keys = this.nodes.filter((n) => !n.harmonized && n.kind === 'key');
    const locks = this.nodes.filter((n) => !n.harmonized && n.kind === 'lock');
    if (keys.length === 0 || locks.length === 0) return;

    g.save();
    for (const k of keys) {
      const l = locks.find((item) => item.pairId === k.pairId);
      if (!l) continue;
      const baseAlpha = 0.16 + this.pauseFactor * 0.52;
      g.strokeStyle = `rgba(242, 201, 125, ${baseAlpha})`;
      g.lineWidth = 1.2 + this.pauseFactor * 1.1;
      g.setLineDash([5, 7]);
      g.beginPath();
      g.moveTo(k.x, k.y);
      g.lineTo(l.x, l.y);
      g.stroke();
    }
    g.setLineDash([]);
    g.restore();
  }

  private renderLoopFlash(g: CanvasRenderingContext2D): void {
    if (!this.loopFlash.active || this.loopFlash.poly.length < 3) return;
    const t = this.loopFlash.life / this.loopFlash.maxLife;
    const alpha = Math.pow(1 - t, 1.8);
    g.save();
    g.beginPath();
    this.loopFlash.poly.forEach((p, idx) => {
      if (idx === 0) g.moveTo(p.x, p.y);
      else g.lineTo(p.x, p.y);
    });
    g.closePath();
    g.fillStyle = this.loopFlash.color;
    g.globalAlpha = alpha * 0.22;
    g.fill();
    g.lineWidth = 3.5 * (1 - t * 0.5);
    g.strokeStyle = '#FFF5E1';
    g.globalAlpha = alpha * 0.85;
    g.stroke();
    g.restore();
  }

  private renderPendulums(g: CanvasRenderingContext2D): void {
    for (const p of this.pendulums) {
      g.save();
      g.translate(p.x, p.y);

      if (p.windupActive) {
        const wProg = 1 - (p.cyclePeriod - p.cycleTimer) / 0.85;
        g.strokeStyle = `rgba(196, 104, 117, ${0.25 + wProg * 0.55})`;
        g.lineWidth = 2;
        g.beginPath();
        g.arc(0, 0, p.radius + 8 + wProg * 12, 0, Math.PI * 2);
        g.stroke();
      }

      // Stationary brass echo disc
      g.strokeStyle = 'rgba(201, 164, 106, 0.45)';
      g.lineWidth = 1.6;
      g.beginPath();
      g.arc(0, 0, p.radius, 0, Math.PI * 2);
      g.stroke();

      g.beginPath();
      g.arc(0, 0, p.radius * 0.55, 0, Math.PI * 2);
      g.strokeStyle = 'rgba(127, 168, 166, 0.38)';
      g.stroke();

      g.fillStyle = 'rgba(201, 164, 106, 0.6)';
      g.beginPath();
      g.arc(0, 0, 3.5, 0, Math.PI * 2);
      g.fill();
      g.restore();

      if (p.rippleActive) {
        const a = Math.max(0, 1 - p.rippleRadius / p.rippleMaxRadius);
        g.save();
        g.strokeStyle = `rgba(201, 164, 106, ${a * 0.42})`;
        g.lineWidth = 1.8;
        g.beginPath();
        g.arc(p.x, p.y, p.rippleRadius, 0, Math.PI * 2);
        g.stroke();
        g.restore();
      }
    }
  }

  private renderNodes(g: CanvasRenderingContext2D): void {
    for (const n of this.nodes) {
      const birthScale = clamp((this.simTime - n.birthTime) / 0.35 + 0.15, 0.2, 1);
      const dissolveScale = n.harmonized ? 1 + n.harmonizeAnim * 0.9 : 1;
      const alpha = n.harmonized ? Math.max(0, 1 - n.harmonizeAnim) : 1;
      const pulse = 1 + Math.sin(this.wallTime * 2.6 + n.phase) * 0.06 + n.markPulse * 0.2;

      g.save();
      g.translate(n.x, n.y);
      g.scale(birthScale * dissolveScale * pulse, birthScale * dissolveScale * pulse);
      g.globalAlpha = alpha;

      // Cached soft aura halo (zero per-frame gradient allocation)
      const haloSprite =
        n.kind === 'heart' || n.kind === 'key'
          ? this.warmHaloSprite
          : n.kind === 'echo'
          ? this.echoHaloSprite
          : this.coolHaloSprite;
      const haloSize = n.radius * 4.2;
      g.drawImage(haloSprite, -haloSize * 0.5, -haloSize * 0.5, haloSize, haloSize);

      if (n.kind === 'heart') {
        // Organic warm seed / petal
        g.fillStyle = '#E8985E';
        g.strokeStyle = '#FFF0D8';
        g.lineWidth = 1.4;
        g.beginPath();
        g.moveTo(0, -14);
        g.bezierCurveTo(13, -7, 12, 10, 0, 14);
        g.bezierCurveTo(-12, 10, -13, -7, 0, -14);
        g.closePath();
        g.fill();
        g.stroke();

        // Leaf central vein
        g.strokeStyle = 'rgba(255, 240, 216, 0.65)';
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(0, -9);
        g.lineTo(0, 9);
        g.stroke();
      } else if (n.kind === 'lattice') {
        // Celadon rotated geometric prism
        g.rotate(this.wallTime * 0.35 + n.phase);
        g.fillStyle = '#6B9998';
        g.strokeStyle = '#E3F0EF';
        g.lineWidth = 1.4;
        g.beginPath();
        for (let k = 0; k < 6; k++) {
          const ang = (k * Math.PI) / 3;
          const px = Math.cos(ang) * 13;
          const py = Math.sin(ang) * 13;
          if (k === 0) g.moveTo(px, py);
          else g.lineTo(px, py);
        }
        g.closePath();
        g.fill();
        g.stroke();

        g.fillStyle = '#E3F0EF';
        g.beginPath();
        g.arc(0, 0, 3.2, 0, Math.PI * 2);
        g.fill();
      } else if (n.kind === 'key') {
        // Golden Key node
        g.strokeStyle = '#F7D294';
        g.lineWidth = 2.2;
        g.beginPath();
        g.arc(-4, 0, 7.5, 0, Math.PI * 2);
        g.stroke();
        g.beginPath();
        g.moveTo(3.5, 0);
        g.lineTo(13, 0);
        g.moveTo(10, 0);
        g.lineTo(10, 5.5);
        g.moveTo(13, 0);
        g.lineTo(13, 4);
        g.stroke();
      } else if (n.kind === 'lock') {
        // Celadon Lock node with inner keyhole
        g.fillStyle = '#1B343D';
        g.strokeStyle = '#96C5C2';
        g.lineWidth = 2.2;
        g.beginPath();
        g.arc(0, 0, 14, 0, Math.PI * 2);
        g.fill();
        g.stroke();
        g.fillStyle = '#F7D294';
        g.beginPath();
        g.arc(0, -2.5, 3.5, 0, Math.PI * 2);
        g.fill();
        g.beginPath();
        g.moveTo(-2, -1);
        g.lineTo(2, -1);
        g.lineTo(3, 6.5);
        g.lineTo(-3, 6.5);
        g.closePath();
        g.fill();
      } else if (n.kind === 'echo') {
        // Ancient concentric ivory-gold sundial disc
        g.strokeStyle = '#EFE6D5';
        g.lineWidth = 1.6;
        g.beginPath();
        g.arc(0, 0, 16, 0, Math.PI * 2);
        g.stroke();
        g.strokeStyle = '#E8B86D';
        g.lineWidth = 1.4;
        g.beginPath();
        g.arc(0, 0, 10, 0, Math.PI * 2);
        g.stroke();
        g.fillStyle = '#FFF4DC';
        g.beginPath();
        g.arc(0, 0, 4.2, 0, Math.PI * 2);
        g.fill();
        // Orbiting bead
        const ox = Math.cos(this.wallTime * 1.9 + n.phase) * 16;
        const oy = Math.sin(this.wallTime * 1.9 + n.phase) * 16;
        g.fillStyle = '#F7D294';
        g.beginPath();
        g.arc(ox, oy, 2.8, 0, Math.PI * 2);
        g.fill();
      }

      g.restore();
    }
  }

  private renderHazards(g: CanvasRenderingContext2D): void {
    for (const h of this.hazards) {
      g.save();
      g.translate(h.x, h.y);

      if (h.state === 'dissolve') {
        const s = 1 + h.dissolveAnim * 0.9;
        g.scale(s, s);
        g.globalAlpha = Math.max(0, 1 - h.dissolveAnim);
      }

      // Clear windup telegraph ring + aim sight line
      if (h.state === 'windup') {
        const prog = clamp(1 - h.stateTimer / 0.68, 0, 1);
        g.save();
        g.strokeStyle = `rgba(224, 118, 130, ${0.4 + prog * 0.5})`;
        g.lineWidth = 1.6;
        g.setLineDash([4, 5]);
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(h.targetX - h.x, h.targetY - h.y);
        g.stroke();
        g.setLineDash([]);

        g.beginPath();
        g.arc(0, 0, h.radius + 20 * (1 - prog) + 6, 0, Math.PI * 2);
        g.stroke();
        g.restore();
      }

      // Distinct angular spiked diamond silhouette (never confused with soft round seeds)
      g.rotate(h.angle);
      const fill =
        h.hitFlash > 0.2
          ? '#FFF2E0'
          : h.state === 'dissolve'
          ? '#F2C97D'
          : h.state === 'windup' || h.state === 'lunge'
          ? '#D16D7B'
          : '#9E5361';
      g.fillStyle = fill;
      g.strokeStyle = '#F2C6CC';
      g.lineWidth = 1.4;

      g.beginPath();
      for (let i = 0; i < 8; i++) {
        const ang = (i * Math.PI) / 4;
        const r = i % 2 === 0 ? h.radius + 4 : h.radius * 0.52;
        const px = Math.cos(ang) * r;
        const py = Math.sin(ang) * r;
        if (i === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.closePath();
      g.fill();
      g.stroke();

      // Inner hollow dark eye
      g.fillStyle = '#0D151B';
      g.beginPath();
      g.arc(0, 0, 4.2, 0, Math.PI * 2);
      g.fill();

      g.restore();
    }
  }

  private renderFriend(g: CanvasRenderingContext2D): void {
    if (!this.friend.active) return;

    // Friend silk trail
    if (this.friend.trail.length > 1) {
      g.save();
      g.strokeStyle = 'rgba(239, 230, 213, 0.34)';
      g.lineWidth = 2;
      g.lineCap = 'round';
      g.beginPath();
      this.friend.trail.forEach((p, idx) => {
        if (idx === 0) g.moveTo(p.x, p.y);
        else g.lineTo(p.x, p.y);
      });
      g.stroke();
      g.restore();
    }

    // Friend Spark body (distinct pearl-gold lotus ring)
    g.save();
    g.translate(this.friend.x, this.friend.y);
    const pulse = 1 + Math.sin(this.wallTime * 3.1) * 0.08 + this.friend.resonancePulse * 0.35;
    g.scale(pulse, pulse);

    g.drawImage(this.echoHaloSprite, -28, -28, 56, 56);

    g.strokeStyle = '#EFE6D5';
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(0, 0, 10, 0, Math.PI * 2);
    g.stroke();

    g.fillStyle = '#F7D294';
    g.beginPath();
    g.arc(0, 0, 5, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  private renderTrail(g: CanvasRenderingContext2D): void {
    const n = this.trail.length;
    if (n < 2) return;

    g.save();
    g.lineCap = 'round';
    g.lineJoin = 'round';

    for (let i = 1; i < n; i++) {
      const a = this.trail[i - 1];
      const b = this.trail[i];
      const life = clamp(1 - b.age / TRAIL_MAX_AGE, 0, 1);
      if (life <= 0.01) continue;

      g.strokeStyle = b.isPauseTrail
        ? `rgba(148, 200, 198, ${life * 0.85})`
        : `rgba(244, 184, 120, ${life * 0.85})`;
      g.lineWidth = 1.6 + life * 3.0;
      g.beginPath();
      g.moveTo(a.x, a.y);
      g.lineTo(b.x, b.y);
      g.stroke();
    }
    g.restore();
  }

  private renderPlayer(g: CanvasRenderingContext2D): void {
    g.save();
    g.translate(this.playerX, this.playerY);
    if (this.invulnTimer > 0 && Math.floor(this.wallTime * 16) % 2 === 0) {
      g.globalAlpha = 0.55;
    }

    // Cached radiant warm/cool halo
    g.drawImage(
      this.pauseFactor > 0.35 ? this.coolHaloSprite : this.warmHaloSprite,
      -42,
      -42,
      84,
      84
    );

    g.rotate(this.playerAngle);
    g.scale(this.playerScaleX, this.playerScaleY);

    // Outer geometric lattice compass halo (digital structure)
    g.strokeStyle = this.pauseFactor > 0.35 ? '#96CCC9' : '#C9A46A';
    g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(18, 0);
    g.lineTo(0, 13);
    g.lineTo(-15, 0);
    g.lineTo(0, -13);
    g.closePath();
    g.stroke();

    // Inner luminous warm hearth core (human heart)
    g.fillStyle = '#F7C98B';
    g.strokeStyle = '#FFF5E1';
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(0, 0, 7.5, 0, Math.PI * 2);
    g.fill();
    g.stroke();

    g.restore();
  }

  private renderRipples(g: CanvasRenderingContext2D): void {
    for (const r of this.ripples) {
      if (!r.active) continue;
      const a = Math.max(0, 1 - r.life / r.maxLife);
      g.save();
      g.strokeStyle = r.color;
      g.globalAlpha = a * 0.72;
      g.lineWidth = r.lineWidth;
      g.beginPath();
      g.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
      g.stroke();
      g.restore();
    }
  }

  private renderParticles(g: CanvasRenderingContext2D): void {
    for (const p of this.particles) {
      if (!p.active) continue;
      const a = Math.max(0, 1 - p.life / p.maxLife);
      g.save();
      g.globalAlpha = a;
      g.fillStyle = p.color;
      g.beginPath();
      if (p.kind === 'petal') {
        g.ellipse(p.x, p.y, p.size * 1.35, p.size * 0.72, Math.atan2(p.vy, p.vx), 0, Math.PI * 2);
      } else {
        g.arc(p.x, p.y, p.size * (0.4 + 0.6 * a), 0, Math.PI * 2);
      }
      g.fill();
      g.restore();
    }
  }

  private renderLabels(g: CanvasRenderingContext2D): void {
    for (const l of this.labels) {
      if (!l.active) continue;
      const t = l.life / l.maxLife;
      const a = t < 0.2 ? t / 0.2 : Math.max(0, 1 - (t - 0.2) / 0.8);
      g.save();
      g.globalAlpha = a;
      g.textAlign = 'center';
      g.font = '600 19px "Fraunces", Georgia, serif';
      g.fillStyle = '#0A1217';
      g.fillText(l.text, l.x + 1, l.y + 1);
      g.fillStyle = l.color;
      g.fillText(l.text, l.x, l.y);

      if (l.subtext) {
        g.font = '500 11px "Plus Jakarta Sans", sans-serif';
        g.fillStyle = '#0A1217';
        g.fillText(l.subtext, l.x + 1, l.y + 17);
        g.fillStyle = '#EFE6D5';
        g.fillText(l.subtext, l.x, l.y + 16);
      }
      g.restore();
    }
  }
}
