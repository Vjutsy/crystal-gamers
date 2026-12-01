import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Viewport } from "@babylonjs/core/Maths/math.viewport";
import type { Scene } from "@babylonjs/core/scene";
import { LESSONS, type Lesson, LessonBook, type LessonSpot, type Level, lessonSpots } from "@cg/shared";
import { tr } from "./i18n.ts";
import type { Frame } from "./session.ts";

const KEY = "cg.lessons";

function loadLearned(): Lesson[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown;
    if (!Array.isArray(raw)) return [];
    return raw.filter((l): l is Lesson => (LESSONS as readonly string[]).includes(l));
  } catch {
    return [];
  }
}

function saveLearned(learned: Iterable<Lesson>) {
  try {
    localStorage.setItem(KEY, JSON.stringify([...learned]));
  } catch {
    // Not kept between visits: the hints just show again next time.
  }
}

/** Forgets every hint learned so far (`?lessons` in the address, for playtests). */
export function resetLessons() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing kept anyway.
  }
}

/**
 * First-time hints in the world (SPEC-0008 step 1): a small card above a new thing (a lever, a
 * cracked wall, a friend who is down) says what to do with it, until that is done once. Which
 * hint and when is decided by `LessonBook` in `shared`; this class draws it and remembers what
 * was learned between visits.
 */
export class Tutorial {
  private readonly book: LessonBook;
  private readonly card: HTMLDivElement;
  private prevProps: { broken: boolean; on: boolean; count: number }[] | null = null;
  private shownSpot: LessonSpot | null = null;
  private learnedCount: number;

  constructor(
    level: Level,
    private readonly scene: Scene,
    private readonly canvas: HTMLCanvasElement,
  ) {
    this.book = new LessonBook(lessonSpots(level), loadLearned());
    this.learnedCount = this.book.learned.size;
    this.card = document.createElement("div");
    this.card.className = "lesson";
    (document.getElementById("labels") as HTMLElement).appendChild(this.card);
  }

  update(f: Frame, dt: number) {
    // Props that changed since the last frame were used: pulled, pressed, broken, filled.
    const used = new Set<number>();
    const prev = this.prevProps;
    f.props.forEach((p, i) => {
      const o = prev?.[i];
      if (o && (o.broken !== p.broken || o.on !== p.on || o.count !== p.count)) used.add(i);
    });
    this.prevProps = f.props.map((p) => ({ broken: p.broken, on: p.on, count: p.count }));

    const playing = f.myHero !== null && f.finished === null && f.me.downed <= 0;
    const downed = f.others.filter((o) => o.connected && o.look.downed > 0).map((o) => o.look.pos);
    const spot = playing ? this.book.update({ pos: f.me.pos, downed, used }, dt) : null;
    if (this.book.learned.size !== this.learnedCount) {
      this.learnedCount = this.book.learned.size;
      saveLearned(this.book.learned);
    }

    if (spot !== this.shownSpot) {
      this.shownSpot = spot;
      if (spot) this.card.textContent = tr.lessons[spot.lesson](f.myHero);
      this.card.classList.toggle("on", spot !== null);
    }
    if (spot) this.place(spot);
  }

  /** Above the thing, kept inside the screen. */
  private place(spot: LessonSpot) {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    const lift = spot.lesson === "revive" ? 2.2 : 2.6;
    const p = Vector3.Project(
      new Vector3(spot.pos.x, spot.pos.y + lift, spot.pos.z),
      Matrix.IdentityReadOnly,
      this.scene.getTransformMatrix(),
      new Viewport(0, 0, w, h),
    );
    const half = this.card.offsetWidth / 2 + 8;
    const x = Math.min(w - half, Math.max(half, p.x));
    const y = Math.min(h - 8, Math.max(this.card.offsetHeight + 8, p.y));
    this.card.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
  }
}

/**
 * The full line of controls shows for the first half-minute of play, then shrinks to "H —
 * controls"; H shows it again (SPEC-0008).
 */
export class ControlsHint {
  private t = 0;
  private open = true;
  private auto = true;

  constructor(private readonly el: HTMLElement) {
    el.textContent = tr.hint;
    window.addEventListener("keydown", (e) => {
      if (e.code !== "KeyH" || e.target instanceof HTMLInputElement) return;
      this.auto = false;
      this.set(!this.open);
    });
  }

  update(dt: number) {
    this.t += dt;
    if (this.auto && this.t > 30) {
      this.auto = false;
      this.set(false);
    }
  }

  private set(open: boolean) {
    this.open = open;
    this.el.textContent = open ? tr.hint : tr.hintShort;
  }
}
