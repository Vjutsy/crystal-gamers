import {
  addHero,
  createGame,
  DEFAULT_LEVEL,
  type GameState as Game,
  generateRoomCode,
  HERO_IDS,
  type HeroId,
  type HeroState,
  heroForSlot,
  type InputFrame,
  type InputMessage,
  initPhysics,
  isHeroId,
  isLevelId,
  type Level,
  type LevelId,
  levelById,
  MAX_PLAYERS,
  NO_INPUT,
  PATCH_HZ,
  PhysicsWorld,
  removeHero,
  SIM_DT,
  SPIRIT_STATES,
  sanitizeInputMessage,
  stepGame,
} from "@cg/shared";
import { type Client, Room, ServerError } from "@colyseus/core";
import { PLAYTEST_PREFIX, PlaytestRecorder } from "./playtest-log.ts";
import {
  BoltState,
  BossSchema,
  EnemyState,
  GameState,
  PlayerState,
  ProjectileState,
  PropStateSchema,
  ScatteredState,
  SpiritSchema,
} from "./schema.ts";
import { tickStats } from "./tick-stats.ts";

/** Seconds a dropped player keeps their hero and seat. */
export const RECONNECT_SECONDS = 20;
/** Inputs buffered per player; more than this means the client runs ahead, drop the oldest. */
const MAX_QUEUED_INPUTS = 8;

interface Seat {
  queue: InputMessage[];
  /** Last applied input, repeated when the queue runs dry (network hiccup). */
  last: InputFrame;
  lastSeq: number;
}

function cleanName(raw: unknown, slot: number): string {
  if (typeof raw !== "string") return `Гравець ${slot + 1}`;
  // Drop control characters (code points below 32), trim, cap the length.
  const name = [...raw]
    .filter((ch) => (ch.codePointAt(0) ?? 0) >= 32)
    .join("")
    .trim()
    .slice(0, 16);
  return name || `Гравець ${slot + 1}`;
}

/**
 * Authoritative co-op room (SPEC-0002, ADR-0003).
 * - The room id is a 4-letter code players share; join with joinById(code).
 * - Runs the shared stepGame at 60 Hz, sends state patches at PATCH_HZ.
 * - Applies one numbered input per player per tick and reports lastSeq back for reconciliation.
 * - A dropped player keeps their hero for RECONNECT_SECONDS.
 */
export class GameRoom extends Room<{ state: GameState }> {
  override maxClients = MAX_PLAYERS;
  private world!: PhysicsWorld;
  private game!: Game;
  private seats = new Map<string, Seat>();
  private level: Level = levelById(DEFAULT_LEVEL);
  private levelId: LevelId = DEFAULT_LEVEL;
  private recorder!: PlaytestRecorder;
  private flushed = false;

  override async onCreate(options?: { level?: unknown }) {
    // The creator picks the level (SPEC-0005); joiners learn it from /room/:code.
    this.levelId = isLevelId(options?.level) ? options.level : DEFAULT_LEVEL;
    this.level = levelById(this.levelId);
    this.roomId = generateRoomCode(Math.random);
    await initPhysics();
    this.world = new PhysicsWorld(this.level);
    this.game = createGame(this.world, this.level, []);
    this.recorder = this.newRecorder();
    const state = new GameState();
    // Counters must start at 0: an unset number counts up from NaN and goes over the wire as 0
    // forever (round never changed, so clients missed "play again").
    state.tick = 0;
    state.round = 0;
    for (let i = 0; i < this.game.crystals.length; i++) state.taken.push(false);
    this.setState(state);
    this.patchRate = 1000 / PATCH_HZ;

    this.onMessage("input", (client, msg: unknown) => {
      const seat = this.seats.get(client.sessionId);
      const m = sanitizeInputMessage(msg);
      if (!seat || !m || m.seq <= seat.lastSeq) return;
      seat.queue.push(m);
      if (seat.queue.length > MAX_QUEUED_INPUTS) seat.queue.shift();
    });
    // Pause menu (SPEC-0008): online the game goes on; the others just see a pause mark.
    this.onMessage("pause", (client, msg: unknown) => {
      const p = this.state.players.get(client.sessionId);
      if (p && typeof msg === "boolean") p.paused = msg;
    });
    // "Play again" after the level is finished: a fresh level, same players and heroes.
    this.onMessage("restart", () => {
      if (this.game.finished === null) return;
      this.flushPlaytest();
      this.world = new PhysicsWorld(this.level);
      this.game = createGame(this.world, this.level, []);
      for (const [id, p] of this.state.players) {
        addHero(this.world, this.game, id, p.slot, isHeroId(p.hero) ? p.hero : undefined);
      }
      this.state.round += 1;
      this.recorder = this.newRecorder();
    });
    this.setSimulationInterval(() => this.tick(), SIM_DT * 1000);
  }

  override onJoin(client: Client, options?: { name?: unknown; hero?: unknown }) {
    const players = [...this.state.players.values()];
    const usedSlots = new Set(players.map((p) => p.slot));
    const takenHeroes = new Set(players.map((p) => p.hero));
    const slot = [0, 1, 2, 3].find((s) => !usedSlots.has(s)) ?? 0;
    // One of each hero per room (SPEC-0003). A taken pick is refused, so the lobby can ask again;
    // no pick (old clients, tests) gets the first free hero.
    let heroId: HeroId;
    if (isHeroId(options?.hero)) {
      if (takenHeroes.has(options.hero)) throw new ServerError(4009, "hero-taken");
      heroId = options.hero;
    } else {
      heroId = HERO_IDS.find((h) => !takenHeroes.has(h)) ?? heroForSlot(slot);
    }
    const hero = addHero(this.world, this.game, client.sessionId, slot, heroId);
    this.seats.set(client.sessionId, { queue: [], last: NO_INPUT, lastSeq: 0 });
    const p = new PlayerState();
    p.name = cleanName(options?.name, slot);
    p.slot = slot;
    p.hero = hero.hero;
    p.connected = true;
    p.paused = false;
    this.state.players.set(client.sessionId, p);
    this.writeHero(client.sessionId);
    this.publishTaken();
  }

  /** Lets the lobby show who has which hero before joining (GET /room/:code). */
  private publishTaken() {
    const taken = [...this.state.players.values()].map((p) => ({ hero: p.hero, name: p.name }));
    void this.setMatchmaking({ metadata: { taken, level: this.levelId } });
  }

  override async onDrop(client: Client) {
    const p = this.state.players.get(client.sessionId);
    if (p) p.connected = false;
    const seat = this.seats.get(client.sessionId);
    if (seat) {
      seat.queue = [];
      seat.last = NO_INPUT;
    }
    await this.allowReconnection(client, RECONNECT_SECONDS);
  }

  override onReconnect(client: Client) {
    const p = this.state.players.get(client.sessionId);
    if (p) {
      p.connected = true;
      p.paused = false;
    }
  }

  override onLeave(client: Client) {
    removeHero(this.world, this.game, client.sessionId);
    this.seats.delete(client.sessionId);
    this.state.players.delete(client.sessionId);
    this.publishTaken();
  }

  override onDispose() {
    this.flushPlaytest();
    this.world?.dispose();
  }

  private tick() {
    const t0 = performance.now();
    const inputs: Record<string, InputFrame> = {};
    for (const [id, seat] of this.seats) {
      const next = seat.queue.shift();
      if (next) {
        seat.last = next.input;
        seat.lastSeq = next.seq;
      }
      inputs[id] = seat.last;
    }
    stepGame(this.world, this.game, inputs, SIM_DT);
    const away = new Set<string>();
    for (const [id, p] of this.state.players) if (p.paused || !p.connected) away.add(id);
    this.recorder.observe(this.game, away);
    // The level is beaten: the run's log goes out now (not only when everyone leaves).
    if (this.game.finished !== null && !this.flushed) this.flushPlaytest();
    this.state.tick++;
    for (const id of this.seats.keys()) this.writeHero(id);
    this.writeWorld();
    tickStats.add(performance.now() - t0);
  }

  private newRecorder() {
    this.flushed = false;
    return new PlaytestRecorder(this.levelId, this.roomId, new Date().toISOString());
  }

  /** Prints this run's playtest log (SPEC-0008) to the server output, once per run. */
  private flushPlaytest() {
    if (this.flushed || !this.recorder.worthKeeping(this.game)) return;
    this.flushed = true;
    console.log(PLAYTEST_PREFIX + JSON.stringify(this.recorder.finish(this.game)));
  }

  private writeHero(id: string) {
    const h: HeroState | undefined = this.game.heroes[id];
    const p = this.state.players.get(id);
    if (!h || !p) return;
    const m = h.mover;
    p.lastSeq = this.seats.get(id)?.lastSeq ?? 0;
    p.x = m.pos.x;
    p.y = m.pos.y;
    p.z = m.pos.z;
    p.vx = m.vel.x;
    p.vy = m.vel.y;
    p.vz = m.vel.z;
    p.grounded = m.grounded;
    p.coyote = m.coyote;
    p.jumpBuffer = m.jumpBuffer;
    p.jumpHeld = m.jumpHeld;
    p.jumpCuttable = m.jumpCuttable;
    p.facingX = m.facing.x;
    p.facingZ = m.facing.z;
    p.spinCharge = m.spinCharge;
    p.rolling = m.rolling;
    p.airUsed = m.airUsed;
    p.pounding = m.pounding;
    p.pounded = m.pounded;
    p.dash = m.dash;
    p.crystals = h.crystals;
    p.invuln = h.invuln;
    p.guard = h.guard;
    p.falls = h.stats.falls;
    p.knockouts = h.stats.knockouts;
    p.revives = h.stats.revives;
    p.downed = h.downed;
    p.interactHeld = h.interactHeld;
    p.aimX = h.weapon.aim.x;
    p.aimZ = h.weapon.aim.z;
    p.attackT = h.weapon.attackT;
  }

  private writeWorld() {
    const s = this.state;
    this.game.crystals.forEach((c, i) => {
      if (s.taken[i] !== c.taken) s.taken[i] = c.taken;
    });
    const alive = new Set<string>();
    for (const c of this.game.scattered) {
      const key = String(c.id);
      alive.add(key);
      let v = s.scattered.get(key);
      if (!v) {
        v = new ScatteredState();
        s.scattered.set(key, v);
      }
      v.x = c.pos.x;
      v.y = c.pos.y;
      v.z = c.pos.z;
    }
    for (const key of [...s.scattered.keys()]) if (!alive.has(key)) s.scattered.delete(key);
    this.game.props.forEach((p, i) => {
      let v = s.props[i];
      if (!v) {
        v = new PropStateSchema();
        s.props[i] = v;
      }
      v.hp = Number.isFinite(p.hp) ? p.hp : -1;
      v.broken = p.broken;
      v.flash = p.flash;
      v.on = p.on;
      v.count = p.count;
    });
    this.game.spirits.forEach((sp, i) => {
      let v = s.spirits[i];
      if (!v) {
        v = new SpiritSchema();
        s.spirits[i] = v;
      }
      v.x = sp.pos.x;
      v.y = sp.pos.y;
      v.z = sp.pos.z;
      v.state = SPIRIT_STATES.indexOf(sp.state);
      v.part = sp.part;
      v.carrier = sp.carrier ?? "";
    });
    const flying = new Set<string>();
    for (const pr of this.game.projectiles) {
      const key = String(pr.id);
      flying.add(key);
      let v = s.projectiles.get(key);
      if (!v) {
        v = new ProjectileState();
        v.hero = pr.hero;
        v.owner = pr.owner;
        v.yaw = pr.yaw;
        s.projectiles.set(key, v);
      }
      v.x = pr.pos.x;
      v.y = pr.pos.y;
      v.z = pr.pos.z;
      v.phase = pr.phase;
    }
    for (const key of [...s.projectiles.keys()]) if (!flying.has(key)) s.projectiles.delete(key);
    const bolts = new Set<string>();
    for (const b of this.game.bolts) {
      const key = String(b.id);
      bolts.add(key);
      let v = s.bolts.get(key);
      if (!v) {
        v = new BoltState();
        s.bolts.set(key, v);
      }
      v.x = b.pos.x;
      v.y = b.pos.y;
      v.z = b.pos.z;
      v.reflected = b.reflected;
    }
    for (const key of [...s.bolts.keys()]) if (!bolts.has(key)) s.bolts.delete(key);
    const enemies = new Set<string>();
    for (const r of this.game.enemies) {
      const key = String(r.id);
      enemies.add(key);
      let v = s.enemies.get(key);
      if (!v) {
        v = new EnemyState();
        s.enemies.set(key, v);
      }
      v.x = r.pos.x;
      v.y = r.pos.y;
      v.z = r.pos.z;
      v.yaw = r.yaw;
      v.alive = r.alive;
      // Past the death puff nothing changes for the client: stop sending the timer.
      v.deadT = Math.min(r.deadT, 1);
    }
    for (const key of [...s.enemies.keys()]) if (!enemies.has(key)) s.enemies.delete(key);
    const b = this.game.boss;
    if (b) {
      let v = s.boss.get("raven");
      if (!v) {
        v = new BossSchema();
        s.boss.set("raven", v);
      }
      v.mode = b.mode;
      v.x = b.pos.x;
      v.y = b.pos.y;
      v.z = b.pos.z;
      v.hp = b.hp;
      v.maxHp = b.maxHp;
      v.balance = b.balance;
      v.maxBalance = b.maxBalance;
      v.phase = b.phase;
      v.flash = b.flash;
      v.t = b.t;
      v.hasDive = b.diveTo !== null;
      v.diveX = b.diveTo?.x ?? 0;
      v.diveY = b.diveTo?.y ?? 0;
      v.diveZ = b.diveTo?.z ?? 0;
    }
    s.cpX = this.game.checkpoint.x;
    s.cpY = this.game.checkpoint.y;
    s.cpZ = this.game.checkpoint.z;
    s.time = this.game.time;
    s.finished = this.game.finished ?? -1;
  }
}
