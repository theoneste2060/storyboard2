import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { registerServiceWorker } from "../lib/pwa";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    // Replace these placeholders with the app's name and description when first building the app.
    // Each content route, / included, must still set its own head(). Never add og:image or
    // twitter:image here: every page without its own would inherit the root's preview image.
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Scylla" },
      { name: "description", content: "A private sticky story board for notes, images, drawings and voice recordings." },
      { name: "author", content: "Lovable" },
      { property: "og:title", content: "Scylla" },
      { property: "og:description", content: "A private sticky story board for notes, images, drawings and voice recordings." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:site", content: "@Lovable" },
      { name: "theme-color", content: "#1a73e8" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      // Jmail/Gmail type: "Google Sans" where the device has it, Roboto (the
      // free metric sibling Jmail falls back to) loaded here.
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Roboto:wght@400;500;700&display=swap",
      },
      { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
      { rel: "icon", href: "/icons/icon-192.png", type: "image/png", sizes: "192x192" },
      { rel: "icon", href: "/icons/icon-512.png", type: "image/png", sizes: "512x512" },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "apple-touch-icon", href: "/icons/apple-touch-icon.png", sizes: "180x180" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {/* Boot splash: static branded loader shown on first paint; React
            fades it out on mount (see RootComponent). Hidden without JS. */}
        <noscript>
          <style>{`#app-boot-loader{display:none}`}</style>
        </noscript>
        <div
          id="app-boot-loader"
          role="status"
          aria-label="Loading your board"
          className="fixed inset-0 z-[110] grid place-items-center bg-[#f8fafd]"
        >
          <div className="flex flex-col items-center gap-7">
            <div className="relative">
              <span
                aria-hidden="true"
                className="scylla-loader-ring absolute inset-0 rounded-[26px] border-2 border-[#1a73e8]/60"
              />
              <img
                src="/icons/icon-512.png"
                alt=""
                aria-hidden="true"
                draggable={false}
                className="scylla-loader-mark relative size-24 rounded-[26px] shadow-lg shadow-blue-600/25 select-none"
              />
            </div>
            <div className="flex items-center gap-2">
              <span className="text-lg font-semibold tracking-tight text-slate-700">Scylla</span>
              <span className="flex gap-1" aria-hidden="true">
                <span className="scylla-loader-dot size-1.5 rounded-full bg-[#1a73e8]" />
                <span className="scylla-loader-dot size-1.5 rounded-full bg-[#1a73e8]" style={{ animationDelay: "0.2s" }} />
                <span className="scylla-loader-dot size-1.5 rounded-full bg-[#1a73e8]" style={{ animationDelay: "0.4s" }} />
              </span>
            </div>
          </div>
        </div>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  useEffect(() => {
    registerServiceWorker();
  }, []);

  // Fade out the static boot splash once the app has mounted.
  useEffect(() => {
    const boot = document.getElementById("app-boot-loader");
    if (!boot) return;
    boot.classList.add("leaving");
    const timer = window.setTimeout(() => boot.remove(), 320);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <Outlet />
    </QueryClientProvider>
  );
}
