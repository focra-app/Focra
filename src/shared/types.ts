/**
 * Types shared by the main process, the preload bridge and the renderer.
 *
 * Anything that crosses the IPC boundary lives here rather than in one process's own type file.
 * An IPC payload is serialized on one side and deserialized on the other, so the two sides must
 * agree on it — and the only way to *guarantee* they do is to import it from a single place,
 * rather than keep two look-alike declarations that drift the first time someone edits one.
 */

/** Normalized zoom targets all live in 0-1 space, so `0`/`1` mean the left and top/right edges. */
export interface CaptureBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * A pointer sample captured while recording.
 *
 * `timestamp` is milliseconds relative to when recording started, which is what lets the editor
 * line cursor events up with video time. Main tracks them with `type: 'click'`; the renderer's
 * own cursor sampling uses both.
 */
export interface MouseEventData {
  x: number;
  y: number;
  timestamp: number;
  type: 'click' | 'move';
}

export interface DesktopSource {
  id: string;
  name: string;
  thumbnail: string;
  appIconUrl: string | null;
  displayId: string | null;
}

/**
 * One zoom animation. `easing` extends the plain CSS set with `bounce`, `elastic` and `custom`;
 * `custom` carries a cubic-bezier string in `easingValue`. A keyframe produced by the automatic
 * generator only ever uses `ease-in-out`, so widening this type cannot break that path.
 */
export interface ZoomKeyframe {
  id: string;
  time: number; // seconds from start
  duration: number; // seconds
  x: number; // 0-1 normalized center x
  y: number; // 0-1 normalized center y
  scale: number; // zoom level (1 = no zoom, 2 = 2x)
  easing: 'ease-in-out' | 'ease-in' | 'ease-out' | 'linear' | 'bounce' | 'elastic' | 'custom';
  easingValue?: string; // cubic-bezier string when easing === 'custom'
  motionBlur: boolean;
  cursorHighlight?: boolean;
  clickRipple?: boolean;
}

/** A window of transcript with the video time it covers. */
export interface CaptionSegment {
  startSec: number;
  endSec: number;
  text: string;
}
