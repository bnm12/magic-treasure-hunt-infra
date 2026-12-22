import { ref } from "vue";
import type { Ref } from "vue";

/** Opens the page named in the query string, such as `?toybox`, or the first. */
export function useRouter<Page extends string>(
  pages: readonly [Page, ...Page[]],
): { currentPage: Ref<Page> } {
  const params = new URLSearchParams(window.location.search);
  const initialPage = pages.find((page) => params.has(page)) ?? pages[0];
  return { currentPage: ref(initialPage) as Ref<Page> };
}
