import { WIDE_COLOR, createVariants } from "./imageVariants";

/** POST a blob to a fresh Convex upload URL; returns its storage id. */
export async function uploadBlob(getUploadUrl, blob) {
  const uploadUrl = await getUploadUrl();
  const response = await fetch(uploadUrl, {
    method: "POST",
    headers: { "Content-Type": blob.type || "application/octet-stream" },
    body: blob,
  });
  if (!response.ok) throw new Error(`Upload failed (${response.status} ${response.statusText})`);
  const { storageId } = await response.json();
  return storageId;
}

/**
 * Resize `blob` and upload every variant. Returns the fields that describe
 * them, ready for saveImage / setOptimised. Undefined keys are left out:
 * Convex rejects `undefined` values.
 */
export async function optimiseAndUploadVariants(blob, getUploadUrl) {
  const prepared = await createVariants(blob);

  const variants = [];
  for (const item of prepared.variants) {
    const storageId = await uploadBlob(getUploadUrl, item.blob);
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
