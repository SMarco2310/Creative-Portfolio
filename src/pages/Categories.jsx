import { useEffect, useState } from "react";
import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { NavLink } from "../components/NavLink";
import { Footer } from "../components/Footer";
import { PhotoGallery } from "../components/Gallery";
import { DEFAULT_PLACEHOLDER } from "../lib/placeholder";
import { toDisplayImage } from "../lib/responsiveImage";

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

/** How many photos each section previews before "view more". */
const PREVIEW_COUNT = 6;

/** Index strip tiles: swipe row of ~40vw on phones, 4 across on tablets, 6 on desktop. */
const INDEX_SIZES = "(max-width: 640px) 40vw, (max-width: 1024px) 25vw, 17vw";
/** Section previews: swipe row of ~72vw on phones, 3 columns otherwise. */
const PREVIEW_SIZES = "(max-width: 640px) 72vw, 33vw";

const prefersReducedMotion = () =>
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

/** Scroll a category's section into view (below the fixed header). */
function scrollToSection(slug, { smooth = true } = {}) {
  const section = document.getElementById(`category-${slug}`);
  if (!section) return false;
  section.scrollIntoView({ behavior: smooth && !prefersReducedMotion() ? "smooth" : "auto" });
  return true;
}

/**
 * One photo with its placeholder colour and loading shimmer. Used for the
 * index strip and the section previews.
 */
function Photo({ row, sizes, eager = false }) {
  const [status, setStatus] = useState("loading");
  const image = row ? toDisplayImage(row) : null;

  return (
    <span
      className={`frame image-card category-photo is-${image ? status : "loaded"}`}
      style={{ backgroundColor: row?.placeholder ?? DEFAULT_PLACEHOLDER }}
    >
      {image ? (
        <img
          src={image.src}
          srcSet={image.srcSet}
          sizes={image.srcSet ? sizes : undefined}
          alt=""
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          onLoad={() => setStatus("loaded")}
          onError={() => setStatus("error")}
          onContextMenu={(event) => event.preventDefault()}
          onDragStart={(event) => event.preventDefault()}
        />
      ) : null}
    </span>
  );
}

/** Top of the page: one photo per category; tapping jumps to its section. */
function CategoryIndex({ sections }) {
  return (
    <nav className="category-index" aria-label="Jump to a category">
      {sections.map((section) => (
        <a
          key={section._id}
          href={`#${section.slug}`}
          className="category-index-item"
          onClick={(event) => {
            event.preventDefault();
            if (scrollToSection(section.slug)) {
              // Keep the jump shareable without triggering the router.
              window.history.replaceState(window.history.state, "", `#${section.slug}`);
            }
          }}
        >
          <Photo row={section.cover} sizes={INDEX_SIZES} eager />
          <span className="category-index-name">{section.name}</span>
        </a>
      ))}
    </nav>
  );
}

/** One category: a few chosen photos and a way into the full set. */
function CategorySection({ section, onOpen }) {
  const hasMore = section.count > section.photos.length;

  return (
    <section
      id={`category-${section.slug}`}
      className="category-section"
      aria-labelledby={`category-${section.slug}-title`}
    >
      <header className="category-section-header">
        <h2 id={`category-${section.slug}-title`}>{section.name}</h2>
        <span className="category-section-count">{photoCount(section.count)}</span>
        {section.description ? (
          <p className="category-section-description">{section.description}</p>
        ) : null}
      </header>

      <div className="category-preview">
        {section.photos.map((row) => {
          const image = {
            ...toDisplayImage(row),
            alt: row.fileName,
            placeholder: row.placeholder ?? DEFAULT_PLACEHOLDER,
          };
          return (
            <button
              key={row._id}
              type="button"
              className="category-preview-item"
              aria-label={`Open ${row.fileName}`}
              onClick={() => onOpen(image)}
            >
              <Photo row={row} sizes={PREVIEW_SIZES} />
            </button>
          );
        })}
      </div>

      {hasMore ? (
        <NavLink href={`/categories/${section.slug}`} className="category-view-more">
          view more · {section.name} →
        </NavLink>
      ) : null}
    </section>
  );
}

function CategoriesSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading categories">
      <div className="category-index" aria-hidden="true">
        {[0, 1, 2, 3, 4].map((key) => (
          <span className="category-index-item" key={key}>
            <span className="frame image-card category-photo is-loading" />
          </span>
        ))}
      </div>
      <div className="category-section" aria-hidden="true">
        <div className="category-preview">
          {[0, 1, 2].map((key) => (
            <span className="category-preview-item" key={key}>
              <span className="frame image-card category-photo is-loading" />
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * /categories: a strip with one photo per category, then one section per
 * category showing its first few photos and a "view more" link.
 */
export function CategoriesPage({ onOpen }) {
  useDocumentTitle("Categories");
  const sections = useQuery(api.categories.listCategorySections, { perCategory: PREVIEW_COUNT });

  // Arriving via a shared link like /categories#weddings: jump once loaded.
  useEffect(() => {
    if (!sections?.length) return;
    const slug = decodeURIComponent(window.location.hash.slice(1));
    if (slug) scrollToSection(slug, { smooth: false });
  }, [sections === undefined]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <main className="layout categories-page">
      <header className="page-intro">
        <h1>categories</h1>
      </header>

      {sections === undefined ? (
        <CategoriesSkeleton />
      ) : sections.length === 0 ? (
        <p className="gallery-empty">Categories are coming soon.</p>
      ) : (
        <>
          <CategoryIndex sections={sections} />
          {sections.map((section) => (
            <CategorySection key={section._id} section={section} onOpen={onOpen} />
          ))}
        </>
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
