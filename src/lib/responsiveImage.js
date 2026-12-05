/**
 * Builds `srcset` / `sizes` so the browser downloads the smallest version
 * that is still sharp for the visitor's screen.
 *
 * `srcset` lists the versions and their real widths. `sizes` says how wide
 * the image will be DRAWN, in CSS pixels; the browser multiplies by the
 * screen's pixel density and picks the first version at least that wide.
 * Keep `sizes` in sync with styles.css, or browsers over- or under-fetch.
 */

/** Gallery: two columns above 1024px (`.portfolio-masonry`), one below. */
export const GALLERY_SIZES = "(max-width: 1024px) 100vw, 50vw";

export function srcSetOf(variants) {
  if (!variants?.length) return undefined;
  return variants.map((item) => `${item.url} ${item.width}w`).join(", ");
}

/**
 * Lightbox: the photo is limited by width AND height (`.lightbox-panel img`),
 * so a portrait is drawn much narrower than a landscape on the same screen.
 * The stored aspect ratio lets the browser account for that.
 */
export function lightboxSizes(width, height) {
  if (!width || !height) return "100vw";
  const aspect = (width / height).toFixed(4);
  return [
    `(max-width: 640px) min(calc(100vw - 2rem), calc((100vh - 2rem) * ${aspect}))`,
    `min(68vw, 920px, calc((100vh - 4rem) * ${aspect}))`,
  ].join(", ");
}

/**
 * Shape a Convex image row for display. Photos not optimised yet have no
 * variants and keep using the original, so nothing breaks mid-migration.
 */
export function toDisplayImage(row) {
  const variants = (row.variants ?? []).filter((item) => item.url);
  const largest = variants.at(-1);
  return {
    // Fallback for the rare browser that ignores srcset: a mid-size version.
    src: variants[1]?.url ?? largest?.url ?? row.url,
    srcSet: srcSetOf(variants),
    width: row.width ?? largest?.width ?? null,
    height: row.height ?? largest?.height ?? null,
    originalUrl: row.url,
  };
}

/** Category covers: 1 column on phones, 2 on tablets, 3 on desktop (.category-grid). */
export const CATEGORY_COVER_SIZES = "(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw";
