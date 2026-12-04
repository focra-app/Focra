import type { ZoomKeyframe } from '../../types';
import { evaluateEasing } from '../../lib/easing/presets';

export type ZoomTransform = {
  scale: number;
  tx: number;
  ty: number;
  motionBlur: boolean;
};

export function cubicEase(t: number, easing: ZoomKeyframe['easing'], easingValue?: string): number {
  return evaluateEasing(t, easing, easingValue);
}

export function getZoomTransformFromKeyframe(kf: ZoomKeyframe, time: number): ZoomTransform {
  const inTime = kf.time;
  const outTime = kf.time + kf.duration;
  const transitionPortionDuration = kf.duration * 0.25;

  let scale = 1;

  if (time < inTime + transitionPortionDuration) {
    const progress = (time - inTime) / transitionPortionDuration;
    scale = 1 + (kf.scale - 1) * cubicEase(progress, kf.easing, kf.easingValue);
  } else if (time > outTime - transitionPortionDuration) {
    const progress = (outTime - time) / transitionPortionDuration;
    scale = 1 + (kf.scale - 1) * cubicEase(progress, kf.easing, kf.easingValue);
  } else {
    scale = kf.scale;
  }

  const tx = (0.5 - kf.x) * (scale - 1);
  const ty = (0.5 - kf.y) * (scale - 1);

  return { scale, tx, ty, motionBlur: kf.motionBlur && scale > 1.05 };
}

export function getZoomTransformAtTime(keyframes: ZoomKeyframe[], time: number): ZoomTransform {
  const activeKeyframe = keyframes.reduce<ZoomKeyframe | null>((latest, kf) => {
    const inTime = kf.time;
    const outTime = kf.time + kf.duration;
    if (time < inTime || time > outTime) return latest;
    if (latest === null || kf.time > latest.time) return kf;
    return latest;
  }, null);

  if (!activeKeyframe) {
    return { scale: 1, tx: 0, ty: 0, motionBlur: false };
  }

  return getZoomTransformFromKeyframe(activeKeyframe, time);
}
