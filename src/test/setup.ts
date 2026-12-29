import "@testing-library/jest-dom/vitest";

// Mocked-Supabase API tests exercise the primary path; fake env keeps the
// dispatcher on Supabase instead of auto-falling back to SQLite.
// (SQLite-mode tests set SCYLLA_DB_MODE=sqlite explicitly.)
process.env["SUPABASE_URL"] ??= "https://test.supabase.co";
process.env["SUPABASE_PUBLISHABLE_KEY"] ??= "sb_publishable_test";

Object.defineProperty(window, "scrollTo", {
  writable: true,
  value: () => {},
});

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => {},
  }),
});
