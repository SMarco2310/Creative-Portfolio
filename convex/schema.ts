import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const variant = v.object({
  storageId: v.id("_storage"),
  width: v.number(),
  height: v.number(),
});

export default defineSchema({
  // Admin credentials (one row, manually seeded)
  admins: defineTable({
    email: v.string(),
    passwordHash: v.string(),
  }).index("by_email", ["email"]),

  // Active sessions — token issued on login, deleted on logout
  sessions: defineTable({
    token: v.string(),
    adminId: v.id("admins"),
    createdAt: v.number(),
  }).index("by_token", ["token"]),

  // Portfolio images
  images: defineTable({
    storageId: v.id("_storage"),
    fileName: v.string(),
    starred: v.boolean(),
    sortOrder: v.number(),
    uploadedAt: v.number(),
    // Pale dominant colour shown while the photo loads. Optional so images
    // uploaded before this field existed remain valid.
    placeholder: v.optional(v.string()),
    // Original pixel size.
    width: v.optional(v.number()),
    height: v.optional(v.number()),
    // Web-sized copies visitors download instead of the original. Missing on
    // photos uploaded before optimisation existed: the site falls back to the
    // original until "Optimise photos" is run in the admin.
    variants: v.optional(v.array(variant)),
    // "display-p3" keeps wide colour; "srgb" (made in Firefox) can be redone.
    variantColorSpace: v.optional(v.string()),
  }).index("by_sort_order", ["sortOrder"]),

  // Photo categories (Portraits, Weddings, ...). Order is fractional; see
  // ordering.ts. The slug is fixed at creation so shared links never break.
  categories: defineTable({
    name: v.string(),
    slug: v.string(),
    description: v.optional(v.string()),
    // Chosen cover; falls back to the category's first photo when unset.
    coverImageId: v.optional(v.id("images")),
    sortOrder: v.number(),
  })
    .index("by_slug", ["slug"])
    .index("by_sort_order", ["sortOrder"]),

  // Which photos are in which categories. A separate table (not an array on
  // the image) so a photo can be in several categories, each category has
  // its own order, and one category's photos are read straight from an index.
  imageCategories: defineTable({
    imageId: v.id("images"),
    categoryId: v.id("categories"),
    sortOrder: v.number(),
  })
    .index("by_category_order", ["categoryId", "sortOrder"])
    .index("by_image", ["imageId"]),
});
