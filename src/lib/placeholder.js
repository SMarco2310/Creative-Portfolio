/**
 * Placeholder colours for gallery cards.
 *
 * The colour is computed ONCE, in the admin, while creating the photo's web
 * versions (see imageVariants.js), and stored with the image in Convex.
 * Visitors never compute it: doing so in the browser means downloading the
 * full photo before the card is even visible, which defeats lazy loading.
 */

export const DEFAULT_PLACEHOLDER = "#ece7df";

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
