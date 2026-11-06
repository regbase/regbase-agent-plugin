import { rmSync } from "node:fs";
import {
  codex,
  marketplacePath,
  pluginDir,
  pluginId,
  removeMarketplace,
} from "./codex-cli";

codex("plugin", "remove", pluginId);
removeMarketplace();
rmSync(pluginDir, { recursive: true, force: true });
rmSync(marketplacePath, { force: true });
console.log(`Uninstalled ${pluginId}. Restart the ChatGPT desktop app to unload it.`);
