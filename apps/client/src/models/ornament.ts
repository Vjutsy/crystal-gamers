import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import type { Scene } from "@babylonjs/core/scene";

/** Small seeded random (the same picture every time; textures are client-side art only). */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/** A three-armed spiral (triskele), the classic Celtic motif, centred at (x, y). */
function triskele(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  for (let arm = 0; arm < 3; arm++) {
    const a0 = (arm * 2 * Math.PI) / 3;
    ctx.beginPath();
    for (let i = 0; i <= 40; i++) {
      const t = i / 40;
      const a = a0 + t * Math.PI * 2.2;
      const rr = r * (1 - t) ** 1.2;
      const px = x + Math.cos(a0) * r * 0.45 + Math.cos(a) * rr * 0.6;
      const py = y + Math.sin(a0) * r * 0.45 + Math.sin(a) * rr * 0.6;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
}

/**
 * Cloth with a painted ornament band (SPEC-0006): the hero's colour washed unevenly like
 * watercolour, a band of interlaced loops and triskeles in a lighter trim, and a few ink
 * flecks. Wraps around a cylinder (U goes round the body).
 */
export function ornamentCloth(
  scene: Scene,
  name: string,
  base: string,
  trim: string,
  seed: number,
): DynamicTexture {
  const size = 256;
  const tex = new DynamicTexture(name, { width: size, height: size }, scene, true);
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  const rand = rng(seed);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  // Washes: soft translucent blots, lighter and darker.
  for (let i = 0; i < 40; i++) {
    ctx.globalAlpha = 0.06 + rand() * 0.06;
    ctx.fillStyle = rand() < 0.5 ? "#000000" : "#fff6e8";
    ctx.beginPath();
    ctx.arc(rand() * size, rand() * size, 10 + rand() * 40, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // The band: two border lines, interlaced loops between them, triskeles on top.
  const y0 = size * 0.52;
  const y1 = size * 0.78;
  ctx.strokeStyle = trim;
  ctx.lineWidth = 5;
  ctx.lineCap = "round";
  for (const y of [y0, y1]) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
  }
  ctx.lineWidth = 4;
  const loops = 4;
  for (let i = 0; i < loops; i++) {
    const cx = ((i + 0.5) * size) / loops;
    ctx.beginPath();
    ctx.ellipse(cx, (y0 + y1) / 2, size / loops / 2.2, (y1 - y0) / 2.6, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.lineWidth = 3;
  for (let i = 0; i < loops; i++) triskele(ctx, (i * size) / loops, (y0 + y1) / 2, (y1 - y0) * 0.35);
  // A few dots above the band, as in illuminated borders.
  ctx.fillStyle = trim;
  for (let i = 0; i < 8; i++) {
    ctx.beginPath();
    ctx.arc(((i + 0.5) * size) / 8, y0 - 12, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  tex.update();
  tex.wrapU = DynamicTexture.WRAP_ADDRESSMODE;
  return tex;
}
