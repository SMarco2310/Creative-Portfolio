import { useEffect, useRef, useState } from "react";
import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { NavLink } from "../components/NavLink";
import { Footer } from "../components/Footer";
import { PhotoGallery } from "../components/Gallery";
import { DEFAULT_PLACEHOLDER } from "../lib/placeholder";
import { toDisplayImage } from "../lib/responsiveImage";
import { giantWordSize, narrowFieldHeight, printAspect, scatterLayout } from "../lib/scatter";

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

/** How many photos each category panel shows before "view more". */
const PREVIEW_COUNT = 6;

/** Prints are at most ~40% of the screen height wide (wide) / ~55vw (narrow). */
const PRINT_SIZES = "(max-width: 820px) 55vw, 40vh";

const NARROW_QUERY = "(max-width: 820px)";

const prefersReducedMotion = () =>
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

function useMediaQuery(query) {
  const get = () => window.matchMedia?.(query).matches ?? false;
  const [matches, setMatches] = useState(get);
  useEffect(() => {
    const list = window.matchMedia?.(query);
    if (!list) return undefined;
    const onChange = () => setMatches(list.matches);
    onChange();
    list.addEventListener("change", onChange);
    return () => list.removeEventListener("change", onChange);
  }, [query]);
  return matches;
}

/** Viewport size without the scrollbar, kept current on resize. */
function useViewport() {
  const read = () => ({ w: document.documentElement.clientWidth, h: window.innerHeight });
  const [size, setSize] = useState(read);
  useEffect(() => {
    const onResize = () => setSize(read());
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return size;
}

/**
 * Sideways scrolling driven by normal page scrolling.
 *
 * The container is made tall enough that scrolling down by one screen WIDTH
 * moves the pinned stage sideways by exactly one panel. Because it's still a
 * real page scroll underneath, the wheel, trackpad, scrollbar, keyboard
 * (Space / PgDn / arrows) and the back button all keep working; nothing is
 * hijacked. Each frame we also set `--d` on every panel (its distance from
 * the screen, in panel widths) which the CSS uses for a gentle parallax.
 */
function useSidewaysScroll({ enabled, panelCount, width }) {
  const containerRef = useRef(null);
  const trackRef = useRef(null);
  const travel = Math.max(panelCount - 1, 0) * width;

  const containerTop = () =>
    (containerRef.current?.getBoundingClientRect().top ?? 0) + window.scrollY;

  useEffect(() => {
    const track = trackRef.current;
    if (!enabled || !track) return undefined;
    let frame = 0;

    const update = () => {
      frame = 0;
      const offset = Math.min(Math.max(window.scrollY - containerTop(), 0), travel);
      track.style.transform = `translate3d(${-offset}px, 0, 0)`;
      [...track.children].forEach((panel, index) => {
        panel.style.setProperty("--d", ((index * width - offset) / width).toFixed(3));
      });
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };

    // Two-finger sideways swipes on a trackpad should move the panels too.
    const onWheel = (event) => {
      if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
        event.preventDefault();
        window.scrollBy(0, event.deltaX);
      }
    };
    const container = containerRef.current;

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    container.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      container.removeEventListener("wheel", onWheel);
      track.style.transform = "";
    };
  }, [enabled, travel, width]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Bring panel `index` on screen (sideways on wide screens, down on phones). */
  const scrollToPanel = (index, { smooth = true } = {}) => {
    // "instant", not "auto": the site sets `scroll-behavior: smooth`, which
    // would turn "auto" into an animation (too slow for keyboard focus).
    const behavior = smooth && !prefersReducedMotion() ? "smooth" : "instant";
    if (enabled) {
      window.scrollTo({ top: containerTop() + index * width, behavior });
    } else {
      trackRef.current?.children[index]?.scrollIntoView({ behavior });
    }
  };

  /** Panel currently in view (wide screens only). */
  const currentPanel = () =>
    Math.round(Math.min(Math.max(window.scrollY - containerTop(), 0), travel) / (width || 1));

  return {
    containerRef,
    trackRef,
    containerHeight: enabled ? travel + window.innerHeight : undefined,
    scrollToPanel,
    currentPanel,
  };
}

/**
 * One scattered print: white border, slight tilt, soft shadow. Keeps the
 * photo's real proportions (no cropping); `caption` turns it into a
 * polaroid with a label underneath.
 */
function Print({ row, place, caption, onActivate, label }) {
  const [status, setStatus] = useState("loading");
  const image = row ? toDisplayImage(row) : null;
  const aspect = printAspect(image?.width, image?.height);

  return (
    <button
      type="button"
      className={`print ${caption ? "print-captioned" : ""}`}
      aria-label={label}
      onClick={onActivate}
      style={{
        left: `${place.x}%`,
        top: `${place.y}%`,
        zIndex: place.z,
        "--print-w": (place.size * Math.sqrt(aspect)).toFixed(3),
        "--tilt": `${place.tilt.toFixed(2)}deg`,
        "--depth": place.depth.toFixed(2),
      }}
    >
      <span
        className={`print-photo image-card is-${image ? status : "loaded"}`}
        style={{ aspectRatio: aspect, backgroundColor: row?.placeholder ?? DEFAULT_PLACEHOLDER }}
      >
        {image ? (
          <img
            src={image.src}
            srcSet={image.srcSet}
            sizes={image.srcSet ? PRINT_SIZES : undefined}
            alt=""
            loading="lazy"
            decoding="async"
            onLoad={() => setStatus("loaded")}
            onError={() => setStatus("error")}
            onContextMenu={(event) => event.preventDefault()}
            onDragStart={(event) => event.preventDefault()}
          />
        ) : null}
      </span>
      {caption ? <span className="print-caption">{caption}</span> : null}
    </button>
  );
}

/**
 * A panel: a giant word with prints scattered over it. Wide screens: one
 * full screen, the prints over the word. Phones: the word on top, then a
 * field just tall enough for the prints to zig-zag without piling up, then
 * the text, so nothing covers anything important.
 */
function Panel({ id, word, mode, width, prints, foot, hint, onFocus }) {
  const narrow = mode === "narrow";
  return (
    <section
      id={id}
      className="scatter-panel"
      aria-label={word}
      onFocus={onFocus}
      style={narrow ? undefined : { width: `${width}px` }}
    >
      <h2 className="giant-word" style={{ fontSize: giantWordSize(word, mode) }}>
        {word}
      </h2>
      <div
        className="scatter-field"
        style={narrow ? { height: `${narrowFieldHeight(prints.length)}vw` } : undefined}
      >
        {prints}
      </div>
      <div className="scatter-foot">
        <div className="scatter-foot-text">{foot}</div>
        {hint ? <span className="scatter-hint">{hint}</span> : null}
      </div>
    </section>
  );
}

/**
 * /categories: sideways-scrolling panels. The first shows one print per
 * category (tap one to jump to it); then one panel per category with its
 * first few photos scattered over its name and a "view more" link.
 */
export function CategoriesPage({ onOpen }) {
  useDocumentTitle("Categories");
  const sections = useQuery(api.categories.listCategorySections, { perCategory: PREVIEW_COUNT });
  const narrow = useMediaQuery(NARROW_QUERY);
  const mode = narrow ? "narrow" : "wide";
  const { w } = useViewport();
  const panelCount = sections?.length ? sections.length + 1 : 1;
  const sideways = !narrow && Boolean(sections?.length);
  const scroller = useSidewaysScroll({ enabled: sideways, panelCount, width: w });

  // Arriving via a shared link like /categories#weddings: jump once loaded.
  useEffect(() => {
    if (!sections?.length) return;
    const slug = decodeURIComponent(window.location.hash.slice(1));
    const index = sections.findIndex((section) => section.slug === slug);
    if (index >= 0) scroller.scrollToPanel(index + 1, { smooth: false });
  }, [sections === undefined]); // eslint-disable-line react-hooks/exhaustive-deps

  const goTo = (index, slug) => {
    scroller.scrollToPanel(index);
    window.history.replaceState(window.history.state, "", slug ? `#${slug}` : window.location.pathname);
  };

  // Tabbing onto a print in an off-screen panel: bring that panel into view.
  const focusPanel = (index) => () => {
    if (sideways && scroller.currentPanel() !== index) scroller.scrollToPanel(index, { smooth: false });
  };

  let panels;
  if (sections === undefined) {
    panels = [
      <Panel key="loading" word="categories" mode={mode} width={w} prints={[]} foot={<p aria-busy="true">Loading…</p>} />,
    ];
  } else if (sections.length === 0) {
    panels = [
      <Panel key="empty" word="categories" mode={mode} width={w} prints={[]} foot={<p>Categories are coming soon.</p>} />,
    ];
  } else {
    const indexPlaces = scatterLayout(sections.map((section) => section._id), mode);
    panels = [
      <Panel
        key="index"
        id="category-index"
        word="categories"
        mode={mode}
        width={w}
        onFocus={focusPanel(0)}
        prints={sections.map((section, i) => (
          <Print
            key={section._id}
            row={section.cover}
            place={indexPlaces[i]}
            caption={section.name}
            label={`Go to ${section.name}`}
            onActivate={() => goTo(i + 1, section.slug)}
          />
        ))}
        foot={<p>One photo from each body of work. Pick one, or keep scrolling.</p>}
        hint={narrow ? "scroll ↓" : "scroll to continue →"}
      />,
      ...sections.map((section, i) => {
        const places = scatterLayout(section.photos.map((row) => row._id), mode);
        const isLast = i === sections.length - 1;
        return (
          <Panel
            key={section._id}
            id={`category-${section.slug}`}
            word={section.name}
            mode={mode}
            width={w}
            onFocus={focusPanel(i + 1)}
            prints={section.photos.map((row, j) => (
              <Print
                key={row._id}
                row={row}
                place={places[j]}
                label={`Open ${row.fileName}`}
                onActivate={() =>
                  onOpen({
                    ...toDisplayImage(row),
                    alt: row.fileName,
                    placeholder: row.placeholder ?? DEFAULT_PLACEHOLDER,
                  })
                }
              />
            ))}
            foot={
              <>
                <p>
                  {photoCount(section.count)}
                  {section.description ? ` — ${section.description}` : ""}
                </p>
                <NavLink href={`/categories/${section.slug}`} className="category-view-more">
                  view {section.count > section.photos.length ? "more" : "all"} · {section.name} →
                </NavLink>
              </>
            }
            hint={isLast || narrow ? null : "scroll to continue →"}
          />
        );
      }),
    ];
  }

  return (
    <main className="layout categories-page">
      <h1 className="visually-hidden">Categories</h1>

      <div
        ref={scroller.containerRef}
        className={`scatter ${sideways ? "is-sideways" : "is-stacked"}`}
        style={{ height: scroller.containerHeight ? `${scroller.containerHeight}px` : undefined }}
      >
        <div
          className="scatter-stage"
          style={sideways ? { width: `${w}px`, marginLeft: `calc(50% - ${w / 2}px)` } : undefined}
        >
          <div ref={scroller.trackRef} className="scatter-track">
            {panels}
          </div>
        </div>
      </div>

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
