import type { Doc } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";

/**
 * The shape every public query returns for a photo: URLs resolved, optional
 * fields normalised to null. One definition, so the home page, category pages
 * and category covers can never drift apart.
 */
export async function toPublicImage(ctx: QueryCtx, img: Doc<"images">) {
  return {
    _id: img._id,
    fileName: img.fileName,
    starred: img.starred,
    sortOrder: img.sortOrder,
    uploadedAt: img.uploadedAt,
    placeholder: img.placeholder ?? null,
    width: img.width ?? null,
    height: img.height ?? null,
    variantColorSpace: img.variantColorSpace ?? null,
    url: await ctx.storage.getUrl(img.storageId),
    variants: await Promise.all(
      (img.variants ?? []).map(async (item) => ({
        width: item.width,
        height: item.height,
        url: await ctx.storage.getUrl(item.storageId),
      })),
    ),
  };
}
