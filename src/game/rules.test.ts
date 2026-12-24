import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyCoherenceDamage,
  CHAPTERS,
  countKeyLockMatches,
  evaluateChapterProgress,
  evaluateClosedLoop,
  getChapterDef,
} from './rules';
import type { DissolverHazard, TapestryNode } from './types';

function makeNode(id: number, kind: TapestryNode['kind'], pairId?: number): TapestryNode {
  return {
    id,
    kind,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    radius: 16,
    phase: 0,
    pairId,
    birthTime: 0,
    harmonized: false,
    harmonizeAnim: 0,
    markPulse: 0,
    driftOriginX: 0,
    driftOriginY: 0,
    driftAmpX: 0,
    driftAmpY: 0,
    driftFreq: 1,
  };
}

function makeHazard(id: number): DissolverHazard {
  return {
    id,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    radius: 15,
    angle: 0,
    state: 'patrol',
    stateTimer: 1,
    targetX: 0,
    targetY: 0,
    dissolveAnim: 0,
    hitFlash: 0,
  };
}

test('countKeyLockMatches pairs matching key and lock nodes only', () => {
  const nodes = [
    makeNode(1, 'key', 10),
    makeNode(2, 'lock', 10),
    makeNode(3, 'key', 11),
    makeNode(4, 'heart'),
  ];
  assert.equal(countKeyLockMatches(nodes), 1);
});

test('evaluateClosedLoop rewards key-lock pairs, pause harmony, friend bonus, and restores coherence', () => {
  const res = evaluateClosedLoop({
    enclosedNodes: [makeNode(1, 'key', 1), makeNode(2, 'lock', 1), makeNode(3, 'heart')],
    enclosedHazards: [makeHazard(1)],
    currentCombo: 1,
    usedPauseHarmony: true,
    friendAssisted: true,
    currentCoherence: 2,
    maxCoherence: 3,
  });

  assert.equal(res.nodeCount, 3);
  assert.equal(res.keyLockMatches, 1);
  assert.equal(res.hazardsHarmonized, 1);
  assert.equal(res.comboNext, 2);
  assert.equal(res.restoresCoherence, true);
  assert.ok(res.scoreGain > 1000);
});

test('evaluateClosedLoop returns zero gain when loop encloses nothing', () => {
  const res = evaluateClosedLoop({
    enclosedNodes: [],
    enclosedHazards: [],
    currentCombo: 3,
    usedPauseHarmony: false,
    friendAssisted: false,
    currentCoherence: 3,
  });
  assert.equal(res.scoreGain, 0);
  assert.equal(res.comboNext, 3);
  assert.equal(res.restoresCoherence, false);
});

test('applyCoherenceDamage reaches defeat cleanly at zero', () => {
  assert.deepEqual(applyCoherenceDamage(3, 1), { next: 2, defeated: false });
  assert.deepEqual(applyCoherenceDamage(1, 1), { next: 0, defeated: true });
  assert.deepEqual(applyCoherenceDamage(0, 1), { next: 0, defeated: true });
});

test('evaluateChapterProgress advances chapters and triggers victory at final story chapter', () => {
  assert.deepEqual(
    evaluateChapterProgress({
      chapterIndex: 0,
      chapterNodes: 4,
      goalNodes: 6,
      endlessMode: false,
    }),
    { chapterCleared: false, storyVictory: false, nextChapterIndex: 0 }
  );

  assert.deepEqual(
    evaluateChapterProgress({
      chapterIndex: 0,
      chapterNodes: 6,
      goalNodes: 6,
      endlessMode: false,
    }),
    { chapterCleared: true, storyVictory: false, nextChapterIndex: 1 }
  );

  assert.deepEqual(
    evaluateChapterProgress({
      chapterIndex: CHAPTERS.length - 1,
      chapterNodes: 16,
      goalNodes: 16,
      endlessMode: false,
    }),
    { chapterCleared: true, storyVictory: true, nextChapterIndex: CHAPTERS.length - 1 }
  );

  assert.deepEqual(
    evaluateChapterProgress({
      chapterIndex: CHAPTERS.length - 1,
      chapterNodes: 16,
      goalNodes: 16,
      endlessMode: true,
    }),
    { chapterCleared: true, storyVictory: false, nextChapterIndex: CHAPTERS.length }
  );
});

test('getChapterDef scales endless chapters smoothly', () => {
  const endless = getChapterDef(CHAPTERS.length + 1);
  assert.equal(endless.friendActive, true);
  assert.ok(endless.goalNodes > CHAPTERS[CHAPTERS.length - 1].goalNodes);
});
