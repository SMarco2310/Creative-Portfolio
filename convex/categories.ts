import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { requireToken } from "./auth";
import { toPublicImage } from "./imageViews";
import { placeBetween, positionBetween } from "./ordering";

const NAME_MAX = 60;
const DESCRIPTION_MAX = 200;

// ---------------------------------------------------------------- helpers

/** "Fashion & Editorial" -> "fashion-and-editorial"; "Événements" -> "evenements". */
export function slugify(name: string): string {
  const slug = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "category";
}

function cleanName(name: string): string {
  const trimmed = name.trim().replace(/\s+/g, " ");
  if (!trimmed) throw new Error("Category name can't be empty.");
  if (trimmed.length > NAME_MAX) throw new Error(`Keep names under ${NAME_MAX} characters.`);
  return trimmed;
}

function cleanDescription(description: string): string | undefined {
  const trimmed = description.trim();
  if (trimmed.length > DESCRIPTION_MAX) {
    throw new Error(`Keep descriptions under ${DESCRIPTION_MAX} characters.`);
  }
  return trimmed || undefined;
}

async function uniqueSlug(ctx: MutationCtx, name: string): Promise<string> {
  const base = slugify(name);
  for (let suffix = 1; ; suffix += 1) {
    const candidate = suffix === 1 ? base : `${base}-${suffix}`;
    const taken = await ctx.db
      .query("categories")
      .withIndex("by_slug", (q) => q.eq("slug", candidate))
      .first();
    if (!taken) return candidate;
  }
}

function linksOf(ctx: QueryCtx, categoryId: Id<"categories">) {
  return ctx.db
    .query("imageCategories")
    .withIndex("by_category_order", (q) => q.eq("categoryId", categoryId));
}

async function getCategoryOrThrow(ctx: QueryCtx, id: Id<"categories">) {
  const category = await ctx.db.get(id);
  if (!category) throw new Error("Category not found");
  return category;
}

/** Photos of a category, in that category's order, skipping deleted ones. */
async function photosOf(ctx: QueryCtx, categoryId: Id<"categories">) {
  const links = await linksOf(ctx, categoryId).order("asc").collect();
  const images = await Promise.all(links.map((link) => ctx.db.get(link.imageId)));
  return images.filter((img): img is Doc<"images"> => img !== null);
}

/** Remove a photo from a category; a cover pointing at it reverts to "first photo". */
async function unlink(ctx: MutationCtx, link: Doc<"imageCategories">) {
  await ctx.db.delete(link._id);
  const category = await ctx.db.get(link.categoryId);
  if (category?.coverImageId === link.imageId) {
    await ctx.db.patch(category._id, { coverImageId: undefined });
  }
}

// ---------------------------------------------------------------- public

/** Public: every category with its cover photo and photo count. */
export const listCategories = query({
  args: {},
  handler: async (ctx) => {
    const categories = await ctx.db
      .query("categories")
      .withIndex("by_sort_order")
      .order("asc")
      .collect();

    return Promise.all(
      categories.map(async (category) => {
        const photos = await photosOf(ctx, category._id);
        const chosen = category.coverImageId ? await ctx.db.get(category.coverImageId) : null;
        const cover = chosen ?? photos[0] ?? null;
        return {
          _id: category._id,
          name: category.name,
          slug: category.slug,
          description: category.description ?? null,
          coverImageId: category.coverImageId ?? null,
          count: photos.length,
          cover: cover ? await toPublicImage(ctx, cover) : null,
        };
      }),
    );
  },
});

const PREVIEW_DEFAULT = 6;
const PREVIEW_MAX = 12;

/**
 * Public: everything the /categories page needs in ONE request: each
 * category that has photos, with its cover, its photo count and a preview of
 * its first `perCategory` photos (in that category's order, so the admin
 * picks the preview by dragging favourites to the top).
 *
 * One query instead of one per category: the page costs the same number of
 * round trips with 3 categories or 30, and the payload stays bounded because
 * each preview is capped.
 */
export const listCategorySections = query({
  args: { perCategory: v.optional(v.number()) },
  handler: async (ctx, { perCategory }) => {
    const limit = Number.isFinite(perCategory)
      ? Math.min(Math.max(Math.floor(perCategory as number), 1), PREVIEW_MAX)
      : PREVIEW_DEFAULT;

    const categories = await ctx.db
      .query("categories")
      .withIndex("by_sort_order")
      .order("asc")
      .collect();

    const sections = await Promise.all(
      categories.map(async (category) => {
        const links = await linksOf(ctx, category._id).order("asc").collect();
        if (links.length === 0) return null; // empty categories stay hidden

        const preview = (
          await Promise.all(links.slice(0, limit).map((link) => ctx.db.get(link.imageId)))
        ).filter((img): img is Doc<"images"> => img !== null);
        const chosen = category.coverImageId ? await ctx.db.get(category.coverImageId) : null;
        const cover = chosen ?? preview[0] ?? null;

        return {
          _id: category._id,
          name: category.name,
          slug: category.slug,
          description: category.description ?? null,
          count: links.length,
          cover: cover ? await toPublicImage(ctx, cover) : null,
          photos: await Promise.all(preview.map((img) => toPublicImage(ctx, img))),
        };
      }),
    );

    return sections.filter((section) => section !== null);
  },
});

/** Public: one category and its photos in order. null if the slug is unknown. */
export const getCategory = query({
  args: { slug: v.string() },
  handler: async (ctx, { slug }) => {
    const category = await ctx.db
      .query("categories")
      .withIndex("by_slug", (q) => q.eq("slug", slug))
      .first();
    if (!category) return null;

    const photos = await photosOf(ctx, category._id);
    return {
      _id: category._id,
      name: category.name,
      slug: category.slug,
      description: category.description ?? null,
      images: await Promise.all(photos.map((img) => toPublicImage(ctx, img))),
    };
  },
});

// ---------------------------------------------------------------- admin

export const createCategory = mutation({
  args: { name: v.string(), description: v.optional(v.string()), token: v.string() },
  handler: async (ctx, { name, description, token }) => {
    await requireToken(ctx, token);
    const cleaned = cleanName(name);
    const last = await ctx.db.query("categories").withIndex("by_sort_order").order("desc").first();
    const cleanedDescription = description === undefined ? undefined : cleanDescription(description);

    return await ctx.db.insert("categories", {
      name: cleaned,
      slug: await uniqueSlug(ctx, cleaned),
      ...(cleanedDescription ? { description: cleanedDescription } : {}),
      sortOrder: positionBetween(last?.sortOrder ?? null, null) as number,
    });
  },
});

/** Rename / describe / set cover. The slug never changes, so links keep working. */
export const updateCategory = mutation({
  args: {
    id: v.id("categories"),
    name: v.optional(v.string()),
    description: v.optional(v.string()),
    // null clears the chosen cover (back to "first photo").
    coverImageId: v.optional(v.union(v.id("images"), v.null())),
    token: v.string(),
  },
  handler: async (ctx, { id, name, description, coverImageId, token }) => {
    await requireToken(ctx, token);
    await getCategoryOrThrow(ctx, id);

    const patch: Partial<Doc<"categories">> = {};
    if (name !== undefined) patch.name = cleanName(name);
    if (description !== undefined) patch.description = cleanDescription(description);
    if (coverImageId !== undefined) {
      if (coverImageId !== null) {
        const inCategory = (await linksOf(ctx, id).collect()).some(
          (link) => link.imageId === coverImageId,
        );
        if (!inCategory) throw new Error("The cover must be a photo in this category.");
      }
      patch.coverImageId = coverImageId ?? undefined;
    }
    await ctx.db.patch(id, patch);
  },
});

/** Deletes the category only; its photos stay in the portfolio. */
export const deleteCategory = mutation({
  args: { id: v.id("categories"), token: v.string() },
  handler: async (ctx, { id, token }) => {
    await requireToken(ctx, token);
    await getCategoryOrThrow(ctx, id);
    for (const link of await linksOf(ctx, id).collect()) {
      await ctx.db.delete(link._id);
    }
    await ctx.db.delete(id);
  },
});

export const moveCategory = mutation({
  args: {
    id: v.id("categories"),
    beforeId: v.optional(v.id("categories")),
    afterId: v.optional(v.id("categories")),
    token: v.string(),
  },
  handler: async (ctx, { id, beforeId, afterId, token }) => {
    await requireToken(ctx, token);
    const list = await ctx.db.query("categories").withIndex("by_sort_order").order("asc").collect();
    const find = (target?: Id<"categories">) =>
      target ? list.find((item) => item._id === target) ?? null : null;
    await placeBetween(list, id, find(beforeId), find(afterId), async (target, sortOrder) => {
      await ctx.db.patch(target, { sortOrder });
    });
  },
});

/**
 * Set exactly which categories a photo belongs to. Newly added categories get
 * the photo at their end; removed links are deleted, and a cover pointing at
 * a removed photo falls back to "first photo".
 */
export const setImageCategories = mutation({
  args: { imageId: v.id("images"), categoryIds: v.array(v.id("categories")), token: v.string() },
  handler: async (ctx, { imageId, categoryIds, token }) => {
    await requireToken(ctx, token);
    if (!(await ctx.db.get(imageId))) throw new Error("Image not found");

    const wanted = new Set(categoryIds);
    const current = await ctx.db
      .query("imageCategories")
      .withIndex("by_image", (q) => q.eq("imageId", imageId))
      .collect();
    const have = new Set(current.map((link) => link.categoryId));

    for (const link of current) {
      if (!wanted.has(link.categoryId)) await unlink(ctx, link);
    }

    for (const categoryId of wanted) {
      if (have.has(categoryId)) continue;
      await getCategoryOrThrow(ctx, categoryId);
      const last = await linksOf(ctx, categoryId).order("desc").first();
      await ctx.db.insert("imageCategories", {
        imageId,
        categoryId,
        sortOrder: positionBetween(last?.sortOrder ?? null, null) as number,
      });
    }
  },
});

/** Reorder a photo within one category (independent of the home page order). */
export const moveImageInCategory = mutation({
  args: {
    categoryId: v.id("categories"),
    imageId: v.id("images"),
    beforeImageId: v.optional(v.id("images")),
    afterImageId: v.optional(v.id("images")),
    token: v.string(),
  },
  handler: async (ctx, { categoryId, imageId, beforeImageId, afterImageId, token }) => {
    await requireToken(ctx, token);
    const list = await linksOf(ctx, categoryId).order("asc").collect();
    const linkFor = (target?: Id<"images">) =>
      target ? list.find((link) => link.imageId === target) ?? null : null;
    const moving = linkFor(imageId);
    if (!moving) throw new Error("That photo isn't in this category.");
    await placeBetween(
      list,
      moving._id,
      linkFor(beforeImageId),
      linkFor(afterImageId),
      async (target, sortOrder) => {
        await ctx.db.patch(target, { sortOrder });
      },
    );
  },
});

/** Used by images.deleteImage so a deleted photo leaves no dangling links. */
export async function removeImageFromCategories(ctx: MutationCtx, imageId: Id<"images">) {
  const links = await ctx.db
    .query("imageCategories")
    .withIndex("by_image", (q) => q.eq("imageId", imageId))
    .collect();
  for (const link of links) {
    await unlink(ctx, link);
  }
}
