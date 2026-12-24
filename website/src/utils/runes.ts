/**
 * A small rune alphabet drawn as strokes, so it looks the same on every device.
 *
 * Shapes follow elder and medieval runes. S, T, O and Z use medieval or
 * plain forms on purpose: the elder forms have far-right associations.
 * Each path sits in an 8 by 16 box.
 */
const RUNE_PATHS: Record<string, string> = {
  a: "M1 16V0L7 4M1 5L7 9",
  b: "M1 16V0L7 4L1 8L7 12L1 16",
  c: "M7 2L1 8L7 14",
  d: "M1 16V0L7 16V0L1 16",
  e: "M1 16V0L4 5L7 0V16",
  f: "M1 16V0M1 6L7 1M1 11L7 6",
  g: "M0 2L8 14M8 2L0 14",
  h: "M1 0V16M7 0V16M1 6L7 10",
  i: "M4 0V16",
  j: "M4 1L1 5L4 9M4 7L7 11L4 15",
  k: "M1 16V0M1 9L7 3",
  l: "M2 16V0L7 5",
  m: "M1 16V0L7 6M7 16V0L1 6",
  n: "M4 0V16M1 6L7 10",
  o: "M5 16V0M5 3L1 6M5 8L1 11",
  p: "M1 0V16M1 0L4 4L7 1M1 16L4 12L7 15",
  q: "M1 16V0M1 9L7 3M6 12V13",
  r: "M1 16V0L7 4L1 8L7 16",
  s: "M1 0L7 8L1 16",
  t: "M5 16V0L1 4",
  u: "M1 16V0L7 6V16",
  v: "M1 16V0M1 6L7 1M1 11L7 6M6 12V13",
  w: "M1 16V0L7 4L1 8",
  x: "M1 0V16M7 0V16M1 12L7 4",
  y: "M1 16V0L7 6V16M4 11V13",
  z: "M1 0L7 8L1 16M2 8V9",
  æ: "M4 0V16M1 10L7 6",
  ø: "M4 0V16M1 4L7 7M1 9L7 12",
  å: "M1 16V0L7 4M1 5L7 9M5 13V14",
};

/** Letters whose runes read well alone, for loose decoration. */
export const DECORATIVE_LETTERS = [..."abdefghjklmnpruwæ"] as const;

const LETTER_ALIASES: Record<string, string> = { ä: "æ", ö: "ø", ß: "s", ð: "d", þ: "t", ł: "l" };

/** The letters of `text` that can be written in runes, in order. */
export function runeLetters(text: string): string[] {
  return [...text.normalize("NFC").toLowerCase()].flatMap((char) => {
    const letter = LETTER_ALIASES[char] ?? char;
    if (RUNE_PATHS[letter]) return [letter];
    const base = letter.normalize("NFD")[0];
    return RUNE_PATHS[base] ? [base] : [];
  });
}

/**
 * Where each of `runeCount` runes belongs in `text`, as string offsets.
 *
 * Runes written from the text land on their own letters. When the runes come
 * from another word, because no letter of the text has a rune, they are spread
 * evenly over it.
 */
export function runeLandings(text: string, runeCount: number): number[] {
  const visible: number[] = [];
  const written: number[] = [];
  let offset = 0;
  for (const char of text) {
    if (/[^\s\p{M}]/u.test(char)) visible.push(offset);
    if (runeLetters(char).length > 0) written.push(offset);
    offset += char.length;
  }
  if (written.length > 0) return written.slice(0, runeCount);
  if (visible.length === 0) return [];
  return Array.from(
    { length: runeCount },
    (_, i) => visible[Math.floor((i / runeCount) * visible.length)],
  );
}

export function runePath(letter: string): string {
  return RUNE_PATHS[letter] ?? "";
}

/**
 * Letters for a full circle: the word repeated whole, each copy followed by
 * `null` for a separating dot. Falls back when the word has no usable letters.
 */
export function runeCircle(
  word: string,
  fallback: string,
  minSlots: number,
  maxSlots: number,
): (string | null)[] {
  const own = runeLetters(word);
  const letters = (own.length > 0 ? own : runeLetters(fallback)).slice(
    0,
    maxSlots - 1,
  );
  const unit = [...letters, null];
  const copies = Math.max(
    1,
    Math.min(
      Math.ceil(minSlots / unit.length),
      Math.floor(maxSlots / unit.length),
    ),
  );
  return Array.from({ length: copies }, () => unit).flat();
}
