import { useEffect, useState } from "react";
import { Routes, Route, useLocation } from "react-router-dom";
import { useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import Admin from "./pages/Admin";
import Login from "./pages/Login";
import { lightboxSizes } from "./lib/responsiveImage";
import { NavLink } from "./components/NavLink";
import { Footer } from "./components/Footer";
import { PhotoGallery } from "./components/Gallery";
import { CategoriesPage, CategoryPage } from "./pages/Categories";
import { ErrorBoundary } from "./components/ErrorBoundary";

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

/** Starred photos first, then everything else in its saved order. */
function homeOrder(rows) {
  return [...rows].sort((a, b) => {
    if (a.starred !== b.starred) return a.starred ? -1 : 1;
    return a.sortOrder - b.sortOrder;
  });
}

function HomePage({ onOpen }) {
  const rows = useQuery(api.images.listImages);
  return (
    <main className="layout" id="work">
      <PhotoGallery rows={rows && homeOrder(rows)} onOpen={onOpen} resetKey="home" />
      <Footer />
    </main>
  );
}

/** Which page a path shows. Unknown paths fall back to the home page. */
/** Shown when a page fails to load, instead of a blank screen. */
function PageError() {
  return (
    <main className="layout page-error">
      <div className="page-intro">
        <h1>Something went wrong</h1>
        <p>This page couldn't load right now. Please try again in a moment.</p>
        <p>
          <button type="button" className="page-error-retry" onClick={() => window.location.reload()}>
            Try again
          </button>{" "}
          <NavLink href="/" className="page-back">
            Back to the portfolio
          </NavLink>
        </p>
      </div>
      <Footer />
    </main>
  );
}

function matchRoute(pathname) {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (path === "/contact") return { page: "contact" };
  if (path === "/categories") return { page: "categories" };
  const category = path.match(/^\/categories\/([^/]+)$/);
  if (category) return { page: "category", slug: decodeURIComponent(category[1]) };
  return { page: "home" };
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

  const route = matchRoute(pathname);

  const handleShare = async () => {
    // Share the page being viewed, so a category can be sent directly.
    const shareUrl = window.location.href;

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
              <NavLink href="/categories">categories</NavLink>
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

        <ErrorBoundary key={pathname} fallback={<PageError />}>
          {route.page === "contact" ? (
            <ContactPage />
          ) : route.page === "categories" ? (
            <CategoriesPage onOpen={setActiveImage} />
          ) : route.page === "category" ? (
            <CategoryPage key={route.slug} slug={route.slug} onOpen={setActiveImage} />
          ) : (
            <HomePage onOpen={setActiveImage} />
          )}
        </ErrorBoundary>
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
                  href="/categories"
                  className="menu-link"
                  onNavigate={() => setMenuOpen(false)}
                >
                  categories
                </NavLink>
                <NavLink
                  href="/contact"
                  className="menu-link"
                  onNavigate={() => setMenuOpen(false)}
                >
                  contact
                </NavLink>
                <a 
                  href="https://paystack.com/pay/support-ammes-art" 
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
        <Route
          path="/admin"
          element={
            <ErrorBoundary
              fallback={
                <p style={{ padding: "2rem", fontFamily: "inherit" }}>
                  The admin couldn't load (a server error). Reload to try again; if it keeps happening,
                  check the Logs tab in the Convex dashboard.
                </p>
              }
            >
              <Admin />
            </ErrorBoundary>
          }
        />
      </Routes>
    );
  }

  return <PortfolioApp />;
}
