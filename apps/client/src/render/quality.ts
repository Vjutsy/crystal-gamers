import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import type { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import type { Scene } from "@babylonjs/core/scene";
import type { Decor } from "./decor.ts";
import type { InkPage } from "./ink.ts";

/**
 * Quality (SPEC-0006 step 6). "high": everything. "low", for weaker machines: no shadows, no
 * ink outline / haze pass, no grass cards, and a slightly lower render resolution.
 */
export type Quality = "high" | "low";

const KEY = "cg.quality";

export function loadQuality(): Quality | null {
  try {
    const q = localStorage.getItem(KEY);
    return q === "high" || q === "low" ? q : null;
  } catch {
    return null;
  }
}

export function saveQuality(q: Quality) {
  try {
    localStorage.setItem(KEY, q);
  } catch {
    // Not kept between visits; fine.
  }
}

export interface QualityParts {
  engine: AbstractEngine;
  scene: Scene;
  shadows: ShadowGenerator;
  ink: InkPage;
  decor: Decor;
}

export function applyQuality(q: Quality, p: QualityParts) {
  const high = q === "high";
  p.scene.shadowsEnabled = high;
  // Shadow map not even drawn on "low".
  const map = p.shadows.getShadowMap();
  if (map) map.refreshRate = high ? 1 : 0;
  p.ink.setEnabled(high);
  p.decor.setGrass(high);
  // Sharp on "high" (but no more than 1.5× pixels on very dense screens); ~80 % on "low".
  const dpr = window.devicePixelRatio || 1;
  p.engine.setHardwareScalingLevel(high ? 1 / Math.min(dpr, 1.5) : 1.25 / Math.min(dpr, 1.25));
}

/**
 * Watches the frame rate for the first seconds of play on "high"; if it stays low, it asks to
 * step down (once). Frame times are averaged so a single hitch does not count.
 */
export class FpsWatch {
  private t = 0;
  private frames = 0;
  private done = false;

  constructor(
    private readonly warmup = 4,
    private readonly window = 6,
    private readonly minFps = 40,
  ) {}

  /** Returns true once, when "high" turns out too slow. */
  tooSlow(dt: number): boolean {
    if (this.done) return false;
    this.t += dt;
    if (this.t < this.warmup) return false;
    this.frames++;
    if (this.t < this.warmup + this.window) return false;
    this.done = true;
    return this.frames / this.window < this.minFps;
  }
}
