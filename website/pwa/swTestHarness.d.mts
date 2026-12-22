import type { PrecacheConfig } from "./precacheManifest.mjs";

export interface TempDistFixture {
  dir: string;
  writeFile(relPath: string, content: string): void;
  cleanup(): void;
}

export interface FakeCacheStorage {
  open(name: string): Promise<{
    match(key: string | Request): Promise<Response | undefined>;
    put(key: string | Request, response: Response): Promise<void>;
  }>;
  keys(): Promise<string[]>;
  delete(name: string): Promise<boolean>;
  hasEntry(cacheName: string, url: string): boolean;
  getEntry(cacheName: string, url: string): Response | undefined;
}

export interface FetchRequestLike {
  url: string;
  method: string;
  mode: string;
}

export interface LoadedServiceWorker {
  dispatchLifecycle(type: "install" | "activate"): Promise<void>;
  dispatchFetch(
    request: Request | FetchRequestLike,
  ): Promise<{
    handled: boolean;
    response: Response | null;
    waited: Promise<unknown>[];
  }>;
}

export function createTempDistFixture(files: Record<string, string>): TempDistFixture;
export function createFakeCaches(
  initialCaches?: Record<string, Record<string, Response>>,
): FakeCacheStorage;
export function loadServiceWorker(options: {
  config: PrecacheConfig;
  caches: FakeCacheStorage;
  fetchImpl: (request: Request | FetchRequestLike) => Promise<Response>;
  scope: string;
}): LoadedServiceWorker;
