import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { run } from "../native-build.mjs";
import { localDirectory, sleep } from "./links.mjs";

const execute = promisify(execFile);
const configPath = path.join(localDirectory, "rig.json");
const root = path.resolve(import.meta.dirname, "..", "..");

const KINDS = {
  box: {
    label: "C3 Mini",
    usb: ["303a:1001"],
    fqbn: "esp32:esp32:lolin_c3_mini",
    chip: "esp32c3",
    sketch: "arduino/esp32",
  },
  helper: {
    label: "D1 Mini",
    usb: ["1a86:7523", "10c4:ea60"],
    fqbn: "esp8266:esp8266:d1_mini",
    chip: "esp8266",
    sketch: "arduino/test-helper",
  },
};

export function loadConfig() {
  if (!fs.existsSync(configPath)) {
    throw new Error("The rig is not set up yet. Run `npm run rig -- setup` first.");
  }
  return JSON.parse(fs.readFileSync(configPath, "utf8"));
}

export function saveConfig(config) {
  fs.mkdirSync(localDirectory, { recursive: true });
  fs.writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);
}

async function listPorts() {
  const { SerialPort } = await import("serialport");
  return SerialPort.list();
}

const usbId = (port) => `${port.vendorId}:${port.productId}`.toLowerCase();

async function findEsptool() {
  const { stdout } = await execute("arduino-cli", ["config", "get", "directories.data"]);
  const data =
    stdout.trim() ||
    path.join(os.homedir(), process.platform === "win32" ? "AppData/Local/Arduino15" : ".arduino15");
  const tools = path.join(data, "packages", "esp32", "tools", "esptool_py");
  const version = fs.readdirSync(tools).sort().at(-1);
  return path.join(tools, version, process.platform === "win32" ? "esptool.exe" : "esptool");
}

/** Reads the chip's own address. */
async function readMac(kind, portPath, { restart = true } = {}) {
  const { stdout } = await execute(await findEsptool(), [
    "--chip", KINDS[kind].chip, "--port", portPath,
    "--after", restart ? "hard-reset" : "no-reset", "read-mac",
  ]);
  const match = /MAC:\s+([0-9a-f:]{17})/i.exec(stdout);
  if (!match) throw new Error(`Could not identify the board on ${portPath}.`);
  return match[1].toLowerCase();
}

/**
 * Finds and remembers the two test boards. `chosen` maps a kind to a port.
 * One board that does not answer does not stop the other from being saved.
 */
export async function setUp(chosen) {
  const ports = await listPorts();
  let complete = true;
  for (const [kind, { label, usb }] of Object.entries(KINDS)) {
    const matches = chosen[kind]
      ? ports.filter((port) => port.path === chosen[kind])
      : ports.filter((port) => usb.includes(usbId(port)));
    try {
      if (matches.length !== 1) {
        const found = matches.map((port) => port.path).join(", ") || "none";
        throw new Error(
          `Expected one but found: ${found}. ` +
            `Plug in only the test boards, or name the port with --${kind} COM5.`,
        );
      }
      const [port] = matches;
      const mac = await readMac(kind, port.path);
      const previous = fs.existsSync(configPath) ? loadConfig() : {};
      saveConfig({ ...previous, [kind]: { usb: port.pnpId, mac } });
      console.log(`${label}: ${port.path}, ${mac}`);
    } catch (error) {
      complete = false;
      console.log(`${label}: not registered. ${error.stdout ?? ""}${error.message}`);
    }
  }
  return complete;
}

/** Where a remembered board is plugged in now. */
export async function portOf(kind) {
  const remembered = loadConfig()[kind];
  const port = (await listPorts()).find(({ pnpId }) => pnpId === remembered.usb);
  if (!port) {
    throw new Error(
      `The ${KINDS[kind].label} is not plugged in where it was. ` +
        "Plug it in, or run `npm run rig -- setup` again.",
    );
  }
  return port.path;
}

/** Builds and flashes one board, after checking that it is a test board. */
export async function flash(kind, { testBuild = true } = {}) {
  const { fqbn, sketch, label } = KINDS[kind];
  const buildPath = path.join(
    localDirectory,
    `build-${kind}${testBuild ? "" : "-normal"}`,
  );
  const flags =
    kind === "box" && testBuild
      ? ["--build-property", "compiler.cpp.extra_flags=-DHUNT_TEST_RIG"]
      : [];
  const compiled = await run("arduino-cli", [
    "compile", "--fqbn", fqbn, "--build-path", buildPath, ...flags,
    path.join(root, sketch),
  ]);
  if (compiled !== 0) throw new Error(`Building the ${label} firmware failed.`);

  const port = await portOf(kind);
  // Do not start the old program again: a broken one can block the USB port.
  const mac = await readMac(kind, port, { restart: false });
  if (mac !== loadConfig()[kind].mac) {
    throw new Error(`${port} is ${mac}, not the registered ${label}. Nothing was flashed.`);
  }
  await sleep(1000); // Give the port time to become free again.
  const uploaded = await run("arduino-cli", [
    "upload", "--fqbn", fqbn, "--port", await portOf(kind), "--input-dir", buildPath,
  ]);
  if (uploaded !== 0) throw new Error(`Flashing the ${label} failed.`);
}
