import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

// Photos are served from the Convex deployment's host. Opening that
// connection from the HTML (DNS + TLS) lets the first photo start downloading
// sooner, instead of waiting for the JavaScript to boot first.
function preconnectToConvex(convexUrl) {
  return {
    name: "preconnect-convex",
    transformIndexHtml() {
      if (!convexUrl) return [];
      return [
        {
          tag: "link",
          attrs: { rel: "preconnect", href: new URL(convexUrl).origin },
          injectTo: "head-prepend",
        },
      ];
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  return {
    plugins: [react(), preconnectToConvex(env.VITE_CONVEX_URL)],
  };
});
