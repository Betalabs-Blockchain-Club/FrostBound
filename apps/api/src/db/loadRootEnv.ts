import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { fileURLToPath } from "node:url";

const rootEnvPath = fileURLToPath(new URL("../../../../.env", import.meta.url));

export function loadRootEnv(): void {
  if (existsSync(rootEnvPath)) loadEnvFile(rootEnvPath);
}
