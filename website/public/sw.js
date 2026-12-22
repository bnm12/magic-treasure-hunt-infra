const PRECACHE_CONFIG = /* __PRECACHE_CONFIG_START__ */ {
  version: "dev",
  buildId: "dev",
  assets: [],
} /* __PRECACHE_CONFIG_END__ */;

const OWNED_CACHE_PREFIXES = [
  "tryllestavsprojekt-",
  "tryllestav-management-",
];
const NAVIGATE_TIMEOUT_MS = 3000;

function isOwnedCache(cacheName) {
  return OWNED_CACHE_PREFIXES.some((prefix) => cacheName.startsWith(prefix));
}

function getCacheName(version) {
  return `tryllestavsprojekt-${version}`;
}

function isCacheableResponse(response) {
  return Boolean(
    response &&
      response.ok &&
      response.type !== "opaque" &&
      response.type !== "opaqueredirect" &&
      response.type !== "error",
  );
}

function fetchWithTimeout(fetchFn, request, timeoutMs) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error("Navigation network timeout"));
    }, timeoutMs);

    Promise.resolve()
      .then(() => fetchFn(request))
      .then(
        (response) => {
          clearTimeout(timer);
          resolve(response);
        },
        (error) => {
          clearTimeout(timer);
          reject(error);
        },
      );
  });
}

function createServiceWorkerRuntime(config, env) {
  const cacheName = getCacheName(config.version);
  const scopeUrl = new URL("./", env.scope);
  const mainIndexUrl = new URL("index.html", scopeUrl).toString();
  const managementIndexUrl = new URL("management/index.html", scopeUrl).toString();
  const timeoutMs = env.navigateTimeoutMs ?? NAVIGATE_TIMEOUT_MS;
  const fetchFn = env.fetch;
  const cachesApi = env.caches;

  function resolveNavigationFallbackUrl(url) {
    const relativePath = url.pathname.slice(scopeUrl.pathname.length);
    if (relativePath === "management" || relativePath.startsWith("management/")) {
      return managementIndexUrl;
    }
    return mainIndexUrl;
  }

  async function install() {
    const cache = await cachesApi.open(cacheName);
    try {
      await Promise.all(
        config.assets.map(async (assetPath) => {
          const assetUrl = new URL(assetPath, scopeUrl).toString();
          // Bypass HTTP caches so a new version never precaches stale unhashed files like hunt.json.
          const response = await fetchFn(new Request(assetUrl, { cache: "reload" }));
          if (!isCacheableResponse(response)) {
            throw new Error(`Precache failed for ${assetPath}: HTTP ${response?.status ?? "error"}`);
          }
          await cache.put(assetUrl, response);
        }),
      );
    } catch (error) {
      await cachesApi.delete(cacheName);
      throw error;
    }
  }

  async function activate() {
    const keys = await cachesApi.keys();
    await Promise.all(
      keys
        .filter((key) => key !== cacheName && isOwnedCache(key))
        .map((key) => cachesApi.delete(key)),
    );
  }

  async function cachedPageFor(url) {
    // Relative asset URLs only resolve with the trailing slash.
    if (url.pathname === `${scopeUrl.pathname}management`) {
      return Response.redirect(new URL("management/", scopeUrl).toString());
    }
    const cache = await cachesApi.open(cacheName);
    return cache.match(resolveNavigationFallbackUrl(url));
  }

  async function handleNavigation(request, url) {
    let networkResponse;
    try {
      networkResponse = await fetchWithTimeout(fetchFn, request, timeoutMs);
    } catch {
      const cachedPage = await cachedPageFor(url);
      if (cachedPage) return cachedPage;
      throw new Error(`No cached page available for ${url.pathname}`);
    }
    // The browser follows redirects itself, such as /management to /management/.
    if (networkResponse.ok || networkResponse.type === "opaqueredirect") {
      return networkResponse;
    }
    return (await cachedPageFor(url)) ?? networkResponse;
  }

  async function handleAsset(request, url, waitUntil) {
    const lookupUrl = new URL(url.href);
    const requestedVersion = lookupUrl.searchParams.get("v");

    if (requestedVersion !== null) {
      // Never satisfy a different build's versioned hunt/image request from this worker's cache.
      if (requestedVersion !== config.buildId) {
        return fetchFn(request);
      }
      lookupUrl.searchParams.delete("v");
    }

    const cache = await cachesApi.open(cacheName);
    const lookupKey = lookupUrl.toString();
    const cachedResponse = await cache.match(lookupKey);
    if (cachedResponse) {
      return cachedResponse;
    }

    const networkResponse = await fetchFn(request);
    if (isCacheableResponse(networkResponse)) {
      waitUntil(cache.put(lookupKey, networkResponse.clone()));
    }
    return networkResponse;
  }

  function handleFetch(request, { waitUntil = () => {} } = {}) {
    if (request.method !== "GET") {
      return null;
    }

    const url = new URL(request.url);
    if (url.origin !== scopeUrl.origin || !url.pathname.startsWith(scopeUrl.pathname)) {
      return null;
    }

    if (request.mode === "navigate") {
      return handleNavigation(request, url);
    }

    return handleAsset(request, url, waitUntil);
  }

  return {
    cacheName,
    install,
    activate,
    handleFetch,
  };
}

if (
  typeof self !== "undefined" &&
  typeof self.addEventListener === "function" &&
  "registration" in self &&
  self.registration
) {
  const runtime = createServiceWorkerRuntime(PRECACHE_CONFIG, {
    scope: self.registration.scope,
    caches: self.caches,
    fetch: self.fetch.bind(self),
  });

  self.addEventListener("install", (event) => {
    event.waitUntil(runtime.install());
  });

  self.addEventListener("activate", (event) => {
    event.waitUntil(runtime.activate());
  });

  self.addEventListener("fetch", (event) => {
    const responsePromise = runtime.handleFetch(event.request, {
      waitUntil: (promise) => event.waitUntil(promise),
    });
    if (responsePromise) {
      event.respondWith(responsePromise);
    }
  });
}
