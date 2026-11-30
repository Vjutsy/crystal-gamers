/**
 * Worst-case simulation load (SPEC-0004 step 5): 4 heroes fight the Raven in its arena with
 * 15 runners on the floor, for a while. Times only the game step (no network), which is what
 * a tick costs on top of the usual network work measured by bench.ts.
 *   pnpm --filter @cg/server bench:boss [seconds = 60]
 * RUNNERS=n changes the runner count; SLOW=1 prints ticks over 2 ms and where their time went.
 */
import {
  createGame,
  HERO_IDS,
  initPhysics,
  NO_INPUT,
  PhysicsWorld,
  SIM_DT,
  spawnRunner,
  stepGame,
  testLevel,
} from "@cg/shared";

const seconds = Number(process.argv[2] ?? 60);
const RUNNERS = Number(process.env.RUNNERS ?? 15);

await initPhysics();
const level = testLevel;
const arena = level.arena;
if (!arena) throw new Error("test level has no arena");
const world = new PhysicsWorld(level);
const ids = ["a", "b", "c", "d"];
const game = createGame(world, level, ids, [...HERO_IDS]);

// Everyone inside, hard to knock out (so the fight goes on the whole time).
ids.forEach((id, i) => {
  const h = game.heroes[id];
  if (!h) return;
  const a = (i * Math.PI) / 2;
  h.mover = {
    ...h.mover,
    pos: { x: arena.center.x + Math.sin(a) * 3, y: 2, z: arena.center.z + Math.cos(a) * 3 },
  };
  h.crystals = 1e6;
});

// Per-tick time spent in each physics call (for finding spikes, SLOW=1).
const spent: Record<string, number> = {};
if (process.env.SLOW) {
  const proto = Object.getPrototypeOf(world) as Record<string, unknown>;
  for (const name of Object.getOwnPropertyNames(proto)) {
    const f = proto[name];
    if (name === "constructor" || typeof f !== "function") continue;
    proto[name] = function (this: unknown, ...args: unknown[]) {
      const t = performance.now();
      const r = (f as (...a: unknown[]) => unknown).apply(this, args);
      spent[name] = (spent[name] ?? 0) + performance.now() - t;
      return r;
    };
  }
}
const times: number[] = [];
const ticks = Math.round(seconds / SIM_DT);
// Real time, like the server: a tick every SIM_DT, idle in between (a tight loop measures
// garbage collection that the server does in its idle time instead).
const pause = () => new Promise((r) => setTimeout(r, SIM_DT * 1000));
for (let n = 0; n < ticks; n++) {
  await pause();
  // Keep the floor busy: 15 living runners at all times.
  const alive = game.enemies.filter((r) => r.alive && r.spawn === null).length;
  for (let k = alive; k < RUNNERS; k++) {
    const a = (n + k) * 0.7;
    game.enemies.push(
      spawnRunner(
        game.nextEnemyId++,
        null,
        { x: arena.center.x + Math.sin(a) * 7, y: arena.center.y, z: arena.center.z + Math.cos(a) * 7 },
        a,
      ),
    );
  }
  for (const id of ids) {
    const h = game.heroes[id];
    if (h && h.downed > 0) h.downed = 0;
    if (h) h.crystals = Math.max(h.crystals, 1);
  }
  const inputs = Object.fromEntries(
    ids.map((id, i) => {
      const a = n / 70 + i * 1.6;
      return [
        id,
        {
          ...NO_INPUT,
          moveX: Math.cos(a),
          moveZ: Math.sin(a),
          aimX: Math.cos(a * 1.3),
          aimZ: Math.sin(a * 1.3),
          jump: (n + i * 17) % 50 < 3,
          attack: (n + i * 11) % 30 < 15,
          throw: (n + i * 23) % 90 < 2,
        },
      ];
    }),
  );
  for (const k of Object.keys(spent)) delete spent[k];
  const t0 = performance.now();
  const ev = stepGame(world, game, inputs, SIM_DT);
  const dt = performance.now() - t0;
  times.push(dt);
  if (process.env.SLOW && dt > 2)
    console.log(
      n,
      dt.toFixed(2),
      [...new Set(ev.map((e) => e.type))].join(","),
      JSON.stringify(
        Object.fromEntries(
          Object.entries(spent)
            .filter(([, v]) => v > 0.3)
            .map(([k, v]) => [k, +v.toFixed(2)]),
        ),
      ),
    );
}

times.sort((x, y) => x - y);
const avg = times.reduce((s, x) => s + x, 0) / times.length;
const p99 = times[Math.floor(times.length * 0.99)] ?? 0;
console.log(
  `boss fight, 4 heroes + ${RUNNERS} runners, ${seconds} s: avg ${avg.toFixed(3)} ms, p99 ${p99.toFixed(3)} ms, max ${(times.at(-1) ?? 0).toFixed(3)} ms`,
);
console.log(`boss ended in mode "${game.boss?.mode}" with hp ${game.boss?.hp} / ${game.boss?.maxHp}`);
