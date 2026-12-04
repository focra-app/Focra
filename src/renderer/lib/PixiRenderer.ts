import { Application, Container, Sprite, Texture, Graphics, Rectangle, VideoSource } from 'pixi.js';
import { MotionBlurFilter } from 'pixi-filters';
import type { EditorProject, ZoomKeyframe } from '../types';
import { getZoomTransformAtTime, type ZoomTransform } from '../components/editor/zoomTransform';
import { getSmoothedCursorPath } from './cursor/cursorPathSmoothing';
import { CursorHighlight } from './cursor/cursorHighlight';
import { ClickRippleManager, type ClickRippleSpawn } from './cursor/clickRipple';
import type { MouseEventData } from '../types';

export interface PixiRendererConfig {
  width: number;
  height: number;
}

const RENDER_PADDING_PX = 16;
const MAX_MOTION_BLUR_PX = 1.5;
const MOTION_BLUR_SCALE_FACTOR = 1.2;
const MIN_VISIBLE_MOTION_BLUR_PX = 0.5;
/** Visual size of the cursor icon at 1x zoom; divided by the zoom to keep it constant. */
const BASE_CURSOR_SCALE = 1.5;

/** The keyframe whose [time, time + duration] window contains `time`, latest one wins. */
export function activeKeyframeAt(
  keyframes: ZoomKeyframe[],
  time: number
): ZoomKeyframe | undefined {
  for (let i = keyframes.length - 1; i >= 0; i--) {
    const kf = keyframes[i];
    if (time >= kf.time && time <= kf.time + kf.duration) return kf;
  }
  return undefined;
}

/**
 * Letterbox fit of a `srcW`x`srcH` crop into the padded canvas, matching how the video sprite
 * is sized. Cursor visuals use the same numbers so they land on the pixels they belong to.
 */
function fitRect(
  srcW: number,
  srcH: number,
  width: number,
  height: number
): { dw: number; dh: number } {
  const availW = Math.max(1, width - RENDER_PADDING_PX * 2);
  const availH = Math.max(1, height - RENDER_PADDING_PX * 2);
  const ratio = srcW / srcH;
  let dw = availW;
  let dh = availW / ratio;
  if (dh > availH) {
    dh = availH;
    dw = availH * ratio;
  }
  return { dw, dh };
}

export class PixiRenderer {
  public app: Application;
  private videoSprite: Sprite | null = null;
  private bgGraphics: Graphics | null = null;
  private videoContainer: Container;
  private annotationContainer: Container;
  private annotationSprite: Sprite | null = null;
  private annotationCanvas: HTMLCanvasElement;
  private annotationCtx: CanvasRenderingContext2D;
  private cursorGraphics: Graphics | null = null;
  private motionBlurFilter: MotionBlurFilter | null = null;

  private cursorHighlight: CursorHighlight | null = null;
  private clickRippleManager: ClickRippleManager | null = null;

  private isDestroyed: boolean = false;
  private offscreenCanvas: OffscreenCanvas | null = null;
  private offscreenCtx: OffscreenCanvasRenderingContext2D | null = null;

  constructor() {
    this.app = new Application();
    this.videoContainer = new Container();
    this.annotationContainer = new Container();

    this.annotationCanvas = document.createElement('canvas');
    this.annotationCtx = this.annotationCanvas.getContext('2d')!;
  }

  public getCanvas(): HTMLCanvasElement {
    return this.app.canvas;
  }

  public async init(container: HTMLDivElement, config: PixiRendererConfig) {
    await this.app.init({
      preference: 'webgl',
      width: config.width,
      height: config.height,
      backgroundAlpha: 0,
      antialias: true,
      resolution: 1, // We control the canvas size directly
      autoDensity: true,
      // Export reads the canvas back with drawImage()/new VideoFrame(). Without this the WebGL
      // buffer may already be cleared by the time the browser lets us sample it, which shows up
      // as black or partially black exported frames.
      preserveDrawingBuffer: true,
    });

    if (this.isDestroyed) {
      this.destroy();
      return;
    }

    container.appendChild(this.app.canvas);
    this.app.canvas.style.width = '100%';
    this.app.canvas.style.height = '100%';

    this.bgGraphics = new Graphics();
    this.app.stage.addChild(this.bgGraphics);

    this.app.stage.addChild(this.videoContainer);
    this.app.stage.addChild(this.annotationContainer);

    this.cursorGraphics = new Graphics();
    this.cursorGraphics.poly([0, 0, 18, 18, 9, 18, 14, 28, 10, 30, 5, 20, 0, 24]);
    this.cursorGraphics.fill({ color: 0x000000 });
    this.cursorGraphics.stroke({ color: 0xffffff, width: 2, alignment: 1 });
    this.cursorGraphics.visible = false;

    // The highlight ring sits *under* the cursor icon, and both live inside `videoContainer` so
    // they share the sprite's coordinate space (origin at the video's centre) and zoom with it.
    // Parenting them to the stage instead would offset them by half the canvas.
    this.cursorHighlight = new CursorHighlight();
    this.videoContainer.addChild(this.cursorHighlight.getGraphics());
    this.videoContainer.addChild(this.cursorGraphics);

    // Ripples live in the same space, layered above the cursor.
    this.clickRippleManager = new ClickRippleManager(this.videoContainer);
  }

  public async loadVideo(videoEl: HTMLVideoElement) {
    try {
      // `VideoSource.from` is inherited from `TextureSource.from`, so the static type is the base
      // `TextureSource` even though an HTMLVideoElement always yields a `VideoSource` at runtime.
      // Pixi keeps `autoPlay` `protected` there and exposes `autoUpdate` only as an accessor pair, so
      // neither is reachable through the declared type. The `in` guards are what make the writes
      // type-safe (each narrows that member to `unknown`) and they still protect the case where Pixi
      // hands back a source type that has no such field.
      const source = VideoSource.from(videoEl);
      if ('autoPlay' in source) {
        source.autoPlay = false;
      }
      if ('autoUpdate' in source) {
        source.autoUpdate = true;
      }

      // If we already have a sprite and it uses the exact same source, just return
      if (
        this.videoSprite &&
        this.videoSprite.texture &&
        this.videoSprite.texture.source === source
      ) {
        return;
      }

      const texture = Texture.from(source);
      if (this.videoSprite) {
        if (this.videoSprite.texture) {
          // Pass false so we don't destroy the underlying source if it might be reused elsewhere
          this.videoSprite.texture.destroy(false);
        }
        this.videoContainer.removeChild(this.videoSprite);
        this.videoSprite.destroy();
      }
      this.videoSprite = new Sprite(texture);
      this.videoContainer.addChild(this.videoSprite);
    } catch (e) {
      console.error('Focra: Failed to load video into Pixi', e);
    }
  }

  /**
   * Maps a point in native capture coordinates into `videoContainer`'s local coordinate space,
   * where the video sprite is centred on (0,0) and sized to the fitted crop. The cursor,
   * highlight ring and ripples all live inside `videoContainer`, so they zoom with the video.
   * Returns null when the source dimensions are unusable.
   */
  private mapCapturePointToVideoSpace(
    project: EditorProject,
    sourceWidth: number,
    sourceHeight: number,
    x: number,
    y: number,
    width: number,
    height: number
  ): { normX: number; normY: number; localX: number; localY: number } | null {
    const capW = project.captureWidth || sourceWidth;
    const capH = project.captureHeight || sourceHeight;
    if (capW <= 0 || capH <= 0 || sourceWidth <= 0 || sourceHeight <= 0) return null;

    // Native capture pixels -> uncropped video pixels
    const uncroppedX = (x / capW) * sourceWidth;
    const uncroppedY = (y / capH) * sourceHeight;

    const crop = project.cropSettings;
    const srcX = crop ? crop.x * sourceWidth : 0;
    const srcY = crop ? crop.y * sourceHeight : 0;
    const srcW = crop ? crop.width * sourceWidth : sourceWidth;
    const srcH = crop ? crop.height * sourceHeight : sourceHeight;
    if (srcW <= 0 || srcH <= 0) return null;

    const normX = (uncroppedX - srcX) / srcW;
    const normY = (uncroppedY - srcY) / srcH;

    // Match the fit calculation used for the video sprite itself
    const { dw, dh } = fitRect(srcW, srcH, width, height);

    return { normX, normY, localX: (normX - 0.5) * dw, localY: (normY - 0.5) * dh };
  }

  /** Centralizes cursor/highlight visibility so every early-exit path stays consistent. */
  private hideCursorVisuals() {
    if (this.cursorGraphics) this.cursorGraphics.visible = false;
    if (this.cursorHighlight) this.cursorHighlight.setVisible(false);
  }

  /**
   * Places the cursor icon and its highlight ring at `renderTime`, or hides both when the cursor
   * is outside the crop. Used by both the preview and the exporter, so what you scrub is what
   * you get in the file.
   *
   * Returns false when nothing was drawn; the caller has already hidden the visuals in that case.
   */
  private drawCursor(
    project: EditorProject,
    cursorEvents: MouseEventData[],
    sourceWidth: number,
    sourceHeight: number,
    renderTime: number,
    width: number,
    height: number,
    zoom: ZoomTransform
  ): boolean {
    const cursor = this.cursorGraphics;
    if (!cursor) return false;

    const smoothingFactor = project.cursorSmoothing ?? 0.5;
    const pos = getSmoothedCursorPath(cursorEvents, smoothingFactor)?.sampleAt(renderTime * 1000);
    if (!pos) {
      this.hideCursorVisuals();
      return false;
    }

    const point = this.mapCapturePointToVideoSpace(
      project,
      sourceWidth,
      sourceHeight,
      pos.x,
      pos.y,
      width,
      height
    );
    if (!point || point.normX < 0 || point.normX > 1 || point.normY < 0 || point.normY > 1) {
      this.hideCursorVisuals();
      return false;
    }

    // Un-scale against the video so the icon keeps a constant visual size at every zoom level.
    const visualScale = BASE_CURSOR_SCALE / (zoom.scale || 1);

    cursor.visible = true;
    cursor.position.set(point.localX, point.localY);
    cursor.scale.set(visualScale);

    const keyframe = activeKeyframeAt(project.zoomKeyframes, renderTime);
    const highlightEnabled = keyframe?.cursorHighlight ?? project.cursorHighlightEnabled ?? true;
    if (this.cursorHighlight) {
      if (highlightEnabled) {
        this.cursorHighlight.setPosition(point.localX, point.localY);
        this.cursorHighlight.setScale(visualScale);
        this.cursorHighlight.setVisible(true);
      } else {
        this.cursorHighlight.setVisible(false);
      }
    }

    return true;
  }

  /**
   * Collects the click events visible at `renderTime`, maps them into videoContainer space, and
   * hands them to the frame-driven ripple manager. Shared by preview and export so both produce
   * the same ripples.
   */
  private updateRipples(
    project: EditorProject,
    cursorEvents: MouseEventData[],
    sourceWidth: number,
    sourceHeight: number,
    renderTime: number,
    width: number,
    height: number,
    scale: number
  ) {
    if (!this.clickRippleManager) return;

    const timeMs = renderTime * 1000;

    // A ripple only starts on a frame within its lifetime of the click, so the vast majority of a
    // long recording's clicks are skipped before paying for coordinate mapping. `cursorEvents` is
    // chronological, so everything before the live window is skipped with one comparison each.
    const keyframe = activeKeyframeAt(project.zoomKeyframes, renderTime);
    const rippleEnabled = keyframe?.clickRipple ?? project.clickRippleEnabled ?? true;
    const spawns: ClickRippleSpawn[] = [];

    if (rippleEnabled) {
      for (let i = 0; i < cursorEvents.length; i++) {
        const event = cursorEvents[i];
        if (event.type !== 'click') continue;
        if (!this.clickRippleManager.isLive(event.timestamp, timeMs)) continue;

        const point = this.mapCapturePointToVideoSpace(
          project,
          sourceWidth,
          sourceHeight,
          event.x,
          event.y,
          width,
          height
        );
        if (!point || point.normX < 0 || point.normX > 1 || point.normY < 0 || point.normY > 1)
          continue;

        spawns.push({
          key: `${i}:${event.timestamp}`,
          timeMs: event.timestamp,
          x: point.localX,
          y: point.localY,
          scale,
        });
      }
    }

    this.clickRippleManager.update(timeMs, spawns);
  }

  /** Cursor icon, highlight ring and click ripples for one frame, shared by preview and export. */
  private drawCursorVisuals(
    project: EditorProject,
    renderTime: number,
    sourceWidth: number,
    sourceHeight: number,
    width: number,
    height: number,
    zoom: ZoomTransform
  ) {
    const cursorEvents = project.cursorEvents ?? [];
    if (cursorEvents.length === 0) {
      this.hideCursorVisuals();
      this.updateRipples(
        project,
        cursorEvents,
        sourceWidth,
        sourceHeight,
        renderTime,
        width,
        height,
        zoom.scale
      );
      return;
    }

    // Ripples animate off their own clock, so they advance even when the cursor itself is hidden
    // (a click can ripple while the smoothed cursor sample lands outside the crop).
    this.updateRipples(
      project,
      cursorEvents,
      sourceWidth,
      sourceHeight,
      renderTime,
      width,
      height,
      zoom.scale
    );
    this.drawCursor(
      project,
      cursorEvents,
      sourceWidth,
      sourceHeight,
      renderTime,
      width,
      height,
      zoom
    );
  }

  public draw(
    project: EditorProject,
    renderTime: number,
    videoEl: HTMLVideoElement,
    _bgImage: HTMLImageElement | null,
    width: number,
    height: number,
    precomputed?: {
      zoomTransform?: ZoomTransform;
      visibleAnnotations?: EditorProject['annotations'];
    }
  ) {
    if (!this.app || !this.bgGraphics || !this.cursorGraphics) return;

    // 1. Draw Background
    this.bgGraphics.clear();
    const bg = project.background;
    if (bg.type === 'solid' && bg.color) {
      this.bgGraphics.rect(0, 0, width, height);
      this.bgGraphics.fill(bg.color);
    } else {
      this.bgGraphics.rect(0, 0, width, height);
      this.bgGraphics.fill('#1a1a1a');
    }

    if (videoEl.readyState >= 2 && this.videoSprite) {
      this.videoSprite.texture.source.update();

      const { scale, tx, ty, motionBlur } =
        precomputed?.zoomTransform ?? getZoomTransformAtTime(project.zoomKeyframes, renderTime);

      const crop = project.cropSettings;
      const srcX = crop ? crop.x * videoEl.videoWidth : 0;
      const srcY = crop ? crop.y * videoEl.videoHeight : 0;
      const srcW = crop ? crop.width * videoEl.videoWidth : videoEl.videoWidth;
      const srcH = crop ? crop.height * videoEl.videoHeight : videoEl.videoHeight;

      const { dw, dh } = fitRect(srcW, srcH, width, height);

      if (srcW > 0 && srcH > 0) {
        if (
          this.videoSprite.texture.frame.x !== srcX ||
          this.videoSprite.texture.frame.y !== srcY ||
          this.videoSprite.texture.frame.width !== srcW ||
          this.videoSprite.texture.frame.height !== srcH
        ) {
          this.videoSprite.texture = new Texture({
            source: this.videoSprite.texture.source,
            frame: new Rectangle(srcX, srcY, srcW, srcH),
          });
        }
      }

      if (dw > 0 && dh > 0) {
        this.videoSprite.width = dw;
        this.videoSprite.height = dh;
        this.videoSprite.position.set(-dw / 2, -dh / 2);
      }

      this.videoContainer.position.set(width / 2 + tx * dw, height / 2 + ty * dh);
      this.videoContainer.scale.set(scale, scale);

      if (motionBlur) {
        const blurPixels = Math.min(
          MAX_MOTION_BLUR_PX,
          Math.max(0, (scale - 1) * MOTION_BLUR_SCALE_FACTOR)
        );
        if (blurPixels >= MIN_VISIBLE_MOTION_BLUR_PX) {
          if (!this.motionBlurFilter) {
            this.motionBlurFilter = new MotionBlurFilter({
              velocity: [tx * blurPixels * 10, ty * blurPixels * 10],
            });
          } else {
            this.motionBlurFilter.velocity = [tx * blurPixels * 10, ty * blurPixels * 10];
          }
          this.videoContainer.filters = [this.motionBlurFilter];
        } else {
          this.videoContainer.filters = [];
        }
      } else {
        this.videoContainer.filters = [];
      }
      this.videoContainer.visible = true;
    } else if (this.videoSprite) {
      this.videoContainer.visible = false;
    }

    // 3. Draw Annotations
    const visibleAnnotations =
      precomputed?.visibleAnnotations ??
      project.annotations.filter(a => renderTime >= a.time && renderTime <= a.time + a.duration);

    if (visibleAnnotations.length > 0) {
      if (this.annotationCanvas.width !== width || this.annotationCanvas.height !== height) {
        this.annotationCanvas.width = width;
        this.annotationCanvas.height = height;
      }
      this.annotationCtx.clearRect(0, 0, width, height);

      for (const annotation of visibleAnnotations) {
        const ax = annotation.x * width;
        const ay = annotation.y * height;
        this.annotationCtx.save();

        if (annotation.type === 'text') {
          const isCaption = annotation.annotationSource === 'auto-caption';
          this.annotationCtx.font = `bold ${annotation.fontSize || 24}px -apple-system, sans-serif`;
          this.annotationCtx.fillStyle = annotation.color;
          this.annotationCtx.textAlign = isCaption ? 'center' : 'start';
          this.annotationCtx.textBaseline = isCaption ? 'middle' : 'alphabetic';

          if (isCaption) {
            this.annotationCtx.lineWidth = Math.max(2, (annotation.fontSize || 24) * 0.15);
            this.annotationCtx.strokeStyle = 'rgba(0,0,0,0.8)';
            this.annotationCtx.strokeText(annotation.text || '', ax, ay);
            this.annotationCtx.shadowBlur = 0;
          } else {
            this.annotationCtx.shadowColor = 'rgba(0,0,0,0.5)';
            this.annotationCtx.shadowBlur = 4;
          }
          this.annotationCtx.fillText(annotation.text || '', ax, ay);
          this.annotationCtx.shadowBlur = 0;
        } else if (
          annotation.type === 'arrow' &&
          annotation.endX !== undefined &&
          annotation.endY !== undefined
        ) {
          const ex = annotation.endX * width;
          const ey = annotation.endY * height;
          const sw = annotation.strokeWidth || 3;
          this.annotationCtx.strokeStyle = annotation.color;
          this.annotationCtx.lineWidth = sw;
          this.annotationCtx.lineCap = 'round';
          this.annotationCtx.beginPath();
          this.annotationCtx.moveTo(ax, ay);
          this.annotationCtx.lineTo(ex, ey);
          this.annotationCtx.stroke();

          const angle = Math.atan2(ey - ay, ex - ax);
          const arrowLen = 16;
          this.annotationCtx.beginPath();
          this.annotationCtx.moveTo(ex, ey);
          this.annotationCtx.lineTo(
            ex - arrowLen * Math.cos(angle - 0.4),
            ey - arrowLen * Math.sin(angle - 0.4)
          );
          this.annotationCtx.moveTo(ex, ey);
          this.annotationCtx.lineTo(
            ex - arrowLen * Math.cos(angle + 0.4),
            ey - arrowLen * Math.sin(angle + 0.4)
          );
          this.annotationCtx.stroke();
        }
        this.annotationCtx.restore();
      }

      if (this.annotationSprite) {
        this.annotationSprite.texture.source.update();
      } else {
        const tex = Texture.from(this.annotationCanvas);
        this.annotationSprite = new Sprite(tex);
        this.annotationContainer.addChild(this.annotationSprite);
      }
      this.annotationSprite.visible = true;
    } else if (this.annotationSprite) {
      this.annotationSprite.visible = false;
    }

    // 4. Cursor icon, highlight ring and click ripples
    const zoom =
      precomputed?.zoomTransform ?? getZoomTransformAtTime(project.zoomKeyframes, renderTime);
    if (videoEl.readyState >= 2) {
      this.drawCursorVisuals(
        project,
        renderTime,
        videoEl.videoWidth,
        videoEl.videoHeight,
        width,
        height,
        zoom
      );
    } else {
      this.hideCursorVisuals();
    }

    // Force a render
    this.app.render();
  }

  public destroy() {
    this.isDestroyed = true;
    // `app.renderer` is set during `init()` once WebGL initialization completes. Checking renderer
    // presence proves `init()` is done so calling `destroy()` is safe.
    if (!this.app || !this.app.renderer) {
      // App hasn't finished init(). It will destroy itself when init() resolves.
      return;
    }

    // Clean up cursor effects
    if (this.cursorHighlight) {
      this.cursorHighlight.destroy();
      this.cursorHighlight = null;
    }
    if (this.clickRippleManager) {
      this.clickRippleManager.destroy();
      this.clickRippleManager = null;
    }

    // Pixi v8 bug: _cancelResize might be undefined if resizeTo wasn't used.
    // The property is monkey-patched onto app by ResizePlugin internal runtime logic.
    if (typeof (this.app as unknown as { _cancelResize?: unknown })._cancelResize !== 'function') {
      (this.app as unknown as { _cancelResize?: () => void })._cancelResize = () => {};
    }

    // Explicitly destroy our textures to prevent memory leaks
    if (this.app) {
      if (this.app.canvas && this.app.canvas.parentNode) {
        this.app.canvas.parentNode.removeChild(this.app.canvas);
      }
      this.app.destroy(true, {
        children: true,
        texture: true,
        textureSource: true,
      });
    }
    this.videoSprite = null;
  }

  public drawFrame(
    project: EditorProject,
    renderTime: number,
    frame: VideoFrame,
    _bgImage: HTMLImageElement | null,
    width: number,
    height: number,
    precomputed?: {
      zoomTransform?: ZoomTransform;
      visibleAnnotations?: EditorProject['annotations'];
    }
  ) {
    if (!this.app || !this.bgGraphics) return;

    if (!this.offscreenCanvas) {
      this.offscreenCanvas = new OffscreenCanvas(frame.displayWidth, frame.displayHeight);
      this.offscreenCtx = this.offscreenCanvas.getContext('2d')!;

      // OffscreenCanvas is supported by Pixi v8's Texture.from as a canvas source, but the library's
      // broad `TextureSourceLike` union doesn't list `OffscreenCanvas` explicitly in its type signature.
      // `CanvasImageSource` covers OffscreenCanvas safely.
      const texture = Texture.from(this.offscreenCanvas as CanvasImageSource);
      if (this.videoSprite) {
        if (this.videoSprite.texture) {
          this.videoSprite.texture.destroy(false);
        }
        this.videoContainer.removeChild(this.videoSprite);
        this.videoSprite.destroy();
      }
      this.videoSprite = new Sprite(texture);
      this.videoContainer.addChild(this.videoSprite);
    }

    if (
      this.offscreenCanvas.width !== frame.displayWidth ||
      this.offscreenCanvas.height !== frame.displayHeight
    ) {
      this.offscreenCanvas.width = frame.displayWidth;
      this.offscreenCanvas.height = frame.displayHeight;
    }

    this.offscreenCtx!.clearRect(0, 0, this.offscreenCanvas.width, this.offscreenCanvas.height);
    this.offscreenCtx!.drawImage(frame, 0, 0);

    this.videoSprite!.texture.source.update();

    this.bgGraphics.clear();
    const bg = project.background;
    if (bg.type === 'solid' && bg.color) {
      this.bgGraphics.rect(0, 0, width, height);
      this.bgGraphics.fill(bg.color);
    } else {
      this.bgGraphics.rect(0, 0, width, height);
      this.bgGraphics.fill('#1a1a1a');
    }

    const zoom =
      precomputed?.zoomTransform ?? getZoomTransformAtTime(project.zoomKeyframes, renderTime);

    if (this.videoSprite) {
      const { scale, tx, ty, motionBlur } = zoom;

      const crop = project.cropSettings;
      const srcX = crop ? crop.x * frame.displayWidth : 0;
      const srcY = crop ? crop.y * frame.displayHeight : 0;
      const srcW = crop ? crop.width * frame.displayWidth : frame.displayWidth;
      const srcH = crop ? crop.height * frame.displayHeight : frame.displayHeight;

      const { dw, dh } = fitRect(srcW, srcH, width, height);

      if (srcW > 0 && srcH > 0) {
        if (
          this.videoSprite.texture.frame.x !== srcX ||
          this.videoSprite.texture.frame.y !== srcY ||
          this.videoSprite.texture.frame.width !== srcW ||
          this.videoSprite.texture.frame.height !== srcH
        ) {
          this.videoSprite.texture = new Texture({
            source: this.videoSprite.texture.source,
            frame: new Rectangle(srcX, srcY, srcW, srcH),
          });
        }
      }

      if (dw > 0 && dh > 0) {
        this.videoSprite.width = dw;
        this.videoSprite.height = dh;
        this.videoSprite.position.set(-dw / 2, -dh / 2);
      }

      this.videoContainer.position.set(width / 2 + tx * dw, height / 2 + ty * dh);
      this.videoContainer.scale.set(scale, scale);

      if (motionBlur) {
        const blurPixels = Math.min(
          MAX_MOTION_BLUR_PX,
          Math.max(0, (scale - 1) * MOTION_BLUR_SCALE_FACTOR)
        );
        if (blurPixels >= MIN_VISIBLE_MOTION_BLUR_PX) {
          if (!this.motionBlurFilter) {
            this.motionBlurFilter = new MotionBlurFilter({
              velocity: [tx * blurPixels * 10, ty * blurPixels * 10],
            });
          } else {
            this.motionBlurFilter.velocity = [tx * blurPixels * 10, ty * blurPixels * 10];
          }
          this.videoContainer.filters = [this.motionBlurFilter];
        } else {
          this.videoContainer.filters = [];
        }
      } else {
        this.videoContainer.filters = [];
      }
      this.videoContainer.visible = true;
    } else {
      this.videoContainer.visible = false;
    }

    const visibleAnnotations =
      precomputed?.visibleAnnotations ??
      project.annotations.filter(a => renderTime >= a.time && renderTime <= a.time + a.duration);

    if (visibleAnnotations.length > 0) {
      if (this.annotationCanvas.width !== width || this.annotationCanvas.height !== height) {
        this.annotationCanvas.width = width;
        this.annotationCanvas.height = height;
      }
      this.annotationCtx.clearRect(0, 0, width, height);

      for (const annotation of visibleAnnotations) {
        const ax = annotation.x * width;
        const ay = annotation.y * height;
        this.annotationCtx.save();

        if (annotation.type === 'text') {
          const isCaption = annotation.annotationSource === 'auto-caption';
          this.annotationCtx.font = `bold ${annotation.fontSize || 24}px -apple-system, sans-serif`;
          this.annotationCtx.fillStyle = annotation.color;
          this.annotationCtx.textAlign = isCaption ? 'center' : 'start';
          this.annotationCtx.textBaseline = isCaption ? 'middle' : 'alphabetic';

          if (isCaption) {
            this.annotationCtx.lineWidth = Math.max(2, (annotation.fontSize || 24) * 0.15);
            this.annotationCtx.strokeStyle = 'rgba(0,0,0,0.8)';
            this.annotationCtx.strokeText(annotation.text || '', ax, ay);
            this.annotationCtx.shadowBlur = 0;
          } else {
            this.annotationCtx.shadowColor = 'rgba(0,0,0,0.5)';
            this.annotationCtx.shadowBlur = 4;
          }
          this.annotationCtx.fillText(annotation.text || '', ax, ay);
          this.annotationCtx.shadowBlur = 0;
        } else if (
          annotation.type === 'arrow' &&
          annotation.endX !== undefined &&
          annotation.endY !== undefined
        ) {
          const ex = annotation.endX * width;
          const ey = annotation.endY * height;
          const sw = annotation.strokeWidth || 3;
          this.annotationCtx.strokeStyle = annotation.color;
          this.annotationCtx.lineWidth = sw;
          this.annotationCtx.lineCap = 'round';
          this.annotationCtx.beginPath();
          this.annotationCtx.moveTo(ax, ay);
          this.annotationCtx.lineTo(ex, ey);
          this.annotationCtx.stroke();

          const angle = Math.atan2(ey - ay, ex - ax);
          const arrowLen = 16;
          this.annotationCtx.beginPath();
          this.annotationCtx.moveTo(ex, ey);
          this.annotationCtx.lineTo(
            ex - arrowLen * Math.cos(angle - 0.4),
            ey - arrowLen * Math.sin(angle - 0.4)
          );
          this.annotationCtx.moveTo(ex, ey);
          this.annotationCtx.lineTo(
            ex - arrowLen * Math.cos(angle + 0.4),
            ey - arrowLen * Math.sin(angle + 0.4)
          );
          this.annotationCtx.stroke();
        }
        this.annotationCtx.restore();
      }

      if (this.annotationSprite) {
        this.annotationSprite.texture.source.update();
      } else {
        const tex = Texture.from(this.annotationCanvas);
        this.annotationSprite = new Sprite(tex);
        this.annotationContainer.addChild(this.annotationSprite);
      }
      this.annotationSprite.visible = true;
    } else if (this.annotationSprite) {
      this.annotationSprite.visible = false;
    }

    // 4. Cursor icon, highlight ring and click ripples — the exact same routine the preview runs,
    //    which is the point: what is scrubbed is what gets exported.
    this.drawCursorVisuals(
      project,
      renderTime,
      frame.displayWidth,
      frame.displayHeight,
      width,
      height,
      zoom
    );

    this.app.render();
  }
}
