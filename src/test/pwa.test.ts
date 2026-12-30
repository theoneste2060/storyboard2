import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { updateReloadAllowed } from "../lib/pwa";

const root = process.cwd();

function field(value: unknown, key: string): unknown {
  return value && typeof value === "object" ? Reflect.get(value, key) : undefined;
}

function stringField(value: unknown, key: string): string {
  const found = field(value, key);
  return typeof found === "string" ? found : "";
}

function arrayField(value: unknown, key: string): unknown[] {
  const found = field(value, key);
  return Array.isArray(found) ? found : [];
}

function publicFile(src: string): string {
  return join(root, "public", src.replace(/^\//, ""));
}

describe("PWA service-worker update guard", () => {
  it("reloads only when an existing controller is replaced, and only once", () => {
    expect(updateReloadAllowed(true, false)).toBe(true);
    expect(updateReloadAllowed(false, false)).toBe(false);
    expect(updateReloadAllowed(true, true)).toBe(false);
    expect(updateReloadAllowed(false, true)).toBe(false);
  });

  it("registers /sw.js from the React app (dashboard-first visits included)", () => {
    const pwa = readFileSync(join(root, "src/lib/pwa.ts"), "utf8");
    expect(pwa).toContain('navigator.serviceWorker.register("/sw.js")');
    const rootRoute = readFileSync(join(root, "src/routes/__root.tsx"), "utf8");
    expect(rootRoute).toContain("registerServiceWorker()");
  });
});

describe("web app manifest", () => {
  const manifest: unknown = JSON.parse(readFileSync(join(root, "public/manifest.webmanifest"), "utf8"));

  it("is installable: standalone, start URL, and 192/512/maskable icons on disk", () => {
    expect(stringField(manifest, "start_url")).toBe("/dashboard");
    expect(stringField(manifest, "display")).toBe("standalone");
    const icons = arrayField(manifest, "icons");
    const sizes = icons.map((icon) => stringField(icon, "sizes"));
    expect(sizes).toContain("192x192");
    expect(sizes).toContain("512x512");
    const maskable = icons.find((icon) => stringField(icon, "purpose").includes("maskable"));
    expect(maskable).toBeDefined();
    for (const icon of icons) expect(existsSync(publicFile(stringField(icon, "src")))).toBe(true);
  });

  it("ships app shortcuts and rich-install screenshots that resolve", () => {
    const shortcuts = arrayField(manifest, "shortcuts");
    const urls = shortcuts.map((shortcut) => stringField(shortcut, "url"));
    expect(urls).toContain("/board");
    expect(urls).toContain("/dashboard?view=journal");
    expect(urls).toContain("/dashboard?view=assistant");
    expect(urls).toContain("/dashboard?view=files");
    for (const shortcut of shortcuts)
      for (const icon of arrayField(shortcut, "icons")) expect(existsSync(publicFile(stringField(icon, "src")))).toBe(true);
    const screenshots = arrayField(manifest, "screenshots");
    expect(screenshots.length).toBeGreaterThanOrEqual(2);
    for (const shot of screenshots) {
      expect(stringField(shot, "sizes")).toBe("1280x889");
      expect(existsSync(publicFile(stringField(shot, "src")))).toBe(true);
    }
  });

  it("installed-app icons are real, opaque PNGs at their declared sizes (no browser-icon fallback)", () => {
    const pngInfo = (src: string) => {
      const buf = readFileSync(publicFile(src));
      return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), colorType: buf[25] };
    };
    // color type 2 = truecolor RGB with no alpha channel (fully opaque)
    const declared: Array<[string, number]> = [
      ["/icons/apple-touch-icon.png", 180],
      ["/icons/icon-192.png", 192],
      ["/icons/icon-512.png", 512],
      ["/icons/icon-maskable-512.png", 512],
    ];
    for (const [src, size] of declared) {
      const info = pngInfo(src);
      expect([info.width, info.height]).toEqual([size, size]);
      expect(info.colorType).toBe(2);
    }
    const rootRoute = readFileSync(join(root, "src/routes/__root.tsx"), "utf8");
    expect(rootRoute).toContain('rel: "apple-touch-icon", href: "/icons/apple-touch-icon.png", sizes: "180x180"');
    expect(rootRoute).toContain('href: "/icons/icon-192.png"');
    expect(existsSync(publicFile("/favicon.ico"))).toBe(true);
    expect(readFileSync(publicFile("/favicon.svg"), "utf8")).toContain("4184f3");
  });

  it("has an offline fallback page wired into the service worker shell", () => {
    const offline = readFileSync(join(root, "public/offline.html"), "utf8");
    expect(offline).toContain("offline");
    expect(offline).toContain('href="/board"');
    const sw = readFileSync(join(root, "public/sw.js"), "utf8");
    expect(sw).toContain('"/offline.html"');
    expect(sw).toContain('"navigate"');
    expect(sw).toContain("storyboard-shell-v25");
  });
});
