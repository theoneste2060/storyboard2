import { useEffect, useState } from "react";
import { BookOpen } from "lucide-react";

import { cn } from "@/lib/utils";

/** Real Google-app logo paths (Simple Icons, CC0), used by the floating dock. */
export const DRIVE_LOGO = { d: "M12.01 1.485c-2.082 0-3.754.02-3.743.047.01.02 1.708 3.001 3.774 6.62l3.76 6.574h3.76c2.081 0 3.753-.02 3.742-.047-.005-.02-1.708-3.001-3.775-6.62l-3.76-6.574zm-4.76 1.73a789.828 789.861 0 0 0-3.63 6.319L0 15.868l1.89 3.298 1.885 3.297 3.62-6.335 3.618-6.33-1.88-3.287C8.1 4.704 7.255 3.22 7.25 3.214zm2.259 12.653-.203.348c-.114.198-.96 1.672-1.88 3.287a423.93 423.948 0 0 1-1.698 2.97c-.01.026 3.24.042 7.222.042h7.244l1.796-3.157c.992-1.734 1.85-3.23 1.906-3.323l.104-.167h-7.249z", fill: "#4285F4" };
export const YOUTUBE_LOGO = { d: "M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z", fill: "#FF0000" };
export const CALENDAR_LOGO = { d: "M18.316 5.684H24v12.632h-5.684V5.684zM5.684 24h12.632v-5.684H5.684V24zM18.316 5.684V0H1.895A1.894 1.894 0 0 0 0 1.895v16.421h5.684V5.684h12.632zm-7.207 6.25v-.065c.272-.144.5-.349.687-.617s.279-.595.279-.982c0-.379-.099-.72-.3-1.025a2.05 2.05 0 0 0-.832-.714 2.703 2.703 0 0 0-1.197-.257c-.6 0-1.094.156-1.481.467-.386.311-.65.671-.793 1.078l1.085.452c.086-.249.224-.461.413-.633.189-.172.445-.257.767-.257.33 0 .602.088.816.264a.86.86 0 0 1 .322.703c0 .33-.12.589-.36.778-.24.19-.535.284-.886.284h-.567v1.085h.633c.407 0 .748.109 1.02.327.272.218.407.499.407.843 0 .336-.129.614-.387.832s-.565.327-.924.327c-.351 0-.651-.103-.897-.311-.248-.208-.422-.502-.521-.881l-1.096.452c.178.616.505 1.082.977 1.401.472.319.984.478 1.538.477a2.84 2.84 0 0 0 1.293-.291c.382-.193.684-.458.902-.794.218-.336.327-.72.327-1.149 0-.429-.115-.797-.344-1.105a2.067 2.067 0 0 0-.881-.689zm2.093-1.931l.602.913L15 10.045v5.744h1.187V8.446h-.827l-2.158 1.557zM22.105 0h-3.289v5.184H24V1.895A1.894 1.894 0 0 0 22.105 0zm-3.289 23.5l4.684-4.684h-4.684V23.5zM0 22.105C0 23.152.848 24 1.895 24h3.289v-5.184H0v3.289z", fill: "#4285F4" };
export const MESSAGES_LOGO = { d: "M12 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0zM4.911 7.089h11.456a2.197 2.197 0 0 1 2.165 2.19v5.863a2.213 2.213 0 0 1-2.177 2.178H8.04c-1.174 0-2.04-.99-2.04-2.178v-4.639L4.503 7.905c-.31-.42-.05-.816.408-.816zm3.415 2.19c-.347 0-.68.21-.68.544 0 .334.333.544.68.544h7.905c.346 0 .68-.21.68-.544 0-.334-.334-.545-.68-.545zm0 2.177c-.347 0-.68.21-.68.544 0 .334.333.544.68.544h7.905c.346 0 .68-.21.68-.544 0-.334-.334-.544-.68-.544zm-.013 2.19c-.346 0-.68.21-.68.544 0 .334.334.544.68.544h5.728c.347 0 .68-.21.68-.544 0-.334-.333-.545-.68-.545z", fill: "#1A73E8" };

export function BrandSvg({
  d,
  fill,
  label,
  className = "size-6",
}: {
  d: string;
  fill: string;
  label: string;
  className?: string;
}) {
  return (
    <svg viewBox="0 0 24 24" className={cn("shrink-0", className)} role="img" aria-label={label}>
      <title>{label}</title>
      <path d={d} fill={fill} />
    </svg>
  );
}

export function ContactsLogo({ className = "size-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={cn("shrink-0", className)} role="img" aria-label="Google Contacts">
      <title>Google Contacts</title>
      <path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Z" fill="#4285F4" />
      <circle cx="12" cy="9.2" r="3.1" fill="#fff" />
      <path d="M5.4 17.6c1-2.6 3.6-4.1 6.6-4.1s5.6 1.5 6.6 4.1c-1.8 1.6-4.1 2.4-6.6 2.4s-4.8-.8-6.6-2.4Z" fill="#fff" />
    </svg>
  );
}

export function navItemClass(isActive: boolean, disabled = false) {
  return cn(
    "flex w-full items-center gap-3 rounded-full px-3 py-2 text-sm transition-colors",
    disabled
      ? "cursor-not-allowed text-slate-400"
      : isActive
        ? "bg-[#d3e3fd] font-semibold text-slate-900"
        : "text-slate-800 hover:bg-slate-200/70",
  );
}


/**
 * Floating app dock (Messages / Drive / YouTube / Calendar / Contacts / Journal).
 * Rendered by the dashboard shell and standalone on the board page, so the
 * quick switcher is available on every signed-in page. The active board
 * page (?page=) is preserved across dock jumps.
 */
export function AppDock({
  active = "none",
  raised = false,
  showOnMobile = false,
}: {
  active?: "dashboard" | "board" | "none";
  /** Sit above the board's bottom bar instead of the viewport bottom edge. */
  raised?: boolean;
  /** Show below the md breakpoint too (board page has no mobile nav). */
  showOnMobile?: boolean;
}) {
  // Read ?page= / ?view= after mount (not in the initializer) so a direct
  // load or refresh — SSR renders with no window — still picks them up.
  const [pageParam, setPageParam] = useState<string | null>(null);
  const [current, setCurrent] = useState(() => (active === "board" ? "board" : "messages"));
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      setPageParam(params.get("page"));
      const view = params.get("view");
      if (view === "messages") setCurrent("messages");
      else if (view === "files") setCurrent("drive");
      else if (view === "watch") setCurrent("youtube");
      else if (view === "contacts") setCurrent("contacts");
      else if (view === "journal") setCurrent("journal");
      else if (view === "calendar") setCurrent("calendar");
      else setCurrent(window.location.pathname.startsWith("/board") ? "board" : "messages");
    } catch {
      /* keep the prop-based default */
    }
  }, []);
  // Re-read ?page= when it changes without a navigation (the sidebar sets it
  // with history.replaceState, which fires no event) or on back/forward.
  useEffect(() => {
    const readPage = () => {
      try {
        setPageParam(new URLSearchParams(window.location.search).get("page"));
      } catch {
        /* ignore */
      }
    };
    window.addEventListener("popstate", readPage);
    window.addEventListener("scylla:page", readPage);
    return () => {
      window.removeEventListener("popstate", readPage);
      window.removeEventListener("scylla:page", readPage);
    };
  }, []);
  const withPage = (href: string) =>
    pageParam ? `${href}${href.includes("?") ? "&" : "?"}page=${encodeURIComponent(pageParam)}` : href;
  const itemClass =
    "relative flex flex-col items-center gap-0.5 rounded-xl px-3 py-1.5 text-[10px] font-medium text-slate-600 hover:bg-slate-100";
  const dot = (key: string) =>
    current === key ? (
      <span className="absolute -bottom-0.5 size-1 rounded-full bg-blue-600" aria-hidden="true" />
    ) : null;
  return (
    <nav
      aria-label="Quick switcher"
      className={cn(
        "fixed left-1/2 z-40 -translate-x-1/2 items-end gap-1 rounded-2xl border border-slate-200 bg-white/90 px-2 py-1.5 shadow-xl backdrop-blur",
        raised ? "bottom-20 md:bottom-16" : "bottom-4",
        showOnMobile ? "flex" : "hidden md:flex",
      )}
    >
      <a href={withPage("/dashboard?view=messages")} title="Messages — your messages" className={itemClass}>
        <BrandSvg {...MESSAGES_LOGO} label="Google Messages" /> Messages
        {dot("messages")}
      </a>
      <a href={withPage("/dashboard?view=files")} title="Drive — your files" className={itemClass}>
        <BrandSvg {...DRIVE_LOGO} label="Google Drive" /> Drive
        {dot("drive")}
      </a>
      <a href={withPage("/dashboard?view=watch")} title="YouTube — watch" className={itemClass}>
        <BrandSvg {...YOUTUBE_LOGO} label="YouTube" /> YouTube
        {dot("youtube")}
      </a>
      <a href={withPage("/board?view=calendar")} title="Calendar" className={itemClass}>
        <BrandSvg {...CALENDAR_LOGO} label="Google Calendar" /> Calendar
        {dot("calendar")}
      </a>
      <a href={withPage("/dashboard?view=contacts")} title="Contacts" className={itemClass}>
        <ContactsLogo /> Contacts
        {dot("contacts")}
      </a>
      <a href={withPage("/dashboard?view=journal")} title="Journal — daily entries" className={itemClass}>
        <BookOpen className="size-6 text-[#9334e6]" aria-label="Journal" aria-hidden="true" /> Journal
        {dot("journal")}
      </a>
    </nav>
  );
}
