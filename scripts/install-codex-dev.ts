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
} from "./codex-cli";

const DISPLAY_NAME = "Regbase Dev";
const MANIFEST_PATH = ".codex-plugin/plugin.json";
const ZIP_DIR = "dist/codex";

const zips = readdirSync(ZIP_DIR).filter((file) => file.endsWith(".zip"));
if (zips.length !== 1) {
  throw new Error(`Expected one ZIP in ${ZIP_DIR}, found ${zips.length}`);
}
const zip = await JSZip.loadAsync(readFileSync(path.join(ZIP_DIR, zips[0])));

mkdirSync(path.dirname(marketplacePath), { recursive: true });
writeFileSync(marketplacePath, `${JSON.stringify(marketplace, null, 2)}\n`);

rmSync(pluginDir, { recursive: true, force: true });
for (const file of Object.values(zip.files)) {
  if (file.dir) continue;
  const outPath = path.join(pluginDir, file.name);
  mkdirSync(path.dirname(outPath), { recursive: true });
  if (file.name === MANIFEST_PATH) {
    const manifest = JSON.parse(await file.async("string"));
    manifest.interface.displayName = DISPLAY_NAME;
    writeFileSync(outPath, `${JSON.stringify(manifest, null, 2)}\n`);
  } else {
    writeFileSync(outPath, await file.async("nodebuffer"));
  }
}

// Codex refuses to re-add a marketplace registered from another checkout.
removeMarketplace();
codex("plugin", "marketplace", "add", marketplaceDir);
codex("plugin", "add", pluginId);
console.log(
  `Installed ${zips[0]} as ${pluginId}. Restart the ChatGPT desktop app to load it.`,
);
