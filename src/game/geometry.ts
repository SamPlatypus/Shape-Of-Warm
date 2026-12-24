import type { Point } from './types';

export function distSq(a: Point, b: Point): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

export function dist(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function clamp(val: number, min: number, max: number): number {
  return val < min ? min : val > max ? max : val;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Ray-casting point-in-polygon check. Works for any simple closed polygon.
 */
export function pointInPolygon(pt: Point, poly: Point[]): boolean {
  const n = poly.length;
  if (n < 3) return false;
  let inside = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;

    const intersect =
      yi > pt.y !== yj > pt.y &&
      pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Returns the intersection point of segments AB and CD if they strictly intersect
 * (excluding colinear overlap), otherwise null.
 */
export function segmentIntersection(
  a: Point,
  b: Point,
  c: Point,
  d: Point
): Point | null {
  const rX = b.x - a.x;
  const rY = b.y - a.y;
  const sX = d.x - c.x;
  const sY = d.y - c.y;

  const denom = rX * sY - rY * sX;
  if (Math.abs(denom) < 1e-9) return null;

  const qpX = c.x - a.x;
  const qpY = c.y - a.y;
  const t = (qpX * sY - qpY * sX) / denom;
  const u = (qpX * rY - qpY * rX) / denom;

  if (t > 0.001 && t < 0.999 && u > 0.001 && u < 0.999) {
    return { x: a.x + t * rX, y: a.y + t * rY };
  }
  return null;
}

/**
 * Computes signed area using the shoelace formula; returns absolute area.
 */
export function polygonArea(poly: Point[]): number {
  const n = poly.length;
  if (n < 3) return 0;
  let sum = 0;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    sum += (poly[j].x + poly[i].x) * (poly[j].y - poly[i].y);
  }
  return Math.abs(sum * 0.5);
}

/**
 * Computes arithmetic centroid of polygon vertices.
 */
export function polygonCentroid(poly: Point[]): Point {
  const n = poly.length;
  if (n === 0) return { x: 0, y: 0 };
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < n; i++) {
    sx += poly[i].x;
    sy += poly[i].y;
  }
  return { x: sx / n, y: sy / n };
}

/**
 * Detects whether the newest trail segment (points[n-2] -> points[n-1]) closes
 * a loop by intersecting an earlier segment of the trail, skipping the most
 * recent `minGap` segments to prevent accidental hairpin micro-loops.
 * Returns the closed polygon vertices or null.
 */
export function findSelfClosedLoop(
  points: Point[],
  minGap = 6,
  minArea = 650
): Point[] | null {
  const n = points.length;
  if (n < minGap + 3) return null;

  const headA = points[n - 2];
  const headB = points[n - 1];
  const lastCandidate = n - minGap - 2;

  for (let i = lastCandidate; i >= 0; i--) {
    const hit = segmentIntersection(points[i], points[i + 1], headA, headB);
    if (hit) {
      const poly: Point[] = [hit];
      for (let k = i + 1; k <= n - 2; k++) {
        poly.push(points[k]);
      }
      if (poly.length >= 4 && polygonArea(poly) >= minArea) {
        return poly;
      }
    }
  }
  return null;
}

/**
 * Checks if a node is enclosed inside a closed loop polygon, granting a small
 * forgiving touch margin so grazing a node's glowing halo still counts.
 */
export function isCircleEnclosed(
  center: Point,
  radius: number,
  poly: Point[]
): boolean {
  if (pointInPolygon(center, poly)) return true;
  const r = radius * 0.65;
  const offsets: Point[] = [
    { x: center.x + r, y: center.y },
    { x: center.x - r, y: center.y },
    { x: center.x, y: center.y + r },
    { x: center.x, y: center.y - r },
  ];
  for (const p of offsets) {
    if (pointInPolygon(p, poly)) return true;
  }
  return false;
}

/**
 * Maps client pointer coordinates into canvas logical CSS coordinates using live
 * bounding rect dimensions.
 */
export function screenToWorld(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number }
): Point {
  return {
    x: clamp(clientX - rect.left, 0, Math.max(1, rect.width)),
    y: clamp(clientY - rect.top, 0, Math.max(1, rect.height)),
  };
}

/**
 * Evaluates a smooth closed curve length / simplification stride.
 */
export function simplifyTrailForVisual(poly: Point[], maxPts = 48): Point[] {
  if (poly.length <= maxPts) return poly;
  const step = poly.length / maxPts;
  const out: Point[] = [];
  for (let i = 0; i < maxPts; i++) {
    out.push(poly[Math.floor(i * step)]);
  }
  return out;
}
