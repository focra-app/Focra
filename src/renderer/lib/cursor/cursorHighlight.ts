import { Graphics } from 'pixi.js';

export interface CursorHighlightConfig {
  radius: number;
  color: number;
  alpha: number;
  borderWidth: number;
  borderColor: number;
  borderAlpha: number;
}

const DEFAULT_CONFIG: CursorHighlightConfig = {
  radius: 20,
  color: 0xffff00, // Yellow highlight
  alpha: 0.35,
  borderWidth: 2,
  borderColor: 0xffcc00,
  borderAlpha: 0.8,
};

export class CursorHighlight {
  private graphics: Graphics;

  constructor(config: Partial<CursorHighlightConfig> = {}) {
    const opts = { ...DEFAULT_CONFIG, ...config };
    this.graphics = new Graphics();
    this.drawHighlight(opts);
  }

  private drawHighlight(opts: CursorHighlightConfig) {
    this.graphics.clear();

    // Fill circle
    this.graphics.circle(0, 0, opts.radius);
    this.graphics.fill({ color: opts.color, alpha: opts.alpha });

    // Border circle
    if (opts.borderWidth > 0) {
      this.graphics.circle(0, 0, opts.radius);
      this.graphics.stroke({
        color: opts.borderColor,
        width: opts.borderWidth,
        alpha: opts.borderAlpha,
      });
    }
  }

  public getGraphics(): Graphics {
    return this.graphics;
  }

  public setPosition(x: number, y: number) {
    this.graphics.position.set(x, y);
  }

  public setVisible(visible: boolean) {
    this.graphics.visible = visible;
  }

  public setScale(scale: number) {
    this.graphics.scale.set(scale);
  }

  public destroy() {
    this.graphics.destroy();
  }
}
