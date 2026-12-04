export type EasingType =
  'ease-in-out' | 'ease-in' | 'ease-out' | 'linear' | 'bounce' | 'elastic' | 'custom';

export interface EasingPreset {
  id: EasingType;
  label: string;
  cubicBezier?: [number, number, number, number];
}

export const EASING_PRESETS: EasingPreset[] = [
  { id: 'ease-in-out', label: 'Ease In-Out (Default)', cubicBezier: [0.42, 0, 0.58, 1] },
  { id: 'ease-in', label: 'Ease In', cubicBezier: [0.42, 0, 1, 1] },
  { id: 'ease-out', label: 'Ease Out', cubicBezier: [0, 0, 0.58, 1] },
  { id: 'linear', label: 'Linear', cubicBezier: [0, 0, 1, 1] },
  { id: 'bounce', label: 'Bounce' },
  { id: 'elastic', label: 'Elastic' },
  { id: 'custom', label: 'Custom Cubic Bezier' },
];

// Cubic-bezier solver using Newton-Raphson method
function solveCubicBezier(p1x: number, p1y: number, p2x: number, p2y: number, x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  if (p1x === p1y && p2x === p2y) return x; // Linear fallback

  // Newton-Raphson iteration to find t for given x
  let t = x;
  for (let i = 0; i < 8; i++) {
    const currentX =
      3 * Math.pow(1 - t, 2) * t * p1x + 3 * (1 - t) * Math.pow(t, 2) * p2x + Math.pow(t, 3);
    const dx =
      3 * Math.pow(1 - t, 2) * p1x + 6 * (1 - t) * t * (p2x - p1x) + 3 * Math.pow(t, 2) * (1 - p2x);
    if (Math.abs(currentX - x) < 0.001 || Math.abs(dx) < 1e-6) break;
    t -= (currentX - x) / dx;
  }
  // Calculate y for the found t
  return 3 * Math.pow(1 - t, 2) * t * p1y + 3 * (1 - t) * Math.pow(t, 2) * p2y + Math.pow(t, 3);
}

export function parseCubicBezier(bezierStr?: string): [number, number, number, number] {
  if (!bezierStr) return [0.25, 0.1, 0.25, 1];
  const matches = bezierStr.match(
    /cubic-bezier\(\s*([\d.-]+)\s*,\s*([\d.-]+)\s*,\s*([\d.-]+)\s*,\s*([\d.-]+)\s*\)/
  );
  if (matches) {
    return [
      parseFloat(matches[1]),
      parseFloat(matches[2]),
      parseFloat(matches[3]),
      parseFloat(matches[4]),
    ];
  }
  return [0.25, 0.1, 0.25, 1];
}

export function evaluateEasing(t: number, easing: EasingType, easingValue?: string): number {
  const clampedT = Math.max(0, Math.min(1, t));

  switch (easing) {
    case 'ease-in':
      return clampedT * clampedT * clampedT;
    case 'ease-out':
      return 1 - Math.pow(1 - clampedT, 3);
    case 'ease-in-out':
      return clampedT < 0.5
        ? 4 * clampedT * clampedT * clampedT
        : 1 - Math.pow(-2 * clampedT + 2, 3) / 2;
    case 'linear':
      return clampedT;
    case 'bounce': {
      const n1 = 7.5625;
      const d1 = 2.75;
      let x = clampedT;
      if (x < 1 / d1) {
        return n1 * x * x;
      } else if (x < 2 / d1) {
        return n1 * (x -= 1.5 / d1) * x + 0.75;
      } else if (x < 2.5 / d1) {
        return n1 * (x -= 2.25 / d1) * x + 0.9375;
      } else {
        return n1 * (x -= 2.625 / d1) * x + 0.984375;
      }
    }
    case 'elastic': {
      const c4 = (2 * Math.PI) / 3;
      return clampedT === 0
        ? 0
        : clampedT === 1
          ? 1
          : -Math.pow(2, 10 * clampedT - 10) * Math.sin((clampedT * 10 - 10.75) * c4);
    }
    case 'custom': {
      const [p1x, p1y, p2x, p2y] = parseCubicBezier(easingValue);
      return solveCubicBezier(p1x, p1y, p2x, p2y, clampedT);
    }
    default:
      return clampedT;
  }
}
