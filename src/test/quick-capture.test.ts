import { describe, expect, it } from "vitest";

import {
  buildSharedText,
  isEditableTarget,
  shouldOpenQuickCapture,
  type QuickCaptureShortcutEvent,
} from "@/lib/quick-capture";

const base: QuickCaptureShortcutEvent = {
  key: "n",
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  target: { tagName: "BODY" },
};

describe("quick capture shortcut", () => {
  it("opens on bare n outside form fields", () => {
    expect(shouldOpenQuickCapture(base)).toBe(true);
    expect(shouldOpenQuickCapture({ ...base, key: "N" })).toBe(true);
    expect(shouldOpenQuickCapture({ ...base, target: null })).toBe(true);
    expect(shouldOpenQuickCapture({ ...base, target: { tagName: "DIV" } })).toBe(true);
  });

  it("does not open bare n while typing", () => {
    expect(shouldOpenQuickCapture({ ...base, target: { tagName: "TEXTAREA" } })).toBe(false);
    expect(shouldOpenQuickCapture({ ...base, target: { tagName: "input" } })).toBe(false);
    expect(shouldOpenQuickCapture({ ...base, target: { tagName: "SELECT" } })).toBe(false);
    expect(shouldOpenQuickCapture({ ...base, target: { isContentEditable: true } })).toBe(false);
  });

  it("opens on Alt+N even while typing", () => {
    expect(shouldOpenQuickCapture({ ...base, altKey: true })).toBe(true);
    expect(shouldOpenQuickCapture({ ...base, altKey: true, target: { tagName: "TEXTAREA" } })).toBe(true);
  });

  it("leaves Ctrl/Cmd combos and other keys alone", () => {
    expect(shouldOpenQuickCapture({ ...base, ctrlKey: true })).toBe(false);
    expect(shouldOpenQuickCapture({ ...base, metaKey: true })).toBe(false);
    expect(shouldOpenQuickCapture({ ...base, altKey: true, ctrlKey: true })).toBe(false);
    expect(shouldOpenQuickCapture({ ...base, key: "x" })).toBe(false);
    expect(shouldOpenQuickCapture({ ...base, key: "Enter" })).toBe(false);
  });

  it("isEditableTarget covers form fields and contentEditable", () => {
    expect(isEditableTarget(null)).toBe(false);
    expect(isEditableTarget(undefined)).toBe(false);
    expect(isEditableTarget({ tagName: "BODY" })).toBe(false);
    expect(isEditableTarget({ tagName: "TEXTAREA" })).toBe(true);
    expect(isEditableTarget({ tagName: "DIV", isContentEditable: true })).toBe(true);
  });
});

describe("buildSharedText", () => {
  it("joins title, text and url with newlines", () => {
    expect(buildSharedText({ title: "Trip", text: "Hello Kilanja", url: "https://example.com/x" }))
      .toBe("Trip\nHello Kilanja\nhttps://example.com/x");
  });

  it("trims whitespace and skips blanks", () => {
    expect(buildSharedText({ title: "  ", text: "  hello  ", url: null })).toBe("hello");
    expect(buildSharedText({})).toBe("");
    expect(buildSharedText({ title: null, text: null, url: null })).toBe("");
  });

  it("skips a url already inside the text and duplicate parts", () => {
    expect(buildSharedText({ text: "see https://example.com/x now", url: "https://example.com/x" }))
      .toBe("see https://example.com/x now");
    expect(buildSharedText({ title: "Same", text: "Same" })).toBe("Same");
  });

  it("works with url alone (link shares)", () => {
    expect(buildSharedText({ url: "https://youtu.be/abc" })).toBe("https://youtu.be/abc");
  });
});
