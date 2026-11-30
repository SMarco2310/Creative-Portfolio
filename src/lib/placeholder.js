/**
 * Placeholder colours for gallery cards.
 *
 * The colour is computed ONCE, in the admin, at upload time, and stored with
 * the image in Convex. Visitors never compute it: doing so in the browser
 * means downloading the full photo before the card is even visible, which
 * defeats `loading="lazy"`.
 */

export const DEFAULT_PLACEHOLDER = "#ece7df";

const SAMPLE_SIZE = 24;
const PALE_MIX = 0.78;

function toPaleRgb(red, green, blue) {
  const pale = (channel) => Math.round(channel + (255 - channel) * PALE_MIX);
  return `rgb(${pale(red)}, ${pale(green)}, ${pale(blue)})`;
}

/** Pure: pixel data in, pale dominant colour out (or null if nothing opaque). */
export function dominantColorFromPixels(data) {
  const buckets = new Map();

  for (let index = 0; index < data.length; index += 4) {
    if (data[index + 3] < 128) continue;

    const red = data[index];
    const green = data[index + 1];
    const blue = data[index + 2];

    // Coarse buckets reduce colour noise before counting dominant tones.
    const key = `${Math.round(red / 32)},${Math.round(green / 32)},${Math.round(blue / 32)}`;
    const bucket = buckets.get(key) ?? { count: 0, red: 0, green: 0, blue: 0 };
    bucket.count += 1;
    bucket.red += red;
    bucket.green += green;
    bucket.blue += blue;
    buckets.set(key, bucket);
  }

  let dominant = null;
  for (const bucket of buckets.values()) {
    if (!dominant || bucket.count > dominant.count) dominant = bucket;
  }
  if (!dominant) return null;

  return toPaleRgb(
    dominant.red / dominant.count,
    dominant.green / dominant.count,
    dominant.blue / dominant.count,
  );
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = "async";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Could not decode image"));
    image.src = url;
  });
}

/**
 * Compute the placeholder from a local Blob/File. A blob: URL is same-origin,
 * so the canvas is never "tainted" and getImageData is allowed.
 */
export async function placeholderFromBlob(blob) {
  const objectUrl = URL.createObjectURL(blob);
  try {
    const image = await loadImage(objectUrl);
    const canvas = document.createElement("canvas");
    canvas.width = SAMPLE_SIZE;
    canvas.height = SAMPLE_SIZE;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return null;

    context.drawImage(image, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
    return dominantColorFromPixels(context.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE).data);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/** For images uploaded before colours were stored: fetch once, then compute. */
export async function placeholderFromUrl(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Fetch failed (${response.status})`);
  return placeholderFromBlob(await response.blob());
}
