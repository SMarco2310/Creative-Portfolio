import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireToken } from "./auth";
import { variant } from "./schema";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";

const MAX_VARIANTS = 6;

const optimisedFields = {
  width: v.number(),
  height: v.number(),
  variants: v.array(variant),
  variantColorSpace: v.string(),
  placeholder: v.optional(v.string()),
};

function assertVariants(variants: { width: number }[]) {
  if (variants.length === 0 || variants.length > MAX_VARIANTS) {
    throw new Error(`Expected 1-${MAX_VARIANTS} variants, got ${variants.length}`);
  }
}

/** Every storage file belonging to an image: the original plus its variants. */
function storageIdsOf(image: Doc<"images">): Id<"_storage">[] {
  return [image.storageId, ...(image.variants ?? []).map((item) => item.storageId)];
}

async function deleteFiles(ctx: MutationCtx, ids: Id<"_storage">[]) {
  for (const id of ids) {
    await ctx.storage.delete(id);
  }
}

/** Public: list all images sorted by sortOrder. */
export const listImages = query({
  args: {},
  handler: async (ctx) => {
    const images = await ctx.db
      .query("images")
      .withIndex("by_sort_order")
      .order("asc")
      .collect();

    return Promise.all(
      images.map(async (img) => ({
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
      }))
    );
  },
});

/** Protected: get a short-lived URL to upload a file directly to Convex storage. */
export const generateUploadUrl = mutation({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    await requireToken(ctx, token);
    return await ctx.storage.generateUploadUrl();
  },
});

/** Protected: save image metadata after a successful upload. */
export const saveImage = mutation({
  args: {
    storageId: v.id("_storage"),
    fileName: v.string(),
    placeholder: v.optional(v.string()),
    width: v.optional(v.number()),
    height: v.optional(v.number()),
    variants: v.optional(v.array(variant)),
    variantColorSpace: v.optional(v.string()),
    token: v.string(),
  },
  handler: async (ctx, { token, ...image }) => {
    await requireToken(ctx, token);
    if (image.variants) assertVariants(image.variants);

    // New images go to the front (sortOrder 0), push existing ones down.
    const all = await ctx.db.query("images").collect();
    for (const img of all) {
      await ctx.db.patch(img._id, { sortOrder: img.sortOrder + 1 });
    }

    await ctx.db.insert("images", {
      ...image,
      starred: false,
      sortOrder: 0,
      uploadedAt: Date.now(),
    });
  },
});

/** Protected: delete an image from storage and the database. */
export const deleteImage = mutation({
  args: { id: v.id("images"), token: v.string() },
  handler: async (ctx, { id, token }) => {
    await requireToken(ctx, token);

    const image = await ctx.db.get(id);
    if (!image) throw new Error("Image not found");

    await ctx.db.delete(id);
    await deleteFiles(ctx, storageIdsOf(image));

    // Re-normalise sortOrder after deletion.
    const remaining = await ctx.db
      .query("images")
      .withIndex("by_sort_order")
      .order("asc")
      .collect();
    for (let i = 0; i < remaining.length; i++) {
      await ctx.db.patch(remaining[i]._id, { sortOrder: i });
    }
  },
});

/** Protected: toggle the starred flag on an image. */
export const toggleStar = mutation({
  args: { id: v.id("images"), token: v.string() },
  handler: async (ctx, { id, token }) => {
    await requireToken(ctx, token);

    const image = await ctx.db.get(id);
    if (!image) throw new Error("Image not found");

    await ctx.db.patch(id, { starred: !image.starred });
  },
});

/** Protected: persist a new drag-and-drop order for all images. */
export const reorderImages = mutation({
  args: { orderedIds: v.array(v.id("images")), token: v.string() },
  handler: async (ctx, { orderedIds, token }) => {
    await requireToken(ctx, token);

    for (let i = 0; i < orderedIds.length; i++) {
      await ctx.db.patch(orderedIds[i], { sortOrder: i });
    }
  },
});

/**
 * Protected: attach (or replace) web-sized variants for an existing image.
 * Replaced variant files are deleted so re-optimising never leaks storage.
 */
export const setOptimised = mutation({
  args: { id: v.id("images"), token: v.string(), ...optimisedFields },
  handler: async (ctx, { id, token, ...optimised }) => {
    await requireToken(ctx, token);
    assertVariants(optimised.variants);

    const image = await ctx.db.get(id);
    if (!image) throw new Error("Image not found");

    const kept = new Set(optimised.variants.map((item) => item.storageId));
    const replaced = (image.variants ?? [])
      .map((item) => item.storageId)
      .filter((storageId) => !kept.has(storageId));

    await ctx.db.patch(id, optimised);
    await deleteFiles(ctx, replaced);
  },
});
