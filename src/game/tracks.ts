import { LevelConfig, TrackSample, Vec2 } from './types';

function generateSpiralPoints(
  cx: number,
  cy: number,
  startAngle: number,
  endAngle: number,
  startRx: number,
  startRy: number,
  endRx: number,
  endRy: number,
  steps: number
): Vec2[] {
  const pts: Vec2[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const angle = startAngle + (endAngle - startAngle) * t;
    const rx = startRx + (endRx - startRx) * t;
    const ry = startRy + (endRy - startRy) * t;
    pts.push({
      x: cx + Math.cos(angle) * rx,
      y: cy + Math.sin(angle) * ry,
    });
  }
  return pts;
}

export const LEVELS: LevelConfig[] = [
  {
    id: 1,
    name: 'Samarqand Spirali',
    subtitle: 'Boshlangʻich yoʻl',
    colors: ['ruby', 'turquoise', 'amber', 'emerald'],
    targetMarbles: 42,
    initialCount: 16,
    baseSpeed: 38,
    introSpeed: 290,
    introDistance: 460,
    shooter: { x: 600, y: 342 },
    controlPoints: [
      { x: 108, y: 330 },
      { x: 138, y: 205 },
      ...generateSpiralPoints(600, 342, Math.PI * 1.13, Math.PI * 4.45, 425, 250, 145, 118, 22),
    ],
  },
  {
    id: 2,
    name: 'Qadimiy Ilon',
    subtitle: 'Toʻlqinli yoʻlak',
    colors: ['ruby', 'turquoise', 'amber', 'emerald'],
    targetMarbles: 54,
    initialCount: 20,
    baseSpeed: 46,
    introSpeed: 315,
    introDistance: 500,
    shooter: { x: 600, y: 342 },
    controlPoints: [
      { x: 120, y: 120 },
      { x: 320, y: 92 },
      { x: 600, y: 92 },
      { x: 880, y: 96 },
      { x: 1020, y: 165 },
      { x: 995, y: 268 },
      { x: 850, y: 292 },
      { x: 760, y: 235 },
      { x: 600, y: 196 },
      { x: 430, y: 215 },
      { x: 280, y: 238 },
      { x: 195, y: 338 },
      { x: 235, y: 452 },
      { x: 390, y: 502 },
      { x: 600, y: 492 },
      { x: 825, y: 505 },
      { x: 995, y: 472 },
      { x: 1038, y: 562 },
      { x: 880, y: 602 },
      { x: 590, y: 598 },
      { x: 320, y: 592 },
      { x: 180, y: 530 },
    ],
  },
  {
    id: 3,
    name: 'Registon Guli',
    subtitle: 'Beshta rang sinovi',
    colors: ['ruby', 'turquoise', 'amber', 'emerald', 'amethyst'],
    targetMarbles: 64,
    initialCount: 22,
    baseSpeed: 50,
    introSpeed: 330,
    introDistance: 540,
    shooter: { x: 600, y: 342 },
    controlPoints: [
      { x: 1085, y: 165 },
      { x: 960, y: 102 },
      { x: 740, y: 90 },
      { x: 460, y: 90 },
      { x: 240, y: 120 },
      { x: 158, y: 232 },
      { x: 188, y: 390 },
      { x: 265, y: 525 },
      { x: 455, y: 586 },
      { x: 745, y: 586 },
      { x: 945, y: 532 },
      { x: 1018, y: 410 },
      { x: 970, y: 278 },
      { x: 855, y: 196 },
      { x: 685, y: 165 },
      { x: 505, y: 168 },
      { x: 345, y: 215 },
      { x: 272, y: 332 },
      { x: 322, y: 452 },
      { x: 478, y: 506 },
      { x: 695, y: 502 },
      { x: 848, y: 446 },
      { x: 882, y: 336 },
      { x: 808, y: 256 },
      { x: 655, y: 232 },
      { x: 505, y: 244 },
      { x: 405, y: 306 },
      { x: 418, y: 404 },
    ],
  },
  {
    id: 4,
    name: 'Gumbaz Labirinti',
    subtitle: 'Usta sinovi',
    colors: ['ruby', 'turquoise', 'amber', 'emerald', 'amethyst'],
    targetMarbles: 78,
    initialCount: 25,
    baseSpeed: 56,
    introSpeed: 350,
    introDistance: 560,
    shooter: { x: 600, y: 342 },
    controlPoints: [
      { x: 112, y: 530 },
      { x: 130, y: 360 },
      { x: 145, y: 190 },
      { x: 255, y: 95 },
      { x: 470, y: 86 },
      { x: 750, y: 88 },
      { x: 960, y: 115 },
      { x: 1052, y: 230 },
      { x: 1048, y: 398 },
      { x: 970, y: 540 },
      { x: 790, y: 598 },
      { x: 560, y: 596 },
      { x: 345, y: 568 },
      { x: 242, y: 468 },
      { x: 232, y: 315 },
      { x: 292, y: 198 },
      { x: 455, y: 160 },
      { x: 695, y: 162 },
      { x: 878, y: 196 },
      { x: 950, y: 308 },
      { x: 926, y: 432 },
      { x: 810, y: 508 },
      { x: 615, y: 516 },
      { x: 425, y: 486 },
      { x: 344, y: 382 },
      { x: 372, y: 268 },
      { x: 502, y: 226 },
      { x: 695, y: 230 },
      { x: 818, y: 282 },
      { x: 822, y: 382 },
      { x: 730, y: 444 },
      { x: 565, y: 448 },
    ],
  },
];

function catmullRom(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, t: number): Vec2 {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x:
      0.5 *
      (2 * p1.x +
        (-p0.x + p2.x) * t +
        (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
        (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y:
      0.5 *
      (2 * p1.y +
        (-p0.y + p2.y) * t +
        (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
        (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
  };
}

/**
 * Builds an arc-length-parameterized spline lookup table so every marble
 * moves at uniform linear pixel speed regardless of curve tightness.
 */
export class TrackPath {
  public readonly samples: TrackSample[] = [];
  public readonly totalLength: number = 0;

  constructor(controlPoints: Vec2[], subdivisionsPerSeg = 26) {
    if (controlPoints.length < 2) {
      return;
    }

    const raw: Vec2[] = [];
    const n = controlPoints.length;

    for (let i = 0; i < n - 1; i++) {
      const p0 = controlPoints[Math.max(0, i - 1)];
      const p1 = controlPoints[i];
      const p2 = controlPoints[i + 1];
      const p3 = controlPoints[Math.min(n - 1, i + 2)];

      for (let s = 0; s < subdivisionsPerSeg; s++) {
        raw.push(catmullRom(p0, p1, p2, p3, s / subdivisionsPerSeg));
      }
    }
    raw.push(controlPoints[n - 1]);

    // Accumulate arc-length
    let cumDist = 0;
    const dense: TrackSample[] = [];
    for (let i = 0; i < raw.length; i++) {
      if (i > 0) {
        const dx = raw[i].x - raw[i - 1].x;
        const dy = raw[i].y - raw[i - 1].y;
        cumDist += Math.hypot(dx, dy);
      }
      const next = raw[Math.min(raw.length - 1, i + 1)];
      const prev = raw[Math.max(0, i - 1)];
      dense.push({
        x: raw[i].x,
        y: raw[i].y,
        dist: cumDist,
        angle: Math.atan2(next.y - prev.y, next.x - prev.x),
      });
    }

    // Resample uniformly every 2px for ultra-fast direct O(1) lookup
    const step = 2;
    this.totalLength = cumDist;
    const count = Math.floor(cumDist / step);
    let cursor = 0;
    for (let i = 0; i <= count; i++) {
      const target = i * step;
      while (cursor < dense.length - 2 && dense[cursor + 1].dist < target) {
        cursor++;
      }
      const a = dense[cursor];
      const b = dense[cursor + 1];
      const span = Math.max(0.0001, b.dist - a.dist);
      const frac = Math.min(1, Math.max(0, (target - a.dist) / span));
      this.samples.push({
        x: a.x + (b.x - a.x) * frac,
        y: a.y + (b.y - a.y) * frac,
        dist: target,
        angle: lerpAngle(a.angle, b.angle, frac),
      });
    }
  }

  public getPointAt(dist: number): TrackSample {
    if (this.samples.length === 0) {
      return { x: 0, y: 0, dist: 0, angle: 0 };
    }
    if (dist <= 0) {
      const first = this.samples[0];
      return {
        x: first.x + Math.cos(first.angle) * dist,
        y: first.y + Math.sin(first.angle) * dist,
        dist,
        angle: first.angle,
      };
    }
    if (dist >= this.totalLength) {
      return this.samples[this.samples.length - 1];
    }

    const idxFloat = dist / 2;
    const idx = Math.floor(idxFloat);
    if (idx >= this.samples.length - 1) {
      return this.samples[this.samples.length - 1];
    }
    const frac = idxFloat - idx;
    const a = this.samples[idx];
    const b = this.samples[idx + 1];
    return {
      x: a.x + (b.x - a.x) * frac,
      y: a.y + (b.y - a.y) * frac,
      dist,
      angle: lerpAngle(a.angle, b.angle, frac),
    };
  }
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}
