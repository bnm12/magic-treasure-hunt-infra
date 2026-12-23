import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { compileNative } from "../native-build.mjs";

export const localDirectory = path.join(import.meta.dirname, ".local");
const logPath = path.join(localDirectory, "last-run.log");

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function startLog() {
  fs.mkdirSync(localDirectory, { recursive: true });
  fs.writeFileSync(logPath, "");
  return logPath;
}

export function log(text) {
  fs.appendFileSync(logPath, `${new Date().toISOString().slice(11, 23)} ${text}\n`);
}

/** One board: sends lines and waits for the lines that come back. */
export class Link {
  #lines = [];
  #waiter = null;
  #error = null;

  constructor(name, sendLine) {
    this.name = name;
    this.sendLine = sendLine;
  }

  receive(line) {
    const text = line.trim();
    if (text === "") return;
    log(`${this.name} < ${text}`);
    this.#lines.push(text);
    this.#waiter?.();
  }

  fail(error) {
    this.#error = error;
    this.#waiter?.();
  }

  send(line) {
    log(`${this.name} > ${line}`);
    this.sendLine(line);
  }

  clear() {
    this.#lines = [];
  }

  /** Lines received and not yet used. */
  get pending() {
    return [...this.#lines];
  }

  /** Uses up lines until one matches. */
  async expect(pattern, timeoutMs = 5000) {
    const deadline = Date.now() + timeoutMs;
    const seen = [];
    for (;;) {
      while (this.#lines.length > 0) {
        const line = this.#lines.shift();
        const match = pattern.exec(line);
        if (match) return match;
        seen.push(line);
      }
      if (this.#error) throw this.#error;
      const left = deadline - Date.now();
      if (left <= 0) {
        const heard = seen.length > 0 ? `it said: ${seen.slice(-3).join(" | ")}` : "it said nothing";
        throw new Error(`The ${this.name} did not answer ${pattern}; ${heard}`);
      }
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, left);
        this.#waiter = () => {
          clearTimeout(timer);
          resolve();
        };
      });
      this.#waiter = null;
    }
  }

  ask(line, pattern, timeoutMs) {
    this.clear();
    this.send(line);
    return this.expect(pattern, timeoutMs);
  }

  /** Repeats a greeting until the board has started and answers. */
  async greet(line, pattern, timeoutMs = 20000) {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      try {
        const match = await this.ask(line, pattern, 1000);
        await sleep(300); // Let answers to earlier greetings arrive.
        this.clear();
        return match;
      } catch (error) {
        if (Date.now() >= deadline) throw error;
      }
    }
  }
}

async function openPort(portPath) {
  const { SerialPort } = await import("serialport");
  return new Promise((resolve, reject) => {
    const port = new SerialPort({ path: portPath, baudRate: 115200 }, (error) =>
      error ? reject(error) : resolve(port),
    );
  });
}

async function openSerialLink(name, findPort) {
  let port = null;
  const link = new Link(name, (line) => port.write(`${line}\n`));

  const open = async () => {
    const opened = await openPort(await findPort());
    let partial = "";
    opened.on("data", (data) => {
      const pieces = (partial + data.toString("latin1")).split("\n");
      partial = pieces.pop();
      pieces.forEach((piece) => link.receive(piece));
    });
    opened.on("error", (error) => log(`${name} ! ${error.message}`));
    opened.on("close", () => log(`${name} ! port closed`));
    port = opened;
  };
  const close = () =>
    new Promise((resolve) =>
      port?.isOpen ? port.close(() => resolve()) : resolve(),
    );

  await open();
  link.close = close;
  // The C3's USB port disappears for a moment when the board restarts.
  link.reopen = async () => {
    await close();
    const deadline = Date.now() + 15000;
    for (;;) {
      await sleep(500);
      try {
        return await open();
      } catch (error) {
        if (Date.now() >= deadline) throw error;
      }
    }
  };
  return link;
}

export async function openBoards(boards) {
  const box = await openSerialLink("box", () => boards.portOf("box"));
  try {
    const helper = await openSerialLink("helper", () => boards.portOf("helper"));
    return { box, helper, settleMs: 550 };
  } catch (error) {
    await box.close();
    throw error;
  }
}

/** Both boards in one local program that runs the real spot box logic. */
export async function openSimulator() {
  const executable = await compileNative("rig_simulator", [
    "SpotWriter.cpp",
    "WandNdefCodec.cpp",
  ]);
  const child = spawn(executable, [], { stdio: ["pipe", "pipe", "inherit"] });
  const links = {};
  for (const name of ["box", "helper"]) {
    links[name] = new Link(name, (line) => child.stdin.write(`${name} ${line}\n`));
    links[name].reopen = async () => {};
  }
  createInterface({ input: child.stdout }).on("line", (line) => {
    const space = line.indexOf(" ");
    links[line.slice(0, space)]?.receive(line.slice(space + 1));
  });
  const ended = new Promise((resolve) =>
    child.on("close", (code) => {
      const error = new Error(`The simulator stopped with code ${code}.`);
      Object.values(links).forEach((link) => link.fail(error));
      resolve();
    }),
  );
  links.box.close = async () => {
    child.stdin.end();
    await ended;
    fs.rmSync(executable, { force: true });
  };
  links.helper.close = async () => {};
  return { ...links, settleMs: 0 };
}
