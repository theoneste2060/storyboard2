import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { AppLoader } from "./components/layout/logo";

export const getRouter = () => {
  // One client per request: a module-level QueryClient leaks cached data between SSR requests.
  const queryClient = new QueryClient();

  const router = createRouter({
    routeTree,
    context: { queryClient },
    // Never: selecting a board page syncs ?page= via history.replaceState, which
    // the router otherwise treats as a navigation and scrolls to the top —
    // making the fixed sidebar feel like it reloads on every page click. (The
    // boolean `false` only disables cache restore; the function form is the
    // router's early-return that also skips the scroll-to-top.) Most real
    // navigation here is full-page loads (dock/board links), where the
    // browser's own behavior applies either way.
    scrollRestoration: () => false,
    // Lets Query own freshness; set caching defaults on the QueryClient, not the router.
    defaultPreloadStaleTime: 0,
    // Branded loader for slower route transitions (after a short grace period
    // so fast navigations never flash it).
    defaultPendingComponent: () => <AppLoader />,
    defaultPendingMs: 800,
  });

  return router;
};
