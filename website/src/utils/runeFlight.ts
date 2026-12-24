/** A rune on the scan circle, placed by its centre in viewport pixels. */
export interface CircleRune {
  d: string;
  /** Its place in the word, or `null` for a separating dot. */
  letter: number | null;
  x: number;
  y: number;
  angle: number;
  scale: number;
}

export interface CircleSnapshot {
  x: number;
  y: number;
  size: number;
  wordLength: number;
  runes: CircleRune[];
}

export interface Pose {
  x: number;
  y: number;
  angle: number;
  scale: number;
}

/** From the first rune leaving until it lands, in ms. */
export const FLIGHT_MS = 850;
/** The last letter lands this much later than the first, in ms. */
export const SWEEP_MS = 450;
/** Runes sharing a letter land spread over this long, in ms. */
export const MERGE_MS = 300;

const STEPS = 14;

/** Line width of a rune on the ring and inside its letter, in pixels. */
const RING_STROKE = 1.8;
const LETTER_STROKE = 3;

const ease = (t: number) => (1 - Math.cos(Math.PI * t ** 0.85)) / 2;

export const poseTransform = ({ x, y, angle, scale }: Pose) =>
  `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) rotate(${angle.toFixed(2)}deg) scale(${scale.toFixed(3)}) translate(-4px, -8px)`;

/**
 * Keyframes for a rune that lifts off the ring, swings round the circle's
 * centre and drops upright into its letter.
 */
export function flightKeyframes(
  from: Pose,
  to: Pose,
  centre: { x: number; y: number },
): Keyframe[] {
  const out = { x: from.x - centre.x, y: from.y - centre.y };
  const lift = {
    x: from.x + out.x * 0.12 - out.y * 0.55,
    y: from.y + out.y * 0.12 + out.x * 0.55,
  };
  const approach = {
    x: to.x + (from.x - to.x) * 0.12,
    y: to.y + (from.y - to.y) * 0.12 - 40,
  };
  return Array.from({ length: STEPS + 1 }, (_, i) => {
    const time = i / STEPS;
    const t = ease(time);
    const u = 1 - t;
    const along = (axis: "x" | "y") =>
      u ** 3 * from[axis] +
      3 * u * u * t * lift[axis] +
      3 * u * t * t * approach[axis] +
      t ** 3 * to[axis];
    const scale = from.scale + (to.scale - from.scale) * t ** 2;
    return {
      offset: time,
      transform: poseTransform({
        x: along("x"),
        y: along("y"),
        angle: from.angle + (to.angle - from.angle) * t,
        scale,
      }),
      strokeWidth: `${(RING_STROKE * (1 - t) * from.scale + LETTER_STROKE * t) / scale}px`,
      opacity: time < 0.86 ? 1 : (1 - time) / 0.14,
    };
  });
}

/**
 * Where one of several runes for the same letter lands. The first fills the
 * letter; the rest arrive smaller, spread over its height.
 */
export function sharedLanding(letter: Pose, rank: number): Pose {
  if (rank === 0) return letter;
  const height = letter.scale * 16;
  const spot = ((rank * 0.618) % 1) - 0.5;
  return {
    ...letter,
    x: letter.x + (rank % 2 ? 1 : -1) * height * 0.09,
    y: letter.y + spot * height * 0.6,
    scale: letter.scale * 0.42,
  };
}

/** Ink box of the character at `offset` in `node`, in viewport pixels. */
export function letterPose(node: Text, offset: number): Pose | null {
  const char = String.fromCodePoint(node.data.codePointAt(offset) ?? 32);
  const range = document.createRange();
  range.setStart(node, offset);
  range.setEnd(node, offset + char.length);
  const box = range.getBoundingClientRect();
  const context = document.createElement("canvas").getContext("2d");
  if (!node.parentElement || !context || box.width === 0) return null;

  const style = getComputedStyle(node.parentElement);
  context.font = `${style.fontSize} ${style.fontFamily}`;
  const ink = context.measureText(char);
  const baseline = box.top + ink.fontBoundingBoxAscent;
  const height = ink.actualBoundingBoxAscent + ink.actualBoundingBoxDescent;
  return {
    x:
      box.left +
      (ink.actualBoundingBoxRight - ink.actualBoundingBoxLeft) / 2,
    y: baseline - (ink.actualBoundingBoxAscent - ink.actualBoundingBoxDescent) / 2,
    angle: 0,
    scale: height / 16,
  };
}
