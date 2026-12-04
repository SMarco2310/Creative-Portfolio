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
});
