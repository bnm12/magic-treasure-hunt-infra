import { afterEach, describe, expect, it } from "vitest";
import { resolveAppUrl } from "./appUrl";

const originalDocument = globalThis.document;

function stubBaseUri(baseURI: string) {
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: { baseURI },
  });
}

afterEach(() => {
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: originalDocument,
  });
});

describe("resolveAppUrl", () => {
  it("resolves site-root assets from root, subpath, and management entry URLs", () => {
    const cases = [
      ["https://example.github.io/magic-hunt/", "https://example.github.io/magic-hunt/sw.js"],
      ["https://example.github.io/magic-hunt/index.html", "https://example.github.io/magic-hunt/sw.js"],
      ["https://example.github.io/magic-hunt/management/", "https://example.github.io/magic-hunt/sw.js"],
      ["https://example.github.io/magic-hunt/management/index.html", "https://example.github.io/magic-hunt/sw.js"],
      ["https://example.github.io/magic-hunt/management", "https://example.github.io/magic-hunt/sw.js"],
      ["https://example.test/management/?tab=repair", "https://example.test/sw.js"],
    ] as const;

    for (const [baseUri, expected] of cases) {
      stubBaseUri(baseUri);
      expect(resolveAppUrl("sw.js")).toBe(expected);
    }
  });
});
