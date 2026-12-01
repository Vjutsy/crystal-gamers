import type { Level } from "../level/types.ts";
import type { Vec3 } from "../math.ts";
import type { PhysicsWorld } from "../physics/world.ts";
import { tuning } from "../tuning.ts";
import type { PropState } from "./combat.ts";
import type { RunnerState } from "./enemies.ts";

/**
 * Spirits (SPEC-0007), as in Sonic 3D Blast: each part of a level ends in a glowing gate
 * that opens once the team brings it `tuning.spirits.perGate` spirits. Spirits sit in cages
 * and inside runners; freed, they hover; touched, they follow the hero; a hit scatters them;
 * brought near their part's gate, they fly in.
 */
export interface SpiritState {
  id: number;
  /** Part of the level it belongs to (its gate's `part`). */
  part: number;
  /** Where it was freed (it drifts back here when loose); null while still held. */
  home: Vec3 | null;
  /** Where it is (while held: where its cage or runner is). */
  pos: Vec3;
  /** held: in a cage or runner; free: hovering; following: in a hero's line; delivered: in the gate. */
  state: "held" | "free" | "following" | "delivered";
  /** Hero it follows. */
  carrier: string | null;
  /** What holds it: a runner (by spawn index) or a cage (by prop index). */
  source: { runner: number } | { cage: number };
}

/** The four spirit states in a fixed order (sent over the network as an index). */
export const SPIRIT_STATES = ["held", "free", "following", "delivered"] as const;

export type SpiritEvent =
  | { type: "spiritFreed"; spirit: number }
  | { type: "spiritCaught"; spirit: number; hero: string }
  | { type: "spiritsScattered"; hero: string; count: number }
  | { type: "spiritDelivered"; spirit: number; hero: string; gate: number }
  | { type: "spiritGateOpen"; gate: number };

/** One spirit per cage and per runner of a part that has a spirit gate. */
export function createSpirits(level: Level, props: PropState[]): SpiritState[] {
  const parts = new Set(props.filter((p) => p.kind === "spiritGate").map((p) => p.part ?? 0));
  const out: SpiritState[] = [];
  const add = (part: number, pos: Vec3, source: SpiritState["source"]) => {
    if (!parts.has(part)) return;
    out.push({ id: out.length, part, home: null, pos: { ...pos }, state: "held", carrier: null, source });
  };
  props.forEach((p, i) => {
    if (p.kind === "cage") add(p.part ?? 0, p.pos, { cage: i });
  });
  (level.enemies ?? []).forEach((e, i) => {
    if (e.part !== undefined) add(e.part, e.pos, { runner: i });
  });
  return out;
}

/** What the spirits need to know about a hero this tick. */
export interface SpiritHero {
  id: string;
  /** Feet. */
  feet: Vec3;
  downed: boolean;
}

/** Events earlier in this tick that matter to spirits. */
type Hurt = { type: string; hero?: string };

const GOLDEN = 2.399963; // golden angle, rad: scatter directions that never line up

export function stepSpirits(
  world: PhysicsWorld,
  spirits: SpiritState[],
  props: PropState[],
  runners: RunnerState[],
  heroes: SpiritHero[],
  tickEvents: readonly Hurt[],
  dt: number,
  out: SpiritEvent[],
) {
  const k = tuning.spirits;
  const byId = new Map(heroes.map((h) => [h.id, h]));

  // 1. Held spirits follow their cage or runner; set loose when it breaks or falls.
  for (const s of spirits) {
    if (s.state !== "held") continue;
    if ("cage" in s.source) {
      const c = props[s.source.cage];
      if (!c) continue;
      s.pos = { x: c.pos.x, y: c.pos.y + 0.6, z: c.pos.z };
      if (c.broken) free(s, out);
    } else {
      const spawn = s.source.runner;
      const r = runners.find((x) => x.spawn === spawn);
      if (!r) continue;
      s.pos = { x: r.pos.x, y: r.pos.y + 0.5, z: r.pos.z };
      if (!r.alive) free(s, out);
    }
  }

  // 2. A hit scatters the hero's line; going down or falling (back at the checkpoint) sends it
  // home at once.
  for (const e of tickEvents) {
    if (!e.hero) continue;
    if (e.type === "hit" || e.type === "guard") {
      const carrier = byId.get(e.hero);
      let n = 0;
      for (const s of spirits) {
        if (s.state !== "following" || s.carrier !== e.hero) continue;
        const a = s.id * GOLDEN;
        const at = carrier?.feet ?? s.pos;
        s.pos = {
          x: at.x + Math.cos(a) * k.scatterRadius,
          y: at.y + k.height,
          z: at.z + Math.sin(a) * k.scatterRadius,
        };
        s.state = "free";
        s.carrier = null;
        n++;
      }
      if (n > 0) out.push({ type: "spiritsScattered", hero: e.hero, count: n });
    }
  }
  const respawned = new Set(tickEvents.filter((e) => e.type === "respawn" && e.hero).map((e) => e.hero));
  for (const s of spirits) {
    if (s.state !== "following") continue;
    const c = s.carrier ? byId.get(s.carrier) : undefined;
    if (!c || c.downed || respawned.has(c.id)) sendHome(s);
  }

  // 3. Loose spirits drift home; a standing hero who touches one takes it along.
  for (const s of spirits) {
    if (s.state !== "free" || !s.home) continue;
    const dx = s.home.x - s.pos.x;
    const dy = s.home.y - s.pos.y;
    const dz = s.home.z - s.pos.z;
    const d = Math.hypot(dx, dy, dz);
    if (d > 1e-3) {
      const step = Math.min(d, k.returnSpeed * dt);
      s.pos = { x: s.pos.x + (dx / d) * step, y: s.pos.y + (dy / d) * step, z: s.pos.z + (dz / d) * step };
    }
    for (const h of heroes) {
      if (h.downed) continue;
      const cx = h.feet.x;
      const cy = h.feet.y + 0.9;
      const cz = h.feet.z;
      if (Math.hypot(s.pos.x - cx, s.pos.y - cy, s.pos.z - cz) <= k.catchRadius) {
        s.state = "following";
        s.carrier = h.id;
        out.push({ type: "spiritCaught", spirit: s.id, hero: h.id });
        break;
      }
    }
  }

  // 4. Following spirits fly in a line behind their hero, each after the one before.
  for (const h of heroes) {
    let lead: Vec3 = { x: h.feet.x, y: h.feet.y + k.height, z: h.feet.z };
    for (const s of spirits) {
      if (s.state !== "following" || s.carrier !== h.id) continue;
      const dx = lead.x - s.pos.x;
      const dz = lead.z - s.pos.z;
      const d = Math.hypot(dx, dz);
      const want = Math.max(0, d - k.followGap);
      const step = Math.min(want, k.followSpeed * dt);
      const ux = d > 1e-6 ? dx / d : 0;
      const uz = d > 1e-6 ? dz / d : 0;
      const y = s.pos.y + (lead.y - s.pos.y) * Math.min(1, dt * 8);
      s.pos = { x: s.pos.x + ux * step, y, z: s.pos.z + uz * step };
      lead = s.pos;
    }
  }

  // 5. Near their part's gate, carried spirits fly in; the gate opens on the last one.
  props.forEach((g, gi) => {
    if (g.kind !== "spiritGate" || g.broken) return;
    for (const s of spirits) {
      if (s.state !== "following" || s.part !== (g.part ?? 0) || !s.carrier) continue;
      const h = byId.get(s.carrier);
      if (!h || Math.hypot(h.feet.x - g.pos.x, h.feet.z - g.pos.z) > k.deliverRadius) continue;
      s.state = "delivered";
      s.pos = { x: g.pos.x, y: g.pos.y + 2, z: g.pos.z };
      g.count++;
      out.push({ type: "spiritDelivered", spirit: s.id, hero: s.carrier, gate: gi });
      s.carrier = null;
    }
    if (g.count >= k.perGate) {
      g.broken = true;
      world.removeProp(gi);
      out.push({ type: "spiritGateOpen", gate: gi });
    }
  });
}

function free(s: SpiritState, out: SpiritEvent[]) {
  s.state = "free";
  s.home = { ...s.pos, y: s.pos.y + 0.6 };
  s.pos = { ...s.home };
  out.push({ type: "spiritFreed", spirit: s.id });
}

function sendHome(s: SpiritState) {
  s.state = "free";
  s.carrier = null;
  if (s.home) s.pos = { ...s.home };
}

/**
 * Where to head for spirits: while the first closed gate still lacks spirits (counting those
 * the team carries), the nearest spirit of its part that is not yet with anyone (held in a
 * cage or runner, or loose). Null when no spirits are missing: follow the route then.
 */
export function spiritTarget(
  spirits: readonly Pick<SpiritState, "part" | "pos" | "state">[],
  props: readonly Pick<PropState, "kind" | "part" | "broken" | "count">[],
  feet: Vec3,
): Vec3 | null {
  let gate: (typeof props)[number] | null = null;
  for (const p of props) {
    if (p.kind !== "spiritGate" || p.broken) continue;
    if (!gate || (p.part ?? 0) < (gate.part ?? 0)) gate = p;
  }
  if (!gate) return null;
  const part = gate.part ?? 0;
  const carried = spirits.filter((s) => s.part === part && s.state === "following").length;
  if (gate.count + carried >= tuning.spirits.perGate) return null;
  let best: Vec3 | null = null;
  let bestD = Number.POSITIVE_INFINITY;
  for (const s of spirits) {
    if (s.part !== part || (s.state !== "held" && s.state !== "free")) continue;
    const d = Math.hypot(s.pos.x - feet.x, s.pos.z - feet.z);
    if (d < bestD) {
      bestD = d;
      best = s.pos;
    }
  }
  return best;
}
