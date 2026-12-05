import { WIDE_COLOR, createVariants } from "./imageVariants";

// Generous on purpose: originals can be ~100 MB, which on a slow connection
// is legitimately minutes of transfer. These exist so a STUCK request fails
// with a clear message instead of silently stalling the whole batch.
const ORIGINAL_TRANSFER_MS = 10 * 60 * 1000;
const VARIANT_UPLOAD_MS = 2 * 60 * 1000;

function describeDuration(ms) {
  return ms >= 60_000 ? `${Math.round(ms / 60_000)} min` : `${Math.round(ms / 1000)} s`;
}

/** fetch() that gives up after `ms`, saying which step timed out. */
async function fetchWithTimeout(url, init, ms, step) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    // Reading the body is part of the transfer, so it stays under the timer.
    const body = await response.blob();
    return { response, body };
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error(`Timed out while ${step} (waited ${describeDuration(ms)}).`);
    }
    throw new Error(`Network error while ${step}: ${error.message}`);
  } finally {
    clearTimeout(timer);
  }
}

/** POST a blob to a fresh Convex upload URL; returns its storage id. */
export async function uploadBlob(getUploadUrl, blob, { timeoutMs = ORIGINAL_TRANSFER_MS } = {}) {
  const uploadUrl = await getUploadUrl();
  const { response, body } = await fetchWithTimeout(
    uploadUrl,
    {
      method: "POST",
      headers: { "Content-Type": blob.type || "application/octet-stream" },
      body: blob,
    },
    timeoutMs,
    "uploading",
  );
  if (!response.ok) throw new Error(`Upload failed (${response.status} ${response.statusText})`);
  const { storageId } = JSON.parse(await body.text());
  return storageId;
}

/** Download a stored original so it can be (re)optimised. */
export async function downloadOriginal(url) {
  const { response, body } = await fetchWithTimeout(
    url,
    {},
    ORIGINAL_TRANSFER_MS,
    "downloading the original",
  );
  if (!response.ok) throw new Error(`Could not download the original (${response.status}).`);
  return body;
}

/**
 * Resize `blob` and upload every variant. Returns the fields that describe
 * them, ready for saveImage / setOptimised. Undefined keys are left out:
 * Convex rejects `undefined` values.
 */
export async function optimiseAndUploadVariants(blob, getUploadUrl, { onStep } = {}) {
  const prepared = await createVariants(blob, { onStep });

  onStep?.("uploading");
  const variants = [];
  for (const item of prepared.variants) {
    const storageId = await uploadBlob(getUploadUrl, item.blob, { timeoutMs: VARIANT_UPLOAD_MS });
    variants.push({ storageId, width: item.width, height: item.height });
  }

  return {
    width: prepared.width,
    height: prepared.height,
    variants,
    variantColorSpace: prepared.colorSpace,
    ...(prepared.placeholder ? { placeholder: prepared.placeholder } : {}),
  };
}

/**
 * A photo needs (re)optimising if it has no variants yet, or if they were
 * made in standard colour and this browser can now do wide colour.
 */
export function needsOptimising(image, canDoWideColor) {
  if (!image.url) return false;
  if (!image.variants?.length) return true;
  return canDoWideColor && image.variantColorSpace !== WIDE_COLOR;
}

/** Smallest variant for thumbnails, falling back to the original. */
export function thumbnailUrl(image) {
  return image.variants?.[0]?.url ?? image.url;
}
