import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateIcoSphere } from "@babylonjs/core/Meshes/Builders/icoSphereBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import "@babylonjs/core/Meshes/thinInstanceMesh";
import type { Scene } from "@babylonjs/core/scene";
import type { Vec3 } from "@cg/shared";
import { makeMaterial } from "../level-view.ts";

/** At most this many puffs at once (the oldest is reused). */
const MAX = 64;
/** Seconds a puff lives. */
const LIFE = 0.55;

interface Puff {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  size: number;
  age: number;
}

/**
 * Dust puffs (SPEC-0009): little faceted clouds kicked up by a landing, a sharp turn or a
 * hero appearing on a checkpoint. All puffs are thin instances of one mesh: one draw call.
 * A puff grows, drifts outwards and shrinks away.
 */
export class Dust {
  private readonly mesh: Mesh;
  private readonly puffs: Puff[] = [];
  private readonly buf = new Float32Array(MAX * 16);
  private next = 0;
  private seed = 1;
  private readonly m = new Matrix();
  private readonly q = Quaternion.Identity();
  private readonly s = new Vector3();
  private readonly p = new Vector3();

  constructor(scene: Scene) {
    this.mesh = CreateIcoSphere("dust", { radius: 0.5, subdivisions: 1, flat: true }, scene);
    const mat = makeMaterial(scene, "dust", "#d9c9ad");
    mat.alpha = 0.75;
    this.mesh.material = mat;
    this.mesh.isPickable = false;
    this.mesh.thinInstanceSetBuffer("matrix", this.buf, 16, false);
    this.mesh.thinInstanceCount = 0;
    this.mesh.alwaysSelectAsActiveMesh = true;
  }

  private rand() {
    this.seed = (this.seed * 1664525 + 1013904223) >>> 0;
    return this.seed / 2 ** 32;
  }

  /** `count` puffs in a ring around `at` (feet), spreading at `speed` m/s; `size` in metres. */
  burst(at: Vec3, count: number, speed = 1.6, size = 0.35) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + this.rand() * 0.6;
      const v = speed * (0.6 + this.rand() * 0.6);
      const puff: Puff = {
        x: at.x + Math.cos(a) * 0.2,
        y: at.y + 0.08,
        z: at.z + Math.sin(a) * 0.2,
        vx: Math.cos(a) * v,
        vz: Math.sin(a) * v,
        size: size * (0.7 + this.rand() * 0.6),
        age: 0,
      };
      if (this.puffs.length < MAX) this.puffs.push(puff);
      else {
        this.puffs[this.next] = puff;
        this.next = (this.next + 1) % MAX;
      }
    }
  }

  update(dt: number) {
    let n = 0;
    for (const puff of this.puffs) {
      puff.age += dt;
      if (puff.age >= LIFE) continue;
      const k = puff.age / LIFE;
      puff.x += puff.vx * dt;
      puff.z += puff.vz * dt;
      puff.vx *= 1 - 3 * dt;
      puff.vz *= 1 - 3 * dt;
      // Grows fast, shrinks slowly, rises a little.
      const size = puff.size * Math.sin(Math.PI * Math.min(1, k * 1.3 + 0.1));
      this.s.set(size, size * 0.7, size);
      this.p.set(puff.x, puff.y + k * 0.25, puff.z);
      Matrix.ComposeToRef(this.s, this.q, this.p, this.m);
      this.m.copyToArray(this.buf, n * 16);
      n++;
    }
    // Drop the finished ones (cheap: at most MAX).
    if (n === 0 && this.puffs.length > 0) {
      this.puffs.length = 0;
      this.next = 0;
    }
    this.mesh.thinInstanceCount = n;
    this.mesh.thinInstanceBufferUpdated("matrix");
  }
}
