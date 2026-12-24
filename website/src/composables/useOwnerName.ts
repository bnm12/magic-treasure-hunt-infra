export const MAX_OWNER_NAME_BYTES = 127;
/** Names shorter than this are far from the limit and need no counter. */
export const COUNTER_FROM_BYTES = 90;

const utf8Encoder = new TextEncoder();

export function ownerNameByteLength(rawName: string): number {
  return utf8Encoder.encode(rawName.trim()).length;
}

export type OwnerNameValidation =
  | { ok: true; trimmed: string; bytes: number }
  | { ok: false; reason: "required" | "too-long"; bytes: number };

export function validateOwnerName(rawName: string): OwnerNameValidation {
  const trimmed = rawName.trim();
  const bytes = utf8Encoder.encode(trimmed).length;
  if (!trimmed) {
    return { ok: false, reason: "required", bytes: 0 };
  }
  if (bytes > MAX_OWNER_NAME_BYTES) {
    return { ok: false, reason: "too-long", bytes };
  }
  return { ok: true, trimmed, bytes };
}

/** The browser loads the script font only once a name uses it. */
export async function loadOwnerNameFont(name: string): Promise<void> {
  if (!("fonts" in document)) return;
  try {
    await document.fonts.load('1rem "Magical"', name);
  } catch {
    // The fallback font still shows the name.
  }
}

export interface OwnerNameFontPreset {
  max: number;
  min: number;
  spacing: string;
}

export function ownerNamePreset(length: number): OwnerNameFontPreset {
  if (length <= 6) {
    return { max: 8, min: 3.2, spacing: "0.01em" };
  }
  if (length <= 10) {
    return { max: 7.5, min: 2.8, spacing: "0.008em" };
  }
  if (length <= 14) {
    return { max: 7, min: 2.4, spacing: "0.004em" };
  }
  if (length <= 18) {
    return { max: 6.5, min: 2.1, spacing: "0em" };
  }

  return { max: 5.8, min: 1.1, spacing: "-0.006em" };
}

/**
 * Scales a known font size once so the measured text fits `availableWidth`,
 * clamped to `[minRem, maxRem]` and floored to 0.01rem to avoid subpixel overflow.
 */
export function computeFittedFontSizeRem(params: {
  measuredSizeRem: number;
  availableWidth: number;
  renderedWidth: number;
  minRem: number;
  maxRem: number;
}): number {
  const { measuredSizeRem, availableWidth, renderedWidth, minRem, maxRem } =
    params;
  if (availableWidth <= 0 || renderedWidth <= 0 || measuredSizeRem <= 0) {
    return minRem;
  }
  const scaled = measuredSizeRem * (availableWidth / renderedWidth);
  const clamped = Math.min(maxRem, Math.max(minRem, scaled));
  return Math.floor(clamped * 100) / 100;
}
