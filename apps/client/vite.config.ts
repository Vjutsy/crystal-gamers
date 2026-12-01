import { defineConfig } from "vite";

// BASE_PATH is set by the GitHub Pages workflow (e.g. "/crystal-gamers/").
export default defineConfig({
  base: process.env.BASE_PATH ?? "/",
  server: { port: 5173 },
  build: {
    target: "es2022",
    chunkSizeWarningLimit: 2000,
    // The game, and the hero pose gallery (SPEC-0009) for looking at the heroes closely.
    rollupOptions: { input: { main: "index.html", gallery: "gallery.html" } },
  },
});
