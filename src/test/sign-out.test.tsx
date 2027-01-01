import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AccountView } from "@/components/dashboard/account-view";
import { ShellAccountLinks } from "@/components/layout/shell-account-links";

const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const payload = url.includes("/api/auth/sessions")
    ? { sessions: [] }
    : {
        profile: {
          email: "theoneste@example.com",
          displayName: "Theoneste",
          avatarMediaId: null,
          avatarUrl: null,
          createdAt: "",
          storage: "",
        },
      };
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
});

describe("Sign out", () => {
  beforeEach(() => {
    fetchMock.mockClear();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("Account page shows a universal Sign out button that posts to /api/auth/logout", async () => {
    render(<AccountView email="theoneste@example.com" onBack={() => undefined} />);
    const button = await screen.findByRole("button", { name: /sign out/i });
    fireEvent.click(button);
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith("/api/auth/logout", {
        method: "POST",
        credentials: "include",
      });
    });
  });

  it("sidebar account card labels the action Sign out and posts to /api/auth/logout", async () => {
    render(<ShellAccountLinks userLabel="Theoneste" />);
    const button = await screen.findByRole("button", { name: /sign out/i });
    fireEvent.click(button);
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith("/api/auth/logout", {
        method: "POST",
        credentials: "include",
      });
    });
  });
});
