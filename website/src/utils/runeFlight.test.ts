import { describe, expect, it } from "vitest";
import { flightKeyframes, poseTransform, sharedLanding } from "./runeFlight";

const from = { x: 200, y: 20, angle: 170, scale: 1 };
const to = { x: 80, y: 120, angle: 0, scale: 5 };

describe("runeFlight", () => {
  it("starts where the rune sat and ends upright in its letter", () => {
    const frames = flightKeyframes(from, to, { x: 200, y: 200 });
    expect(frames[0]).toMatchObject({
      offset: 0,
      opacity: 1,
      transform: poseTransform(from),
    });
    expect(frames.at(-1)).toMatchObject({
      offset: 1,
      opacity: 0,
      transform: poseTransform(to),
    });
  });

  it("keeps runes that share a letter inside it", () => {
    expect(sharedLanding(to, 0)).toEqual(to);
    const half = (to.scale * 16) / 2;
    for (let rank = 1; rank < 20; rank++) {
      const landing = sharedLanding(to, rank);
      const reach = Math.abs(landing.y - to.y) + (landing.scale * 16) / 2;
      expect(reach).toBeLessThanOrEqual(half * 1.05);
    }
  });
});
