/**
 * In-site link that updates the URL without a full page load. The portfolio
 * shell listens for the popstate event to switch pages.
 */
export function NavLink({ href, className, onNavigate, children }) {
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
