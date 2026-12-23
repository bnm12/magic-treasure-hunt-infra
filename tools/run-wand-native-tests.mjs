import fs from "node:fs";
import { compileNative, run } from "./native-build.mjs";

const tests = {
  wand_codec_test: ["WandNdefCodec.cpp"],
  spot_writer_test: ["SpotWriter.cpp", "WandNdefCodec.cpp"],
  line_buffer_test: [],
  spot_box_modules_test: [],
};

async function runTest([name, sources]) {
  const executable = await compileNative(name, sources);
  try {
    return await run(executable, []);
  } finally {
    fs.rmSync(executable, { force: true });
  }
}

const results = await Promise.all(
  Object.entries(tests).map((test) =>
    runTest(test).catch((error) => {
      console.error(error.message);
      return 1;
    }),
  ),
);
process.exitCode = results.every((code) => code === 0) ? 0 : 1;
