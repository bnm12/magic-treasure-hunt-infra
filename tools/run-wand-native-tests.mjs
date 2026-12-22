import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const compiler = path.join(
  root,
  "node_modules",
  "@zigc",
  `${process.platform}-${process.arch}`,
  "bin",
  process.platform === "win32" ? "zig.exe" : "zig",
);
const buildDirectory = path.join(root, "arduino", "esp32", "native", ".build");
const firmware = path.join(root, "arduino", "esp32");
const tests = {
  wand_codec_test: ["WandNdefCodec.cpp"],
  spot_writer_test: ["SpotWriter.cpp", "WandNdefCodec.cpp"],
  line_buffer_test: [],
};

if (!fs.existsSync(compiler)) {
  throw new Error(
    "Native codec compiler is missing. Run `npm install` from the repository root first.",
  );
}

fs.mkdirSync(buildDirectory, { recursive: true });

function run(command, args) {
  return new Promise((resolve, reject) => {
    spawn(command, args, { cwd: root, stdio: "inherit" })
      .on("error", reject)
      .on("close", (code) => resolve(code ?? 1));
  });
}

async function runTest([name, sources]) {
  const outputPath = path.join(
    buildDirectory,
    process.platform === "win32" ? `${name}.exe` : name,
  );
  try {
    const compiled = await run(compiler, [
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
    return compiled === 0 ? await run(outputPath, []) : compiled;
  } finally {
    fs.rmSync(outputPath, { force: true });
  }
}

const results = await Promise.all(Object.entries(tests).map(runTest));
process.exitCode = results.every((code) => code === 0) ? 0 : 1;
