import { Component } from "react";

/**
 * Catches a crash in one part of the page (for example a Convex query that
 * fails on the server) and shows `fallback` instead, so the rest of the site
 * (header, menu, other pages) keeps working. Without this, React removes the
 * whole page and the visitor sees a blank screen.
 *
 * Give it a `key` that changes on navigation (e.g. the pathname) so moving to
 * another page clears the error.
 */
export class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    // Still visible in the browser console for debugging.
    console.error("Page section crashed:", error, info.componentStack);
  }

  render() {
    if (this.state.error) return this.props.fallback;
    return this.props.children;
  }
}
