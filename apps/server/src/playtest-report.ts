import { type Level, rotateY, SCREEN_YAW_DEG, type Vec3 } from "@cg/shared";
import type { PlaytestEvent, PlaytestLog } from "./playtest-log.ts";

/** Event kinds drawn on the map, with their colour and name for the legend. */
const KINDS: Record<string, { color: string; label: string }> = {
  fall: { color: "#3b82c4", label: "падіння" },
  knockout: { color: "#c8463c", label: "нокаут" },
  revive: { color: "#3fb8ac", label: "підняли друга" },
  stuck: { color: "#e8a33d", label: "стояли > 1 хв" },
};

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c,
  );

/** World point → the level's own screen layout (+X right, +Z up the screen), as it was drawn. */
const toScreen = (p: Vec3) => rotateY(p, -SCREEN_YAW_DEG);

const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

/**
 * One self-contained HTML page from playtest logs (SPEC-0008 step 5): the level seen from
 * above with a dot for every fall, knock-out, revive and "stuck" spot, the runs, and how long
 * each part of the level took.
 */
export function buildReport(logs: PlaytestLog[], level: Level): string {
  // Map: solids as rectangles in screen layout, shaded by height.
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;
  let topY = 1;
  const rects: string[] = [];
  for (const s of level.solids) {
    const c = toScreen(s.pos);
    const yaw = (s.rot?.[1] ?? 0) - SCREEN_YAW_DEG;
    const half = Math.hypot(s.size.x, s.size.z) / 2;
    minX = Math.min(minX, c.x - half);
    maxX = Math.max(maxX, c.x + half);
    minZ = Math.min(minZ, c.z - half);
    maxZ = Math.max(maxZ, c.z + half);
    topY = Math.max(topY, s.pos.y + s.size.y / 2);
    rects.push(
      `<rect x="${(c.x - s.size.x / 2).toFixed(2)}" y="${(-c.z - s.size.z / 2).toFixed(2)}" width="${s.size.x.toFixed(2)}" height="${s.size.z.toFixed(2)}" transform="rotate(${(-yaw).toFixed(1)} ${c.x.toFixed(2)} ${(-c.z).toFixed(2)})" data-top="${(s.pos.y + s.size.y / 2).toFixed(1)}"/>`,
    );
  }
  const shaded = rects.map((r) => {
    const top = Number(/data-top="([-\d.]+)"/.exec(r)?.[1] ?? 0);
    const k = Math.max(0, Math.min(1, top / topY));
    const l = Math.round(70 + k * 20);
    return r.replace("<rect", `<rect fill="hsl(36 25% ${l}%)"`);
  });
  const dots: string[] = [];
  for (const log of logs) {
    for (const e of log.events) {
      const kind = KINDS[e.type];
      if (!kind || !e.pos) continue;
      const p = toScreen(e.pos);
      const hero = e.player === undefined ? "" : (log.players[e.player]?.hero ?? "");
      dots.push(
        `<circle class="ev ${e.type}" cx="${p.x.toFixed(1)}" cy="${(-p.z).toFixed(1)}" r="1.6" fill="${kind.color}"><title>${esc(`${kind.label} · ${hero} · ${clock(e.t)} · ${log.room}`)}</title></circle>`,
      );
    }
  }
  const pad = 6;
  const view = `${(minX - pad).toFixed(1)} ${(-maxZ - pad).toFixed(1)} ${(maxX - minX + 2 * pad).toFixed(1)} ${(maxZ - minZ + 2 * pad).toFixed(1)}`;

  // Runs.
  const runs = logs
    .map((l) => {
      const count = (type: PlaytestEvent["type"]) => l.events.filter((e) => e.type === type).length;
      return `<tr><td>${esc(l.room)}</td><td>${esc(l.started.slice(0, 16).replace("T", " "))}</td><td>${esc(l.players.map((p) => p.hero).join(", "))}</td><td>${clock(l.duration)}</td><td>${l.finished === null ? "—" : clock(l.finished)}</td><td>${count("fall")}</td><td>${count("knockout")}</td><td>${count("stuck")}</td><td>${count("bossReset")}</td></tr>`;
    })
    .join("\n");

  // Parts: when each run finished each part, and how long the part itself took.
  const partIds = [
    ...new Set(logs.flatMap((l) => l.events.filter((e) => e.type === "part").map((e) => e.part ?? 0))),
  ].sort((a, b) => a - b);
  const partRows = partIds
    .map((id) => {
      const spans: number[] = [];
      for (const l of logs) {
        const parts = l.events.filter((e) => e.type === "part");
        const i = parts.findIndex((e) => e.part === id);
        const e = parts[i];
        if (!e) continue;
        spans.push(e.t - (i > 0 ? (parts[i - 1]?.t ?? 0) : 0));
      }
      const avg = spans.reduce((a, b) => a + b, 0) / Math.max(1, spans.length);
      return `<tr><td>${id + 1}</td><td>${spans.length} / ${logs.length}</td><td>${clock(avg)}</td><td>${clock(Math.min(...spans))}</td><td>${clock(Math.max(...spans))}</td></tr>`;
    })
    .join("\n");

  const legend = Object.values(KINDS)
    .map((k) => `<span><i style="background:${k.color}"></i>${k.label}</span>`)
    .join(" ");

  return `<!DOCTYPE html>
<html lang="uk">
<head>
<meta charset="utf-8" />
<title>Crystal Gamers — плейтести</title>
<style>
  body { margin: 24px; font: 15px/1.5 system-ui, sans-serif; background: #f6f1e7; color: #2b2520; }
  h1 { font-size: 22px; margin: 0 0 4px; }
  h2 { font-size: 17px; margin: 24px 0 8px; }
  table { border-collapse: collapse; font-variant-numeric: tabular-nums; }
  td, th { padding: 3px 10px; border-bottom: 1px solid #ddd3c2; text-align: left; }
  th { font-weight: 600; font-size: 13px; color: #6b5f52; }
  svg { width: 100%; max-height: 80vh; background: #7d9ea3; border-radius: 8px; }
  svg rect { stroke: rgba(0,0,0,0.15); stroke-width: 0.1; }
  .legend span { margin-right: 14px; }
  .legend i { display: inline-block; width: 10px; height: 10px; border-radius: 50%; margin-right: 5px; }
  .note { color: #6b5f52; font-size: 13px; }
</style>
</head>
<body>
<h1>Плейтести: ${esc(level.name)}</h1>
<div class="note">Проходжень: ${logs.length}. Карта — вигляд згори, як рівень задумано на екрані (вгору = W). Наведи на точку — підпис.</div>
<h2>Карта</h2>
<div class="legend">${legend}</div>
<svg viewBox="${view}" xmlns="http://www.w3.org/2000/svg">
${shaded.join("\n")}
${dots.join("\n")}
</svg>
<h2>Частини рівня</h2>
<table><tr><th>Частина</th><th>Пройшли</th><th>Середній час</th><th>Найшвидше</th><th>Найдовше</th></tr>
${partRows || '<tr><td colspan="5">Жодну частину ще не пройдено</td></tr>'}
</table>
<h2>Проходження</h2>
<table><tr><th>Кімната</th><th>Початок (UTC)</th><th>Герої</th><th>Тривалість</th><th>Бос переможений</th><th>Падінь</th><th>Нокаутів</th><th>Застрягли</th><th>Скидань боя</th></tr>
${runs}
</table>
</body>
</html>
`;
}
