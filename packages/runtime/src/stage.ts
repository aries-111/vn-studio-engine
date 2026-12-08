import { Application, Container, Sprite, Texture } from 'pixi.js';
import type { StageSnapshot } from './state.js';

export class PixiStageRenderer {
  private app: Application | null = null;
  private bgLayer = new Container();
  private charLayer = new Container();
  private textureCache = new Map<string, Texture>();
  private destroyed = false;
  private renderToken = 0;

  constructor(
    private readonly width = 1920,
    private readonly height = 1080,
    private readonly resolution = 2
  ) {}

  async mount(host: HTMLElement): Promise<void> {
    const app = new Application();
    await app.init({
      width: this.width,
      height: this.height,
      background: '#0b1020',
      antialias: true,
      autoDensity: true,
      resolution: this.resolution,
    });

    if (this.destroyed) {
      app.destroy(true);
      return;
    }

    this.app = app;
    app.canvas.style.width = '100%';
    app.canvas.style.height = '100%';
    app.canvas.style.display = 'block';
    host.innerHTML = '';
    host.appendChild(app.canvas);

    app.stage.addChild(this.bgLayer);
    app.stage.addChild(this.charLayer);
  }

  private async loadTexture(src: string): Promise<Texture | null> {
    if (!src) return null;
    const cached = this.textureCache.get(src);
    if (cached) return cached;

    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        if (!src.startsWith('data:') && !src.startsWith('blob:')) {
          el.crossOrigin = 'anonymous';
        }
        el.onload = () => resolve(el);
        el.onerror = (err) => reject(err);
        el.src = src;
      });

      const texture = Texture.from(img);
      this.textureCache.set(src, texture);
      return texture;
    } catch (err) {
      console.error('[VN Studio] Failed to load texture:', src, err);
      return null;
    }
  }

  async renderSnapshot(snapshot: StageSnapshot): Promise<void> {
    if (!this.app || this.destroyed) return;
    const currentToken = ++this.renderToken;

    // Preload all needed textures before mutating stage to avoid flicker
    const bgTex = snapshot.backgroundAsset
      ? await this.loadTexture(snapshot.backgroundAsset)
      : null;

    const charTextures = await Promise.all(
      snapshot.characters.map(async (c) => ({
        char: c,
        tex: await this.loadTexture(c.asset),
      }))
    );

    if (this.destroyed || currentToken !== this.renderToken) return;

    this.bgLayer.removeChildren();
    if (bgTex) {
      const bgSprite = new Sprite(bgTex);
      bgSprite.width = this.width;
      bgSprite.height = this.height;
      this.bgLayer.addChild(bgSprite);
    }

    this.charLayer.removeChildren();
    for (const { char, tex } of charTextures) {
      if (!tex) continue;
      const sprite = new Sprite(tex);
      sprite.anchor.set(char.anchor.x, char.anchor.y);
      sprite.x = char.resolvedX;
      sprite.y = char.resolvedY;

      const focusBoost = char.isSpeaking ? 1.02 : 1.0;
      const finalScale = char.resolvedScale * focusBoost;
      sprite.scale.set(char.transform.flipX ? -finalScale : finalScale, finalScale);
      sprite.tint = char.dimmed ? 0x94a3b8 : 0xffffff;
      sprite.zIndex = char.isSpeaking ? 20 : 10;

      this.charLayer.addChild(sprite);
    }
    this.charLayer.sortableChildren = true;
  }

  /**
   * Capture the current PixiJS stage as a compact 16:9 JPEG data URL for save slot thumbnails.
   */
  captureThumbnail(targetWidth = 320, targetHeight = 180): string | null {
    if (!this.app || this.destroyed) return null;
    try {
      const extracted = this.app.renderer.extract.canvas(this.app.stage) as HTMLCanvasElement;
      const thumb = document.createElement('canvas');
      thumb.width = targetWidth;
      thumb.height = targetHeight;
      const ctx = thumb.getContext('2d');
      if (!ctx) return null;
      ctx.fillStyle = '#0b1020';
      ctx.fillRect(0, 0, targetWidth, targetHeight);
      ctx.drawImage(extracted, 0, 0, targetWidth, targetHeight);
      return thumb.toDataURL('image/jpeg', 0.72);
    } catch (err) {
      console.error('[VN Studio] Failed to capture stage thumbnail:', err);
      return null;
    }
  }

  destroy(): void {
    this.destroyed = true;
    if (this.app) {
      this.app.destroy(true);
      this.app = null;
    }
    this.textureCache.clear();
  }
}
