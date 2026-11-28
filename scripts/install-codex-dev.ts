import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import {
  codex,
  marketplace,
  marketplaceDir,
  marketplacePath,
  pluginDir,
  pluginId,
  removeMarketplace,
  zipDir,
} from "./codex-cli";

const zips = readdirSync(zipDir).filter((file) => file.endsWith(".zip"));
if (zips.length !== 1) {
  throw new Error(`Expected one ZIP in ${zipDir}, found ${zips.length}`);
}
const zip = await JSZip.loadAsync(readFileSync(path.join(zipDir, zips[0])));

mkdirSync(path.dirname(marketplacePath), { recursive: true });
writeFileSync(marketplacePath, `${JSON.stringify(marketplace, null, 2)}\n`);

rmSync(pluginDir, { recursive: true, force: true });
for (const file of Object.values(zip.files)) {
  if (file.dir) continue;
  const outPath = path.join(pluginDir, file.name);
  mkdirSync(path.dirname(outPath), { recursive: true });
  writeFileSync(outPath, await file.async("nodebuffer"));
}

// Codex refuses to re-add a marketplace registered from another checkout.
removeMarketplace();
codex("plugin", "marketplace", "add", marketplaceDir);
codex("plugin", "add", pluginId);
// `plugin add` doesn't sign in to the plugin's MCP servers, so Codex would see no tools.
const { mcpServers } = JSON.parse(
  readFileSync(path.join(pluginDir, ".mcp.json"), "utf8"),
);
for (const server of Object.keys(mcpServers)) codex("mcp", "login", server);
console.log(
  `Installed ${zips[0]} as ${pluginId}. Restart the ChatGPT desktop app to load it.`,
);
