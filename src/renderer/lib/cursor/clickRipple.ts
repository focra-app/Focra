import { Container, Graphics } from 'pixi.js';

export interface ClickRippleConfig {
  initialRadius: number;
  maxRadius: number;
  /** Ripple lifetime in milliseconds of *project* time. */
  duration: number;
  color: number;
  initialAlpha: number;
  borderWidth: number;
  borderColor: number;
  borderAlpha: number;
}

export const RIPPLE_DURATION_MS = 400;

const DEFAULT_CONFIG: ClickRippleConfig = {
  initialRadius: 8,
  maxRadius: 40,
  duration: RIPPLE_DURATION_MS,
  color: 0xffffff,
  initialAlpha: 0.6,
  borderWidth: 2,
  borderColor: 0xffffff,
  borderAlpha: 0.8,
};

export interface ClickRippleSpawn {
  /** Stable identity for the underlying click, so it ripples exactly once. */
  key: string;
  /** Click time in project milliseconds. */
  timeMs: number;
  x: number;
  y: number;
  /** Zoom scale at the click, so the ripple keeps a constant visual size. */
  scale: number;
}

interface ActiveRipple {
  spawn: ClickRippleSpawn;
  graphics: Graphics;
}

/**
 * Click ripples driven by project time rather than wall-clock time.
 *
 * Preview scrubbing and export advance frames at very different rates (export runs far faster
 * than real time), so a wall-clock animation would give ripples that either die mid-animation
 * or never finish. Every caller advances this manager with the frame's timestamp, which keeps
 * the preview and the exported file identical.
 */
export class ClickRippleManager {
  private container: Container;
  private ripples = new Map<string, ActiveRipple>();
  private config: ClickRippleConfig;

  constructor(parent: Container, overrides: Partial<ClickRippleConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...overrides };
    this.container = new Container();
    parent.addChild(this.container);
  }

  /** True when a click at `clickMs` could still produce a ripple at frame `timeMs`. */
  public isLive(clickMs: number, timeMs: number): boolean {
    return timeMs >= clickMs && timeMs - clickMs <= this.config.duration;
  }

  /**
   * Advances to `timeMs` of project time: prunes finished ripples, starts every click that has
   * reached its moment, and redraws the active ones.
   *
   * A click that has already finished (or lies in the future) is removed from `spawns` by
   * `isLive` before the caller maps its coordinates.
   */
  public update(timeMs: number, spawns: ClickRippleSpawn[]) {
    for (const [key, ripple] of this.ripples) {
      const elapsed = timeMs - ripple.spawn.timeMs;
      // Outside its lifetime, or the playhead moved backwards past it (scrubbing).
      if (elapsed < 0 || elapsed > this.config.duration) {
        ripple.graphics.destroy();
        this.ripples.delete(key);
      }
    }

    for (const spawn of spawns) {
      if (spawn.timeMs > timeMs || this.ripples.has(spawn.key)) continue;
      const graphics = new Graphics();
      this.container.addChild(graphics);
      this.ripples.set(spawn.key, { spawn, graphics });
    }

    for (const { spawn, graphics } of this.ripples.values()) {
      const progress = Math.max(0, Math.min(1, (timeMs - spawn.timeMs) / this.config.duration));
      // Ease-out: the ripple expands quickly, then settles.
      const eased = 1 - Math.pow(1 - progress, 2);
      const radius =
        this.config.initialRadius + (this.config.maxRadius - this.config.initialRadius) * eased;
      const fade = 1 - progress;

      graphics.clear();
      graphics.circle(0, 0, radius);
      graphics.fill({ color: this.config.color, alpha: this.config.initialAlpha * fade });

      if (this.config.borderWidth > 0) {
        graphics.circle(0, 0, radius);
        graphics.stroke({
          color: this.config.borderColor,
          width: this.config.borderWidth,
          alpha: this.config.borderAlpha * fade,
        });
      }

      graphics.position.set(spawn.x, spawn.y);
      graphics.scale.set(1 / (spawn.scale || 1));
    }
  }

  public destroy() {
    for (const ripple of this.ripples.values()) {
      ripple.graphics.destroy();
    }
    this.ripples.clear();
    this.container.destroy();
  }
}
