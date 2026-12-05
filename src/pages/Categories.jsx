import { useEffect, useState } from "react";
import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { NavLink } from "../components/NavLink";
import { Footer } from "../components/Footer";
import { PhotoGallery } from "../components/Gallery";
import { DEFAULT_PLACEHOLDER } from "../lib/placeholder";
import { CATEGORY_COVER_SIZES, toDisplayImage } from "../lib/responsiveImage";

const SITE_NAME = "Ammes Art";

function useDocumentTitle(title) {
  useEffect(() => {
    document.title = title ? `${title} · ${SITE_NAME}` : SITE_NAME;
    return () => {
      document.title = SITE_NAME;
    };
  }, [title]);
}

function photoCount(count) {
  return `${count} ${count === 1 ? "photo" : "photos"}`;
}

function CategoryCover({ cover }) {
  const [status, setStatus] = useState("loading");
  const image = cover ? toDisplayImage(cover) : null;

  return (
    <div
      className={`frame image-card category-cover is-${image ? status : "loaded"}`}
      style={{ backgroundColor: cover?.placeholder ?? DEFAULT_PLACEHOLDER }}
    >
      {image ? (
        <img
          src={image.src}
          srcSet={image.srcSet}
          sizes={image.srcSet ? CATEGORY_COVER_SIZES : undefined}
          alt=""
          loading="lazy"
          decoding="async"
          onLoad={() => setStatus("loaded")}
          onError={() => setStatus("error")}
          onContextMenu={(event) => event.preventDefault()}
          onDragStart={(event) => event.preventDefault()}
        />
      ) : null}
    </div>
  );
}

/** /categories: one card per category that has photos. */
export function CategoriesPage() {
  useDocumentTitle("Categories");
  const categories = useQuery(api.categories.listCategories);
  // Empty categories stay hidden from visitors until they have photos.
  const visible = categories?.filter((category) => category.count > 0);

  return (
    <main className="layout categories-page">
      <header className="page-intro">
        <h1>categories</h1>
      </header>

      {visible === undefined ? (
        <div className="category-grid" aria-busy="true">
          {[0, 1, 2].map((key) => (
            <div className="category-card" key={key} aria-hidden="true">
              <div className="frame image-card category-cover is-loading" />
            </div>
          ))}
        </div>
      ) : visible.length === 0 ? (
        <p className="gallery-empty">Categories are coming soon.</p>
      ) : (
        <div className="category-grid">
          {visible.map((category) => (
            <NavLink
              key={category._id}
              href={`/categories/${category.slug}`}
              className="category-card"
            >
              <CategoryCover cover={category.cover} />
              <span className="category-card-text">
                <span className="category-card-name">{category.name}</span>
                <span className="category-card-count">{photoCount(category.count)}</span>
              </span>
              {category.description ? (
                <span className="category-card-description">{category.description}</span>
              ) : null}
            </NavLink>
          ))}
        </div>
      )}

      <Footer />
    </main>
  );
}

/** /categories/:slug: one category's photos, in that category's order. */
export function CategoryPage({ slug, onOpen }) {
  const category = useQuery(api.categories.getCategory, { slug });
  useDocumentTitle(category?.name);

  return (
    <main className="layout category-page">
      <header className="page-intro">
        <NavLink href="/categories" className="page-back">
          ← all categories
        </NavLink>
        {category === null ? (
          <>
            <h1>not found</h1>
            <p>This category doesn't exist, or it was renamed or removed.</p>
          </>
        ) : (
          <>
            <h1>{category?.name ?? " "}</h1>
            {category?.description ? <p>{category.description}</p> : null}
          </>
        )}
      </header>

      {category === null ? null : (
        <PhotoGallery
          rows={category?.images}
          onOpen={onOpen}
          resetKey={slug}
          emptyMessage="No photos in this category yet."
        />
      )}

      <Footer />
    </main>
  );
}
