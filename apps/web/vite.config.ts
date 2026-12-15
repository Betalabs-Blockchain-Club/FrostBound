import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ command, mode }) => {
  if (
    command === "build" &&
    loadEnv(mode, "../..", "VITE_").VITE_DEMO_MODE === "true"
  )
    throw new Error("Demo Mode is development-only: unset VITE_DEMO_MODE.");
  return { envDir: "../..", plugins: [react()] };
});
