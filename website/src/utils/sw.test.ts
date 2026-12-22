import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createFakeCaches,
  loadServiceWorker,
  type FetchRequestLike,
} from "../../pwa/swTestHarness.mjs";

const SCOPE = "https://example.github.io/magic-hunt/";

function makeNavRequest(url: string): FetchRequestLike {
  return { url, method: "GET", mode: "navigate" };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("service worker routing and lifecycle", () => {
  it("fails install cleanly and deletes incomplete cache if any precache file fails", async () => {
    const caches = createFakeCaches();
    const fetchImpl = vi.fn(async (req: Request | FetchRequestLike) => {
      if (req.url.endsWith("missing.js")) {
        return new Response("Not found", { status: 404 });
      }
      return new Response("ok", { status: 200 });
    });

    const sw = loadServiceWorker({
      config: {
        version: "abc123",
        buildId: "build-1",
        assets: ["index.html", "assets/missing.js"],
      },
      caches,
      fetchImpl,
      scope: SCOPE,
    });

    await expect(sw.dispatchLifecycle("install")).rejects.toThrow(/404/);
    expect(await caches.keys()).toEqual([]);
  });

  it("deletes only owned old caches on activate and keeps foreign caches", async () => {
    const caches = createFakeCaches({
      "tryllestavsprojekt-old": {},
      "tryllestav-management-dev": {},
      "tryllestavsprojekt-current": {},
      "other-repo-pages-v1": {},
      "unrelated-cache": {},
    });

    const sw = loadServiceWorker({
      config: { version: "current", buildId: "build-2", assets: [] },
      caches,
      fetchImpl: vi.fn(),
      scope: SCOPE,
    });

    await sw.dispatchLifecycle("activate");

    expect((await caches.keys()).sort()).toEqual([
      "other-repo-pages-v1",
      "tryllestavsprojekt-current",
      "unrelated-cache",
    ]);
  });

  it("does not cache failed (404/500) asset responses", async () => {
    const caches = createFakeCaches({
      "tryllestavsprojekt-v1": {
        [`${SCOPE}index.html`]: new Response("<html>main</html>", { status: 200 }),
      },
    });
    const fetchImpl = vi
      .fn<() => Promise<Response>>()
      .mockResolvedValueOnce(new Response("Not found", { status: 404 }))
      .mockResolvedValueOnce(new Response("Server error", { status: 500 }));

    const sw = loadServiceWorker({
      config: { version: "v1", buildId: "build-1", assets: ["index.html"] },
      caches,
      fetchImpl,
      scope: SCOPE,
    });

    const missingUrl = `${SCOPE}assets/does-not-exist.js`;
    const r404 = await sw.dispatchFetch(new Request(missingUrl));
    expect(r404.response?.status).toBe(404);

    const errUrl = `${SCOPE}assets/server-error.js`;
    const r500 = await sw.dispatchFetch(new Request(errUrl));
    expect(r500.response?.status).toBe(500);

    expect(caches.hasEntry("tryllestavsprojekt-v1", missingUrl)).toBe(false);
    expect(caches.hasEntry("tryllestavsprojekt-v1", errUrl)).toBe(false);
  });

  it("fails uncached asset requests on network error instead of returning HTML", async () => {
    const caches = createFakeCaches({
      "tryllestavsprojekt-v1": {
        [`${SCOPE}index.html`]: new Response("<html>main</html>", {
          status: 200,
          headers: { "content-type": "text/html" },
        }),
      },
    });
    const fetchImpl = vi.fn().mockRejectedValue(new TypeError("offline"));

    const sw = loadServiceWorker({
      config: { version: "v1", buildId: "build-1", assets: ["index.html"] },
      caches,
      fetchImpl,
      scope: SCOPE,
    });

    await expect(
      sw.dispatchFetch(new Request(`${SCOPE}assets/missing-chunk.js`)),
    ).rejects.toThrow(/offline/);
  });

  it("keeps cache.put alive with waitUntil when caching a successful asset", async () => {
    const caches = createFakeCaches({ "tryllestavsprojekt-v1": {} });
    const fetchImpl = vi.fn(async () => new Response("console.log(1)", { status: 200 }));

    const sw = loadServiceWorker({
      config: { version: "v1", buildId: "build-1", assets: [] },
      caches,
      fetchImpl,
      scope: SCOPE,
    });

    const assetUrl = `${SCOPE}assets/extra.js`;
    const result = await sw.dispatchFetch(new Request(assetUrl));
    expect(result.response?.status).toBe(200);
    expect(result.waited).toHaveLength(1);
    expect(caches.hasEntry("tryllestavsprojekt-v1", assetUrl)).toBe(true);
  });

  it("falls back to the correct app HTML for main and management navigations offline and after timeout", async () => {
    vi.useFakeTimers();
    const caches = createFakeCaches({
      "tryllestavsprojekt-v1": {
        [`${SCOPE}index.html`]: new Response("<html>MAIN_APP</html>", { status: 200 }),
        [`${SCOPE}management/index.html`]: new Response("<html>MGMT_APP</html>", { status: 200 }),
      },
    });
    const fetchImpl = vi.fn(async (req: Request | FetchRequestLike) => {
      if (req.url.includes("slow")) {
        return new Promise<Response>(() => {});
      }
      throw new TypeError("offline");
    });

    const sw = loadServiceWorker({
      config: {
        version: "v1",
        buildId: "build-1",
        assets: ["index.html", "management/index.html"],
      },
      caches,
      fetchImpl,
      scope: SCOPE,
    });

    const mainRes = await sw.dispatchFetch(makeNavRequest(SCOPE));
    expect(await mainRes.response?.text()).toBe("<html>MAIN_APP</html>");

    const mgmtSlashRes = await sw.dispatchFetch(makeNavRequest(`${SCOPE}management/`));
    expect(await mgmtSlashRes.response?.text()).toBe("<html>MGMT_APP</html>");

    const mgmtNoSlashRes = await sw.dispatchFetch(makeNavRequest(`${SCOPE}management`));
    expect(mgmtNoSlashRes.response?.status).toBe(302);
    expect(mgmtNoSlashRes.response?.headers.get("location")).toBe(`${SCOPE}management/`);

    const slowPromise = sw.dispatchFetch(makeNavRequest(`${SCOPE}management/?slow=1`));
    await vi.advanceTimersByTimeAsync(3000);
    const slowRes = await slowPromise;
    expect(await slowRes.response?.text()).toBe("<html>MGMT_APP</html>");
  });

  it("lets the browser follow a server redirect instead of serving a cached page", async () => {
    const redirect = { ok: false, status: 0, type: "opaqueredirect" } as Response;
    const sw = loadServiceWorker({
      config: { version: "v1", buildId: "build-1", assets: [] },
      caches: createFakeCaches({
        "tryllestavsprojekt-v1": {
          [`${SCOPE}management/index.html`]: new Response("<html>MGMT_APP</html>"),
        },
      }),
      fetchImpl: vi.fn(async () => redirect),
      scope: SCOPE,
    });

    const result = await sw.dispatchFetch(makeNavRequest(`${SCOPE}management`));
    expect(result.response).toBe(redirect);
  });

  it("matches current-build versioned hunt URLs from cache without serving an old build's hunt after an update", async () => {
    const huntJsonUrl = `${SCOPE}hunts/2026/hunt.json`;
    const huntImageUrl = `${SCOPE}hunts/2026/images/1-garden.svg`;
    const caches = createFakeCaches({
      "tryllestavsprojekt-v1": {
        [huntJsonUrl]: new Response('{"year":2026,"title":"Build 1"}', { status: 200 }),
        [huntImageUrl]: new Response("<svg>build-1</svg>", { status: 200 }),
      },
    });
    const fetchImpl = vi.fn(async (req: Request | FetchRequestLike) => {
      if (req.url.includes("v=build-2")) {
        return new Response('{"year":2026,"title":"Build 2"}', { status: 200 });
      }
      throw new TypeError("offline");
    });

    const sw = loadServiceWorker({
      config: {
        version: "v1",
        buildId: "build-1",
        assets: ["hunts/2026/hunt.json", "hunts/2026/images/1-garden.svg"],
      },
      caches,
      fetchImpl,
      scope: SCOPE,
    });

    const cachedHunt = await sw.dispatchFetch(new Request(`${huntJsonUrl}?v=build-1`));
    expect(await cachedHunt.response?.text()).toBe('{"year":2026,"title":"Build 1"}');
    const cachedImage = await sw.dispatchFetch(new Request(`${huntImageUrl}?v=build-1`));
    expect(await cachedImage.response?.text()).toBe("<svg>build-1</svg>");
    expect(fetchImpl).not.toHaveBeenCalled();

    const updatedHunt = await sw.dispatchFetch(new Request(`${huntJsonUrl}?v=build-2`));
    expect(await updatedHunt.response?.text()).toBe('{"year":2026,"title":"Build 2"}');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(await caches.getEntry("tryllestavsprojekt-v1", huntJsonUrl)?.text()).toBe(
      '{"year":2026,"title":"Build 1"}',
    );
  });
});
