import type {
  ChapterDef,
  DissolverHazard,
  LoopEvalResult,
  TapestryNode,
} from './types';

export const MAX_COHERENCE = 3;
export const STORAGE_KEY_BEST = 'shape_of_warm_best_v1';
export const STORAGE_KEY_CHAPTER = 'shape_of_warm_highest_chapter_v1';
export const STORAGE_KEY_MUTED = 'shape_of_warm_muted_v1';

export const CHAPTERS: ChapterDef[] = [
  {
    index: 0,
    roman: 'I',
    title: 'Ordinary Light',
    subtitle: 'Sweep a circle around drifting seeds to close the loop',
    goalNodes: 6,
    spawnHeart: 4,
    spawnLattice: 3,
    keyLockPairs: 0,
    echoCount: 0,
    dissolverCount: 0,
    pendulumCount: 0,
    friendActive: false,
    dissolverSpeed: 0,
    driftSpeed: 0.65,
  },
  {
    index: 1,
    roman: 'II',
    title: 'Tracks of the Mist',
    subtitle: 'Hold Space to pause time and align Key and Lock pairs',
    goalNodes: 10,
    spawnHeart: 3,
    spawnLattice: 3,
    keyLockPairs: 2,
    echoCount: 1,
    dissolverCount: 0,
    pendulumCount: 1,
    friendActive: false,
    dissolverSpeed: 0,
    driftSpeed: 0.85,
  },
  {
    index: 2,
    roman: 'III',
    title: 'The Drift Current',
    subtitle: 'Enclose unraveling wisps inside a loop to harmonize them',
    goalNodes: 12,
    spawnHeart: 3,
    spawnLattice: 3,
    keyLockPairs: 2,
    echoCount: 1,
    dissolverCount: 2,
    pendulumCount: 1,
    friendActive: false,
    dissolverSpeed: 135,
    driftSpeed: 1.0,
  },
  {
    index: 3,
    roman: 'IV',
    title: 'Geometry of Compassion',
    subtitle: 'A companion spark joins your thread — you are not alone',
    goalNodes: 14,
    spawnHeart: 4,
    spawnLattice: 3,
    keyLockPairs: 2,
    echoCount: 2,
    dissolverCount: 3,
    pendulumCount: 2,
    friendActive: true,
    dissolverSpeed: 155,
    driftSpeed: 1.15,
  },
  {
    index: 4,
    roman: 'V',
    title: 'The Closed Loop',
    subtitle: 'Complete the living tapestry into the final resonant chord',
    goalNodes: 16,
    spawnHeart: 4,
    spawnLattice: 4,
    keyLockPairs: 3,
    echoCount: 2,
    dissolverCount: 3,
    pendulumCount: 2,
    friendActive: true,
    dissolverSpeed: 175,
    driftSpeed: 1.25,
  },
];

export function getChapterDef(index: number): ChapterDef {
  if (index < CHAPTERS.length) return CHAPTERS[Math.max(0, index)];
  const extra = index - CHAPTERS.length + 1;
  return {
    index,
    roman: `${index + 1}`,
    title: `Endless Loom ${extra}`,
    subtitle: 'Continue weaving your cosmic tapestry',
    goalNodes: 16 + extra * 2,
    spawnHeart: 4,
    spawnLattice: 4,
    keyLockPairs: 3,
    echoCount: 2,
    dissolverCount: Math.min(5, 3 + Math.floor(extra / 2)),
    pendulumCount: Math.min(3, 2 + Math.floor(extra / 3)),
    friendActive: true,
    dissolverSpeed: Math.min(230, 175 + extra * 10),
    driftSpeed: Math.min(1.8, 1.25 + extra * 0.08),
  };
}

/**
 * Computes how many matched Key & Lock pairs exist in a set of enclosed nodes.
 */
export function countKeyLockMatches(nodes: TapestryNode[]): number {
  const keyPairs = new Set<number>();
  const lockPairs = new Set<number>();
  for (const n of nodes) {
    if (n.pairId === undefined) continue;
    if (n.kind === 'key') keyPairs.add(n.pairId);
    if (n.kind === 'lock') lockPairs.add(n.pairId);
  }
  let matched = 0;
  for (const pid of keyPairs) {
    if (lockPairs.has(pid)) matched++;
  }
  return matched;
}

/**
 * Calculates score, combo progression, bonuses, and coherence restoration
 * when the player closes a tapestry loop around nodes and hazards.
 */
export function evaluateClosedLoop(params: {
  enclosedNodes: TapestryNode[];
  enclosedHazards: DissolverHazard[];
  currentCombo: number;
  usedPauseHarmony: boolean;
  friendAssisted: boolean;
  currentCoherence: number;
  maxCoherence?: number;
}): LoopEvalResult {
  const {
    enclosedNodes,
    enclosedHazards,
    currentCombo,
    usedPauseHarmony,
    friendAssisted,
    currentCoherence,
    maxCoherence = MAX_COHERENCE,
  } = params;

  const nodeCount = enclosedNodes.length;
  const hazardsHarmonized = enclosedHazards.length;
  if (nodeCount === 0 && hazardsHarmonized === 0) {
    return {
      scoreGain: 0,
      nodeCount: 0,
      keyLockMatches: 0,
      hazardsHarmonized: 0,
      comboNext: currentCombo,
      restoresCoherence: false,
      friendAssisted: false,
    };
  }

  let base = 0;
  for (const n of enclosedNodes) {
    if (n.kind === 'echo') base += 90;
    else if (n.kind === 'key' || n.kind === 'lock') base += 70;
    else base += 50;
  }

  const keyLockMatches = countKeyLockMatches(enclosedNodes);
  base += keyLockMatches * 220;
  base += hazardsHarmonized * 140;

  // Multi-node chord bonus (scales quadratically for graceful large weaves)
  const chordBonus = nodeCount >= 2 ? (nodeCount - 1) * 40 : 0;
  const pauseBonus = usedPauseHarmony ? 1.25 : 1.0;
  const friendBonus = friendAssisted ? 1.2 : 1.0;

  const comboNext = currentCombo + 1;
  const comboMult = 1 + Math.min(comboNext - 1, 6) * 0.25;

  const scoreGain = Math.round((base + chordBonus) * comboMult * pauseBonus * friendBonus);
  const restoresCoherence =
    (nodeCount >= 3 || keyLockMatches >= 1 || hazardsHarmonized >= 1) &&
    currentCoherence < maxCoherence;

  return {
    scoreGain,
    nodeCount,
    keyLockMatches,
    hazardsHarmonized,
    comboNext,
    restoresCoherence,
    friendAssisted,
  };
}

/**
 * Pure coherence state update on hazard impact. Never clamps above 0 illegally.
 */
export function applyCoherenceDamage(current: number, amount = 1): {
  next: number;
  defeated: boolean;
} {
  const next = Math.max(0, current - Math.max(1, amount));
  return { next, defeated: next <= 0 };
}

/**
 * Pure chapter advancement check. Returns whether the chapter cleared and if
 * the main story (5 chapters) reached Victory.
 */
export function evaluateChapterProgress(params: {
  chapterIndex: number;
  chapterNodes: number;
  goalNodes: number;
  endlessMode: boolean;
}): {
  chapterCleared: boolean;
  storyVictory: boolean;
  nextChapterIndex: number;
} {
  const { chapterIndex, chapterNodes, goalNodes, endlessMode } = params;
  if (chapterNodes < goalNodes) {
    return {
      chapterCleared: false,
      storyVictory: false,
      nextChapterIndex: chapterIndex,
    };
  }
  const isFinalStoryChapter = !endlessMode && chapterIndex >= CHAPTERS.length - 1;
  if (isFinalStoryChapter) {
    return {
      chapterCleared: true,
      storyVictory: true,
      nextChapterIndex: chapterIndex,
    };
  }
  return {
    chapterCleared: true,
    storyVictory: false,
    nextChapterIndex: chapterIndex + 1,
  };
}

export function loadPersistedProgress(): {
  bestScore: number;
  highestChapter: number;
  muted: boolean;
} {
  try {
    const bestScore = Number(window.localStorage.getItem(STORAGE_KEY_BEST) || '0');
    const highestChapter = Number(
      window.localStorage.getItem(STORAGE_KEY_CHAPTER) || '0'
    );
    const muted = window.localStorage.getItem(STORAGE_KEY_MUTED) === '1';
    return {
      bestScore: Number.isFinite(bestScore) && bestScore >= 0 ? Math.floor(bestScore) : 0,
      highestChapter:
        Number.isFinite(highestChapter) && highestChapter >= 0
          ? Math.min(CHAPTERS.length - 1, Math.floor(highestChapter))
          : 0,
      muted,
    };
  } catch {
    return { bestScore: 0, highestChapter: 0, muted: false };
  }
}

export function savePersistedProgress(data: {
  bestScore?: number;
  highestChapter?: number;
  muted?: boolean;
}): void {
  try {
    if (data.bestScore !== undefined) {
      window.localStorage.setItem(STORAGE_KEY_BEST, String(Math.floor(data.bestScore)));
    }
    if (data.highestChapter !== undefined) {
      window.localStorage.setItem(
        STORAGE_KEY_CHAPTER,
        String(Math.min(CHAPTERS.length - 1, Math.floor(data.highestChapter)))
      );
    }
    if (data.muted !== undefined) {
      window.localStorage.setItem(STORAGE_KEY_MUTED, data.muted ? '1' : '0');
    }
  } catch {
    // Ignore storage errors inside restricted sandboxes
  }
}
