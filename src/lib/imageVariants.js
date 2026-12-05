/**
 * Turns one uploaded photo into web-sized versions ("variants").
 *
 * Visitors download a variant that fits their screen; the untouched original
 * is kept for "View full resolution" only.
 *
 * Colour: canvases default to sRGB, which visibly dulls wide-gamut (Display
 * P3) photos. Where the browser supports it (Chrome, Edge, Safari) every
 * canvas here is created in Display P3, and the encoded files carry that
 * colour profile. Firefox cannot do this; its variants are made in sRGB and
 * flagged so they can be redone later from a wide-colour browser.
 */

import { dominantColorFromPixels } from "./placeholder";

/**
 * Long-edge sizes generated for each photo, in real pixels. Long edge, not
 * width: a portrait sized by width would get a 2560x3840 "large" version,
 * far more than any screen shows, since portraits are limited by height.
 */
// 1920 closes the gap browsers hit most: a phone at 3x needs ~1120px for a
// full-width portrait, and a 2x laptop ~1420px for a half-width landscape.
// Without it both rounded up to the 2560 file.
export const VARIANT_LONG_EDGES = [640, 1280, 1920, 2560];

const QUALITY = 0.85;
const PLACEHOLDER_SAMPLE = 24;

export const WIDE_COLOR = "display-p3";
export const STANDARD_COLOR = "srgb";

export function supportsWideColor() {
  try {
    const context = document.createElement("canvas").getContext("2d", { colorSpace: WIDE_COLOR });
    return context?.getContextAttributes?.().colorSpace === WIDE_COLOR;
  } catch {
    return false;
  }
}

/** Which long edges to produce: never upscale, and always keep the best we can. */
export function planLongEdges(originalLongEdge, edges = VARIANT_LONG_EDGES) {
  const planned = edges.filter((edge) => edge < originalLongEdge);
  const largest = edges[edges.length - 1];
  // A photo smaller than the largest variant still gets a full-size copy, so
  // the lightbox shows every pixel the original has.
  if (originalLongEdge < largest) planned.push(originalLongEdge);
  return [...new Set(planned)].sort((a, b) => a - b);
}

function createCanvas(width, height, colorSpace) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { colorSpace });
  if (!context) throw new Error("This browser could not create a drawing canvas.");
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  return { canvas, context };
}

/**
 * Let the browser breathe between heavy canvas steps. Without this, resizing a
 * very large photo blocks the page long enough for Chrome to show "Page
 * unresponsive". setTimeout is avoided because Chrome slows timers to ~1/s in
 * background tabs; scheduler.yield / MessageChannel are not throttled that way.
 */
function yieldToBrowser() {
  if (globalThis.scheduler?.yield) return globalThis.scheduler.yield();
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => resolve();
    channel.port2.postMessage(null);
  });
}

/**
 * Free a canvas's pixel memory now instead of whenever garbage collection runs.
 * A 10000x7000 photo's first halving step alone is ~140 MB; across a batch of
 * large photos, waiting for GC is how a tab runs out of memory.
 */
function release(canvas) {
  if (canvas instanceof HTMLCanvasElement) {
    canvas.width = 0;
    canvas.height = 0;
  }
}

/**
 * Shrink in halving steps, then one final step. A single 6000px -> 640px draw
 * skips most source pixels and produces jagged edges and moiré; halving keeps
 * fine detail (hair, fabric, foliage) clean.
 */
async function downscale(source, sourceWidth, sourceHeight, targetWidth, targetHeight, colorSpace) {
  let current = source;
  let width = sourceWidth;
  let height = sourceHeight;

  while (width / 2 >= targetWidth) {
    const nextWidth = Math.round(width / 2);
    const nextHeight = Math.round(height / 2);
    const { canvas, context } = createCanvas(nextWidth, nextHeight, colorSpace);
    context.drawImage(current, 0, 0, nextWidth, nextHeight);
    if (current !== source) release(current);
    current = canvas;
    width = nextWidth;
    height = nextHeight;
    await yieldToBrowser();
  }

  if (width === targetWidth && height === targetHeight && current !== source) return current;

  const { canvas, context } = createCanvas(targetWidth, targetHeight, colorSpace);
  context.drawImage(current, 0, 0, targetWidth, targetHeight);
  if (current !== source) release(current);
  await yieldToBrowser();
  return canvas;
}

async function encode(canvas) {
  const toBlob = (type) => new Promise((resolve) => canvas.toBlob(resolve, type, QUALITY));
  const webp = await toBlob("image/webp");
  if (webp && webp.type === "image/webp") return webp;
  // Browsers without a WebP encoder silently return PNG; JPEG is far smaller.
  const jpeg = await toBlob("image/jpeg");
  if (!jpeg) throw new Error("This browser could not encode the image.");
  return jpeg;
}

function placeholderFromCanvas(canvas) {
  const { context } = createCanvas(PLACEHOLDER_SAMPLE, PLACEHOLDER_SAMPLE, STANDARD_COLOR);
  context.drawImage(canvas, 0, 0, PLACEHOLDER_SAMPLE, PLACEHOLDER_SAMPLE);
  return dominantColorFromPixels(
    context.getImageData(0, 0, PLACEHOLDER_SAMPLE, PLACEHOLDER_SAMPLE).data,
  );
}

async function decode(blob) {
  try {
    // Respect the camera's EXIF rotation so portraits are not sideways.
    return await createImageBitmap(blob, { imageOrientation: "from-image" });
  } catch {
    try {
      return await createImageBitmap(blob);
    } catch {
      throw new Error(
        "This browser can't read this file. If it is an iPhone HEIC photo, export it as JPEG first.",
      );
    }
  }
}

/**
 * @returns {Promise<{
 *   width: number, height: number, colorSpace: string, placeholder: string | null,
 *   variants: { width: number, height: number, blob: Blob }[]
 * }>}
 */
export async function createVariants(blob, { onStep } = {}) {
  const colorSpace = supportsWideColor() ? WIDE_COLOR : STANDARD_COLOR;
  onStep?.("decoding");
  const bitmap = await decode(blob);
  onStep?.("resizing");

  try {
    const { width, height } = bitmap;
    const variants = [];

    // Largest first, each made from the previous one: 2560 -> 1280 -> 640 is
    // much cheaper than decoding the full-size original three times.
    let source = bitmap;
    let sourceWidth = width;
    let sourceHeight = height;
    let smallest = null;

    const longEdge = Math.max(width, height);
    for (const edge of planLongEdges(longEdge).reverse()) {
      // Size both sides from the ORIGINAL, so the long edge lands exactly on
      // `edge` instead of drifting by a pixel through chained rounding.
      const scale = edge / longEdge;
      const targetWidth = Math.max(1, Math.round(width * scale));
      const targetHeight = Math.max(1, Math.round(height * scale));
      const canvas = await downscale(
        source,
        sourceWidth,
        sourceHeight,
        targetWidth,
        targetHeight,
        colorSpace,
      );
      variants.unshift({ width: canvas.width, height: canvas.height, blob: await encode(canvas) });
      // The previous (larger) variant has been encoded and used as a source;
      // its pixels are no longer needed.
      if (source !== bitmap) release(source);
      source = canvas;
      sourceWidth = canvas.width;
      sourceHeight = canvas.height;
      smallest = canvas;
    }

    const placeholder = smallest ? placeholderFromCanvas(smallest) : null;
    release(smallest);
    return { width, height, colorSpace, placeholder, variants };
  } finally {
    bitmap.close();
  }
}
