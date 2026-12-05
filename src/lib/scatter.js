/**
 * Layout for the "scattered prints" collage on /categories.
 *
 * Everything is derived from the photo ids, never Math.random(): the same
 * photos always land in the same places with the same tilt, so the collage
 * looks composed rather than reshuffled on every visit. Pure functions, no
 * DOM, so they're easy to reason about and test.
 */

/** Small, stable hash of a string -> [0, 1). */
export function unitHash(text, salt = 0) {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10_000) / 10_000;
}

/** Map [0, 1) to [min, max). */
const between = (t, min, max) => min + t * (max - min);

/**
 * Aspect ratio for a print, clamped so a panorama or a very tall crop can't
 * dominate the collage. Unknown sizes (photos not optimised yet) use 4:5.
 */
export function printAspect(width, height) {
  if (!width || !height) return 0.8;
  return Math.min(Math.max(width / height, 0.62), 1.6);
}

/**
 * Where each print sits, as percentages of its panel plus a size and tilt.
 *
 * Wide screens: prints are spread left to right, alternating above and below
 * the giant word (as in a scattered contact sheet). Narrow screens: they zig-
 * zag down the panel instead, since there's no room side by side.
 *
 * @param {string[]} ids      photo (or category) ids, in display order
 * @param {"wide"|"narrow"} mode
 * @returns {{x:number, y:number, size:number, tilt:number, depth:number, z:number}[]}
 *   x/y: centre of the print in % of the panel; size: area scale (unitless,
 *   multiplied by a CSS unit); tilt: degrees; depth: parallax strength.
 */
/** Narrow screens: prints step down by this much (in vw), from this offset. */
const NARROW_STEP_VW = 27;
const NARROW_FIRST_VW = 24;

/** Height (in vw) of the narrow-screen print field for `count` prints. */
export function narrowFieldHeight(count) {
  return NARROW_FIRST_VW * 2 + Math.max(count - 1, 0) * NARROW_STEP_VW;
}

export function scatterLayout(ids, mode = "wide") {
  const count = ids.length;
  const fieldVw = narrowFieldHeight(count);
  return ids.map((id, index) => {
    const r = (salt) => unitHash(id, salt);
    const t = count === 1 ? 0.5 : index / (count - 1);

    const x =
      mode === "wide"
        ? between(t, 13, 85) + between(r(1), -2, 2)
        : (index % 2 === 0 ? 32 : 68) + between(r(1), -6, 6);
    const y =
      mode === "wide"
        ? (index % 2 === 0 ? 29 : 69) + between(r(2), -5, 5)
        : ((NARROW_FIRST_VW + index * NARROW_STEP_VW + between(r(2), -2, 2)) / fieldVw) * 100;

    return {
      x,
      y,
      size: between(r(3), 0.85, 1.15),
      tilt: between(r(4), -7, 7),
      depth: between(r(5), 0.5, 1.4) * (index % 2 === 0 ? 1 : -1),
      z: 1 + Math.floor(r(6) * count),
    };
  });
}

/**
 * Font size for the giant word so it spans roughly the panel width without
 * spilling off it: long names get smaller type, short ones are capped by
 * the screen height.
 */
export function giantWordSize(word, mode = "wide") {
  const length = Math.max(word.length, 3);
  // Cormorant's average glyph is ~0.45em wide; aim for ~92% of the width.
  const byWidth = (92 / (length * 0.45)).toFixed(2);
  return mode === "wide" ? `min(34vh, ${byWidth}vw)` : `min(30vw, ${byWidth}vw)`;
}
