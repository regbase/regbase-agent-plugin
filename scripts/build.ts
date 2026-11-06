import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import JSZip from "jszip";

// Fixed entry timestamp so file dates don't vary between builds.
const ZIP_DATE = new Date("1980-01-01T00:00:00Z");
const MANIFEST_PATHS = {
  "agent-plugins": "plugin.json",
  codex: ".codex-plugin/plugin.json",
};
const SHARED_DIR = "assets";

const { values } = parseArgs({
  options: { format: { type: "string" }, dev: { type: "boolean" } },
});
const manifestPath = Object.entries(MANIFEST_PATHS).find(
  ([format]) => format === values.format,
)?.[1];
if (!values.format || !manifestPath) {
  throw new Error(`--format must be one of: ${Object.keys(MANIFEST_PATHS).join(", ")}`);
}

const monorepoRoot = path.resolve("../..");
const outDir = path.resolve("dist", values.format);

const files = new Map([
  ...readFiles(path.resolve("src", values.format), ""),
  ...readFiles(path.resolve("src", SHARED_DIR), SHARED_DIR),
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

if (values.dev) {
  // Codex caches installs by version, so each dev build needs a distinct one. A
  // numeric pre-release identifier makes later builds sort after earlier ones.
  const buildStamp = new Date().toISOString().replace(/\D/g, "").slice(0, 14);
  manifest.version = `${manifest.version}-dev.${buildStamp}`;
  files.set(manifestPath, Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`));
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
console.log(`Wrote ${path.relative(monorepoRoot, outPath)} (${files.size} files)`);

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
