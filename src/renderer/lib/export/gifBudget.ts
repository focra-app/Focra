/**
 * Budget rules for GIF export.
 *
 * GIF is the one format where a reasonable-looking choice makes a ruinous file: it stores every
 * frame as its own 256-color table with no inter-frame prediction, so file size grows with
 * pixels × frames. 1080p at 60fps costs about 8MB of *video* data per second of clip and is
 * unopenable in most viewers once the clip runs long, and viewers ignore frame delays below
 * 20ms anyway — 60fps GIFs cost twice the size of 30fps ones and play at the same speed.
 *
 * Rather than silently rewriting the user's settings, export clamps what is unsafe and says so.
 */

/** Hard ceiling on `frames × width × height`, applied before anything is rendered. */
export const GIF_MAX_PIXELS = 120_000_000;

/** GIF pixels that cost roughly a megabyte of file, used only to word the warning. */
const GIF_PIXELS_PER_MB = 9_000_000;

/** Frame rate GIF actually benefits from; higher only costs size. */
export const GIF_RECOMMENDED_MAX_FPS = 24;

export interface GifBudgetInput {
  width: number;
  height: number;
  fps: number;
  durationSeconds: number;
}

export interface GifBudget {
  fps: number;
  width: number;
  height: number;
  frames: number;
  /** True when fps, dimensions or both had to come down to stay inside the budget. */
  adjusted: boolean;
  fpsAdjusted: boolean;
  sizeAdjusted: boolean;
  /** Human-readable reason for the adjustment, or what this GIF will roughly cost. */
  message: string;
}

export function computeGifBudget(input: GifBudgetInput): GifBudget {
  let fps = Math.max(1, input.fps);
  let width = Math.max(2, Math.round(input.width));
  let height = Math.max(2, Math.round(input.height));
  const duration = Math.max(0, input.durationSeconds);

  const fpsAdjusted = fps > GIF_RECOMMENDED_MAX_FPS;
  if (fpsAdjusted) fps = GIF_RECOMMENDED_MAX_FPS;

  const frames = Math.max(1, Math.ceil(duration * fps));

  // Shrink the frame until the total fits the budget. The loop exits on its own scale factor, so
  // it converges in one or two passes; the guard against 2px floors the pathological cases where
  // the clip is simply too long for GIF at any usable size.
  const budgetOverrun = () => frames * width * height > GIF_MAX_PIXELS;
  const sizeAdjusted = budgetOverrun();
  while (budgetOverrun() && width > 2 && height > 2) {
    const scale = Math.sqrt(GIF_MAX_PIXELS / (frames * width * height));
    width = Math.max(2, Math.floor((width * scale) / 2) * 2);
    height = Math.max(2, Math.floor((height * scale) / 2) * 2);
  }

  const estimatedMb = Math.max(1, Math.round((frames * width * height) / GIF_PIXELS_PER_MB));

  let message: string;
  if (fpsAdjusted || sizeAdjusted) {
    const changes: string[] = [];
    if (fpsAdjusted)
      changes.push(`frame rate lowered to ${fps}fps (viewers ignore GIF delays under 20ms)`);
    if (sizeAdjusted) changes.push(`size reduced to ${width}×${height}`);
    message = `GIF budget applied: ${changes.join(', ')} — about ${estimatedMb}MB for ${frames} frames.`;
  } else {
    message = `Animated GIF: ${frames} frames at ${width}×${height}, roughly ${estimatedMb}MB.`;
  }

  return {
    fps,
    width,
    height,
    frames,
    adjusted: fpsAdjusted || sizeAdjusted,
    fpsAdjusted,
    sizeAdjusted,
    message,
  };
}
