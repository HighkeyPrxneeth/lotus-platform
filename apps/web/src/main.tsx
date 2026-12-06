// The browser entry point. index.html loads this file, which mounts the whole app into #root:
// the shared providers (theme, data cache, tooltips, toasts) wrapped around the page router.
import "./styles.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router";
import { AppProviders, createQueryClient } from "./app/providers";
import { router } from "./app/router";

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element.");

createRoot(root).render(
  <StrictMode>
    <AppProviders client={createQueryClient()}>
      <RouterProvider router={router} />
    </AppProviders>
  </StrictMode>,
);

// The service worker (a background script that caches the app so it opens offline) is only
// registered in production builds: the build step fills in its list of files to cache, and the
// development server serves only the unfilled template.
if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  });
}
