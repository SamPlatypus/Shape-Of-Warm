import test from 'node:test';
import assert from 'node:assert/strict';
import {
  findSelfClosedLoop,
  isCircleEnclosed,
  pointInPolygon,
  polygonArea,
  polygonCentroid,
  screenToWorld,
  segmentIntersection,
} from './geometry';

test('pointInPolygon detects interior and exterior points accurately', () => {
  const square = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 100 },
    { x: 0, y: 100 },
  ];
  assert.equal(pointInPolygon({ x: 50, y: 50 }, square), true);
  assert.equal(pointInPolygon({ x: 150, y: 50 }, square), false);
  assert.equal(pointInPolygon({ x: -10, y: 20 }, square), false);
});

test('segmentIntersection finds strict crossing and ignores parallel lines', () => {
  const hit = segmentIntersection(
    { x: 0, y: 0 },
    { x: 10, y: 10 },
    { x: 0, y: 10 },
    { x: 10, y: 0 }
  );
  assert.ok(hit);
  assert.ok(Math.abs(hit.x - 5) < 1e-6);
  assert.ok(Math.abs(hit.y - 5) < 1e-6);

  const parallel = segmentIntersection(
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 0, y: 5 },
    { x: 10, y: 5 }
  );
  assert.equal(parallel, null);
});

test('polygonArea and polygonCentroid compute expected values for rectangle', () => {
  const rect = [
    { x: 10, y: 20 },
    { x: 50, y: 20 },
    { x: 50, y: 120 },
    { x: 10, y: 120 },
  ];
  assert.equal(polygonArea(rect), 4000);
  const c = polygonCentroid(rect);
  assert.equal(c.x, 30);
  assert.equal(c.y, 70);
});

test('findSelfClosedLoop returns polygon when trail crosses itself enclosing enough area', () => {
  // Trace a loop that exits left and crosses back over the opening vertical segment
  const trail = [
    { x: 100, y: 100 },
    { x: 150, y: 100 },
    { x: 180, y: 130 },
    { x: 180, y: 180 },
    { x: 150, y: 210 },
    { x: 100, y: 210 },
    { x: 70, y: 180 },
    { x: 70, y: 130 },
    { x: 100, y: 95 },
    { x: 130, y: 80 },
    { x: 130, y: 135 },
  ];
  const loop = findSelfClosedLoop(trail, 4, 400);
  assert.ok(loop, 'expected self-closed loop polygon');
  assert.ok(polygonArea(loop) > 2000);
  assert.equal(pointInPolygon({ x: 130, y: 155 }, loop), true);
});

test('isCircleEnclosed grants forgiving halo containment', () => {
  const box = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 100 },
    { x: 0, y: 100 },
  ];
  // Center slightly outside right edge but radius overlaps inside
  assert.equal(isCircleEnclosed({ x: 108, y: 50 }, 20, box), true);
  assert.equal(isCircleEnclosed({ x: 140, y: 50 }, 20, box), false);
});

test('screenToWorld maps client pointer coordinates within live bounds', () => {
  const pt = screenToWorld(150, 220, { left: 50, top: 20, width: 800, height: 600 });
  assert.deepEqual(pt, { x: 100, y: 200 });
  const clamped = screenToWorld(-20, 999, { left: 0, top: 0, width: 800, height: 600 });
  assert.deepEqual(clamped, { x: 0, y: 600 });
});
