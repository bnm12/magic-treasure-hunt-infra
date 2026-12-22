import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const firmware = path.join(root, "arduino", "esp32");
const buildDirectory = path.join(firmware, "native", ".build");
const windows = process.platform === "win32";
const compiler = path.join(
  root,
  "node_modules",
  "@zigc",
  `${process.platform}-${process.arch}`,
  "bin",
  windows ? "zig.exe" : "zig",
);

export function run(command, args) {
  return new Promise((resolve, reject) => {
    spawn(command, args, { cwd: root, stdio: "inherit" })
      .on("error", reject)
      .on("close", (code) => resolve(code ?? 1));
  });
}

/** Compiles `native/<name>.cpp` with firmware sources and returns its path. */
export async function compileNative(name, sources) {
  if (!fs.existsSync(compiler)) {
    throw new Error(
      "Native compiler is missing. Run `npm install` from the repository root first.",
    );
  }
  fs.mkdirSync(buildDirectory, { recursive: true });
  const outputPath = path.join(buildDirectory, windows ? `${name}.exe` : name);
  const code = await run(compiler, [
    "c++",
    "-std=c++17",
    "-Wall",
    "-Wextra",
    "-Werror",
    "-pedantic",
    "-Wno-nullability-completeness",
    ...sources.map((source) => path.join(firmware, source)),
    path.join(firmware, "native", `${name}.cpp`),
    "-o",
    outputPath,
  ]);
  if (code !== 0) throw new Error(`Compiling ${name} failed.`);
  return outputPath;
}
