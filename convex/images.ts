import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireToken } from "./auth";
import { variant } from "./schema";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { evenlySpaced, positionBetween } from "./ordering";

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

    // New images go to the front: one position before the current first.
    const first = await ctx.db.query("images").withIndex("by_sort_order").order("asc").first();

    return await ctx.db.insert("images", {
      ...image,
      starred: false,
      sortOrder: positionBetween(null, first?.sortOrder ?? null) as number,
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

    // No renumbering needed: gaps in sortOrder are harmless.
    await ctx.db.delete(id);
    await deleteFiles(ctx, storageIdsOf(image));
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

/**
 * Protected: move one image between two neighbours (either may be omitted at
 * the ends of the list). One write in the normal case.
 */
export const moveImage = mutation({
  args: {
    id: v.id("images"),
    beforeId: v.optional(v.id("images")),
    afterId: v.optional(v.id("images")),
    token: v.string(),
  },
  handler: async (ctx, { id, beforeId, afterId, token }) => {
    await requireToken(ctx, token);
    const before = beforeId ? await ctx.db.get(beforeId) : null;
    const after = afterId ? await ctx.db.get(afterId) : null;

    const position = positionBetween(before?.sortOrder ?? null, after?.sortOrder ?? null);
    if (position !== null) {
      await ctx.db.patch(id, { sortOrder: position });
      return;
    }

    // Neighbours too close together: renumber the list in its intended order.
    const ordered = (
      await ctx.db.query("images").withIndex("by_sort_order").order("asc").collect()
    ).filter((img) => img._id !== id);
    const insertAt = before ? ordered.findIndex((img) => img._id === before._id) + 1 : 0;
    const target = await ctx.db.get(id);
    if (!target) throw new Error("Image not found");
    ordered.splice(insertAt, 0, target);
    const positions = evenlySpaced(ordered.length);
    for (const [index, img] of ordered.entries()) {
      await ctx.db.patch(img._id, { sortOrder: positions[index] });
    }
  },
});

/**
 * Protected, DEPRECATED: rewrites every image's position. Kept only so the
 * currently deployed admin keeps working until this version of the site is
 * live; the admin now uses moveImage. Remove in a later release.
 */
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
