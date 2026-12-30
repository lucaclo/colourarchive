/**
 * Which photo goes on each page, in reading order, when a zine is filled from a list
 * (By shoot's "Zine from this", /book/zine?ids=…). The list is spread across every
 * page in its order, as "Fill from book" spreads the book, so a long shoot gives a
 * sample of all of it. A list shorter than the zine fills its first pages, each photo
 * once: a zine never shows one photo twice.
 */
export function spreadAcross<T>(items: readonly T[], pages: number): (T | undefined)[] {
  return Array.from({ length: pages }, (_, i) =>
    items.length >= pages ? items[Math.floor((i * items.length) / pages)] : items[i]);
}
