import { useEffect, useState } from "react";
import { Routes, Route, useLocation } from "react-router-dom";
import { useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import Admin from "./pages/Admin";
import Login from "./pages/Login";
import { DEFAULT_PLACEHOLDER } from "./lib/placeholder";
import { useProgressiveList } from "./hooks/useProgressiveList";
import { useInfiniteScroll } from "./hooks/useInfiniteScroll";
import { GALLERY_SIZES, lightboxSizes, toDisplayImage } from "./lib/responsiveImage";

const CARD_SHAPES = ["card-square", "card-tall", "card-vertical", "card-landscape", "card-portrait"];
const SKELETON_COUNT = 6;

/**
 * Lays items out in one column (<=1024px) or two balanced columns.
 * Shared by real photo cards and loading skeletons so both line up exactly.
 */
function MasonryGallery({ items, isSingleColumn, renderItem, busy = false }) {
  const columns = isSingleColumn
    ? [items]
    : [items.filter((_, index) => index % 2 === 0), items.filter((_, index) => index % 2 === 1)];

  return (
    <section className="portfolio-masonry" aria-busy={busy || undefined}>
      {columns.map((column, index) => (
        <div
          className="masonry-column"
          key={index}
          style={isSingleColumn ? { width: "100%" } : undefined}
        >
          {column.map(renderItem)}
        </div>
      ))}
    </section>
  );
}

function SkeletonCard({ className }) {
  return <div className={`frame image-card is-loading ${className}`} aria-hidden="true" />;
}

function ImageCard({ image, className, onOpen }) {
  // "loading" -> shimmer over the placeholder colour; "loaded" -> photo fades
  // in; "error" -> shimmer stops so a broken photo doesn't look forever busy.
  const [status, setStatus] = useState("loading");

  return (
    <button
      type="button"
      className={`frame image-card ${className} is-${status}`}
      onClick={() => onOpen(image)}
      onContextMenu={(e) => e.preventDefault()}
      aria-label={`Open ${image.alt}`}
      style={{ backgroundColor: image.placeholder }}
    >
      <img
        src={image.src}
        srcSet={image.srcSet}
        sizes={image.srcSet ? GALLERY_SIZES : undefined}
        alt={image.alt}
        // The first photos are what visitors see first: fetch them now and
        // ahead of everything else. The rest wait until they are near view.
        loading={image.priority ? "eager" : "lazy"}
        fetchPriority={image.priority ? "high" : "auto"}
        decoding="async"
        onLoad={() => setStatus("loaded")}
        onError={() => setStatus("error")}
        style={{ 
          objectPosition: image.position ?? "50% 50%",
          userSelect: 'none', 
          WebkitUserDrag: 'none'
        }}
        onContextMenu={(e) => e.preventDefault()}
        onDragStart={(e) => e.preventDefault()}
      />
    </button>
  );
}

function NavLink({ href, className, onNavigate, children }) {
  return (
    <a
      href={href}
      className={className}
      onClick={(event) => {
        const url = new URL(href, window.location.origin);
        if (url.origin !== window.location.origin) {
          return;
        }

        event.preventDefault();
        window.history.pushState({}, "", url.pathname + url.hash);
        window.dispatchEvent(new PopStateEvent("popstate"));

        if (url.hash) {
          window.requestAnimationFrame(() => {
            document.querySelector(url.hash)?.scrollIntoView({ behavior: "smooth" });
          });
        } else {
          window.scrollTo({ top: 0, behavior: "smooth" });
        }

        onNavigate?.();
      }}
    >
      {children}
    </a>
  );
}

function MenuToggleIcon({ open = false }) {
  return (
    <span className={`menu-toggle-lines ${open ? "is-open" : ""}`} aria-hidden="true">
      <span />
      <span />
    </span>
  );
}

function InstagramIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect x="3.5" y="3.5" width="17" height="17" rx="4.5" />
      <circle cx="12" cy="12" r="4.25" />
      <circle cx="17.4" cy="6.6" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

function ShareIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="18" cy="5" r="2.2" />
      <circle cx="6" cy="12" r="2.2" />
      <circle cx="18" cy="19" r="2.2" />
      <path d="M8 11l7.6-4.2M8 13l7.6 4.2" />
    </svg>
  );
}

function HomePage({ onOpen }) {
  const [isSingleColumn, setIsSingleColumn] = useState(window.innerWidth <= 1024);
  const queryResult = useQuery(api.images.listImages);
  // undefined = the list hasn't arrived yet (show skeletons), [] = no photos.
  const isLoadingList = queryResult === undefined;
  const rawImages = queryResult ?? [];

  useEffect(() => {
    const handleResize = () => setIsSingleColumn(window.innerWidth <= 1024);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Starred images appear first, then the rest in their saved sortOrder.
  const sorted = [...rawImages].sort((a, b) => {
    if (a.starred && !b.starred) return -1;
    if (!a.starred && b.starred) return 1;
    return a.sortOrder - b.sortOrder;
  });

  const galleryImages = sorted.map((img, i) => ({
    ...toDisplayImage(img),
    alt: img.fileName,
    position: "50% 50%",
    className: CARD_SHAPES[i % CARD_SHAPES.length],
    placeholder: img.placeholder ?? DEFAULT_PLACEHOLDER,
    priority: i < 2,
  })).filter((img) => img.src !== null);

  const {
    visible: visibleImages,
    hasMore,
    showMore,
  } = useProgressiveList(galleryImages, { pageSize: 6 });
  const { ref: loadMoreRef, isSupported: autoLoads } = useInfiniteScroll({
    onLoadMore: showMore,
    enabled: hasMore,
    watch: visibleImages.length,
  });
  const skeletons = CARD_SHAPES.concat(CARD_SHAPES).slice(0, SKELETON_COUNT);

  return (
    <main className="layout" id="work">
      {isLoadingList ? (
        <MasonryGallery
          busy
          items={skeletons}
          isSingleColumn={isSingleColumn}
          renderItem={(shape, index) => <SkeletonCard key={index} className={shape} />}
        />
      ) : (
        <MasonryGallery
          items={visibleImages}
          isSingleColumn={isSingleColumn}
          renderItem={(image) => (
            <ImageCard key={image.src} image={image} className={image.className} onOpen={onOpen} />
          )}
        />
      )}

      {hasMore ? (
        <div className="load-more-wrap" ref={loadMoreRef}>
          {/* Scrolling near this marker loads the next batch automatically.
              The button only appears in browsers without IntersectionObserver. */}
          {autoLoads ? null : (
            <button type="button" className="load-more-button" onClick={showMore}>
              Load more
            </button>
          )}
        </div>
      ) : null}

      <footer className="footer" id="contact">
        <div className="footer-contact">
          <p>smarcoeam2310@gmail.com</p>
          <p>Accra, Ghana</p>
        </div>
        <div className="portfolio-copyright">
          <p>Copyright © Ammes Art 2026 All rights reserved.</p>
        </div>
      </footer>
    </main>
  );
}

function ContactPage() {
  return (
    <main className="contact-page">
      <section className="contact-profile">
        <figure className="contact-portrait">
          <img src="/images/contact-profile.png" alt="Portrait of Ammes Art" />
        </figure>

        <div className="contact-copy">
          <p>
            Ammes Art is a Ghana based photographer and visual artist.
          </p>
          <p>
            Within his work, he creates a platform to explore everyday
            objects, portraiture, and sculptural compositions, evoking emotion
            from the otherwise familiar. He enjoys reframing ordinary scenes
            into images that feel quiet, tactile, and slightly surreal.
          </p>
          <p>
            He is open to commissions, exhibitions, collaborations, and select
            travel projects.
          </p>
          <p>
            Email here:{" "}
            <a href="mailto:smarcoeam2310@gmail.com">smarcoeam2310@gmail.com</a>
          </p>
          <p>
            Follow on insta:{" "}
            <a href="https://instagram.com/ammes_art" target="_blank" rel="noreferrer">
              @ammes_art
            </a>
          </p>
        </div>
      </section>

      <footer className="contact-footer">
        <p>Copyright © Ammes Art 2026 All rights reserved.</p>
      </footer>
    </main>
  );
}

export function PortfolioApp() {
  const [activeImage, setActiveImage] = useState(null);
  const [pathname, setPathname] = useState(window.location.pathname);
  const [shareFeedback, setShareFeedback] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (!activeImage) {
      document.body.style.overflow = "";
      return undefined;
    }

    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        setActiveImage(null);
      }
    };

    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);

    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [activeImage]);

  useEffect(() => {
    const syncPath = () => setPathname(window.location.pathname);

    window.addEventListener("popstate", syncPath);
    return () => window.removeEventListener("popstate", syncPath);
  }, []);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!shareFeedback) {
      return undefined;
    }

    const timeoutId = window.setTimeout(() => setShareFeedback(""), 2200);
    return () => window.clearTimeout(timeoutId);
  }, [shareFeedback]);

  const isContactPage = pathname === "/contact";

  const handleShare = async () => {
    const shareUrl = window.location.origin;

    try {
      if (navigator.share) {
        await navigator.share({
          title: "Ammes Art",
          text: "Take a look at the Ammes Art portfolio.",
          url: shareUrl,
        });
        return;
      }

      await navigator.clipboard.writeText(shareUrl);
      setShareFeedback("Link copied");
    } catch {
      setShareFeedback("Share unavailable");
    }
  };

  const handleMenuShare = async () => {
    await handleShare();
    setMenuOpen(false);
  };

  return (
    <>
      <div className={`site-shell ${activeImage ? "site-shell-muted" : ""}`}>
        <header className={`page-header ${menuOpen ? "is-menu-open" : ""}`}>
          <nav className="topbar">
            <button
              type="button"
              className="menu-toggle"
              aria-label={menuOpen ? "Close menu" : "Open menu"}
              onClick={() => setMenuOpen(!menuOpen)}
            >
              <MenuToggleIcon open={menuOpen} />
            </button>
            <NavLink href="/" className="brand">
              Ammes Art
            </NavLink>
            <div className="topbar-links">
              <NavLink href="/">portfolio</NavLink>
              <NavLink href="/contact">contact</NavLink>
              <a 
                href="https://paystack.com/pay/support-ammes-art" 
                target="_blank" 
                rel="noreferrer" 
                className="support-btn"
                style={{ marginLeft: '1rem' }}
              >
                support me
              </a>
            </div>
            <div className="topbar-actions">
              <a
                className="icon-button"
                href="https://instagram.com/ammes_art"
                target="_blank"
                rel="noreferrer"
                aria-label="Open Instagram profile"
                title="Instagram"
              >
                <InstagramIcon />
              </a>
              <button
                type="button"
                className="icon-button"
                onClick={handleShare}
                aria-label="Share portfolio"
                title="Share"
              >
                <ShareIcon />
              </button>
              {shareFeedback ? (
                <span className="share-feedback" aria-live="polite">
                  {shareFeedback}
                </span>
              ) : null}
            </div>
          </nav>
        </header>

        {isContactPage ? <ContactPage /> : <HomePage onOpen={setActiveImage} />}
      </div>

      {menuOpen ? (
        <div
          className="menu-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
          onClick={() => setMenuOpen(false)}
        >
          <div className="menu-backdrop" />
          <div className="menu-panel" onClick={(event) => event.stopPropagation()}>
            <div className="menu-panel-inner">
              <div className="menu-links">
                <NavLink href="/" className="menu-link" onNavigate={() => setMenuOpen(false)}>
                  portfolio
                </NavLink>
                <NavLink
                  href="/contact"
                  className="menu-link"
                  onNavigate={() => setMenuOpen(false)}
                >
                  contact
                </NavLink>
                <a 
                  href="https://paystack.com/pay/your_payment_link_here" 
                  target="_blank" 
                  rel="noreferrer" 
                  className="menu-link"
                  onClick={() => setMenuOpen(false)}
                >
                  support me
                </a>
                <div className="menu-actions" style={{ alignSelf: 'start', paddingTop: '1rem' }}>
                  <a
                    className="menu-icon-button"
                    href="https://instagram.com/ammes_art"
                    target="_blank"
                    rel="noreferrer"
                    aria-label="Open Instagram profile"
                    title="Instagram"
                  >
                    <InstagramIcon />
                  </a>
                  <button
                    type="button"
                    className="menu-icon-button"
                    onClick={handleMenuShare}
                    aria-label="Share portfolio"
                    title="Share"
                  >
                    <ShareIcon />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {activeImage ? (
        <div
          className="lightbox"
          role="dialog"
          aria-modal="true"
          aria-label="Expanded image view"
          onClick={() => setActiveImage(null)}
        >
          <div className="lightbox-backdrop" />
          <div
            className="lightbox-panel"
            onClick={(event) => event.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
          >
            <button
              type="button"
              className="lightbox-close"
              onClick={() => setActiveImage(null)}
              aria-label="Close image view"
            >
              ×
            </button>
            <img
              src={activeImage.src}
              srcSet={activeImage.srcSet}
              sizes={activeImage.srcSet ? lightboxSizes(activeImage.width, activeImage.height) : undefined}
              alt={activeImage.alt}
              style={{
                userSelect: 'none', 
                WebkitUserDrag: 'none'
              }}
              onContextMenu={(e) => e.preventDefault()}
              onDragStart={(e) => e.preventDefault()}
            />
          </div>
        </div>
      ) : null}
    </>
  );
}

export default function App() {
  const location = useLocation();
  const isAdminRoute = location.pathname.startsWith("/admin") || location.pathname === "/login";

  if (isAdminRoute) {
    return (
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/admin" element={<Admin />} />
      </Routes>
    );
  }

  return <PortfolioApp />;
}
