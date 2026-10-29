import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import JSZip from "jszip";

// Fixed timestamp so identical inputs produce a byte-identical ZIP.
const ZIP_DATE = new Date("1980-01-01T00:00:00Z");

const pluginDir = path.resolve("plugin");
const distDir = path.resolve("dist");

const manifest = JSON.parse(readFileSync(path.join(pluginDir, "plugin.json"), "utf8"));
if (typeof manifest.version !== "string") {
  throw new Error("plugin.json must declare a version");
}

for (const ref of relativePaths(manifest)) {
  if (!existsSync(path.join(pluginDir, ref))) {
    throw new Error(`plugin.json references missing file ${ref}`);
  }
}

const files = readdirSync(pluginDir, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && entry.name !== ".DS_Store")
  .map((entry) => path.relative(pluginDir, path.join(entry.parentPath, entry.name)))
  .sort();

const zip = new JSZip();
for (const file of files) {
  zip.file(file.split(path.sep).join("/"), readFileSync(path.join(pluginDir, file)), {
    date: ZIP_DATE,
    createFolders: false,
  });
}

rmSync(distDir, { recursive: true, force: true });
mkdirSync(distDir);
const outPath = path.join(distDir, `${manifest.name}-${manifest.version}.zip`);
writeFileSync(
  outPath,
  await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }),
);
console.log(`Wrote ${path.relative(process.cwd(), outPath)} (${files.length} files)`);

function relativePaths(value: unknown): string[] {
  if (typeof value === "string") return value.startsWith("./") ? [value] : [];
  if (Array.isArray(value)) return value.flatMap(relativePaths);
  if (value && typeof value === "object")
    return Object.values(value).flatMap(relativePaths);
  return [];
}
