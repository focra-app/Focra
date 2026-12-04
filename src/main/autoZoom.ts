import type { CaptureBounds, MouseEventData, ZoomKeyframe } from '../shared/types';

/**
 * Automatic zoom keyframes from recorded click positions.
 *
 * Deliberately free of Electron and Node imports: this is pure arithmetic over captured data, so
 * it runs unchanged in tests and could move to the renderer (or a worker) without untangling it
 * from the main process. `recorder.ts` keeps the Electron-dependent capture helpers instead.
 */

/** Each click zooms in for this long. */
const KEYFRAME_DURATION_SECONDS = 1.5;
/**
 * Start the zoom slightly before the click lands, so the viewer is already looking at the spot
 * when the click happens rather than catching up with it.
 */
const KEYFRAME_LEAD_SECONDS = 0.3;
/** Minimum spacing between the end of one keyframe and the start of the next. */
const KEYFRAME_GAP_SECONDS = 0.5;
/** Every automatic zoom uses the same easing; `custom`/`bounce` are editor-only features. */
const KEYFRAME_EASING = 'ease-in-out';
const KEYFRAME_SCALE = 2.0;

/**
 * Turns recorded clicks into zoom keyframes.
 *
 * Clicks outside `captureBounds` (another monitor, a stray event after the recording window) and
 * clicks too close to the previous keyframe are dropped. `x`/`y` on the result are normalized to
 * 0-1 across the capture bounds, which is what the editor and renderer work in.
 */
export function generateAutoZoomKeyframes(
  mouseEvents: MouseEventData[],
  videoDuration: number,
  captureBounds: CaptureBounds
): ZoomKeyframe[] {
  if (captureBounds.width <= 0 || captureBounds.height <= 0) return [];

  const clicks = mouseEvents.filter(e => e.type === 'click');
  const keyframes: ZoomKeyframe[] = [];
  const boundsLeft = captureBounds.x;
  const boundsTop = captureBounds.y;
  const boundsRight = captureBounds.x + captureBounds.width;
  const boundsBottom = captureBounds.y + captureBounds.height;

  for (let i = 0; i < clicks.length; i++) {
    const click = clicks[i];
    const timeSeconds = click.timestamp / 1000;

    if (timeSeconds > videoDuration) continue;
    // Exclusive on the right/bottom edge: `boundsRight` is `x + width`, i.e. the first coordinate
    // *outside* this capture area. A click there belongs to the neighbouring monitor on a
    // multi-monitor setup, so it must not produce a zoom into this recording. The last real pixel
    // (`boundsRight - 1`) is kept and normalizes to just under 1.
    if (
      click.x < boundsLeft ||
      click.x >= boundsRight ||
      click.y < boundsTop ||
      click.y >= boundsBottom
    )
      continue;

    // Avoid overlapping keyframes
    const lastKf = keyframes[keyframes.length - 1];
    if (lastKf && timeSeconds < lastKf.time + lastKf.duration + KEYFRAME_GAP_SECONDS) continue;

    const normalizedX = Math.max(0, Math.min(1, (click.x - boundsLeft) / captureBounds.width));
    const normalizedY = Math.max(0, Math.min(1, (click.y - boundsTop) / captureBounds.height));

    keyframes.push({
      id: `auto-${i}-${click.timestamp}`,
      time: Math.max(0, timeSeconds - KEYFRAME_LEAD_SECONDS),
      duration: KEYFRAME_DURATION_SECONDS,
      x: normalizedX,
      y: normalizedY,
      scale: KEYFRAME_SCALE,
      easing: KEYFRAME_EASING,
      motionBlur: false,
    });
  }

  return keyframes;
}
