// Bundles the server (including @cg/shared TypeScript sources) into dist/index.js.
// npm dependencies stay external and are installed normally in production.
// `--standalone` bundles them too, so the Docker image needs no node_modules.
import { readFileSync } from "node:fs";
import { build } from "esbuild";

const standalone = process.argv.includes("--standalone");
const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));
const external = standalone
  ? []
  : Object.keys(pkg.dependencies ?? {}).filter((name) => !name.startsWith("@cg/"));

await build({
  entryPoints: ["src/index.ts"],
  outfile: "dist/index.js",
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  sourcemap: true,
  external,
  // Bundled CommonJS dependencies call require(); give the ESM bundle one.
  banner: standalone
    ? {
        js: "import { createRequire as __cgRequire } from 'node:module'; const require = __cgRequire(import.meta.url);",
      }
    : undefined,
});
console.log(`server built → dist/index.js${standalone ? " (standalone)" : ""}`);
