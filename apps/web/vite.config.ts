import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { readdirSync, rmSync } from "node:fs";
import { join } from "node:path";

export default defineConfig(({ command, mode }) => {
  if (
    command === "build" &&
    loadEnv(mode, "../..", "VITE_").VITE_DEMO_MODE === "true"
  )
    throw new Error("Demo Mode is development-only: unset VITE_DEMO_MODE.");
  return {
    envDir: "../..",
    plugins: [
      react(),
      {
        // The app loads the compressed copies in `assets/polyfork-opt/`. The
        // uncompressed originals stay in `public/` as the source of truth, but
        // are not shipped (about 100 MB nothing requests).
        name: "frostbound-drop-uncompressed-models",
        apply: "build",
        closeBundle() {
          rmSync(join(process.cwd(), "dist", "assets", "polyfork"), {
            recursive: true,
            force: true,
          });
        },
      },
      {
        // Developer-tool state (`.omc/`) is written into whichever folder a
        // tool was run from, including `public/`. It is not part of the app.
        name: "frostbound-drop-tool-state",
        apply: "build",
        closeBundle() {
          const strip = (dir: string) => {
            for (const entry of readdirSync(dir, { withFileTypes: true })) {
              if (!entry.isDirectory()) continue;
              const path = join(dir, entry.name);
              if (entry.name === ".omc")
                rmSync(path, { recursive: true, force: true });
              else strip(path);
            }
          };
          strip(join(process.cwd(), "dist"));
        },
      },
    ],
  };
});
