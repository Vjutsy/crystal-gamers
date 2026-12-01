// Playtest report (SPEC-0008): `pnpm --filter @cg/server report <log files...> [-o report.html]`.
// Takes server output (a saved terminal, or the Render log copied into a file), finds every
// PLAYTEST line and writes one HTML page with the map and the tables.
import { readFileSync, writeFileSync } from "node:fs";
import { isLevelId, levelById } from "@cg/shared";
import { parsePlaytestLogs } from "./playtest-log.ts";
import { buildReport } from "./playtest-report.ts";

const args = process.argv.slice(2);
const o = args.indexOf("-o");
const out = o >= 0 ? (args[o + 1] ?? "playtest-report.html") : "playtest-report.html";
const files = args.filter((_, i) => i !== o && i !== o + 1);
if (files.length === 0) {
  console.error("usage: report <server log files...> [-o report.html]");
  process.exit(1);
}
const logs = files.flatMap((f) => parsePlaytestLogs(readFileSync(f, "utf8")));
if (logs.length === 0) {
  console.error("no PLAYTEST lines found");
  process.exit(1);
}
// One page per level would be nicer; for now the first log's level (there is one level).
const id = logs[0]?.level;
const level = levelById(isLevelId(id) ? id : "cliffs");
writeFileSync(
  out,
  buildReport(
    logs.filter((l) => l.level === id),
    level,
  ),
);
console.log(`${logs.length} runs → ${out}`);
