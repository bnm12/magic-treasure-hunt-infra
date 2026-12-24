import { describe, expect, it } from "vitest";
import {
  DECORATIVE_LETTERS,
  runeCircle,
  runeLandings,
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

  it("sends each rune to its own letter", () => {
    expect(runeLandings("Bo", 2)).toEqual([0, 1]);
    expect(runeLandings("Anne-Sofie 7", 9)).toEqual([0, 1, 2, 3, 5, 6, 7, 8, 9]);
  });

  it("agrees with runeLetters on how many runes a name has", () => {
    for (const name of ["Zoé", "Zoe\u0301", "A\u030Ase", "Søren Å. 7", "Łukasz"]) {
      expect(runeLandings(name, 99)).toHaveLength(runeLetters(name).length);
    }
  });

  it("spreads borrowed runes over a name in another script", () => {
    expect(runeLandings("小 明", 6)).toEqual([0, 0, 0, 2, 2, 2]);
    expect(runeLandings("😀", 3)).toEqual([0, 0, 0]);
    expect(runeLandings(" ", 3)).toEqual([]);
  });

  it("uses the fallback for names in other scripts", () => {
    expect(runeCircle("明", "tryllestav", 24, 40)[0]).toBe("t");
  });
});
