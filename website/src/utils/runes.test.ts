import { describe, expect, it } from "vitest";
import {
  DECORATIVE_LETTERS,
  runeCircle,
  runeLetters,
  runePath,
} from "./runes";

describe("runes", () => {
  it("writes Danish letters and drops what has no rune", () => {
    expect(runeLetters("Søren Å. 7")).toEqual([..."sørenå"]);
  });

  it("falls back to the base letter for accents", () => {
    expect(runeLetters("Zoé Ñ")).toEqual([..."zoen"]);
  });

  it("has a stroke path for every letter it returns", () => {
    for (const letter of runeLetters("abcdefghijklmnopqrstuvwxyzæøå")) {
      expect(runePath(letter)).toMatch(/^M/);
    }
    for (const letter of DECORATIVE_LETTERS) expect(runePath(letter)).toBeTruthy();
  });

  it("repeats whole names around the circle", () => {
    const slots = runeCircle("Bo", "x", 24, 40);
    expect(slots).toHaveLength(24);
    expect(slots.slice(0, 6)).toEqual(["b", "o", null, "b", "o", null]);
  });

  it("caps very long names and never overfills the circle", () => {
    for (const length of [1, 12, 23, 39, 127]) {
      const slots = runeCircle("a".repeat(length), "x", 24, 40);
      expect(slots.length).toBeLessThanOrEqual(40);
      expect(slots.at(-1)).toBeNull();
    }
  });

  it("uses the fallback for names in other scripts", () => {
    expect(runeCircle("明", "tryllestav", 24, 40)[0]).toBe("t");
  });
});
