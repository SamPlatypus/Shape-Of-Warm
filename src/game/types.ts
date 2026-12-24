export type GamePhase = 'title' | 'playing' | 'paused' | 'victory' | 'gameover';

export type NodeKind = 'heart' | 'lattice' | 'key' | 'lock' | 'echo';

export interface Point {
  x: number;
  y: number;
}

export interface TapestryNode {
  id: number;
  kind: NodeKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  phase: number;
  pairId?: number; // Links a 'key' node to its matching 'lock' node
  birthTime: number;
  harmonized: boolean;
  harmonizeAnim: number; // 0 -> 1 dissolve animation on capture
  markPulse: number; // 0 -> 1 glow when currently enclosed by active trail
  driftOriginX: number;
  driftOriginY: number;
  driftAmpX: number;
  driftAmpY: number;
  driftFreq: number;
}

export type HazardState = 'patrol' | 'windup' | 'lunge' | 'recover' | 'dissolve';

export interface DissolverHazard {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  angle: number;
  state: HazardState;
  stateTimer: number;
  targetX: number;
  targetY: number;
  dissolveAnim: number;
  hitFlash: number;
}

export interface EchoPendulum {
  id: number;
  x: number;
  y: number;
  radius: number;
  cycleTimer: number;
  cyclePeriod: number;
  rippleActive: boolean;
  rippleRadius: number;
  rippleMaxRadius: number;
  windupActive: boolean;
}

export interface TrailPoint {
  x: number;
  y: number;
  age: number;
  isPauseTrail: boolean;
}

export interface FriendSpark {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  trail: Point[];
  targetNodeId: number | null;
  resonancePulse: number;
}

export interface WovenFilament {
  points: Point[];
  centroid: Point;
  color: string;
  accentColor: string;
  nodeCount: number;
  hasKeyLock: boolean;
  hasFriendBonus: boolean;
  createdAt: number;
  alpha: number;
}

export interface ChapterDef {
  index: number; // 0-based
  roman: string;
  title: string;
  subtitle: string;
  goalNodes: number;
  spawnHeart: number;
  spawnLattice: number;
  keyLockPairs: number;
  echoCount: number;
  dissolverCount: number;
  pendulumCount: number;
  friendActive: boolean;
  dissolverSpeed: number;
  driftSpeed: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  score: number;
  bestScore: number;
  coherence: number;
  maxCoherence: number;
  crackedFlash: boolean;
  chapterIndex: number;
  chapterRoman: string;
  chapterTitle: string;
  chapterSubtitle: string;
  chapterNodes: number;
  chapterGoal: number;
  totalNodes: number;
  loopsClosed: number;
  keyLocksMatched: number;
  maxCombo: number;
  currentCombo: number;
  elapsedSeconds: number;
  endlessMode: boolean;
  highestChapter: number;
  isPausedByHold: boolean;
  friendActive: boolean;
  muted: boolean;
  bannerTick: number;
}

export interface RunStats {
  outcome: 'victory' | 'gameover';
  score: number;
  bestScore: number;
  chapterReached: number;
  chapterRoman: string;
  chapterTitle: string;
  totalNodes: number;
  loopsClosed: number;
  keyLocksMatched: number;
  maxCombo: number;
  elapsedSeconds: number;
  endlessMode: boolean;
  isNewBest: boolean;
}

export interface LoopEvalResult {
  scoreGain: number;
  nodeCount: number;
  keyLockMatches: number;
  hazardsHarmonized: number;
  comboNext: number;
  restoresCoherence: boolean;
  friendAssisted: boolean;
}
