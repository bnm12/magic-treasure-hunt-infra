export function resolveAppUrl(path = ""): string {
  const normalizedPath = path.replace(/^\/+/, "");
  const baseUrl =
    typeof document !== "undefined"
      ? document.baseURI
          .replace(/[?#].*$/, "")
          .replace(/\/(?:management(?:\/(?:index\.html)?)?|index\.html)$/, "/")
      : import.meta.env.BASE_URL;

  return new URL(normalizedPath, baseUrl).toString();
}
