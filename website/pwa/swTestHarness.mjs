import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import vm from "node:vm";
import { injectPrecacheConfig } from "./precacheManifest.mjs";

const SW_SOURCE = readFileSync(resolve(import.meta.dirname, "../public/sw.js"), "utf8");

export function createTempDistFixture(files) {
  const dir = mkdtempSync(join(tmpdir(), "precache-manifest-"));
  for (const [relPath, content] of Object.entries(files)) {
    const fullPath = join(dir, relPath);
    mkdirSync(dirname(fullPath), { recursive: true });
    writeFileSync(fullPath, content);
  }
  return {
    dir,
    writeFile(relPath, content) {
      const fullPath = join(dir, relPath);
      mkdirSync(dirname(fullPath), { recursive: true });
      writeFileSync(fullPath, content);
    },
    cleanup() {
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

export function createFakeCaches(initialCaches = {}) {
  const stores = new Map();

  function makeCache(map) {
    return {
      async match(key) {
        const url = typeof key === "string" ? key : key.url;
        const stored = map.get(url);
        return stored ? stored.clone() : undefined;
      },
      async put(key, response) {
        const url = typeof key === "string" ? key : key.url;
        map.set(url, response.clone());
      },
    };
  }

  for (const [name, entries] of Object.entries(initialCaches)) {
    const map = new Map();
    for (const [url, response] of Object.entries(entries)) {
      map.set(url, response);
    }
    stores.set(name, map);
  }

  return {
    async open(name) {
      if (!stores.has(name)) {
        stores.set(name, new Map());
      }
      return makeCache(stores.get(name));
    },
    async keys() {
      return [...stores.keys()];
    },
    async delete(name) {
      return stores.delete(name);
    },
    hasEntry(cacheName, url) {
      return stores.get(cacheName)?.has(url) ?? false;
    },
    getEntry(cacheName, url) {
      return stores.get(cacheName)?.get(url)?.clone();
    },
  };
}

export function loadServiceWorker({ config, caches, fetchImpl, scope }) {
  const listeners = new Map();
  const injected = injectPrecacheConfig(SW_SOURCE, config);
  const sandbox = {
    URL,
    Request,
    Response,
    Headers,
    Promise,
    setTimeout,
    clearTimeout,
    self: null,
  };
  sandbox.self = {
    registration: { scope },
    location: { origin: new URL(scope).origin },
    caches,
    fetch: fetchImpl,
    addEventListener(type, handler) {
      listeners.set(type, handler);
    },
  };

  vm.runInNewContext(injected, sandbox, { filename: "sw.js" });

  async function dispatchLifecycle(type) {
    const waited = [];
    const handler = listeners.get(type);
    if (typeof handler !== "function") {
      throw new Error(`Missing ${type} listener`);
    }
    handler({
      waitUntil(promise) {
        waited.push(promise);
      },
    });
    await Promise.all(waited);
  }

  async function dispatchFetch(request) {
    const handler = listeners.get("fetch");
    if (typeof handler !== "function") {
      throw new Error("Missing fetch listener");
    }
    let respondedWith = null;
    const waited = [];
    handler({
      request,
      respondWith(promise) {
        respondedWith = promise;
      },
      waitUntil(promise) {
        waited.push(promise);
      },
    });
    if (!respondedWith) {
      return { handled: false, response: null, waited };
    }
    const response = await respondedWith;
    await Promise.all(waited);
    return { handled: true, response, waited };
  }

  return { dispatchLifecycle, dispatchFetch };
}
