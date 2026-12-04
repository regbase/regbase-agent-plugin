import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import JSZip from "jszip";

// Fixed entry timestamp so file dates don't vary between builds.
const ZIP_DATE = new Date("1980-01-01T00:00:00Z");
const SHARED_DIRS = ["assets"];
const FORMATS = {
  "agent-plugins": {
    manifestPath: "plugin.json",
    files: ["plugin.json", "mcp.json"],
  },
  codex: {
    manifestPath: ".codex-plugin/plugin.json",
    files: [".codex-plugin/plugin.json", ".mcp.json"],
  },
} as const;
// Local Supabase sends OAuth consent to its site_url (supabase/config.toml), so the
// MCP server has to be served from the same origin for sign-in to work.
const LOCAL_ORIGIN = "http://localhost:3000";

const { values } = parseArgs({
  options: {
    format: { type: "string" },
    dev: { type: "boolean" },
    local: { type: "boolean" },
  },
});
const formatConfig = Object.entries(FORMATS).find(
  ([format]) => format === values.format,
)?.[1];
if (!values.format || !formatConfig) {
  throw new Error(`--format must be one of: ${Object.keys(FORMATS).join(", ")}`);
}
const { manifestPath } = formatConfig;
if ((values.dev || values.local) && values.format !== "codex") {
  throw new Error("--dev and --local only support --format codex");
}

const repoRoot = path.resolve(".");
const outDir = path.resolve(
  "dist",
  values.local ? `${values.format}-local` : values.format,
);

const files = new Map<string, Buffer>([
  ...formatConfig.files.map((file): [string, Buffer] => [
    file,
    readFileSync(path.resolve(file)),
  ]),
  ...SHARED_DIRS.flatMap((dir) => readFiles(path.resolve(dir), dir)),
]);
for (const [file, contents] of files) {
  if (!file.endsWith(".json")) continue;
  try {
    JSON.parse(contents.toString("utf8"));
  } catch (error) {
    throw new Error(`${values.format}/${file} is not valid JSON`, { cause: error });
  }
}

const manifestFile = files.get(manifestPath);
if (!manifestFile) throw new Error(`${values.format}/${manifestPath} is missing`);
const manifest = JSON.parse(manifestFile.toString("utf8"));
if (typeof manifest.name !== "string") {
  throw new Error(`${manifestPath} must declare a name`);
}
if (typeof manifest.version !== "string" || !/^\d+\.\d+\.\d+$/.test(manifest.version)) {
  throw new Error(`${manifestPath} must declare a major.minor.patch version`);
}
for (const ref of relativePaths(manifest)) {
  if (!files.has(path.posix.normalize(ref))) {
    throw new Error(`${manifestPath} references missing file ${ref}`);
  }
}

if (values.dev || values.local) {
  // Codex caches installs by version, so each dev build needs a distinct one. A
  // numeric pre-release identifier makes later builds sort after earlier ones.
  const buildStamp = new Date().toISOString().replace(/\D/g, "").slice(0, 14);
  manifest.version = `${manifest.version}-dev.${buildStamp}`;
  manifest.interface.displayName = values.local ? "Regbase Local" : "Regbase Dev Plugin";
  manifest.description = values.local
    ? "Development plugin, pointed at local Regbase"
    : "Development plugin, pointed at production";
  manifest.interface.shortDescription = manifest.description;
  files.set(manifestPath, Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`));
}

if (values.format === "codex") {
  const mcpPath = path.posix.normalize(manifest.mcpServers);
  const mcpConfig = JSON.parse(files.get(mcpPath)?.toString("utf8") ?? "{}");
  const server = mcpConfig.mcpServers?.regbase;
  if (!server) throw new Error(`${mcpPath} must declare a regbase MCP server`);
  if (values.local) {
    const url = `${LOCAL_ORIGIN}/api/mcp`;
    // A distinct server name keeps it apart from a Regbase Dev Plugin install in the same Codex.
    mcpConfig.mcpServers = {
      "regbase-local": { ...server, url, oauth_resource: url },
    };
  } else {
    mcpConfig.mcpServers = {
      regbase: { ...server, oauth_resource: server.url },
    };
  }
  files.set(mcpPath, Buffer.from(`${JSON.stringify(mcpConfig, null, 2)}\n`));
}

const zip = new JSZip();
for (const file of [...files.keys()].sort()) {
  zip.file(file, files.get(file) ?? "", { date: ZIP_DATE, createFolders: false });
}

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
const outPath = path.join(outDir, `${manifest.name}-${manifest.version}.zip`);
writeFileSync(
  outPath,
  await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }),
);
console.log(`Wrote ${path.relative(repoRoot, outPath)} (${files.size} files)`);

type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };

function readFiles(dir: string, zipDir: string): [string, Buffer][] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name !== ".DS_Store")
    .map((entry) => {
      const file = path.relative(dir, path.join(entry.parentPath, entry.name));
      return [
        path.posix.join(zipDir, ...file.split(path.sep)),
        readFileSync(path.join(dir, file)),
      ];
    });
}

function relativePaths(value: JsonValue): string[] {
  if (typeof value === "string") return value.startsWith("./") ? [value] : [];
  if (Array.isArray(value)) return value.flatMap(relativePaths);
  if (value && typeof value === "object")
    return Object.values(value).flatMap(relativePaths);
  return [];
}
