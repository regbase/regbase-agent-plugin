import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";

// The ChatGPT desktop app bundles the Codex CLI without putting it on PATH.
const BUNDLED_CODEX =
  "/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex";
const codexPath = existsSync(BUNDLED_CODEX) ? BUNDLED_CODEX : "codex";

const { values } = parseArgs({ options: { local: { type: "boolean" } } });

export const zipDir = values.local ? "dist/codex-local" : "dist/codex";
export const marketplace = JSON.parse(
  readFileSync(values.local ? "marketplace-local.json" : "marketplace-dev.json", "utf8"),
);
export const [marketplaceEntry] = marketplace.plugins;
export const pluginId = `${marketplaceEntry.name}@${marketplace.name}`;

// Codex only recognizes a marketplace at `.agents/plugins/marketplace.json` under its
// root, so each marketplace needs its own root.
export const marketplaceDir = values.local
  ? path.join(os.homedir(), ".regbase", "local")
  : path.join(os.homedir(), ".regbase");
export const marketplacePath = path.join(
  marketplaceDir,
  ".agents/plugins/marketplace.json",
);
export const pluginDir = path.join(marketplaceDir, marketplaceEntry.source.path);

export function codex(...args: string[]) {
  execFileSync(codexPath, args, { stdio: "inherit" });
}

// Codex fails when the marketplace isn't registered, which is the state we want.
export function removeMarketplace() {
  try {
    execFileSync(codexPath, ["plugin", "marketplace", "remove", marketplace.name], {
      stdio: "ignore",
    });
  } catch {}
}
