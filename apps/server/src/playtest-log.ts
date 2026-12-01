import type { GameState, HeroStats, Vec3 } from "@cg/shared";

/**
 * Playtest log (SPEC-0008 step 5): what happened on one run of the level, so the author can
 * see where newcomers fall, get knocked out or stand lost. Anonymous: players are numbered in
 * the order they joined, with their hero; no names, no addresses.
 */
export interface PlaytestEvent {
  /** Seconds of play. */
  t: number;
  type: "fall" | "knockout" | "revive" | "stuck" | "part" | "bossStart" | "bossReset" | "finish";
  player?: number;
  pos?: Vec3;
  /** "part": which part of the level was finished. */
  part?: number;
}

export interface PlaytestLog {
  v: 1;
  level: string;
  room: string;
  /** When the run started (ISO time, server clock). */
  started: string;
  players: { player: number; hero: string }[];
  /** Seconds of play logged. */
  duration: number;
  /** When the boss was beaten, or null. */
  finished: number | null;
  events: PlaytestEvent[];
}

/** Marker in front of each log line on the server's output (Render keeps stdout). */
export const PLAYTEST_PREFIX = "PLAYTEST ";
/** Seconds without getting anywhere that count as "stuck". */
const STUCK_TIME = 60;
/** Metres a hero has to get away from a spot to count as moving on. */
const STUCK_RADIUS = 8;
/** Runs shorter than this (someone opened the room and left) are not kept. */
const MIN_RUN = 30;

const r1 = (v: number) => Math.round(v * 10) / 10;
const spot = (p: Vec3): Vec3 => ({ x: r1(p.x), y: r1(p.y), z: r1(p.z) });

interface Watch {
  player: number;
  stats: HeroStats;
  /** Last place the hero stood on the ground (a fall is marked here, not in the sea). */
  safe: Vec3;
  anchor: Vec3;
  anchorT: number;
  /** A "stuck" mark was made at the anchor already. */
  marked: boolean;
}

export class PlaytestRecorder {
  private readonly events: PlaytestEvent[] = [];
  private readonly watch = new Map<string, Watch>();
  private readonly players: PlaytestLog["players"] = [];
  private readonly partsDone = new Set<number>();
  private bossMode: string | null = null;

  constructor(
    private readonly level: string,
    private readonly room: string,
    private readonly started: string,
  ) {}

  /** Call after every simulation step. `away`: players in the pause menu (not lost, just away). */
  observe(game: GameState, away: ReadonlySet<string> = new Set()) {
    const t = r1(game.time);
    for (const [id, h] of Object.entries(game.heroes)) {
      let w = this.watch.get(id);
      if (!w) {
        const player = this.players.length;
        this.players.push({ player, hero: h.hero });
        w = {
          player,
          stats: { ...h.stats },
          safe: { ...h.mover.pos },
          anchor: { ...h.mover.pos },
          anchorT: game.time,
          marked: false,
        };
        this.watch.set(id, w);
      }
      const pos = { ...h.mover.pos };
      if (h.stats.falls > w.stats.falls)
        this.events.push({ t, type: "fall", player: w.player, pos: spot(w.safe) });
      if (h.stats.knockouts > w.stats.knockouts)
        this.events.push({ t, type: "knockout", player: w.player, pos: spot(pos) });
      if (h.stats.revives > w.stats.revives)
        this.events.push({ t, type: "revive", player: w.player, pos: spot(pos) });
      w.stats = { ...h.stats };
      if (h.mover.grounded) w.safe = pos;

      // Stuck: a minute spent within a few metres of one spot (not while down or away).
      const moved = Math.hypot(pos.x - w.anchor.x, pos.z - w.anchor.z) > STUCK_RADIUS;
      if (moved || h.downed > 0 || away.has(id)) {
        if (moved) w.marked = false;
        w.anchor = pos;
        w.anchorT = game.time;
      } else if (!w.marked && game.time - w.anchorT >= STUCK_TIME) {
        w.marked = true;
        this.events.push({ t, type: "stuck", player: w.player, pos: spot(w.anchor) });
      }
    }
    game.props.forEach((p) => {
      if (p.kind !== "spiritGate" || !p.broken || this.partsDone.has(p.part ?? 0)) return;
      this.partsDone.add(p.part ?? 0);
      this.events.push({ t, type: "part", part: p.part ?? 0, pos: spot(p.pos) });
    });
    const mode = game.boss?.mode ?? null;
    if (mode !== this.bossMode) {
      if (this.bossMode === "waiting" && mode === "air") this.events.push({ t, type: "bossStart" });
      else if (mode === "waiting" && this.bossMode !== null) this.events.push({ t, type: "bossReset" });
      this.bossMode = mode;
    }
  }

  /** Long enough a run to be worth reading. */
  worthKeeping(game: GameState): boolean {
    return game.time >= MIN_RUN || this.events.length > 0;
  }

  finish(game: GameState): PlaytestLog {
    const events = [...this.events];
    if (game.finished !== null) events.push({ t: r1(game.finished), type: "finish" });
    return {
      v: 1,
      level: this.level,
      room: this.room,
      started: this.started,
      players: [...this.players],
      duration: r1(game.time),
      finished: game.finished === null ? null : r1(game.finished),
      events,
    };
  }
}

/** Every playtest log in a server log dump (lines starting with, or containing, the marker). */
export function parsePlaytestLogs(text: string): PlaytestLog[] {
  const out: PlaytestLog[] = [];
  for (const line of text.split("\n")) {
    const at = line.indexOf(PLAYTEST_PREFIX);
    if (at < 0) continue;
    try {
      const log = JSON.parse(line.slice(at + PLAYTEST_PREFIX.length)) as PlaytestLog;
      if (log.v === 1 && Array.isArray(log.events)) out.push(log);
    } catch {
      // A cut-off line: skip it.
    }
  }
  return out;
}
